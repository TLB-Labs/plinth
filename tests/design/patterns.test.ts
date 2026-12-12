import type {Entry,Site} from '../../types/content.ts'
import type {User} from '../../types/admin.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createContentStore } from '../../server/content/content-store.ts'
import { validBlock } from '../../public/blocks/blocks.ts'
import { starter, block, copy } from '../../public/blocks/model.ts'
import { walkBlocks } from '../../public/site/content.ts'
import { renderPage } from '../../public/site/render.ts'
import { newLayout } from '../../public/design/layouts.ts'
import { applyTemplate, detachUnmatched, patternCopy, removePattern, savePattern, sharePart,
  syncPatterns, templateSelect, validatePatterns } from '../../public/design/patterns.ts'

function uniqueIds(site:Site) {
  const ids=[]
  for (const tree of [...site.pages,...(site.patterns || [])]) {
    ids.push(tree.id)
    walkBlocks(tree,b=>ids.push(b.id))
  }
  assert.equal(new Set(ids).size,ids.length)
}

test('saving and inserting independent patterns never changes their source or creates implicit links',()=>{
  const site=starter(), page=site.pages[0], hero=page.children[1]
  const before=structuredClone(hero)
  const pattern=savePattern(site,hero,'Cover','pattern')
  const first=patternCopy(pattern,true), second=patternCopy(pattern,true)
  page.children.push(first,second)
  assert.ok(first.children && second.children && before.children)
  first.children[0].text='A new story'
  syncPatterns(site,page,true)
  assert.deepEqual(hero,before)
  assert.equal(second.children[0].text,before.children[0].text)
  assert.equal(pattern.children[0].children![0].text,before.children[0].text)
  assert.equal(first.syncId,undefined)
  uniqueIds(site)
})

test('linked edits propagate across pages, same-page duplicates and templates while surviving reordering',()=>{
  const site=starter(), [home,page]=site.pages
  const root=home.children[1]
  const pattern=savePattern(site,root,'Linked cover','synced')
  const second=patternCopy(pattern,true)
  page.children.push(second)
  const duplicate=copy(second)
  page.children.push(duplicate)
  const template=savePattern(site,page,'Project','template')
  assert.ok(root.children && second.children && duplicate.children)
  const ids=root.children.map(b=>b.id), rootId=root.id, canonicalId=pattern.children[0].id
  const move=second.children.shift()!
  second.children.push(move)
  second.children[0].text='By the sea'
  second.children.unshift(block('heading',{text:'A first line'}))
  assert.deepEqual(syncPatterns(site,page,true),[duplicate.id])
  assert.equal(root.id,rootId)
  assert.equal(pattern.children[0].id,canonicalId)
  assert.deepEqual(root.children.slice(1).map(b=>b.id),[ids[1],ids[2],ids[0]])
  assert.equal(root.children[1].text,'By the sea')
  assert.equal(duplicate.children[1].text,'By the sea')
  assert.equal(template.children.at(-1)!.children![1].text,'By the sea')
  assert.deepEqual(syncPatterns(site,page,true),[])
  const previous=structuredClone(site)
  second.children.push(copy(second.children[1]))
  syncPatterns(site,page,true)
  assert.equal(new Set(root.children.map(b=>b.syncKey)).size,root.children.length)
  assert.equal(previous.pages[0].children[1].children!.length,4)
  uniqueIds(site)
})

test('editing a linked instance without admin access detaches that copy and leaves shared definitions intact',()=>{
  const site=starter(), [home,page]=site.pages
  const hero=home.children[1], pattern=savePattern(site,hero,'Shared','synced')
  const before=structuredClone(pattern)
  const linked=patternCopy(pattern,true)
  page.children.push(linked)
  assert.ok(linked.children && hero.children)
  linked.children[0].text='Author edit'
  syncPatterns(site,page,false)
  assert.equal(linked.syncId,undefined)
  assert.equal(linked.children[0].syncKey,undefined)
  assert.deepEqual(pattern,before)
  assert.notEqual(hero.children[0].text,'Author edit')
  assert.equal(patternCopy(pattern,false).syncId,undefined)
  const stale=patternCopy(pattern,true)
  assert.ok(stale.children)
  stale.children[1].text='Older revision'
  page.children.push(stale)
  detachUnmatched(site)
  assert.equal(stale.syncId,undefined)
  assert.equal(stale.children[1].text,'Older revision')
  assert.equal(hero.syncId,pattern.id)
  const detached=structuredClone(page)
  detached.children=[patternCopy(pattern,true)]
  detachUnmatched({pages:[detached]})
  assert.equal(detached.children[0].syncId,undefined)
})

test('site-wide header and footer changes preserve other content, fill missing parts and skip trash',()=>{
  const site=starter(),[home,page,missing,trash]=site.pages
  trash.trashedAt=new Date().toISOString()
  missing.children=missing.children.slice(1,-1)
  const oldPage=structuredClone(page), oldTrash=structuredClone(trash)
  for (const root of [home.children[0],home.children.at(-1)!]) {
    const pattern=sharePart(site,home,root)
    assert.ok(pattern && root.children)
    const find=(p:Entry)=>p.children.find(b=>b.syncId===pattern.id)
    root.children[0].text='Shared brand'
    syncPatterns(site,home,true)
    assert.equal(find(page)!.children![0].text,'Shared brand')
    assert.equal(find(missing)!.children![0].text,'Shared brand')
    assert.equal(find(trash),undefined)
  }
  assert.equal(page.children[0].id,oldPage.children[0].id)
  assert.equal(page.children.at(-1)!.id,oldPage.children.at(-1)!.id)
  assert.deepEqual(page.children.slice(1,-1),oldPage.children.slice(1,-1))
  assert.deepEqual(trash,oldTrash)
  uniqueIds(site)
})

test('site-wide parts update full layouts and leave query cards untouched',()=>{
  const site=starter(),[home,page]=site.pages
  page.slug='query-card'
  const card=newLayout(site,'query-card','Story card')
  const layout=newLayout(site,'single-post','Story')
  site.templates=[card,layout]
  const before=structuredClone(card)
  for(const root of [home.children[0],home.children.at(-1)!]) {
    const updated:string[]=[]
    const pattern=sharePart(site,home,root,tree=>updated.push(tree.id))
    assert.ok(pattern)
    assert.deepEqual(updated,[...site.pages.slice(1),layout].map(item=>item.id))
    assert.ok(layout.children.some(b=>b.syncId===pattern.id))
    assert.deepEqual(card,before)
  }
})

test('deleting a synced definition preserves all visible content and detaches its template copies',()=>{
  const site=starter(),home=site.pages[0]
  const pattern=sharePart(site,home,home.children[0])
  const template=savePattern(site,home,'Home','template')
  const before=site.pages.map(page=>renderPage(site,page,{}))
  assert.ok(pattern)
  removePattern(site,pattern)
  assert.deepEqual(site.pages.map(page=>renderPage(site,page,{})),before)
  for (const tree of [...site.pages,template]) walkBlocks(tree,b=>{
    assert.equal(b.syncId,undefined)
    assert.equal(b.syncKey,undefined)
  })
  assert.deepEqual(site.patterns,[template])
})

test('starter and saved templates replace only the layout, retain metadata and allocate independent block IDs',()=>{
  const site=starter(), [home,page]=site.pages
  const shared=sharePart(site,home,home.children[0])
  assert.ok(shared)
  const saved=savePattern(site,home,'<Studio>','template')
  assert.match(templateSelect(site,saved.id),/ selected>&lt;Studio&gt;/)
  const {children,...metadata}=structuredClone(page)
  for (const key of ['starter-landing','starter-portfolio','starter-article','starter-enquiries',saved.id]) {
    assert.equal(applyTemplate(site,page,key,true),true)
    const {children:next,...current}=page
    assert.deepEqual(current,metadata)
    assert.equal(next[0].syncId,shared.id)
    assert.ok(renderPage(site,page,{}))
    uniqueIds(site)
  }
  applyTemplate(site,page,saved.id,false)
  assert.equal(page.children[0].syncId,undefined)
  const old=structuredClone(page)
  assert.equal(applyTemplate(site,page,'does-not-exist',true),false)
  assert.deepEqual(page,old)
})

test('legacy sites need no migration and malformed pattern data is rejected',()=>{
  const site=starter()
  const validate=()=>validatePatterns(site,(pattern,depth)=>{
    assert.equal(depth,0)
    assert.ok(pattern.children.length)
  },(ok,message)=>{if (!ok) throw Error(message)})
  validate()
  const pattern=savePattern(site,site.pages[0].children[0],'Site header','synced')
  validate()
  for (const malformed of [null,{},[{...pattern,id:'starter-other'}],[{...pattern,name:''}],[{...pattern,children:[]}],[{...pattern,kind:'unknown'}]]) {
    Object.assign(site,{patterns:malformed})
    assert.throws(validate,/Invalid pattern/)
  }
  site.patterns=[pattern]
  site.pages[0].children[0].syncId='<injected>'
  assert.throws(validate,/Invalid synced pattern link/)
})

test('the store guards the library and keeps page-only releases independent of unpublished changes',async t=>{
  const admin:User={id:'local',name:'Admin',role:'administrator'}, editor:User={name:'Editor',id:'e',role:'editor'}, author:User={name:'Author',id:'a',role:'author'}
  const db=new DatabaseSync(':memory:')
  const store=createContentStore(db,{byId:id=>[admin,editor,author].find(u=>u.id===id)},
    {themes:{Forma:''},plugins:{Quote:{}},validateBlock:validBlock},()=>({}))
  t.after(()=>{store.close();db.close()})
  const state=(user:User)=>structuredClone(store.state(user))
  const initial=state(admin)
  const [home,projects]=initial.site.pages
  const post=initial.site.pages.find(p=>p.type==='post')
  assert.ok(post)
  post.authorId=author.id
  const shared=sharePart(initial.site,home,home.children[0])
  assert.ok(shared)
  await store.save(admin,initial,true)
  const unauthorized=state(editor)
  unauthorized.site.patterns![0].name='Renamed'
  assert.throws(()=>store.save(editor,unauthorized),{status:403})
  const restricted=state(author)
  assert.equal(restricted.site.patterns,undefined)
  assert.equal(restricted.site.pages.length,1)
  restricted.site.pages[0].children[0].children![0].text='My post'
  store.save(author,restricted)
  const work=state(admin)
  assert.equal(work.site.pages.find(p=>p.id===post.id)!.children[0].syncId,undefined)
  assert.equal(work.site.pages[0].children[0].children![0].text,'Forma')
  work.site.pages[0].children[0].children![0].text='New studio'
  syncPatterns(work.site,work.site.pages[0],true)
  const release=await store.save(admin,{...work,pageId:projects.id},true)
  const published=store.release(admin,release.releases[0].id)
  assert.equal(published.pages[0].children[0].children![0].text,'Forma')
  assert.equal(published.pages[1].children[0].children![0].text,'New studio')
  assert.equal(published.pages[1].children[0].syncId,undefined)
  for (const page of state(admin).site.pages.slice(0,2)) assert.equal(page.children[0].syncId,shared.id)
  const malformed=state(admin)
  malformed.site.patterns![0].children[0].id=home.id
  assert.throws(()=>store.save(admin,malformed),/identifiers must be unique/)
})
