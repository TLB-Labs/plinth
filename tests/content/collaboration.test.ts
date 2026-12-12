import type {TestContext} from 'node:test'
import type {User,Site,Input,Send} from '../../server/types.ts'
import type {SaveInput} from '../../server/content/content-store.ts'
import type {Mail} from '../../server/admin/mail.ts'
import type {Choices,Conflict} from '../../public/editor/collaboration.ts'
import {errorStatus,message as errorMessage} from '../../server/input.ts'
import {body,request,response} from '../helpers/http.ts'
import {object,rows,required} from '../helpers/values.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { EventEmitter } from 'node:events'
import { createMail } from '../../server/admin/mail.ts'
import { createContentStore } from '../../server/content/content-store.ts'
import { createCollaboration } from '../../server/content/collaboration.ts'
import { draftSession, mergeDraft } from '../../public/editor/collaboration.ts'

const clone = structuredClone
const editor:User = {id:'e',role:'editor',name:'Editor'}
const author:User = {id:'a',role:'author',name:'Writer'}
const paragraph = (id:string,text=id)=>({id,type:'paragraph',text})
const blocks = (site:Site)=>required(site.pages[0].children[0].children)
const draft = ():Site=>({name:'Test',theme:'Forma',plugins:[],pages:[{id:'post',slug:'post',title:'Post',type:'post',authorId:'a',draft:true,children:[
  {id:'one',type:'section',children:[paragraph('a'),paragraph('b'),paragraph('c')]},
  {id:'two',type:'section',children:[]},{id:'three',type:'section',children:[]}
]}]})

test('the merge matches nested blocks by ID and preserves disjoint edits, insertions and order',()=>{
  const base=draft(), local=clone(base), remote=clone(base)
  blocks(local)[0].text='New paragraph'
  blocks(local)[0].mobile={size:24}
  blocks(remote)[0].mobile={gap:4}
  blocks(remote)[1].text='Changed elsewhere'
  blocks(remote).unshift(required(blocks(remote).pop()))
  const merged=mergeDraft(base,local,remote)
  assert.deepEqual(merged.conflicts,[])
  assert.deepEqual(blocks(merged.site).map(b=>b.id),['c','a','b'])
  assert.deepEqual(blocks(merged.site)[1].mobile,{size:24,gap:4})
  assert.equal(blocks(merged.site)[1].text,'New paragraph')
  assert.equal(blocks(merged.site)[2].text,'Changed elsewhere')
  required(blocks(merged.site)[1].mobile).size=99
  assert.equal(required(blocks(local)[0].mobile).size,24)
  const a=draft(), b=draft()
  blocks(a).splice(1,0,paragraph('x'))
  blocks(b).push(paragraph('y'))
  assert.deepEqual(blocks(mergeDraft(base,a,b).site).map(b=>b.id),['a','x','b','c','y'])
})

test('text and formatting conflict together, with per-field choices and no silent data loss',()=>{
  const base=draft(), local=clone(base), remote=clone(base)
  blocks(local)[0].text='New text'
  blocks(remote)[0].marks=[{type:'bold',start:0,end:1}]
  blocks(remote)[2].text='C from server'
  blocks(local)[1].text='B from this tab'
  local.pages[0].title='Mine'
  remote.pages[0].title='Theirs'
  const result=mergeDraft(base,local,remote)
  assert.equal(result.conflicts.length,2)
  const text=required(result.conflicts.find(c=>c.label.includes('Text and formatting')))
  assert.deepEqual(object(text.remote).marks,blocks(remote)[0].marks)
  const choices:Choices=Object.fromEntries(result.conflicts.map(c=>[c.key,c===text?'remote':'local']))
  const resolved=mergeDraft(base,local,remote,choices)
  assert.equal(resolved.conflicts.length,0)
  assert.equal(resolved.site.pages[0].title,'Mine')
  assert.deepEqual(blocks(resolved.site)[0],blocks(remote)[0])
  assert.deepEqual(blocks(resolved.site).map(b=>b.text),['a','B from this tab','C from server'])
})

test('deletion versus edit, incompatible ordering, moves and malformed IDs cannot merge silently',()=>{
  const base=draft(), local=clone(base), remote=clone(base)
  blocks(local).shift()
  blocks(remote)[0].text='Keep me'
  const deletion=mergeDraft(base,local,remote)
  assert.equal(deletion.conflicts.length,1)
  assert.equal(deletion.conflicts[0].local,undefined)
  assert.equal(blocks(mergeDraft(base,local,remote,'remote').site)[0].text,'Keep me')
  const left=draft(),right=draft()
  blocks(left).reverse()
  blocks(right).push(required(blocks(right).shift()))
  assert.equal(mergeDraft(base,left,right).conflicts.length,1)
  const move=draft(), other=draft()
  required(move.pages[0].children[1].children).push(required(blocks(move).shift()))
  required(other.pages[0].children[2].children).push(required(blocks(other).shift()))
  for (const second of [other,local]) {
    const result=mergeDraft(base,move,second)
    assert.match(result.conflicts[0].label,/moves/)
    assert.deepEqual(mergeDraft(base,move,second,'remote').site,second)
  }
  blocks(left).push(paragraph('one'))
  assert.throws(()=>mergeDraft(base,left,base),/duplicate/)
  Reflect.deleteProperty(blocks(right)[0],'id')
  assert.throws(()=>mergeDraft(base,base,right),/missing/)
})

function concurrent(t:TestContext) {
  const db = new DatabaseSync(':memory:')
  const people = {byId:()=>editor}
  const store = createContentStore(db,people,{themes:{Forma:''},plugins:{Quote:{}}},()=>({}))
  t.after(()=>{store.close();db.close()})
  function tab() {
    const state:{site:Site;version:number;change:number;saved:number;undo:{site:Site}[];redo:{site:Site}[];busy:boolean;
      identity?:User;delay?:Promise<void>;choose?:(conflicts:Conflict[])=>Choices}=
      {...store.state(editor),change:0,saved:0,undo:[],redo:[],busy:false}
    const request = async (path:string,payload?:SaveInput)=>{
      if (path==='site') return {...store.state(editor),user:state.identity || editor}
      if (state.delay) await state.delay
      return store.save(editor,clone(required(payload)),path==='publish')
    }
    const session = draftSession({...state,user:editor,read:()=>({...state}),request,
      busy:()=>state.busy,apply:remote=>Object.assign(state,remote),
      resolve:conflicts=>state.choose?.(conflicts)})
    const edit = (fn:(site:Site)=>void)=>{
      state.undo.push({site:clone(state.site)})
      fn(state.site)
      state.change++
    }
    const save = async (publish=false)=>{
      const result=await session.save(publish)
      state.saved=result.revision
      return result
    }
    return {state,save,edit,pull:session.pull,hasPage:session.hasPage}
  }
  return {one:tab(),two:tab(),latest:()=>store.state(editor)}
}

test('two tabs against the SQLite draft store merge different pages and adjacent blocks and rebase undo',async t=>{
  const {one,two,latest}=concurrent(t)
  const hero=(site:Site)=>required(site.pages[0].children[1].children)
  one.edit(site=>hero(site)[0].text='Heading from A')
  two.edit(site=>hero(site)[1].text='Body from B')
  await Promise.all([one.save(),two.save()])
  assert.equal(latest().version,2)
  assert.equal(hero(latest().site)[0].text,'Heading from A')
  assert.equal(hero(latest().site)[1].text,'Body from B')
  assert.equal(hero(two.state.undo[0].site)[0].text,'Heading from A')
  assert.notEqual(hero(two.state.undo[0].site)[1].text,'Body from B')
  one.edit(site=>site.pages[1].title='Another page')
  await one.save()
  assert.equal(hero(latest().site)[1].text,'Body from B')
  assert.equal(latest().site.pages[1].title,'Another page')
  assert.equal(await two.pull(latest().version),true)
  assert.deepEqual(two.state.site,latest().site)
})

test('unresolved edits, further typing and a stale publish are preserved through a retry',async t=>{
  const {one,two,latest}=concurrent(t)
  one.edit(site=>site.pages[0].title='Remote')
  two.edit(site=>site.pages[0].title='Mine')
  await one.save()
  two.state.busy=true
  assert.equal(await two.pull(latest().version),false)
  await assert.rejects(two.save(),{deferred:true})
  two.edit(site=>site.pages[0].title+=' after more typing')
  two.state.busy=false
  await assert.rejects(two.save(),{paused:true})
  assert.equal(two.state.site.pages[0].title,'Mine after more typing')
  assert.equal(latest().site.pages[0].title,'Remote')
  two.state.choose=conflicts=>{
    assert.equal(conflicts[0].local,'Mine after more typing')
    assert.equal(conflicts[0].remote,'Remote')
    return {[conflicts[0].key]:'local'}
  }
  await assert.rejects(two.save(true),{retryDraft:true})
  assert.equal(latest().hasRelease,false)
  await two.save()
  assert.equal(latest().site.pages[0].title,'Mine after more typing')
  assert.equal(latest().hasRelease,false)
})

test('presence and notes use a new page only after its first confirmed save',async t=>{
  const {one,two,latest}=concurrent(t)
  const gate=Promise.withResolvers<void>()
  const page={id:'fresh',title:'Visit',slug:'visit',type:'page',authorId:editor.id,draft:true,children:[]}
  one.edit(site=>site.pages.push(page))
  assert.equal(one.hasPage(one.state.site.pages[0]),true)
  assert.equal(one.hasPage(page),false)
  one.state.delay=gate.promise
  const saving=one.save()
  assert.equal(one.hasPage(page),false)
  gate.resolve()
  await saving
  assert.equal(one.hasPage(page),true)
  assert.equal(two.hasPage(page),false)
  await two.pull(latest().version)
  assert.equal(two.hasPage(page),true)
})

test('typing during a pending save stays dirty, idle updates respect focus and account changes',async t=>{
  const {one,two,latest}=concurrent(t)
  const gate=Promise.withResolvers<void>()
  one.state.delay=gate.promise
  one.edit(site=>site.pages[0].title='Started')
  const pending=one.save()
  one.edit(site=>site.pages[0].title='Finished')
  gate.resolve()
  await pending
  assert.equal(latest().site.pages[0].title,'Started')
  assert.notEqual(one.state.saved,one.state.change)
  assert.equal(one.state.site.pages[0].title,'Finished')
  await one.save()
  two.state.busy=true
  assert.equal(await two.pull(latest().version),false)
  two.state.busy=false
  two.state.identity=author
  await assert.rejects(two.pull(latest().version),{status:403})
  two.state.identity=editor
  assert.equal(await two.pull(latest().version),true)
  assert.equal(two.state.site.pages[0].title,'Finished')
})

function notes(t:TestContext,mail?:Mail|null) {
  const db=new DatabaseSync(':memory:')
  const site=draft()
  site.pages.push({id:'other',title:'Other',slug:'other',type:'post',authorId:'e',children:[]})
  const people:User[]=([author,editor,{id:'o',role:'administrator',name:'Owner'},{id:'s',role:'subscriber',name:'Reader'},
    {id:'w',role:'author',name:'Other writer'}] satisfies User[]).map(row=>({...row,email:row.id+'@example.test'}))
  const accounts:Parameters<typeof createCollaboration>[1]={current:(req:ReturnType<typeof request>)=>req.user,byId:id=>people.find(person=>person.id===id),listAuthors:()=>people,
    requireUser(req,res,actor){if(actor) return true;res.statusCode=401;return false}}
  const collab=createCollaboration(db,accounts,{editing:id=>({page:site.pages.find(p=>p.id===id),version:5}),published:()=>({site})},mail)
  t.after(()=>db.close())
  async function call(input:Input={},user:User|null=author,headers:Record<string,string>={}) {
    const req=request({user,method:'POST',headers:{host:'localhost:5000',origin:'http://localhost:5000','x-plinth':'editor',...headers}})
    const data={pageId:'post',clientId:user?.id||'visitor',actorId:user?.id,action:'ping',notes:true,...input}
    const res=response(req)
    const result:Input={}
    const send:Send=(status,payload)=>{res.statusCode=status;Object.assign(result,payload)}
    try {
      assert.equal(await collab.handle(req,res,'/api/collaboration',send,body(data)),true)
    } catch (error) {
      if (!errorStatus(error,0)) throw error
      send(errorStatus(error),{error:errorMessage(error)})
    }
    result.status=res.statusCode
    return result
  }
  return {call,site,people,db}
}

test('page and block notes support replies, reactions, resolution, edits and deletion with ownership checks',async t=>{
  const {call}=notes(t)
  const added=await call({action:'add',blockId:'a',text:'Look here'})
  const id=rows(added.notes)[0].id
  assert.equal(added.open,1)
  assert.equal(rows(added.notes)[0].blockId,'a')
  assert.equal((await call({action:'edit',id,previous:'Look here',text:'Edited'},editor)).status,403)
  assert.equal((await call({action:'edit',id,previous:'Look here',text:'Edited'})).status,200)
  assert.equal((await call({action:'edit',id,previous:'Look here',text:'Stale edit'})).status,409)
  const reply=await call({action:'reply',id,text:'Done'},editor)
  const child=rows(reply.notes)[1].id
  assert.equal(rows(reply.notes)[1].parentId,id)
  assert.equal((await call({action:'delete',id:child})).status,403)
  assert.equal((await call({action:'delete',id})).status,409)
  const reaction={action:'react',id,emoji:'👍'}
  assert.equal(rows(rows((await call(reaction,editor)).notes)[0].reactions)[0].mine,true)
  assert.equal(rows(rows((await call(reaction)).notes)[0].reactions)[0].count,2)
  assert.equal(rows(rows((await call(reaction)).notes)[0].reactions)[0].mine,false)
  assert.equal((await call({action:'resolve',id})).open,0)
  assert.equal((await call({action:'reply',id,text:'Late'},editor)).status,409)
  assert.equal((await call({action:'reopen',id},editor)).open,1)
  await call({action:'delete',id:child},editor)
  assert.equal(rows((await call({action:'delete',id})).notes).length,0)
  assert.equal(rows((await call({action:'add',text:'A page note'})).notes)[0].blockId,null)
})

test('presence, cross-page note visibility, permissions, origin and request shape',async t=>{
  const {call,site}=notes(t)
  const added=await call({action:'add',text:'Private draft discussion',selected:'a'})
  const id=rows(added.notes)[0].id
  const other=await call({},editor)
  assert.equal(other.version,5)
  assert.equal(rows(other.people)[0].name,author.name)
  assert.equal(rows(other.people)[0].blockId,'a')
  assert.equal(rows(other.notes)[0].mine,false)
  assert.equal(rows((await call({pageId:'other'},editor)).notes).length,0)
  assert.equal((await call({pageId:'other',action:'resolve',id},editor)).status,404)
  assert.equal((await call({pageId:'other'})).status,403)
  assert.equal((await call({actorId:'other'})).status,403)
  assert.equal((await call({action:'add',blockId:'missing',text:'No'})).status,409)
  assert.equal((await call({action:'add',text:' '})).status,400)
  assert.equal((await call({},null)).status,401)
  assert.equal((await call({},{...editor,application:true})).status,403)
  assert.equal((await call({},{...author,role:'subscriber'})).status,403)
  assert.equal((await call({},author,{origin:'http://other.test'})).status,403)
  assert.equal((await call({},author,{'x-plinth':''})).status,403)
  site.pages[0].authorId='e'
  assert.equal((await call()).status,403)
  assert.deepEqual((await call({},editor)).people,[])
})

test('mentions are attached to chosen eligible accounts, and reads follow each reader and edit',async t=>{
  const {call,people}=notes(t)
  const info=await call()
  assert.deepEqual(info.candidates,[{id:'e',name:'Editor'},{id:'o',name:'Owner'}])
  assert.doesNotMatch(JSON.stringify(info),/@example|email/)
  for (const id of ['a','s','w','missing']) {
    const name=people.find(p=>p.id===id)?.name || 'Unknown'
    assert.equal((await call({action:'add',text:'@'+name,mentions:[{userId:id,start:0}]})).status,403)
  }
  const input={action:'add',text:'  Check @Editor',mentions:[{userId:'e',start:8}]}
  assert.equal((await call({...input,text:'  Check @Owner'})).status,400)
  assert.equal((await call({...input,mentions:[...input.mentions,...input.mentions]})).status,400)
  const added=await call(input)
  assert.equal(added.unread,0)
  assert.equal(rows(added.notes).length,1)
  const root=rows(added.notes)[0]
  assert.deepEqual(root.mentions,[{userId:'e',start:6,length:7,mine:false}])
  const compact=await call({notes:false},editor)
  assert.equal(compact.notes,undefined)
  assert.equal(compact.candidates,undefined)
  assert.equal(compact.mentions,1)
  assert.equal(compact.unread,1)
  const received=await call({},editor)
  assert.equal(rows(rows(received.notes)[0].mentions)[0].mine,true)
  assert.equal(rows(received.notes)[0].unread,true)
  assert.doesNotMatch(JSON.stringify(received),/@example|email/)
  const mark={action:'read',items:[{id:root.id,edited:null}]}
  assert.equal((await call({...mark,pageId:'other'},editor)).status,200)
  assert.equal((await call({},editor)).unread,1)
  assert.equal((await call(mark,editor)).mentions,0)
  assert.equal((await call({},editor)).unread,0)
  assert.equal((await call({},people[2])).unread,1)
  const updated=await call({action:'edit',id:root.id,text:'Plain @Editor',previous:root.text})
  assert.equal(rows(rows(updated.notes)[0].mentions).length,0)
  const stale=await call(mark,editor)
  assert.equal(stale.unread,1)
  assert.equal(stale.mentions,0)
  const reply=await call({action:'reply',id:root.id,text:'@Writer yes',mentions:[{userId:'a',start:0}]},editor)
  assert.equal(rows(reply.notes)[1].parentId,root.id)
  assert.equal((await call()).mentions,1)
  people[1].disabled=true
  assert.equal((await call(input)).status,403)
  assert.deepEqual((await call()).candidates,[{id:'o',name:'Owner'}])
})

test('notes validate the exact saved text range and keep template suggestions and presence administrator-only',async t=>{
  const {call,people,site,db}=notes(t)
  blocks(site)[0].text='before selected after'
  const input={action:'add',text:'Review the quote',blockId:'a',anchor:{start:7,quote:'selected'}}
  assert.equal((await call({...input,anchor:{start:5,quote:'selected'}})).status,409)
  assert.equal((await call({...input,blockId:null})).status,409)
  assert.equal((await call({...input,anchor:{start:0,quote:'a'.repeat(281)}})).status,409)
  const [message]=rows((await call(input)).notes)
  assert.equal(message.quote,'selected')
  assert.equal(message.start,7)
  assert.equal((await call({action:'reply',id:message.id,text:'yes',anchor:input.anchor})).status,409)
  assert.equal((await call({action:'delete',id:message.id})).status,200)
  assert.equal(required(db.prepare('SELECT count(*) AS n FROM note_anchors').get()).n,0)
  const owner=people[2]
  site.pages[0].type='template'
  assert.equal((await call({},editor)).status,403)
  assert.deepEqual((await call({},owner)).candidates,[])
  assert.deepEqual((await call({},owner)).people,[])
  assert.equal((await call({action:'add',text:'@Editor',mentions:[{userId:'e',start:0}]},owner)).status,403)
})

test('opt-in mail only reaches eligible authors and new mentions, without message text, requester identity or duplicate notices',async t=>{
  const outbox:string[]=[]
  const mail=createMail('https://notes.example.test',{from:'notify@example.test',path:'/fake/never-send',spawn(){
    const child=new EventEmitter()
    const stdin=Object.assign(new EventEmitter(),{end(message:string){outbox.push(message);child.emit('close',0)}})
    return Object.assign(child,{stdin})
  }})
  assert.ok(mail)
  const {call,site,people}=notes(t,mail)
  const input={action:'add',text:'@Writer Private note',mentions:[{userId:'a',start:0}]}
  assert.equal((await call(input,editor)).status,200)
  assert.equal(outbox.length,0)
  site.settings={notifyNotes:true}
  const post=await call(input,editor)
  assert.equal(outbox.length,1)
  assert.match(outbox[0],/To: a@example.test/)
  assert.ok(outbox[0].includes('https://notes.example.test/admin?page=post&note='+rows(post.notes)[1].id))
  assert.doesNotMatch(outbox[0],/Private note|e@example|Editor|Writer/)
  await call(input,editor)
  assert.equal(outbox.length,1)
  await call({action:'reply',id:rows(post.notes)[1].id,text:'@Owner done',mentions:[{userId:'o',start:0}]},author)
  assert.equal(outbox.length,2)
  assert.match(outbox[1],/To: o@example.test/)
  site.pages[0].authorId='w'
  people[4].disabled=true
  assert.equal((await call({action:'add',text:'No mail'},editor)).status,200)
  assert.equal(outbox.length,2)
  site.pages[0].authorId='e'
  assert.equal((await call({action:'add',text:'No self notice'},editor)).status,200)
  assert.equal(outbox.length,2)
  assert.equal(await mail.send('note','a@example.test','https://outside.example.test'),false)
  assert.equal(outbox.length,2)
})

test('presence shares saved character offsets only with authorized peers and omits draft and note content',async t=>{
  const {call,site,people}=notes(t)
  const block=blocks(site)[0]
  block.text='Hello again.'
  const cursor={version:5,start:2,end:8}
  const position=(value:unknown,more:Input={})=>call({action:'presence',selected:block.id,cursor:value,...more})
  const peers=()=>call({action:'presence'},editor)
  await position({...cursor,extra:'must stay private'})
  const initial=await peers()
  assert.deepEqual(Object.keys(initial).sort(),['pageId','people','status','version'])
  const first=rows(initial.people)[0]
  assert.deepEqual(first.cursor,cursor)
  assert.equal(first.ownTab,false)
  assert.equal(first.blockId,block.id)
  assert.ok(Number.isInteger(first.color))
  assert.equal(JSON.stringify(initial).includes('Hello again.'),false)
  const self=rows((await call({action:'presence',clientId:'another'})).people)[0]
  assert.equal(self.ownTab,true)
  assert.deepEqual(self.cursor,cursor)
  await call({action:'leave',clientId:'another'})
  for(const invalid of [{version:4,start:0,end:5},{...cursor,start:-1},{...cursor,end:20},{...cursor,end:1},
    {...cursor,start:0.5},{...cursor,end:'4'},null]) {
    await position(invalid)
    const peer=rows((await peers()).people)[0]
    assert.equal(peer.color,first.color)
    assert.equal(peer.cursor,undefined)
  }
  block.bindings={text:'title'}
  await position(cursor)
  assert.equal(rows((await peers()).people)[0].cursor,undefined)
  delete block.bindings
  await position(cursor,{selected:'missing'})
  assert.equal(rows((await peers()).people)[0].blockId,null)
  await position(cursor)
  assert.equal((await call({action:'presence'},people[4])).status,403)
  assert.equal((await call({action:'presence'},editor,{origin:'https://other.example'})).status,403)
  await call({action:'leave',clientId:author.id},editor)
  assert.equal(rows((await peers()).people).length,1)
  people[0].disabled=true
  assert.deepEqual((await peers()).people,[])
  people[0].disabled=false
  await call({action:'leave'})
  assert.deepEqual((await peers()).people,[])
})

test('two SQLite editors can save opposite ends of a paragraph in either order, then undo only their own edit',async t=>{
  for(const reverse of [true,false]) {
    const {one,two,latest}=concurrent(t)
    const body=(site:Site)=>required(site.pages[0].children[1].children)[1]
    const original=body(latest().site).text
    one.edit(site=>body(site).text='First. '+original)
    two.edit(site=>body(site).text+=' Last.')
    const [first,second]=reverse?[two,one]:[one,two]
    await first.save()
    await second.save()
    assert.equal(body(latest().site).text,'First. '+original+' Last.')
    await first.pull(latest().version)
    assert.equal(body(one.state.undo[0].site).text,original+' Last.')
    assert.equal(body(two.state.undo[0].site).text,'First. '+original)
  }
})
