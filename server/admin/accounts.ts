import type {DB,Entry,User,Role,SiteSettings,Store,Request,Response,Send,Body,Input} from '../types.ts'
import type {Mail} from './mail.ts'
import {isRole,select,type Row} from '../sqlite.ts'
import {errorStatus,jsonObject} from '../input.ts'
import {attemptWindow,passwordSlot} from './attempts.ts'
import {createTwoFactor} from './two-factor.ts'
import {requestAddress,requestOrigin,sourceGroup} from '../api/request-origin.ts'
import { relink } from '../../public/site/content.ts'
import { privacyURL } from '../../public/admin/privacy-policy.ts'
import {adminLanguages} from '../../public/admin/admin-i18n.ts'
import { createHash, createHmac, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'

const accountColumns={id:'text',name:'text',email:'text',password:'text',role:'role',owner:'number',disabled:'number',
  bio:'text',url:'text',avatar:'text',adminLanguage:'text',recoveryRequested:'number?'} as const
type AccountRow=Row<typeof accountColumns>
export type CurrentUser=User & {email:string;avatar:string;bio:string;url:string}
type Recipient={id?:string;name:string;email:string;role:Role}
type AccountOptions={mail?:Mail|null;settings?:()=>SiteSettings|null|undefined;networkIssuer?:()=>string|null}
type Identity=Pick<User,'role'> & Partial<User>

const roles = ['administrator','editor','author','contributor','subscriber']
const local:CurrentUser = {id:'local',name:'Local administrator',email:'',bio:'',url:'',avatar:'',role:'administrator',local:true,owner:false,application:false}
const lifetime = 7 * 24 * 60 * 60
const digest = (value:string) => createHash('sha256').update(value).digest('hex')
const token = () => randomBytes(32).toString('base64url')
const clean = (value:unknown) => typeof value === 'string' ? value.trim() : ''
const emailOf = (value:unknown) => clean(value).toLowerCase()

function check(ok:unknown, message:string, status=400):asserts ok {
  if (!ok) throw Object.assign(new Error(message), {status})
}

export function can(user:Identity|null|undefined, action:string, page?:Partial<Entry>|null) {
  if (!user || user.disabled || !roles.includes(user.role)) return false
  const admin = user.role === 'administrator'
  const editor = admin || user.role === 'editor'
  const author = user.role === 'author'
  if (action === 'admin') return admin
  if (action === 'site' || action === 'review') return editor
  if (action === 'upload') return editor || author
  if (action === 'write') return user.role !== 'subscriber'
  if (!['edit','publish','delete','readPrivate'].includes(action)) return false
  if (editor) return true
  if (page?.type !== 'post' || page.authorId !== user.id) return false
  if (author) return true
  return user.role === 'contributor' && (action === 'edit' || action === 'delete') &&
    page.draft === true && !page.trashedAt && !page.publishAt && (!page.visibility || page.visibility === 'public')
}

export function requirePermission<T extends Identity>(user:T|null|undefined, action:string, page?:Partial<Entry>|null):asserts user is T {
  check(can(user, action, page), 'You do not have permission to do that.', 403)
}

export async function passwordHash(password:string,salt=randomBytes(16).toString('hex'),source='local',signedIn=false) {
  const release=await passwordSlot(source,signedIn)
  try {
    const key = await new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,32,{N:32768,r:8,p:3,maxmem:64*1024*1024},
      (error,key)=>error?reject(error):resolve(key)))
    return 'scrypt$' + salt + '$' + key.toString('hex')
  } finally {release()}
}
export function newPassword(password:unknown,source?:string,signedIn=false) {
  check(typeof password === 'string' && [...password].length >= 15 && password.length <= 256,
    'Use a password between 15 and 256 characters.')
  return passwordHash(password,undefined,source,signedIn)
}
function validEmail(value:unknown) {
  const email = emailOf(value)
  check(email.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'Enter a valid email address.')
  return email
}
export function person(input:{name?:unknown;email?:unknown}) {
  const name = clean(input.name)
  check(name && name.length <= 100 && !/[\x00-\x1f]/.test(name), 'Enter a display name of up to 100 characters.')
  return {name,email:validEmail(input.email)}
}
function publicFields(input:Input,previous:User) {
  const bio = clean(input.bio ?? previous.bio), url = clean(input.url ?? previous.url)
  check(bio.length<=1000 && !bio.includes('\0'),'Use up to 1,000 characters for the biography.')
  if (url) {
    let parsed
    try { parsed=new URL(url) } catch {}
    check(url.length<=2048 && /^https?:\/\//i.test(url) && !/[\s\\]/.test(url) && parsed && !parsed.username && !parsed.password,
      'Use a complete HTTP or HTTPS website address without sign-in details.')
  }
  return {bio,url}
}
function visible(row:AccountRow,application?:boolean):CurrentUser
function visible(row:AccountRow|undefined,application?:boolean):CurrentUser|null
function visible(row:AccountRow|undefined, application=false):CurrentUser|null {
  if (!row) return null
  const {id,name,email,bio,url,avatar,role,owner,disabled} = row
  return {id,name,email,bio,url,avatar,role,owner:!!owner,disabled:!!disabled,local:false,application}
}
function self(row:AccountRow|undefined) {
  return row ? {...visible(row),adminLanguage:row.adminLanguage} : null
}
function checkedLanguage(value:unknown) {
  check(typeof value==='string' && Object.hasOwn(adminLanguages,value),'Choose an available dashboard language.')
  return value
}

export function createAccounts(db:DB,registration=()=>false,profileChanged:()=>void=()=>{},contentStore?:()=>Store,{mail,settings=()=>null,networkIssuer:readNetworkIssuer}:AccountOptions={}) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password TEXT NOT NULL,
      role TEXT NOT NULL, owner INTEGER NOT NULL DEFAULT 0, disabled INTEGER NOT NULL DEFAULT 0,
      bio TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '', avatar TEXT NOT NULL DEFAULT '', recoveryRequested INTEGER,
      adminLanguage TEXT NOT NULL DEFAULT 'en'
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_owner ON accounts(owner) WHERE owner=1;
    CREATE TABLE IF NOT EXISTS recovery_secret (id INTEGER PRIMARY KEY, value BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, userId TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS application_passwords (
      id TEXT PRIMARY KEY, userId TEXT NOT NULL, name TEXT NOT NULL, hash TEXT UNIQUE NOT NULL, created TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS account_links (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, issuerId TEXT NOT NULL, hash TEXT UNIQUE NOT NULL,
      expires INTEGER NOT NULL, userId TEXT UNIQUE, email TEXT UNIQUE, name TEXT, role TEXT
    );
    CREATE TRIGGER IF NOT EXISTS revoke_credentials AFTER UPDATE ON accounts
    WHEN NEW.password != OLD.password OR NEW.email != OLD.email OR NEW.role != OLD.role OR NEW.disabled != OLD.disabled
    BEGIN
      DELETE FROM sessions WHERE userId=OLD.id;
      DELETE FROM application_passwords WHERE userId=OLD.id;
    END;`)
  const columns = db.prepare('PRAGMA table_info(accounts)').all().map(column=>column.name)
  if (!columns.includes('adminLanguage')) db.exec("ALTER TABLE accounts ADD COLUMN adminLanguage TEXT NOT NULL DEFAULT 'en'")
  for (const key of ['bio','url','avatar','recoveryRequested']) {
    if (!columns.includes(key)) db.exec('ALTER TABLE accounts ADD COLUMN '+key+(key==='recoveryRequested'?' INTEGER':" TEXT NOT NULL DEFAULT ''"))
  }
  db.exec(`CREATE TRIGGER IF NOT EXISTS revoke_account_links AFTER UPDATE OF password,email,role,disabled ON accounts
    WHEN NEW.password != OLD.password OR NEW.email != OLD.email OR NEW.role != OLD.role OR NEW.disabled != OLD.disabled
    BEGIN
      DELETE FROM account_links WHERE userId=OLD.id OR issuerId=OLD.id OR email=NEW.email;
      UPDATE accounts SET recoveryRequested=NULL WHERE id=OLD.id;
    END;`)
  db.prepare('INSERT OR IGNORE INTO recovery_secret VALUES(1,?)').run(randomBytes(32))
  const secret = select(db,'SELECT value FROM recovery_secret WHERE id=1',{value:'blob'}).one().value
  const owner = select(db,'SELECT id FROM accounts WHERE owner=1',{id:'text'})
  const account = select(db,'SELECT * FROM accounts WHERE id=?',accountColumns)
  const find = select(db,'SELECT * FROM accounts WHERE email=?',accountColumns)
  const session = select(db,'SELECT a.* FROM accounts a JOIN sessions s ON a.id=s.userId WHERE s.hash=? AND s.expires>? AND a.disabled=0',accountColumns)
  const application = select(db,'SELECT a.* FROM accounts a JOIN application_passwords p ON a.id=p.userId WHERE p.hash=? AND a.disabled=0',accountColumns)
  const linkByHash = select(db,'SELECT * FROM account_links WHERE hash=? AND kind=? AND expires>?',{id:'text',issuerId:'text',kind:'text',userId:'text?',email:'text?',name:'text?',role:'role?'})
  const reserved = select(db,"SELECT issuerId FROM account_links WHERE email=? AND kind='invite' AND expires>?",{issuerId:'text'})
  function hasInvitation(email:string) {
    const row=reserved.get(email,Date.now())
    return row && (!row.issuerId.startsWith('network:') || row.issuerId===readNetworkIssuer?.())
  }
  const registrationOpen = ()=>!!owner.get() && registration()===true
  const pendingReset = db.prepare('SELECT 1 FROM account_links WHERE userId=? AND expires>?')
  const requestReset = db.prepare('UPDATE accounts SET recoveryRequested=? WHERE email=? AND disabled=0 AND owner=0')
  const notices = {signup:0,moderation:0,forms:0,formsCapacity:0}
  const preferences={signup:'notifySignups',moderation:'notifyModeration',forms:'notifyForms',formsCapacity:'notifyForms'} as const
  function notify(kind:keyof typeof notices) {
    if (!mail || notices[kind]>Date.now() || settings()?.[preferences[kind]]!==true) return
    const recipient=byId(owner.get()?.id)
    if (!recipient || recipient.disabled) return
    notices[kind]=Date.now()+5*60000
    void mail.send(kind,recipient.email)
  }
  const basic = process.env.PLINTH_PASSWORD && digest('Basic ' + Buffer.from('admin:' + process.env.PLINTH_PASSWORD).toString('base64'))
  const factors=createTwoFactor(db)
  const activity={since:Date.now(),passwordFailures:0,codeFailures:0,limited:0,recoveries:0}
  const attempts={login:attemptWindow(),factor:attemptWindow(),reauth:attemptWindow(),reauthFactor:attemptWindow(),
    legacy:attemptWindow(),register:attemptWindow(),
    recover:attemptWindow(),redeem:attemptWindow(),outgoing:attemptWindow()}
  const resetMail=attemptWindow()
  function throttle(target:string,scope:keyof typeof attempts,source:string) {
    const release=attempts[scope](digest(target),sourceGroup(source))
    if(!release) {
      if(scope==='login' || scope==='factor' || scope==='reauth' || scope==='reauthFactor') activity.limited++
      check(false,'Too many attempts. Try again in a minute.',429)
    }
    return release
  }
  async function verify(scope:'login'|'reauth',row:AccountRow|undefined,target:string,password:unknown,source:string) {
    const release=throttle(target,scope,source)
    const stored = row?.password || 'scrypt$' + '0'.repeat(32) + '$' + '0'.repeat(64)
    const candidate=await passwordHash(typeof password==='string'?password:'',stored.split('$')[1],source,scope==='reauth').catch(error=>{
      release()
      if(errorStatus(error)===429) activity.limited++
      throw error
    })
    if(!timingSafeEqual(Buffer.from(candidate),Buffer.from(stored)) || !row || row.disabled ||
      account.get(row.id)?.password!==stored) {
      activity.passwordFailures++
      check(false,'Incorrect email or password.',401)
    }
    release()
  }
  function cookie(req:Request) {
    const prefix = 'plinth_' + owner.one().id + '='
    return req.headers.cookie?.split(/;\s*/).find(value=>value.startsWith(prefix))?.slice(prefix.length)
  }
  function setSession(req:Request,res:Response,id:string|null) {
    const value = id ? token() : ''
    if (id) {
      db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
      db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(value),id,Date.now()+lifetime*1000)
    }
    res.setHeader('Set-Cookie', 'plinth_' + owner.one().id + '=' + value +
      '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + (id ? lifetime : 0) + (requestOrigin(req).startsWith('https://') ? '; Secure' : ''))
  }
  function confirmFactor(req:Request,res:Response,id:string,action:'enable'|'disable'|'codes'|'login',code:unknown,session:string) {
    const success=throttle(id,action==='login'?'factor':'reauthFactor',requestAddress(req))
    try {
      const result=factors.change(id,action,code,session,()=>setSession(req,res,id))
      success()
      if(result.recovery) activity.recoveries++
      return result
    } catch(error) {
      if(error instanceof Error && 'status' in error && error.status===401) activity.codeFailures++
      else success()
      throw error
    }
  }
  const applicationUser=(password:string)=>visible(application.get(digest(password)),true)
  function current(req:Request) {
    const auth = req.headers.authorization
    if (!owner.get()) {
      if (!basic) return local
      if (!auth) return null
      if (timingSafeEqual(Buffer.from(basic), Buffer.from(digest(auth)))) return local
      throttle('legacy','legacy',requestAddress(req))
      return null
    }
    if (auth?.startsWith('Bearer ')) return applicationUser(auth.slice(7))
    const value = cookie(req)
    return value ? self(session.get(digest(value), Date.now())) : null
  }
  function recoveryKey(req:Request) {
    const actor = current(req)
    if (!actor || !can(actor,'write') || actor.application) return
    return createHmac('sha256',secret).update('draft-v1\0'+actor.id+'\0'+(actor.local?'local':cookie(req))).digest('hex')
  }
  function requireUser(req:Request,res:Response,user:User|null|undefined):user is User {
    if (user) return true
    res.setHeader('Cache-Control','no-store')
    if (basic && !owner.get()) res.setHeader('WWW-Authenticate','Basic realm="Plinth"')
    else if (req.url.startsWith('/admin')) {
      res.writeHead(302,{Location:'/admin/login?next=' + encodeURIComponent(req.url)})
      res.end()
      return false
    }
    res.writeHead(401,{'Content-Type':'application/json'})
    res.end(JSON.stringify({error:'Sign in required'}))
    return false
  }
  function byId(id:string|undefined) {
    if (id === 'local') return owner.get() ? visible(account.get(owner.one().id)) : local
    return typeof id === 'string' ? visible(account.get(id)) : null
  }
  function publicProfile(id:string) {
    const user = byId(id)
    if (!user) return null
    return {id,name:user.name,...(user.local?{local:true}:{}),bio:user.disabled?'':user.bio,url:user.disabled?'':user.url,
      ...(!user.disabled && user.avatar ? {avatar:user.avatar} : {})}
  }
  function listAuthors(pages:Pick<Entry,'authorId'>[]=[]):{id:string;name:string;role:Role;disabled?:boolean}[] {
    if (!owner.get()) return [{id:local.id,name:local.name,role:local.role}]
    // Keep existing bylines available to reviewers without listing removed or unrelated accounts.
    const referenced=[...new Set(pages.map(page=>page.authorId).filter(Boolean))]
    return select(db,`SELECT id,name,role,disabled FROM accounts WHERE (disabled=0 AND role!='subscriber')
      OR (disabled=1 AND password!='' AND id IN (SELECT value FROM json_each(?))) ORDER BY name COLLATE NOCASE`,
      {id:'text',name:'text',role:'role',disabled:'number'}).all(JSON.stringify(referenced))
      .map(({disabled,...person})=>disabled?{...person,disabled:true}:person)
  }
  function issueLink(actor:{id:string},kind:'invite'|'reset',person:Recipient) {
    const secret = token()
    const invite = kind==='invite'
    const expires = Date.now() + (invite?24*60:30)*60000
    db.prepare('DELETE FROM account_links WHERE expires<=?').run(Date.now())
    db.prepare(`INSERT OR REPLACE INTO account_links
      (id,kind,issuerId,hash,expires,userId,email,name,role) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(randomUUID(),kind,actor.id,digest(secret),expires,invite?null:person.id??null,
        invite?person.email:null,invite?person.name:null,invite?person.role:null)
    if (!invite) db.prepare('UPDATE accounts SET recoveryRequested=NULL WHERE id=?').run(person.id??null)
    return {link:'/admin/login#'+kind+'='+secret,expires}
  }
  async function deliverLink(actor:{id:string},kind:'invite'|'reset',target:Recipient,delivery:unknown='copy') {
    if (delivery==='copy') return issueLink(actor,kind,target)
    check(delivery==='email' && mail,'Email delivery is unavailable. Create a private link instead.')
    if (actor.id!==target.id) throttle(target.email,'outgoing','site')
    const {link,expires}=issueLink(actor,kind,target)
    if (await mail.send(kind,target.email,link)) return {sent:true,expires}
    // A second request may already have replaced this link while the mailer ran.
    const removed=db.prepare('DELETE FROM account_links WHERE hash=?').run(digest(link.split('=')[1]))
    if (removed.changes && kind==='reset') requestReset.run(Date.now(),target.email)
    check(false,'Email could not be queued. Create a new private link or try again.',502)
  }
  async function redeem(input:Input,source:string) {
    const invalid = 'This link is invalid or has expired. Ask an administrator for a new one.'
    check((input.kind==='reset' || input.kind==='invite') && typeof input.token==='string',invalid)
    const key = digest(input.token)
    throttle(key,'redeem',source)
    check(linkByHash.get(key,input.kind,Date.now()),invalid)
    const password = await newPassword(input.password,source)
    // Hashing yields to other requests. Recheck the link under the write lock.
    db.exec('BEGIN IMMEDIATE')
    try {
      const link = linkByHash.get(key,input.kind,Date.now())
      const selfReset=link?.kind==='reset' && link.userId===link.issuerId
      if (link?.issuerId.startsWith('network:')) {
        check(link.kind==='invite' && link.role!=='administrator' && isRole(link.role) &&
          link.issuerId===readNetworkIssuer?.(),invalid)
      } else check(link && (selfReset ? mail : can(byId(link.issuerId),'admin')),invalid)
      if (link.kind==='invite') {
        check(link.email && link.name && isRole(link.role) && !find.get(link.email),invalid)
        db.prepare('INSERT INTO accounts (id,name,email,password,role) VALUES (?,?,?,?,?)')
          .run(randomUUID(),link.name,link.email,password,link.role)
      } else {
        const result = db.prepare('UPDATE accounts SET password=? WHERE id=? AND (owner=0 OR id=?) AND disabled=0')
          .run(password,link.userId,link.issuerId)
        check(result.changes,invalid)
      }
      db.prepare('DELETE FROM account_links WHERE id=?').run(link.id)
      db.exec('COMMIT')
    } catch (error) { db.exec('ROLLBACK'); throw error }
  }
  function unique(email:string,id?:string) {
    const existing = find.get(email)
    check(!existing || existing.id === id, 'That email is already in use.', 409)
    check(!hasInvitation(email),'That email is reserved for an invitation.',409)
  }
  function avatarFor(actor:User,user:CurrentUser,input:Input) {
    const avatar = input.avatar===undefined ? user.avatar : input.avatar
    if (avatar==='' || avatar===user.avatar) return avatar
    requirePermission(actor,'upload')
    check(typeof avatar==='string' && /^\/(images|uploads)\/[\w-]+\.(jpg|png|gif|webp|avif)$/.test(avatar) &&
      db.prepare("SELECT 1 FROM media WHERE kind='image' AND trashed=0 AND src=?").get(avatar),
      'Choose an image from this site’s media library.')
    return avatar
  }
  function managedUser(actor:User,id:unknown) {
    requirePermission(actor,'admin')
    const row = typeof id==='string' ? account.get(id):undefined
    check(row?.password,'Account not found.',404)
    check(!row.owner && row.id!==actor.id,'Only the account holder can change this profile.',403)
    return visible(row)
  }
  function changeAccess(actor:User,input:Input) {
    const {users,action,role} = input
    check(Array.isArray(users) && users.length && users.length<=50 && new Set(users.map(u=>u?.id)).size===users.length,
      'Choose up to 50 different people.')
    check(action==='enable' || action==='disable' || (action==='role' && isRole(role) && role!=='administrator'),
      'Choose a membership change.')
    let changed = 0
    db.exec('BEGIN IMMEDIATE')
    try {
      const update = db.prepare('UPDATE accounts SET role=?,disabled=? WHERE id=?')
      for (const item of users) {
        const target = managedUser(actor,item?.id)
        check(target.role!=='administrator','Manage administrators individually.',403)
        check(target.role===item.role && target.disabled===item.disabled,'Access changed. Reload People and try again.',409)
        const nextRole = action==='role' && isRole(role) ? role : target.role
        const disabled = action==='role' ? target.disabled : action==='disable'
        if (nextRole===target.role && disabled===target.disabled) continue
        update.run(nextRole,Number(disabled),target.id)
        changed++
      }
      db.exec('COMMIT')
    } catch (error) {db.exec('ROLLBACK');throw error}
    if (changed) profileChanged()
    return {changed}
  }
  function removeUser(actor:User,id:string,input?:Input) {
    const target = managedUser(actor,id)
    check(contentStore,'Missing content store.',500)
    const store = contentStore()
    const {site,version} = store.state(actor)
    const entries = site.pages.filter(page=>page.authorId===target.id)
    const postsOnly = entries.every(page=>page.type==='post')
    const authors = listAuthors().filter(person=>person.id!==target.id &&
      (['administrator','editor'].includes(person.role) || (postsOnly && person.role==='author')))
    if (!input) return {user:target,version,count:entries.length,authors}
    check(input.version===version,'The draft has changed. Reopen the removal dialog to review it.',409)
    check(emailOf(input.confirm)===target.email,'Type the account email address to confirm removal.')
    if (entries.length) {
      check(typeof input.reassignTo==='string' && authors.some(person=>person.id===input.reassignTo),'Choose an active author who can edit all these entries.')
      const previous = site.settings?.permalink?.includes(':author') && {...site,pages:site.pages.map(page=>({...page}))}
      for (const page of entries) page.authorId=input.reassignTo
      if (previous) relink(site,previous)
    }
    // Preserve the identity for earlier bylines and revisions. Existing account
    // triggers also revoke sessions, application passwords and handoff links.
    const retire = ()=>{
      const result = db.prepare(`UPDATE accounts SET email=?,password='',disabled=1,bio='',url='',avatar='',adminLanguage='en',recoveryRequested=NULL
        WHERE id=? AND email=? AND password!='' AND owner=0`).run('removed-'+randomUUID()+'@example.invalid',target.id,target.email)
      check(result.changes,'Account changed. Reload People and try again.',409)
    }
    const saved = store.save(actor,{site,version},false,retire)
    profileChanged()
    return {reassigned:entries.length,version:saved.version}
  }
  function invitation(input:Input,replace:boolean) {
    const personInfo = person(input)
    check(!find.get(personInfo.email),'That email is already in use.',409)
    check(replace || !hasInvitation(personInfo.email),'This address already has an invitation. Review it in People.',409)
    check(isRole(input.role),'Choose a valid role.')
    return {...personInfo,role:input.role}
  }
  function inviteUser(actor:User,input:Input,replace=true) {
    requirePermission(actor,'admin')
    return deliverLink(actor,'invite',invitation(input,replace),input.delivery)
  }
  function inviteNetworkMember(actor:User,input:Input) {
    requirePermission(actor,'admin')
    const issuerId=readNetworkIssuer?.()
    check(actor.owner && !actor.application && !actor.local && issuerId && issuerId.startsWith('network:'+actor.id+':') &&
      input.role!=='administrator','Only the network owner can invite non-administrators.',403)
    return issueLink({id:issuerId},'invite',invitation(input,false))
  }
  function saveProfile(actor:CurrentUser,input:Input,email=actor.email,password:string|null=null) {
    const {name}=person({name:input.name,email})
    const {bio,url}=publicFields(input,actor)
    unique(email,actor.id)
    const avatar = avatarFor(actor,actor,input)
    const language=input.adminLanguage===undefined ? null : checkedLanguage(input.adminLanguage)
    db.prepare('UPDATE accounts SET name=?,email=?,bio=?,url=?,avatar=?,adminLanguage=coalesce(?,adminLanguage),password=coalesce(?,password) WHERE id=?')
      .run(name,email,bio,url,avatar,language,password,actor.id)
    if (name!==actor.name || bio!==actor.bio || url!==actor.url || avatar!==actor.avatar) profileChanged()
    return byId(actor.id)
  }
  async function handle(req:Request,res:Response,path:string,send:Send,body:Body) {
    if (path !== '/api/account' && !path.startsWith('/api/account/')) return false
    const route = path.slice('/api/account'.length)
    const reply = (status:number,data:unknown) => { send(status,data); return true }
    const read = ['GET','HEAD'].includes(req.method)
    let input:Input={}
    if (!read) {
      check(req.method === 'POST', 'Method not allowed.', 405)
      const origin = requestOrigin(req)
      check(req.headers.origin === origin && req.headers['x-plinth'] === 'editor', 'Only same-origin editor requests are allowed.', 403)
      const raw = await body(req, 8192)
      try { input = jsonObject(raw) } catch { check(false, 'Invalid JSON.') }
      check(input && typeof input === 'object' && !Array.isArray(input), 'Invalid account details.')
    }
    const actor = current(req)
    if (read && !route) return reply(200, {user:actor,registration:registrationOpen(),mailEnabled:!!mail,
      privacyURL:privacyURL(contentStore?.().published()?.site) || undefined})
    check(!actor?.application, 'Sign in through the browser to manage accounts.', 403)
    const source=requestAddress(req)
    if (!read && route==='/register') {
      check(registrationOpen(),'Registration is closed.',403)
      const {name,email} = person(input)
      throttle(email,'register',source)
      const password = await newPassword(input.password,source)
      check(registrationOpen(),'Registration is closed.',403)
      if (!hasInvitation(email)) {
        const result=db.prepare("INSERT OR IGNORE INTO accounts (id,name,email,password,role) VALUES (?,?,?,?,'subscriber')")
          .run(randomUUID(),name,email,password)
        if (result.changes) notify('signup')
      }
      return reply(202,{ok:true})
    }
    if (!read && route==='/recover') {
      const email = validEmail(input.email)
      throttle(email,'recover',source)
      await new Promise(done=>setTimeout(done,100))
      // Respond before looking up the address or waiting for a mail process.
      reply(202,{ok:true})
      if (!mail) requestReset.run(Date.now(),email)
      else {
        const target=visible(find.get(email))
        if (target && !target.disabled && !pendingReset.get(target.id,Date.now())) {
          // Public requests never invalidate a usable link or reveal delivery failures.
          if(resetMail(target.id,'site')) void deliverLink(target,'reset',target,'email').catch(()=>{})
          else requestReset.run(Date.now(),email)
        }
      }
      return true
    }
    if (!read && route==='/redeem') {
      await redeem(input,source)
      return reply(200,{ok:true})
    }
    if (!read && route === '/login') {
      const email = emailOf(input.email)
      const row = find.get(email)
      await verify('login',row,email,input.password,source)
      check(row,'Incorrect email or password.',401)
      const user = self(account.get(row.id))
      check(user && !user.disabled && user.email === email, 'Incorrect email or password.', 401)
      const challenge=factors.start(user.id)
      if(challenge) return reply(202,{challenge})
      setSession(req,res,user.id)
      return reply(200,{user})
    }
    if(!read && route==='/challenge') {
      const challenge=clean(input.challenge)
      const id=factors.challenged(challenge)
      const user=self(account.get(id))
      check(user && !user.disabled,'Sign in again to continue.',401)
      confirmFactor(req,res,id,'login',input.code,challenge)
      return reply(200,{user})
    }
    if (!requireUser(req,res,actor)) return true
    const stillSignedIn=()=>{
      check(current(req)?.id === actor.id, 'Sign in again to continue.', 401)
    }
    if (!read && route === '/setup') {
      check(actor.local, 'An owner already exists.', 409)
      const {name,email} = person(input)
      const language=checkedLanguage(input.adminLanguage===undefined?'en':input.adminLanguage)
      const password = await newPassword(input.password,source)
      check(!owner.get(), 'An owner already exists.', 409)
      const id = randomUUID()
      db.prepare("INSERT INTO accounts (id,name,email,password,role,owner,adminLanguage) VALUES (?,?,?,?,'administrator',1,?)").run(id,name,email,password,language)
      setSession(req,res,id)
      profileChanged()
      return reply(201,{user:self(account.get(id))})
    }
    if(read && route==='/security') {
      requirePermission(actor,'admin')
      const stats=select(db,`SELECT count(*) AS total,count(f.userId) AS protected,
        count(*) FILTER(WHERE a.role='administrator') AS admins,
        count(f.userId) FILTER(WHERE a.role='administrator') AS protectedAdmins,
        (SELECT count(*) FROM sessions WHERE expires>?) AS sessions,
        (SELECT count(*) FROM application_passwords) AS apps
        FROM accounts a LEFT JOIN account_totp f ON f.userId=a.id WHERE a.disabled=0 AND a.password!=''`,
        {total:'number',protected:'number',admins:'number',protectedAdmins:'number',sessions:'number',apps:'number'}).one(Date.now())
      return reply(200,{...stats,...activity,hasOwner:!!owner.get(),https:requestOrigin(req).startsWith('https://'),
        registration:registrationOpen(),keyAvailable:factors.keyAvailable()})
    }
    check(!actor.local, 'Create the owner account first.', 409)
    if(read && route==='/two-factor') return reply(200,factors.status(actor.id))
    if(!read && route.startsWith('/two-factor/')) {
      const action=route.slice('/two-factor/'.length)
      check(action==='setup' || action==='enable' || action==='disable' || action==='codes','Not found.',404)
      const session=digest(cookie(req)||'')
      if(action!=='enable') {
        await verify('reauth',account.get(actor.id),actor.id,input.currentPassword,source)
        stillSignedIn()
      }
      if(action==='setup') return reply(200,factors.setup(actor.id,session,actor.email,new URL(requestOrigin(req)).host))
      const {codes}=confirmFactor(req,res,actor.id,action,input.code,session)
      return reply(200,{codes,ok:true})
    }
    if (!read && route === '/logout') {
      db.prepare('DELETE FROM sessions WHERE hash=?').run(digest(cookie(req)||''))
      setSession(req,res,null)
      return reply(200,{user:null})
    }
    if ((read && route==='/sessions') || (!read && route==='/sessions/revoke')) {
      const currentHash = digest(cookie(req)||'')
      if (!read && input.id==='others') {
        db.prepare('DELETE FROM sessions WHERE userId=? AND hash!=?').run(actor.id,currentHash)
        return reply(200,{ok:true})
      }
      const sessions = select(db,'SELECT hash,expires FROM sessions WHERE userId=? AND expires>? ORDER BY expires DESC',{hash:'text',expires:'number'}).all(actor.id,Date.now())
      const sessionId = (hash:string)=>digest('manage-session:'+hash)
      if (read) return reply(200,{sessions:sessions.map(({hash,expires})=>({
        id:sessionId(hash),current:hash===currentHash,created:expires-lifetime*1000,expires
      }))})
      const target = sessions.find(item=>sessionId(item.hash)===input.id)
      check(target,'Session not found.',404)
      check(target.hash!==currentHash,'Use Sign out for this session.')
      db.prepare('DELETE FROM sessions WHERE userId=? AND hash=?').run(actor.id,target.hash)
      return reply(200,{ok:true})
    }
    if (!read && (route === '/profile' || route === '/password')) {
      const change = route === '/password'
      const {email} = change ? actor : person(input)
      const sensitive = change || email !== actor.email
      if (sensitive) await verify('reauth',account.get(actor.id),actor.id,input.currentPassword,source)
      const password = change ? await newPassword(input.password,source,true) : null
      stillSignedIn()
      saveProfile(actor,change ? {...actor} : input,email,password)
      if (sensitive) setSession(req,res,actor.id)
      return reply(200,{user:self(account.get(actor.id))})
    }
    if (route === '/apps') {
      if (read) return reply(200,{apps:db.prepare('SELECT id,name,created FROM application_passwords WHERE userId=? ORDER BY created DESC').all(actor.id)})
      const name = clean(input.name)
      check(name && name.length <= 80, 'Enter an application name of up to 80 characters.')
      await verify('reauth',account.get(actor.id),actor.id,input.currentPassword,source)
      stillSignedIn()
      const password = 'plinth_' + token()
      db.prepare('INSERT INTO application_passwords VALUES (?,?,?,?,?)').run(randomUUID(),actor.id,name,digest(password),new Date().toISOString())
      return reply(201,{password})
    }
    const revoke = route.match(/^\/apps\/([\w-]+)\/revoke$/)
    if (!read && revoke) {
      const result = db.prepare('DELETE FROM application_passwords WHERE id=? AND userId=?').run(revoke[1],actor.id)
      check(result.changes, 'Application password not found.', 404)
      return reply(200,{ok:true})
    }
    requirePermission(actor,'admin')
    if (read && route === '/users') {
      db.prepare('DELETE FROM account_links WHERE expires<=?').run(Date.now())
      const users = select(db,"SELECT * FROM accounts WHERE password!='' ORDER BY owner DESC,name COLLATE NOCASE",accountColumns).all()
        .map(row=>({...visible(row),recoveryRequested:row.recoveryRequested}))
      const links = db.prepare(`SELECT id,kind,userId,email,name,role,expires FROM account_links
        WHERE (? OR userId IS NOT ?) AND (issuerId NOT LIKE 'network:%' OR issuerId=?) ORDER BY expires`)
        .all(Number(actor.owner),owner.one().id,readNetworkIssuer?.() || null)
      return reply(200,{users,links,mailEnabled:!!mail})
    }
    if (!read && route==='/bulk') return reply(200,changeAccess(actor,input))
    const removal = route.match(/^\/users\/([\w-]+)\/(removal|remove)$/)
    if (removal) {
      check(read===(removal[2]==='removal'),'Method not allowed.',405)
      return reply(200,removeUser(actor,removal[1],read?undefined:input))
    }
    if (!read && route==='/invites') return reply(201,await inviteUser(actor,input))
    const reset = route.match(/^\/users\/([\w-]+)\/reset$/)
    if (!read && reset) {
      const target = byId(reset[1])
      check(target && !target.disabled,'Active account not found.',404)
      check(!target.owner && target.id!==actor.id,'Only the account holder can change this profile.',403)
      return reply(201,await deliverLink(actor,'reset',target,input.delivery))
    }
    const cancel = route.match(/^\/links\/([\w-]+)\/revoke$/)
    if (!read && cancel) {
      const result = db.prepare('DELETE FROM account_links WHERE id=? AND (? OR userId IS NOT ?)')
        .run(cancel[1],Number(actor.owner),owner.one().id)
      check(result.changes,'Link not found.',404)
      return reply(200,{ok:true})
    }
    const edit = route.match(/^\/users\/([\w-]+)$/)
    if (!read && (route === '/users' || edit)) {
      const id = edit ? edit[1] : randomUUID()
      const target = edit && managedUser(actor,id)
      const {name,email} = person(input)
      check(isRole(input.role), 'Choose a valid role.')
      check(input.disabled === undefined || typeof input.disabled === 'boolean', 'Choose a valid account status.')
      const password = !edit || input.password ? await newPassword(input.password,source,true) : null
      stillSignedIn()
      unique(email,id)
      if (target) {
        const disabled = input.disabled ?? target.disabled
        const {bio,url} = publicFields(input,target)
        const avatar = avatarFor(actor,target,input)
        const result = db.prepare("UPDATE accounts SET name=?,email=?,role=?,disabled=?,bio=?,url=?,avatar=?,password=coalesce(?,password) WHERE id=? AND password!=''")
          .run(name,email,input.role,Number(disabled),bio,url,avatar,password,id)
        check(result.changes,'Account no longer available.',409)
        if (name!==target.name || bio!==target.bio || url!==target.url || avatar!==target.avatar || input.role!==target.role || disabled!==target.disabled) profileChanged()
      } else {
        db.prepare('INSERT INTO accounts (id,name,email,password,role) VALUES (?,?,?,?,?)').run(id,name,email,password,input.role)
      }
      return reply(edit ? 200 : 201,{user:byId(id)})
    }
    return reply(404,{error:'Account route not found.'})
  }
  return {current,applicationUser,requireUser,handle,byId,listAuthors,publicProfile,recoveryKey,changeAccess,removeUser,inviteUser,inviteNetworkMember,
    updateProfile:(actor:CurrentUser,input:Input)=>saveProfile(actor,input),notifyModeration:()=>notify('moderation'),
    notifyForms:(nearCapacity:boolean)=>notify(nearCapacity?'formsCapacity':'forms'),
    limitOutgoing:(email:string)=>throttle(email,'outgoing','site')}
}
