import test from 'node:test'
import assert from 'node:assert/strict'
import type {Block} from '../../types/blocks.ts'
import {required} from '../helpers/values.ts'
import { block, section, starter } from '../../public/blocks/model.ts'
import { walkBlocks } from '../../public/site/content.ts'
import { commandItems, copyStyles, documentSummary, filterCommands, isLocked,
  layerPathHTML, outlineHTML, pasteCopy, pasteStyles, shortcutHTML } from '../../public/editor/builder-tools.ts'

test('copies preserve content, create fresh IDs every time and detach synced descendants',()=>{
  const original=section('Feature',[
    section('Card',[block('heading',{text:'Rooms',syncKey:'title',marks:[{type:'bold',start:0,end:5}]})],{syncId:'shared'}),
    block('image',{src:'/images/interior.webp',alt:'Inside'})
  ])
  const first=pasteCopy(original), second=pasteCopy(original)
  const ids=[]
  for (const tree of [original,first,second]) {
    ids.push(tree.id)
    walkBlocks(tree,b=>ids.push(b.id))
  }
  assert.equal(new Set(ids).size,ids.length)
  assert.equal(first.children[0].syncId,undefined)
  const heading=(tree:Block)=>required(tree.children?.[0].children?.[0])
  assert.equal(heading(first).syncKey,undefined)
  required(heading(first).marks)[0].end=2
  assert.equal(heading(original).marks?.[0].end,5)
  assert.equal(heading(second).marks?.[0].end,5)
  assert.equal(original.children[0].syncId,'shared')
})

test('copying styles transfers explicit visual and responsive settings without replacing content or visibility',()=>{
  const source=block('heading',{name:'Title',text:'Original',level:1,url:'/original',color:'#111122',size:42,
    padding:[8,12,8,12],mobile:{size:30,padding:[4,4,4,4],hidden:true},locked:true,hidden:true,anchor:'source'})
  const styles=copyStyles(source)
  source.padding[0]=90
  const target=block('heading',{text:'Destination',name:'Destination heading',level:2,url:'/new',anchor:'here',
    marks:[{type:'bold',start:0,end:3}],mobile:{weight:600,hidden:false}})
  const before=structuredClone(target)
  pasteStyles(target,styles)
  assert.deepEqual(target,{...before,color:'#111122',size:42,padding:[8,12,8,12],mobile:{weight:600,hidden:false,size:30,padding:[4,4,4,4]}})
  target.mobile.padding[0]=20
  assert.equal(styles.mobile.padding?.[0],4)
  const gallery=block('gallery',{items:[{src:'/images/coast.webp'}],columns:3,gutter:12,crop:true,
    galleryMode:'rows',tabletColumns:'2',mobileColumns:'1'})
  const destination=block('gallery',{items:[]})
  pasteStyles(destination,copyStyles(gallery))
  assert.deepEqual([destination.galleryMode,destination.tabletColumns,destination.mobileColumns],['rows','2','1'])
  assert.equal(destination.columns,3)
  assert.deepEqual(destination.items,[])
  pasteStyles(target,copyStyles(gallery))
  assert.equal(target.columns,undefined)
})

test('a locked block cannot be moved or removed through its ancestor, siblings remain independent',()=>{
  const child:Block=block('paragraph',{text:'Keep this',locked:true})
  const sibling=block('heading',{text:'Movable'})
  const parent=section('Outer',[section('Inner',[child]),sibling])
  assert.equal(isLocked(parent),true)
  assert.equal(isLocked(child),true)
  assert.equal(isLocked(sibling),false)
  delete child.locked
  assert.equal(isLocked(parent),false)
})

test('outline follows visible heading order, resolves dynamic text, counts captions and excludes structural chrome',()=>{
  const page={title:'The house',excerpt:'A quiet retreat',children:[
    section('Header',[block('heading',{text:'Site heading'})],{kind:'header'}),
    block('post-title',{level:1}),
    section('Body',[
      block('post-excerpt'),block('heading',{text:'Inside',level:3}),block('paragraph',{text:'Day and night.'}),
      block('image',{alt:'Not a caption',caption:'Light'}),
      block('gallery',{items:[{caption:'Sunlight'}]}),
      block('table',{rows:[['Location','Year'],['Rome','2025']]}),
      block('details',{summary:'Where?',text:'Italy.'})
    ]),
    section('Secret',[block('heading',{text:'Invisible'})],{hidden:true}),
    block('nav',{children:[block('link',{text:'Home'})]}),
    section('Footer',[block('heading',{text:'Sign off'})])
  ]}
  const result=documentSummary(page)
  assert.deepEqual(result.headings.map(h=>[h.level,h.text]),[[1,'The house'],[3,'Inside']])
  assert.equal(result.words,17)
  assert.equal(result.characters,89)
  assert.equal(result.blocks,9)
  assert.equal(result.paragraphs,1)
  assert.match(outlineHTML(page),/<dt>Characters<\/dt><dd>89<\/dd>/)
  assert.equal(result.minutes,1)
  assert.match(outlineHTML(page),new RegExp('data-action="select:'+page.children[1].id+'"'))
  assert.equal(documentSummary({children:[block('paragraph',{text:'word '.repeat(201)})]}).minutes,2)
  assert.deepEqual(documentSummary({children:[]}),{headings:[],minutes:0,words:0,characters:0,paragraphs:0,blocks:0})
})

test('outline counts user-perceived characters, panel content, transcript and visible HTML text',()=>{
  const children=[
    block('paragraph',{text:'e\u0301 👪'}),
    block('paragraph',{text:'👩🏿‍💻'}),
    block('accordion',{items:[{title:'Q',text:'A'}]}),
    block('tabs',{items:[{title:'Day',text:'One'}]}),
    block('custom-html',{html:'<p>Two</p><script>hidden</script>'}),
    block('audio',{transcript:'Three',caption:''})
  ]
  const summary=documentSummary({children})
  assert.equal(summary.characters,20)
  assert.equal(summary.words,7)
  assert.equal(summary.paragraphs,2)
  assert.equal(summary.blocks,6)
})

test('the layer path lists ancestors in order, escapes titles and marks the current layer',()=>{
  const item=block('paragraph',{name:'<Body>'})
  const nested=section('Card "A"',[item],{id:'card'})
  const main=section('Hero',[nested],{id:'hero'})
  const html=layerPathHTML('Work & play',[main,nested],item,b=>b.name || '',()=>'/')
  assert.match(html,/data-action="focus-layers".*Work &amp; play.*select:hero.*Hero.*select:card.*Card &quot;A&quot;/)
  assert.match(html,/aria-current="location".*&lt;Body&gt;/)
  assert.ok(!html.includes('select:'+item.id))
  assert.ok(!html.includes('<Body>'))
})

test('outline escapes user text and always uses a supported heading level',()=>{
  const b=block('heading',{text:'<b>hello</b>'})
  Object.assign(b,{level:'" onclick="alert(1)'})
  const html=outlineHTML({title:'<img>',children:[b]},b)
  assert.match(html,/&lt;img&gt;/)
  assert.match(html,/H2/)
  assert.match(html,/&lt;b&gt;hello&lt;\/b&gt;/)
  assert.doesNotMatch(html,/<img>|onclick=/)
})

test('shortcut help separates layer actions from inline typing and filters labels or keys',()=>{
  const all=shortcutHTML(false)
  assert.match(all,/Shift<\/kbd> <kbd>Alt<\/kbd> <kbd>H<\/kbd>/)
  assert.match(all,/Ctrl<\/kbd> <kbd>Shift<\/kbd> <kbd>Alt<\/kbd> <kbd>M<\/kbd>/)
  const links=shortcutHTML(true,'link')
  assert.match(links,/⌘<\/kbd> <kbd>K<\/kbd>/)
  assert.match(links,/Remove link/)
  assert.doesNotMatch(links,/Command palette/)
  assert.match(shortcutHTML(true,'layers option'),/Move up/)
  assert.match(shortcutHTML(false,'Ctrl+Shift+G'),/Ungroup/)
  for (const query of ['⌘+K','⌘K','⌘ + k']) {
    const matches=shortcutHTML(true,query)
    assert.deepEqual([...matches.matchAll(/<dt>([^<]+)<\/dt>/g)].map(match=>match[1]),['Command palette','Link'])
  }
  assert.equal(shortcutHTML(false,'<img>'),'<p role="status">No matching shortcuts.</p>')
})

test('palette routes only available commands, pages, layers and insertions, including case-insensitive multiword search',()=>{
  const site=starter(), page=site.pages[0]
  site.pages[1].trashedAt='2026-01-01'
  const actions=(flags:{canAdmin?:boolean;canReview?:boolean;canUpload?:boolean})=>commandItems({site,page,...flags},b=>b.name || b.type,b=>b.type)
  const restricted=actions({})
  for (const action of ['panel:Media','panel:Plugins','panel:Themes','go:settings','new:page','page:'+site.pages[1].id]) {
    assert.equal(restricted.some(row=>row.action===action),false)
  }
  const admin=actions({canAdmin:true,canReview:true,canUpload:true})
  for (const action of ['panel:Media','panel:Plugins','go:settings','new:page','panel:Outline']) {
    assert.ok(admin.some(row=>row.action===action))
  }
  assert.equal(filterCommands(admin,'  InSert  HeAding ')[0].action,'insert:heading')
  assert.equal(filterCommands(admin,'spaces inspire')[0].action,'select:'+required(page.children[1].children)[0].id)
  assert.equal(filterCommands(admin,'designing-for-light')[0].action,'page:'+required(site.pages.at(-1)).id)
  assert.equal(filterCommands(admin,'keyboard shortcuts')[0].action,'help')
  assert.equal(filterCommands(admin,'nothingmatches').length,0)
})

test('plugin styles copy responsive controls to matching blocks and leave content unchanged',()=>{
  const fields=[{key:'size',responsive:true},{key:'quote',type:'text'}]
  const original=block('plugin-Example',{values:{size:'36',quote:'Original'},mobile:{values:{size:'20'}}})
  const styles=copyStyles(original,fields)
  const result=block('plugin-Example',{values:{quote:'Other'},tablet:{width:75}})
  pasteStyles(result,styles)
  assert.deepEqual(result.values,{size:'36',quote:'Other'})
  assert.deepEqual(result.mobile,{values:{size:'20'}})
  assert.deepEqual(result.tablet,{width:75})
  const unrelated=block('plugin-Other',{values:{quote:'Keep'}})
  pasteStyles(unrelated,styles)
  assert.deepEqual(unrelated.values,{quote:'Keep'})
  assert.equal(unrelated.mobile,undefined)
})
