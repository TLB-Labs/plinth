import assert from 'node:assert/strict'
import test from 'node:test'
import {pluginRows,publicEntries,validFieldValue,type Entry,type PluginField,type Site} from 'plinth-cms'
import {indexPublication} from '../../public/site/content.ts'

function article(title:string,props:Partial<Entry>={}):Entry {
  return {id:title,title,type:'post',slug:title,children:[],categories:['readings'],authorId:'owner',
    fields:{visits:'12',other:'unrequested',_hidden:'secret',prototype:'secret',constructor:'secret'},...props}
}

test('publicEntries projects named public fields on both the editor and indexed release paths',()=>{
  const site:Site={theme:'Forma',plugins:[],name:'Reading room',categories:[
    {name:'Events',slug:'events'},{name:'Readings',slug:'readings',parent:'events'}],
    pages:[article('z'),article('a'),article('unrelated',{categories:[]}),article('secret',{visibility:'private'}),
      article('locked',{visibility:'password'}),article('waiting',{pending:true}),article('draft',{draft:true}),
      article('later',{publishAt:'2999-01-01'}),article('removed',{trashedAt:'2020-01-01'}),article('branch',{type:'page'})]}
  for(const indexed of [false,true]) {
    if(indexed) indexPublication(site)
    const rows=[...publicEntries(site,{category:'events',sort:'title',fields:['visits','_hidden','prototype','constructor','toString','missing']})]
    assert.deepEqual(rows,[{id:'a',title:'a',fields:{visits:'12'}},{id:'z',title:'z',fields:{visits:'12'}}])
    assert.deepEqual([...publicEntries(site,{type:'page'})],[{id:'branch',title:'branch',fields:{}}])
    assert.equal([...publicEntries(site)].length,3)
    assert.equal([...publicEntries(site,{category:'other'})].length,0)
    rows[0].fields.visits='99'
    assert.equal(site.pages[1].fields?.visits,'12')
  }
})

test('chart rows and numeric checks are available from the package entry point',()=>{
  const rows:PluginField={type:'rows',key:'points',label:'Readings',columns:[
    {type:'text',key:'name',label:'Name'},{type:'decimal',key:'visits',label:'Visitors'}]}
  const data=[{name:'A',visits:'-5.2'}]
  assert.deepEqual(pluginRows(rows,JSON.stringify(data)),data)
  assert.equal(pluginRows(rows,JSON.stringify([{...data[0],extra:'hidden'}])),undefined)
  assert.equal(validFieldValue({type:'decimal'},'12kg'),false)
  assert.equal(validFieldValue({type:'number',min:1,max:10},'3'),true)
})
