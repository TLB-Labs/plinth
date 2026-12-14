import type {TestContext} from 'node:test'
import type {User,Site,Send} from '../../server/types.ts'
import type {ImportReport} from '../../types/transfer.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'
import { createContentStore } from '../../server/content/content-store.ts'
import { validBlock } from '../../public/blocks/blocks.ts'
import { createTransfer } from '../../server/transfer/transfer.ts'
import { htmlBlocks } from '../../server/transfer/html-blocks.ts'

type Preview=ImportReport & {token:string}
async function setup(t:TestContext,starter:'blank'|'studio'='blank') {
  const db = new DatabaseSync(':memory:')
  const user:User = {id:'local',role:'administrator',name:'Owner'}
  const users:User[]=[user,{id:'jules',name:'Jules',role:'author'}]
  const accounts = {byId:(id?:string)=>{
    const person=users.find(u=>u.id===id)
    return person?{...person,email:'',avatar:'',bio:'',url:''}:null
  },listAuthors:()=>users,current:()=>({...user,email:'',avatar:'',bio:'',url:''})}
  const extensions = {plugins:{Quote:{}},themes:{Forma:''},validateBlock:validBlock}
  const store = createContentStore(db,accounts,extensions,site=>({site}),{starter})
  const transfer = createTransfer(store,accounts,extensions)
  const server = createServer(async (req,res)=>{
    const send:Send = (status,data,mime='application/json')=>{
      res.writeHead(status,{'Content-Type':mime})
      res.end(mime==='application/json'?JSON.stringify(data):data)
    }
    const {url,method}=req
    assert.ok(url && method)
    const role=req.headers.role || user.role
    assert.ok(role==='editor' || role==='author' || role==='administrator')
    try { await transfer(Object.assign(req,{url,method}),res,send,{...user,role}) }
    catch(error) { send(error instanceof Error && 'status' in error && typeof error.status==='number'?error.status:500,{error:error instanceof Error?error.message:String(error)}) }
  })
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{
    await new Promise<void>(resolve=>server.close(()=>resolve()))
    store.close()
    db.close()
  })
  const address=server.address()
  assert.ok(address && typeof address==='object')
  const call = (path:string,body?:BodyInit|null,headers:Record<string,string>={})=>fetch('http://127.0.0.1:'+address.port+'/api/transfer/'+path,
    {method:body?'POST':'GET',body,headers})
  const preview = async (body:string,mode='merge'):Promise<Preview>=>(await call('preview?mode='+mode,body)).json()
  const apply = (body:string,token:string,mode='merge')=>call('import?mode='+mode,body,{'X-Transfer-Preview':token,'X-Transfer-Confirm':mode})
  return {call,preview,apply,state:()=>store.state(user),save:(site:Site)=>store.save(user,{site,version:store.state(user).version},false),publish:()=>store.save(user,store.state(user),true),db,users}
}

test('administrator access, confirmation and current preview are required for native transfers',async t=>{
  const {call,preview,apply,state}=await setup(t)
  const file=await (await call('json')).text()
  assert.equal((await call('json',null,{role:'editor'})).status,403)
  assert.equal((await call('preview',file,{role:'author'})).status,403)
  for(const path of ['wxr','wxr-preview','pattern']) assert.equal((await call(path)).status,404)
  for(const input of ['<rss/>','{}','{}'+file,'invalid']) assert.equal((await call('preview',input)).status,400)
  const {token}=await preview(file,'replace')
  assert.equal((await call('import?mode=replace',file,{'X-Transfer-Preview':token})).status,409)
  assert.equal((await apply(file,token,'merge')).status,409)
  assert.equal((await apply(file.replace('"site":','"site": '),token,'replace')).status,409)
  assert.equal(state().version,0)
  assert.equal((await apply(file,token,'replace')).status,200)
  assert.equal((await apply(file,token,'replace')).status,409)
  assert.equal(state().version,1)
})

test('a replacement counts removed and overwritten work from every author, but a merge never replaces it',async t=>{
  const {call,preview,apply,state,save,publish}=await setup(t,'studio')
  await publish()
  const copy:{site:Site}=await (await call('json')).json()
  const {site}=state()
  site.pages.push({type:'post',id:'draft-only',title:'Unpublished work',slug:'notes',authorId:'jules',children:[],draft:true})
  site.pages[0].title='Work since publication'
  save(site)
  copy.site.pages[1].title='Different from live'
  const file=JSON.stringify(copy)
  assert.equal((await preview(file)).impact,undefined)
  const replace=await preview(file,'replace')
  assert.ok(replace.impact && replace.impact.bytes>0)
  assert.deepEqual([replace.impact.removed,replace.impact.overwritten,replace.impact.unpublished],[1,2,2])
  const logs:string[]=[]
  t.mock.method(console,'error',(line:string)=>logs.push(line))
  assert.equal((await apply(file,replace.token,'replace')).status,200)
  assert.equal((await apply(file,replace.token,'replace')).status,409)
  const audit=logs.map(line=>JSON.parse(line)).filter(r=>r.operation==='replace draft')
  assert.deepEqual(audit.map(r=>[r.actorId,r.outcome]),[['local','saved'],['local','failed']])
  assert.doesNotMatch(logs.join(' '),/Unpublished work|notes|Different from live|Work since publication|jules/)
})

test('native draft merge and confirmed replacement preserve live content and downgrade missing permissions',async t=>{
  const {call,preview,apply,state,publish,db} = await setup(t,'studio')
  publish()
  const live = db.prepare('SELECT * FROM releases').all()
  const data:{site:Site} = await (await call('json')).json()
  const initial = state()
  data.site.name = 'Restored'
  data.site.settings={...data.site.settings,pageCounts:true,consent:{mode:'advanced',container:'GTM-DEMO1',title:'Cookie choices',notice:'Review our services.',
    categories:[{key:'necessary',label:'Necessary',description:'Remember my choices.',services:[]}]}}
  data.site.pages[1].visibility='password'
  data.site.pages[1].passwordId='missing'
  data.site.pages[2].authorId='unknown'
  data.site.pages.push({type:'page',title:'New',id:'new-page',slug:'new-page',children:[],authorId:'local'})
  const file = JSON.stringify(data)
  const merge = await preview(file)
  assert.equal(merge.added,1,merge.error)
  assert.equal((await apply(file,merge.token,'replace')).status,409)
  assert.equal((await apply(file,merge.token)).status,200)
  assert.equal(state().site.name,initial.site.name)
  const replace = await preview(file,'replace')
  assert.equal(replace.replaced,initial.site.pages.length+1)
  assert.equal(replace.protected,1)
  assert.equal(replace.reassigned,1)
  assert.equal((await apply(file,replace.token,'replace')).status,200)
  const {site,hasRelease} = state()
  assert.equal(hasRelease,true)
  assert.deepEqual(db.prepare('SELECT * FROM releases').all(),live)
  assert.equal(site.name,'Restored')
  assert.equal(site.settings?.pageCounts,undefined)
  assert.equal(site.settings?.consent?.mode,'off')
  assert.equal(site.settings?.consent?.container,undefined)
  assert.equal(site.settings?.consent?.title,'Cookie choices')
  assert.equal(site.pages[1].visibility,'private')
  assert.equal(site.pages[1].draft,true)
  assert.equal(site.pages[2].authorId,'local')
  assert.equal(site.pages[2].draft,true)
})

test('native merge keeps existing parents matched by Plinth ID or slug when adding children',async t=>{
  const {call,preview,apply,state}=await setup(t,'studio')
  const data:{site:Site}=await (await call('json')).json()
  const [projects,studio]=data.site.pages.slice(1,3)
  const ids=[projects.id,studio.id]
  projects.slug='new-projects'
  studio.id='imported-studio'
  data.site.pages.push(...[projects,studio].map((parent,i)=>({
    id:'child-'+i,type:'page',title:'Child '+i,slug:'child-'+i,parentId:parent.id,children:[]
  })))
  const file=JSON.stringify(data)
  const plan=await preview(file)
  assert.equal(plan.added,2,plan.error)
  assert.equal((await apply(file,plan.token)).status,200)
  assert.deepEqual(state().site.pages.slice(-2).map(p=>p.parentId),ids)
})

test('native merge resolves repeated child slugs through their own parents even when children arrive first',async t=>{
  const {preview,apply,state,save}=await setup(t)
  const {site}=state()
  const page=(id:string,slug:string,parentId='')=>({id,slug,parentId,type:'page',title:id,authorId:'local',children:[]})
  site.pages.push(page('about','about'),page('about-team','team','about'),page('jobs','careers'))
  save(site)
  const file=JSON.stringify({format:'plinth-draft',version:1,site:{pages:[
    page('openings','openings','source-jobs-team'),page('people','people','source-about-team'),
    page('source-jobs-team','team','source-jobs'),page('source-about-team','team','source-about'),
    page('source-about','about'),page('source-jobs','careers')
  ]}})
  const plan=await preview(file)
  assert.equal(plan.added,3,plan.error)
  assert.deepEqual(plan.entries.map(p=>p.url),['/careers/team/openings','/about/team/people','/careers/team'])
  assert.equal((await apply(file,plan.token)).status,200)
  assert.deepEqual(state().site.pages.slice(-3).map(p=>p.parentId),['source-jobs-team','about-team','jobs'])
  const again=await preview(file)
  assert.equal(again.skipped,6,again.error)
})

test('invalid draft and a failing SQLite write leave the previous state intact',async t=>{
  const {call,preview,apply,state,db} = await setup(t,'studio')
  const before = state()
  const data:{site:Site} = await (await call('json')).json()
  data.site.pages[1].slug='admin'
  assert.equal((await call('preview?mode=replace',JSON.stringify(data))).status,400)
  const file=await (await call('json')).text()
  const {token} = await preview(file,'replace')
  db.exec("CREATE TRIGGER fail BEFORE UPDATE ON site BEGIN SELECT RAISE(ABORT,'test failure'); END")
  assert.equal((await apply(file,token,'replace')).status,500)
  assert.deepEqual(state(),before)
  assert.equal(db.prepare('SELECT version FROM site').get()!.version,0)
})

test('standalone editor HTML conversion preserves anchors',()=>{
  const blocks=htmlBlocks('<h2 id="intro">Hello</h2><p>Follow <a href="#intro">this</a>!</p>')
  assert.equal(blocks[0].anchor,'intro')
  assert.equal(blocks[1].marks?.[0].href,'#intro')
})

test('JSON merge adds non-conflicting fields, taxonomies and terms while retaining destination definitions',async t=>{
  const target=await setup(t)
  const initial=target.state().site
  initial.types=[{slug:'book',name:'Book',fields:['edition']}]
  initial.taxonomies=[{slug:'genre',name:'Genres',singular:'Genre',types:['book'],hierarchical:true,
    terms:[{slug:'fiction',name:'Fiction'},{slug:'classics',name:'Classics',parent:'fiction'}]}]
  target.save(initial)
  const data:{site:Site}=await (await target.call('json')).json()
  const {site}=data
  site.types![0].fields!.push('number')
  site.types![0].name='Rename attempt'
  site.taxonomies![0].terms[1].name='Replace old term'
  site.taxonomies![0].terms.push({slug:'modern',name:'Modern',parent:'fiction'})
  site.taxonomies![0].types.push('post')
  site.taxonomies!.push({slug:'stage',name:'Stages',singular:'Stage',types:['book'],hierarchical:false,terms:[{slug:'early',name:'Early'}]})
  site.pages.push({id:'another',title:'Another',slug:'another',type:'book',authorId:'local',children:[],terms:{genre:['modern'],stage:['early']}})
  const file=JSON.stringify(data)
  const plan=await target.preview(file)
  assert.equal(plan.added,1,plan.error)
  assert.equal((await target.apply(file,plan.token)).status,200)
  const after=target.state().site
  assert.deepEqual(after.types,[{slug:'book',name:'Book',fields:['edition','number']}])
  assert.equal(after.taxonomies![0].terms[1].name,'Classics')
  assert.deepEqual(after.taxonomies![0].types,['book','post'])
  assert.equal(after.taxonomies![0].terms.at(-1)!.slug,'modern')
  assert.deepEqual(after.pages.at(-1)!.terms,{genre:['modern'],stage:['early']})
  site.taxonomies![0].hierarchical=false
  site.taxonomies![0].terms.forEach(t=>delete t.parent)
  Object.assign(site.pages.at(-1)!,{id:'later',slug:'later'})
  const second=JSON.stringify(data), conflict=await target.preview(second)
  assert.deepEqual(conflict.conflicts,['genre'],conflict.error)
  assert.equal((await target.apply(second,conflict.token)).status,200)
  assert.deepEqual(target.state().site.pages.at(-1)!.terms,{stage:['early']})
  for(const key of ['constructor','__proto__','prototype']) {
    site.taxonomies![0].slug=key
    assert.equal((await target.call('preview',JSON.stringify(data))).status,400)
  }
})
