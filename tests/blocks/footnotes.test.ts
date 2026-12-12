import test from 'node:test'
import assert from 'node:assert/strict'
import {validate} from '../../server/content/content-store.ts'
import {validBlock} from '../../public/blocks/blocks.ts'
import {block,copy,elements,newPage,section,starter} from '../../public/blocks/model.ts'
import {renderPage} from '../../public/site/render.ts'
import {formatRange,updateText,validMarks} from '../../public/editor/format.ts'
import {notesIn,placeFootnotes,setFootnote} from '../../public/blocks/footnotes.ts'
import {inlinePaste,joinTextBlocks,splitTextBlock} from '../../public/editor/writing.ts'
import {newLayout} from '../../public/design/layouts.ts'
import {patternCopy,savePattern,setPatternFields,syncPatterns} from '../../public/design/patterns.ts'
import {splitEntry} from '../../public/blocks/story.ts'
import Quote from '../../plugins/Quote.ts'

const extensions={plugins:{Quote},themes:{Forma:''},validateBlock:validBlock}
const display=()=>elements.footnotes[2]()
function passage(text:string,note:string) {
  const b=block('paragraph',{text})
  setFootnote(b,text.length,note)
  return b
}
function checkedLinks(html:string,count:number) {
  const ids=Array.from(html.matchAll(/ id="([^"]+)"/g),m=>m[1])
  const links=Array.from(html.matchAll(/ href="#(plinth-fn-[^"]+)"/g),m=>m[1])
  assert.equal(ids.length,new Set(ids).size)
  assert.equal(links.length,2*count)
  assert.equal(new Set(links).size,2*count)
  for (const id of links) assert.ok(ids.includes(id),id)
  assert.equal(html.match(/role="doc-noteref"/g)?.length || 0,count)
  assert.equal(html.match(/role="doc-backlink"/g)?.length || 0,count)
}

test('footnotes follow rendered order, avoid nested links and keep authored content escaped',()=>{
  const site=starter(), page=site.pages[0]
  const a=passage('Light moves','Last'), b=passage('Water','Second')
  formatRange(a,0,a.text.length,'link','/studio')
  setFootnote(a,5,'One <script>alert(1)</script>','/projects')
  const hidden={...passage('Hidden','Never included'),hidden:true}
  const list=block('ordered-list',{text:'First\n  Nested'})
  setFootnote(list,list.text.length,'Child')
  page.children=[display(),section('Essay',[b,a,hidden,list]),display()]
  const html=renderPage(site,page,{})
  checkedLinks(html,4)
  assert.ok(html.indexOf('Second')<html.indexOf('One &lt;script&gt;'))
  assert.ok(html.indexOf('Last')<html.indexOf('Child'))
  assert.match(html,/<a href="\/studio">Light<\/a><sup class="note-ref">/)
  assert.match(html,/<\/sup><a href="\/studio"> moves<\/a>/)
  assert.match(html,/<a href="\/projects">Source<\/a>/)
  assert.match(html,/<ol><li>Nested<sup/)
  assert.doesNotMatch(html,/Never included|<script>|data-footnote|data-note=/)
  assert.equal(html.match(/role="doc-endnotes"/g)?.length,1)
  page.children[1].children=[a,b]
  const reordered=renderPage(site,page,{})
  assert.ok(reordered.indexOf('Last')<reordered.indexOf('Second'))
  setFootnote(a,5)
  const removed=renderPage(site,page,{})
  checkedLinks(removed,2)
  assert.match(removed,/aria-label="Footnote 1"/)
  assert.doesNotMatch(removed,/One &lt;/)
})

test('editing, splitting, joining, and replacing a range keep notes attached to one character',()=>{
  const b=passage('A🌿','Leaf')
  setFootnote(b,1,'Letter')
  formatRange(b,0,b.text.length,'bold')
  formatRange(b,0,b.text.length,'clear')
  assert.equal(notesIn(b).length,2)
  updateText(b,'A🌿!',{start:3,end:3})
  assert.deepEqual(notesIn(b).map(m=>m.end),[1,3])
  const split=splitTextBlock(b,{start:1,end:1})
  assert.ok(split)
  const [first,second]=split
  assert.equal(notesIn(first)[0].note,'Letter')
  assert.equal(notesIn(second)[0].end,2)
  const merged=joinTextBlocks(first,second)
  assert.ok(merged && validMarks(merged))
  assert.deepEqual(notesIn(merged),notesIn(b))
  const replaced=inlinePaste(b,{start:0,end:1},[{text:'Instead'}])
  assert.deepEqual(notesIn(replaced).map(m=>[m.note,m.end]),[['Leaf',9]])
  updateText(b,'A!',{start:3,end:3})
  assert.deepEqual(notesIn(b).map(m=>m.note),['Letter'])
  updateText(b,'!',{start:0,end:1})
  assert.equal(b.marks,undefined)
})

test('split entries and repeated template and query-card output each have local targets',()=>{
  const site=starter(), page=site.pages[0]
  const template=newLayout(site,'front-page','Home layout')
  template.children=[passage('Layout','Layout source'),block('post-content'),display()]
  const card=newLayout(site,'query-card','Card')
  card.children=[passage('Card','Card source'),display()]
  site.templates=[template,card]
  site.pages.push(newPage('Another','another',[],'post'))
  page.children=[section('Body',[passage('First','First source'),block('page-break'),passage('Second','Second source'),
    block('posts',{cardId:card.id}),display()])]
  validate(site,extensions)
  const [first,second]=splitEntry(page).map(p=>renderPage(site,p,{}))
  checkedLinks(first,2)
  checkedLinks(second,4)
  assert.match(first,/First source/)
  assert.doesNotMatch(first,/Second source/)
  assert.doesNotMatch(second,/First source/)
  assert.equal(second.match(/Card source/g)?.length,2)
  assert.equal(second.match(/aria-label="Footnote 1"/g)?.length,4)
})

test('explicit removal suppresses the list without losing notes or leaving dangling anchors',()=>{
  const site=starter(), page=site.pages[0]
  page.children=[passage('Text','Kept')]
  page.footnotesHidden=true
  const removed=renderPage(site,page,{})
  checkedLinks(removed,0)
  assert.match(removed,/class="note-ref"/)
  assert.doesNotMatch(removed,/Kept|doc-endnotes/)
  const footer=section('Footer',[],{kind:'footer'})
  page.children.push(footer)
  placeFootnotes(page,display())
  assert.equal(page.footnotesHidden,undefined)
  assert.equal(page.children.at(-1),footer)
  const restored=renderPage(site,page,{})
  checkedLinks(restored,1)
  assert.match(restored,/Kept/)
  page.children[1].hidden=true
  checkedLinks(renderPage(site,page,{}),0)
  page.children=[display()]
  assert.equal(renderPage(site,page,{}),'')
  assert.match(renderPage(site,page,{},true),/choose Footnote/)
})

test('synced text overrides, copies and dynamic fallbacks do not expose unrelated notes',()=>{
  const site=starter(), [home,other]=site.pages
  const original=passage('Shared text','Default source')
  home.children=[original]
  const pattern=savePattern(site,original,'Callout','synced')
  setPatternFields(original,['text'])
  syncPatterns(site,home,true)
  const instance=patternCopy(pattern,true)
  other.children=[instance]
  setFootnote(instance,instance.text!.length,'Local source')
  syncPatterns(site,other,true)
  assert.match(renderPage(site,home,{}),/Default source/)
  assert.doesNotMatch(renderPage(site,home,{}),/Local source/)
  other.children.push(copy(instance))
  checkedLinks(renderPage(site,other,{}),2)
  instance.bindings={text:'title'}
  other.children=[instance,display()]
  assert.doesNotMatch(renderPage(site,other,{}),/Local source|note-ref/)
  instance.bindings={text:'field:missing'}
  checkedLinks(renderPage(site,other,{}),1)
})

test('invalid marks, unsafe destinations and non-boolean suppression are rejected',()=>{
  const site=starter(), page=site.pages[0]
  const b=passage('Text','A note')
  page.children=[b,display()]
  validate(site,extensions)
  const mark=b.marks![0]
  for (const extra of [{end:3},{start:1},{note:'   '},{note:'x'.repeat(4097)},{url:8},{url:'javascript:alert(1)'}]) {
    Object.assign(b,{marks:[{...mark,...extra}]})
    assert.throws(()=>validate(site,extensions),/Invalid/)
  }
  assert.doesNotMatch(renderPage(site,page,{}),/javascript:|alert\(1\)/)
  b.marks=[mark,mark]
  assert.equal(validMarks(b),false)
  b.marks=[mark]
  Object.assign(page,{footnotesHidden:'false'})
  assert.throws(()=>validate(site,extensions),/footnote visibility/)
})
