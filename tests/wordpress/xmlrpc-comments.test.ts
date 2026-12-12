import type {TestContext} from 'node:test'
import type {User,Site} from '../../server/types.ts'
import type {DiscussionSettings} from '../../types/content.ts'
import {select} from '../../server/sqlite.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createDiscussion} from '../../server/content/discussion.ts'
import {rpcResponse} from '../../server/wordpress/xmlrpc/xmlrpc-codec.ts'
import {commentMethods,xmlrpcComments} from '../../server/wordpress/xmlrpc/xmlrpc-comments.ts'

const reviewer:User={id:'editor',role:'editor',name:'Editor',email:'editor@example.test',application:true}
const origin='https://studio.example.test'
function fixture(t:TestContext) {
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const live:Site & {settings:{discussion:DiscussionSettings}}={name:'Studio',theme:'Forma',plugins:[],settings:{discussion:{pages:true,threadDepth:3}},pages:[
    {type:'post',children:[],id:'article',slug:'daybreak',title:'Daybreak & sea'},
    {type:'page',children:[],id:'page',slug:'about',title:'About'}
  ]}
  const discussion=createDiscussion(db,{},()=>live,()=>assert.fail('No outgoing mail'))
  const keys:{kind:string;key:string}[]=[]
  function number(kind:string,key?:string|null) {
    if(!key) return 0
    const index=keys.findIndex(item=>item.kind===kind && item.key===key)
    return index===-1?keys.push({kind,key}):index+1
  }
  const identify=(kind:string,id:number)=>keys[id-1]?.kind===kind?keys[id-1].key:undefined
  type Result=ReturnType<typeof xmlrpcComments>
  type Comment=Extract<Result,{comment_id:string}>
  function call(method:'getComment',arg:unknown):Comment
  function call(method:'getComments',arg?:unknown):Comment[]
  function call(method:'newComment',arg:unknown,more:unknown):number
  function call(method:string,arg?:unknown,more?:unknown,user?:User|null):Result
  function call(method:string,arg?:unknown,more?:unknown,user:User|null=reviewer) {
    return xmlrpcComments({db,discussion,user,live,origin,method:'wp.'+method,arg,more,number,identify})
  }
  const insert=db.prepare('INSERT INTO comments(id,pageId,parentId,name,email,text,created,status,guestHash,trackback) VALUES(?,?,?,?,?,?,?,?,?,?)')
  let serial=0
  function seed(status='approved',page='article',parent:string|null=null,source:string|null=null) {
    const id='local-'+(++serial)
    insert.run(id,page,parent,'Reader','guest@example.test','<draft> & '+serial,new Date(1700000000000+serial*1000).toISOString(),
      status,'private-guest-digest',source)
    return number('comment',id)
  }
  const post=number('post','article'),page=number('post','page')
  const row=(value:number)=>select(db,'SELECT * FROM comments WHERE id=?',
    {id:'text',userId:'text?',status:'text',text:'text',parentId:'text?',created:'text'}).one(identify('comment',value)??null)
  return {db,call,live,discussion,post,page,seed,row}
}

test('every method requires an authenticated reviewer with an application password',t=>{
  const {call}=fixture(t)
  assert.equal(commentMethods.length,7)
  for(const method of commentMethods) {
    for(const user of [null,{...reviewer,application:false},{...reviewer,disabled:true},{...reviewer,local:true},
      ...(['author','contributor','subscriber'] as const).map(role=>({...reviewer,role}))]) {
      assert.throws(()=>call(method.slice(3),1,{},user),{status:403})
    }
  }
  assert.deepEqual(call('getCommentStatusList',undefined,undefined,{...reviewer,role:'administrator'}),
    {approve:'Approved',hold:'Unapproved',spam:'Spam',trash:'Trash'})
})

test('lists use WordPress status semantics, stable string IDs, bounded filters and per-post counts',t=>{
  const {call,seed,post,page,discussion}=fixture(t)
  const first=seed(),pending=seed('pending'),spam=seed('spam'),trash=seed('trash'),other=seed('approved','page')
  const ids=(filter?:unknown)=>call('getComments',filter).map(item=>Number(item.comment_id))
  assert.deepEqual(ids(),[other,pending,first])
  assert.deepEqual(ids({status:'any'}),[other,trash,spam,pending,first])
  assert.deepEqual(ids({status:'all',post_id:String(post)}),[pending,first])
  assert.deepEqual(ids({status:'approve',number:'1',offset:1}),[first])
  assert.deepEqual(ids({post_type:'page'}),[other])
  assert.deepEqual(ids({post_id:page,post_type:'post'}),[])
  for(const [status,id] of [['hold',pending],['approve',first],['spam',spam],['trash',trash]]) {
    assert.deepEqual(ids({post_id:post,status}),[id])
  }
  assert.deepEqual(call('getCommentCount',String(post)),{approved:1,awaiting_moderation:1,spam:1,total_comments:3})
  assert.deepEqual(call('getCommentCount',page),{approved:1,awaiting_moderation:0,spam:0,total_comments:1})
  assert.equal(discussion.counts().all,5)
  for(const filter of [[],new Date(),Buffer.alloc(1),{status:'constructor'},{status:['approve']},{offset:-1},
    {number:0},{number:101},{post_type:'other'},{post_id:-1},{post_id:spam},{search:'reader'}]) {
    assert.throws(()=>call('getComments',filter))
  }
  assert.throws(()=>call('getCommentCount',spam),{status:404})
  assert.throws(()=>call('getComment',post),{status:404})
  for(let i=0;i<10;i++) seed()
  assert.equal(ids().length,10)
})

test('reads return public display text without contact fields, private sources or links to hidden threads',t=>{
  const {call,seed,row,post,live}=fixture(t)
  const first=seed('approved','article',null,'https://private-source.test/article')
  const reply=seed('approved','article',row(first).id)
  const read=(id:number)=>call('getComment',String(id))
  const item=read(first)
  assert.equal(item.post_id,String(post))
  assert.equal(item.parent,'0')
  assert.equal(item.type,'trackback')
  assert.equal(item.status,'approve')
  assert.equal(item.link,origin+'/daybreak#comment-'+row(first).id)
  assert.equal(item.author,'Reader')
  assert.equal(item.content,'<draft> & 1')
  assert.equal(item.date_created_gmt.toISOString(),row(first).created)
  assert.equal(read(reply).parent,item.comment_id)
  assert.deepEqual(call('getComments')[1],item)
  const xml=rpcResponse(item)
  assert.match(xml,/&lt;draft&gt; &amp; 1/)
  assert.doesNotMatch(xml,/guest@example|private-source|author_email|author_ip|author_url|user_id|private-guest-digest/)
  call('editComment',first,{status:'hold'})
  assert.equal(read(first).link,'')
  assert.equal(read(reply).link,'')
  live.pages.shift()
  assert.equal(read(reply).post_title,'Unpublished content')
  assert.equal(read(reply).link,'')
})

test('content and queue edits are atomic, respect optional revisions and never permanently delete',t=>{
  const {call,seed,row,db,discussion}=fixture(t)
  const id=seed('pending')
  const read=()=>call('getComment',id)
  const {plinth_revision}=read()
  for(const input of [{},{author:'Someone else'},{author_email:'x@example.test'},{author_url:'https://example.test'},
    {date_created_gmt:new Date()},{content:'Changed',status:'delete'},{content:' ',status:'approve'},{content:'X'.repeat(4001)}]) {
    assert.throws(()=>call('editComment',id,input))
    assert.equal(read().plinth_revision,plinth_revision)
  }
  assert.equal(call('editComment',id,{content:'A new body',status:'approve',plinth_revision}),true)
  assert.equal(row(id).status,'approved')
  assert.equal(row(id).text,'A new body')
  assert.throws(()=>call('editComment',id,{content:'Stale',plinth_revision}),{status:409})
  assert.throws(()=>call('deleteComment',id,{plinth_revision}),{status:409})
  assert.throws(()=>call('deleteComment',id,{force:true}),{status:400})
  const updated=read().plinth_revision
  discussion.moderate(reviewer,{action:'edit',id:row(id).id,text:'Changed in dashboard'})
  assert.throws(()=>call('editComment',id,{status:'spam',plinth_revision:updated}),{status:409})
  assert.equal(call('deleteComment',id,{plinth_revision:read().plinth_revision}),true)
  assert.equal(call('deleteComment',id),true)
  assert.equal(row(id).status,'trash')
  assert.throws(()=>call('editComment',id,{content:'Still in Trash'}),{status:409})
  assert.equal(call('editComment',id,{status:'hold'}),true)
  assert.equal(row(id).text,'Changed in dashboard')
  db.prepare("UPDATE comments SET erased=1,name='Anonymous',text='[Comment removed]' WHERE id=?").run(row(id).id)
  assert.throws(()=>call('editComment',id,{content:'Overwrite erased text'}),{status:404})
})

test('new comments can only be approved replies as the reviewer on a visible, open thread',t=>{
  const {call,seed,row,post,page,live,discussion,db}=fixture(t)
  const id=seed(),draft=seed('pending')
  const parent=call('getComment',id)
  const data={comment_parent:parent.comment_id,content:'Thanks!',plinth_revision:parent.plinth_revision}
  const reply=call('newComment',String(post),data)
  assert.ok(Number.isInteger(reply))
  assert.equal(row(reply).userId,reviewer.id)
  assert.equal(row(reply).status,'approved')
  assert.equal(row(reply).parentId,row(id).id)
  assert.equal(call('getComment',reply).author,reviewer.name)
  assert.doesNotMatch(rpcResponse(call('getComment',reply)),/editor@example|author_email|user_id/)
  const add=(comment_parent:number,extra:object={})=>call('newComment',post,{comment_parent,content:'New',...extra})
  for (const extra of [{author:'Other'},{user_id:1},{status:'approve'},{content:''},{author_email:reviewer.email}]) {
    assert.throws(()=>add(id,extra))
  }
  assert.throws(()=>call('newComment',post,{content:'No parent'}))
  assert.throws(()=>call('newComment',page,data))
  assert.throws(()=>add(draft))
  call('editComment',id,{content:'Parent changed'})
  assert.throws(()=>call('newComment',post,data),{status:409})
  call('editComment',id,{status:'spam'})
  assert.throws(()=>add(reply))
  call('editComment',id,{status:'approve'})
  live.settings.discussion.threadDepth=2
  assert.throws(()=>add(reply))
  live.settings.discussion.closeAfterDays=1
  live.pages[0].publishedAt='2001-01-01'
  assert.throws(()=>add(id))
  live.settings.discussion.closeAfterDays=0
  live.pages[0].comments=false
  assert.throws(()=>add(id))
  live.pages[0].comments=true
  db.prepare('UPDATE comments SET erased=1 WHERE id=?').run(row(id).id)
  assert.throws(()=>add(id))
  assert.equal(discussion.counts().all,3)
})
