import type {Site} from '../../types/content.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {starter,block} from '../../public/blocks/model.ts'
import {newLayout} from '../../public/design/layouts.ts'
import {validate} from '../../server/content/content-store.ts'
import {savePattern,patternCopy,sharePart,setPatternFields,removePattern} from '../../public/design/patterns.ts'
import {patternRows,matchesPattern,portablePattern,importPattern} from '../../public/design/pattern-browser.ts'
import {previewRenderer} from '../../public/design/template-preview.ts'
import Quote from '../../plugins/Quote.ts'

const validateSite=(site:Site)=>validate(site,{themes:{Forma:''},plugins:{Quote}})
function fixture() {
  const site=starter()
  const [home,work]=site.pages
  const hero=home.children[1]
  site.templates=[newLayout(site,'single-post','Stories')]
  const header=sharePart(site,home,home.children[0])
  const footer=sharePart(site,home,home.children.at(-1)!)
  setPatternFields(hero.children![0],['text'])
  const design=savePattern(site,hero,'Café stories','synced')
  const local=patternCopy(design,true)
  local.children![0].text='Custom title'
  work.children.splice(1,0,patternCopy(design,true),local)
  const layout=savePattern(site,home,'Landing page','template')
  savePattern(site,hero,'Independent','pattern')
  return {site,home,work,header,footer,design,local,layout}
}

test('usage links select the exact repeated instance on entries and templates and skip the trash',()=>{
  const {site,work,local,layout}=fixture()
  site.pages[2].trashedAt='2025-01-01'
  const [header,footer,hero,saved,independent]=patternRows(site)
  assert.equal(header.part,'header')
  assert.equal(footer.part,'footer')
  assert.equal(header.uses.length,site.pages.length+1)
  assert.equal(header.uses.find(row=>row.type==='Site template')!.href,
    '/admin?template='+site.templates![0].id+'&block='+site.templates![0].children[0].id)
  assert.equal(hero.uses.length,4)
  assert.equal(hero.uses[2].position,2)
  assert.equal(hero.uses[2].href,'/admin?page='+work.id+'&block='+local.id)
  assert.equal(hero.uses.at(-1)!.href,'/admin?pattern='+layout.id)
  assert.equal(saved.part,'')
  assert.equal(independent.uses.length,0)
  assert.equal(matchesPattern(hero,'CAFE projects','synced'),true)
  assert.equal(matchesPattern(header,'stories','header'),true)
  assert.equal(matchesPattern(footer,'','header'),false)
  assert.equal(matchesPattern(independent,'','unused'),false)
  assert.equal(matchesPattern(saved,'landing','template'),true)
})

test('saved pattern previews use the actual design in isolation from an active site template',()=>{
  const {site}=fixture()
  const front=newLayout(site,'front-page','Homepage')
  front.children.unshift(block('paragraph',{text:'Outer template'}))
  site.templates!.push(front)
  const [header,footer,hero]=patternRows(site)
  const preview=previewRenderer({site,themes:{Forma:'.site{--paper:#abcdef}'}})
  const render=(row:typeof header)=>{const result=preview(row);assert.ok(result);return result}
  assert.match(render(header).body,/class="node brand"/)
  assert.match(render(footer).body,/hello@forma.studio/)
  assert.match(render(hero).body,/Spaces that/)
  assert.doesNotMatch(render(hero).body,/Outer template|hello@forma.studio|Custom title/)
  assert.match(render(hero).head,/--paper:#abcdef/)
})

test('round trips start independent groups with fresh IDs and intact override options',()=>{
  const {site,design}=fixture()
  const before=structuredClone(site)
  const data=portablePattern(design)
  assert.doesNotMatch(JSON.stringify(data),/"(id|syncId|syncKey)":/)
  data.children[0].syncId=design.id
  data.children[0].children![0].syncKey='incoming-key'
  const next=importPattern(site,JSON.stringify(data))
  const added=next.patterns!.at(-1)
  assert.ok(added)
  assert.equal(added.name,'Café stories 2')
  assert.equal(added.kind,'synced')
  assert.notEqual(added.id,design.id)
  assert.deepEqual(added.children[0].children![0].syncFields,['text'])
  assert.notEqual(added.children[0].children![0].syncKey,'incoming-key')
  assert.equal(added.children[0].syncId,undefined)
  assert.equal(patternCopy(added,true).syncId,added.id)
  assert.equal(matchesPattern(patternRows(next).at(-1)!,'','unused'),true)
  assert.deepEqual(site,before)
  validateSite(next)
})

test('portable page layouts do not attach to destination menus, patterns or query cards',()=>{
  const {site,layout,design,local}=fixture()
  layout.children[0].children![1].menuId='original'
  layout.children.push(block('posts',{cardId:'source-card'}))
  const next=importPattern(site,JSON.stringify(portablePattern(layout)))
  const added=next.patterns!.at(-1)
  assert.ok(added)
  assert.equal(added.kind,'template')
  assert.doesNotMatch(JSON.stringify(added),/"(syncFields|syncId|syncKey|menuId|cardId)":/)
  assert.ok(layout.children.some(b=>b.syncId===design.id))
  removePattern(next,design)
  const preserved=next.pages[1].children.find(b=>b.id===local.id)
  assert.ok(preserved?.children)
  assert.equal(preserved.children[0].text,'Custom title')
  assert.equal(preserved.syncId,undefined)
  assert.equal(next.patterns!.find(p=>p.id===layout.id)!.children[1].syncId,undefined)
  validateSite(next)
})

test('bad files and invalid fields fail without changing the site, unsupported blocks fail regular draft validation',()=>{
  const {site,design}=fixture()
  const before=structuredClone(site)
  const source=portablePattern(design)
  const invalid=[{},null,{...source,version:2},{...source,kind:'other'},{...source,children:[]},
    {...source,children:[null]},{...source,children:[{type:'paragraph',syncFields:['image']}]},
    {...source,children:[{type:'section',children:{}}]}]
  for(const file of ['not JSON','{"__proto__":{}}',...invalid.map(v=>JSON.stringify(v))]) {
    assert.throws(()=>importPattern(site,file),/valid Plinth pattern/)
  }
  const bad=importPattern(site,JSON.stringify({...source,children:[{type:'missing-block'}]}))
  assert.throws(()=>validateSite(bad),/installed block/)
  assert.deepEqual(site,before)
})
