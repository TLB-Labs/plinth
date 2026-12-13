import assert from 'node:assert/strict'
import test from 'node:test'
import {blockInspector,renderBlock,validBlock} from '../../public/blocks/blocks.ts'
import {block} from '../../public/blocks/model.ts'
import {escape,mediaURL,safeURL} from '../../public/site/render.ts'

const options={escape,mediaURL,safeURL}
test('list tracking is optional, boolean and available on both existing list types',()=>{
  for(const type of ['list','ordered-list']) {
    const list=block(type,{text:'First\n  Second',start:5})
    const plain=renderBlock(list,options)
    assert.equal(plain,type==='list'?'<ul><li>First<ul><li>Second</li></ul></li></ul>':
      '<ol start="5"><li>First<ol><li>Second</li></ol></li></ol>')
    assert.equal(renderBlock({...list,checklist:false},options),plain)
    assert.equal(validBlock({...list,checklist:true},mediaURL),true)
    assert.equal(validBlock({...list,checklist:'true'},mediaURL),false)
    const inspector=blockInspector({...list,checklist:true},{escape,mediaURL,group:(_,body)=>body,field:(_,body)=>body,icon:()=>''})
    assert.match(inspector,/data-block-field="checklist" checked/)
  }
})

test('checklists preserve ordered sublists, breaks, safe links and inline editing',()=>{
  const list=block('ordered-list',{start:5,text:'First\n  Guide\n\nLast\u2028step <&>',checklist:true,
    marks:[{type:'bold',start:0,end:5},{type:'link',start:8,end:13,href:'/guide'}]})
  const html=renderBlock(list,options)!
  assert.match(html,/<ol start="5"><li><label class="checklist-item">/)
  assert.match(html,/<strong>First<\/strong><\/span><\/label><ol><li><div class="checklist-item">/)
  assert.match(html,/aria-label="Guide"><span><a href="\/guide">Guide<\/a>/)
  assert.match(html,/Last<br>step &lt;&amp;&gt;/)
  assert.equal(html.match(/data-task/g)?.length,3)
  assert.match(html,/class="checklist-tools" hidden/)
  assert.match(html,/<progress aria-label="Checklist progress"/)
  assert.doesNotMatch(html,/data-block-text|contenteditable|localStorage/)
  const edit=renderBlock(list,{...options,edit:true})!
  assert.equal(edit.match(/data-task disabled/g)?.length,3)
  assert.equal(edit.match(/data-block-text="item:\d"/g)?.length,4)
  assert.doesNotMatch(edit,/data-remember|<button|<progress/)
})
