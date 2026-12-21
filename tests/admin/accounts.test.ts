import type {TestContext} from 'node:test'
import {IncomingMessage,ServerResponse} from 'node:http'
import {Socket} from 'node:net'
import {errorStatus,message} from '../../server/input.ts'
import type {Role,User,EditorState,MediaItem} from '../../types/admin.ts'
import type {Site} from '../../types/content.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { can, createAccounts, requirePermission } from '../../server/admin/accounts.ts'
import { createCMS } from '../../server.ts'
import {publishSite} from '../helpers/http.ts'
import {totp} from '../../server/admin/two-factor.ts'
import {authenticator} from '../helpers/authenticator.ts'
import { block } from '../../public/blocks/model.ts'

const owner = {name:'Owner',email:'owner@example.test',password:'the first strong passphrase'}
const writer = {name:'Writer',email:'writer@example.test',password:'the second strong passphrase',role:'author'}
const next = 'a different long passphrase'

type AccountReply={
  enabled:boolean,remaining:number,secret:string,qr:string,codes:string[],challenge:string,keyAvailable:boolean,
  protectedAdmins:number,protected:number,codeFailures:number,limited:number,recoveries:number,
  status:number,headers:Record<string,string>,cookie:string,registration:boolean,error:string,changed:number,
  user:User & {password?:never,recoveryRequested?:never},users:(User & {recoveryRequested?:number|null})[],
  link:string,links:{id:string,hash?:never}[],apps:{id:string}[],password:string,
  sessions:{id:string,current:boolean,created:number,expires:number}[]
}
function accountRequest(cookie?:string|null,authorization?:string) {
  const req=Object.assign(new IncomingMessage(new Socket()),{url:'/api/account',method:'GET'})
  req.headers={cookie:cookie || undefined,authorization}
  return req
}

function context(t:TestContext,legacy='',registration?:()=>boolean,profileChanged?:()=>void) {
  const dir = mkdtempSync(join(tmpdir(),'plinth-accounts-'))
  const db = new DatabaseSync(join(dir,'plinth.sqlite'))
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true})})
  const saved = process.env.PLINTH_PASSWORD
  process.env.PLINTH_PASSWORD = legacy
  const accounts = createAccounts(db,registration,profileChanged)
  if (saved === undefined) delete process.env.PLINTH_PASSWORD
  else process.env.PLINTH_PASSWORD = saved
  async function call(route:string,data?:object,cookie?:string|null,headers:Record<string,string>={},source='127.0.0.1') {
    const req=accountRequest(cookie,headers.authorization)
    Object.defineProperty(req.socket,'remoteAddress',{value:source})
    req.url+=route
    req.method=data===undefined?'GET':'POST'
    Object.assign(req.headers,{host:'localhost:5000',origin:'http://localhost:5000','x-plinth':'editor'},headers)
    const res=new ServerResponse(req)
    const result:Partial<AccountReply>={}
    const send=(status:number,body:unknown)=>{Object.assign(result,{status},body)}
    try {
      assert.equal(await accounts.handle(req,res,req.url,send,async()=>Buffer.from(JSON.stringify(data))),true)
    } catch (error) {
      if (!errorStatus(error,0)) throw error
      send(errorStatus(error),{error:message(error)})
    } finally {req.socket.destroy()}
    result.status??=res.statusCode
    const header=res.getHeader('set-cookie')
    if(typeof header==='string') {
      result.headers={'Set-Cookie':header}
      result.cookie=header.split(';')[0]
    }
    return result
  }
  return {accounts,db,dir,call}
}

test('page permissions are scoped by role, ownership, type and publication status',()=>{
  const draft = {type:'post',authorId:'a',draft:true}
  const user = (role:Role)=>({id:'a',role})
  const contributor = user('contributor'), author = user('author')
  for (const role of ['administrator','editor','author','contributor','subscriber'] as const) {
    const actor = user(role)
    assert.equal(can(actor,'admin'),role==='administrator')
    assert.equal(can(actor,'site'),['administrator','editor'].includes(role))
    assert.equal(can(actor,'review'),can(actor,'site'))
    assert.equal(can(actor,'upload'),!['contributor','subscriber'].includes(role))
    assert.equal(can(actor,'write'),role!=='subscriber')
    for (const action of ['edit','delete','publish','readPrivate']) {
      assert.equal(can(actor,action,{...draft,authorId:'b'}),can(actor,'site'))
      assert.equal(can(actor,action,{...draft,type:'page'}),can(actor,'site'))
      assert.equal(can(actor,action,draft),role!=='subscriber' && (role!=='contributor' || ['edit','delete'].includes(action)))
    }
  }
  for (const fields of [{draft:false},{publishAt:'2026-01-01'},{visibility:'private'},{visibility:'password'},{trashedAt:'2026-01-01'}] as const) {
    assert.equal(can(contributor,'edit',{...draft,...fields}),false)
  }
  assert.equal(can(author,'publish',{...draft,draft:false}),true)
  assert.equal(can(null,'write'),false)
  assert.equal(can({...author,disabled:true},'write'),false)
  assert.equal(can(user('administrator'),'typo'),false)
  assert.throws(()=>requirePermission(contributor,'publish',draft),{status:403})
})

test('owner setup locks local access, stores no plaintext, and logout and expiry invalidate sessions',async t=>{
  const {accounts,call,db} = context(t)
  assert.equal((await call('')).user!.local,true)
  assert.equal((await call('/setup',owner,null,{origin:'http://other.test'})).status,403)
  assert.equal((await call('/setup',owner,null,{'x-plinth':''})).status,403)
  assert.equal((await call('/setup',{...owner,password:'short'})).status,400)
  const first = await call('/setup',{...owner,role:'subscriber'})
  assert.equal(first.status,201)
  assert.equal(first.user!.owner,true)
  assert.equal(first.user!.role,'administrator')
  assert.match(first.headers!['Set-Cookie'],/HttpOnly; SameSite=Strict/)
  assert.equal(first.user!.password,undefined)
  assert.match(String(db.prepare('SELECT password FROM accounts').get()!.password),/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{64}$/)
  assert.notEqual(db.prepare('SELECT hash FROM sessions').get()!.hash,first.cookie!.split('=')[1])
  assert.equal((await call('')).user,null)
  assert.equal((await call('/setup',writer,first.cookie)).status,409)
  assert.equal((await call('/users',undefined)).status,401)
  assert.equal(accounts.byId(first.user!.id)?.name,owner.name)
  assert.equal((await call('/logout',{},first.cookie)).user,null)
  assert.equal((await call('',undefined,first.cookie)).user,null)
  const login = await call('/login',{...owner,email:' OWNER@EXAMPLE.TEST '})
  assert.equal(login.user!.id,first.user!.id)
  db.exec('UPDATE sessions SET expires=0')
  assert.equal((await call('',undefined,login.cookie)).user,null)
})

test('legacy password must be supplied for setup and stops granting access afterward',async t=>{
  const {call} = context(t,'legacy')
  const auth = {authorization:'Basic '+Buffer.from('admin:legacy').toString('base64')}
  assert.equal((await call('/setup',owner)).status,401)
  assert.equal((await call('',undefined,null,auth)).user!.local,true)
  const first = await call('/setup',owner,null,auth)
  assert.equal(first.status,201)
  assert.equal((await call('',undefined,null,auth)).user,null)
  assert.equal((await call('',undefined,first.cookie,auth)).user!.id,first.user!.id)
})

test('profile and admin updates cannot bypass roles, lock out the owner or leave stale credentials',async t=>{
  const {call,accounts} = context(t)
  const first = await call('/setup',owner)
  const add = await call('/users',writer,first.cookie)
  assert.equal(add.status,201)
  const route = '/users/'+add.user!.id
  assert.equal((await call('/users',{...writer,email:owner.email},first.cookie)).status,409)
  const login = await call('/login',writer)
  assert.equal((await call('/users',undefined,login.cookie)).status,403)
  assert.equal((await call(route,{...writer,role:'administrator'},login.cookie)).status,403)
  const profile = await call('/profile',{...writer,name:'New name',role:'administrator',owner:true},login.cookie)
  assert.equal(profile.user!.name,'New name')
  assert.equal(profile.user!.role,'author')
  assert.equal(profile.user!.owner,false)
  assert.equal((await call('/profile',{...writer,email:'other@example.test'},login.cookie)).status,401)
  const credentials = {name:'Publishing client',currentPassword:writer.password}
  const app = await call('/apps',credentials,login.cookie)
  const auth = {authorization:'Bearer '+app.password}
  assert.equal((await call('',undefined,null,auth)).user!.application,true)
  assert.equal((await call('/profile',writer,null,auth)).status,403)
  const apps = (await call('/apps',undefined,login.cookie)).apps!
  assert.deepEqual(Object.keys(apps[0]),['id','name','created'])
  const revoke = '/apps/'+apps[0].id+'/revoke'
  assert.equal((await call(revoke,{},first.cookie)).status,404)
  assert.equal((await call(revoke,{},login.cookie)).status,200)
  assert.equal((await call('',undefined,null,auth)).user,null)
  const other = await call('/apps',credentials,login.cookie)
  assert.equal((await call(route,{...writer,password:'',role:'administrator'},first.cookie)).status,200)
  assert.equal((await call('',undefined,login.cookie)).user,null)
  assert.equal((await call('',undefined,null,{authorization:'Bearer '+other.password})).user,null)
  const second = await call('/login',writer)
  assert.equal((await call('/users/'+first.user!.id,writer,second.cookie)).status,403)
  assert.equal((await call(route,writer,second.cookie)).status,403)
  assert.equal((await call(route,{...writer,disabled:true,password:next},first.cookie)).status,200)
  assert.equal((await call('',undefined,second.cookie)).user,null)
  assert.equal((await call('/login',{...writer,password:next})).status,401)
  assert.equal(accounts.listAuthors().length,1)
  assert.equal(accounts.listAuthors([{authorId:'local'}]).length,1)
  assert.deepEqual(accounts.listAuthors([{authorId:add.user!.id}]).find(a=>a.id===add.user!.id),
    {id:add.user!.id,name:writer.name,role:writer.role,disabled:true})
  assert.equal(accounts.byId(add.user!.id)?.disabled,true)
  assert.equal(accounts.publicProfile(add.user!.id)?.bio,'')
  assert.equal((await call(route,{...writer,password:'',disabled:false},first.cookie)).status,200)
  assert.equal((await call('/login',writer)).status,401)
  assert.equal((await call('/login',{...writer,password:next})).status,200)
  assert.ok(!Object.hasOwn(accounts.listAuthors()[1],'email'))
})

test('changing your password rotates the session, and local recovery revokes access',async t=>{
  const {call,dir} = context(t)
  const first = await call('/setup',owner)
  const login = await call('/login',owner)
  assert.equal((await call('/password',{password:next},first.cookie)).status,401)
  const result = await call('/password',{password:next,currentPassword:owner.password},first.cookie)
  assert.equal(result.status,200)
  for (const cookie of [first.cookie,login.cookie]) assert.equal((await call('',undefined,cookie)).user,null)
  assert.equal((await call('',undefined,result.cookie)).user!.id,first.user!.id)
  const reset = spawnSync(process.execPath,['scripts/reset-password.ts',owner.email],{
    input:owner.password+'\n',env:{...process.env,PLINTH_DATA:dir},encoding:'utf8'})
  assert.equal(reset.status,0,reset.stderr)
  assert.equal((await call('',undefined,result.cookie)).user,null)
  assert.equal((await call('/login',owner)).status,200)
})

test('unknown addresses and wrong passwords share the same login error and retry limit',async t=>{
  const {call} = context(t)
  await call('/setup',owner)
  const wrong = await call('/login',{...owner,password:'wrong'})
  for (let attempt=0;attempt<6;attempt++) {
    const unknown = await call('/login',writer)
    assert.equal(unknown.status,401)
    assert.equal(unknown.error,wrong.error)
  }
  assert.equal((await call('/login',writer)).status,429)
  assert.equal((await call('/login',writer,null,{},'192.0.2.2')).status,429)
  assert.equal((await call('/login',owner)).status,200)
})

test('a signed-in owner can secure the account during a login restriction without skipping verification',async t=>{
  const {call}=context(t)
  const session=await call('/setup',owner)
  const {cookie}=session
  await call('/users',writer,cookie)
  const login=()=>call('/login',owner)
  for(let n=0;n<6;n++) assert.equal((await call('/login',{...owner,password:'invalid'})).status,401)
  assert.equal((await login()).status,429)
  assert.equal((await call('/login',writer)).status,200)
  assert.equal((await call('/password',{currentPassword:'invalid',password:next},cookie)).status,401)
  const changed=await call('/password',{currentPassword:owner.password,password:next},cookie)
  assert.equal(changed.status,200)
  assert.equal((await call('/login',{...owner,password:next})).status,429)
  assert.equal((await call('/apps',{currentPassword:next,name:'Reader'},changed.cookie)).status,201)
  assert.equal((await call('/apps',undefined,cookie)).status,401)
})

test('sensitive changes share a bounded per-account reauthentication window independent of login',async t=>{
  const {call}=context(t)
  const {cookie}=await call('/setup',owner)
  for(let n=0;n<6;n++) {
    const result=await call(n%2?'/two-factor/setup':'/apps',{name:'Reader',currentPassword:'incorrect'},cookie,{},'counter-'+n)
    assert.equal(result.status,401)
  }
  const fresh=await call('/login',owner)
  assert.equal(fresh.status,200)
  assert.equal((await call('/password',{currentPassword:owner.password,password:next},fresh.cookie,{},'other')).status,429)
  assert.deepEqual((await call('/apps',undefined,cookie)).apps,[])
})

test('a short burst from a shared network waits for capacity and workers return their slots',async t=>{
  const {call}=context(t)
  await call('/setup',owner)
  const login=(source:string)=>call('/login',owner,null,{},source)
  const a='192.0.2.1',b='192.0.2.2',c='192.0.2.3'
  const results=await Promise.all([login(a),login(a),login(a),login(b),login(b),login(c)])
  assert.deepEqual(results.map(result=>result.status),[200,200,200,200,200,200])
  assert.equal((await login(c)).status,200)
})

test('a full minute of requests from one source leaves account links usable elsewhere',async t=>{
  const {call}=context(t)
  const setup=await call('/setup',owner)
  const invite=await call('/invites',writer,setup.cookie)
  const claim=redemption(invite)
  for(let i=0;i<30;i++) {
    assert.equal((await call('/redeem',{...claim,token:'expired-fixture-'+i})).status,400)
  }
  assert.equal((await call('/redeem',claim)).status,429)
  assert.equal((await call('/redeem',claim,null,{},'192.0.2.2')).status,200)
})

function redemption(result:{link?:string},password=next) {
  const [kind,token] = result.link!.split('#')[1].split('=')
  return {kind,token,password}
}

test('upgrades existing account tables and preserves bylines across repeated initialization',t=>{
  const db = new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec(`CREATE TABLE accounts (id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,role TEXT NOT NULL,owner INTEGER NOT NULL DEFAULT 0,disabled INTEGER NOT NULL DEFAULT 0);
    INSERT INTO accounts VALUES ('admin','Old owner','old@example.test','old-hash','administrator',1,0);`)
  createAccounts(db)
  const accounts = createAccounts(db)
  assert.deepEqual(accounts.publicProfile('local'),{id:'local',name:'Old owner',bio:'',url:''})
  assert.equal(accounts.byId('admin')?.email,'old@example.test')
  assert.equal(accounts.byId('admin')?.avatar,'')
  assert.equal(db.prepare('SELECT adminLanguage FROM accounts').get()!.adminLanguage,'en')
  assert.equal(db.prepare('SELECT recoveryRequested FROM accounts').get()!.recoveryRequested,null)
  assert.equal(accounts.publicProfile('missing'),null)
})

test('registration is opt-in after setup, never grants privileges, and leaves existing addresses alone',async t=>{
  let enabled=true
  const {call,db} = context(t,'',()=>enabled)
  assert.equal((await call('')).registration,false)
  assert.equal((await call('/register',writer)).status,403)
  const first = await call('/setup',owner)
  enabled=false
  assert.equal((await call('/register',writer)).status,403)
  enabled=true
  assert.equal((await call('')).registration,true)
  const data = {...writer,role:'administrator',owner:true,local:true}
  const register = await call('/register',data)
  const duplicate = await call('/register',{...data,password:next})
  assert.equal(register.status,202)
  assert.deepEqual(register,duplicate)
  assert.equal(register.cookie,undefined)
  const signed = await call('/login',writer)
  assert.equal(signed.user!.role,'subscriber')
  assert.equal(signed.user!.owner,false)
  assert.equal((await call('/users',undefined,signed.cookie)).status,403)
  assert.equal((await call('/invites',writer,signed.cookie)).status,403)
  assert.equal((await call('/register',owner,null,{origin:'https://elsewhere.test'})).status,403)
  assert.equal((await call('/invites',writer,first.cookie)).status,409)
  assert.equal(db.prepare('SELECT count(*) AS n FROM accounts').get()!.n,2)
})

test('invitations reserve an email, expire, can be replaced or revoked and are safe against double redemption',async t=>{
  const {call,db} = context(t,'',()=>true)
  const first = await call('/setup',owner)
  const invite = ()=>call('/invites',writer,first.cookie)
  assert.equal((await call('/invites',{...writer,role:'superuser'},first.cookie)).status,400)
  const original = await invite()
  assert.equal(original.status,201)
  assert.match(original.link!,/^\/admin\/login#invite=[A-Za-z0-9_-]{43}$/)
  assert.equal((await call('/register',writer)).status,202)
  assert.equal(db.prepare('SELECT id FROM accounts WHERE email=?').get(writer.email),undefined)
  const replacement = await invite()
  assert.equal((await call('/redeem',redemption(original))).status,400)
  const {links} = await call('/users',undefined,first.cookie)
  assert.ok(links)
  assert.equal(links.length,1)
  assert.equal(links[0].hash,undefined)
  assert.equal(JSON.stringify(links).includes(redemption(replacement).token),false)
  assert.equal((await call('/links/'+links[0].id+'/revoke',{},first.cookie)).status,200)
  assert.equal((await call('/redeem',redemption(replacement))).status,400)
  const expired = await invite()
  db.exec('UPDATE account_links SET expires=0')
  assert.equal((await call('/redeem',redemption(expired))).status,400)
  const active = await invite()
  const payload = {...redemption(active),role:'administrator',email:owner.email,owner:true}
  assert.notEqual(db.prepare('SELECT hash FROM account_links').get()!.hash,payload.token)
  assert.equal((await call('/redeem',payload,null,{'x-plinth':''})).status,403)
  const responses = await Promise.all([call('/redeem',payload),call('/redeem',payload)])
  assert.deepEqual(responses.map(result=>result.status).sort(),[200,400])
  assert.ok(responses.every(result=>!result.cookie))
  const login = await call('/login',{...writer,password:next})
  assert.equal(login.user!.email,writer.email)
  assert.equal(login.user!.role,writer.role)
  assert.equal(login.user!.owner,false)
  assert.equal((await call('/users',undefined,first.cookie)).links!.length,0)
})

test('recovery requests are indistinguishable and a reset revokes all credentials without automatic sign-in',async t=>{
  const {call,db} = context(t)
  const first = await call('/setup',owner)
  const {user} = await call('/users',writer,first.cookie)
  const login = await call('/login',writer)
  const hidden = await call('/recover',{email:'missing@example.test'})
  assert.equal(hidden.status,202)
  assert.deepEqual(await call('/recover',{email:writer.email}),hidden)
  assert.deepEqual(await call('/recover',{email:owner.email}),hidden)
  assert.equal((await call('',undefined,login.cookie)).user!.recoveryRequested,undefined)
  const requests = (await call('/users',undefined,first.cookie)).users!.filter(u=>u.recoveryRequested)
  assert.deepEqual(requests.map(u=>u.id),[user!.id])
  const path = '/users/'+user!.id+'/reset'
  assert.equal((await call(path,{},login.cookie)).status,403)
  assert.equal((await call('/users/'+first.user!.id+'/reset',{},first.cookie)).status,403)
  const app = await call('/apps',{name:'client',currentPassword:writer.password},login.cookie)
  const reset = await call(path,{},first.cookie)
  assert.equal(reset.status,201)
  assert.match(reset.link!,/^\/admin\/login#reset=/)
  assert.equal(db.prepare('SELECT recoveryRequested FROM accounts WHERE id=?').get(user!.id)!.recoveryRequested,null)
  assert.equal((await call('/login',writer)).status,200)
  assert.equal((await call('/redeem',{...redemption(reset),kind:'invite'})).status,400)
  assert.equal((await call('/redeem',redemption(reset,'short'))).status,400)
  const updated = await call('/redeem',redemption(reset))
  assert.equal(updated.status,200)
  assert.equal(updated.cookie,undefined)
  assert.equal((await call('/redeem',redemption(reset))).status,400)
  assert.equal((await call('',undefined,login.cookie)).user,null)
  assert.equal((await call('',undefined,null,{authorization:'Bearer '+app.password})).user,null)
  assert.equal((await call('/login',writer)).status,401)
  assert.equal((await call('/login',{...writer,password:next})).status,200)
})

test('security changes invalidate handoff links issued to or by that account',async t=>{
  const {call} = context(t)
  const first = await call('/setup',owner)
  const target = (await call('/users',writer,first.cookie)).user
  const reset = await call('/users/'+target!.id+'/reset',{},first.cookie)
  const invite = await call('/invites',{...writer,email:'new@example.test'},first.cookie)
  await call('/users/'+target!.id,{...target,disabled:true},first.cookie)
  assert.equal((await call('/redeem',redemption(reset))).status,400)
  assert.equal((await call('/users/'+target!.id+'/reset',{},first.cookie)).status,404)
  assert.deepEqual(await call('/recover',{email:writer.email}),await call('/recover',{email:'missing@example.test'}))
  await call('/password',{password:next,currentPassword:owner.password},first.cookie)
  assert.equal((await call('/redeem',redemption(invite))).status,400)
})

test('profiles expose only public fields, validate URLs and refresh public bylines after edits',async t=>{
  let refreshes=0
  const {call,accounts} = context(t,'',undefined,()=>refreshes++)
  const first = await call('/setup',owner)
  const data = {name:'A new name',email:owner.email,bio:'An architect and editor.',url:'https://example.test/work'}
  for (const url of ['javascript:alert(1)','https://secret:password@example.test','/relative','https://','https://example.\ntest/']) {
    assert.equal((await call('/profile',{...data,url},first.cookie)).status,400)
  }
  const profile = await call('/profile',data,first.cookie)
  assert.equal(profile.status,200)
  assert.deepEqual(accounts.publicProfile(first.user!.id),{id:first.user!.id,name:data.name,bio:data.bio,url:data.url})
  assert.equal(accounts.publicProfile('local')?.name,data.name)
  assert.equal(refreshes,2)
  await call('/profile',{name:data.name,email:data.email},first.cookie)
  assert.equal(accounts.byId(first.user!.id)?.bio,data.bio)
  assert.equal(refreshes,2)
})

test('the dashboard language belongs to the current account and stays out of public and team data',async t=>{
  let refreshes=0
  const {call,accounts}=context(t,'',undefined,()=>refreshes++)
  assert.equal((await call('/setup',{...owner,adminLanguage:'unknown'})).status,400)
  const first=await call('/setup',{...owner,adminLanguage:'de'})
  assert.equal(first.user!.adminLanguage,'de')
  const member=await call('/users',{...writer,adminLanguage:'es'},first.cookie)
  const login=await call('/login',writer)
  assert.equal(login.user!.adminLanguage,'en')
  const profile={name:writer.name,email:writer.email}
  for(const adminLanguage of ['unsupported','fr-FR','constructor',null,['fr']]) {
    assert.equal((await call('/profile',{...profile,adminLanguage},login.cookie)).status,400)
  }
  const saved=await call('/profile',{...profile,adminLanguage:'fr'},login.cookie)
  assert.equal(saved.user!.adminLanguage,'fr')
  assert.equal((await call('/profile',profile,login.cookie)).user!.adminLanguage,'fr')
  assert.equal(refreshes,1)
  const edited=await call('/users/'+member.user!.id,{...member.user,adminLanguage:'es'},first.cookie)
  assert.equal(edited.status,200)
  assert.equal((await call('',undefined,login.cookie)).user!.adminLanguage,'fr')
  assert.equal((await call('',undefined,first.cookie)).user!.adminLanguage,'de')
  assert.equal((await call('/login',writer)).user!.adminLanguage,'fr')
  const team=await call('/users',undefined,first.cookie)
  for(const person of [member.user,edited.user,accounts.byId(login.user!.id),accounts.publicProfile(login.user!.id),
    ...accounts.listAuthors(),...team.users!]) assert.ok(person && !Object.hasOwn(person,'adminLanguage'))
})

test('session management lists only the caller’s sessions and revokes one or all others',async t=>{
  const {call,db} = context(t)
  const first = await call('/setup',owner)
  await call('/users',writer,first.cookie)
  const writerLogin = await call('/login',writer)
  const other = await call('/login',owner)
  const list = async (cookie?:string)=>(await call('/sessions',undefined,cookie)).sessions!
  const sessions = await list(first.cookie)
  assert.equal(sessions.length,2)
  assert.equal(sessions.filter(item=>item.current).length,1)
  assert.equal((await list(writerLogin.cookie)).length,1)
  assert.ok(sessions.every(item=>item.created<item.expires))
  for (const row of db.prepare('SELECT hash FROM sessions').all()) assert.equal(JSON.stringify(sessions).includes(String(row.hash)),false)
  const id = sessions.find(item=>!item.current)!.id
  assert.equal((await call('/sessions/revoke',{id},writerLogin.cookie)).status,404)
  assert.equal((await call('/sessions/revoke',{id},other.cookie)).status,400)
  assert.equal((await call('/sessions/revoke',{id},first.cookie)).status,200)
  assert.equal((await call('',undefined,other.cookie)).user,null)
  const again = await call('/login',owner)
  assert.equal((await call('/sessions/revoke',{id:'others'},first.cookie)).status,200)
  assert.equal((await call('',undefined,again.cookie)).user,null)
  assert.equal((await list(first.cookie)).length,1)
  assert.equal((await list(writerLogin.cookie)).length,1)
})

test('bulk access changes protect administrators, reject stale or duplicate targets and revoke credentials atomically',async t=>{
  const {call,db} = context(t)
  const first = await call('/setup',owner)
  const add = db.prepare(`INSERT INTO accounts (id,name,email,password,role)
    SELECT ?,?,?,password,? FROM accounts WHERE owner=1`)
  add.run('one','One','one@example.test','author')
  add.run('two','Two','two@example.test','subscriber')
  add.run('other','Other','other@example.test','administrator')
  const list = async()=> (await call('/users',undefined,first.cookie)).users!
  const users=(await list()).filter(person=>person.role!=='administrator')
  const login = await call('/login',{...owner,email:'one@example.test'})
  const app = await call('/apps',{name:'Test client',currentPassword:owner.password},login.cookie)
  const auth = {authorization:'Bearer '+app.password}
  const bulk = (data:object)=>call('/bulk',{users,action:'disable',...data},first.cookie)
  assert.equal((await call('/bulk',{users,action:'disable'},login.cookie)).status,403)
  assert.equal((await call('/bulk',{users,action:'disable'},null,auth)).status,403)
  assert.equal((await bulk({action:'role',role:'administrator'})).status,400)
  assert.equal((await bulk({users:[users[0],users[0]]})).status,400)
  for (const actor of (await list()).filter(person=>person.role==='administrator')) {
    assert.equal((await bulk({users:[users[0],actor]})).status,403)
  }
  assert.equal((await bulk({users:[users[0],{...users[1],role:'editor'}]})).status,409)
  assert.equal((await call('',undefined,login.cookie)).user!.role,'author')
  assert.equal((await call('',undefined,null,auth)).user!.role,'author')
  assert.equal((await bulk({action:'role',role:'contributor'})).changed,2)
  assert.equal((await call('',undefined,login.cookie)).user,null)
  assert.equal((await call('',undefined,null,auth)).user,null)
  assert.equal((await bulk({})).status,409)
  const edited=(await list()).filter(person=>person.role==='contributor')
  assert.equal((await bulk({users:edited})).changed,2)
  assert.equal((await bulk({users:edited.map(person=>({...person,disabled:true})),action:'enable'})).changed,2)
  assert.equal((await list()).filter(person=>person.disabled).length,0)
})

async function peopleSite(t:TestContext) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-people-'))
  const server=createCMS(dir)
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  const db=new DatabaseSync(join(dir,'plinth.sqlite'))
  t.after(async()=>{
    db.close()
    await new Promise<void>(resolve=>server.close(()=>resolve()))
    rmSync(dir,{recursive:true,force:true})
  })
  const address=server.address()
  assert.ok(address && typeof address==='object')
  const origin='http://127.0.0.1:'+address.port
  let cookie=''
  type Payload<P extends string>=P extends '/api/site'|'/api/publish'?EditorState:
    P extends '/api/uploads'?MediaItem:P extends '/api/v1/users/author'?{item:User}:
    P extends `/api/releases/${string}`?Site:{user:User,version:number,count:number,reassigned:number,authors:User[],users:User[]}
  async function request<P extends string>(path:P,data?:object,session=cookie,method=data===undefined?'GET':'POST'):Promise<Payload<P>&{cookie:string,status:number,error:string}> {
    const headers:Record<string,string>={origin,'x-plinth':'editor',cookie:session}
    if (process.env.PLINTH_PASSWORD) headers.authorization='Basic '+Buffer.from('admin:'+process.env.PLINTH_PASSWORD).toString('base64')
    const response=path==='/api/publish' && data?await publishSite(origin,data,headers):
      await fetch(origin+path,{method,headers,body:Buffer.isBuffer(data)?new Uint8Array(data):JSON.stringify(data)})
    const result=await response.json()
    return {status:response.status,cookie:response.headers.get('set-cookie')?.split(';')[0],...result}
  }
  const call=(path:string,...args:[data?:object,session?:string,method?:string])=>request('/api/account'+path,...args)
  const setup=await call('/setup',owner)
  cookie=setup.cookie
  const add=db.prepare(`INSERT INTO accounts (id,name,email,password,role)
    SELECT ?,?,?,password,? FROM accounts WHERE owner=1`)
  for (const role of ['editor','author','subscriber','contributor','administrator']) {
    add.run(role,'Test '+role,role+'@example.test',role)
  }
  const login=await call('/login',{...owner,email:'author@example.test'})
  return {call,request,db,origin,writerCookie:login.cookie,ownerId:setup.user.id}
}

test('local image avatars respect media permissions, published bylines, profile visibility and deletion references',async t=>{
  const {call,request,origin,writerCookie} = await peopleSite(t)
  const profile={name:'Test author',email:'author@example.test'}
  const update=(avatar:unknown)=>call('/profile',{...profile,avatar},writerCookie)
  for (const src of ['https://example.test/image.jpg','//example.test/a.webp','/uploads/../image.jpg',
    '/uploads/absent.jpg','/images/coast.webp?query','/uploads/a.pdf',false,null]) {
    assert.equal((await update(src)).status,400)
  }
  const subscriber=await call('/login',{...owner,email:'subscriber@example.test'})
  assert.equal((await call('/profile',{...subscriber.user,avatar:'/images/coast.webp'},subscriber.cookie)).status,403)
  const {site,version}=await request('/api/site')
  const post=site.pages.find(page=>page.type==='post')!
  post.authorId='author'
  post.children.push(block('avatar'))
  assert.equal((await request('/api/publish',{site,version})).status,200)
  const image=readFileSync(new URL('../../public/images/interior.webp',import.meta.url))
  const file=await request('/api/uploads',image)
  assert.equal((await update(file.src)).user.avatar,file.src)
  const publicAuthor=async()=> (await request('/api/v1/users/author')).item
  assert.equal((await publicAuthor()).avatar,file.src)
  assert.equal((await publicAuthor()).email,undefined)
  assert.ok((await (await fetch(origin+'/'+post.slug)).text()).includes(file.src))
  const route='/api/media/'+file.id
  assert.equal((await request(route+'/trash',{})).status,200)
  assert.equal((await request(route,undefined,undefined,'DELETE')).status,409)
  assert.equal((await call('/profile',{...owner,avatar:file.src})).status,400)
  const manage=(detail:object)=>call('/users/author',{...profile,role:'author',...detail})
  assert.equal((await manage({disabled:true})).status,200)
  assert.equal((await publicAuthor()).avatar,undefined)
  assert.equal((await publicAuthor()).name,profile.name)
  assert.equal((await manage({avatar:'',disabled:false})).user.avatar,'')
  assert.equal((await request(route,undefined,undefined,'DELETE')).status,200)
})

test('removal reassigns current content and retires access together while preserving earlier releases and editorial records',async t=>{
  const {call,request,db,writerCookie,ownerId}=await peopleSite(t)
  const {site,version}=await request('/api/site')
  const post=site.pages.find(page=>page.type==='post')!
  const page=site.pages[2]
  post.authorId=page.authorId='author'
  site.settings={permalink:'/articles/:author/:slug'}
  site.pages[0].children.push(block('link',{text:'Latest article',url:'/articles/author/'+post.slug}))
  page.trashedAt=new Date().toISOString()
  const live=await request('/api/publish',{site,version})
  assert.equal(live.status,200,live.error)
  const release=live.releases[0].id
  const app=await call('/apps',{name:'Client',currentPassword:owner.password},writerCookie)
  assert.equal(app.status,201)
  await call('/users/author/reset',{})
  const route='/users/author/'
  assert.equal((await call('/users/'+ownerId+'/removal')).status,403)
  assert.equal((await call('/users/'+ownerId+'/remove',{})).status,403)
  assert.equal((await call(route+'removal',undefined,writerCookie)).status,403)
  assert.equal((await call(route+'remove',{},writerCookie)).status,403)
  const preview=await call(route+'removal')
  assert.equal(preview.count,2)
  assert.equal(preview.version,live.version)
  assert.ok(preview.authors.every(author=>['editor','administrator'].includes(author.role)))
  const data={confirm:'author@example.test',version:preview.version,reassignTo:'editor'}
  const remove=(options:object)=>call(route+'remove',{...data,...options})
  assert.equal((await remove({confirm:'wrong@example.test'})).status,400)
  for (const reassignTo of ['author','subscriber','contributor','missing',null]) {
    assert.equal((await remove({reassignTo})).status,400)
  }
  const old=await request('/api/site')
  const modified=old.site.pages.find(p=>p.id===post.id)!
  modified.title='Pending new title'
  await request('/api/draft',{intent:'edit',site:old.site,version:old.version})
  assert.equal((await remove({})).status,409)
  data.version=(await call(route+'removal')).version
  db.exec(`CREATE TRIGGER deny_removal BEFORE UPDATE ON accounts
    WHEN OLD.id='author' AND NEW.password='' BEGIN SELECT RAISE(IGNORE); END`)
  const revisions=db.prepare('SELECT count(*) AS n FROM revisions')
  const count=revisions.get()!.n
  assert.equal((await remove({})).status,409)
  assert.equal(revisions.get()!.n,count)
  const unchanged=await request('/api/site')
  assert.equal(unchanged.version,data.version)
  assert.equal(unchanged.site.pages.find(p=>p.id===post.id)!.authorId,'author')
  assert.equal((await call('',undefined,writerCookie)).user.id,'author')
  db.exec('DROP TRIGGER deny_removal')
  const result=await remove({})
  assert.equal(result.reassigned,2)
  assert.equal(result.version,data.version+1)
  const latest=await request('/api/site')
  assert.equal(latest.site.pages.find(p=>p.id===post.id)!.authorId,'editor')
  assert.equal(latest.site.pages.find(p=>p.id===page.id)!.authorId,'editor')
  assert.equal(latest.site.pages.find(p=>p.id===post.id)!.title,'Pending new title')
  assert.equal(latest.site.pages[0].children.at(-1)!.url,'/articles/editor/'+post.slug)
  assert.equal(latest.releases.length,1)
  const earlier=await request(`/api/releases/${release}`)
  assert.equal(earlier.pages.find(p=>p.id===post.id)!.authorId,'author')
  assert.equal((await request('/api/v1/users/author')).item.name,'Test author')
  assert.equal((await call('',undefined,writerCookie)).user,null)
  assert.equal((await call('/users')).users.some(person=>person.id==='author'),false)
  assert.equal((await remove({})).status,404)
  assert.equal((await call('/users/author',{...writer,disabled:false})).status,404)
  for (const key of ['sessions','application_passwords','account_links']) {
    assert.equal(db.prepare("SELECT 1 FROM "+key+" WHERE userId='author'").get(),undefined)
  }
  const removed=db.prepare("SELECT * FROM accounts WHERE id='author'").get()!
  assert.equal(removed.disabled,1)
  assert.deepEqual([removed.password,removed.bio,removed.url,removed.avatar],['','','',''])
  assert.notEqual(removed.email,data.confirm)
  const replacement=await call('/users',{...writer,email:data.confirm})
  assert.equal(replacement.status,201)
  assert.notEqual(replacement.user.id,'author')
  assert.equal((await request('/api/publish',{site:latest.site,version:latest.version})).status,200)
  assert.equal((await request('/api/v1/users/author')).status,404)
})

test('removal supports post-only and empty accounts, blocks inactive recipients and never retires the current admin',async t=>{
  const {call,request,ownerId}=await peopleSite(t)
  const admin=await call('/login',{...owner,email:'administrator@example.test'})
  assert.equal((await call('/users/administrator/removal',undefined,admin.cookie)).status,403)
  assert.equal((await call('/users/'+ownerId+'/removal',undefined,admin.cookie)).status,403)
  const {site,version}=await request('/api/site')
  site.pages.find(p=>p.type==='post')!.authorId='contributor'
  await request('/api/draft',{intent:'edit',site,version})
  const preview=await call('/users/contributor/removal')
  assert.ok(preview.authors.some(row=>row.id==='author'))
  const data={confirm:'contributor@example.test',version:preview.version,reassignTo:'author'}
  await call('/users/author',{role:'author',email:'author@example.test',name:'Writer',disabled:true})
  assert.equal((await call('/users/contributor/remove',data)).status,400)
  assert.equal((await call('/users/contributor/remove',{...data,reassignTo:ownerId})).reassigned,1)
  const empty=await call('/users/subscriber/removal')
  assert.equal(empty.count,0)
  assert.equal((await call('/users/subscriber/remove',{confirm:'subscriber@example.test',version:empty.version})).reassigned,0)
})

test('browser recovery keys are installation and session scoped, stable on restart and unavailable after revocation',async t=>{
  const {call,accounts,db} = context(t)
  const authorization=process.env.PLINTH_PASSWORD?'Basic '+Buffer.from('admin:'+process.env.PLINTH_PASSWORD).toString('base64'):undefined
  const req = (cookie?:string)=>accountRequest(cookie,authorization)
  const local=accounts.recoveryKey(req())
  assert.match(local!,/^[a-f0-9]{64}$/)
  assert.equal(createAccounts(db).recoveryKey(req()),local)
  assert.notEqual(context(t).accounts.recoveryKey(req()),local)
  const first = await call('/setup',owner)
  const key=accounts.recoveryKey(req(first.cookie))
  assert.notEqual(key,local)
  assert.equal(createAccounts(db).recoveryKey(req(first.cookie)),key)
  assert.equal(accounts.recoveryKey(req()),undefined)
  const second=await call('/login',owner)
  assert.notEqual(accounts.recoveryKey(req(second.cookie)),key)
  const app=await call('/apps',{name:'Client',currentPassword:owner.password},first.cookie)
  assert.equal(accounts.recoveryKey(accountRequest(undefined,'Bearer '+app.password)),undefined)
  await call('/users',{...writer,role:'subscriber'},first.cookie)
  const reader=await call('/login',writer)
  assert.equal(accounts.recoveryKey(req(reader.cookie)),undefined)
  await call('/logout',{},first.cookie)
  assert.equal(accounts.recoveryKey(req(first.cookie)),undefined)
})

test('six-digit TOTP matches the SHA-1 vectors in RFC 6238 appendix B',()=>{
  const seed=Buffer.from('12345678901234567890')
  for(const [seconds,value] of [[59,'287082'],[1111111109,'081804'],[1111111111,'050471'],[20000000000,'353130']] as const)
    assert.equal(totp(seed,Math.floor(seconds/30)),value)
})

test('enrolment binds the verified seed to the current browser and preserves application passwords',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {call,db,accounts}=context(t)
  const first=await call('/setup',owner)
  const other=await call('/login',owner)
  const password={currentPassword:owner.password}
  const app=await call('/apps',{name:'client',...password},first.cookie)
  const bearer={authorization:'Bearer '+app.password}
  assert.equal((await call('/two-factor/setup',{},first.cookie)).status,401)
  assert.equal((await call('/two-factor/setup',password,null,bearer)).status,403)
  assert.equal((await call('/security',undefined,null,bearer)).status,403)
  const setup=await call('/two-factor/setup',password,first.cookie)
  assert.match(setup.secret!,/^[A-Z2-7]{32}$/)
  assert.match(setup.qr!,/^data:image\/gif;base64,/)
  const code=authenticator(setup.secret!)
  assert.equal((await call('/two-factor/enable',{code},other.cookie)).status,409)
  assert.equal((await call('/two-factor/enable',{code:'invalid'},first.cookie)).status,401)
  assert.equal((await call('/two-factor',undefined,first.cookie)).enabled,false)
  const enabled=await call('/two-factor/enable',{code},first.cookie)
  assert.equal(new Set(enabled.codes).size,10)
  assert.ok(enabled.cookie && enabled.cookie!==first.cookie)
  assert.equal((await call('',undefined,first.cookie)).user,null)
  assert.equal((await call('',undefined,other.cookie)).user,null)
  assert.ok(accounts.applicationUser(app.password!)?.application)
  assert.equal((await call('/two-factor/setup',password,enabled.cookie)).status,409)
  assert.deepEqual(await call('/two-factor',undefined,enabled.cookie),{status:200,enabled:true,remaining:10})
  assert.equal(db.prepare('SELECT length(seed) AS n FROM account_totp').get()?.n,48)
  assert.equal(db.prepare('SELECT length(hash) AS n FROM account_recovery_codes').get()?.n,64)
  const login=await call('/login',owner)
  assert.equal(login.status,202)
  assert.ok(login.challenge && !login.cookie && !login.user)
  const challenge=login.challenge
  assert.equal((await call('/challenge',{challenge,code})).status,401)
  t.mock.timers.setTime(Date.now()+30000)
  const fresh=authenticator(setup.secret!)
  const verified=await call('/challenge',{challenge,code:fresh})
  assert.equal(verified.user?.id,first.user?.id)
  assert.ok(verified.cookie)
  const backup=enabled.codes!
  assert.equal((await call('/challenge',{challenge,code:backup[0]})).status,401)
  const second=await call('/login',owner)
  assert.equal((await call('/challenge',{challenge:second.challenge,code:fresh})).status,401)
  const recovered=await call('/challenge',{challenge:second.challenge,code:backup[0].toUpperCase()})
  assert.ok(recovered.cookie)
  assert.equal((await call('',undefined,verified.cookie)).user,null)
  assert.equal((await call('/two-factor',undefined,recovered.cookie)).remaining,9)
  const security=await call('/security',undefined,recovered.cookie)
  assert.equal(security.recoveries,1)
  assert.equal(security.protectedAdmins,1)
  assert.ok(!JSON.stringify(security).includes(owner.email))
  assert.equal((await call('/two-factor/codes',{...password,code:backup[0]},recovered.cookie)).status,401)
  const changed=await call('/two-factor/codes',{...password,code:backup[1]},recovered.cookie)
  assert.equal(changed.codes?.length,10)
  assert.equal((await call('/two-factor/disable',{...password,code:backup[2]},changed.cookie)).status,401)
  assert.equal((await call('/two-factor/disable',{code:changed.codes![0]},changed.cookie)).status,401)
  const disabled=await call('/two-factor/disable',{...password,code:changed.codes![0]},changed.cookie)
  assert.deepEqual(await call('/two-factor',undefined,disabled.cookie),{status:200,enabled:false,remaining:0})
  assert.ok(accounts.applicationUser(app.password!)?.application)
  assert.equal((await call('/login',owner)).status,200)
})

test('a sign-in code restriction leaves a signed-in owner able to rotate recovery codes with proof',async t=>{
  const {call}=context(t)
  const admin=await call('/setup',owner)
  const currentPassword=owner.password
  const setup=await call('/two-factor/setup',{currentPassword},admin.cookie)
  assert.ok(setup.secret)
  const enabled=await call('/two-factor/enable',{code:authenticator(setup.secret)},admin.cookie)
  assert.ok(enabled.codes)
  const {challenge}=await call('/login',owner)
  for(let i=0;i<6;i++) assert.equal((await call('/challenge',{challenge,code:'invalid'})).status,401)
  assert.equal((await call('/challenge',{challenge,code:enabled.codes[0]})).status,429)
  const rotate=(code:string)=>call('/two-factor/codes',{currentPassword,code},enabled.cookie)
  assert.equal((await rotate('invalid')).status,401)
  const rotated=await rotate(enabled.codes[0])
  assert.equal(rotated.status,200)
  assert.ok(rotated.codes)
  assert.equal(rotated.codes.length,10)
  assert.ok(!rotated.codes.includes(enabled.codes[0]))
})

test('expired setup and challenges, factor rate limits and reset links fail closed',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {call}=context(t)
  const admin=await call('/setup',owner)
  const {user}=await call('/users',writer,admin.cookie)
  const session=await call('/login',writer)
  const setup=()=>call('/two-factor/setup',{currentPassword:writer.password},session.cookie)
  assert.equal((await call('/security',undefined,session.cookie)).status,403)
  const expired=await setup()
  t.mock.timers.setTime(Date.now()+600001)
  assert.equal((await call('/two-factor/enable',{code:authenticator(expired.secret!)},session.cookie)).status,409)
  const fresh=await setup()
  const {codes}=await call('/two-factor/enable',{code:authenticator(fresh.secret!)},session.cookie)
  const first=await call('/login',writer)
  t.mock.timers.setTime(Date.now()+300001)
  assert.equal((await call('/challenge',{challenge:first.challenge,code:codes![0]})).status,401)
  const {challenge}=await call('/login',writer)
  for(let n=0;n<6;n++) assert.equal((await call('/challenge',{challenge,code:'invalid'})).status,401)
  const retry=await call('/login',writer)
  assert.equal((await call('/challenge',{challenge:retry.challenge,code:codes![0]})).status,429)
  const security=await call('/security',undefined,admin.cookie)
  assert.equal(security.limited,1)
  assert.equal(security.codeFailures,6)
  assert.equal(security.protected,1)
  t.mock.timers.setTime(Date.now()+60001)
  const reset=await call('/users/'+user!.id+'/reset',{},admin.cookie)
  assert.equal((await call('/redeem',redemption(reset))).status,200)
  assert.equal((await call('/challenge',{challenge:retry.challenge,code:codes![0]})).status,401)
  const after=await call('/login',{...writer,password:next})
  assert.equal(after.status,202)
  assert.ok(!after.cookie && after.challenge)
  assert.equal((await call('/challenge',{challenge:after.challenge,code:codes![0]})).status,200)
})
