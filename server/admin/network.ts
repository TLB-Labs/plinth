import type {Request,Response,Send,Body,DB,Accounts,User,Input,MediaPolicy} from '../types.ts'
import {openDatabase,select,type Row} from '../sqlite.ts'
import {record} from '../input.ts'
import type {createCMS as CMS} from '../../server.ts'
import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { can, createAccounts, newPassword, person } from './accounts.ts'
import { requestAddress, requestOrigin } from '../api/request-origin.ts'
import { uploadedBytes } from '../media/media.ts'

type NetworkOptions={db:DB;dir:string;accounts:Accounts;createCMS:typeof CMS;origin:()=>string;origins?:ReturnType<typeof networkOrigins>}
const siteColumns={slug:'text',name:'text',ownerId:'text',created:'text',suspended:'number',mediaPolicy:'text?'} as const
type Registration=Row<typeof siteColumns>
type Child={server:ReturnType<typeof CMS>;active:number;retire:boolean}
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const roles = ['editor','author','contributor','subscriber']
const mediaKinds=['image','audio','video','document','track','model']
function check(ok:unknown,message:string,status=400):asserts ok {
  if (!ok) throw Object.assign(new Error(message),{status})
}
function allowed(user?:User|null):user is User {
  return !!user?.owner && !user.local && !user.application && can(user,'admin')
}

function mediaSettings({quotaMiB=0,allowed=null}:{quotaMiB?:unknown;allowed?:unknown}):MediaPolicy {
  check(typeof quotaMiB==='number' && Number.isSafeInteger(quotaMiB) && quotaMiB>=0 && Number.isSafeInteger(quotaMiB*1048576),
    'Choose a non-negative whole number of MiB.')
  check(allowed===null || Array.isArray(allowed) && allowed.length && allowed.every(kind=>mediaKinds.includes(kind)) &&
    new Set(allowed).size===allowed.length,'Choose at least one valid upload category.')
  return {quotaMiB,allowed:allowed && allowed.length<mediaKinds.length?mediaKinds.filter(kind=>allowed.includes(kind)):null}
}
const mediaPolicy=(site:Registration)=>mediaSettings(site.mediaPolicy?JSON.parse(site.mediaPolicy):{})

function hostedOrigin(value:string) {
  let url
  try {url=new URL(value)} catch {}
  const labels=url?.hostname.split('.')
  check(url?.protocol==='https:' && value===url.origin && url.port!=='0' && url.hostname.length<=253 &&
    labels && labels.length>1 && labels.at(-1)!=='localhost' && /[a-z]/.test(labels.at(-1)||'') &&
    labels.every(part=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)),
    'Network sites require canonical HTTPS origins with distinct domain names.')
  return url
}

export function networkOrigins(primary?:string,mapping?:string) {
  if (mapping===undefined || mapping==='') return null
  check(primary && typeof mapping==='string','PLINTH_NETWORK_ORIGINS requires PLINTH_ORIGIN and a list of site=origin pairs.')
  const hostnames=new Set([hostedOrigin(primary).hostname])
  const bySlug=new Map<string,string>(),byHost=new Map<string,string>()
  for (const pair of mapping.split(',')) {
    const [slug,value,...extra]=pair.split('=')
    check(!extra.length && slug.length<=63 && slugPattern.test(slug) && !bySlug.has(slug),
      'Use a unique site key for each PLINTH_NETWORK_ORIGINS mapping.')
    const url=hostedOrigin(value)
    // Cookies are scoped by hostname, even when two HTTPS ports differ.
    check(!hostnames.has(url.hostname),'Each network site needs its own hostname.')
    hostnames.add(url.hostname)
    bySlug.set(slug,url.origin)
    byHost.set(url.host,slug)
  }
  return {bySlug,byHost}
}

export function createNetwork({db,dir,accounts,createCMS,origin,origins}:NetworkOptions) {
  db.exec(`CREATE TABLE IF NOT EXISTS network_sites (
    slug TEXT PRIMARY KEY, name TEXT NOT NULL, ownerId TEXT UNIQUE NOT NULL, created TEXT NOT NULL,
    suspended INTEGER NOT NULL DEFAULT 0
  );
  CREATE TRIGGER IF NOT EXISTS revoke_network_invites AFTER UPDATE OF password,email,role,disabled ON accounts
    WHEN OLD.owner=1 AND (NEW.password!=OLD.password OR NEW.email!=OLD.email OR NEW.role!=OLD.role OR NEW.disabled!=OLD.disabled)
    BEGIN DELETE FROM recovery_secret WHERE id=2; END;`)
  if(!db.prepare("SELECT 1 FROM pragma_table_info('network_sites') WHERE name='mediaPolicy'").get()) {
    db.exec('ALTER TABLE network_sites ADD COLUMN mediaPolicy TEXT')
  }
  const find = select(db,'SELECT * FROM network_sites WHERE slug=?',siteColumns)
  // Slot 1 is for local draft recovery. The independent network key in slot 2
  // also stays out of backups and is never copied to a child database.
  const signingKey=select(db,'SELECT value FROM recovery_secret WHERE id=2',{value:'blob'})
  function issuerFor(childOwnerId:string,create=false) {
    const primary=accounts.byId('local')
    if (!allowed(primary)) return null
    let key=signingKey.get()?.value
    if (!key && create) {
      db.prepare('INSERT OR IGNORE INTO recovery_secret VALUES(2,?)').run(randomBytes(32))
      key=signingKey.one().value
    }
    if (!key) return null
    const signature=createHmac('sha256',key).update(JSON.stringify(['network-invite-v1',primary.id,childOwnerId])).digest('hex')
    return 'network:'+primary.id+':'+signature
  }
  const children = new Map<string,Child>()
  const root = join(dir,'sites')
  const address = (slug:string)=>origins ? origins.bySlug.get(slug) : 'http://'+slug+'.localhost:'+new URL(origin()).port
  function directory(slug:string) {
    check(typeof slug==='string' && slug.length<=63 && slugPattern.test(slug),'Use a site address of up to 63 lowercase letters, numbers and single hyphens.')
    return join(root,slug)
  }
  function storage<T>(site:Registration,write:boolean,fn:(child:DB,owner:{name:string;id:string})=>T) {
    const folder = directory(site.slug)
    const file = join(folder,'plinth.sqlite')
    for (const path of [root,folder,join(folder,'uploads')]) {
      check(lstatSync(path,{throwIfNoEntry:false})?.isDirectory(),'The site directory is unavailable.',503)
    }
    check(lstatSync(file,{throwIfNoEntry:false})?.isFile(),'The site database is unavailable.',503)
    const child = new DatabaseSync(file,{readOnly:!write})
    try {
      child.exec('PRAGMA trusted_schema=OFF')
      const owner = select(child,"SELECT name,id FROM accounts WHERE owner=1 AND role='administrator' AND disabled=0 AND password!=''",{name:'text',id:'text'}).get()
      check(owner && owner.id===site.ownerId,'The site owner does not match the registered site.',503)
      return fn(child,owner)
    } finally {child.close()}
  }
  function summary(site:Registration) {
    const item = {slug:site.slug,name:site.name,origin:address(site.slug) || null,created:site.created,suspended:!!site.suspended}
    if (!item.origin) return {...item,available:false}
    try {
      return storage(site,false,(child,owner)=>{
        const {name} = select(child,"SELECT json_extract(draft,'$.name') AS name FROM site WHERE id=1",{name:'text'}).one()
        const {members} = select(child,'SELECT count(*) AS members FROM accounts WHERE disabled=0',{members:'number'}).one()
        const published = !!child.prepare('SELECT 1 FROM releases LIMIT 1').get()
        const media={...mediaPolicy(site),used:uploadedBytes(child)}
        return {...item,name,owner:owner.name,members,published,available:true,media}
      })
    } catch { return {...item,available:false} }
  }
  function childServer(slug:string,initialSiteName?:string) {
    const server = createCMS(directory(slug),{origin:address(slug),child:true,initialSiteName,mediaPolicy:()=>{
      const registered=find.get(slug)
      check(registered && !registered.suspended,'This site is unavailable.',503)
      return mediaPolicy(registered)
    },networkIssuer:()=>{
      const registered=find.get(slug)
      return registered && !registered.suspended ? issuerFor(registered.ownerId) : null
    }})
    const child={server,active:0,retire:false}
    children.set(slug,child)
    return child
  }
  function retire(slug:string) {
    const child = children.get(slug)
    if (!child) return
    if (child.active) {child.retire=true;return}
    children.delete(slug)
    child.server.close()
  }
  function dispatch(req:Request,res:Response) {
    const host = req.headers.host || ''
    let slug
    if (origins) {
      check(req.headersDistinct.host?.length===1,'Supply exactly one Host header.')
      slug=origins.byHost.get(host)
      if (!slug) return false
    } else {
      const match = host.match(/^([a-z0-9-]{1,63})\.localhost:(\d+)$/)
      if (!match || !slugPattern.test(match[1]) || 'http://'+host!==address(match[1])) return false
      slug=match[1]
    }
    const site = find.get(slug)
    if (!site) return false
    function unavailable(message:string) {
      res.writeHead(503,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
      res.end(message)
      return true
    }
    if (site.suspended) return unavailable('This site is suspended.')
    let child = children.get(site.slug)
    if (!child) {
      try {
        // Never let a missing or mismatched database fall back to an open local editor.
        storage(site,false,()=>{})
        child = childServer(site.slug)
      } catch { return unavailable('This site is unavailable. Contact the network owner.') }
    }
    child.active++
    const release = ()=>{
      res.off('finish',release)
      res.off('close',release)
      child.active--
      if (child.retire && !child.active) retire(site.slug)
    }
    res.once('finish',release)
    res.once('close',release)
    child.server.emit('request',req,res)
    return true
  }
  async function create(input:Input,req:Request,user:User) {
    const {slug} = input
    check(typeof slug==='string','Use a site address of up to 63 lowercase letters, numbers and single hyphens.')
    const folder = directory(slug)
    check(!origins || origins.bySlug.has(slug),'Choose an address approved by the server operator.',403)
    const name = typeof input.name==='string' && input.name.trim()
    check(name && name.length<=120,'Choose a site name of up to 120 characters.')
    check(record(input.owner),'Enter the site owner’s details.')
    const owner = person(input.owner)
    check(!find.get(slug),'This site address is already in use.',409)
    const password = await newPassword(input.owner.password,requestAddress(req))
    check(accounts.current(req)?.id===user.id,'Sign in again to create a site.',401)
    check(!find.get(slug),'This site address is already in use.',409)
    mkdirSync(root,{recursive:true,mode:0o700})
    check(lstatSync(root).isDirectory(),'The network directory is unavailable.',503)
    try { mkdirSync(folder,{mode:0o700}) }
    catch (error) {
      if (record(error) && error.code==='EEXIST') check(false,'Storage already exists for that site address.',409)
      throw error
    }
    try {
      const ownerId = randomUUID()
      const child = openDatabase(join(folder,'plinth.sqlite'))
      try {
        createAccounts(child)
        child.prepare("INSERT INTO accounts (id,name,email,password,role,owner) VALUES (?,?,?,?,'administrator',1)")
          .run(ownerId,owner.name,owner.email,password)
      } finally {child.close()}
      childServer(slug,name)
      db.prepare('INSERT INTO network_sites (slug,name,ownerId,created) VALUES (?,?,?,?)')
        .run(slug,name,ownerId,new Date().toISOString())
    } catch (error) {
      retire(slug)
      // This request exclusively created the directory. No registered site is deleted.
      rmSync(folder,{recursive:true})
      throw error
    }
    return summary(find.one(slug))
  }
  const pendingInvite=`kind='invite' AND userId IS NULL AND role IN (${roles.map(()=>'?').join(',')})
    AND expires>? AND (issuerId NOT LIKE 'network:%' OR issuerId=?)`
  function members(site:Registration) {
    return storage(site,false,child=>{
      const members=child.prepare(`
        SELECT id,name,role,owner,disabled FROM accounts WHERE password!='' ORDER BY owner DESC,name COLLATE NOCASE`)
        .all().map(row=>({...row,owner:!!row.owner,disabled:!!row.disabled}))
      const invites=site.suspended?[]:child.prepare(`SELECT id,name,role,expires,
        substr(email,1,1)||'•••@'||substr(email,instr(email,'@')+1,1)||'•••' AS recipient
        FROM account_links WHERE ${pendingInvite} ORDER BY expires`)
        .all(...roles,Date.now(),issuerFor(site.ownerId))
      return {members,invites}
    })
  }
  function invite(site:Registration,user:User,input:Input) {
    check(typeof input.role==='string' && roles.includes(input.role),'Invite administrators from the site’s People screen.',403)
    check(Object.keys(input).every(key=>['name','email','role'].includes(key)),'Use a private invitation with a name, email and role.')
    return storage(site,true,child=>{
      const networkIssuer=()=>issuerFor(site.ownerId,true)
      const people=createAccounts(child,undefined,undefined,undefined,{networkIssuer})
      // Reserve the address and mint the single-use link under the same write lock.
      child.exec('BEGIN IMMEDIATE')
      try {
        const result=people.inviteNetworkMember(user,input)
        child.exec('COMMIT')
        return {link:address(site.slug)+result.link,expires:result.expires}
      } catch (error) {child.exec('ROLLBACK');throw error}
    })
  }
  function revokeInvite(site:Registration,id:string) {
    storage(site,true,child=>{
      const result=child.prepare(`DELETE FROM account_links WHERE id=? AND ${pendingInvite}`)
        .run(id,...roles,Date.now(),issuerFor(site.ownerId))
      check(result.changes,'Invitation unavailable. Reload the member list.',404)
    })
  }
  function updateMember(site:Registration,id:string,input:Input) {
    check(typeof input.role==='string' && roles.includes(input.role) && typeof input.disabled==='boolean','Choose a valid role and membership status.')
    const {role,disabled}=input
    storage(site,true,child=>{
      const target = select(child,"SELECT owner,role,disabled FROM accounts WHERE id=? AND password!=''",{owner:'number',role:'role',disabled:'number'}).get(id)
      check(target,'Member not found.',404)
      check(!target.owner && roles.includes(target.role),'Manage administrators on their own site.',403)
      check(record(input.previous) && input.previous.role===target.role && input.previous.disabled===!!target.disabled,'Membership changed. Reload the member list.',409)
      // The same account triggers used by People revoke credentials and pending links.
      const changed = child.prepare(`UPDATE accounts SET role=?,disabled=?
        WHERE id=? AND owner=0 AND role=? AND disabled=? AND password!=''`)
        .run(role,Number(disabled),id,target.role,target.disabled)
      check(changed.changes,'Membership changed. Reload the member list.',409)
    })
    retire(site.slug)
  }
  async function handle(req:Request,res:Response,send:Send,body:Body,user:User) {
    check(allowed(user),'Only the primary site owner can manage the network.',403)
    const path = req.url.split('?')[0]
    const read = ['GET','HEAD'].includes(req.method)
    let input:Input={}
    if (!read) {
      check(req.method==='POST','Method not allowed.',405)
      check(req.headers.origin===requestOrigin(req) && req.headers['x-plinth']==='editor','Only same-origin editor requests are allowed.',403)
      const raw = await body(req,8192)
      try {input=JSON.parse(raw.toString())} catch {check(false,'Invalid JSON.')}
      check(input && typeof input==='object' && !Array.isArray(input),'Invalid network details.')
      check(accounts.current(req)?.id===user.id,'Sign in again to continue.',401)
    }
    if (path==='/api/network') {
      if (read) {
        const sites=select(db,'SELECT * FROM network_sites ORDER BY slug',siteColumns).all().map(summary)
        const addresses=origins ? [...origins.bySlug].filter(([slug])=>!find.get(slug)).map(([slug,origin])=>({slug,origin})) : undefined
        return send(200,{sites,addresses})
      }
      return send(201,{site:await create(input,req,user)})
    }
    const inviteRoute=path.match(/^\/api\/network\/([a-z0-9-]+)\/invites(?:\/([\w-]+)\/revoke)?$/)
    const match = inviteRoute || path.match(/^\/api\/network\/([a-z0-9-]+)\/(suspend|restore|members|media)(?:\/([\w-]+))?$/)
    const site = match && find.get(match[1])
    check(match && site && address(site.slug),'Site not found.',404)
    if (inviteRoute) {
      check(!read,'Use POST to manage invitations.',405)
      check(!site.suspended,'Restore this site before managing invitations.',409)
      if (!inviteRoute[2]) return send(201,invite(site,user,input))
      revokeInvite(site,inviteRoute[2])
      return send(200,{ok:true})
    }
    const [,slug,action,id] = match
    if(action==='media') {
      check(!read && !id,'Use POST to change media limits.',405)
      check(Object.keys(input).every(key=>['quotaMiB','allowed','previous'].includes(key)) &&
        ('quotaMiB' in input || 'allowed' in input),'Choose media limits.')
      storage(site,false,()=>{})
      const current=mediaPolicy(site)
      if(input.previous!==undefined) {
        check(record(input.previous) &&
          JSON.stringify(mediaSettings(input.previous))===JSON.stringify(current),'Media limits changed. Reload the network.',409)
      }
      const policy=mediaSettings({...current,...input})
      db.prepare('UPDATE network_sites SET mediaPolicy=? WHERE slug=?').run(JSON.stringify(policy),slug)
      return send(200,{site:summary(find.one(slug))})
    }
    if (action==='members') {
      if (read && !id) return send(200,members(site))
      check(!read && id,'Choose a member to update.',405)
      updateMember(site,id,input)
      return send(200,members(site))
    }
    check(!read && !id,'Use POST to change a site’s status.',405)
    if (action==='restore') storage(site,false,()=>{})
    db.prepare('UPDATE network_sites SET suspended=? WHERE slug=?').run(Number(action==='suspend'),slug)
    if (action==='suspend') retire(slug)
    return send(200,{site:summary(find.one(slug))})
  }
  function close() {
    for (const slug of children.keys()) retire(slug)
  }
  return {allowed,dispatch,handle,close}
}
