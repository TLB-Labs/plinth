import type {TestContext} from 'node:test'
import type {User,EditorState} from '../../types/admin.ts'
import type {NetworkSite,Invitation} from '../../public/admin/network.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, symlinkSync } from 'node:fs'
import { request } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCMS } from '../../server.ts'
import { createBackup, restoreBackup } from '../../scripts/backup.ts'

const primary = {name:'Primary owner',email:'primary@example.test',password:'primary owner passphrase'}
const owner = {name:'Studio owner',email:'studio@example.test',password:'independent studio password'}
const studio = {slug:'studio-one',name:'Chalk Studio',owner}
const member = {name:'River',email:'river@example.test',password:'independent member passphrase',role:'author'}
const primaryOrigin='https://home.example.test'
const studioOrigin='https://atelier.example.test:8443'
const pressOrigin='https://press.example.test'
const hosted={origin:primaryOrigin,networkOrigins:studio.slug+'='+studioOrigin+',press='+pressOrigin,mail:null}
const invites='/api/network/'+studio.slug+'/invites'
const members='/api/network/'+studio.slug+'/members'
const recipient={name:member.name,email:member.email,role:member.role}
const redeem=(link:string)=>({kind:'invite',token:link.split('#invite=')[1],password:member.password})

type Body<P extends string>=P extends '/api/site'?EditorState:
  P extends '/api/publish/review'?{review:string}:
  P extends '/api/account/users'?{user:User,links:{id:string,email:string,role:string}[]}:
  P extends '/api/account/apps'?{password:string}:
  P extends '/api/network'?{sites:NetworkSite[],site:NetworkSite,addresses:{slug:string,origin:string}[]}:
  P extends '/api/media'?{allowance:{remaining:number}}:
  P extends '/api/protection'?{id:string}:
  P extends `/api/uploads${string}`?{src:string,id:number}:
  P extends '/api/account'|'/api/account/login'|'/api/account/setup'?{user:User}:
  {site:NetworkSite,link:string,expires:number,members:User[],invites:Invitation[]}
type Result<P extends string>=Body<P>&{status:number,cookie:string,cookieHeader:string,bytes:Buffer,error:string}
async function network(t:TestContext,dir=mkdtempSync(join(tmpdir(),'plinth-network-')),options:{origin?:string,networkOrigins?:string,trustedProxy?:string,mail?:null}={}) {
  const server = createCMS(dir,options)
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  const address=server.address()
  assert.ok(address && typeof address==='object')
  const port = address.port
  const close = ()=>new Promise<void>(resolve=>server.close(()=>resolve()))
  t.after(async()=>{
    if (server.listening) await close()
    rmSync(dir,{recursive:true,force:true})
  })
  // Connect only to the isolated loopback server, including for malformed Host tests.
  const at = (slug?:string)=><P extends string>(path:P,cookie?:string|null,data?:unknown,extra:Record<string,string>={})=>new Promise<Result<P>>((resolve,reject)=>{
    const origin=options.origin ? slug || options.origin : 'http://'+(slug?slug+'.localhost':'127.0.0.1')+':'+port
    const headers:Record<string,string> = {host:new URL(origin).host,origin,'x-plinth':'editor',cookie:cookie||'',...extra}
    if (process.env.PLINTH_PASSWORD && !headers.authorization) {
      headers.authorization='Basic '+Buffer.from('admin:'+process.env.PLINTH_PASSWORD).toString('base64')
    }
    const req = request({hostname:'127.0.0.1',port,path,headers,method:data===undefined?'GET':'POST'},async res=>{
      const chunks=[]
      for await (const chunk of res) chunks.push(chunk)
      const bytes = Buffer.concat(chunks)
      const result = res.headers['content-type']==='application/json'?JSON.parse(bytes.toString()):{}
      const cookieHeader=res.headers['set-cookie']?.[0]
      resolve({status:res.statusCode,cookie:cookieHeader?.split(';')[0],cookieHeader,bytes,...result})
    })
    req.on('error',reject)
    req.end(Buffer.isBuffer(data)?data:JSON.stringify(data))
  })
  return {dir,port,root:at(),child:at(options.origin?studioOrigin:studio.slug),at,close}
}

test('network administration requires a signed-in primary owner and a same-origin editor write',async t=>{
  const {root,port} = await network(t)
  assert.equal((await root('/api/network')).status,403)
  assert.equal((await root('/admin/network')).status,403)
  const {cookie} = await root('/api/account/setup',null,primary)
  assert.equal((await root('/api/site',cookie)).canNetwork,true)
  assert.equal((await root('/admin/network',cookie)).status,200)
  assert.equal((await root('/api/network')).status,401)
  const admin = {...member,role:'administrator'}
  await root('/api/account/users',cookie,admin)
  const other = await root('/api/account/login',null,admin)
  assert.equal((await root('/api/site',other.cookie)).canNetwork,false)
  assert.equal((await root('/api/network',other.cookie,studio)).status,403)
  assert.equal((await root('/admin/network',other.cookie)).status,403)
  const app = await root('/api/account/apps',cookie,{name:'Local client',currentPassword:primary.password})
  assert.equal((await root('/api/network',null,undefined,{authorization:'Bearer '+app.password})).status,403)
  assert.equal((await root('/api/network',cookie,studio,{origin:'http://studio-one.localhost:'+port})).status,403)
  assert.equal((await root('/api/network',cookie,studio,{'x-plinth':''})).status,403)
  assert.deepEqual((await root('/api/network',cookie)).sites,[])
})

test('site provisioning reserves a canonical address, validates owners and leaves existing storage alone',async t=>{
  const {root,dir,port} = await network(t)
  const {cookie} = await root('/api/account/setup',null,primary)
  for (const slug of ['../path','STUDIO','x.y','a--b','a-','-b','a'.repeat(64),'','a\n',null]) {
    assert.equal((await root('/api/network',cookie,{...studio,slug})).status,400)
  }
  for (const fields of [{name:''},{owner:null},{owner:{...owner,password:'short'}},{owner:{...owner,email:'invalid'}}]) {
    assert.equal((await root('/api/network',cookie,{...studio,...fields})).status,400)
  }
  const existing = join(dir,'sites','existing')
  mkdirSync(join(existing,'keep'),{recursive:true})
  assert.equal((await root('/api/network',cookie,{...studio,slug:'existing'})).status,409)
  assert.ok(existsSync(join(existing,'keep')))
  const attempts = await Promise.all([root('/api/network',cookie,studio),root('/api/network',cookie,studio)])
  assert.deepEqual(attempts.map(r=>r.status).sort(),[201,409])
  if (process.platform!=='win32') for (const suffix of ['','-wal','-shm']) {
    assert.equal(statSync(join(dir,'sites',studio.slug,'plinth.sqlite'+suffix)).mode & 0o777,0o600)
  }
  const {sites,bytes} = await root('/api/network',cookie)
  assert.equal(sites.length,1)
  assert.equal(sites[0].name,studio.name)
  assert.equal(sites[0].origin,'http://studio-one.localhost:'+port)
  assert.equal(sites[0].owner,owner.name)
  assert.equal(sites[0].members,1)
  assert.equal(sites[0].published,false)
  assert.doesNotMatch(bytes.toString(),/@|password|ownerId|scrypt/)
  for (const host of ['STUDIO-one.localhost:'+port,'studio-one.localhost.:'+port,'studio-one.localhost:0'+port,
    'studio-one.localhost','studio-one.localhost:1','other.localhost:'+port,'x.studio-one.localhost:'+port,
    'studio-one.localhost.example.test:'+port,'studio-one.127.0.0.1:'+port]) {
    assert.equal((await root('/api/site',cookie,undefined,{host})).status,403,host)
  }
  assert.equal((await root('/api/site',cookie,undefined,{host:'localhost:'+port})).canNetwork,true)
})

test('a missing project plugin puts only the dependent network site into maintenance',async t=>{
  const {plugins}=await import('../../server/extensions/installed.ts')
  const plugin=plugins.Quote
  t.after(()=>{plugins.Quote=plugin})
  const first=await network(t)
  const {cookie}=await first.root('/api/account/setup',null,primary)
  for(const slug of [studio.slug,'other']) {
    assert.equal((await first.root('/api/network',cookie,{...studio,slug})).status,201)
    const siteRequest=first.at(slug)
    const login=await siteRequest('/api/account/login',null,owner)
    const {site,version}=await siteRequest('/api/site',login.cookie)
    site.name=slug
    site.plugins=slug===studio.slug?['Quote']:[]
    const {review}=await siteRequest('/api/publish/review',login.cookie,{site,version})
    assert.equal((await siteRequest('/api/publish',login.cookie,{site,version,review})).status,200)
  }
  await first.close()
  delete plugins.Quote
  const second=await network(t,first.dir)
  const other=second.at('other')
  assert.equal((await second.child('/api/live')).status,200)
  assert.equal((await second.child('/api/ready')).status,503)
  assert.equal((await second.child('/')).status,503)
  assert.equal((await second.child('/api/v1/pages')).status,503)
  assert.equal((await second.child('/api/site')).status,401)
  const {cookie:session}=await second.child('/api/account/login',null,owner)
  const {recovery}=await second.child('/api/site',session)
  assert.equal(recovery?.status,'maintenance')
  assert.equal(recovery?.issues[0]?.id,'Quote')
  const sibling=await other('/api/account/login',null,owner)
  assert.equal((await second.child('/api/retry-release',sibling.cookie,{})).status,401)
  assert.equal((await second.child('/api/retry-release',session,{})).status,503)
  assert.equal((await second.child('/api/ready')).status,503)
  assert.equal((await other('/api/retry-release',sibling.cookie,{})).status,409)
  assert.equal((await other('/api/ready')).status,200)
  assert.equal((await other('/')).status,200)
  await second.close()
  plugins.Quote=plugin
  const repaired=await network(t,first.dir)
  assert.equal((await repaired.child('/')).status,200)
  assert.equal((await repaired.at('other')('/')).status,200)
})

test('child sites have distinct credentials, uploads and publications across suspension and restarts',async t=>{
  const {root,child,port,at,dir,close} = await network(t)
  const {cookie} = await root('/api/account/setup',null,primary)
  assert.equal((await root('/api/network',cookie,studio)).status,201)
  const second = at('second')
  assert.equal((await root('/api/network',cookie,{...studio,slug:'second',name:'Second studio'})).status,201)
  assert.equal((await child('/api/site',cookie)).status,401)
  assert.equal((await child('/api/account/setup',null,primary)).status,401)
  assert.equal((await child('/api/account/login',null,primary)).status,401)
  const login = await child('/api/account/login',null,owner)
  assert.equal(login.user.owner,true)
  assert.notEqual(login.cookie.split('=')[0],cookie.split('=')[0])
  assert.equal((await root('/api/site',login.cookie)).status,401)
  assert.equal((await second('/api/site',login.cookie)).status,401)
  assert.equal((await child('/api/network',login.cookie)).status,404)
  assert.equal((await child('/admin/network',login.cookie)).status,403)
  const {site,version,canNetwork} = await child('/api/site',login.cookie)
  assert.equal(site.name,studio.name)
  assert.equal(canNetwork,false)
  site.pages[0].title='Studio landing page'
  assert.equal((await child('/api/publish',login.cookie,{site,version},{origin:'http://127.0.0.1:'+port})).status,403)
  const {review}=await child('/api/publish/review',login.cookie,{site,version})
  assert.equal((await child('/api/publish',login.cookie,{site,version,review})).status,200)
  const page = (await child('/')).bytes.toString()
  assert.match(page,/Studio landing page/)
  assert.ok(page.includes('http://studio-one.localhost:'+port+'/'))
  assert.equal((await root('/')).status,302)
  assert.equal((await second('/')).status,302)
  const image = readFileSync(new URL('../../public/images/interior.webp',import.meta.url))
  const {src} = await child('/api/uploads',login.cookie,image)
  assert.deepEqual((await child(src)).bytes,image)
  assert.equal((await second(src)).status,404)
  assert.equal((await root(src)).status,404)
  const paused = await root('/api/network/studio-one/suspend',cookie,{})
  assert.equal(paused.site.suspended,true)
  assert.equal(paused.site.published,true)
  for (const path of ['/','/api/site','/admin/login','/manage.js',src]) assert.equal((await child(path,login.cookie)).status,503)
  assert.equal((await second('/admin/login')).status,200)
  await close()
  const again = await network(t,dir)
  assert.equal((await again.child('/')).status,503)
  assert.equal((await again.root('/api/network/studio-one/restore',cookie,{})).site.suspended,false)
  assert.ok((await again.child('/')).bytes.toString().includes('http://studio-one.localhost:'+again.port+'/'))
  assert.deepEqual((await again.child(src)).bytes,image)
  assert.equal((await again.child('/api/site',login.cookie)).site.pages[0].title,'Studio landing page')
  const wal = join(dir,'sites',studio.slug,'plinth.sqlite-wal')
  assert.ok(existsSync(wal))
  await again.close()
  assert.equal(existsSync(wal),false,'closing the primary server releases the child SQLite connection')
})

test('network children upgrade independently and newer children reject visits and membership writes',async t=>{
  const original=await network(t)
  const {cookie}=await original.root('/api/account/setup',null,primary)
  await original.root('/api/network',cookie,studio)
  await original.close()
  const file=join(original.dir,'sites',studio.slug,'plinth.sqlite')
  const legacy=new DatabaseSync(file)
  try {
    assert.equal(legacy.prepare('PRAGMA user_version').get()?.user_version,2)
    assert.equal(legacy.prepare("SELECT 1 FROM sqlite_schema WHERE name='network_sites'").get(),undefined)
    legacy.exec('PRAGMA user_version=0; DROP TABLE plugin_requirements; DROP TABLE draft_copies')
  } finally { legacy.close() }
  const upgraded=await network(t,original.dir)
  assert.equal((await upgraded.root('/api/network',cookie)).sites[0].available,true)
  assert.equal((await upgraded.child('/api/account/login',null,owner)).status,200)
  await upgraded.close()
  const newer=new DatabaseSync(file)
  try {
    assert.equal(newer.prepare('PRAGMA user_version').get()?.user_version,2)
    assert.ok(newer.prepare("SELECT 1 FROM sqlite_schema WHERE name='plugin_requirements'").get())
    assert.ok(newer.prepare("SELECT 1 FROM sqlite_schema WHERE name='draft_copies'").get())
    newer.exec('PRAGMA journal_mode=DELETE; PRAGMA user_version=999')
  } finally { newer.close() }
  const before=readFileSync(file)
  const again=await network(t,original.dir)
  assert.equal((await again.root('/api/network',cookie)).sites[0].available,false)
  assert.equal((await again.root(invites,cookie,recipient)).status,503)
  assert.equal((await again.child('/')).status,503)
  assert.equal((await again.root('/api/site',cookie)).status,200)
  assert.deepEqual(readFileSync(file),before)
})

test('site membership changes revoke only that member and cannot create or demote administrators',async t=>{
  const {root,child} = await network(t)
  const {cookie} = await root('/api/account/setup',null,primary)
  await root('/api/network',cookie,studio)
  const login = await child('/api/account/login',null,owner)
  const {user} = await child('/api/account/users',login.cookie,member)
  const admin = await child('/api/account/users',login.cookie,{...primary,role:'administrator'})
  const writer = await child('/api/account/login',null,member)
  const app = await child('/api/account/apps',writer.cookie,{name:'Reader',currentPassword:member.password})
  const auth = {authorization:'Bearer '+app.password}
  assert.equal((await child('/api/account',null,undefined,auth)).user.id,user.id)
  const path = '/api/network/studio-one/members'
  const list = await root(path,cookie)
  assert.equal(list.members.length,3)
  assert.doesNotMatch(list.bytes.toString(),/@|password|scrypt|session|email/)
  const update = {role:'editor',disabled:false,previous:{role:'author',disabled:false}}
  for (const id of [login.user.id,admin.user.id]) {
    assert.equal((await root(path+'/'+id,cookie,update)).status,403)
  }
  const url = path+'/'+user.id
  assert.equal((await root(url,cookie,{...update,role:'administrator'})).status,400)
  assert.equal((await root(url,cookie,update)).status,200)
  assert.equal((await root(url,cookie,update)).status,409)
  assert.equal((await child('/api/site',writer.cookie)).status,401)
  assert.equal((await child('/api/account',null,undefined,auth)).user,null)
  assert.equal((await child('/api/site',login.cookie)).status,200)
  const edited = await child('/api/account/login',null,member)
  assert.equal(edited.user.role,'editor')
  assert.equal((await root(url,cookie,{...update,disabled:true,previous:update})).status,200)
  assert.equal((await child('/api/site',edited.cookie)).status,401)
  assert.equal((await child('/api/account/login',null,member)).status,401)
  assert.equal((await root(url,cookie,{...update,previous:{role:'editor',disabled:true}})).status,200)
  assert.equal((await child('/api/account/login',null,member)).user.id,user.id)
})

test('network invitations are private, site-specific, one-time and limited to non-administrators',async t=>{
  const {root,child,at,dir,port}=await network(t)
  const {cookie,user}=await root('/api/account/setup',null,primary)
  await root('/api/network',cookie,studio)
  await root('/api/network',cookie,{...studio,slug:'second'})
  const other=at('second')
  const local=await child('/api/account/login',null,owner)
  await root('/api/account/users',cookie,{...member,role:'administrator'})
  const admin=await root('/api/account/login',null,member)
  const app=await root('/api/account/apps',cookie,{name:'API',currentPassword:primary.password})
  assert.equal((await root(invites,admin.cookie,recipient)).status,403)
  assert.equal((await root(invites,null,recipient,{authorization:'Bearer '+app.password})).status,403)
  assert.equal((await root(invites,cookie,recipient,{origin:'http://studio-one.localhost:'+port})).status,403)
  assert.equal((await root(invites,cookie,recipient,{'x-plinth':''})).status,403)
  assert.equal((await root(invites,cookie)).status,405)
  for(const role of ['administrator','unknown',null]) assert.equal((await root(invites,cookie,{...recipient,role})).status,403)
  for(const extra of [{delivery:'email'},{password:'preset'},{owner:true},{name:''},{email:'invalid'}]) {
    assert.equal((await root(invites,cookie,{...recipient,...extra})).status,400)
  }
  assert.equal((await root(invites,cookie,{...recipient,email:owner.email})).status,409)
  const now=Date.now()
  const [a,b]=await Promise.all([root(invites,cookie,recipient),root(invites,cookie,recipient)])
  assert.deepEqual([a.status,b.status].sort(),[201,409])
  const result=a.status===201?a:b
  assert.equal(new URL(result.link).origin,'http://studio-one.localhost:'+port)
  assert.match(result.link,/\/admin\/login#invite=[a-zA-Z0-9_-]{43}$/)
  assert.ok(result.expires>=now+86400000 && result.expires<=Date.now()+86400000)
  const payload=redeem(result.link)
  const list=await root(members,cookie)
  assert.equal(list.members.length,1)
  assert.equal(list.invites.length,1)
  assert.deepEqual(Object.keys(list.invites[0]).sort(),['expires','id','name','recipient','role'])
  assert.equal(list.invites[0].recipient,'r•••@e•••')
  assert.equal(list.invites[0].role,'author')
  const people=await child('/api/account/users',local.cookie)
  assert.equal(people.links[0].id,list.invites[0].id)
  assert.equal(people.links[0].email,member.email)
  for(const response of [result,list,people]) assert.doesNotMatch(response.bytes.toString(),/issuerId|network:|hash|scrypt/)
  assert.ok(!list.bytes.includes(payload.token) && !people.bytes.includes(payload.token) && !list.bytes.includes(member.email))
  const db=new DatabaseSync(join(dir,'sites',studio.slug,'plinth.sqlite'),{readOnly:true})
  try {
    const record=db.prepare('SELECT * FROM account_links').get()!
    assert.ok(typeof record.issuerId==='string' && record.issuerId.startsWith('network:'+user.id+':'))
    assert.ok(!JSON.stringify(record).includes(payload.token))
  } finally {db.close()}
  // Even a copied invitation record cannot grant membership on another child.
  const sibling=new DatabaseSync(join(dir,'sites','second','plinth.sqlite'))
  try {
    sibling.prepare('ATTACH DATABASE ? AS studio').run(join(dir,'sites',studio.slug,'plinth.sqlite'))
    sibling.exec('INSERT INTO account_links SELECT * FROM studio.account_links')
  } finally {sibling.close()}
  for(const site of [root,other]) assert.equal((await site('/api/account/redeem',null,payload)).status,400)
  const claim=()=>child('/api/account/redeem',null,{...payload,role:'administrator',owner:true,email:primary.email})
  const redeemed=await Promise.all([claim(),claim()])
  assert.deepEqual(redeemed.map(r=>r.status).sort(),[200,400])
  assert.ok(redeemed.every(r=>!r.cookie))
  const joined=await child('/api/account/login',null,member)
  assert.equal(joined.user.role,'author')
  assert.equal(joined.user.owner,false)
  assert.equal((await root(members,cookie)).invites.length,0)
  assert.equal((await other('/api/account/login',null,member)).status,401)
})

test('network owners can revoke pending member invitations but cannot replace admin invitations or touch reset links',async t=>{
  const {root,child}=await network(t)
  const {cookie}=await root('/api/account/setup',null,primary)
  await root('/api/network',cookie,studio)
  const local=await child('/api/account/login',null,owner)
  const add=await child('/api/account/users',local.cookie,member)
  const inviteAdmin={...recipient,email:'admin@example.test',role:'administrator'}
  const inviteEditor={...recipient,email:'editor@example.test',role:'editor'}
  const passwordLink=await child('/api/account/users/'+add.user.id+'/reset',local.cookie,{})
  const adminLink=await child('/api/account/invites',local.cookie,inviteAdmin)
  const editorLink=await child('/api/account/invites',local.cookie,inviteEditor)
  assert.equal((await root(invites,cookie,{...inviteAdmin,role:'subscriber'})).status,409)
  const revoke=(id:string)=>root(invites+'/'+id+'/revoke',cookie,{})
  const pending=await root(members,cookie)
  assert.deepEqual(pending.invites.map(item=>item.role),['editor'])
  const {links}=await child('/api/account/users',local.cookie)
  assert.equal(links.length,3)
  for(const item of links.filter(link=>link.role!=='editor')) {
    assert.ok(!pending.bytes.includes(item.id))
    assert.equal((await revoke(item.id)).status,404)
  }
  assert.equal((await revoke(pending.invites[0].id)).status,200)
  assert.equal((await revoke(pending.invites[0].id)).status,404)
  assert.equal((await child('/api/account/redeem',null,redeem(editorLink.link))).status,400)
  assert.equal((await child('/api/account/redeem',null,redeem(adminLink.link))).status,200)
  assert.equal((await child('/api/account/redeem',null,{kind:'reset',token:passwordLink.link.split('=')[1],password:primary.password})).status,200)
  await root(invites,cookie,inviteEditor)
  const [invite]=(await root(members,cookie)).invites
  assert.equal((await child('/api/account/links/'+invite.id+'/revoke',local.cookie,{})).status,200)
  assert.deepEqual((await root(members,cookie)).invites,[])
})

test('membership links honor suspension, owner credential changes, expiration and the role limit at redemption',async t=>{
  const {root,child,dir}=await network(t)
  const {cookie}=await root('/api/account/setup',null,primary)
  await root('/api/network',cookie,studio)
  const link=await root(invites,cookie,recipient)
  const id=(await root(members,cookie)).invites[0].id
  await root('/api/network/studio-one/suspend',cookie,{})
  assert.equal((await root(invites,cookie,recipient)).status,409)
  assert.equal((await root(invites+'/'+id+'/revoke',cookie,{})).status,409)
  assert.deepEqual((await root(members,cookie)).invites,[])
  assert.equal((await child('/api/account/redeem',null,redeem(link.link))).status,503)
  await root('/api/network/studio-one/restore',cookie,{})
  assert.equal((await root(members,cookie)).invites[0].id,id)
  const updated=await root('/api/account/password',cookie,{currentPassword:primary.password,password:'another primary passphrase'})
  assert.equal((await child('/api/account/redeem',null,redeem(link.link))).status,400)
  assert.deepEqual((await root(members,updated.cookie)).invites,[])
  const replacement=await root(invites,updated.cookie,recipient)
  assert.equal(replacement.status,201)
  const db=new DatabaseSync(join(dir,'sites',studio.slug,'plinth.sqlite'))
  try {
    db.exec("UPDATE account_links SET role='administrator'")
    assert.equal((await child('/api/account/redeem',null,redeem(replacement.link))).status,400)
    db.exec("UPDATE account_links SET role='author',expires=0")
    assert.equal((await child('/api/account/redeem',null,redeem(replacement.link))).status,400)
    assert.deepEqual((await root(members,updated.cookie)).invites,[])
  } finally {db.close()}
})

test('a restored network cannot validate original invitations even if the child database is kept',async t=>{
  const scratch=mkdtempSync(join(tmpdir(),'plinth-network-restore-'))
  const snapshot=join(scratch,'backup'), restored=join(scratch,'restored')
  t.after(()=>rmSync(scratch,{recursive:true,force:true}))
  const original=await network(t)
  const setup=await original.root('/api/account/setup',null,primary)
  await original.root('/api/network',setup.cookie,studio)
  const first=await original.root(invites,setup.cookie,recipient)
  await original.close()
  await createBackup(original.dir,snapshot)
  await restoreBackup(snapshot,restored)
  const db=new DatabaseSync(join(restored,'plinth.sqlite'),{readOnly:true})
  try {assert.equal(db.prepare('SELECT count(*) AS n FROM recovery_secret').get()!.n,0)} finally {db.close()}
  renameSync(join(original.dir,'sites'),join(restored,'sites'))
  const {root,child,close}=await network(t,restored)
  const login=await root('/api/account/login',null,primary)
  const second=await root(invites,login.cookie,{...recipient,email:'second@example.test'})
  assert.equal(second.status,201)
  assert.equal((await child('/api/account/redeem',null,redeem(first.link))).status,400)
  assert.equal((await root(members,login.cookie)).invites.length,1)
  const change=(email:string,cookie:string)=>root('/api/account/profile',cookie,{name:primary.name,email,currentPassword:primary.password})
  const altered=await change('new@example.test',login.cookie)
  const reverted=await change(primary.email,altered.cookie)
  const fresh=await root(invites,reverted.cookie,recipient)
  assert.equal(fresh.status,201)
  assert.equal((await child('/api/account/redeem',null,redeem(second.link))).status,400)
  assert.equal((await child('/api/account/redeem',null,redeem(fresh.link))).status,200)
  await close()
})

test('missing, symlinked and swapped child storage cannot open a local editor',async t=>{
  const {root,dir,close} = await network(t)
  const {cookie} = await root('/api/account/setup',null,primary)
  await root('/api/network',cookie,studio)
  await root('/api/network',cookie,{...studio,slug:'second'})
  await close()
  const folder = join(dir,'sites',studio.slug)
  const sibling = join(dir,'sites','second')
  renameSync(folder,join(dir,'stored'))
  const again = await network(t,dir)
  assert.equal((await again.child('/api/site')).status,503)
  assert.equal(existsSync(folder),false)
  symlinkSync(sibling,folder,'dir')
  assert.equal((await again.child('/admin')).status,503)
  renameSync(folder,join(dir,'linked'))
  renameSync(sibling,folder)
  assert.equal((await again.child('/api/account')).status,503)
  assert.equal((await again.root('/api/network/studio-one/members',cookie)).status,503)
  assert.equal((await again.root('/api/network/studio-one/restore',cookie,{})).status,503)
  assert.ok((await again.root('/api/network',cookie)).sites.every(site=>!site.available))
  await again.close()
})

test('hosted network configuration rejects ambiguous or untrusted mappings before opening site storage',t=>{
  const parent=mkdtempSync(join(tmpdir(),'plinth-network-config-'))
  t.after(()=>rmSync(parent,{recursive:true,force:true}))
  const dir=join(parent,'data')
  assert.throws(()=>createCMS(dir,{networkOrigins:hosted.networkOrigins}),/requires PLINTH_ORIGIN/)
  for (const networkOrigins of [
    'site','../site='+studioOrigin,'SITE='+studioOrigin,'site ='+studioOrigin,'site='+studioOrigin+',',
    'site='+studioOrigin+',site='+pressOrigin,'site='+studioOrigin+',other='+studioOrigin,
    'site='+primaryOrigin,'site='+primaryOrigin+':8443','site='+studioOrigin+',other=https://atelier.example.test',
    'site=http://site.example.test','site=https://*.example.test','site=https://UPPER.example.test',
    'site=https://alias.example.test:443','site=https://alias.example.test:0','site=https://alias.example.test:08443',
    'site=https://alias.example.test.','site=https://alias.example.test/','site=https://alias.example.test/#frag',
    'site=https://user:pass@alias.example.test','site=https://site.example.test?query','site=https://site.example.test/path',
    'site=https://site.localhost','site=https://127.0.0.1','site=https://[::1]','site=https://bad..example.test'
  ]) assert.throws(()=>createCMS(dir,{...hosted,networkOrigins}),/Network sites|network site|site key/,networkOrigins)
  assert.equal(existsSync(dir),false)
  assert.throws(()=>createCMS(dir,hosted),/owner account/)
  assert.throws(()=>createCMS(dir,{child:true,origin:studioOrigin}),/owner account/)
})

function secureCookie(result:{cookieHeader:string}) {
  assert.match(result.cookieHeader,/; HttpOnly; SameSite=Strict/)
  assert.match(result.cookieHeader,/; Secure(?:;|$)/)
  assert.doesNotMatch(result.cookieHeader,/; Domain=/i)
}
function duplicateHost(port:number,first:string,second:string) {
  return new Promise((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port,path:'/admin/login',headers:['Host',first,'Host',second]},res=>{
      res.resume()
      resolve(res.statusCode)
    })
    req.once('error',reject)
    req.end()
  })
}

test('the primary owner provisions only mapped HTTPS sites, and requests require one exact Host and their own origin',async t=>{
  const local=await network(t)
  await local.root('/api/account/setup',null,primary)
  await local.close()
  const {root,child,at,port,dir}=await network(t,local.dir,{...hosted,trustedProxy:'loopback'})
  const other=at(pressOrigin)
  assert.equal((await child('/admin/login')).status,403)
  assert.equal((await other('/')).status,403)
  assert.equal((await child('/api/account/setup',null,owner)).status,403)
  assert.equal(existsSync(join(dir,'sites')),false)
  const login=await root('/api/account/login',null,primary)
  secureCookie(login)
  const {cookie}=login
  assert.equal((await root('/api/site',cookie)).canNetwork,true)
  const registry=await root('/api/network',cookie)
  assert.deepEqual(registry.addresses,[{slug:studio.slug,origin:studioOrigin},{slug:'press',origin:pressOrigin}])
  const admin={...member,role:'administrator'}
  await root('/api/account/users',cookie,admin)
  const administrator=await root('/api/account/login',null,admin)
  assert.equal((await root('/api/network',administrator.cookie)).status,403)
  assert.equal((await root('/api/network',cookie,{...studio,slug:'not-approved',origin:studioOrigin})).status,403)
  for (const origin of [studioOrigin,pressOrigin,primaryOrigin.replace('https:','http:')]) {
    assert.equal((await root('/api/network',cookie,studio,{origin})).status,403)
  }
  assert.equal((await root('/api/network',cookie,{...studio,owner:null})).status,400)
  const created=await root('/api/network',cookie,{...studio,origin:'https://ignored.example.test'})
  assert.equal(created.status,201)
  assert.equal(created.site.origin,studioOrigin)
  assert.deepEqual((await root('/api/network',cookie)).addresses,[{slug:'press',origin:pressOrigin}])
  assert.equal((await root('/api/network',cookie,{...studio,slug:'press',owner:member})).status,201)
  assert.deepEqual((await root('/api/network',cookie)).addresses,[])
  for (const host of ['home.example.test:443','press.example.test:443','atelier.example.test','atelier.example.test:443',
    'atelier.example.test:08443','ATELIER.example.test:8443','atelier.example.test.:8443','x.atelier.example.test:8443',
    'atelier.example.test.example.org:8443','studio-one.localhost:'+port,'localhost:'+port,'127.0.0.1:'+port,'unknown.example.test']) {
    const result=await root('/admin/login',cookie,undefined,{host,'x-forwarded-host':'home.example.test'})
    assert.equal(result.status,403,host)
  }
  assert.equal(await duplicateHost(port,'home.example.test','atelier.example.test:8443'),400)
  assert.equal(await duplicateHost(port,'atelier.example.test:8443','home.example.test'),400)
  assert.equal((await child('/api/account/login',null,owner,{origin:primaryOrigin})).status,403)
  assert.equal((await child('/api/account/setup',null,member)).status,401)
  assert.equal((await child('/api/site',cookie)).status,401)
  const childLogin=await child('/api/account/login',null,owner)
  secureCookie(childLogin)
  assert.notEqual(cookie.split('=')[0],childLogin.cookie.split('=')[0])
  assert.equal((await root('/api/site',childLogin.cookie)).status,401)
  assert.equal((await other('/api/site',childLogin.cookie)).status,401)
  const secondLogin=await other('/api/account/login',null,member)
  secureCookie(secondLogin)
  assert.equal((await child('/api/site',secondLogin.cookie)).status,401)
  assert.equal((await child('/api/network',childLogin.cookie)).status,404)
  assert.equal((await child('/admin/network',childLogin.cookie)).status,403)
  const state=await child('/api/site',childLogin.cookie,undefined,{'x-forwarded-host':'home.example.test'})
  assert.equal(state.site.name,studio.name)
  assert.equal(state.canNetwork,false)
  assert.equal(state.mailEnabled,false)
  const current=await root('/api/site',cookie)
  current.site.pages[0].title='Primary homepage'
  const mainDraft={site:current.site,version:current.version}
  const primaryReview=await root('/api/publish/review',cookie,mainDraft)
  assert.equal((await root('/api/publish',cookie,{...mainDraft,review:primaryReview.review})).status,200)
  const {site,version}=state
  site.pages[0].title='Child homepage'
  const password='a temporary page password'
  const {id}=await child('/api/protection',childLogin.cookie,{password})
  const priv=site.pages.find(p=>p.type==='post')!
  Object.assign(priv,{title:'Child restricted post',visibility:'password',passwordId:id})
  assert.equal((await child('/api/publish',childLogin.cookie,{site,version},{origin:primaryOrigin})).status,403)
  const {review}=await child('/api/publish/review',childLogin.cookie,{site,version})
  assert.equal((await child('/api/publish',childLogin.cookie,{site,version,review})).status,200)
  const main=(await root('/')).bytes.toString(),content=(await child('/')).bytes.toString()
  assert.match(main,/Primary homepage/)
  assert.doesNotMatch(main,/Child homepage/)
  assert.match(content,/Child homepage/)
  assert.doesNotMatch(content,/Primary homepage/)
  assert.ok(main.includes(primaryOrigin+'/') && !main.includes(studioOrigin))
  assert.ok(content.includes(studioOrigin+'/') && !content.includes(primaryOrigin))
  assert.equal((await other('/')).status,302)
  const unlock=Buffer.from(new URLSearchParams({id:priv.id,password}).toString())
  assert.equal((await child('/api/unlock',null,unlock,{origin:primaryOrigin})).status,403)
  const guest={'x-real-ip':'192.0.2.1'}
  const stale=Buffer.from(new URLSearchParams({id:priv.id,password:'expired fixture'}).toString())
  for(let i=0;i<10;i++) assert.equal((await child('/api/unlock',null,stale,guest)).status,403)
  assert.equal((await child('/api/unlock',null,unlock,guest)).status,429)
  assert.equal((await child('/api/account/login',null,owner,guest)).status,200)
  const pass=await child('/api/unlock',null,unlock,{'x-real-ip':'192.0.2.2'})
  assert.equal(pass.status,303)
  secureCookie(pass)
  assert.match((await child('/'+priv.slug,pass.cookie)).bytes.toString(),/Child restricted post/)
  assert.doesNotMatch((await root('/'+priv.slug,pass.cookie)).bytes.toString(),/Child restricted post/)
  assert.equal((await child('/'+priv.slug,cookie)).status,401)
  secureCookie(await child('/api/account/logout',childLogin.cookie,{}))
})

test('existing sites require both a live mapping and active registration across restarts and suspension',async t=>{
  const local=await network(t)
  const setup=await local.root('/api/account/setup',null,primary)
  await local.root('/api/network',setup.cookie,studio)
  await local.close()
  const unmapped=await network(t,local.dir,{...hosted,networkOrigins:'press='+pressOrigin})
  const {cookie}=await unmapped.root('/api/account/login',null,primary)
  const registry=await unmapped.root('/api/network',cookie)
  assert.equal(registry.sites[0].origin,null)
  assert.equal(registry.sites[0].available,false)
  assert.equal((await unmapped.child('/admin')).status,403)
  assert.equal((await unmapped.root('/api/network/studio-one/members',cookie)).status,404)
  assert.equal((await unmapped.root(invites,cookie,recipient)).status,404)
  await unmapped.close()
  const active=await network(t,local.dir,hosted)
  const login=await active.child('/api/account/login',null,owner)
  assert.equal(login.user.owner,true)
  const invite=await active.root(invites,cookie,recipient,{'x-forwarded-host':'ignored.example.test'})
  assert.equal(new URL(invite.link).origin,studioOrigin)
  assert.equal((await active.child('/api/account/redeem',null,redeem(invite.link),{origin:primaryOrigin})).status,403)
  assert.equal((await active.root('/api/network/studio-one/suspend',cookie,{})).site.suspended,true)
  assert.equal((await active.child('/admin/login')).status,503)
  await active.close()
  const paused=await network(t,local.dir,hosted)
  assert.equal((await paused.child('/api/site',login.cookie)).status,503)
  assert.equal((await paused.root('/api/network/studio-one/restore',cookie,{})).site.suspended,false)
  assert.equal((await paused.child('/api/site',login.cookie)).site.name,studio.name)
  assert.equal((await paused.child('/api/account/redeem',null,redeem(invite.link))).status,200)
  secureCookie(await paused.child('/api/account/login',null,member))
  await paused.close()
  const single=await network(t,local.dir,{origin:primaryOrigin,mail:null})
  assert.equal((await single.root('/api/site',cookie)).canNetwork,false)
  assert.equal((await single.root('/api/network',cookie)).status,404)
  assert.equal((await single.child('/admin/login')).status,403)
})

test('only a primary owner session can change per-site upload rules, including after a restart',async t=>{
  const {root,child,dir,close}=await network(t)
  const {cookie}=await root('/api/account/setup',null,primary)
  const {site}=await root('/api/network',cookie,studio)
  assert.deepEqual(site.media,{quotaMiB:0,allowed:null,used:0})
  const login=await child('/api/account/login',null,owner)
  const path='/api/network/'+studio.slug+'/media'
  const rules={quotaMiB:1,allowed:['image','track']}
  const app=await root('/api/account/apps',cookie,{name:'Client',currentPassword:primary.password})
  assert.equal((await root(path,null,rules,{authorization:'Bearer '+app.password})).status,403)
  assert.equal((await child(path,login.cookie,rules)).status,404)
  assert.equal((await root(path,cookie,rules,{origin:'https://other.test'})).status,403)
  assert.equal((await root(path,cookie,rules,{'x-plinth':''})).status,403)
  await root('/api/account/users',cookie,{...member,role:'administrator'})
  const admin=await root('/api/account/login',null,member)
  assert.equal((await root(path,admin.cookie,rules)).status,403)
  for(const body of [{quotaMiB:-1},{quotaMiB:1.1},{quotaMiB:1e12},{quotaMiB:'2'},{quotaMiB:null},
    {allowed:[]},{allowed:'image'},{allowed:['image','image']},{allowed:['plugin']},{allowed:['constructor']},
    {owner:true,quotaMiB:1},{}]) {
    assert.equal((await root(path,cookie,body)).status,400,JSON.stringify(body))
  }
  const changed=await root(path,cookie,{...rules,previous:site.media})
  assert.equal(changed.status,200,changed.error)
  assert.deepEqual(changed.site.media,{...rules,used:0})
  assert.equal((await root(path,cookie,{quotaMiB:2,previous:site.media})).status,409)
  const pdf=Buffer.from('%PDF-1.7\n%%EOF\n')
  for(const route of ['/api/uploads?name=test.jpg','/api/v1/media?name=test.jpg']) {
    const denied=await child(route,login.cookie,pdf,{'content-type':'image/jpeg'})
    assert.equal(denied.status,403,denied.error)
    assert.match(denied.error,/upload category/)
  }
  assert.equal((await root('/api/uploads?name=proof.pdf',cookie,pdf)).status,201)
  const track=Buffer.from('WEBVTT\n\n00:00.000 --> 00:01.000\nCaption\n')
  assert.equal((await child('/api/v1/media?name=track.vtt',login.cookie,track)).status,201)
  const {allowance}=await child('/api/media',login.cookie)
  assert.deepEqual(allowance,{...rules,remaining:1048576-track.length})
  assert.equal((await root('/api/media',cookie)).allowance,undefined)
  await close()
  const again=await network(t,dir)
  assert.equal((await again.child('/api/uploads',login.cookie,pdf)).status,403)
  assert.deepEqual((await again.root('/api/network',cookie)).sites[0].media,{...rules,used:track.length})
  const reset=await again.root(path,cookie,{quotaMiB:0,allowed:null})
  assert.deepEqual(reset.site.media,{quotaMiB:0,allowed:null,used:track.length})
  assert.equal((await again.child('/api/uploads',login.cookie,pdf)).status,201)
})

test('concurrent media writes cannot exceed the quota, including Trash, exact limits and a reduced allowance',async t=>{
  const {root,child}=await network(t)
  const {cookie}=await root('/api/account/setup',null,primary)
  await root('/api/network',cookie,studio)
  const login=await child('/api/account/login',null,owner)
  const path='/api/network/'+studio.slug+'/media'
  const upload=(n:number)=>{const bytes=Buffer.alloc(n);bytes.write('%PDF-1.7\n');return child('/api/uploads?name=file.pdf',login.cookie,bytes)}
  await root(path,cookie,{quotaMiB:1})
  const attempts=await Promise.all([upload(600*1024),upload(600*1024)])
  assert.deepEqual(attempts.map(r=>r.status).sort(),[201,413])
  const first=attempts.find(r=>r.status===201)!
  const trash='/api/media/'+first.id
  await child(trash+'/trash',login.cookie,{})
  assert.equal((await child('/api/media',login.cookie)).allowance.remaining,424*1024)
  assert.equal((await child(first.src)).status,200)
  assert.equal((await upload(424*1024+1)).status,413)
  assert.equal((await upload(424*1024)).status,201)
  assert.equal((await child('/api/media',login.cookie)).allowance.remaining,0)
  assert.equal((await upload(1024)).status,413)
  await root(path,cookie,{quotaMiB:0})
  assert.equal((await upload(1024)).status,201)
  const changed=await root(path,cookie,{quotaMiB:1,allowed:['audio']})
  assert.equal(changed.site.media.used,1025*1024)
  assert.equal((await child('/api/media',login.cookie)).allowance.remaining,0)
  assert.equal((await child(trash+'/restore',login.cookie,{})).status,200)
  assert.equal((await child(first.src)).status,200)
})
