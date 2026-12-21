import type {TestContext} from 'node:test'
import type {IncomingHttpHeaders} from 'node:http'
import type {Accounts,Discussion,Send,Site,Input,User} from '../../server/types.ts'
import type {DiscussionSettings} from '../../types/content.ts'
import type {EditorState} from '../../types/admin.ts'
import {errorStatus,message} from '../../server/input.ts'
import {body,port,request,response,publishSite} from '../helpers/http.ts'
import {array,object,rows,required,text} from '../helpers/values.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { allowSubmission, createDiscussion, type Submission } from '../../server/content/discussion.ts'
import { createCMS } from '../../server.ts'
import { block, elements } from '../../public/blocks/model.ts'
import { commentContent, validCommentBlock, validDiscussion } from '../../public/blocks/comment-blocks.ts'
import { escape, renderPage } from '../../public/site/render.ts'

const local = {id:'local',role:'administrator',name:'Local administrator',email:'',local:true} satisfies User
const admin = {id:'owner',role:'administrator',name:'Owner',email:'owner@example.test'} satisfies User
const editor = {id:'review',role:'editor',name:'Editor',email:'editor@example.test'} satisfies User
const author = {id:'author',role:'author',name:'Author',email:'author@example.test'} satisfies User
const subscriber = {id:'reader',role:'subscriber',name:'Reader',email:'reader@example.test'} satisfies User
const guest = {pageId:'first',name:'Visitor',email:'Guest@Example.test',text:'<script>alert("hi")</script>'}

function start(t:TestContext) {
  const db = new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const site:Site & {settings:{discussion:DiscussionSettings}} = {name:'Notes',theme:'Forma',plugins:[],settings:{discussion:{}},pages:[
    {id:'first',type:'post',title:'First',slug:'first',children:[]},
    {id:'second',type:'page',title:'Second',slug:'second',children:[]}
  ]}
  const accounts:Pick<Accounts,'current'|'requireUser'> = {
    current:(req:ReturnType<typeof request>)=>req.user?{email:'',bio:'',avatar:'',url:'',...req.user}:null,
    requireUser(req,res,actor):actor is User {
      if (actor) return true
      res.statusCode=401
      return false
    }
  }
  const discussion = createDiscussion(db,accounts,()=>site)
  async function call(route='',data?:unknown,user?:User|null,headers:IncomingHttpHeaders={},source='127.0.0.1') {
    const url = '/api/comments'+route
    const req = request({url,user,method:data===undefined?'GET':'POST',remoteAddress:source,
      headers:{host:'localhost:5000',origin:'http://localhost:5000','x-plinth':'editor',...headers}})
    const result:Input = {}
    const res = response(req)
    const send:Send = (code,payload)=>{
      res.statusCode=code
      Object.assign(result,Buffer.isBuffer(payload)?JSON.parse(payload.toString()):payload)
    }
    try {
      assert.equal(await discussion.handle(req,res,url.split('?')[0],send,body(data)),true)
    } catch (error) {
      if (!errorStatus(error,0)) throw error
      send(errorStatus(error),{error:message(error)})
    }
    return Object.assign(result,{code:res.statusCode,ETag:res.getHeader('ETag'),'Set-Cookie':res.getHeader('Set-Cookie')})
  }
  const manage = (data?:unknown,user:User=editor)=>call('/manage',data,user)
  const thread = (page=1)=>call('?pageId=first&page='+page)
  return {db,site,discussion,call,manage,thread}
}

test('publication, visibility and per-page settings gate reads, submissions and compiled placeholders',async t=>{
  const {site,discussion,call,thread} = start(t)
  const [post,page] = site.pages
  assert.match(discussion.render(site,post),/data-comments="first"/)
  assert.equal(discussion.render(site,page),'')
  assert.equal((await call('',{...guest,pageId:'second'})).code,404)
  site.settings.discussion.pages = true
  assert.equal((await call('?pageId=second')).code,200)
  page.comments = false
  assert.equal((await call('?pageId=second')).code,404)
  site.settings.discussion.posts = false
  assert.equal((await thread()).code,404)
  post.comments = true
  assert.equal((await thread()).code,200)
  for (const fields of [{draft:true},{pending:true},{trashedAt:'2025-01-01'},{visibility:'private'},
    {visibility:'password'},{publishAt:'2999-01-01'},{type:'custom'}] as const) {
    site.pages[0] = {...post,...fields}
    assert.equal(discussion.render(site,site.pages[0]),'')
    assert.equal((await call('',guest)).code,404)
    assert.equal((await thread()).code,404)
  }
  site.pages.length = 0
  assert.equal((await call('',guest)).code,404)
})

test('guest submissions stay pending in local mode and both public and moderator output protect email',async t=>{
  const {call,thread,manage,discussion} = start(t)
  const created = await call('',{...guest,status:'approved',userId:admin.id},local)
  assert.equal(created.status,'pending')
  assert.equal(rows((await thread()).comments).length,0)
  assert.deepEqual(discussion.counts(),{all:1,pending:1,approved:0,spam:0,trash:0})
  const pending = await manage()
  assert.equal(rows(pending.comments)[0].name,guest.name)
  assert.equal(rows(pending.comments)[0].email,undefined)
  assert.equal(rows(pending.comments)[0].url,'/first')
  await manage({action:'approved',ids:[created.id]})
  const view = await thread()
  assert.equal(rows(view.comments)[0].text,guest.text)
  assert.equal(rows(view.comments)[0].userId,undefined)
  assert.doesNotMatch(JSON.stringify(view),/email|example.test|owner@/i)
  assert.equal((await manage({action:'edit',id:created.id,text:'Edited'})).changed,1)
  assert.equal(rows((await thread()).comments)[0].text,'Edited')
})

test('sign-in requirement, input bounds, anti-forgery checks and role checks are enforced on the server',async t=>{
  const {site,call,manage} = start(t)
  for (const headers of [{origin:'http://other.test'},{'x-plinth':''}]) {
    assert.equal((await call('',guest,undefined,headers)).code,403)
    assert.equal((await call('/manage',{action:'edit'},admin,headers)).code,403)
  }
  for (const data of [{name:' '},{email:'bad'},{text:''},{text:'x'.repeat(4001)},{parentId:123}]) {
    assert.equal((await call('',{...guest,...data})).code,400)
  }
  site.settings.discussion.loginRequired = true
  assert.equal((await call('',guest,local)).code,401)
  assert.equal((await call('',guest)).code,401)
  const signed = await call('',guest,subscriber)
  assert.equal(signed.status,'pending')
  assert.equal(rows((await manage()).comments)[0].name,subscriber.name)
  assert.equal((await call('/manage')).code,401)
  for (const actor of [author,subscriber,{...admin,application:true}]) {
    assert.equal((await manage(undefined,actor)).code,403)
    assert.equal((await manage({action:'approved',ids:[signed.id]},actor)).code,403)
  }
  assert.equal((await call('',guest,editor)).status,'approved')
})

test('a reply needs a visible top-level parent on the same post and follows its moderation state',async t=>{
  const {site,call,thread,manage} = start(t)
  site.settings.discussion.pages = true
  const parent = await call('',guest)
  const response = {...guest,text:'Reply',parentId:parent.id}
  assert.equal((await call('',response)).code,400)
  await manage({action:'approved',ids:[parent.id]})
  assert.equal((await call('',{...response,pageId:'second'})).code,400)
  const reply = await manage({action:'reply',id:parent.id,text:'Welcome'})
  assert.equal(reply.status,'approved')
  assert.equal((await call('',{...response,parentId:reply.id})).code,400)
  const view = await thread()
  assert.equal(rows(view.comments)[1].name,editor.name)
  assert.equal(rows(view.comments)[1].replyTo,guest.name)
  assert.equal((await manage({action:'spam',ids:[parent.id,'missing']})).code,409)
  assert.equal((await thread()).total,2)
  await manage({action:'spam',ids:[parent.id]})
  assert.equal((await thread()).total,0)
  await manage({action:'approved',ids:[parent.id]})
  assert.equal((await thread()).total,2)
  assert.equal((await manage({action:'delete',ids:[parent.id]})).code,400)
  await manage({action:'trash',ids:[parent.id,reply.id]})
  assert.equal((await manage({action:'delete',ids:[parent.id]})).code,409)
  assert.equal((await manage({action:'delete',ids:[parent.id,reply.id]})).changed,2)
  assert.equal((await manage()).total,0)
})

test('only an authenticated administrator can export all comments, erasure requires the privacy workflow',async t=>{
  const {call,manage,thread} = start(t)
  const item = await call('',guest)
  await manage({action:'approved',ids:[item.id]})
  await manage({action:'reply',id:item.id,text:'Welcome'})
  const request = {action:'export',email:guest.email.toLowerCase()}
  for (const actor of [subscriber,author,editor,{...admin,application:true}]) {
    assert.equal((await call('/export',undefined,actor)).code,403)
    assert.equal((await call('/privacy',request,actor)).code,403)
  }
  if (!process.env.PLINTH_PASSWORD) assert.equal((await call('/export',undefined,local)).code,403)
  assert.equal((await call('/privacy',{...request,action:'erase'},admin)).code,404)
  const exported = await call('/export',undefined,admin)
  assert.equal(required(rows(exported.comments).find(r=>r.id===item.id)).email,request.email)
  assert.equal(rows((await thread()).comments)[1].text,'Welcome')
})

test('guest services reserve the last 24 requests for new networks and keep their own hard limits',t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const comments:Submission[]=[],forms:Submission[]=[]
  for(let i=0;i<10;i++) assert.ok(allowSubmission(comments,'2001:db8::'+i))
  assert.equal(allowSubmission(comments,'2001:db8::a'),false)
  for(let i=10;i<96;i++) assert.ok(allowSubmission(comments,'network-'+i))
  assert.equal(allowSubmission(comments,'network-20'),false)
  for(let i=96;i<120;i++) assert.ok(allowSubmission(comments,'network-'+i))
  assert.equal(allowSubmission(comments,'another'),false)
  assert.ok(allowSubmission(forms,'another'))
  assert.ok(allowSubmission(forms,'2001:db8::a'))
  t.mock.timers.setTime(Date.now()+60000)
  assert.ok(allowSubmission(comments,'network-20'))
  assert.equal(comments.length,1)
})

test('rate limits, public page boundaries and moderator status filters',async t=>{
  const {site,call,thread} = start(t)
  site.settings.discussion.moderate = false
  for (let i=0;i<21;i++) {
    const item = await call('',{...guest,text:'Comment '+i},undefined,{},'source-'+Math.floor(i/10))
    assert.equal(item.status,'approved')
  }
  assert.equal((await call('',guest,undefined,{},'source-0')).code,429)
  const first = await thread(1), second = await thread(2)
  assert.equal(rows(first.comments).length,20)
  assert.equal(rows(second.comments).length,1)
  assert.equal(new Set([...rows(first.comments),...rows(second.comments)].map(c=>c.id)).size,21)
  const queue = await call('/manage?status=approved&page=2',undefined,editor)
  assert.equal(rows(queue.comments).length,1)
  assert.equal(object(queue.counts).approved,21)
  assert.equal((await call('/manage?status=spam',undefined,editor)).total,0)
})

test('review filters, bounded snapshots and stale checks protect cross-page comment moderation',async t=>{
  const {db,call,manage,discussion}=start(t)
  const add=db.prepare('INSERT INTO comments(id,pageId,name,email,text,created,status) VALUES (?,?,?,?,?,?,?)')
  for(let i=0;i<205;i++) add.run('c'+i,i===151?'second':'first',i===152?'Fiona West':'Fiona','secret@example.test',
    i<150 || i===151 || i===152?'A 10% rise in _birds':'A different subject',new Date(1000*i).toISOString(),i===150?'approved':'pending')
  const list=(query:string)=>call('/manage?'+query,undefined,editor)
  const all=await list('status=pending')
  assert.equal(all.total,204)
  assert.equal(array(all.matching).length,200)
  assert.equal(array(all.matching)[0],'c204')
  assert.equal(array(all.matching).at(-1),'c4')
  assert.equal((await list('perPage=201')).code,400)
  assert.equal((await list('perPage=1.1')).code,400)
  assert.equal((await list('search='+'s'.repeat(201))).code,400)
  assert.equal((await list('search=secret')).total,0)
  assert.equal((await list('search=%25')).total,152)
  const query='status=pending&search=_BIRDS&author=fiona&pageId=first&perPage=50'
  const result=await list(query+'&page=2')
  assert.equal(result.total,150)
  assert.equal(result.pages,3)
  assert.equal(rows(result.comments).length,50)
  assert.equal(rows(result.comments)[0].id,'c99')
  assert.equal(object(result.counts).pending,150)
  assert.deepEqual(rows(result.entries).map(p=>p.title),['First','Second'])
  assert.doesNotMatch(JSON.stringify(result),/secret|example.test/)
  const ids=array(result.matching)
  assert.equal(ids.length,150)
  const action='approved'
  assert.equal((await manage({action,ids})).code,409)
  assert.equal((await manage({action,ids,preview:true},author)).code,403)
  assert.equal((await manage({action,ids:[...ids,...ids],preview:true})).code,400)
  assert.equal((await manage({action,ids:[ids[0],ids[0]],preview:true})).code,409)
  const preview=await manage({action,ids,preview:true})
  assert.equal(rows(preview.comments).length,150)
  assert.doesNotMatch(JSON.stringify(preview),/secret|example.test/)
  assert.equal(discussion.counts().pending,204)
  assert.equal((await manage({action:'trash',ids,revision:preview.revision})).code,409)
  await manage({action:'edit',id:ids[0],text:'Changed while under review'})
  assert.equal((await manage({action,ids,revision:preview.revision})).code,409)
  assert.equal(discussion.counts().pending,204)
  const newer=await manage({action,ids,preview:true})
  add.run('late','first','Fiona','secret@example.test','More _birds',new Date().toISOString(),'pending')
  assert.equal((await manage({action,ids,revision:newer.revision})).changed,150)
  assert.equal((await list(query)).total,1)
  assert.equal(discussion.counts().approved,151)
  assert.equal((await manage({action,ids,revision:newer.revision})).code,409)
  assert.equal((await manage({action:'delete',ids,preview:true})).code,400)
  const trash=await manage({action:'trash',ids,preview:true})
  assert.equal((await manage({action:'trash',ids,revision:trash.revision})).changed,150)
  const removal=await manage({action:'delete',ids,preview:true})
  assert.equal(discussion.counts().trash,150)
  await manage({action:'pending',ids:[ids[0]]})
  assert.equal((await manage({action:'delete',ids,revision:removal.revision})).code,400)
  assert.equal(discussion.counts().all,206)
})

test('returning accounts need a prior approval and flagged text or names always need review',async t=>{
  const {site,call,manage} = start(t)
  const settings = site.settings.discussion
  settings.approveReturning=true
  settings.moderationKeywords='  pay me  \n\nSPAM\r\n'
  const first = await call('',guest,subscriber)
  assert.equal(first.status,'pending')
  assert.equal((await call('',guest,subscriber)).status,'pending')
  await manage({action:'approved',ids:[first.id]})
  assert.equal((await call('',{...guest,email:subscriber.email})).status,'pending')
  assert.equal((await call('',guest,{...author,email:subscriber.email})).status,'pending')
  assert.equal((await call('',guest,subscriber)).status,'approved')
  assert.equal((await call('',{...guest,text:'Pay ME now'},subscriber)).status,'pending')
  settings.moderate=false
  assert.equal((await call('',{...guest,name:'spammer'})).status,'pending')
  assert.equal((await call('',{...guest,text:'Pay me'})).status,'pending')
  assert.equal((await call('',guest)).status,'approved')
  assert.equal((await call('',{...guest,text:'Pay me'},editor)).status,'approved')
})

test('age-based closure leaves the approved thread readable and rejects new replies, including moderator replies',async t=>{
  const {site,thread,manage,call} = start(t)
  site.settings.discussion.closeAfterDays=14
  const post = site.pages[0]
  post.createdAt='2001-01-01T00:00:00Z'
  post.publishedAt=new Date().toISOString()
  const first = await call('',guest,admin)
  assert.equal(first.status,'approved')
  assert.equal((await thread()).closed,false)
  post.publishedAt=post.createdAt
  const closed = await thread()
  assert.equal(closed.closed,true)
  assert.equal(closed.total,1)
  assert.equal(rows((await manage()).comments)[0].closed,true)
  assert.equal((await call('',guest)).code,403)
  assert.equal((await manage({action:'reply',id:first.id,text:'Too late'})).code,403)
  assert.equal((await call('/count?pageId=first')).total,1)
  site.settings.discussion.closeAfterDays=0
  assert.equal((await thread()).closed,false)
  assert.equal((await call('',guest)).code,201)
})

test('latest, count and RSS project only visible comments, omit contact fields and revalidate after moderation',async t=>{
  const {db,site,discussion,call,manage} = start(t)
  site.name='Notes & stories'
  site.settings.discussion.pages=true
  const feed = (params='')=>discussion.feed(site,'http://localhost:5000',new URLSearchParams(params))
  const submitted = await call('',{...guest,text:'<script>try & escape</script>\x01🪴'})
  assert.equal((await call('/count?pageId=first')).total,0)
  assert.deepEqual((await call('/latest')).comments,[])
  await manage({action:'approved',ids:[submitted.id]})
  const reply = await manage({action:'reply',id:submitted.id,text:'Public reply'})
  const second = await call('',{...guest,text:'Second entry',pageId:'second'},editor)
  await call('',{...guest,text:'Pending comment'})
  const latest = await call('/latest')
  assert.equal(rows(latest.comments).length,3)
  const row = required(rows(latest.comments).find(r=>r.id===submitted.id))
  assert.equal(row.url,'/first#comment-'+submitted.id)
  assert.equal(rows((await call('/latest?limit=1')).comments).length,1)
  for (const limit of [0,21,'invalid',1.2]) assert.equal((await call('/latest?limit='+limit)).code,400)
  assert.equal((await call('/count?pageId=first')).total,2)
  assert.deepEqual((await call('/count?pageId=first&pageId=second&pageId=missing')).counts,{first:2,second:1})
  assert.equal((await call('/latest',undefined,undefined,{'if-none-match':text(latest.ETag)})).code,304)
  assert.doesNotMatch(JSON.stringify(latest),/email|userId|example\.test|Pending comment/)
  assert.match(feed(),/Comments on Notes &amp; stories/)
  assert.match(feed(),/http:\/\/localhost:5000\/first#comment-/)
  assert.match(feed(),/&amp;lt;script&amp;gt;try &amp;amp; escape&amp;lt;\/script&amp;gt;🪴/)
  assert.doesNotMatch(feed(),/\x01|email|example\.test|Pending comment/)
  assert.match(feed('pageId=first'),/Public reply/)
  assert.doesNotMatch(feed('pageId=first'),/Second entry/)
  assert.throws(()=>feed('pageId=missing'),{status:404})
  site.settings.feedSize=1
  assert.equal(required(feed().match(/<item>/g)).length,1)
  site.settings.feedSize=20
  for (const fields of [{draft:true},{visibility:'private'},{visibility:'password'},{publishAt:'2999-01-01'},{comments:false},{trashedAt:'2001-01-01'}] as const) {
    const page=site.pages[1]
    site.pages[1]={...page,...fields}
    assert.equal(rows((await call('/latest')).comments).length,2)
    assert.equal((await call('/count?pageId=second')).code,404)
    assert.deepEqual((await call('/count?pageId=first&pageId=second')).counts,{first:2})
    assert.doesNotMatch(feed(),/Second entry/)
    assert.throws(()=>feed('pageId=second'),{status:404})
    site.pages[1]=page
  }
  await manage({action:'spam',ids:[submitted.id]})
  assert.equal((await call('/count?pageId=first')).total,0)
  assert.deepEqual((await call('/count?pageId=first&pageId=second')).counts,{first:0,second:1})
  const revised=await call('/latest',undefined,undefined,{'if-none-match':text(latest.ETag)})
  assert.equal(revised.code,200)
  assert.deepEqual(rows(revised.comments).map(c=>c.id),[second.id])
  assert.ok(!feed().includes(text(reply.id)))
  db.prepare("UPDATE comments SET erased=1, name='Anonymous',email='',text='[Comment removed]' WHERE id=?").run(text(second.id))
  assert.deepEqual((await call('/latest')).comments,[])
  assert.doesNotMatch(feed(),/Comment removed/)
})

test('comment permalinks find older visible pages without changing the REST response shape',async t=>{
  const {site,discussion,call,thread} = start(t)
  site.settings.discussion.moderate=false
  for (let i=0;i<21;i++) await call('',{...guest,text:'Item '+i},undefined,{},'source-'+i)
  const target = rows((await thread(2)).comments)[0]
  const params = new URLSearchParams({commentId:text(target.id)})
  const linked = discussion.publicThread(site,'first',params)
  assert.deepEqual(Object.keys(linked).sort(),['comments','page','pages','total'])
  assert.equal(linked.page,2)
  assert.equal(linked.comments[0].id,target.id)
  assert.equal((await call('?pageId=first&commentId=hidden')).page,1)
})

test('block controls validate supported values, escape labels and replace the default thread even in a site template',t=>{
  const {site,discussion} = start(t)
  const page=site.pages[0]
  const make = (type:string)=>elements[type][2]()
  for (const type of ['latest-comments','post-comments-count','post-comments-link','comments']) {
    const b=make(type)
    assert.ok(validCommentBlock(b))
    assert.ok(commentContent(site,page,b,{escape,edit:true}))
  }
  for (const type of ['post-comments-count','post-comments-link']) {
    assert.match(required(commentContent(site,page,make(type),{escape})),/href="\/first#comments"/)
  }
  assert.equal(validCommentBlock({...make('comments'),formPosition:'unsafe'}),false)
  assert.equal(validCommentBlock(Object.assign(make('post-comments-count'),{showLabel:'no'})),false)
  assert.equal(validCommentBlock({...make('latest-comments'),commentLimit:'500'}),false)
  assert.equal(validCommentBlock({...make('post-comments-link'),linkLabel:'A'.repeat(251)}),false)
  assert.ok(validDiscussion({approveReturning:true,closeAfterDays:0,moderationKeywords:'one\ntwo'}))
  for (const value of [{moderate:'yes'},{approveReturning:1},{closeAfterDays:-1},{closeAfterDays:3651},{closeAfterDays:1.2},
    {moderationKeywords:'x'.repeat(4001)},null,[]]) assert.equal(validDiscussion(value),false)
  const custom = {...make('comments'),commentsTitle:'Discussion "><img>',formPosition:'after',formLabel:'Message',showFeed:false}
  page.children=[block('section',{children:[custom]})]
  assert.equal(discussion.render(site,page),'')
  const html=renderPage(site,page,{})
  assert.match(html,/data-title="Discussion &quot;&gt;&lt;img&gt;"/)
  assert.match(html,/data-position="after"/)
  assert.doesNotMatch(html,/Comments RSS|<img>/)
  page.children[0].hidden=true
  assert.match(discussion.render(site,page),/data-comments="first"/)
  site.templates=[{id:'layout',slug:'single-post',title:'Story',type:'template',enabled:true,children:[block('post-content'),make('comments')]}]
  assert.equal(discussion.render(site,page),'')
  assert.match(renderPage(site,page,{}),/data-comments="first"/)
  site.templates[0].enabled=false
  assert.match(discussion.render(site,page),/data-comments="first"/)
  page.visibility='private'
  for (const type of ['post-comments-count','post-comments-link','comments']) {
    assert.equal(commentContent(site,page,make(type),{escape}),'')
  }
})

test('the live server keeps HTML static while RSS and public summaries follow moderation',async t=>{
  const dir = mkdtempSync(join(tmpdir(),'plinth-discussion-'))
  const server = createCMS(dir)
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{
    await new Promise<void>(resolve=>server.close(()=>resolve()))
    rmSync(dir,{recursive:true,force:true})
  })
  const origin='http://127.0.0.1:'+port(server)
  const auth:Record<string,string>=process.env.PLINTH_PASSWORD?{authorization:'Basic '+Buffer.from('admin:'+process.env.PLINTH_PASSWORD).toString('base64')}:{}
  const get=(path:string,headers:Record<string,string>={})=>fetch(origin+path,{headers:{...auth,...headers}})
  const post=(path:string,body:unknown)=>fetch(origin+path,{method:'POST',headers:{...auth,origin,'x-plinth':'editor'},body:JSON.stringify(body)})
  const {site,version}:EditorState=await (await get('/api/site')).json()
  const article=required(site.pages.find(p=>p.type==='post'))
  for (const type of ['latest-comments','post-comments-count','post-comments-link','comments']) article.children.push(elements[type][2]())
  assert.equal((await publishSite(origin,{site,version},auth)).status,200)
  const html=await get('/'+article.slug)
  const dom=await html.text()
  assert.equal(required(dom.match(/data-comments="/g)).length,1)
  assert.match(dom,/href="\/feed\/comments"/)
  const submission:Input=await (await post('/api/comments',{...guest,pageId:article.id,text:'Publication test'})).json()
  const previous=await get('/feed/comments')
  assert.doesNotMatch(await previous.text(),/Publication test/)
  assert.equal((await post('/api/comments/manage',{action:'approved',ids:[submission.id]})).status,200)
  const feed=await get('/feed/comments?pageId='+article.id,{'if-none-match':required(previous.headers.get('etag'))})
  assert.equal(feed.status,200)
  assert.match(required(feed.headers.get('content-type')),/application\/rss\+xml/)
  assert.match(await feed.text(),/Publication test/)
  assert.equal((await get('/feed/comments?pageId='+article.id,{'if-none-match':required(feed.headers.get('etag'))})).status,304)
  assert.equal((await get('/feed/comments?pageId=unavailable')).status,404)
  assert.equal(object(await (await get('/api/comments/count?pageId='+article.id)).json()).total,1)
  assert.equal(rows(object(await (await get('/api/comments/latest')).json()).comments)[0].text,'Publication test')
  assert.equal((await get('/'+article.slug,{'if-none-match':required(html.headers.get('etag'))})).status,304)
})

test('ten-level threads paginate by reader settings, keep deep links, and hide the entire branch under a held parent',async t=>{
  const {db,site,discussion,call,thread,manage}=start(t)
  const settings:DiscussionSettings=site.settings.discussion={threadDepth:10,perPage:3,order:'oldest',moderate:false}
  const root=await call('',{...guest,text:'Root'})
  const ids=[text(root.id)]
  for (let i=1;i<10;i++) {
    const result=await manage({action:'reply',id:ids.at(-1),text:'Level '+(i+1)})
    assert.equal(result.status,'approved')
    ids.push(text(result.id))
  }
  assert.equal((await manage({action:'reply',id:ids.at(-1),text:'Too deep'})).code,400)
  assert.equal((await call('',{...guest,parentId:ids.at(-1)})).code,400)
  const other=await call('',{...guest,text:'Newest root'})
  db.prepare("UPDATE comments SET created='2000-01-01T12:00:00.000Z' WHERE id=?").run(text(root.id))
  const first=await thread()
  assert.deepEqual(rows(first.comments).map(row=>row.depth),[1,2,3])
  assert.equal(first.total,11)
  assert.equal(first.pages,4)
  assert.equal(first.oldestFirst,true)
  assert.equal(first.threadDepth,10)
  const second=await thread(2)
  assert.equal(rows(second.comments)[0].parentId,ids[2])
  assert.equal(rows(second.comments)[0].replyTo,editor.name)
  assert.deepEqual(rows((await thread(4)).comments).map(row=>row.id),[ids[9],other.id])
  const target=()=>discussion.publicThread(site,'first',new URLSearchParams({commentId:ids[2]}))
  assert.equal(target().page,1)
  settings.order='newest'
  assert.equal(rows((await thread()).comments)[0].id,other.id)
  assert.equal(target().page,2)
  assert.equal(target().comments[0].id,ids[2])
  const queue=await manage()
  assert.equal(rows(queue.comments).length,11)
  assert.equal(required(rows(queue.comments).find(row=>row.id===ids[9])).canReply,false)
  assert.equal(required(rows(queue.comments).find(row=>row.id===ids[8])).canReply,true)
  assert.equal((await call('/count?pageId=first')).total,11)
  await manage({action:'pending',ids:[ids[2]]})
  assert.equal((await thread()).total,3)
  assert.equal(rows((await call('/latest?limit=20')).comments).length,3)
  assert.equal((await call('/count?pageId=first')).total,3)
  assert.equal(object((await call('/count?pageId=first&pageId=no')).counts).first,3)
  assert.equal(required(rows((await manage()).comments).find(row=>row.id===ids[7])).hiddenByParent,true)
  assert.equal((await call('',{...guest,parentId:ids[7]})).code,400)
  assert.equal((await manage({action:'reply',id:ids[7],text:'Invisible'})).code,400)
  assert.doesNotMatch(discussion.feed(site,'https://site.test',new URLSearchParams()),/Level 10/)
  await manage({action:'approved',ids:[ids[2]]})
  assert.match(discussion.feed(site,'https://site.test',new URLSearchParams()),/Level 10/)
  settings.threadDepth=1
  assert.equal((await call('',{...guest,parentId:root.id})).code,400)
  assert.ok(rows((await manage()).comments).every(row=>!row.canReply))
  assert.equal((await thread()).total,11)
})

test('nested replies are ordered under their own parent before the next sibling',async t=>{
  const {db,site,thread,manage,call}=start(t)
  site.settings.discussion={moderate:false,threadDepth:4}
  const a=await call('',guest)
  const b=await manage({action:'reply',id:a.id,text:'B'})
  const c=await manage({action:'reply',id:a.id,text:'C'})
  const d=await manage({action:'reply',id:b.id,text:'D'})
  db.prepare("UPDATE comments SET created='2000-01-01' WHERE id=?").run(text(b.id))
  assert.deepEqual(rows((await thread()).comments).map(row=>row.id),[a.id,b.id,d.id,c.id])
  db.prepare("UPDATE comments SET erased=1,name='Anonymous',text='[Comment removed]' WHERE id=?").run(text(b.id))
  assert.equal(rows((await thread()).comments)[2].replyTo,'Anonymous')
  assert.equal((await call('',{...guest,parentId:b.id})).code,400)
})

test('guests may omit optional fields, malformed addresses are rejected, blocked terms outrank moderated terms and link counts',async t=>{
  const {db,site,call,manage,thread}=start(t)
  const settings:DiscussionSettings=site.settings.discussion={moderate:false,requireEmail:false,requireName:false,maxLinks:2,
    moderationKeywords:'queue me\nexample.biz',blockedKeywords:'blocked\nnot wanted'}
  const minimal={pageId:'first',text:'Open discussion'}
  const anon=await call('',minimal)
  assert.equal(anon.status,'approved')
  assert.equal(rows((await thread()).comments)[0].name,'Anonymous')
  assert.equal(required(db.prepare('SELECT email FROM comments WHERE id=?').get(text(anon.id))).email,'')
  assert.equal((await call('',{...minimal,email:'malformed'})).code,400)
  settings.requireName=true
  assert.equal((await call('',minimal)).code,400)
  settings.requireName=false
  settings.requireEmail=true
  assert.equal((await call('',minimal)).code,400)
  assert.equal((await call('',{...guest,text:'Download https://www.example.test'})).status,'approved')
  assert.equal((await call('',{...guest,text:'www.example.test and HTTP://two.example.test'})).status,'pending')
  assert.equal((await call('',{...guest,email:'test@example.biz'})).status,'pending')
  assert.equal((await call('',{...guest,text:'Please QUEUE ME'})).status,'pending')
  const blocked=await call('',{...guest,text:'Queue me. BLOCKED.'})
  assert.equal(blocked.status,'pending')
  assert.equal(rows((await call('/manage?status=trash',undefined,editor)).comments)[0].id,blocked.id)
  assert.equal(object((await manage()).counts).pending,3)
  assert.equal((await call('',{...guest,text:'Not wanted'},editor)).status,'approved')
  assert.doesNotMatch(JSON.stringify(await thread()),/example.biz|blocked|queue me|Keywords/i)
})

test('returning guests need consent, the same browser and matching private address, and erasure removes their proofs',async t=>{
  const {site,db,call,manage}=start(t)
  site.settings.discussion={approveReturning:true,requireEmail:false}
  assert.equal((await call('',{...guest,email:'',remember:true})).code,400)
  const first=await call('',{...guest,remember:true})
  assert.equal(first.status,'pending')
  assert.match(text(first['Set-Cookie']),/; Path=\/api\/comments; HttpOnly; SameSite=Strict; Max-Age=7776000/)
  const cookie=text(first['Set-Cookie']).split(';')[0], token=cookie.split('=')[1]
  assert.ok(!cookie.includes(guest.email))
  const send=(fields={},headers={})=>call('',{...guest,remember:true,...fields},null,{cookie,...headers})
  assert.equal((await send()).status,'pending')
  await manage({action:'approved',ids:[first.id]})
  assert.equal((await send({},{cookie:''})).status,'pending')
  assert.equal((await send({email:'other@example.test'})).status,'pending')
  assert.equal((await send({},{host:'localhost:8000',origin:'http://localhost:8000'})).status,'pending')
  assert.equal((await send({email:guest.email.toLowerCase()})).status,'approved')
  const proof=text(required(db.prepare('SELECT guestHash FROM comments WHERE id=?').get(text(first.id))).guestHash)
  assert.match(proof,/^[a-f0-9]{64}$/)
  assert.notEqual(proof,token)
  const exported=await call('/export',undefined,admin)
  assert.equal(rows(exported.comments)[0].guestHash,undefined)
  const publicView=await call('?pageId=first',undefined,null,{cookie})
  assert.equal(publicView.remembered,true)
  for (const data of [exported,await manage(),publicView]) {
    assert.ok(!JSON.stringify(data).includes(proof))
    assert.ok(!JSON.stringify(data).includes(token))
  }
  const forgotten=await send({remember:false})
  assert.equal(forgotten.status,'pending')
  assert.match(text(forgotten['Set-Cookie']),/Max-Age=0/)
  db.prepare("UPDATE comments SET erased=1,email='',name='Anonymous',text='[Comment removed]' WHERE email=?").run(guest.email.toLowerCase())
  assert.equal(required(db.prepare('SELECT guestHash FROM comments WHERE id=?').get(text(first.id))).guestHash,null)
  assert.equal((await send()).status,'pending')
})

test('discussion settings validate depth, page size, chronological order, guest requirements and filters',()=>{
  assert.ok(validDiscussion({threadDepth:1,perPage:100,maxLinks:0,order:'oldest',requireName:false,requireEmail:true,trackbacks:true}))
  assert.ok(validDiscussion({threadDepth:10,perPage:1,maxLinks:100,order:'newest',blockedKeywords:'first\nsecond'}))
  for (const invalid of [{threadDepth:0},{threadDepth:11},{threadDepth:2.5},{order:'asc'},{perPage:101},{perPage:0},{maxLinks:-1},
    {maxLinks:101},{requireName:0},{requireEmail:'false'},{trackbacks:'yes'},{blockedKeywords:'x'.repeat(4001)},{blockedKeywords:'\0'}]) {
    assert.equal(validDiscussion(invalid),false)
  }
})

const reference={url:'https://Remote.example.test:443/story/?token=private#part',blog_name:'Other <em>journal</em>',
  title:'<strong>Story</strong> &amp; ideas',excerpt:'<script>run()</script>See <a href="https://example.test">this</a>.'}
function incoming(discussion:Discussion,path='/first/trackback/',data:Input|string[][]=reference,address='127.0.0.1',duringRead?:()=>void) {
  const req=request({method:'POST',user:admin,remoteAddress:address,headers:{
    'content-type':'application/x-www-form-urlencoded; charset=UTF-8',origin:'https://remote.example.test',
    cookie:'plinth_guest='+'a'.repeat(43),authorization:'Bearer untrusted'}})
  return discussion.trackback(req,path,(status,xml,type)=>({status,xml:text(xml),type}),async(request,max)=>{
    assert.equal(max,16384)
    duringRead?.()
    return Buffer.from(new URLSearchParams(Array.isArray(data)?data:Object.entries(data).map(([key,value])=>[key,String(value)])).toString())
  })
}

test('discussion startup upgrades legacy comments without losing the guest proof or accepting duplicate sources after restart',async t=>{
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec("CREATE TABLE comments(id TEXT PRIMARY KEY,pageId TEXT,parentId TEXT,userId TEXT,name TEXT,email TEXT,text TEXT,created TEXT,status TEXT,erased INTEGER DEFAULT 0,guestHash TEXT);"+
    "INSERT INTO comments(id,pageId,status,guestHash) VALUES('old','first','pending','digest')")
  const site={name:'Journal',theme:'Forma',plugins:[],settings:{discussion:{trackbacks:true}},pages:[{id:'first',slug:'first',title:'First',type:'post',children:[]}]}
  const reopen=()=>createDiscussion(db,{},()=>site,()=>assert.fail('No outbound notification for a Trackback'))
  assert.match((await incoming(reopen())).xml,/<error>0<\/error>/)
  assert.match((await incoming(reopen())).xml,/<error>1<\/error>/)
  assert.equal(required(db.prepare("SELECT guestHash FROM comments WHERE id='old' AND trackback IS NULL").get()).guestHash,'digest')
})

test('Trackbacks require an enabled, public canonical entry with an open guest discussion at submit time',async t=>{
  const {site,discussion}=start(t)
  const denied=await incoming(discussion)
  assert.match(denied.xml,/<error>1<\/error>/)
  const settings:DiscussionSettings=site.settings.discussion={trackbacks:true,closeAfterDays:7}
  const post=site.pages[0]
  for (const [i,fields] of ([{draft:true},{pending:true},{trashedAt:'2000-01-01'},{publishAt:'2999-01-01'},
    {visibility:'private'},{visibility:'password'},{publishedAt:'2000-01-01'},{comments:false}] as const).entries()) {
    site.pages[0]={...post,...fields}
    assert.deepEqual(await incoming(discussion,undefined,reference,'client-'+i),denied)
  }
  site.pages[0]=post
  for (const path of ['/missing/trackback','/second/trackback','/first/trackback/more']) {
    assert.deepEqual(await incoming(discussion,path),denied)
  }
  settings.pages=true
  site.settings.postsPageId='second'
  assert.deepEqual(await incoming(discussion,'/second/trackback'),denied)
  settings.loginRequired=true
  assert.deepEqual(await incoming(discussion),denied)
  settings.loginRequired=false
  settings.posts=false
  assert.deepEqual(await incoming(discussion),denied)
  post.comments=true
  assert.deepEqual(await incoming(discussion,undefined,reference,'client',()=>settings.trackbacks=false),denied)
  assert.equal(discussion.counts().all,0)
  settings.trackbacks=true
  site.settings.permalink='/articles/:slug'
  assert.deepEqual(await incoming(discussion),denied)
  assert.match((await incoming(discussion,'/articles/first/trackback')).xml,/<error>0<\/error>/)
})

test('Trackbacks stay anonymous and pending or spam, with inert private sources and explicit moderation',async t=>{
  const {site,discussion,db,call,manage,thread}=start(t)
  site.settings.discussion={trackbacks:true,moderate:false,approveReturning:true,pages:true,blockedKeywords:'scam\nuntrusted.test'}
  const feed=()=>discussion.feed(site,'http://localhost:5000',new URLSearchParams())
  const received=await incoming(discussion,undefined,{...reference,email:admin.email,userId:admin.id,remember:true,
    pageId:'second',status:'approved',parentId:'untrusted'})
  assert.equal(received.type,'text/xml; charset=utf-8')
  assert.match(received.xml,/<error>0<\/error>/)
  const item=rows((await manage()).comments)[0]
  assert.equal(item.pageId,'first')
  assert.equal(item.name,'Trackback · Other journal')
  assert.equal(item.text,'Story & ideas\n\nSee this.')
  assert.equal(item.trackback,'https://remote.example.test/story')
  assert.equal(item.status,'pending')
  const row=required(db.prepare('SELECT * FROM comments WHERE id=?').get(text(item.id)))
  assert.deepEqual([row.parentId,row.userId,row.email,row.guestHash],[null,null,'',null])
  assert.doesNotMatch(JSON.stringify(row),/token|private|script|127\.0\.0\.1|@|<a/)
  assert.equal(rows((await call('/export',undefined,admin)).comments)[0].trackback,item.trackback)
  assert.equal((await thread()).total,0)
  assert.doesNotMatch(feed(),/Story/)
  assert.match((await incoming(discussion,undefined,{...reference,url:item.trackback})).xml,/<error>1<\/error>/)
  for (const fields of [{url:'https://untrusted.test/post'},{url:'https://other.test/',title:'SCAM'}]) {
    assert.deepEqual(await incoming(discussion,undefined,{...reference,...fields}),received)
  }
  assert.equal(discussion.counts().spam,2)
  await manage({action:'approved',ids:[item.id]})
  assert.equal(rows((await thread()).comments)[0].text,item.text)
  assert.match(feed(),/Story &amp;amp; ideas/)
  assert.doesNotMatch(JSON.stringify([await thread(),await call('/latest'),feed()]),/remote\.example|private|<script>/)
  await manage({action:'trash',ids:[item.id]})
  assert.equal((await thread()).total,0)
  assert.match((await incoming(discussion)).xml,/<error>1<\/error>/)
  assert.deepEqual(await incoming(discussion,'/second/trackback'),received)
  db.prepare("UPDATE comments SET erased=1,name='Anonymous',text='[Comment removed]' WHERE id=?").run(text(item.id))
  assert.equal(required(db.prepare('SELECT trackback FROM comments WHERE id=?').get(text(item.id))).trackback,null)
})

test('Trackbacks reject invalid or ambiguous fields, strip excess data and throttle separately from guests',async t=>{
  const {site,discussion,call,manage}=start(t)
  site.settings.discussion.trackbacks=true
  const malformed=['','file:///etc','//example.test','https:///empty','https://bad host','https://x.test\\evil',
    'https://me:pass@example.test/','javascript:alert(1)','https://example.test/'+'x'.repeat(2048)]
  const variants=[...malformed.map(url=>({...reference,url})),{...reference,title:'<script>only()</script>'},
    {...reference,title:'a\0b'},{...reference,charset:'utf-7'},[['url',reference.url],['url',reference.url],['title','test']]]
  for (const [i,data] of variants.entries()) assert.match((await incoming(discussion,undefined,data,'bad-'+i)).xml,/<error>1<\/error>/)
  assert.equal(discussion.counts().all,0)
  for (let i=1;i<=10;i++) {
    const fields={url:'https://other.test/?p='+i+'&secret=remove',title:'X'.repeat(400),excerpt:'é'.repeat(400)}
    assert.match((await incoming(discussion,undefined,fields)).xml,/<error>0<\/error>/)
  }
  const stored=rows((await manage()).comments)[0]
  assert.equal(stored.text,'X'.repeat(250)+'\n\n'+'é'.repeat(252))
  assert.match(text(stored.trackback),/^\S+\?p=\d+$/)
  assert.equal((await incoming(discussion)).status,429)
  assert.equal((await call('',guest)).code,201)
})

test('the live Trackback receiver only follows published settings and leaves ordinary read routes intact',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-trackback-'))
  const server=createCMS(dir)
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{
    await new Promise<void>(resolve=>server.close(()=>resolve()))
    rmSync(dir,{recursive:true,force:true})
  })
  const origin='http://127.0.0.1:'+port(server)
  const auth:Record<string,string>=process.env.PLINTH_PASSWORD?{authorization:'Basic '+Buffer.from('admin:'+process.env.PLINTH_PASSWORD).toString('base64')}:{}
  const current=async():Promise<EditorState>=>(await fetch(origin+'/api/site',{headers:auth})).json()
  const save=async(path:string,site:Site)=>{
    const {version}=await current()
    const response=path==='publish'?await publishSite(origin,{version,site},auth):
      await fetch(origin+'/api/'+path,{method:'POST',headers:{...auth,origin,'x-plinth':'editor'},body:JSON.stringify({version,site,intent:'edit'})})
    assert.equal(response.status,200,await response.text())
  }
  const {site}=await current()
  const post=required(site.pages.find(page=>page.type==='post'))
  site.settings={...site.settings,permalink:'/writing/:slug'}
  const path=origin+'/writing/'+post.slug+'/trackback'
  const submit=(body:string|URLSearchParams=new URLSearchParams(reference),url=path)=>fetch(url,{method:'POST',body})
  const error=await (await submit()).text()
  assert.match(error,/<error>1<\/error>/)
  await save('publish',site)
  site.settings.discussion={trackbacks:true}
  await save('draft',site)
  assert.equal(await (await submit()).text(),error)
  await save('publish',site)
  assert.equal((await fetch(path)).status,404)
  assert.equal((await fetch(path,{method:'HEAD'})).status,404)
  assert.equal((await submit(JSON.stringify(reference))).status,415)
  assert.equal((await submit(new URLSearchParams({...reference,title:'x'.repeat(18000)}))).status,413)
  assert.equal(await (await submit(undefined,origin+'/'+post.slug+'/trackback')).text(),error)
  const accepted=await submit(undefined,path+'/')
  assert.equal(required(accepted.headers.get('cache-control')),'no-store')
  assert.equal(accepted.headers.get('set-cookie'),null)
  assert.match(await accepted.text(),/<error>0<\/error>/)
  assert.equal(await (await submit()).text(),error)
  site.settings.discussion.trackbacks=false
  await save('publish',site)
  assert.equal(await (await submit(new URLSearchParams({...reference,url:'https://elsewhere.test/'}))).text(),error)
  const queue:Input=await (await fetch(origin+'/api/comments/manage',{headers:auth})).json()
  assert.equal(queue.total,1)
  assert.equal(rows(queue.comments)[0].status,'pending')
})
