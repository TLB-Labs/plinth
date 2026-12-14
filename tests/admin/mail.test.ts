import type {TestContext} from 'node:test'
import type {SpawnOptions} from 'node:child_process'
import type {User,EditorState} from '../../types/admin.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {request} from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createMail} from '../../server/admin/mail.ts'
import {createAccounts,passwordHash} from '../../server/admin/accounts.ts'
import {createCMS} from '../../server.ts'
import {block} from '../../public/blocks/model.ts'

const origin='https://cms.example.test'
const password='disposable test passphrase'
const next='changed disposable passphrase'
const identity=(id:string)=>({email:id+'@example.test',password})
const invite={email:'invitee@example.test',name:'Invited editor',role:'editor'}
const tokenFrom=(message:string)=>message.match(/#(?:invite|reset)=([\w-]{43})/)![1]
function fakeTransport() {
  const outbox:{path:string,args:string[],options:SpawnOptions,message:string,finish:(code:number)=>void}[]=[]
  const fake={outbox,code:0,wait:false,options:{
    path:'/fake/mail-only',from:'alerts@example.test',
    spawn(path:string,args:string[],options:SpawnOptions) {
      const child=Object.assign(new EventEmitter(),{stdin:Object.assign(new EventEmitter(),{end(message:string) {
        const finish=(code:number)=>child.emit('close',code)
        outbox.push({path,args,options,message,finish})
        if (!fake.wait) finish(fake.code)
      }})})
      return child
    }
  }}
  return fake
}

test('mail is opt-in, requires HTTPS and passes a single plain text message to a fixed program without a shell',async()=>{
  const fake=fakeTransport()
  assert.equal(createMail(origin,{}),null)
  assert.throws(()=>createMail('http://cms.example.test',fake.options),/HTTPS/)
  assert.throws(()=>createMail(origin+'/nested',fake.options),/HTTPS/)
  for (const bad of [{path:'mailer'},{path:''},{from:''},{from:'admin@example.test\nBcc: extra@example.test'}]) {
    assert.throws(()=>createMail(origin,{...fake.options,...bad}),/PLINTH_SENDMAIL_PATH/)
  }
  const mail=createMail(origin,fake.options)!
  for (const to of ['-X@example.test','a\r\nBcc:b@example.test','a,b@example.test','name <a@example.test>','|pipe@example.test']) {
    assert.equal(await mail.send('moderation',to),false)
  }
  assert.equal(await mail.send('reset','ok@example.test','https://attacker.example.test'),false)
  assert.equal(fake.outbox.length,0)
  assert.equal(await mail.send('moderation','owner+notes@example.test'),true)
  const {path,args,options,message}=fake.outbox[0]
  assert.equal(path,fake.options.path)
  assert.deepEqual(args,['-i','-t'])
  assert.deepEqual(options.stdio,['pipe','ignore','ignore'])
  assert.deepEqual(Object.keys(options.env!),['PATH'])
  assert.equal(options.shell,false)
  assert.ok(options.timeout!>0)
  assert.match(message,/^From: alerts@example.test\r\nTo: owner\+notes@example.test\r\nSubject:/)
  assert.ok(message.includes(origin+'/admin/comments'))
  assert.doesNotMatch(message,/text\/html/)
  fake.code=1
  assert.equal(await mail.send('signup','owner@example.test'),false)
  const missing=createMail(origin,{...fake.options,spawn(){throw Error('private system details')}})
  assert.equal(await missing!.send('signup','owner@example.test'),false)
})

async function start(t:TestContext,{hosted=true,enabled=true,trustedProxy=false}={}) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-fake-mail-'))
  const db=new DatabaseSync(join(dir,'plinth.sqlite'))
  const fake=fakeTransport()
  let server:ReturnType<typeof createCMS>
  t.after(async()=>{
    if (server?.listening) await new Promise<void>(done=>server.close(()=>done()))
    db.close()
    rmSync(dir,{recursive:true,force:true})
  })
  createAccounts(db)
  const hash=await passwordHash(password)
  for (const id of ['owner','admin','writer','inactive']) {
    db.prepare('INSERT INTO accounts (id,email,name,password,role,owner,disabled) VALUES (?,?,?,?,?,?,?)')
      .run(id,identity(id).email,id,hash,['owner','admin'].includes(id)?'administrator':'author',Number(id==='owner'),Number(id==='inactive'))
  }
  server=createCMS(dir,{origin:hosted?origin:undefined,mail:enabled?fake.options:{},trustedProxy:trustedProxy?'loopback':undefined})
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const address=server.address()
  assert.ok(address && typeof address==='object')
  const port=address.port
  const base=hosted?origin:'http://127.0.0.1:'+port
  type Reply<P extends string>={status:number|string,cookie:string,mailEnabled:boolean}&(
    P extends '/api/site'?EditorState:P extends '/api/draft'|'/api/publish'?{version:number}:
    P extends '/api/publish/review'?{review:string}:
    P extends '/users'?{users:{id:string,recoveryRequested:number|null}[],links:unknown[]}:
    P extends '/login'|''?{user:User}:{sent?:boolean,link:string})
  const call=<P extends string>(route:P,data?:object|null,cookie?:string|null,headers:Record<string,string>={})=>new Promise<Reply<P>>((resolve,reject)=>{
    const path=route.startsWith('/api/')?route:'/api/account'+route
    const req=request({host:'127.0.0.1',port,path,method:data?'POST':'GET',
      headers:{host:new URL(base).host,origin:base,'x-plinth':'editor','content-type':'application/json',cookie:cookie||'',...headers}},async res=>{
      let raw=''
      for await (const chunk of res) raw+=chunk
      resolve({status:res.statusCode,cookie:res.headers['set-cookie']?.[0].split(';')[0],...JSON.parse(raw)})
    })
    req.once('error',reject)
    req.end(data?JSON.stringify(data):undefined)
  })
  const login=async (id:string)=>(await call('/login',identity(id))).cookie
  async function publishSite(data:object,cookie:string) {
    const {review}=await call('/api/publish/review',data,cookie)
    return call('/api/publish',{...data,review},cookie)
  }
  return {fake,db,call,login,publishSite}
}

test('local sites ignore operator mail and an unconfigured hosted site keeps private handoff',async t=>{
  for (const mode of [{hosted:false},{enabled:false}]) {
    const {fake,call,login}=await start(t,mode)
    const owner=await login('owner')
    assert.equal((await call('')).mailEnabled,false)
    assert.equal((await call('/api/site',null,owner)).mailEnabled,false)
    assert.equal((await call('/invites',{...invite,delivery:'email'},owner)).status,400)
    assert.match((await call('/invites',invite,owner)).link,/^\/admin\/login#invite=/)
    await call('/recover',identity('writer'))
    await call('/recover',identity('owner'))
    const people=await call('/users',null,owner)
    assert.deepEqual(people.users.filter(person=>person.recoveryRequested).map(u=>u.id),['writer'])
    assert.equal(people.links.length,1)
    assert.equal(fake.outbox.length,0)
  }
})

test('self-service recovery gives identical responses, ignores spoofed recipients and preserves an existing usable link',async t=>{
  const {fake,db,call,login}=await start(t)
  const writer=await login('writer')
  assert.equal((await call('')).mailEnabled,true)
  assert.equal((await call('/recover',identity('writer'),null,{origin:'https://other.example.test'})).status,403)
  const unknown=await call('/recover',identity('missing'))
  assert.deepEqual(unknown,{ok:true,cookie:undefined,status:202})
  assert.deepEqual(await call('/recover',identity('inactive')),unknown)
  assert.equal(fake.outbox.length,0)
  fake.wait=true
  const response=await call('/recover',{email:'WRITER@example.test',to:'other@example.test'},null,{'x-forwarded-host':'other.example.test'})
  assert.deepEqual(response,unknown)
  for (let i=0;i<5;i++) assert.deepEqual(await call('/recover',identity('writer')),unknown)
  assert.equal((await call('/recover',identity('writer'))).status,429)
  assert.equal(fake.outbox.length,1)
  const {message,finish}=fake.outbox[0]
  assert.match(message,/To: writer@example.test\r\n/)
  assert.ok(message.includes(origin+'/admin/login#reset='))
  assert.doesNotMatch(message,/other.example.test/)
  const token=tokenFrom(message)
  const row=db.prepare('SELECT * FROM account_links').get()!
  assert.ok(!JSON.stringify(row).includes(token))
  assert.equal(row.userId,'writer')
  finish(0)
  const redeem={kind:'reset',token,password:next}
  assert.equal((await call('/redeem',redeem)).status,200)
  assert.equal((await call('/redeem',redeem)).status,400)
  assert.equal((await call('',null,writer)).user,null)
  assert.equal((await call('/login',{...identity('writer'),password:next})).status,200)
})

test('self-service delivery stays bounded across visitors and preserves eligible requests for manual review',async t=>{
  const {fake,db,call,login}=await start(t,{trustedProxy:true})
  const add=db.prepare("INSERT INTO accounts (id,email,name,password,role) SELECT ?,?,name,password,role FROM accounts WHERE id='writer'")
  for(let i=0;i<30;i++) add.run('reader-'+i,identity('reader-'+i).email)
  const first={'x-real-ip':'192.0.2.1'}
  const batch=await Promise.all(Array.from({length:30},(_,i)=>call('/recover',identity('reader-'+i),null,first)))
  assert.ok(batch.every(response=>response.status===202))
  assert.equal(fake.outbox.length,30)
  assert.equal((await call('/recover',identity('writer'),null,first)).status,429)
  const accepted=await call('/recover',identity('writer'),null,{'x-real-ip':'192.0.2.2'})
  assert.deepEqual(accepted,batch[0])
  assert.equal(fake.outbox.length,30)
  const cookie=await login('owner')
  const people=await call('/users',null,cookie)
  assert.deepEqual(people.users.filter(person=>person.recoveryRequested).map(person=>person.id),['writer'])
  assert.equal((await call('/invites',{...invite,delivery:'email'},cookie)).status,201)
  assert.equal(fake.outbox.length,31)
})

test('only the owner can receive and use an owner reset link, even with another administrator',async t=>{
  const {fake,call,login,db}=await start(t)
  const admin=await login('admin')
  assert.equal((await call('/users/owner/reset',{delivery:'email'},admin)).status,403)
  assert.equal(fake.outbox.length,0)
  assert.equal((await call('/recover',identity('owner'))).status,202)
  const {message}=fake.outbox[0]
  assert.match(message,/To: owner@example.test/)
  const {id}=db.prepare('SELECT id FROM account_links').get()!
  assert.equal((await call('/users',null,admin)).links.length,0)
  assert.equal((await call('/links/'+id+'/revoke',{},admin)).status,404)
  assert.equal((await call('/redeem',{kind:'reset',password:next,token:tokenFrom(message)})).status,200)
  assert.equal((await call('/login',{...identity('owner'),password:next})).user.owner,true)
})

test('administrators choose email explicitly, emailed secrets stay out of responses and failed delivery revokes only that token',async t=>{
  const {fake,call,login,db}=await start(t)
  const owner=await login('owner')
  const writer=await login('writer')
  const mode={delivery:'email'}
  assert.equal((await call('/invites',{...invite,...mode},writer)).status,403)
  assert.equal((await call('/users/inactive/reset',mode,owner)).status,404)
  const manual=await call('/invites',invite,owner)
  assert.ok(manual.link)
  assert.equal(fake.outbox.length,0)
  const result=await call('/invites',{...invite,...mode},owner)
  assert.equal(result.sent,true)
  assert.equal(result.link,undefined)
  const {message}=fake.outbox[0]
  assert.ok(message.includes(origin+'/admin/login#invite='))
  assert.match(message,/To: invitee@example.test/)
  const token=tokenFrom(message)
  assert.ok(!JSON.stringify(await call('/users',null,owner)).includes(token))
  assert.equal((await call('/redeem',{kind:'invite',token,password})).status,200)
  assert.equal((await call('/login',{email:invite.email,password})).user.role,'editor')
  const sent=await call('/users/writer/reset',{...mode,email:invite.email},owner)
  assert.ok(sent.sent && !sent.link)
  assert.match(fake.outbox[1].message,/To: writer@example.test/)
  fake.code=1
  const failed=await call('/users/writer/reset',mode,owner)
  assert.equal(failed.status,502)
  assert.ok(!failed.link)
  assert.equal(db.prepare('SELECT count(*) AS n FROM account_links').get()!.n,0)
  assert.equal((await call('/recover',identity('writer'))).status,202)
  assert.equal(db.prepare('SELECT count(*) AS n FROM account_links').get()!.n,0)
  assert.ok(db.prepare("SELECT recoveryRequested FROM accounts WHERE id='writer'").get()!.recoveryRequested)
  fake.wait=true
  await call('/recover',identity('writer'))
  const replacement=await call('/users/writer/reset',{},owner)
  fake.outbox.at(-1)!.finish(1)
  assert.equal((await call('/redeem',{kind:'reset',token:tokenFrom(replacement.link),password:next})).status,200)
})

test('only published notification settings send owner notices, with no guest details or duplicate notices',async t=>{
  const {fake,call,login,publishSite}=await start(t)
  const owner=await login('owner')
  const {site,version,mailEnabled}=await call('/api/site',null,owner)
  assert.equal(mailEnabled,true)
  const article=site.pages.find(page=>page.type==='post')!
  const guest={pageId:article.id,email:'guest@example.test',name:'Visitor',text:'Private moderation content'}
  site.settings={...site.settings,registration:true,discussion:{posts:true,moderate:true}}
  const publish=await publishSite({site,version},owner)
  assert.equal(publish.status,200)
  assert.equal((await call('/api/comments',guest)).status,'pending')
  assert.equal((await call('/register',{...identity('first'),name:'First visitor'})).status,202)
  assert.equal(fake.outbox.length,0)
  Object.assign(site.settings,{notifySignups:true,notifyModeration:true})
  assert.equal((await publishSite({site,version:publish.version},owner)).status,200)
  await call('/register',{...identity('first'),name:'Duplicate'})
  await call('/api/comments',guest,owner)
  assert.equal(fake.outbox.length,0)
  for (const id of ['second','third']) {
    assert.equal((await call('/register',{...identity(id),name:'Second visitor'})).status,202)
    assert.equal((await call('/api/comments',guest)).status,'pending')
  }
  assert.equal(fake.outbox.length,2)
  assert.ok(fake.outbox[0].message.includes(origin+'/admin/people'))
  assert.ok(fake.outbox[1].message.includes(origin+'/admin/comments'))
  for (const {message} of fake.outbox) {
    assert.match(message,/To: owner@example.test/)
    assert.doesNotMatch(message,/Visitor|guest@|second@|third@|Private moderation|#reset|#invite/i)
  }
})

test('published Forms alerts follow storage, omit answers and never block or retry a received response',async t=>{
  const {fake,call,login,db,publishSite}=await start(t)
  const owner=await login('owner')
  const {site,version}=await call('/api/site',null,owner)
  const page=site.pages[0]
  const questions=JSON.stringify([{label:'Comment',kind:'message',choices:'',required:'true',when:'',equals:''}])
  const form=block('plugin-PlinthForms',{values:{title:'Private enquiry',questions,results:'[]'}})
  site.plugins=['PlinthForms']
  page.children=[form]
  const submit=(extra={})=>call('/api/forms/PlinthForms',{entry:page.id,block:form.id,answers:{Comment:'Private answer'},...extra},
    null,{'x-plinth':'form','x-forwarded-host':'other.example.test'})
  const release=await publishSite({site,version},owner)
  assert.equal(release.status,200)
  assert.equal((await submit()).status,201)
  site.settings={...site.settings,notifyForms:true}
  const draft=await call('/api/draft',{intent:'edit',site,version:release.version},owner)
  assert.equal(draft.status,200)
  assert.equal((await submit()).status,201)
  assert.equal((await publishSite({site,version:draft.version},owner)).status,200)
  assert.equal((await submit({to:'other@example.test'})).status,400)
  assert.equal(fake.outbox.length,0)
  fake.wait=true
  assert.equal((await submit()).status,201)
  const count=()=>db.prepare('SELECT count(*) AS n FROM form_responses').get()!.n
  assert.equal(count(),3)
  assert.equal(fake.outbox.length,1)
  const {message,finish}=fake.outbox[0]
  assert.match(message,/To: owner@example.test\r\nSubject: New Plinth Forms response/)
  assert.ok(message.includes(origin+'/admin/plugins?responses=PlinthForms'))
  assert.doesNotMatch(message,/Private|Comment|other.example.test/)
  finish(1)
  assert.equal((await submit()).status,201)
  assert.equal(fake.outbox.length,1)
  assert.equal(count(),4)

  const seed=db.prepare('INSERT INTO form_responses (plugin,created,answers) SELECT plugin,created,answers FROM form_responses WHERE id=1')
  for(let i=4;i<89;i++) seed.run()
  assert.equal(fake.outbox.length,1)
  assert.equal((await submit()).status,201)
  assert.equal(count(),90)
  assert.equal(fake.outbox.length,2)
  const warning=fake.outbox[1]
  assert.match(warning.message,/To: owner@example.test\r\nSubject: Plinth Forms inbox capacity warning/)
  assert.match(warning.message,/90 of 100/)
  assert.ok(warning.message.includes(origin+'/admin/plugins?responses=PlinthForms'))
  assert.doesNotMatch(warning.message,/Private|Comment|other.example.test/)
  warning.finish(1)
  assert.equal((await submit()).status,201)
  assert.equal(fake.outbox.length,2)
  assert.equal(count(),91)
  const writer=await login('writer')
  const inbox='/api/form-inbox/PlinthForms'
  assert.equal((await call(inbox)).status,401)
  assert.equal((await call(inbox,null,writer)).status,403)
  assert.equal((await call(inbox,{remove:[1]},writer)).status,403)
  assert.equal((await call(inbox,null,owner)).status,200)
  assert.equal(Object.hasOwn(await call('/api/site?view=entries',null,writer),'formCount'),false)
  assert.equal(count(),91)
})
