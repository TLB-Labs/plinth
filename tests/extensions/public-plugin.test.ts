import assert from 'node:assert/strict'
import test from 'node:test'
import {imageAttrs,pluginRows,publicEntries,record,RouteError,validFieldValue,walkBlocks,type Entry,type PluginField,type Site} from 'plinth-cms'
import {block} from '../../public/blocks/model.ts'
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

test('project plugins can opt into public permalinks and dates and use shared tree and image helpers',()=>{
  const publishedAt='2026-02-20T10:00:00.000Z'
  const site:Site={theme:'Forma',plugins:[],name:'Reading room',settings:{permalink:'/notes/:year/:slug'},
    pages:[article('open',{publishedAt,createdAt:'2025-12-31'}),article('parent',{type:'page'}),
      article('nested',{type:'page',parentId:'parent'}),article('hidden',{visibility:'private'})]}
  for(const indexed of [false,true]) {
    if(indexed) indexPublication(site)
    const rows=[...publicEntries(site,{details:true,fields:['visits','_hidden']})]
    assert.deepEqual(rows,[{id:'open',title:'open',slug:'open',url:'/notes/2026/open',date:publishedAt,fields:{visits:'12'}}])
    const nested=[...publicEntries(site,{details:true,type:'page'})].find(row=>row.id==='nested')!
    assert.equal(nested.url,'/parent/nested')
    assert.equal(nested.date,'')
  }
  const found:string[]=[]
  walkBlocks({children:[block('section',{children:[block('image')]})]},item=>found.push(item.type))
  assert.deepEqual(found,['section','image'])
  const image={src:'/uploads/venue.webp',width:640,height:400,variants:[{width:240,height:150,src:'/uploads/sizes/240/uploads/venue.webp.webp'}]}
  assert.match(imageAttrs(image,'50vw'),/width="640" height="400" srcset=".*240w, .*640w" sizes="50vw"/)
  assert.equal(imageAttrs(undefined),'')
  assert.equal(record('{"name":"Reader"}'),false)
  assert.equal(record({name:'Reader'}),true)
  for(const status of [200,302,399,400.5,500]) assert.throws(()=>new RouteError(status,'Invalid status'),TypeError)
  assert.throws(()=>new RouteError(422,''),TypeError)
  assert.throws(()=>new RouteError(422,'a'.repeat(501)),TypeError)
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
