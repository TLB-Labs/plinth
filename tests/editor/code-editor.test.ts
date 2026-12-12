import assert from 'node:assert/strict'
import test from 'node:test'
import {elements,starter} from '../../public/blocks/model.ts'
import {sourceBlocks} from '../../server/content/block-source.ts'
import {layerIndex,parseSource} from '../../public/editor/code-editor.ts'

test('the code editor locates a selected layer across formatting changes and handles deleted IDs',()=>{
  const page=starter().pages[0]
  const id=page.children[1].id
  for(const space of [0,2,4]) {
    const source=JSON.stringify(page.children,null,space)
    const index=layerIndex(source,id)
    assert.ok(index>0)
    assert.ok(source.slice(index).startsWith('"id"'))
    assert.ok(source.slice(index,index+55).includes(id))
    assert.equal(layerIndex(source,''),0)
    assert.equal(layerIndex(source,'removed'),-1)
    assert.deepEqual(parseSource(source),page.children)
  }
  assert.throws(()=>parseSource('[{]'),SyntaxError)
  assert.throws(()=>parseSource('{"children":[]}'),/array of blocks/)
})

test('every built-in block and layout preset round trips through the native source format',()=>{
  for(const [key,[,,make]] of Object.entries(elements)) {
    const blocks=[make()]
    const source=JSON.stringify(blocks,null,2)
    assert.equal(JSON.stringify(sourceBlocks(parseSource(source),blocks),null,2),source,key)
  }
})

test('source checks preserve real linked and protected blocks, including nested content and ordering',()=>{
  const original=starter().pages[0].children
  original[1].syncId='hero'
  original[2].contentOnly=true
  const edited=structuredClone(original)
  assert.deepEqual(sourceBlocks(edited,original),original)
  edited[1].children![0].text='Another heading'
  assert.throws(()=>sourceBlocks(edited,original),/linked layers/)
  assert.throws(()=>sourceBlocks(original.toReversed(),original),/linked layers/)
  const malformed=JSON.parse('[{"type":"paragraph","text":"Hi","__proto__":{"x":true}}]') as unknown
  assert.throws(()=>sourceBlocks(malformed,[]),/Unsafe key/)
})
