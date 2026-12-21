import assert from 'node:assert/strict'
import test from 'node:test'
import {block,starter} from '../../public/blocks/model.ts'
import {documentHTML,renderPage} from '../../public/site/render.ts'
import {officialPlugins,validatePackage,validatePluginBlock} from '../../public/extensions/extensions.ts'
import {pluginControl,pluginRows,validFieldValue} from '../../public/extensions/plugin-fields.ts'
import {plugins} from '../../server/extensions/installed.ts'
import type {PluginField} from '../../types/extensions.ts'

test('included blocks start inactive and use valid, editable defaults',()=>{
  const site=starter()
  for(const key of officialPlugins) {
    const plugin=plugins[key]
    assert.ok(plugin?.render,key)
    assert.equal(site.plugins.includes(key),false,key)
    const fields=plugin.fields||[]
    assert.equal(new Set(fields.map(f=>f.key)).size,fields.length)
    for(const field of fields) {
      assert.ok(validFieldValue(field,field.default??''),key+'.'+field.key)
      if(field.visibleWhen) assert.ok(fields.some(parent=>parent.key===field.visibleWhen?.key))
    }
  }
})

test('repeating controls validate every cell, cap rows and stay out of portable packages',()=>{
  const field:PluginField={type:'rows',label:'Rates',key:'rates',min:1,max:2,columns:[
    {key:'name',type:'text',label:'Name'},{key:'value',type:'decimal',label:'Value',min:-2,max:10}
  ]}
  const row={name:'First',value:'-1.75'}
  const values=JSON.stringify([row])
  assert.deepEqual(pluginRows(field,values),[row])
  validatePluginBlock([field],{values:{rates:values}})
  for(const data of ['broken','[]','{}','[null]','[[]]',JSON.stringify([row,row,row]),
    JSON.stringify([{...row,extra:'no'}]),JSON.stringify([{name:'no value'}]),
    ...['1e8','NaN','0x2','','10.1','-3',true,2].map(value=>JSON.stringify([{...row,value}]))]) {
    assert.throws(()=>validatePluginBlock([field],{values:{rates:data}}),/Rates/)
  }
  assert.throws(()=>validatePackage({kind:'plugin',id:'Rates',title:'Rates',version:'1.0.0',
    block:{fields:[field],view:{tag:'p',text:'Rates'}}}))
})

test('unknown controls never accept text and portable packages exclude module-only controls',()=>{
  // @ts-expect-error Simulate a misspelled field from untyped JavaScript.
  assert.equal(validFieldValue({type:'nmber'},'12'),false)
  // @ts-expect-error Unknown types cannot fall through to the text input renderer.
  assert.throws(()=>pluginControl({key:'size',label:'Size',type:'nmber'},'12',String))
  for(const type of ['nmber','rows','image','model','decimal']) {
    const fields=[{key:'rate',label:'Rate',type,default:'12'}]
    assert.throws(()=>validatePackage({kind:'plugin',id:'Rates',title:'Rates',version:'1.0.0',
      block:{fields,view:{tag:'p',text:'{{rate}}'}}}),{status:400})
  }
})

test('image controls point only to local library images',()=>{
  for(const value of ['','/images/starter.webp','/uploads/my-photo.jpg']) assert.ok(validFieldValue({type:'image'},value))
  for(const value of ['//remote.test/plan.png','/uploads/../plan.jpg','/uploads/file.pdf','/uploads/x.png?remote','javascript:1'])
    assert.equal(validFieldValue({type:'image'},value),false)
})

test('model fields allow only the local GLB library',()=>{
  assert.ok(validFieldValue({type:'model'},'/uploads/first-1.glb'))
  for(const path of ['/images/plan.glb','/uploads/a.gltf','/uploads/a.glb#external','https://example.test/scene.glb'])
    assert.equal(validFieldValue({type:'model'},path),false)
})

test('block styles appear once per render and only with enabled, visible content',()=>{
  const site=starter(),page=site.pages[0]
  const plugins={Widget:{css:'.widget{display:grid}',render:()=>'<span class="widget">Ready</span>',mount(){}}}
  page.children=[block('plugin-Widget'),block('plugin-Widget')]
  assert.doesNotMatch(renderPage(site,page,plugins),/widget|data-plinth-mount/)
  site.plugins=['Widget']
  for(const edit of [true,false]) {
    const html=renderPage(site,page,plugins,edit)
    assert.equal(html.split(plugins.Widget.css).length,2)
    assert.equal(html.split('data-plinth-mount').length,edit?1:3)
  }
  for(const item of page.children) item.hidden=true
  assert.doesNotMatch(renderPage(site,page,plugins),/widget|data-plinth-mount/)
})

test('full documents link visible plugin styles once and keep local rules in the head',()=>{
  const site=starter(),page=site.pages[0]
  const plugins={
    Card:{css:'.card{color:red}',render:()=>'<div class="card">Card</div>'},
    Plan:{css:'.plan{background:url("../local.png")}',render:()=>'<div class="plan">Plan</div>'},
    Empty:{css:'.empty{}',render:()=>''}
  }
  site.plugins=Object.keys(plugins)
  site.assetRoot='/_plinth/version'
  page.children=[block('plugin-Card',{mobile:{width:50}}),block('plugin-Card'),block('plugin-Plan'),block('plugin-Empty')]
  const [head,body]=documentHTML(site,page,plugins,'').split('</head>')
  assert.equal(head.split('href="/_plinth/version/plugins/Card.css"').length,2)
  assert.doesNotMatch(head,/\.card\{|Empty\.css|Plan\.css/)
  assert.match(head,/\.plan\{background:url\("\.\.\/local.png"\)\}/)
  assert.match(head,/@container/)
  assert.doesNotMatch(body,/<style|\.css"/)
  delete site.assetRoot
  assert.match(documentHTML(site,page,plugins,''),/<style>\.card\{color:red\}/)
  site.assetRoot='/_plinth/version'
  for(const item of page.children) item.hidden=true
  assert.doesNotMatch(documentHTML(site,page,plugins,''),/plugins\/Card\.css|\.plan\{/)
})
