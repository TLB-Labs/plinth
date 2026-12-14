import type {EditorState,User} from '../../types/admin.ts'
import type {Site,SiteSettings} from '../../types/content.ts'
import type {PrivacyPreview} from '../../public/admin/privacy.ts'
import type {TestContext} from 'node:test'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { request } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCMS } from '../../server.ts'
import {publishSite} from '../helpers/http.ts'
import { createAccounts } from '../../server/admin/accounts.ts'
import { privacyURL } from '../../public/admin/privacy-policy.ts'

const email = 'member@example.test'
const digest = (text:string)=>createHash('sha256').update(text).digest('hex')

async function setup(t:TestContext) {
  const dir = mkdtempSync(join(tmpdir(),'plinth-privacy-'))
  const server = createCMS(dir)
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  const db = new DatabaseSync(join(dir,'plinth.sqlite'))
  t.after(async()=>{
    db.close()
    await new Promise<void>(resolve=>server.close(()=>resolve()))
    rmSync(dir,{recursive:true})
  })
  const address=server.address()
  assert.ok(address && typeof address==='object')
  const origin = 'http://127.0.0.1:'+address.port
  async function call<T=unknown>(path:string,data?:object,actor:string|null='owner',headers:Record<string,string>={}) {
    const credentials={origin,'x-plinth':'editor',...(actor?{cookie:'plinth_owner='+actor}:{}),...headers}
    const response=path==='/api/publish' && data && !('pageId' in data && data.pageId)?
      await publishSite(origin,data,credentials):
      await fetch(origin+path,{method:data?'POST':'GET',headers:credentials,body:data && JSON.stringify(data)})
    const result:T = await response.json()
    return {status:response.status,result,headers:response.headers}
  }
  const api = <T=unknown>(path='',...args:[data?:object,actor?:string|null,headers?:Record<string,string>])=>call<T>('/api/privacy'+path,...args)
  if (!process.env.PLINTH_PASSWORD) assert.equal((await api()).status,403)
  for (const [id,role] of [['owner','administrator'],['member','author'],['another','editor']]) {
    db.prepare('INSERT INTO accounts(id,name,email,password,role,owner,bio,url,recoveryRequested) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(id,'Name '+id,id+'@example.test','not-for-export',role,Number(id==='owner'),'Bio '+id,'https://example.test/'+id,111)
    db.prepare('INSERT INTO sessions(hash,userId,expires) VALUES(?,?,?)').run(digest(id),id,Date.now()+60000)
  }
  db.exec("UPDATE accounts SET avatar='/images/coast.webp',adminLanguage='es' WHERE id='member'")
  db.prepare('INSERT INTO application_passwords VALUES(?,?,?,?,?)').run('app','member','Automation',digest('secret-token'),'2026-01-01')
  db.prepare('INSERT INTO application_passwords VALUES(?,?,?,?,?)').run('app2','owner','Admin',digest('admin-token'),'2026-01-01')
  db.prepare('INSERT INTO account_links(id,kind,issuerId,hash,expires,userId) VALUES(?,?,?,?,?,?)')
    .run('reset','reset','owner',digest('recovery'),Date.now()+60000,'member')
  const {site,version} = (await call<EditorState>('/api/site')).result
  const page=site.pages.find(p=>p.type==='post')!
  page.authorId='member'
  assert.equal((await call('/api/publish',{site,version})).status,200)
  for (const [id,author,address] of [['guest',null,email],['account','member','old@example.test'],['other','another',email],['unrelated',null,'elsewhere@example.test']]) {
    db.prepare('INSERT INTO comments(id,pageId,userId,name,email,text,created,status) VALUES(?,?,?,?,?,?,?,?)')
      .run(id,page.id,author,'Commenter '+id,address,'Comment '+id,'2025-01-01','approved')
  }
  db.prepare('INSERT INTO editorial_notes(id,pageId,authorId,text,created) VALUES(?,?,?,?,?)').run('note',page.id,'member','Private note','2025-01-01')
  db.prepare('INSERT INTO editorial_notes(id,pageId,authorId,text,created,parentId) VALUES(?,?,?,?,?,?)').run('reply',page.id,'another','Other reply','2025-01-02','note')
  db.exec("INSERT INTO note_reactions VALUES('note','member','👍'),('note','another','❤️')")
  db.exec("INSERT INTO note_anchors VALUES('note',0,'Selected quote'); INSERT INTO note_mentions VALUES('reply','member',0,7),('note','another',0,8); INSERT INTO note_reads VALUES('reply','member'),('note','another')")
  async function start(action:string,address=email) {
    const {result,status}=await api<{id:string,link:string,error?:string}>('',{action,email:address})
    assert.equal(status,201,result.error)
    return {id:result.id,token:result.link.split('#')[1]}
  }
  async function confirm(action:string,address=email) {
    const {id,token}=await start(action,address)
    assert.equal((await api('/verify',{token,confirm:true},null)).status,200)
    const preview=await api<PrivacyPreview & {error?:string}>('/'+id+'/preview')
    assert.equal(preview.status,200,preview.result.error)
    return {id,...preview.result}
  }
  return {db,call,api,start,confirm,origin,page}
}

test('privacy links require a configured admin, are scoped, single-use and expire',async t=>{
  const {db,api,start,origin}=await setup(t)
  assert.equal((await api<{mailEnabled:boolean}>()).result.mailEnabled,false)
  assert.equal((await api('',{action:'export',email,delivery:'email'})).status,400)
  assert.equal(db.prepare('SELECT count(*) AS n FROM privacy_requests').get()!.n,0)
  assert.equal((await api('',undefined,null)).status,401)
  assert.equal((await api('',undefined,'another')).status,403)
  assert.equal((await api('',undefined,null,{authorization:'Bearer admin-token'})).status,403)
  assert.equal((await api('',{action:'erase',email},'owner',{origin:'https://elsewhere.test'})).status,403)
  const first=await start('export')
  const {id,token}=await start('export')
  assert.equal((await api('/verify',{token:first.token,confirm:true},null)).status,410)
  assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM privacy_requests').all()),new RegExp(token))
  const response=await fetch(origin+'/api/privacy/verify')
  assert.match(await response.text(),/Confirm a privacy request/)
  assert.equal(response.headers.get('cache-control'),'no-store')
  assert.equal((await api('/'+id+'/preview')).status,409)
  assert.equal((await api('/verify',{token,confirm:true},null,{origin:'https://elsewhere.test'})).status,403)
  const inspected = await api<{action:string,email?:never}>('/verify',{token},null)
  assert.equal(inspected.result.action,'export')
  assert.equal(inspected.result.email,undefined)
  assert.equal((await api('/'+id+'/preview')).status,409)
  assert.equal((await api('/verify',{token,confirm:true},null)).status,200)
  assert.equal((await api('/verify',{token,confirm:true},null)).status,410)
  db.prepare('UPDATE privacy_requests SET expires=0 WHERE id=?').run(id)
  assert.equal((await api('/'+id+'/preview')).status,410)
  const next=await start('erase')
  assert.equal((await api('/'+next.id+'/cancel',{})).status,200)
  assert.equal((await api('/verify',{token:next.token,confirm:true},null)).status,410)
})

test('portable export requires review and includes only the subject’s own data, never credentials or other commenters',async t=>{
  const {api,confirm,db,page}=await setup(t)
  const {id,stamp,counts}=await confirm('export',' MEMBER@example.test ')
  assert.equal(counts.comments,2)
  assert.equal(counts.notes,1)
  assert.equal(counts.readNotes,1)
  assert.equal(counts.mentions,1)
  assert.equal(counts.reactions,1)
  assert.equal((await api('/'+id+'/erase',{stamp,confirm:true})).status,409)
  const response=await api<{account:User,entries:{id:string}[],comments:unknown[],notes:{quote:string,text:string}[],mentions:unknown[],readNotes:unknown[],applications:{name:string}[]}>('/'+id+'/export',{stamp,confirm:true})
  assert.equal(response.status,200)
  assert.match(response.headers.get('content-disposition')!,/attachment/)
  const data=response.result
  assert.equal(data.account.bio,'Bio member')
  assert.equal(data.account.avatar,'/images/coast.webp')
  assert.equal(data.account.adminLanguage,'es')
  assert.equal(data.entries[0].id,page.id)
  assert.equal(data.comments.length,2)
  assert.equal(data.notes[0].text,'Private note')
  assert.equal(data.notes[0].quote,'Selected quote')
  assert.deepEqual(data.mentions,[{noteId:'reply'}])
  assert.deepEqual(data.readNotes,[{noteId:'reply'}])
  assert.equal(data.applications[0].name,'Automation')
  assert.doesNotMatch(JSON.stringify(data),/not-for-export|password|hash|secret-token|Comment other|Other reply|elsewhere@example.test/)
  assert.equal((await api('/'+id+'/export',{stamp,confirm:true})).status,410)
  assert.equal(db.prepare('SELECT count(*) AS count FROM privacy_requests').get()!.count,0)
})

test('email mentions are private form review leads only, never exported or erased automatically',async t=>{
  const {api,confirm,db}=await setup(t)
  assert.deepEqual((await confirm('export')).formMatches,[])
  db.exec('CREATE TABLE form_responses(id INTEGER PRIMARY KEY, plugin TEXT, created TEXT, answers TEXT)')
  const created='2026-05-07T01:02:03.000Z'
  function save(id:number,label:string,value:string) {
    db.prepare('INSERT INTO form_responses VALUES(?,?,?,?)').run(id,'PlinthForms',created,
      JSON.stringify([['Form','Secret form'],['Page','Secret page'],[label,value],['Result','Secret result']]))
  }
  save(1,'Email',email.toUpperCase())
  save(2,'Message','Ask '+email+' for secret details.')
  save(3,'Contact '+email,'A different answer')
  save(4,'Message','unrelated@example.test')
  const preview=await confirm('export')
  assert.deepEqual(preview.formMatches,[2,1].map(id=>({id,plugin:'PlinthForms',created})))
  assert.doesNotMatch(JSON.stringify(preview),/secret|unrelated|different answer|Message/i)
  assert.equal((await api('/'+preview.id+'/preview',undefined,'another')).status,403)
  const exported=await api('/'+preview.id+'/export',{stamp:preview.stamp,confirm:true})
  assert.equal(exported.status,200)
  assert.doesNotMatch(JSON.stringify(exported.result),/formMatches|PlinthForms|Secret form|secret details/)
  const erase=await confirm('erase')
  assert.deepEqual(erase.formMatches,preview.formMatches)
  save(5,'Message','New question from '+email)
  assert.equal((await api('/'+erase.id+'/erase',{stamp:erase.stamp,confirm:true})).status,409)
  const next=(await api<PrivacyPreview>('/'+erase.id+'/preview')).result
  assert.equal(next.formMatches.length,3)
  const rows=()=>db.prepare('SELECT * FROM form_responses ORDER BY id').all()
  const before=rows()
  assert.equal((await api('/'+erase.id+'/erase',{stamp:next.stamp,confirm:true})).status,200)
  assert.deepEqual(rows(),before)
})

test('erasure rejects stale previews and preserves content, replies and other users while revoking access',async t=>{
  const {api,call,confirm,db,page}=await setup(t)
  const original=(await call<EditorState>('/api/site')).result
  const {id,stamp}=await confirm('erase')
  assert.equal((await api('/'+id+'/erase',{stamp})).status,409)
  db.exec("UPDATE comments SET text='new text' WHERE id='guest'")
  assert.equal((await api('/'+id+'/erase',{stamp,confirm:true})).status,409)
  const latest=(await api<PrivacyPreview>('/'+id+'/preview')).result
  assert.equal((await api('/'+id+'/erase',{stamp:latest.stamp,confirm:true})).status,200)
  const account=db.prepare("SELECT * FROM accounts WHERE id='member'").get()!
  assert.equal(account.disabled,1)
  assert.equal(account.name,'Former editor')
  assert.notEqual(account.email,email)
  assert.deepEqual([account.bio,account.url,account.avatar,account.password],['','','',''])
  assert.equal(account.adminLanguage,'en')
  assert.equal(account.recoveryRequested,null)
  for (const table of ['sessions','application_passwords','account_links','note_reactions']) {
    assert.equal(db.prepare("SELECT 1 FROM "+table+" WHERE userId='member'").get(),undefined)
  }
  assert.equal(db.prepare('SELECT count(*) AS n FROM comments WHERE erased=1 AND email=? AND userId IS NULL').get('')!.n,2)
  assert.equal(db.prepare("SELECT text FROM comments WHERE id='other'").get()!.text,'Comment other')
  assert.equal(db.prepare("SELECT text FROM editorial_notes WHERE id='reply'").get()!.text,'Other reply')
  assert.equal(db.prepare("SELECT authorId FROM editorial_notes WHERE id='note'").get()!.authorId,'')
  for (const table of ['note_mentions','note_reads','note_anchors']) assert.equal(db.prepare('SELECT count(*) AS n FROM '+table).get()!.n,0)
  const current=(await call<EditorState>('/api/site')).result
  assert.deepEqual(current.site,original.site)
  assert.deepEqual(current.releases,original.releases)
  assert.equal(current.site.pages.find(p=>p.id===page.id)!.authorId,'member')
  assert.equal((await call<{item:User}>('/api/v1/users/member')).result.item.name,'Former editor')
  assert.equal((await call('/api/site',undefined,'member')).status,401)
})

test('recovering a saved site keeps editorial work without undoing a later privacy erasure',async t=>{
  const {api,call,confirm,db,page}=await setup(t)
  const {site,version}=(await call<EditorState>('/api/site')).result
  const entry=site.pages.find(p=>p.id===page.id)!
  entry.title='An editorial correction'
  assert.equal((await call('/api/draft',{site,version,intent:'edit'})).status,200)
  async function restore(path:string) {
    const preview=await call<{version:number,review:string}>(path+'?review=1')
    assert.equal(preview.status,200)
    const {version,review}=preview.result
    const result=await call<{copyId:number}>(path+'/restore',{version,review})
    assert.equal(result.status,200)
    return result.result.copyId
  }
  const copyId=await restore('/api/releases/1')
  const {id,stamp}=await confirm('erase')
  assert.equal((await api('/'+id+'/erase',{stamp,confirm:true})).status,200)
  await restore('/api/draft-copies/'+copyId)
  const recovered=(await call<EditorState>('/api/site')).result
  assert.equal(recovered.site.pages.find(p=>p.id===page.id)?.title,entry.title)
  assert.equal(recovered.releases.length,1)
  assert.equal((await call('/api/site',undefined,'member')).status,401)
  assert.equal((await call<{item:User}>('/api/v1/users/member')).result.item.name,'Former editor')
  assert.equal(db.prepare("SELECT count(*) AS n FROM comments WHERE erased=1 AND email='' AND userId IS NULL").get()!.n,2)
  assert.equal(db.prepare("SELECT text FROM editorial_notes WHERE id='note'").get()!.text,'[Note removed]')
  assert.equal(db.prepare('SELECT count(*) AS n FROM note_anchors').get()!.n,0)
  assert.equal(db.prepare("SELECT 1 FROM application_passwords WHERE userId='member'").get(),undefined)
  recovered.site.pages.find(p=>p.id===page.id)!.authorId='another'
  assert.equal((await call('/api/draft',{site:recovered.site,version:recovered.version,intent:'edit'})).status,200)
  const path='/api/draft-copies/'+copyId
  const again=(await call<{version:number,review:string}>(path+'?review=1')).result
  const denied=await call<{error:string}>(path+'/restore',{version:again.version,review:again.review})
  assert.equal(denied.status,400)
  assert.match(denied.result.error,/active author/)
  const current=(await call<EditorState>('/api/site')).result
  assert.equal(current.site.pages.find(p=>p.id===page.id)?.authorId,'another')
  assert.equal(current.version,again.version)
})

test('guest requests, owner retention, account changes and transaction rollback',async t=>{
  const {api,confirm,db}=await setup(t)
  const guest=await confirm('erase','elsewhere@example.test')
  assert.equal(guest.account,false)
  assert.equal(guest.counts.comments,1)
  assert.equal((await api('/'+guest.id+'/erase',{stamp:guest.stamp,confirm:true})).status,200)
  const owner=await confirm('erase','owner@example.test')
  assert.match(owner.retained!,/owner/)
  assert.equal((await api('/'+owner.id+'/erase',{stamp:owner.stamp,confirm:true})).status,200)
  assert.equal((await api()).status,200)
  assert.equal(db.prepare("SELECT disabled FROM accounts WHERE id='owner'").get()!.disabled,0)
  const member=await confirm('erase')
  db.exec("CREATE TRIGGER stop_erasure BEFORE UPDATE ON accounts BEGIN SELECT RAISE(ABORT,'Simulated failure'); END")
  const log=t.mock.method(console,'error',()=>{})
  assert.equal((await api('/'+member.id+'/erase',{stamp:member.stamp,confirm:true})).status,500)
  const message=log.mock.calls[0].arguments[0]
  assert.equal(JSON.parse(message).operation,'request')
  assert.equal(JSON.parse(message).outcome,'failed')
  assert.doesNotMatch(message,/Simulated failure|Private note|@example\.test/)
  log.mock.restore()
  assert.equal(db.prepare("SELECT text FROM comments WHERE id='guest'").get()!.text,'Comment guest')
  assert.equal(db.prepare("SELECT text FROM editorial_notes WHERE id='note'").get()!.text,'Private note')
  db.exec("DROP TRIGGER stop_erasure; UPDATE accounts SET email='new@example.test' WHERE id='member'")
  assert.equal((await api('/'+member.id+'/preview')).status,409)
})

test('policy links require a public page, never a posts index or a restricted entry',()=>{
  const page={id:'policy',type:'page',slug:'policy',title:'Policy',children:[]}
  const site:Site&{settings:SiteSettings}={name:'Test',theme:'',plugins:[],pages:[page],settings:{privacyPageId:page.id}}
  assert.equal(privacyURL(), '')
  assert.equal(privacyURL(site),'/policy')
  for (const changes of [{id:'another'},{draft:true},{pending:true},{visibility:'private'},{visibility:'password'},
    {type:'post'},{trashedAt:new Date().toISOString()},{publishAt:new Date(Date.now()+60000).toISOString()}] as const) {
    assert.equal(privacyURL({...site,pages:[{...page,...changes}]}),'')
  }
  site.settings.postsPageId=page.id
  assert.equal(privacyURL(site),'')
  site.settings.homeMode='latest'
  page.slug=''
  assert.equal(privacyURL(site),'')
})

test('account and comment links follow released settings, nested page URLs and availability',async t=>{
  const {call,origin,page}=await setup(t)
  const {site,version}=(await call<EditorState>('/api/site')).result
  const policy=site.pages.find(p=>p.slug==='studio')!
  policy.parentId=site.pages.find(p=>p.slug==='projects')!.id
  site.settings={...site.settings,privacyPageId:policy.id,registration:true}
  let revision=version
  async function save(path='/api/publish',pageId?:string) {
    const {result,status}=await call<{version:number,error?:string}>(path,{site,version:revision,pageId,intent:path==='/api/draft'?'edit':undefined})
    assert.equal(status,200,result.error)
    revision=result.version
  }
  async function checkLinks(url?:string) {
    const account=await call<{privacyURL?:string}>('/api/account',undefined,null)
    assert.equal(account.result.privacyURL,url)
    assert.doesNotMatch(JSON.stringify(account.result),/privacyPageId|@example.test/)
    const post=await (await fetch(origin+'/'+page.slug)).text()
    if (url) {
      assert.ok(post.includes('data-privacy-url="'+url+'"'))
      assert.equal((await fetch(origin+url)).status,200)
    } else assert.doesNotMatch(post,/data-privacy-url/)
  }
  await save('/api/draft')
  await checkLinks()
  await save()
  await checkLinks('/projects/studio')
  policy.slug='read-our-policy'
  await save('/api/publish',policy.id)
  await checkLinks('/projects/read-our-policy')
  policy.visibility='private'
  await save('/api/publish',policy.id)
  await checkLinks()
  policy.visibility='public'
  site.settings.privacyPageId=''
  await save()
  await checkLinks()
  for (const id of ['no-such-page',page.id]) {
    site.settings.privacyPageId=id
    assert.equal((await call('/api/draft',{intent:'edit',site,version:revision})).status,400)
  }
})

test('only an administrator can opt into hosted privacy email and failed delivery revokes only its own link',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-privacy-mail-'))
  const db=new DatabaseSync(join(dir,'plinth.sqlite'))
  let server:ReturnType<typeof createCMS>
  t.after(async()=>{
    if (server?.listening) await new Promise<void>(done=>server.close(()=>done()))
    db.close()
    rmSync(dir,{recursive:true})
  })
  createAccounts(db)
  db.exec("INSERT INTO accounts(id,name,email,password,role,owner) VALUES('owner','Test','owner@example.test','unused','administrator',1)")
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest('admin'),'owner',Date.now()+60000)
  const outbox:string[]=[]
  let hold:((finish:()=>void)=>void)|null=null
  const mail={from:'admin@example.test',path:'/fake/test-only',spawn(){
    const child=Object.assign(new EventEmitter(),{stdin:Object.assign(new EventEmitter(),{end(message:string){
      outbox.push(message)
      if (hold) hold(()=>child.emit('close',1))
      else child.emit('close',0)
    }})})
    return child
  }}
  const origin='https://privacy.example.test'
  server=createCMS(dir,{origin,mail})
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const address=server.address()
  assert.ok(address && typeof address==='object')
  const api=(input?:object,path='',headers:Record<string,string>={})=>new Promise<{status:number,mailEnabled?:boolean,link:string,sent?:boolean,email?:never,requests:unknown[]}>((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port:address.port,path:'/api/privacy'+path,method:input?'POST':'GET',
      headers:{host:new URL(origin).host,origin,'x-plinth':'editor',cookie:'plinth_owner=admin',...headers}},async res=>{
      let raw=''
      for await (const part of res) raw+=part
      resolve({status:res.statusCode,...JSON.parse(raw)})
    })
    req.on('error',reject)
    req.end(input?JSON.stringify(input):undefined)
  })
  assert.equal((await api()).mailEnabled,true)
  const input={action:'export',email:' MEMBER@example.test ',delivery:'email',to:'wrong@example.test'}
  assert.equal((await api(input,'',{cookie:''})).status,401)
  assert.equal((await api(input,'',{origin:'https://other.example.test'})).status,403)
  assert.equal((await api({...input,email:'a@example.test\r\nBcc: extra@example.test'})).status,400)
  const copy=await api({action:'export',email})
  assert.ok(copy.link)
  assert.equal(outbox.length,0)
  const queued=await api(input,'',{'x-forwarded-host':'not-trusted.example.test'})
  assert.equal(queued.status,201)
  assert.equal(queued.sent,true)
  assert.equal(queued.link,undefined)
  assert.equal(queued.email,undefined)
  assert.equal(outbox.length,1)
  const message=outbox[0]
  assert.match(message,/To: member@example.test\r\n/)
  assert.doesNotMatch(message,/wrong@|not-trusted|erase|export/i)
  assert.ok(message.includes(origin+'/api/privacy/verify#'))
  const token=message.match(/verify#([\w-]{43})/)![1]
  assert.ok(!JSON.stringify([await api(),queued,db.prepare('SELECT * FROM privacy_requests').all()]).includes(token))
  assert.equal((await api({token:copy.link.split('#')[1]},'/verify',{cookie:''})).status,410)
  assert.equal((await api({token,confirm:true},'/verify',{cookie:''})).status,200)
  assert.equal((await api({token,confirm:true},'/verify',{cookie:''})).status,410)

  for (const replace of [false,true]) {
    const waiting=new Promise<()=>void>(done=>{hold=done})
    const failed=api(input)
    const finish=await waiting
    const next=replace && await api({action:'export',email})
    finish()
    assert.equal((await failed).status,502)
    assert.equal((await api()).requests.length,replace?1:0)
    const failedToken=outbox.at(-1)!.match(/verify#([\w-]{43})/)![1]
    assert.equal((await api({token:failedToken},'/verify')).status,410)
    if (next) assert.equal((await api({token:next.link.split('#')[1]},'/verify')).status,200)
  }
  hold=null
  for (let i=0;i<3;i++) assert.equal((await api(input)).status,201)
  assert.equal((await api(input)).status,429)
  assert.equal(outbox.length,6)
})
