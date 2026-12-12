import test from 'node:test'
import assert from 'node:assert/strict'
import {mergeInline,mapWritingRange} from '../../public/editor/inline-change.ts'
import {formatRange,updateText,validMarks} from '../../public/editor/format.ts'

import type {TextRun} from '../../types/blocks.ts'

const line=(text:string):TextRun=>({text,type:'paragraph'})
const edit=(base:TextRun,...args:[string]|[number,number,string,string?])=>{
  const block=structuredClone(base)
  if(args.length===1) updateText(block,args[0])
  else formatRange(block,...args)
  return block
}
function compare(base:TextRun,a:TextRun,b:TextRun,result:Omit<TextRun,'type'>|undefined) {
  for(const [x,y] of [[a,b],[b,a]]) {
    const input=structuredClone([base,x,y])
    const combined=mergeInline(base,x,y)
    assert.deepEqual(combined,result)
    if(combined) assert.equal(validMarks({type:base.type,...combined}),true)
    assert.deepEqual([base,x,y],input)
  }
}

test('independent edits in one paragraph combine symmetrically and preserve link, note and crossing ranges',()=>{
  const base=line('Dark red and blue sky.')
  base.marks=[{type:'bold',start:5,end:17},{type:'footnote',start:7,end:8,note:'Paint card.'},
    {type:'link',start:13,end:21,href:'/sky',external:true}]
  const left=edit(base,'Pale pink red and blue sky.')
  const right=edit(base,'Dark red and blue sky today.')
  compare(base,left,right,{text:'Pale pink red and blue sky today.',marks:[
    {type:'bold',start:10,end:22},{type:'footnote',start:12,end:13,note:'Paint card.'},
    {type:'link',start:18,end:26,href:'/sky',external:true}
  ]})
  compare(base,edit(base,0,4,'italic'),edit(base,13,21,'link','/work'),{text:base.text,marks:[
    ...base.marks.slice(0,2),{type:'italic',start:0,end:4},{type:'link',start:13,end:21,href:'/work'}]})
})

test('edits to the same value, ambiguous runs, a shared link or the same grapheme require review',()=>{
  const base=line('Welcome to the studio')
  compare(base,edit(base,'A new studio'),edit(base,'Hello studio'),undefined)
  compare(base,edit(base,'Welcome to our studio'),edit(base,11,14,'bold'),undefined)
  compare(base,edit(base,0,7,'link','/a'),edit(base,0,7,'link','/b'),undefined)
  const run=line('aaaaa')
  compare(run,edit(run,'aaaaaa'),edit(run,'aabaa'),undefined)
  const emoji=line('Hello 👨‍👧')
  compare(emoji,edit(emoji,'Hello 👩‍👧'),edit(emoji,'Hello 👨‍👦'),undefined)
  const accent=line('e\u0301')
  compare(accent,edit(accent,'o\u0301'),edit(accent,'e\u0300'),undefined)
  const shared={...base,syncId:'synced'}
  compare(shared,edit(shared,'Hello to the studio'),edit(shared,'Welcome to the coast'),undefined)
})

test('separate insertions and removals preserve both authors’ intent with styled text',()=>{
  const base=edit(line('Design for the seasons'),0,22,'italic')
  compare(base,edit(base,'✨ Design for the seasons'),edit(base,'Design for the seasons 🌿'),
    {text:'✨ Design for the seasons 🌿',marks:[{type:'italic',start:2,end:24}]})
  compare(base,edit(base,'for the seasons'),edit(base,'Design for the sea'),
    {text:'for the sea',marks:[{type:'italic',start:0,end:11}]})
  const plain=line('été 旅 ✨')
  compare(plain,edit(plain,'un été 旅 ✨'),edit(plain,'été 旅 deux'),{text:'un été 旅 deux'})
  compare(plain,edit(plain,'été 🌊 ✨'),edit(plain,0,3,'bold'),{text:'été 🌊 ✨',marks:[{type:'bold',start:0,end:3}]})
})

test('writing positions rebase across safe changes and pause inside a changed passage',()=>{
  const range={start:5,end:8}
  assert.deepEqual(mapWritingRange('Once red','Always red',range),{start:7,end:10})
  assert.deepEqual(mapWritingRange('Once red','Once red again',range),range)
  assert.deepEqual(mapWritingRange('Once red','Once blue',range),undefined)
  assert.deepEqual(mapWritingRange('Once red','Once red',{start:0,end:3}),{start:0,end:3})
  assert.deepEqual(mapWritingRange('Once red','red',range),{start:0,end:3})
})
