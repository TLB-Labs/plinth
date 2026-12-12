import type {Block} from '../../types/blocks.ts'
import type {User} from '../../types/admin.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createContentStore} from '../../server/content/content-store.ts'
import {validBlock} from '../../public/blocks/blocks.ts'
import {pasteCopy} from '../../public/editor/builder-tools.ts'
import {newLayout} from '../../public/design/layouts.ts'
import {block,copy,images,section,starter} from '../../public/blocks/model.ts'
import {applyTemplate,detachPattern,detachUnmatched,patternCopy,patternFields,savePattern,
  setPatternFields,syncPatterns,updatePatternDesign,validatePatterns} from '../../public/design/patterns.ts'
import {variation,addDesigns} from '../../public/extensions/theme-designs.ts'

function fixture(site=starter()) {
  const [home,other]=site.pages
  const heading:Block=block('heading',{text:'The house',size:42,marks:[{type:'italic',start:4,end:9}]})
  const link=block('button',{text:'Explore',url:'/projects'})
  const image=block('image',{src:images[0],alt:'Coast',caption:'Spring'})
  const root=section('Project',[heading,link,image])
  home.children=[root]
  const pattern=savePattern(site,root,'Card','synced')
  const twin=patternCopy(pattern,true)
  assert.ok(twin.children)
  other.children=[twin]
  setPatternFields(heading,['text'])
  setPatternFields(link,['link'])
  setPatternFields(image,['image'])
  syncPatterns(site,home,true)
  return {site,home,other,pattern,root,twin,heading,link,image}
}

test('local text including marks, link target and media stay separate from synced labels and design',()=>{
  const {site,home,other,pattern,root,twin,heading,link,image}=fixture()
  const original=structuredClone(pattern)
  heading.text='Custom'
  delete heading.marks
  Object.assign(link,{url:'/studio',external:true})
  Object.assign(image,{src:images[1],alt:'Garden',caption:'Summer'})
  assert.deepEqual(syncPatterns(site,home,true),[])
  assert.deepEqual(pattern,original)
  const [title,cta,picture]=twin.children!
  assert.equal(title.text,'The house')
  assert.equal(cta.url,'/projects')
  assert.equal(picture.alt,'Coast')
  title.text='A new house'
  cta.text='Visit'
  picture.photo={fit:'cover',ratio:'4:5'}
  syncPatterns(site,other,true)
  assert.deepEqual(root.children.map(b=>b.text || b.alt),['Custom','Visit','Garden'])
  assert.equal(root.children[0].marks,undefined)
  assert.equal(root.children[1].external,true)
  assert.equal(root.children[2].photo!.ratio,'4:5')
  assert.equal(root.children[2].caption,'Summer')
  assert.equal(pattern.children[0].children![0].text,'The house')
  assert.deepEqual(pattern.children[0].children![0].marks,original.children[0].children![0].marks)
  assert.equal(patternCopy(pattern,true).children![0].text,'The house')
  detachUnmatched(site)
  assert.equal(root.syncId,pattern.id)
  assert.equal(twin.syncId,pattern.id)
})

test('keys preserve overrides and local ids through reorder, added children, duplication and templates',()=>{
  const {site,home,other,pattern,root,twin,heading}=fixture()
  heading.text='Featured story'
  const clone=copy(root)
  clone.children[0].text='A second story'
  home.children.push(clone)
  const template=savePattern(site,home,'Two stories','template')
  const layout=newLayout(site,'front-page','Homepage')
  site.templates=[layout]
  const inLayout=copy(root)
  layout.children.push(inLayout)
  const instances=[root,clone,...template.children,inLayout]
  const ids=instances.map(r=>r.children![0].id)
  const values=instances.map(r=>r.children![0].text)
  assert.ok(twin.children)
  twin.children.push(twin.children.shift()!)
  twin.children.unshift(block('paragraph',{text:'Shared title'}))
  syncPatterns(site,other,true)
  assert.deepEqual(instances.map(r=>r.children!.at(-1)!.text),values)
  assert.deepEqual(instances.map(r=>r.children!.at(-1)!.id),ids)
  const page=site.pages[2]
  assert.ok(applyTemplate(site,page,template.id,true))
  assert.deepEqual(page.children.map(r=>r.children!.at(-1)!.text),values.slice(0,2))
  assert.ok(page.children.every(r=>r.syncId===pattern.id))
  inLayout.gap=61
  syncPatterns(site,layout,true)
  assert.equal(page.children[1].gap,61)
  assert.equal(page.children[1].children!.at(-1)!.text,'A second story')
  assert.equal(patternCopy(pattern,true).children!.at(-1)!.text,'The house')
})

test('the synced root itself can expose fields and unmarking explicitly shares this instance’s value',()=>{
  const site=starter(), [page,other]=site.pages
  const root=block('button',{text:'Contact',url:'/contact'})
  page.children=[root]
  const pattern=savePattern(site,root,'Call to action','synced')
  setPatternFields(root,['text','link'])
  syncPatterns(site,page,true)
  const second=patternCopy(pattern,true)
  other.children=[second]
  root.text='Local'
  root.url='/local'
  root.radius=15
  syncPatterns(site,page,true)
  assert.deepEqual([second.text,second.url,second.radius],['Contact','/contact',15])
  setPatternFields(root,['link'])
  syncPatterns(site,page,true)
  assert.deepEqual([second.text,second.url],['Local','/contact'])
  assert.deepEqual(pattern.children[0].syncFields,['link'])
  assert.deepEqual(patternFields(root),['text','link'])
})

test('an explicit library update applies new defaults only to inheriting fields and keeps local IDs',()=>{
  const {site,home,pattern,root,twin,heading,link}=fixture()
  heading.text='Local example'
  link.url='/custom'
  assert.ok(twin.children)
  const prior=[heading.id,twin.children[0].id]
  const next=structuredClone(pattern.children[0])
  assert.ok(next.children)
  next.children[0].text='The forest'
  next.children[0].size=56
  next.children[1].url='/studio'
  next.children[2].alt='View from the coast'
  next.children.reverse()
  updatePatternDesign(site,pattern,next)
  assert.equal(root.children[2].text,'Local example')
  assert.equal(root.children[2].size,56)
  assert.equal(root.children[1].url,'/custom')
  assert.equal(root.children[0].alt,'View from the coast')
  assert.equal(twin.children[2].text,'The forest')
  assert.equal(twin.children[1].url,'/studio')
  assert.deepEqual([root.children[2].id,twin.children[2].id],prior)
  assert.equal(patternCopy(pattern,true).children![2].text,'The forest')
  assert.deepEqual(syncPatterns(site,home,true),[])
  detachUnmatched(site)
  assert.equal(root.syncId,pattern.id)
})

test('detaching, clipboard copies and theme imports preserve resolved values without orphaned overrides',()=>{
  const {site,root,pattern}=fixture()
  root.children[0].text='Local example'
  const layout=newLayout(site,'front-page','Home')
  layout.children.push(copy(root))
  site.templates=[layout]
  const themes={Forma:readFileSync(new URL('../../themes/Forma.css',import.meta.url),'utf8')}
  const pkg=variation(site,themes,{title:'Test Studio',templates:true,patterns:true})
  assert.ok(pkg.templates && pkg.patterns)
  const target=addDesigns(starter(),pkg,new Set([pkg.templates[0].id,pkg.patterns[0].id]))
  detachUnmatched(target)
  assert.ok(target.templates && target.patterns)
  const imported=target.templates[0].children.at(-1)
  assert.ok(imported?.children)
  assert.equal(imported.syncId,target.patterns[0].id)
  assert.notEqual(imported.syncId,pattern.id)
  assert.equal(imported.children[0].syncKey,root.children[0].syncKey)
  assert.equal(imported.children[0].text,'Local example')
  imported.gap=31
  syncPatterns(target,target.templates[0],true)
  assert.equal(target.patterns[0].children[0].children![0].text,'The house')
  const single=addDesigns(starter(),pkg,new Set([pkg.templates[0].id]))
  for(const local of [single.templates![0].children.at(-1)!,pasteCopy(root),detachPattern(copy(root))]) {
    assert.ok(local.children)
    assert.equal(local.syncId,undefined)
    assert.equal(local.children[0].syncKey,undefined)
    assert.equal(local.children[0].syncFields,undefined)
    assert.equal(local.children[0].text,'Local example')
  }
})

test('invalid or tampered field declarations cannot grant a design override',()=>{
  const {site,root,heading,pattern}=fixture()
  const check=(ok:unknown,message:string)=>{if(!ok) throw Error(message)}
  for(const invalid of ['text',[],['text','text'],['link'],['size'],['__proto__'],['text','link','image']]) {
    Object.assign(heading,{syncFields:invalid})
    assert.throws(()=>validatePatterns(site,()=>{},check),/Invalid pattern content field/)
  }
  delete heading.syncFields
  detachUnmatched(site)
  assert.equal(root.syncId,undefined)
  assert.deepEqual(pattern.children[0].children![0].syncFields,['text'])
})

test('restricted writers can save local content without the library, other edits detach safely',async t=>{
  const admin:User={id:'local',name:'Admin',role:'administrator'}, editor:User={name:'Editor',id:'ed',role:'editor'}, author:User={name:'Author',id:'author',role:'author'}
  const db=new DatabaseSync(':memory:')
  const store=createContentStore(db,{byId:id=>[admin,editor,author].find(u=>u.id===id)},
    {themes:{Forma:''},plugins:{Quote:{}},validateBlock:validBlock},()=>({}))
  t.after(()=>{store.close();db.close()})
  const state=(user:User)=>structuredClone(store.state(user))
  const first=state(admin)
  const {site,pattern}=fixture(first.site)
  const post=site.pages.find(p=>p.type==='post')
  assert.ok(post)
  post.authorId=author.id
  post.children=[patternCopy(pattern,true)]
  await store.save(admin,first,true)
  const writer=state(author)
  assert.equal(writer.site.patterns,undefined)
  const local=writer.site.pages[0].children[0]
  local.children![0].text='Author story'
  syncPatterns(writer.site,writer.site.pages[0],false)
  store.save(author,writer)
  const review=state(editor)
  const page=review.site.pages.find(p=>p.id===post.id)
  assert.ok(page)
  assert.equal(page.children[0].syncId,pattern.id)
  page.children[0].children![1].url='/studio'
  syncPatterns(review.site,page,false)
  store.save(editor,review)
  const next=state(admin)
  const linked=next.site.pages.find(p=>p.id===post.id)!.children[0]
  assert.ok(linked.children)
  assert.equal(linked.syncId,pattern.id)
  assert.equal(linked.children[0].text,'Author story')
  assert.equal(linked.children[1].url,'/studio')
  assert.deepEqual(next.site.patterns![0],pattern)
  const unsafe=state(editor)
  unsafe.site.patterns![0].children[0].children![0].syncFields=['text','link']
  assert.throws(()=>store.save(editor,unsafe))
  const changed=state(author)
  changed.site.pages[0].children[0].gap=50
  store.save(author,changed)
  assert.equal(state(author).site.pages[0].children[0].syncId,undefined)
  assert.deepEqual(state(admin).site.patterns![0],pattern)
})
