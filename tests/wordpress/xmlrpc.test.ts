import type {TestContext} from 'node:test'
import type {Server} from 'node:http'
import type {EditorState} from '../../types/admin.ts'
import {object,rows,required,text} from '../helpers/values.ts'
import {port} from '../helpers/http.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {createAccounts} from '../../server/admin/accounts.ts'
import {createCMS} from '../../server.ts'
import {encodeValue,parseCall,rpcResponse} from '../../server/wordpress/xmlrpc/xmlrpc-codec.ts'

function methods(value:unknown):string[] {
  assert.ok(Array.isArray(value) && value.every(v=>typeof v==='string'))
  return value
}
const request=(method:string,...params:unknown[])=>Buffer.from('<methodCall><methodName>'+method+'</methodName><params>'+
  params.map(item=>'<param>'+encodeValue(item)+'</param>').join('')+'</params></methodCall>')

test('XML-RPC preserves Unicode, markup, signed IDs, dates and nested fields without inherited properties',()=>{
  const date=new Date('2026-12-12T15:07:42.000Z')
  const parsed=parseCall(request('wp.newPost',1,'Søren','  key ',{date,post_title:'<sea> & 🐝',sticky:false,terms:{tags:[1,-2]}}))
  assert.equal(parsed.method,'wp.newPost')
  assert.deepEqual(parsed.params.slice(0,3),[1,'Søren','  key '])
  assert.equal(Object.getPrototypeOf(parsed.params[3]),null)
  assert.deepEqual(object(parsed.params[3]).date,date)
  assert.equal(object(parsed.params[3]).post_title,'<sea> & 🐝')
  assert.deepEqual(object(object(parsed.params[3]).terms).tags,[1,-2])
  assert.equal(object(parsed.params[3]).sticky,false)
  assert.equal(parseCall(Buffer.from('<methodCall><methodName>wp.getPost</methodName><params><param><value><![CDATA[<entry>]]></value></param></params></methodCall>')).params[0],'<entry>')
  assert.match(rpcResponse({text:'x\0y & z\udc00'}),/x�y &amp; z�/)
})

test('XML-RPC refuses entities, duplicate members, invalid dates, ambiguous shapes and excessive work',()=>{
  const raw='<methodCall><methodName>wp.getPost</methodName><params><param><value>sample</value></param></params></methodCall>'
  for(const xml of ['<!DOCTYPE methodCall>'+raw,'<?setting x?>'+raw,raw+raw,'<broken>',
    raw.replace('sample','&missing;'),raw.replace('sample','<int>4294967296</int>'),
    raw.replace('sample','<dateTime.iso8601>20260230T04:00:00</dateTime.iso8601>'),
    raw.replace('sample','<boolean>yes</boolean>'),raw.replace('sample','other<string>value</string>'),
    raw.replace('sample','<struct>'+'<member><name>title</name><value>x</value></member>'.repeat(2)+'</struct>'),
    raw.replace('sample','<s>'.repeat(35)+'</s>'.repeat(35)),raw.replace('sample','<s/>'.repeat(10000)),
    raw.replace('param>','param a="1">'),raw.replace('sample','<int>1</int><int>2</int>')]) {
    assert.throws(()=>parseCall(Buffer.from(xml)),/Invalid XML/)
  }
  assert.throws(()=>parseCall(Buffer.from([0xc0,0xff])),/Invalid XML/)
})


async function start(t:TestContext) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-rpc-'))
  const db=new DatabaseSync(join(dir,'plinth.sqlite'))
  createAccounts(db)
  const hash=(text:string)=>createHash('sha256').update(text).digest('hex')
  for(const role of ['administrator','editor','author','contributor','subscriber']) {
    db.prepare('INSERT INTO accounts(id,name,email,password,role,owner) VALUES (?,?,?,?,?,?)')
      .run(role,role,role+'@example.test','interactive',role,Number(role==='administrator'))
    db.prepare('INSERT INTO application_passwords VALUES (?,?,?,?,?)')
      .run(role,role,'Test',hash('token-'+role),new Date().toISOString())
  }
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash('test-session'),'administrator',Date.now()+60000)
  let server:Server,origin=''
  async function restart() {
    if(server?.listening) await new Promise<void>(done=>server.close(()=>done()))
    server=createCMS(dir)
    await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
    origin='http://127.0.0.1:'+port(server)
  }
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    db.close()
    rmSync(dir,{recursive:true})
  })
  await restart()
  const raw=(data:Buffer,headers:Record<string,string>={})=>fetch(origin+'/xmlrpc.php',{method:'POST',headers:{'content-type':'text/xml',...headers},body:new Uint8Array(data)})
  const api=async(name='site',data?:object)=>{
    const r=await fetch(origin+'/api/'+name,{method:data?'POST':'GET',body:data?JSON.stringify(data):undefined,
      headers:{cookie:'plinth_administrator=test-session','X-Plinth':'editor',origin}})
    const value:EditorState & {error?:string}=await r.json()
    assert.equal(r.status,200,value.error)
    return value
  }
  const enable=async(on=true,release=true)=>{
    const {site,version}=await api()
    site.settings={...site.settings,xmlRpc:on}
    site.categories=[{name:'Projects',slug:'projects'}]
    await api(release?'publish':'draft',{version,site})
  }
  async function rpc(method:string,...args:unknown[]) {
    const response=await raw(request(method,...args))
    assert.equal(response.status,200)
    assert.equal(response.headers.get('cache-control'),'no-store')
    assert.match(text(response.headers.get('content-type')),/^text\/xml/)
    const xml=(await response.text()).replace('<methodResponse>','<methodCall><methodName>result</methodName>')
      .replace('</methodResponse>','</methodCall>').replace('<fault>','<params><param>').replace('</fault>','</param></params>')
    return parseCall(Buffer.from(xml)).params[0]
  }
  const client=(role:string)=>(method:string,...params:unknown[])=>rpc('wp.'+method,1,role+'@example.test','token-'+role,...params)
  return {api,enable,raw,rpc,client,db,restart,get:(url:string)=>fetch(origin+url,{redirect:'manual'}),origin}
}

test('remote publishing requires live opt-in, non-browser XML, a matching account and a revocable application password',async t=>{
  const {raw,rpc,client,db,enable,origin,get}=await start(t)
  const list=request('system.listMethods')
  assert.equal((await raw(list)).status,404)
  await enable(true,false)
  assert.equal((await raw(list)).status,404)
  await enable()
  assert.equal((await get('/xmlrpc.php')).status,405)
  assert.equal((await raw(list,{'content-type':'text/plain'})).status,415)
  assert.equal((await raw(list,{origin})).status,403)
  assert.equal((await raw(list,{'sec-fetch-site':'cross-site'})).status,403)
  assert.ok(methods(await rpc('system.listMethods')).includes('wp.newPost'))
  assert.equal(object(await rpc('system.multicall',[])).faultCode,-32601)
  assert.equal(object(await rpc('pingback.ping')).faultCode,-32601)
  for(const [email,pass] of [['author','interactive'],['subscriber','token-subscriber'],['author','token-editor']]) {
    assert.equal(object(await rpc('wp.getUsersBlogs',email+'@example.test',pass)).faultCode,403)
  }
  const sites=rows(await rpc('wp.getUsersBlogs','editor@example.test','token-editor'))
  assert.equal(sites[0].xmlrpc,origin+'/xmlrpc.php')
  assert.equal(sites[0].isAdmin,false)
  assert.equal(object(await client('author')('getProfile')).username,'author@example.test')
  db.exec("DELETE FROM application_passwords WHERE userId='author'")
  assert.equal(object(await client('author')('getProfile')).faultCode,403)
  await enable(false)
  assert.equal((await raw(list)).status,404)
})

test('authors create and revise native articles, publish, rename and trash them without exposing other drafts',async t=>{
  const {client,api,enable,restart,get}=await start(t)
  await enable()
  const author=client('author'),editor=client('editor')
  const title='Daybreak & sea'
  const id=await author('newPost',{post_title:title,post_content:'<p>A <strong>coastal</strong> scene.</p><h2>Part two</h2>',
    terms_names:{category:['Projects']},post_status:'draft'})
  assert.equal(typeof id,'number',JSON.stringify(id))
  const draft=object(await author('getPost',id))
  assert.equal(draft.post_title,title)
  assert.equal(draft.post_status,'draft')
  assert.equal(rows(draft.terms)[0].name,'Projects')
  assert.match(text(draft.post_content),/<strong>coastal<\/strong>/)
  assert.equal((await get('/daybreak-sea')).status,404)
  const original=(await api()).site.pages.find(p=>p.title===title)
  assert.ok(original)
  assert.equal(original.authorId,'author')
  assert.equal(original.children[0].children?.[2].marks?.[0].type,'bold')
  assert.deepEqual(rows(await author('getPosts',{s:'Daybreak'},['post_title'])).map(p=>Object.keys(p)),[['post_id','post_title']])
  assert.equal(object(await author('newPost',{post_title:'Page',post_type:'page'})).faultCode,403)
  assert.equal(await author('editPost',String(id),{post_status:'publish',plinth_version:draft.plinth_version}),true)
  assert.match(await (await get('/daybreak-sea')).text(),/coastal/)
  assert.equal(object(await author('editPost',id,{post_title:'Overwritten',plinth_version:draft.plinth_version})).faultCode,409)
  await restart()
  assert.equal(object(await editor('getPost',id)).post_title,title)
  assert.equal(await author('editPost',id,{post_name:'coast',post_content:'<p>New sunrise.</p>'}),true)
  assert.equal((await get('/daybreak-sea')).status,301)
  assert.match(await (await get('/coast')).text(),/New sunrise/)
  const ownerPages=rows(await editor('getPosts',{post_type:'page'}))
  const home=ownerPages.find(p=>!p.post_name)
  assert.ok(home)
  assert.equal(object(await author('getPost',home.post_id)).faultCode,404)
  assert.equal(object(await editor('editPost',home.post_id,{post_content:'Flatten'})).faultCode,409)
  assert.equal(object(await editor('deletePost',home.post_id)).faultCode,409)
  assert.equal(await author('deletePost',id),true)
  assert.equal(object(await author('getPost',id)).faultCode,404)
  assert.equal((await get('/coast')).status,404)
  assert.ok((await api()).site.pages.some(p=>p.trashedAt && p.id===original.id))
})

test('remote contributors cannot publish or update others, and unsupported markup or stale versions leave the draft intact',async t=>{
  const {client,enable,api}=await start(t)
  await enable()
  const author=client('author'),contributor=client('contributor')
  const id=await contributor('newPost',{post_title:'Review me',post_status:'pending'})
  assert.equal(typeof id,'number',JSON.stringify(id))
  assert.equal(object(await contributor('getPost',id)).post_status,'pending')
  assert.equal(object(await author('editPost',id,{post_title:'My edit'})).faultCode,404)
  const before=await api()
  for(const input of [{post_status:'publish'},{post_status:'private'},{post_date_gmt:new Date('2031-01-01T01:00:00Z')},
    {post_content:'<script>unsafe</script>'},{post_content:'<img src="https://unknown.example/file.png">'},
    {post_name:'admin'},{post_content:3},{terms_names:{category:['New term']}},{post_password:'private'}]) {
    assert.ok(object(await contributor('editPost',id,input)).faultCode,JSON.stringify(input))
  }
  assert.equal((await api()).version,before.version)
  const date=new Date('2031-04-01T09:20:32Z')
  const item=await author('newPost',{post_title:'Scheduled',post_status:'future',post_date_gmt:date})
  assert.equal(typeof item,'number',JSON.stringify(item))
  assert.deepEqual(object(await author('getPost',item)).post_date_gmt,date)
})


test('remote metadata updates never release a designer’s changed draft by accident',async t=>{
  const {client,api,enable,get}=await start(t)
  await enable()
  const editor=client('editor')
  const id=await editor('newPost',{post_title:'New house',post_content:'<p>Ready for visitors.</p>',post_status:'publish'})
  const {site,version}=await api()
  const article=site.pages.find(p=>p.slug==='new-house')
  required(article?.children.find(b=>b.name==='Article')?.children?.at(-1)).text='Internal preview'
  await api('draft',{site,version})
  assert.equal(await editor('editPost',id,{post_excerpt:'A revised excerpt'}),true)
  assert.match(text(object(await editor('getPost',id)).post_content),/Internal preview/)
  assert.doesNotMatch(await (await get('/new-house')).text(),/Internal preview/)
  assert.equal(await editor('editPost',id,{post_status:'publish'}),true)
  assert.match(await (await get('/new-house')).text(),/Internal preview/)
  assert.equal(await editor('editPost',id,{post_status:'draft'}),true)
  assert.equal((await get('/new-house')).status,404)
})

test('base64 decoding accepts wrapped data and rejects invalid padding and truncation',()=>{
  const raw=request('wp.uploadFile',{bits:Buffer.from('hello')}).toString()
  const parse=(text:string)=>object(parseCall(Buffer.from(raw.replace('aGVsbG8=',text))).params[0]).bits
  assert.deepEqual(parse('aGVs\r\nbG8='),Buffer.from('hello'))
  for(const text of ['invalid!','aGVsbG8','aGVsbG8==','aGVsbG9=']) assert.throws(()=>parse(text),/Invalid XML/)
})


test('legacy categories and tags share stable draft IDs and access checks with the term API',async t=>{
  const {client,enable,restart,api,rpc}=await start(t)
  await enable()
  const editor=client('editor'),author=client('author')
  assert.ok(methods(await rpc('system.listMethods')).includes('wp.editTerm'))
  const [root]=rows(await editor('getCategories'))
  const data={name:'City & beach',parent_id:root.categoryId,plinth_version:root.plinth_version}
  assert.equal(object(await author('newCategory',data)).faultCode,403)
  const child=await editor('newCategory',data)
  assert.equal(typeof child,'number')
  assert.equal(object(await editor('newCategory',data)).faultCode,409)
  assert.equal(object(await editor('deleteCategory',root.categoryId)).faultCode,409)
  const [match]=rows(await author('suggestCategories','Beach',1))
  assert.equal(match.category_id,child)
  assert.equal(match.category_name,data.name)
  assert.equal(await editor('editTerm',child,{taxonomy:'category',slug:'coast'}),true)
  await restart()
  const item=object(await editor('getTerm','category',child))
  assert.equal(item.slug,'coast')
  assert.equal(item.parent,root.categoryId)
  assert.equal(object(await editor('deleteCategory',child,{plinth_version:root.plinth_version})).faultCode,409)
  assert.equal(await editor('deleteCategory',child,{plinth_version:item.plinth_version}),true)
  const tag=await editor('newTerm',{taxonomy:'post_tag',name:'Inspiration'})
  const [keyword]=rows(await author('getTags'))
  assert.equal(keyword.tag_id,Number(tag))
  assert.equal((await api()).releases.length,1)
})

test('older clients can create pages, read categories, post and edit through the same checks',async t=>{
  const {rpc,enable,get}=await start(t)
  await enable()
  const auth=['editor@example.test','token-editor']
  const full=[1,...auth]
  assert.equal(rows(await rpc('blogger.getUsersBlogs','',...auth))[0].blogid,'1')
  assert.equal(rows(await rpc('metaWeblog.getCategories',...full))[0].categoryName,'Projects')
  const id=await rpc('metaWeblog.newPost',...full,{title:'Builder',description:'A <strong>bold</strong> move.',
    categories:['Projects'],mt_allow_comments:0,mt_text_more:'There is more.'},true)
  assert.equal(typeof id,'number',JSON.stringify(id))
  const post=object(await rpc('metaWeblog.getPost',id,...auth))
  assert.equal(post.title,'Builder')
  assert.match(text(post.description),/<!--more-->/)
  assert.equal(post.mt_allow_comments,0)
  assert.deepEqual(post.categories,['Projects'])
  assert.equal(rows(await rpc('metaWeblog.getRecentPosts',...full,100)).find(p=>p.title==='Builder')?.postid,String(id))
  assert.equal(await rpc('metaWeblog.editPost',id,...auth,{title:'Builder edition'},true),true)
  const page=await rpc('wp.newPage',...full,{title:'Course',description:'New class'},false)
  assert.equal(object(await rpc('wp.getPage',1,page,...auth)).page_status,'draft')
  assert.equal(await rpc('wp.editPage',1,page,...auth,{title:'Courses'},true),true)
  assert.equal((await get('/course')).status,200)
  assert.ok(rows(await rpc('wp.getPages',...full)).some(p=>p.title==='Courses'))
  assert.equal(object(await rpc('wp.deletePage',...full,id)).faultCode,404)
  assert.equal(object(await rpc('blogger.deletePost','',page,...auth,true)).faultCode,404)
  assert.equal(await rpc('blogger.deletePost','',id,...auth,true),true)
  assert.equal(await rpc('wp.deletePage',...full,page),true)
})

test('remote upload is a normal library item, can be published inside an article and respects role limits',async t=>{
  const {rpc,client,get,enable}=await start(t)
  await enable()
  const author=client('author')
  const data={name:'Small.gif',type:'image/gif',bits:Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64'),alt:'A little square'}
  assert.equal(object(await client('contributor')('uploadFile',data)).faultCode,403)
  const uploaded=object(await author('uploadFile',data))
  assert.equal(typeof uploaded.id,'number',JSON.stringify(uploaded))
  assert.equal(object(await author('getMediaItem',String(uploaded.id))).alt,data.alt)
  const url=uploaded.url
  assert.equal(rows(await author('getMediaLibrary',{mime_type:'image/gif'}))[0].link,url)
  const id=await author('newPost',{post_title:'A small picture',post_status:'publish',post_content:'<img src="'+url+'">'})
  assert.equal(typeof id,'number',JSON.stringify(id))
  assert.match(await (await get('/a-small-picture')).text(),/alt="A little square"/)
  const second=object(await rpc('metaWeblog.newMediaObject',1,'author@example.test','token-author',data))
  assert.notEqual(second.url,url)
  assert.ok(object(await author('uploadFile',{...data,bits:'unsafe'})).faultCode)
})


test('remote editors can moderate and reply with the same external entry IDs without exposing guest credentials',async t=>{
  const {client,enable,api,db,restart}=await start(t)
  await enable()
  const edit=client('editor'),author=client('author')
  const {site}=await api()
  const entry=site.pages.find(p=>p.type==='post')
  assert.ok(entry)
  db.prepare('INSERT INTO comments(id,pageId,name,email,text,created,status) VALUES(?,?,?,?,?,?,?)')
    .run('reader',entry.id,'Bea','private@example.test','Open soon?',new Date().toISOString(),'pending')
  assert.equal(object(await author('getComments')).faultCode,403)
  assert.equal(object(await edit('getCommentStatusList')).approve,'Approved')
  const [row]=rows(await edit('getComments',{status:'hold'}))
  assert.ok(row.comment_id && row.plinth_revision)
  assert.equal(row.post_title,entry.title)
  assert.equal(row.status,'hold')
  assert.ok(!JSON.stringify(row).includes('private@example.test'))
  assert.equal(object(await edit('getPost',row.post_id,['post_title'])).post_title,entry.title)
  assert.equal(object(await edit('getCommentCount',row.post_id)).awaiting_moderation,1)
  assert.equal(await edit('editComment',row.comment_id,{status:'approve',plinth_revision:row.plinth_revision}),true)
  assert.equal(object(await edit('deleteComment',row.comment_id,{plinth_revision:row.plinth_revision})).faultCode,409)
  const reply=await edit('newComment',row.post_id,{comment_parent:row.comment_id,content:'Yes, tomorrow.'})
  assert.ok(Number.isInteger(reply),JSON.stringify(reply))
  await restart()
  const saved=object(await edit('getComment',reply))
  assert.equal(saved.parent,row.comment_id)
  assert.equal(saved.content,'Yes, tomorrow.')
  assert.equal(saved.author,'editor')
  assert.equal(object(await edit('getCommentCount',row.post_id)).approved,2)
  assert.equal(await edit('deleteComment',reply),true)
  assert.equal(object(await edit('getComment',reply)).status,'trash')
})
