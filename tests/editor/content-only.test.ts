import test from 'node:test'
import assert from 'node:assert/strict'
import {validate} from '../../server/content/content-store.ts'
import {block,section,elements,starter,images} from '../../public/blocks/model.ts'
import {escape,mediaURL,renderPage} from '../../public/site/render.ts'
import {blockInspector,applyBlockMedia} from '../../public/blocks/blocks.ts'
import {protectedSection,layerIssue} from '../../public/editor/selection.ts'
import {copyStyles,pasteCopy,pasteStyles} from '../../public/editor/builder-tools.ts'
import {mediaPlan} from '../../public/editor/drop-media.ts'
import {listContentFields,updateListContent} from '../../public/editor/format.ts'
import {patternCopy,savePattern,setPatternFields,syncPatterns} from '../../public/design/patterns.ts'

import type {Block,Section} from '../../types/blocks.ts'
import {required} from '../helpers/values.ts'

const extensions={themes:{Forma:''},plugins:{Quote:{}},accounts:{byId:()=>({name:'Local'})}}
function fixture() {
  const site=starter(),page=site.pages[0]
  const heading=block('heading',{text:'Welcome',level:2,size:40,mobile:{size:27}})
  const image=block('image',{src:images[0],alt:'Ocean'})
  const child=section('Column',[heading,image])
  const container:Section=section('Banner',[child],{contentOnly:true})
  const other=block('paragraph',{text:'Outside'})
  page.children=[container,other]
  return {site,page,container,child,heading,image,other}
}

test('content-only is an optional section setting that leaves public output and copied styles unchanged',()=>{
  const {site,page,container,heading,child}=fixture()
  validate(site,extensions)
  const published=renderPage(site,page,{})
  assert.equal(pasteCopy(container).contentOnly,true)
  pasteStyles(child,copyStyles(container))
  assert.equal(child.contentOnly,undefined)
  delete container.contentOnly
  assert.equal(renderPage(site,page,{}),published)
  for (const [item,value] of [[container,'true'],[container,null],[container,1],[heading,true],[page,true]] as const) {
    Object.assign(item,{contentOnly:value})
    assert.throws(()=>validate(site,extensions),/Invalid content-only section/)
    Reflect.deleteProperty(item,'contentOnly')
  }
  child.contentOnly=false
  validate(site,extensions)
})

test('protected sections prevent all structural changes inside, preserving independent movement locks',()=>{
  const {page,container,child,heading,image,other}=fixture()
  const nested={page,parent:child,items:[heading,image],chain:[child,container],canAdmin:true}
  const root={page,parent:page,items:[container],chain:[],canAdmin:true}
  for (const action of ['move','up','down','remove','duplicate','wrap','unwrap']) assert.match(layerIssue(action,nested),/Edit design/)
  assert.match(layerIssue('move',{...root,items:[other]},{parent:child,chain:nested.chain}),/Edit design/)
  assert.match(layerIssue('unwrap',root),/Edit design/)
  for (const action of ['move','down','duplicate','remove']) assert.equal(layerIssue(action,root),'')
  heading.locked=true
  assert.match(layerIssue('remove',root),/Unlock/)
  child.contentOnly=true
  assert.equal(protectedSection(heading,nested.chain),container)
  assert.equal(protectedSection(child,[container]),container)
  delete container.contentOnly
  assert.equal(protectedSection(heading,nested.chain),child)
  delete child.contentOnly
  assert.equal(protectedSection(heading,nested.chain),undefined)
  assert.match(layerIssue('move',nested),/Unlock/)
})

test('file drops can replace an existing unbound picture without adding siblings or changing the gallery layout',()=>{
  const {page,container,child,image}=fixture()
  const state={page,canUpload:true},chain=[child,container]
  assert.equal(mediaPlan(state,image,chain,1,.5)?.action,'replace')
  assert.equal(mediaPlan(state,image,chain,2,.5),undefined)
  assert.equal(mediaPlan(state,image,chain,1,.1),undefined)
  assert.equal(mediaPlan(state,image,chain,1),undefined)
  assert.equal(mediaPlan(state,container,[],1,.5),undefined)
  assert.equal(mediaPlan(state,container,[],1,.9)?.action,'bottom')
  assert.equal(mediaPlan(state,block('gallery'),chain,1,.5),undefined)
  image.bindings={src:'featuredImage'}
  assert.equal(mediaPlan(state,image,chain,1,.5),undefined)
})

test('protected block fields retain editing and media replacement while hiding layout controls',()=>{
  const inspect=(b:Block)=>blockInspector(b,{escape,mediaURL,group:(_,html)=>html,field:(_,html)=>html,icon:()=>'',contentOnly:true})
  const gallery=elements.gallery[2]()
  assert.ok(gallery.items)
  gallery.items[0].photo={focus:[20,75],fit:'contain'}
  const html=inspect(gallery)
  assert.match(html,/data-block-action="pick:0"/)
  assert.match(html,/galleryAlt:0/)
  assert.match(html,/galleryCaption:0/)
  assert.match(html,/data-photo-field="action"/)
  assert.doesNotMatch(html,/galleryMode|data-photo-map|data-photo-axis|removePhoto|addMedia|earlier:|data-photo-field="fit"/)
  applyBlockMedia(gallery,{kind:'image',src:images[2],alt:'Outdoor'},0,()=>{})
  assert.deepEqual(gallery.items[0].photo,{focus:[20,75],fit:'contain'})
  assert.equal(gallery.items[0].alt,'Outdoor')
  for (const type of ['spacer','separator','list','ordered-list']) assert.equal(inspect(elements[type][2]()),'')
  assert.match(inspect(elements.table[2]()),/data-block-field="cell:0:0"/)
  for (const type of ['table','media-text','social-icons','icon','tabs','accordion','playlist','video']) {
    assert.doesNotMatch(inspect(elements[type][2]()),/striped|mediaRight|glyph:|addItem|removeItem|removeRow|rowAbove|columnBefore|columnAlign|footerRow|fixedLayout|earlier:|preload"|showLabels|addMedia/)
  }
})

test('list content inputs keep the row count, indentation and existing links while escaping text',()=>{
  const list=block('ordered-list',{text:'A\n  Link\n<last>',marks:[{type:'link',href:'/path',start:4,end:8}]})
  const fields=listContentFields(list,escape)
  assert.match(fields,/&lt;last&gt;/)
  assert.equal(fields.match(/data-list-row/g)?.length,3)
  updateListContent(list,1,'Read\nmore')
  assert.equal(list.text,'A\n  Read\u2028more\n<last>')
  assert.deepEqual(list.marks,[{type:'link',href:'/path',start:4,end:13}])
})

test('sync carries the design setting to replicas and preserves local overrides on lock and unlock',()=>{
  const {site,page,container,heading}=fixture()
  setPatternFields(heading,['text'])
  const pattern=savePattern(site,container,'Shared banner','synced')
  const copy=patternCopy(pattern,true)
  site.pages[1].children.push(copy)
  const local=required(copy.children?.[0].children?.[0])
  local.text='My own headline'
  syncPatterns(site,site.pages[1],false)
  assert.equal(copy.syncId,pattern.id)
  assert.equal(heading.text,'Welcome')
  delete container.contentOnly
  syncPatterns(site,page,true)
  assert.equal(copy.contentOnly,undefined)
  container.contentOnly=true
  syncPatterns(site,page,true)
  assert.equal(copy.contentOnly,true)
  assert.equal(copy.children?.[0].children?.[0].text,'My own headline')
  assert.equal(copy.children?.[0].children?.[0].id,local.id)
  validate(site,extensions)
})
