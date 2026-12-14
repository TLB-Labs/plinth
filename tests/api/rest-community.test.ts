import type {TestContext} from 'node:test'
import type {OutgoingHttpHeaders} from 'node:http'
import type {Input} from '../../server/types.ts'
import {request as mockRequest,response,port} from '../helpers/http.ts'
import {object,rows,required,text as stringValue} from '../helpers/values.ts'
import {type Reply,reply as parseReply} from './reply.ts'
import {createContentStore} from '../../server/content/content-store.ts'
import {createDiscussion} from '../../server/content/discussion.ts'
import {createMedia} from '../../server/media/media.ts'
import {compilePublication} from '../../server/content/publication.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {EventEmitter} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import {request} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {createAccounts} from '../../server/admin/accounts.ts'
import {createREST} from '../../server/api/rest.ts'
import {createCMS} from '../../server.ts'

const hash=(value:string)=>createHash('sha256').update(value).digest('hex')
const auth=(id:string)=>({authorization:'Bearer fake-'+id})
const origin='https://community.example.test'
const session={cookie:'plinth_owner=session-owner',origin,'x-plinth':'editor'}
const invite={name:'Invited person',email:'new@example.test',role:'author',delivery:'email'}

async function setup(t:TestContext,enabled=false) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-community-'))
  const db=new DatabaseSync(join(dir,'plinth.sqlite'))
  let server:ReturnType<typeof createCMS>
  t.after(async()=>{
    if (server?.listening) await new Promise<void>(done=>server.close(()=>done()))
    db.close()
    rmSync(dir,{recursive:true})
  })
  const accounts=createAccounts(db)
  for (const id of ['owner','admin','editor','author','contributor','subscriber']) {
    const role=['owner','admin'].includes(id)?'administrator':id
    db.prepare('INSERT INTO accounts(id,name,email,password,role,owner) VALUES(?,?,?,?,?,?)')
      .run(id,'Name '+id,id+'@example.test','hidden-password',role,Number(id==='owner'))
    db.prepare('INSERT INTO application_passwords VALUES(?,?,?,?,?)').run(id,id,'Testing',hash('fake-'+id),'2025-01-01')
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash('session-'+id),id,Date.now()+60000)
  }
  const outbox:string[]=[]
  const mail={path:'/fake/no-delivery',from:'alerts@example.test',spawn(){
    const child=new EventEmitter()
    const stdin=Object.assign(new EventEmitter(),{end(message:string){outbox.push(message);child.emit('close',0)}})
    return Object.assign(child,{stdin})
  }}
  server=createCMS(dir,{origin,mail:enabled?mail:null})
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  function call(path:string,method='GET',data?:unknown,headers:OutgoingHttpHeaders={}) {
    return new Promise<Reply>((resolve,reject)=>{
      const payload=JSON.stringify(data)
      const req=request({host:'127.0.0.1',port:port(server),path:path.startsWith('/api/')?path:'/api/v1'+path,
        method,headers:{host:new URL(origin).host,'content-type':'application/json','content-length':payload?Buffer.byteLength(payload):0,...headers}},async res=>{
        let raw=''
        for await (const chunk of res) raw+=chunk
        resolve(parseReply(required(res.statusCode),JSON.parse(raw)))
      })
      req.once('error',reject)
      req.end(payload)
    })
  }
  const edit=(path:string,id='owner')=>call(path+(path.includes('?')?'&':'?')+'context=edit','GET',undefined,auth(id))
  const change=(path:string,data:unknown,id='owner',method='PATCH')=>call(path,method,data,auth(id))
  const {site,version}=await call('/api/site','GET',undefined,session)
  const post=required(rows(object(site).pages).find(p=>p.type==='post'))
  post.authorId='author'
  const {review}=await call('/api/publish/review','POST',{site,version},session)
  assert.equal((await call('/api/publish','POST',{site,version,review},session)).status,200)
  for (const status of ['approved','pending','spam','trash']) db.prepare(
    'INSERT INTO comments(id,pageId,name,email,text,created,status,guestHash) VALUES(?,?,?,?,?,?,?,?)')
    .run(status,stringValue(post.id),'Guest','private@example.test','Text '+status,'2025-01-01',status,'guest-secret')
  return {accounts,call,edit,change,db,post,outbox,dir}
}

test('edit-context moderation is role gated and never serializes guest contact or authentication fields',async t=>{
  const {edit,call,change,post}=await setup(t)
  const path='/comments?pageId='+post.id
  const publicView=await call(path,'GET',undefined,auth('owner'))
  assert.equal(publicView.total,1)
  assert.equal(rows(publicView.items)[0].revision,undefined)
  assert.equal((await call('/comments?context=edit')).status,401)
  for (const role of ['author','contributor','subscriber']) {
    assert.equal((await edit('/comments',role)).status,403)
    assert.equal((await change('/comments/pending',{status:'approved'},role)).status,403)
  }
  const list=await edit(path+'&per_page=2&page=2','editor')
  assert.deepEqual([list.total,list.pages,rows(list.items).length],[4,2,2])
  assert.equal((await edit('/comments?pageId=absent')).total,0)
  assert.equal((await edit('/comments?status=wrong')).status,400)
  assert.equal((await edit('/comments?per_page=101')).status,400)
  assert.equal((await edit('/comments/absent')).status,404)
  const filtered=await edit('/comments?status=pending&search=PENDING','editor')
  const item=object(object((await edit('/comments/pending','editor')).item))
  assert.equal(filtered.total,1)
  assert.deepEqual(filtered.items,[item])
  assert.equal(item.canReply,false)
  assert.equal(item.title,post.title)
  assert.doesNotMatch(JSON.stringify([item,list,publicView]),/@example|email|guest-secret|userId|guestHash/)
  const update={revision:item.revision,status:'approved'}
  assert.equal((await change('/comments/pending',{...update,name:'Impersonate'})).status,400)
  assert.equal((await change('/comments/pending',{status:'approved'})).status,400)
  assert.equal((await change('/comments/pending',{...update,status:'delete'})).status,400)
  const approved=await change('/comments/pending',update,'editor')
  assert.equal(object(approved.item).canReply,true)
  assert.equal((await call(path)).total,2)
  assert.equal((await change('/comments/pending',update)).status,409)
  const text=await change('/comments/pending',{revision:object(approved.item).revision,text:'Edited'})
  assert.equal(object(text.item).text,'Edited')
  assert.equal((await change('/comments/pending',{revision:object(approved.item).revision,text:'Old edit'})).status,409)
  assert.equal(object((await change('/comments/pending',{revision:object(text.item).revision,status:'spam'})).item).status,'spam')
  assert.equal((await call(path)).total,1)
})

test('Trackback references are confined to comment moderation, including after approval',async t=>{
  const {db,edit,call,post,change}=await setup(t)
  const source='https://remote.example.test/post'
  db.prepare("UPDATE comments SET trackback=?,name='Trackback',email='',guestHash=NULL WHERE id='pending'").run(source)
  const item=object(object((await edit('/comments/pending','editor')).item))
  assert.equal(item.trackback,source)
  assert.equal((await change('/comments/pending',{revision:item.revision,trackback:'https://other.test/'})).status,400)
  assert.equal((await change('/comments/pending',{revision:item.revision,status:'approved'})).status,200)
  const path='/comments?pageId='+post.id
  const visible=await call(path)
  assert.equal(visible.total,2)
  assert.doesNotMatch(JSON.stringify(visible),/remote\.example|\"trackback\":/)
  assert.equal((await edit(path+'&search=remote.example.test')).total,0)
  assert.equal((await edit('/comments/pending','author')).status,403)
})

test('REST replies respect visible ancestors, depth and identity, restore goes to pending and deletion protects child replies',async t=>{
  const {edit,change,db,call,post}=await setup(t)
  const path='/comments/approved'
  const {revision}=object((await edit(path)).item)
  const params={revision,text:'From the editor'}
  assert.equal((await change(path+'/reply',{...params,userId:'owner'},'editor','POST')).status,400)
  assert.equal((await change(path+'/reply',{revision,text:''},'editor','POST')).status,400)
  const reply=await change(path+'/reply',params,'editor','POST')
  assert.equal(reply.status,201,reply.error)
  assert.equal(object(reply.item).name,'Name editor')
  assert.equal(object(reply.item).parentId,'approved')
  assert.equal(object(reply.item).canReply,false)
  assert.equal(object(reply.item).email,undefined)
  const child='/comments/'+object(reply.item).id
  assert.equal((await change(child+'/reply',{...params,revision:object(reply.item).revision},'owner','POST')).status,400)
  const remove=(url:string,item:Input,force=false)=>change(url,{revision:item.revision,force},'editor','DELETE')
  assert.equal((await remove(path,params,true)).status,400)
  const trash=object((await remove(path,params)).item)
  assert.equal(trash.status,'trash')
  assert.equal(object((await edit(child)).item).hiddenByParent,true)
  assert.equal((await remove(path,trash,true)).status,409)
  assert.equal((await call('/comments?pageId='+post.id)).total,0)
  const restored=object((await change(path+'/restore',{revision:trash.revision},'editor','POST')).item)
  assert.equal(restored.status,'pending')
  assert.equal((await remove(child,object(reply.item))).status,409)
  const removed=object((await remove(child,object((await edit(child)).item))).item)
  assert.equal(object((await remove(child,removed,true)).item).deleted,true)
  assert.equal((await edit(child)).status,404)
  db.exec("UPDATE comments SET erased=1,name='Anonymous',text='[Comment removed]' WHERE id='approved'")
  const erased=object((await edit(path)).item)
  assert.equal((await change(path,{revision:erased.revision,text:'Overwrite'})).status,404)
  assert.equal((await change(path+'/reply',{...params,revision:erased.revision},'editor','POST')).status,404)
})

test('only the account holder can edit public profile fields, subscribers gain no other edit contexts',async t=>{
  const {edit,call,change,db,accounts,dir}=await setup(t)
  const path='/users/me'
  const item=object(object((await edit(path,'subscriber')).item))
  assert.equal(item.email,'subscriber@example.test')
  assert.doesNotMatch(JSON.stringify(item),/hidden-password|application|session|token|hash|recovery/)
  for (const resource of ['/users','/users/subscriber','/users/me/removal','/posts','/settings','']) {
    assert.equal((await edit(resource,'subscriber')).status,403)
  }
  const data={revision:item.revision,name:'Subscriber',bio:'A short bio',url:'https://example.test/me'}
  for (const key of ['email','role','disabled','owner','password','currentPassword','id']) {
    assert.equal((await change(path,{...data,[key]:'forbidden'},'subscriber')).status,400)
  }
  assert.equal((await change(path,{...data,avatar:'/uploads/test.jpg'},'subscriber')).status,403)
  assert.equal((await change(path,{...data,url:'javascript:alert(1)'},'subscriber')).status,400)
  assert.equal(object((await change(path,data,'subscriber')).item).bio,data.bio)
  assert.equal((await change(path,data,'subscriber')).status,409)
  assert.equal(object((await edit(path,'subscriber')).item).role,'subscriber')
  const revision=object((await edit(path)).item).revision
  assert.equal((await call(path,'PATCH',{revision,name:'Owner'},{...session,origin:'https://other.example.test'})).status,403)
  assert.equal((await call(path,'PATCH',{revision,name:'Owner'},session)).status,200)
  assert.equal((await call(path,'GET',undefined,auth('subscriber'))).status,404)
  const extensions={themes:{Forma:''},plugins:{Quote:{}}}
  const store=createContentStore(db,accounts,extensions,site=>compilePublication(site,{...extensions,accounts,origin}))
  const discussion=createDiscussion(db,accounts,()=>store.published()?.site)
  const rest=createREST({db,accounts,store,extensions,discussion,media:createMedia(db,dir)})
  const req=mockRequest({url:'/api/v1/users/me',method:'PATCH',headers:auth('subscriber')})
  await assert.rejects(rest(req,response(req),()=>assert.fail('Revoked user saved profile'),async()=>{
    db.exec("DELETE FROM application_passwords WHERE userId='subscriber'")
    return Buffer.from(JSON.stringify(data))
  }),{status:401}).finally(()=>store.close())
})

test('administrator membership changes are scoped, reject stale edits and revoke site credentials',async t=>{
  const {edit,change,call,db}=await setup(t)
  const list=await edit('/users?per_page=2&page=2')
  assert.deepEqual([list.total,rows(list.items).length],[6,2])
  const authors=await edit('/users','editor')
  assert.doesNotMatch(JSON.stringify(authors),/@example|subscriber|revision|disabled|password|role/)
  assert.equal((await edit('/users?role=subscriber','editor')).status,403)
  assert.equal((await edit('/users?role=author&search=AUTHOR@')).total,1)
  assert.equal((await edit('/users','author')).status,403)
  const publicUsers=await call('/users','GET',undefined,auth('owner'))
  assert.doesNotMatch(JSON.stringify(publicUsers),/@example|revision|password|role/)
  const path='/users/author'
  const item=object(object((await edit(path)).item))
  assert.doesNotMatch(JSON.stringify(item),/hidden-password|fake-|hash|session|recovery|application/)
  assert.equal((await change(path,{revision:item.revision,role:'editor'},'editor')).status,403)
  assert.equal((await change(path,{revision:item.revision,role:'administrator'})).status,403)
  assert.equal((await change(path,{revision:item.revision,email:'other@example.test'})).status,400)
  assert.equal((await change(path,{revision:item.revision,password:'replace password'})).status,400)
  assert.equal(object((await change(path,{revision:item.revision,role:'editor'})).item).role,'editor')
  assert.equal((await change(path,{revision:item.revision,disabled:true})).status,409)
  assert.equal((await edit('/users/me','author')).status,401)
  assert.equal(required(db.prepare("SELECT count(*) AS n FROM sessions WHERE userId='author'").get()).n,0)
  const current=object((await edit(path)).item)
  assert.equal(object((await change(path,{revision:current.revision,disabled:true})).item).disabled,true)
  const disabled=await edit('/users?status=disabled')
  assert.equal(disabled.total,1)
  assert.equal(object((await change(path,{revision:rows(disabled.items)[0].revision,disabled:false})).item).disabled,false)
  for (const id of ['owner','admin']) {
    assert.equal((await change('/users/'+id,{disabled:true})).status,403)
    assert.equal((await change('/users/'+id,{},'admin','DELETE')).status,403)
  }
})

test('removal reassigns draft work atomically, keeps released bylines and prevents stale deletion',async t=>{
  const {edit,change,call,db,post}=await setup(t)
  const path='/users/author'
  const {item:resultItem,count,version,authors}=await edit(path+'/removal')
  const item=object(resultItem)
  assert.ok(typeof version==='number')
  assert.equal(count,1)
  assert.ok(rows(authors).some(a=>a.id==='editor'))
  const input={revision:item.revision,version,confirm:item.email,reassignTo:'editor'}
  const remove=(values:Input={})=>change(path,{...input,...values},'admin','DELETE')
  assert.equal((await remove({revision:'stale'})).status,409)
  assert.equal((await remove({version:0})).status,409)
  assert.equal((await remove({confirm:'another@example.test'})).status,400)
  assert.equal((await remove({reassignTo:'subscriber'})).status,400)
  const result=await remove()
  assert.equal(result.version,version+1)
  assert.equal(object(result.item).reassigned,1)
  assert.equal(object((await edit('/posts/'+post.id)).item).authorId,'editor')
  assert.equal(object((await call('/posts/'+post.id)).item).authorId,'author')
  assert.equal((await edit(path)).status,404)
  assert.equal((await edit('/users/me','author')).status,401)
  assert.equal((await edit('/users?search=author@')).total,0)
  assert.equal(required(db.prepare("SELECT password FROM accounts WHERE id='author'").get()).password,'')
})

test('new memberships require explicit configured email, one-use redemption and no password or secret in REST',async t=>{
  const local=await setup(t)
  assert.equal((await local.change('/users',invite,'owner','POST')).status,400)
  assert.equal(local.outbox.length,0)
  const {change,call,edit,outbox}=await setup(t,true)
  const send=(overrides={},actor='owner')=>change('/users',{...invite,...overrides},actor,'POST')
  assert.equal((await send({delivery:'copy'})).status,400)
  assert.equal((await send({delivery:undefined})).status,400)
  assert.equal((await send({role:'administrator'})).status,403)
  assert.equal((await send({password:'no direct passwords'})).status,400)
  assert.equal((await send({},'editor')).status,403)
  assert.equal(outbox.length,0)
  const queued=await send()
  assert.equal(queued.status,202,queued.error)
  assert.equal(object(queued.item).sent,true)
  assert.equal((await send({role:'editor'})).status,409)
  assert.equal(outbox.length,1)
  assert.match(outbox[0],/To: new@example.test/)
  const token=required(outbox[0].match(/#invite=([\w-]{43})/))[1]
  assert.ok(!JSON.stringify(queued).includes(token))
  assert.equal((await edit('/users?search=new@')).total,0)
  const accept={token,kind:'invite',password:'temporary new member password'}
  assert.equal((await call('/api/account/redeem','POST',accept,{'x-plinth':'editor',origin})).status,200)
  assert.equal((await edit('/users?search=new@')).total,1)
  assert.equal((await call('/api/account/redeem','POST',accept,{'x-plinth':'editor',origin})).status,400)
  assert.equal((await send()).status,409)
})
