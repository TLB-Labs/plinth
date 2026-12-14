import type {TestContext} from 'node:test'
import type {IncomingHttpHeaders,OutgoingHttpHeaders} from 'node:http'
import type {EditorState} from '../../types/admin.ts'
import type {Site,DiscussionSettings} from '../../types/content.ts'
import {body,port,request as testRequest} from '../helpers/http.ts'
import {object,rows,required,text} from '../helpers/values.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {request} from 'node:http'
import https from 'node:https'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {createAccounts} from '../../server/admin/accounts.ts'
import {createCMS} from '../../server.ts'
import {createPingbacks} from '../../server/connections/pingbacks.ts'
import {referencePeers} from '../../server/connections/public-request.ts'
import {createDiscussion} from '../../server/content/discussion.ts'
import {encodeValue,parseCall,parseResponse,rpcResponse} from '../../server/connections/pingback-xml.ts'
import {block} from '../../public/blocks/model.ts'

const origin='https://journal.example.test',peer='https://peer.example.test'
const call=(from:string,to:string,method='pingback.ping')=>Buffer.from('<methodCall><methodName>'+method+'</methodName><params>'+
  [from,to].map(value=>'<param>'+encodeValue(value)+'</param>').join('')+'</params></methodCall>')
const response=(data:string,headers:Record<string,string>={},status=200)=>({statusCode:status,headers:{'content-type':'text/html; charset=UTF-8',...headers},
  destroy(){},async *[Symbol.asyncIterator](){yield Buffer.from(data)}})
type PeerRequest={url:string;options:https.RequestOptions & {headers:OutgoingHttpHeaders}}
type Answer=(result:ReturnType<typeof response>)=>void
function mockPeer(t:TestContext) {
  const remote:{gets:PeerRequest[];posts:(PeerRequest & {data:string})[];page:(url:string)=>ReturnType<typeof response>;rpc:()=>ReturnType<typeof response>}=
    {gets:[],posts:[],page:()=>response(''),rpc:()=>response(rpcResponse('OK'))}
  t.mock.method(https,'get',(url:string,options:PeerRequest['options'],done:Answer)=>{
    remote.gets.push({url,options})
    done(remote.page(url))
    return {on(){}}
  })
  t.mock.method(https,'request',(url:string,options:PeerRequest['options'],done:Answer)=>({
    on(){return this},
    end(data:string) {
      remote.posts.push({url,options,data})
      done(remote.rpc())
    }
  }))
  return remote
}
function checkRequests(remote:ReturnType<typeof mockPeer>) {
  for(const {options,url} of [...remote.gets,...remote.posts]) {
    assert.equal(new URL(url).origin,peer)
    assert.equal(typeof options.lookup,'function')
    assert.ok(options.signal)
    assert.equal(options.agent,false)
    assert.equal(options.headers['Accept-Encoding'],'identity')
    assert.doesNotMatch(JSON.stringify(options.headers),/authorization|cookie|referer/i)
  }
}
function local(t:TestContext) {
  const db=new DatabaseSync(':memory:')
  const site:Site & {settings:{discussion:DiscussionSettings}}={name:'Journal',theme:'Forma',plugins:[],settings:{discussion:{pingbacks:true,moderate:false,blockedKeywords:'deceptive'}},pages:[{type:'post',id:'entry',slug:'entry',title:'Entry',children:[]}]}
  const discussion=createDiscussion(db,{},()=>site)
  const listener=createPingbacks({origin,db,discussion,peers:required(referencePeers(origin,peer)),live:()=>({site,files:new Map()})})
  t.after(()=>{listener.close();db.close()})
  const send=(from=peer+'/story',to=origin+'/entry',options:{ip?:string;type?:string;method?:string;raw?:Buffer}={})=>{
    const request=testRequest({method:'POST',remoteAddress:options.ip||'guest',headers:{'content-type':options.type||'text/xml'}})
    return listener.receive(request,(status,data)=>{
      const parsed=typeof data==='string'?parseResponse(Buffer.from(data)):object(data)
      return {status,result:'result' in parsed?parsed.result:undefined,faultCode:'faultCode' in parsed?parsed.faultCode:undefined}
    },body(options.raw || call(from,to,options.method)))
  }
  return {listener,db,site,page:site.pages[0],send}
}

test('pingbacks require operator origins, site opt-in, open guest comments and an exact public permalink',async t=>{
  for(const approved of [origin,peer+'/',peer+'/log',peer+':10443','https://localhost','http://other.test','https://127.0.0.1','https://user@peer.example.test']) {
    assert.throws(()=>referencePeers(origin,approved))
  }
  assert.equal(referencePeers(origin),undefined)
  assert.equal(referencePeers('http://localhost',peer),undefined)
  const remote=mockPeer(t)
  const {site,page,send}=local(t)
  for(const [key,value] of [['pingbacks',false],['loginRequired',true]] as const) {
    site.settings.discussion[key]=value
    assert.equal((await send()).status,404)
    site.settings.discussion[key]=!value
  }
  site.settings.url='https://other.test'
  assert.equal((await send()).status,404)
  delete site.settings.url
  for(const [key,value] of [['draft',true],['comments',false],['trashedAt','2020-01-01'],['visibility','private'],['visibility','password'],['pending',true],['publishAt','2099-01-01']] as const) {
    Object.assign(page,{[key]:value})
    assert.equal((await send()).faultCode,33)
    delete page[key]
  }
  for(const to of [origin+'/',origin+'/entry?x',origin+'/old',origin+'/entry#heading',peer+'/entry','https://name@journal.example.test/entry']) {
    assert.equal((await send(undefined,to,{ip:'targets'})).faultCode,33)
  }
  for(const from of [peer+'.other.test/',peer+':8080/',peer+'/?token=123',peer+'/post?p=1&key=2','https://name:password@peer.example.test','https://127.0.0.1/','http://peer.example.test/']) {
    assert.equal((await send(from,undefined,{ip:'sources'})).faultCode,49)
  }
  assert.equal((await send(undefined,undefined,{type:'text/plain',ip:'protocol'})).status,415)
  assert.equal((await send(undefined,undefined,{method:'wp.getPosts',ip:'protocol'})).faultCode,-32601)
  assert.equal((await send(undefined,undefined,{raw:Buffer.from('<!DOCTYPE a><a/>'),ip:'protocol'})).faultCode,-32700)
  assert.equal(remote.gets.length,0)
})

test('only real links become pending or spam, with duplicates checked before fetching',async t=>{
  const remote=mockPeer(t),{db,send,site}=local(t)
  const link='<a href="'+origin+'/entry#more">A <b>new</b> work</a>'
  remote.page=()=>response('<title>Design &amp; craft</title>'+link)
  assert.match(text((await send()).result),/review/)
  const stored=required(db.prepare('SELECT * FROM comments').get())
  assert.equal(stored.name,'Pingback · peer.example.test')
  assert.equal(stored.text,'Design & craft\n\nA new work')
  assert.equal(stored.status,'pending')
  assert.equal(stored.trackback,peer+'/story')
  assert.equal(stored.pingback,1)
  assert.equal(stored.email,'')
  assert.equal(stored.userId,null)
  assert.equal((await send(peer+'/story/#heading')).faultCode,48)
  assert.equal(remote.gets.length,1)
  remote.page=()=>response('<title>Deceptive</title>'+link)
  assert.ok((await send(peer+'/?p=2')).result)
  assert.equal(required(db.prepare("SELECT trackback FROM comments WHERE status='spam'").get()).trackback,peer+'?p=2')
  remote.page=()=>response('<script>'+link+'</script><!--'+link+'--><template>'+link+'</template><pre>&lt;a&gt;</pre><p hidden>'+link+'</p>'+link.replace('/entry','/entry-two'))
  assert.equal((await send(peer+'/fake')).faultCode,17)
  remote.page=()=>response(link,{},301)
  assert.equal((await send(peer+'/redirect')).faultCode,16)
  remote.page=()=>response(link,{'content-type':'text/plain'})
  assert.equal((await send(peer+'/wrong-type')).faultCode,16)
  remote.page=()=>response(link+'x'.repeat(1024*1024))
  assert.equal((await send(peer+'/large')).faultCode,16)
  remote.page=()=>{site.settings.discussion.pingbacks=false;return response(link)}
  assert.equal((await send(peer+'/race')).faultCode,33)
  assert.equal(required(db.prepare('SELECT COUNT(*) AS total FROM comments').get()).total,2)
  checkRequests(remote)
})

test('simultaneous verification and inbound request bursts are bounded',async t=>{
  const remote=mockPeer(t),{send}=local(t)
  let finish:()=>void=()=>assert.fail('Missing response gate')
  const gate=new Promise<void>(resolve=>{finish=resolve})
  remote.page=()=>({...response(''),async *[Symbol.asyncIterator](){await gate;yield Buffer.from('<article>None</article>')}})
  const pending=Array.from({length:4},(_,n)=>send(peer+'/'+n))
  await delay(1)
  assert.equal((await send()).status,429)
  finish()
  for(const result of await Promise.all(pending)) assert.equal(result.faultCode,17)
  for(let i=0;i<5;i++) assert.equal((await send()).faultCode,17)
  assert.equal((await send()).status,429)
  assert.equal(remote.gets.length,9)
})

async function start(t:TestContext,approved=peer,trackbackOrigins?:string) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-peers-'))
  const db=new DatabaseSync(join(dir,'plinth.sqlite'))
  createAccounts(db)
  db.prepare('INSERT INTO accounts(id,name,email,password,role,owner) VALUES (?,?,?,?,?,?)')
    .run('owner','Editor','owner@example.test','test','administrator',1)
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update('session').digest('hex'),'owner',Date.now()+60000)
  const server=createCMS(dir,{origin,pingbackOrigins:approved,trackbackOrigins,mail:{}})
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{await new Promise<void>(resolve=>server.close(()=>resolve()));db.close();rmSync(dir,{recursive:true})})
  const send=(path:string,data?:unknown,method=data?'POST':'GET',overrides:Record<string,string>={})=>new Promise<{status:number;headers:IncomingHttpHeaders;body:Buffer}>((resolve,reject)=>{
    const api=path.startsWith('/api/') && path!=='/api/pingback'
    const headers={host:new URL(origin).host,...(api?{origin,'x-plinth':'editor','content-type':'application/json',cookie:'plinth_owner=session'}:{'content-type':'text/xml'}),...overrides}
    const req=request({host:'127.0.0.1',port:port(server),path,headers,method},async res=>{
      const chunks=[]
      for await(const chunk of res) chunks.push(chunk)
      const body=Buffer.concat(chunks)
      resolve({status:required(res.statusCode),headers:res.headers,body})
    })
    req.once('error',reject)
    req.end(api?JSON.stringify(data):data)
  })
  const state=async():Promise<EditorState>=>{
    const result=await send('/api/site')
    assert.equal(result.status,200,result.body.toString().slice(0,100))
    return JSON.parse(result.body.toString())
  }
  const save=async(site:Site,publish=true,pageId?:string)=>{
    const {version}=await state()
    const review=publish && !pageId?JSON.parse((await send('/api/publish/review',{version,site})).body.toString()).review:undefined
    const result=await send(publish?'/api/publish':'/api/draft',{version,site,pageId,review,intent:publish?undefined:'edit'})
    assert.equal(result.status,200,result.body.toString().slice(0,100))
  }
  const site=(await state()).site,post=required(site.pages.find(p=>p.type==='post'))
  site.settings={...site.settings,discussion:{pingbacks:true,notifyLinks:true}}
  return {send,state,save,site,post,db}
}

test('hosted discovery, anonymous verification, review and withdrawal follow publication independently of XML-RPC clients',async t=>{
  const remote=mockPeer(t),{send,save,site,post}=await start(t)
  const path='/'+post.slug
  const ping=()=>send('/api/pingback',call(peer+'/review',origin+path))
  remote.page=()=>response('<title>Studio review</title><a href="'+origin+path+'">Source &amp; credits</a>')
  await save(site,false)
  assert.equal((await ping()).status,404)
  await save(site)
  for(const method of ['GET','HEAD']) assert.equal((await send(path,null,method)).headers['x-pingback'],origin+'/api/pingback')
  for(const path of ['/','/feed','/archive','/search','/missing']) assert.equal((await send(path)).headers['x-pingback'],undefined)
  const received=await ping()
  assert.match(text(object(parseResponse(received.body)).result),/received/)
  assert.equal(received.headers['set-cookie'],undefined)
  assert.equal((await send('/api/pingback',Buffer.from('x'.repeat(17000)))).status,413)
  const review=rows(object(JSON.parse((await send('/api/comments/manage')).body.toString())).comments)[0]
  assert.equal(review.pingback,1)
  assert.equal(review.trackback,peer+'/review')
  assert.equal(review.status,'pending')
  assert.equal((await send('/api/comments/manage',{action:'approved',ids:[review.id]})).status,200)
  const thread=(await send('/api/comments?pageId='+post.id)).body.toString()
  assert.match(thread,/Studio review/)
  assert.doesNotMatch(thread,/\/review|\"trackback\"|\"pingback\"/)
  required(site.settings?.discussion).pingbacks=false
  await save(site)
  assert.equal((await ping()).status,404)
  assert.equal((await send(path)).headers['x-pingback'],undefined)
  assert.equal(remote.gets.length,1)
  checkRequests(remote)
})

async function waitFor(check:()=>Promise<boolean>) {
  for(let n=0;n<100;n++) {
    if(await check()) return
    await delay(10)
  }
  assert.fail('Timed out waiting for link notification')
}
test('only newly published public body links notify peers, once per address across releases and page breaks',async t=>{
  const remote=mockPeer(t),{state,save,site,post}=await start(t)
  const first=peer+'/review',second=peer+'/?p=4'
  remote.page=url=>url===first?response('<p>Article</p>',{'x-pingback':peer+'/xmlrpc.php'}):
    response('<head><link rel="pingback" href="/api/pingback"></head>')
  const button=(url:string,opts:{hidden?:boolean}={})=>block('button',{text:'Read more',url,...opts})
  post.children=[button(first),button(first+'#anchor'),button(peer+'/secret',{hidden:true}),
    button('https://elsewhere.test/'),button(peer+'/private?key=123'),block('page-break'),
    block('paragraph',{text:'Interview',marks:[{start:0,end:9,type:'link',href:second}]})]
  site.pages[0].children.push(block('section',{kind:'footer',children:[button(peer+'/about')]}))
  await save(site,false)
  assert.equal(remote.gets.length,0)
  await save(site)
  await waitFor(async()=>(await state()).pingbacks?.accepted===2)
  assert.deepEqual(remote.gets.map(r=>r.url),[first,second])
  assert.deepEqual(remote.posts.map(r=>r.url),[peer+'/xmlrpc.php',peer+'/api/pingback'])
  assert.deepEqual(remote.posts.map(r=>parseCall(Buffer.from(r.data))),[
    {method:'pingback.ping',params:[origin+'/'+post.slug,first]},
    {method:'pingback.ping',params:[origin+'/'+post.slug+'/page/2',second]}])
  for(const {options,data} of remote.posts) {
    assert.equal(options.method,'POST')
    assert.equal(options.headers['Content-Length'],Buffer.byteLength(data))
  }
  post.children=[button(peer+'/private-post')]
  post.visibility='private'
  await save(site,true,post.id)
  post.visibility='public'
  post.children=[button(first)]
  await save(site,true,post.id)
  await delay(15)
  assert.equal(remote.gets.length,2)
  checkRequests(remote)
})

test('cross-origin discovery and malformed peer replies never count as deliveries',async t=>{
  const remote=mockPeer(t),{site,post,state,save,db}=await start(t)
  post.children=['/header','/html','/fault','/junk','/missing'].map(path=>block('link',{text:'Site',url:peer+path}))
  remote.page=url=>{
    if(url===peer+'/header') return response('',{'x-pingback':'https://other.test/xmlrpc.php'})
    if(url===peer+'/html') return response('<link rel="pingback" href="//127.0.0.1/">')
    if(url===peer+'/missing') return response('<p>OK</p>')
    return response('',{'x-pingback':peer+'/xmlrpc.php'})
  }
  remote.rpc=()=>response(remote.posts.length===1?rpcResponse({faultCode:33,faultString:'Unavailable'},true):'<html>Oops</html>')
  await save(site)
  await waitFor(async()=>(await state()).pingbacks?.failed===5)
  assert.equal(required(db.prepare('SELECT COUNT(*) AS total FROM sent_pingbacks').get()).total,0)
  assert.equal(remote.posts.length,2)
  checkRequests(remote)
})

test('no approved peers leaves the hosted endpoint disabled even after enabling both preferences',async t=>{
  const remote=mockPeer(t),{site,post,state,send,save}=await start(t,'')
  post.children=[block('link',{text:'Story',url:peer+'/story'})]
  await save(site)
  assert.equal((await state()).pingbacks,undefined)
  assert.equal((await send('/api/pingback',call(peer+'/review',origin+'/'+post.slug))).status,404)
  assert.equal((await send('/'+post.slug)).headers['x-pingback'],undefined)
  assert.equal(remote.gets.length,0)
})

const outbound='/api/trackbacks'
const success='<?xml version="1.0" encoding="UTF-8"?>\n<response>\n<error>0</error>\n</response>'
const xml={'content-type':'text/xml; charset=UTF-8'}

test('approving a Pingback peer alone does not enable manual Trackbacks',async t=>{
  const remote=mockPeer(t),{send,state,site,save}=await start(t)
  await save(site)
  assert.equal((await state()).canTrackback,undefined)
  assert.equal((await send(outbound)).status,404)
  assert.equal((await send(outbound,{action:'send'})).status,404)
  assert.equal(remote.posts.length,0)
})

test('Trackbacks review and send the live version only and record a receipt once',async t=>{
  const remote=mockPeer(t),{send,state,save,site,post,db}=await start(t,'',peer)
  remote.rpc=()=>response(success,xml)
  const endpoint=peer+'/news/trackback/'
  const review={action:'preview',pageId:post.id,endpoint}
  assert.equal((await state()).canTrackback,true)
  assert.equal((await send(outbound,review)).status,409)
  post.title='April & May'
  post.excerpt='A <strong>sunlit</strong> room. ☀️'
  await save(site)
  const options=object(JSON.parse((await send(outbound)).body.toString()))
  assert.deepEqual(options.peers,[peer])
  assert.ok(rows(options.entries).some(item=>item.id===post.id && item.title===post.title))
  const preview=object(JSON.parse((await send(outbound,review)).body.toString()))
  assert.deepEqual(preview.fields,{url:origin+'/'+post.slug,title:post.title,blog_name:site.name,excerpt:'A sunlit room. ☀️'})
  const sendForm={...review,action:'send',token:preview.token}
  assert.equal((await send(outbound,{...sendForm,endpoint:peer+'/other/trackback'})).status,409)
  assert.equal((await send(outbound,{...sendForm,token:undefined})).status,409)
  assert.equal((await send(outbound,sendForm,'POST',{origin:peer})).status,403)
  assert.equal((await send(outbound,sendForm,'POST',{'x-plinth':''})).status,403)
  post.title='Unpublished draft'
  await save(site,false)
  assert.equal(remote.posts.length,0)
  const posted=await send(outbound,{...sendForm,excerpt:'unreviewed'})
  assert.equal(posted.status,200,posted.body.toString())
  assert.equal(remote.posts.length,1)
  const delivery=remote.posts[0]
  assert.equal(delivery.url,endpoint)
  assert.equal(delivery.options.headers['Content-Type'],'application/x-www-form-urlencoded; charset=UTF-8')
  assert.equal(delivery.options.headers['Content-Length'],Buffer.byteLength(delivery.data))
  assert.deepEqual(Object.fromEntries(new URLSearchParams(delivery.data)),{...object(preview.fields),charset:'UTF-8'})
  assert.equal((await send(outbound,sendForm)).status,409)
  assert.equal((await send(outbound,{...review,endpoint:endpoint.slice(0,-1)})).status,409)
  assert.equal(remote.posts.length,1)
  assert.equal(remote.gets.length,0)
  checkRequests(remote)
  const stored=required(db.prepare('SELECT * FROM sent_trackbacks').get())
  assert.deepEqual(Object.keys(stored),['digest'])
  assert.match(text(stored.digest),/^[a-f0-9]{64}$/)
})

test('a changed release needs another review, private entries stay out, and editors cannot send',async t=>{
  const remote=mockPeer(t),{send,save,site,post,db}=await start(t,'',peer)
  const review={action:'preview',pageId:post.id,endpoint:peer+'/blog/wp-trackback.php?p=3'}
  await save(site)
  const preview=object(JSON.parse((await send(outbound,review)).body.toString()))
  const sendForm={...review,action:'send',token:text(preview.token)}
  post.title='New release'
  await save(site)
  assert.equal((await send(outbound,sendForm)).status,409)
  post.visibility='private'
  await save(site)
  assert.equal((await send(outbound,review)).status,409)
  assert.ok(!rows(object(JSON.parse((await send(outbound)).body.toString())).entries).some(item=>item.id===post.id))
  db.prepare('INSERT INTO accounts(id,name,email,password,role,owner) VALUES (?,?,?,?,?,?)')
    .run('editor','Reviewer','editor@example.test','test','editor',0)
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update('other').digest('hex'),'editor',Date.now()+60000)
  const other={cookie:'plinth_owner=other'}
  assert.equal((await send(outbound,undefined,'GET',other)).status,403)
  assert.equal((await send(outbound,sendForm,'POST',other)).status,403)
  assert.equal(remote.posts.length,0)
})

test('manual Trackbacks restrict recipients and report only explicit XML success as delivery',async t=>{
  const remote=mockPeer(t),{send,save,site,post}=await start(t,'',peer)
  await save(site)
  for(const endpoint of [origin+'/trackback/',peer+'/login',peer+'/trackback/?x=y',peer+'/a/trackback/#more',
    'https://another.example.test/trackback/','http://peer.example.test/trackback/','https://name@peer.example.test/trackback/',
    peer+'/wp-trackback.php?p=1&next=2',peer+'/wp-trackback.php?p=abc']) {
    assert.equal((await send(outbound,{action:'preview',pageId:post.id,endpoint})).status,400,endpoint)
  }
  assert.equal(remote.posts.length,0)
  const review={action:'preview',pageId:post.id,endpoint:peer+'/wp-trackback.php?p=12'}
  const {token}=object(JSON.parse((await send(outbound,review)).body.toString()))
  const sendForm={...review,token,action:'send'}
  for(const reply of [response(success),response('<response><error>1</error></response>',xml),
    response(success,xml,302),response('x'.repeat(16385),xml),response('<html>'+success+'</html>',xml)]) {
    remote.rpc=()=>reply
    assert.equal((await send(outbound,sendForm)).status,502)
  }
  remote.rpc=()=>response(success,xml)
  assert.equal((await send(outbound,sendForm)).status,200)
  assert.equal(remote.posts.length,6)
  checkRequests(remote)
})
