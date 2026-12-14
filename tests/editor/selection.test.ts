import type {Block,Section} from '../../types/blocks.ts'
import type {Entry} from '../../types/content.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {block,section,starter} from '../../public/blocks/model.ts'
import {arrangeLayers,layerIssue,nestingTarget,pickSiblings} from '../../public/editor/selection.ts'
import {patternCopy,savePattern,syncPatterns} from '../../public/design/patterns.ts'
import {walkBlocks} from '../../public/site/content.ts'

const line=(text:string)=>block('paragraph',{text})
function fixture() {
  const rows=['A','B','C','D','E'].map(line)
  const parent=section('Row',rows,{layoutMode:'row',gap:11})
  const page:Entry={id:'page',title:'Page',slug:'page',type:'page',children:[parent]}
  const state=(...items:Block[])=>({page,parent,items,canAdmin:true,chain:[parent]})
  return {rows:[...rows],parent,page,state}
}
const order=(parent:Section)=>parent.children.map(b=>b.text || b.name).join('')

test('keyboard nesting keeps siblings in order, respects design and navigation boundaries and exits after the parent',()=>{
  const {rows:[a,b,c],state,parent,page}=fixture()
  const target=section('Container',[])
  parent.children=[target,a,b,c]
  const picked=state(a,c)
  const into=nestingTarget('indent',picked,{})
  assert.ok(into)
  target.contentOnly=true
  assert.match(layerIssue('indent',picked,into),/Edit design/)
  delete target.contentOnly
  target.syncId='linked'
  assert.match(layerIssue('indent',picked,into),/linked pattern/)
  delete target.syncId
  a.locked=true
  assert.match(layerIssue('indent',picked,into),/Unlock/)
  delete a.locked
  assert.equal(layerIssue('indent',picked,into),'')
  arrangeLayers('indent',picked,into)
  assert.deepEqual(target.children,[a,c])
  const nested={...picked,parent:target,chain:[target,parent]}
  const out=nestingTarget('outdent',nested,{})
  assert.equal(layerIssue('outdent',nested,out),'')
  arrangeLayers('outdent',nested,out)
  assert.deepEqual(parent.children,[target,a,c,b])
  assert.equal(nestingTarget('outdent',{...picked,items:[parent],parent:page,chain:[]},{}),undefined)
  const nav=block('nav',{children:[],menuId:'main'})
  parent.children=[nav,a]
  const one=state(a)
  assert.match(layerIssue('indent',one,nestingTarget('indent',one,{})),/Only links/)
  assert.equal(nestingTarget('indent',one,{menus:[{id:'main',name:'Menu',items:[]}]}),undefined)
})

test('toggle and range selections follow document order and stay within one parent',()=>{
  const {rows}=fixture(), [a,b,c,d,e]=rows
  const add=pickSiblings(rows,[d],b,d,false)
  assert.deepEqual(add,{items:[b,d],active:b,anchor:b})
  const through=pickSiblings(rows,add.items,e,add.anchor,true)
  assert.ok(through)
  assert.deepEqual(through.items,[b,c,d,e])
  const reverse=pickSiblings(rows,through.items,a,through.anchor,true)
  assert.deepEqual(reverse,{items:[a,b],active:a,anchor:b})
  assert.deepEqual(pickSiblings(rows,[a,b],a,b,false)?.items,[b])
  assert.deepEqual(pickSiblings(rows,[b],b,b,false)?.items,[])
  assert.equal(pickSiblings(rows,[line('Other parent')],b,b,false),undefined)
  assert.equal(pickSiblings(rows,[a],line('Other parent'),a,true),undefined)
})

test('nonadjacent wrapping and unwrapping preserve children, identity and unrelated siblings',()=>{
  const {rows:[a,b,c,d,e],parent,state}=fixture()
  const chosen=state(b,d)
  assert.equal(layerIssue('wrap',chosen),'')
  const [group]=arrangeLayers('wrap',chosen)
  assert.deepEqual(parent.children,[a,group,c,e])
  assert.deepEqual(group.children,[b,d])
  assert.deepEqual(group.padding,[0,0,0,0])
  assert.equal(group.layoutMode,'row')
  assert.equal(group.gap,11)
  assert.equal(layerIssue('unwrap',state(group)),'')
  assert.deepEqual(arrangeLayers('unwrap',state(group)),[b,d])
  assert.deepEqual(parent.children,[a,b,d,c,e])
  assert.equal(parent.children[2],d)
})

test('movement advances each run by one, preserves order and identifies both boundaries',()=>{
  const {rows:[a,b,c,d,e],parent,state}=fixture()
  assert.ok(layerIssue('up',state(a,b)))
  assert.ok(layerIssue('down',state(d,e)))
  const picked=state(a,c,d)
  assert.equal(layerIssue('up',picked),'')
  arrangeLayers('up',picked)
  assert.equal(order(parent),'ACDBE')
  assert.ok(layerIssue('up',picked))
  arrangeLayers('down',picked)
  assert.equal(order(parent),'BACDE')
  const left=arrangeLayers('remove',state(a,c,d))
  assert.equal(order(parent),'BE')
  assert.deepEqual(left,[e])
  assert.deepEqual(arrangeLayers('remove',state(b,e)),[parent])
})

test('drag handles same-list offsets, nesting and protecting cycles and linked boundaries',()=>{
  const {page,parent,rows:[a,b,c,d,e],state}=fixture()
  const picked=state(a,c)
  const after={parent,chain:[parent],pos:'bottom',target:d}
  assert.equal(layerIssue('move',picked,after),'')
  arrangeLayers('move',picked,after)
  assert.deepEqual(parent.children,[b,d,a,c,e])
  assert.ok(layerIssue('move',picked,{parent:a,chain:[a,parent]}))
  const dest=section('Other',[line('X')])
  page.children.push(dest)
  const inside={parent:dest,chain:[dest],pos:'in',target:dest}
  dest.syncId='linked'
  assert.match(layerIssue('move',picked,inside),/linked pattern/)
  delete dest.syncId
  assert.equal(layerIssue('move',picked,inside),'')
  arrangeLayers('move',picked,inside)
  assert.equal(order(parent),'BDE')
  assert.equal(order(dest),'XAC')
  assert.equal(dest.children[1],a)
})

test('locks protect entire operations and nested template slots cannot be removed or duplicated',()=>{
  const {page,parent,rows:[a,b],state}=fixture()
  const nested=section('Template region',[block('post-content',{locked:true})])
  parent.children.push(nested)
  const picked=state(a,nested)
  for (const action of ['wrap','move','remove','up','down']) assert.match(layerIssue(action,picked),/Unlock/)
  assert.match(layerIssue('unwrap',state(nested)),/Unlock/)
  assert.equal(layerIssue('duplicate',picked),'')
  page.type='template'
  delete nested.children[0].locked
  for (const type of ['post-content','query-results']) {
    nested.children[0].type=type
    for (const action of ['duplicate','remove']) assert.match(layerIssue(action,picked),/template/)
  }
  b.kind='footer'
  assert.match(layerIssue('wrap',state(a,b)),/headers and footers/)
  assert.match(layerIssue('wrap',{...state(a,b),items:[a,line('Elsewhere')]}),/same parent/)
  assert.match(layerIssue('wrap',{...state(a,nested),chain:Array(30).fill(parent)}),/deeply/)
})

test('groups inside synced patterns retain instance identities and duplicates receive independent keys',()=>{
  const site=starter(), [page,other]=site.pages
  const {parent,rows:[a,b]}=fixture()
  page.children=[parent]
  const pattern=savePattern(site,parent,'Linked','synced')
  assert.ok(pattern)
  const linked=patternCopy(pattern,true)
  assert.ok(linked.children)
  other.children=[linked]
  const previous=linked.children.slice(0,2).map((b:Block)=>b.id)
  const state={page,parent,items:[a,b],chain:[parent],canAdmin:true}
  assert.match(layerIssue('wrap',{...state,canAdmin:false}),/Detach/)
  assert.match(layerIssue('unwrap',{...state,parent:page,items:[parent],chain:[]}),/Detach/)
  const [group]=arrangeLayers('wrap',state)
  syncPatterns(site,page,true)
  assert.deepEqual(linked.children[0].children!.map((b:Block)=>b.id),previous)
  group.anchor='original'
  const [fresh]=arrangeLayers('duplicate',{...state,items:[group]})
  assert.equal(fresh.anchor,undefined)
  syncPatterns(site,page,true)
  assert.notEqual(group.syncKey,fresh.syncKey)
  assert.notEqual(group.children![0].syncKey,fresh.children![0].syncKey)
  assert.deepEqual(linked.children[0].children!.map((b:Block)=>b.id),previous)
  const [instance]=arrangeLayers('duplicate',{...state,parent:page,items:[parent],chain:[]})
  assert.equal(instance.syncId,parent.syncId)
  assert.equal(instance.children![0].syncKey,group.syncKey)
  const ids:string[]=[]
  for (const tree of [page,other,pattern]) walkBlocks(tree,b=>ids.push(b.id))
  assert.equal(new Set(ids).size,ids.length)
})
