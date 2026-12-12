import type {TestContext} from 'node:test'
import type {Site,Entry,Publication,User} from '../../server/types.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createAccounts} from '../../server/admin/accounts.ts'
import {createContentStore} from '../../server/content/content-store.ts'
import {compilePublication} from '../../server/content/publication.ts'
import {copy,block} from '../../public/blocks/model.ts'
import {captureSite,draftPayload,editorSnapshots} from '../../public/editor/changes.ts'
import {sharePart,removePattern,syncPatterns,updatePatternDesign} from '../../public/design/patterns.ts'
import {draftSession} from '../../public/editor/collaboration.ts'
import Quote from '../../plugins/Quote.ts'

const admin:User={name:'Admin',role:'administrator',id:'local'}
const extensions={plugins:{Quote},themes:{Forma:''}}
function setup(t:TestContext,compile?:Parameters<typeof createContentStore<Publication>>[3]) {
  const db=new DatabaseSync(':memory:')
  const accounts=createAccounts(db)
  const store=createContentStore(db,accounts,extensions,compile || ((site,mode)=>compilePublication(site,{...extensions,...mode,accounts})))
  t.after(()=>{store.close();db.close()})
  return store
}
function expand(site:Site,count=60) {
  for(let i=0;i<count;i++) site.pages.push({...copy(site.pages[4]),title:'Entry '+i,slug:'entry-'+i})
  return site
}
test('one edited page sends only its changes, shares unchanged snapshots and keeps metadata, ordering and versions intact',t=>{
  const store=setup(t)
  const initial=expand(store.state(admin).site)
  store.save(admin,{version:0,site:initial})
  const base=store.state(admin).site
  const edited=structuredClone(base)
  edited.pages[8].children.push(block('paragraph',{text:'Revised paragraph'}))
  const captured=captureSite(edited,base)
  assert.equal(captured.pages[5],base.pages[5])
  assert.notEqual(captured.pages[8],edited.pages[8])
  const patch=draftPayload(base,captured)
  assert.equal(patch.patch!.entries.length,1)
  assert.ok(JSON.stringify(patch).length<JSON.stringify(captured).length/25)
  store.save(admin,{version:1,...patch})
  assert.throws(()=>store.save(admin,{version:1,...patch}),{status:409})
  const next=store.state(admin).site
  assert.equal(next.pages[8].children.at(-1)!.text,'Revised paragraph')
  const restructured=structuredClone(next)
  restructured.pages.splice(7,1)
  restructured.pages.push({...copy(next.pages[4]),title:'Added',slug:'added'})
  restructured.name='Edited name'
  store.save(admin,{version:2,...draftPayload(next,restructured)})
  assert.equal(store.state(admin).site.name,'Edited name')
  assert.deepEqual(store.state(admin).site.pages.map(p=>p.id),restructured.pages.map(p=>p.id))
})

test('compact changes never bypass role, order or visibility restrictions',t=>{
  const store=setup(t)
  const site=expand(store.state(admin).site)
  store.save(admin,{version:0,site})
  const editor:User={name:'Editor',role:'editor',id:'editor'}
  const author:User={name:'Author',role:'author',id:'contributor'}
  assert.throws(()=>store.save(author,{version:1,patch:{entries:[],order:[site.pages[0].id]}}),{status:403})
  assert.throws(()=>store.save(author,{version:1,patch:{entries:[site.pages[0]],order:[site.pages[0].id]}}),{status:403})
  const visible=store.state(editor).site
  const change={...visible,name:'Forbidden change'}
  assert.throws(()=>store.save(editor,{...draftPayload(visible,change),version:1}),{status:403})
  assert.throws(()=>store.save(admin,{version:1,patch:{entries:[],order:['duplicate','duplicate']}}),{status:400})
  assert.equal(store.state(admin).version,1)
})

test('an overlapping draft wins against an unfinished release and an unchanged page reuses precompressed bytes',async t=>{
  let resolve:()=>void=()=>assert.fail('Missing pending release')
  let pause=false
  const store=setup(t,(site,options)=>{
    const result=compilePublication(site,{...extensions,...options,accounts:{byId:()=>admin}})
    if(pause) return new Promise<Publication>(done=>{resolve=()=>done(result)})
    return result
  })
  const site=store.state(admin).site
  await store.save(admin,{site,version:0},true)
  const home=store.published()!.files.get('/')
  const second=store.state(admin).site
  second.pages[2].title='Studio edits'
  await store.save(admin,{site:second,version:1},true)
  assert.equal(home,store.published()!.files.get('/'))
  const rejected=store.state(admin).site
  rejected.pages[0].title='Stale publication'
  pause=true
  const pending=store.save(admin,{site:rejected,version:2},true)
  assert.equal(store.published()!.files.get('/'),home)
  const saved=store.state(admin).site
  saved.pages[0].title='More recent draft'
  store.save(admin,{site:saved,version:2})
  resolve()
  await assert.rejects(Promise.resolve(pending),{status:409})
  assert.equal(store.state(admin).site.pages[0].title,'More recent draft')
  assert.equal(store.published()!.files.get('/'),home)
  assert.equal(store.state(admin).releases.length,2)
})

test('sharing immutable page trees preserves identifier, metadata, publication and permission checks',async t=>{
  const store=setup(t)
  const site=expand(store.state(admin).site,20)
  const post=site.pages[8]
  const author:User={name:'Author',id:'alice',role:'author'}
  post.children.push(block('paragraph',{text:'Tracked'}))
  store.save(admin,{site,version:0})
  const base=store.state(admin).site
  const duplicate=structuredClone(base.pages[0])
  duplicate.children.push(block('paragraph',{id:post.children.at(-1)!.id,text:'Overlap'}))
  assert.throws(()=>store.save(admin,{version:1,patch:{entries:[duplicate]}}),{status:400})
  const {pages,...metadata}=structuredClone(base)
  metadata.templates=[{type:'template',id:'collection',slug:'archive',enabled:true,title:'Listing',
    children:[block('query-results',{id:post.children.at(-1)!.id})]}]
  assert.throws(()=>store.save(admin,{version:1,patch:{entries:[],metadata}}),{status:400})
  assert.throws(()=>store.save(author,{version:1,patch:{entries:[pages[8]],order:[post.id]}}),{status:403})
  await assert.rejects(async()=>store.save(admin,{version:1,patch:{entries:[]}},true,()=>{throw Error('Session expired')}),/expired/)
  assert.deepEqual(store.state(admin).site,base)
  assert.equal(store.published(),null)
  assert.equal(store.state(admin).releases.length,0)
  await store.save(admin,{version:1,patch:{entries:[]}},true)
  assert.ok(store.state(admin).site.pages.every(p=>p.publishedAt))
  assert.ok(base.pages.every(p=>!p.publishedAt))
  assert.equal(store.state(admin).version,2)
})

test('a failed single-entry URL change cannot modify the earlier public snapshot or stored links',async t=>{
  const store=setup(t)
  const initial=store.state(admin)
  await store.save(admin,initial,true)
  const {site}=store.state(admin)
  const projects=site.pages[1]
  projects.slug='work'
  const input={version:1,pageId:projects.id,patch:{entries:[projects]}}
  const html=()=>store.published()!.files.get('/')!.content.toString()
  assert.match(html(),/href="\/projects"/)
  await assert.rejects(async()=>store.save(admin,structuredClone(input),true,()=>{throw Error('Interrupted')}),/Interrupted/)
  assert.match(html(),/href="\/projects"/)
  assert.equal(store.state(admin).site.pages[1].slug,'projects')
  assert.equal(store.release(admin,1).pages[1].slug,'projects')
  await store.save(admin,input,true)
  assert.match(html(),/href="\/work"/)
  assert.equal(store.release(admin,1).pages[1].slug,'projects')
  assert.equal(store.movedPath('/projects'),'/work')
})

test('editors may keep term filters current in shared designs without changing other settings',async t=>{
  const {renameTerm}=await import('../../public/content/taxonomies.ts')
  const editor:User={name:'Editor',id:'alice',role:'editor'}
  const store=setup(t)
  const {site}=store.state(admin)
  site.taxonomies=[{name:'Cities',singular:'City',slug:'city',types:['post'],hierarchical:false,
    terms:[{slug:'london',name:'London'},{slug:'rome',name:'Rome'}]}]
  site.tags=[{slug:'garden',name:'Garden'}]
  site.patterns=[{id:'shared',name:'London',kind:'pattern',children:[block('posts',{taxonomy:'city',term:'london'})]}]
  site.templates=[{type:'template',id:'collection',slug:'archive',enabled:true,title:'Listing',
    children:[block('query-results'),block('posts',{tag:'garden'})]}]
  store.save(admin,{site,version:0})
  const next=store.state(editor).site
  next.taxonomies![0].terms[0].slug='greater-london'
  renameTerm(next,'city','london','greater-london')
  const altered=structuredClone(next)
  altered.patterns![0].children[0].term='rome'
  assert.throws(()=>store.save(editor,{site:altered,version:1}),{status:403})
  const renamed=structuredClone(next)
  renamed.templates![0].title='Not a term update'
  assert.throws(()=>store.save(editor,{site:renamed,version:1}),{status:403})
  store.save(editor,{site:next,version:1})
  const deletion=store.state(editor).site
  deletion.tags=[]
  renameTerm(deletion,'tags','garden','')
  store.save(editor,{site:deletion,version:2})
  const result=store.state(admin).site
  assert.equal(result.templates![0].children[1].tag,'')
  assert.equal(result.patterns![0].children[0].term,'greater-london')
})

test('incremental entry HTML, query rows, search and archives agree with a fresh complete publication',async t=>{
  const accounts={byId:(id:string)=>({id,name:'Studio'})}
  let incremental:string|null|undefined
  const store=setup(t,(site,mode)=>{
    incremental=mode.bodyEdit
    return compilePublication(site,{...extensions,accounts,...mode})
  })
  const site=expand(store.state(admin).site,32)
  site.settings={postsPerPage:5}
  site.tags=[{slug:'test',name:'Test'}]
  const post=site.pages.at(-1)!
  post.tags=['test']
  post.sticky=true
  const article=site.pages.at(-2)!
  article.children.push(block('post-navigation'))
  site.pages[0].children.push(block('posts',{showExcerpt:true,limit:4}))
  site.pages[1].children.push(block('shortcode',{shortcode:'[posts count="4"]'}))
  await store.save(admin,{site,version:0},true)
  const before=store.published()!
  const update=async(change:(entry:Entry,site:Site)=>void,expected:boolean)=>{
    const {site,version}=store.state(admin)
    const entry=site.pages.at(-1)!
    change(entry,site)
    await store.save(admin,{site,version,pageId:entry.id},true)
    if(expected) assert.equal(incremental,post.id)
    else assert.ok(!incremental)
    const {releases}=store.state(admin)
    const fresh=compilePublication(store.release(admin,releases[0].id),{...extensions,accounts})
    const live=store.published()!
    assert.deepEqual([...live.files.keys()],[...fresh.files.keys()])
    for(const [path,file] of live.files) assert.equal(file.etag,fresh.files.get(path)!.etag,path)
    assert.deepEqual([...live.guarded.keys()],[...fresh.guarded.keys()])
    for(const [path,row] of live.guarded) assert.equal(row.html.etag,fresh.guarded.get(path)!.html.etag,path)
    for(const q of ['amended','visible']) assert.equal(live.search(new URLSearchParams({q})),fresh.search(new URLSearchParams({q})))
    return live
  }
  const amended=await update(entry=>{
    entry.excerpt='Amended front page summary'
    entry.children.push(block('paragraph',{text:'New article text'}))
  },true)
  assert.equal(amended.files.get('/studio'),before.files.get('/studio'))
  assert.equal(amended.files.get('/archive/page/2'),before.files.get('/archive/page/2'))
  for(const url of ['/','/archive','/tag/test','/'+post.slug]) assert.notEqual(amended.files.get(url),before.files.get(url),url)
  await update(entry=>{entry.title='Changed the sort title'},false)
  await update((entry,draft)=>{draft.tags![0].name='Renamed tag'},false)
  await update(entry=>{entry.visibility='private'},false)
  await update(entry=>{entry.children.push(block('paragraph',{text:'Never visible in the public index'}))},true)
  await update(entry=>{entry.visibility='public';entry.slug='moving-article'},false)
  await update(entry=>{entry.trashedAt=new Date().toISOString()},false)
})

test('plugin placements see changed bodies on otherwise untouched entries',async t=>{
  const accounts={byId:(id:string)=>({id,name:'Studio'})}
  const plugins={Quote:{...Quote,afterContent:({site}:{site:Site})=>'<small>'+site.pages.at(-1)!.excerpt+'</small>'}}
  const store=setup(t,(site,mode)=>compilePublication(site,{...extensions,plugins,accounts,...mode}))
  const site=store.state(admin).site
  site.pages.at(-1)!.excerpt='Original byline'
  await store.save(admin,{site,version:0},true)
  const next=store.state(admin).site
  next.pages.at(-1)!.excerpt='Revised byline'
  await store.save(admin,{site:next,version:1,pageId:next.pages.at(-1)!.id},true)
  for(const path of ['/','/studio']) assert.match(store.published()!.files.get(path)!.content.toString(),/Revised byline/)
})


test('list and navigation responses omit working copies and respect account scope',async t=>{
  const store=setup(t),site=expand(store.state(admin).site,18)
  const author:User={name:'Author',id:'writer',role:'author'}
  site.pages.at(-1)!.fields={private_note:'Unshared details'}
  site.settings={discussion:{moderationKeywords:'Internal filter'}}
  site.types=[{name:'Projects',slug:'project',singular:'Project',fields:[]}]
  await store.save(admin,{version:0,site},true)
  const nav=store.state(admin,{view:'navigation'})
  assert.equal(nav.view,'navigation')
  assert.equal(nav.hasRelease,true)
  assert.deepEqual(nav.site.pages,[])
  assert.equal(nav.site.types![0].slug,'project')
  const restricted=store.state(author,{view:'navigation'})
  assert.equal(restricted.site.types,undefined)
  const listing=store.state(admin,{view:'entries'})
  assert.equal(listing.view,'entries')
  assert.equal(listing.site.pages.length,site.pages.length)
  assert.equal(listing.publishedPages.length,site.pages.length)
  assert.equal(listing.cover,site.pages[0].children[1].slides![0])
  assert.doesNotMatch(JSON.stringify(listing),/Unshared details|Internal filter|"children":/)
  assert.equal(store.state(author,{view:'entries'}).site.pages.length,0)
  const complete=store.state(admin)
  assert.equal(complete.version,listing.version)
  assert.equal(complete.site.pages.at(-1)!.fields!.private_note,'Unshared details')
  const malformed={version:1,site}
  Object.assign(malformed,{site:listing.site})
  assert.throws(()=>store.save(admin,malformed),{status:400})
  assert.equal(store.state(admin).version,1)
})

test('editor snapshots isolate undo, redo, multi-page edits and linked design operations',t=>{
  const store=setup(t),site=expand(store.state(admin).site,30),copies=editorSnapshots()
  const original=structuredClone(site),base=copies.capture(site)
  const page=site.pages[0],other=site.pages[4]
  page.title='Updated'
  copies.changed(page)
  const first=copies.capture(site,base)
  other.title='Second change'
  copies.changed(other)
  const second=copies.capture(site,first)
  assert.equal(second.pages[0],first.pages[0])
  assert.equal(second.pages[5],base.pages[5])
  assert.deepEqual(draftPayload(base,second).patch!.entries.map((p:Entry)=>p.title),['Updated','Second change'])
  const undo=copies.restore(first,site)
  assert.equal(undo.pages[0],page)
  assert.notEqual(undo.pages[4],other)
  assert.deepEqual(undo,first)
  const redo=copies.restore(second,undo)
  assert.deepEqual(redo,site)
  const pattern=sharePart(site,page,page.children[0],copies.changed)
  assert.ok(pattern)
  copies.changed(page)
  const shared=copies.capture(site,second)
  assert.deepEqual(shared,site)
  page.children[0].children![0].text='New shared name'
  syncPatterns(site,page,true,copies.changed)
  copies.changed(page)
  const renamed=copies.capture(site,shared)
  assert.deepEqual(renamed,site)
  assert.equal(renamed.pages[5].children[0].children![0].text,'New shared name')
  const change=structuredClone(pattern.children[0])
  change.children![0].text='Shared defaults'
  updatePatternDesign(site,pattern,change,copies.changed)
  const defaults=copies.capture(site,renamed)
  assert.deepEqual(defaults,site)
  removePattern(site,pattern,copies.changed)
  assert.deepEqual(copies.capture(site,defaults),site)
  assert.deepEqual(base,original)
  assert.ok(defaults.pages[5].children[0].syncId)
  assert.ok(!site.pages[5].children[0].syncId)
})

test('remote changes rebase large immutable undo and redo stacks without copying untouched pages',async t=>{
  const store=setup(t),site=expand(store.state(admin).site,30),copies=editorSnapshots()
  const state={site,change:0,saved:0,undo:[] as {site:Site}[],redo:[] as {site:Site}[]}
  const remote=structuredClone(site)
  const session=draftSession({site,user:admin,version:0,capture:copies.capture,read:()=>state,
    request:async()=>({site:remote,version:1,user:admin}),apply:(next:{site:Site})=>{state.site=next.site},busy:()=>false})
  for(let i=0;i<5;i++) {
    site.pages[0].title='Edit '+i
    copies.changed(site.pages[0])
    const snapshot=copies.capture(site,session.base())
    ;(i<3?state.undo:state.redo).push({site:snapshot})
  }
  remote.pages[4].title='Across the studio'
  assert.ok(await session.pull(1))
  for(const [i,entry] of [...state.undo,...state.redo].entries()) {
    assert.equal(entry.site.pages[0].title,'Edit '+i)
    assert.equal(entry.site.pages[4].title,'Across the studio')
    assert.equal(entry.site.pages[17],session.base().pages[17])
  }
  state.site.pages[17].title='In the working draft'
  assert.notEqual(state.undo[0].site.pages[17].title,state.site.pages[17].title)
  assert.notEqual(session.base().pages[17].title,state.site.pages[17].title)
})
