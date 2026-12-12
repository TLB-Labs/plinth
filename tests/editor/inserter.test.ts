import test from 'node:test'
import assert from 'node:assert/strict'
import {block,elements,starter} from '../../public/blocks/model.ts'
import {validScope} from '../../public/design/layouts.ts'
import {validMarks} from '../../public/editor/format.ts'
import {blockChoices,searchBlocks,slashLine,splitParagraph} from '../../public/editor/inserter.ts'

function context() {
  const site=starter()
  return {site,page:site.pages[0],user:{role:'administrator' as const,id:'admin'}}
}

test('every in-scope block appears once and template-only entries follow the current layout',()=>{
  const state=context()
  for (const page of [state.page,...['single-post','search','not-found','query-card'].map(slug=>({type:'template',slug}))]) {
    const keys=blockChoices({...state,page}).map(item=>item.key)
    assert.equal(new Set(keys).size,keys.length)
    assert.deepEqual(keys.sort(),Object.keys(elements).filter(key=>validScope(page,key)).sort())
    if (page.slug==='query-card') {
      for (const key of ['tabs','comments','query-results','playlist','page-break']) assert.ok(!keys.includes(key))
    }
  }
})

test('block choices respect preview, roles and active plugins without creating sample blocks',t=>{
  const state=context()
  elements['plugin-Example']=['Example block','star',()=>assert.fail('Search must not create a block')]
  t.after(()=>delete elements['plugin-Example'])
  const available=()=>blockChoices(state).some(row=>row.key==='plugin-Example')
  assert.equal(available(),false)
  state.site.plugins.push('Example')
  assert.equal(available(),true)
  assert.deepEqual(blockChoices({...state,preview:true}),[])
  assert.deepEqual(blockChoices({...state,user:{role:'subscriber'}}),[])
  assert.deepEqual(blockChoices({...state,user:{role:'editor'},page:{type:'template',slug:'search'}}),[])
  assert.ok(blockChoices({...state,user:{role:'author'}}).length)
})

test('search accepts common terms and multiple words, ranks exact titles and preserves the catalog',()=>{
  const choices=blockChoices(context())
  const first=(query:string)=>searchBlocks(choices,query)[0]?.key
  for (const [query,key] of [['title','heading'],['Text','paragraph'],['PHOTO','image'],['divider','separator'],
    ['numbered list','ordered-list'],['side by side image','media-text'],['qUeRy  LoOp','posts'],
    ['Cover','hero'],['video background','hero'],['featured image background','hero'],['LaTeX','math'],['image','image'],['post title','post-title'],['photo gallery','gallery'],['/cta','button']]) {
    assert.equal(first(query),key,query)
  }
  assert.equal(first('unlikely search phrase'),undefined)
  assert.equal(first('  '),'paragraph')
})

test('slash activation is limited to empty, editable paragraph lines',()=>{
  const p=block('paragraph',{text:'Before\n   \nAfter\n'})
  assert.deepEqual(slashLine(p,8),{start:7,end:10})
  assert.deepEqual(slashLine(p,p.text.length),{start:p.text.length,end:p.text.length})
  for (const offset of [-1,0,3,6,11,14,p.text.length+1]) assert.equal(slashLine(p,offset),undefined)
  assert.equal(slashLine({...p,locked:true},8),undefined)
  assert.equal(slashLine({...p,type:'heading'},8),undefined)
})

test('replacing an empty paragraph keeps its anchor and shared identity without leaking text styles',()=>{
  const p=block('paragraph',{text:'',anchor:'gallery',size:24,syncKey:'child',syncId:'shared'})
  const item=block('image',{src:'/images/coast.webp',alt:'Coast'})
  const parts=splitParagraph(p,slashLine(p,0)!,item)
  assert.deepEqual(parts,[{id:p.id,type:'image',src:'/images/coast.webp',alt:'Coast',anchor:'gallery',syncKey:'child',syncId:'shared'}])
  assert.equal(p.type,'paragraph')
})

test('middle-line insertion clips overlapping formatting on both sides and preserves unique IDs',()=>{
  const p=block('paragraph',{text:'A 🦉\n\nSide B',anchor:'two',syncKey:'key',size:24,marks:[
    {type:'bold',start:0,end:12},{type:'italic',start:2,end:4},{type:'link',start:6,end:12,href:'/work'}
  ]})
  const original=structuredClone(p)
  const [before,item,after]=splitParagraph(p,slashLine(p,5)!,block('separator'))
  assert.deepEqual(p,original)
  assert.equal(item.type,'separator')
  assert.equal(before.id,p.id)
  assert.equal(before.anchor,'two')
  assert.equal(before.text,'A 🦉')
  assert.deepEqual(before.marks,[{type:'bold',start:0,end:4},{type:'italic',start:2,end:4}])
  assert.equal(after.text,'Side B')
  assert.equal(after.anchor,undefined)
  assert.equal(after.syncKey,undefined)
  assert.equal(after.size,24)
  assert.deepEqual(after.marks,[{type:'bold',start:0,end:6},{type:'link',start:0,end:6,href:'/work'}])
  assert.ok(validMarks(before) && validMarks(after))
  assert.equal(new Set([before.id,item.id,after.id]).size,3)
})

test('leading and trailing slash lines leave correctly rebased text without an extra empty block',()=>{
  for (const [text,offset,index] of [['\nWork',0,1],['Work\n',5,0]] as const) {
    const p=block('paragraph',{text,marks:[{type:'link',start:0,end:5,href:'#work'}]})
    const result=splitParagraph(p,slashLine(p,offset)!,block('image'))
    assert.equal(result.length,2)
    assert.equal(result[index].text,'Work')
    assert.equal(result[index].id,p.id)
    assert.deepEqual(result[index].marks,[{type:'link',start:0,end:4,href:'#work'}])
    assert.equal(result[1-index].type,'image')
  }
})
