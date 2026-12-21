import {DatabaseSync} from 'node:sqlite'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createForms} from '../../server/extensions/forms.ts'
import {block,starter} from '../../public/blocks/model.ts'
import type {FormChoiceContext,ServerPlugin} from 'plinth-cms'
import {request} from '../helpers/http.ts'

test('forms respect changes during upload, request limits, inbox capacity and plugin boundaries',async t=>{
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const site=starter()
  site.plugins=['First','Second']
  const settings={formChoices:{Style:['Dark','Light']}}
  const forms=createForms(db,{First:settings,Second:settings},()=>site)
  const origin='http://localhost:4090'
  function send(id:string,source:string,change?:()=>void) {
    const req=request({plinthOrigin:origin,method:'POST',remoteAddress:source,headers:{origin,'x-plinth':'form','content-type':'application/json'}})
    return forms.submit(req,id,async()=>{change?.();return {Style:'Light'}})
  }
  await assert.rejects(send('First','a',()=>site.plugins.shift()),{status:404})
  assert.equal(forms.inbox('First').length,0)
  site.plugins.push('First')
  for(let i=0;i<10;i++)await send('Second','one')
  await assert.rejects(send('Second','one'),{status:429})
  for(let i=0;i<100;i++)await send('First',String(i))
  await assert.rejects(send('First','more'),{status:409})
  assert.equal(forms.inbox('First').length,100)
  const saved=forms.inbox('Second')
  assert.equal(forms.inbox('First',{remove:[saved[0].id]}).length,100)
  assert.equal(forms.inbox('Second').length,10)
  assert.equal(forms.inbox('First',{remove:[forms.inbox('First')[0].id]}).length,99)
  assert.deepEqual(await send('First','again'),{received:true})
})

test('dynamic choices are scoped to one visible published instance and never receive visitor input',async t=>{
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const site=starter()
  const page=site.pages[0], other=site.pages[1]
  site.plugins=['Studio','Second']
  const item=block('plugin-Studio',{values:{slot:'Morning'}})
  const group=block('section',{children:[item]})
  page.children=[group]
  const seen:FormChoiceContext[]=[]
  const module:ServerPlugin={formChoices(context) {
    seen.push(context)
    const slot=context.block.values.slot
    if(slot==='Closed') return null
    if(slot==='Broken') throw Object.assign(Error('private plugin failure'),{status:403})
    return {Session:[slot]}
  }}
  const forms=createForms(db,{Studio:module,Second:module},()=>site)
  const origin='http://localhost:4090'
  let count=0
  function submit(change:object={},plugin='Studio',onRead?:()=>void) {
    const req=request({plinthOrigin:origin,method:'POST',remoteAddress:'reader-'+count++,
      headers:{origin,'x-plinth':'form','content-type':'application/json'}})
    return forms.submit(req,plugin,async()=>{
      onRead?.()
      return {entry:page.id,block:item.id,website:'',answers:{Session:'Morning'},...change}
    })
  }
  assert.deepEqual(await submit(),{received:true})
  assert.deepEqual(forms.inbox('Studio')[0].answers,[['Session','Morning']])
  assert.equal(forms.inbox('Second').length,0)
  assert.deepEqual(Object.keys(seen[0]).sort(),['block','entry'])
  assert.deepEqual(seen[0].block,{id:item.id,values:{slot:'Morning'}})
  assert.ok(Object.isFrozen(seen[0].block.values))
  assert.equal(seen[0].entry.url,'/')
  assert.equal(Object.hasOwn(seen[0].entry,'children'),false)
  await assert.rejects(submit({entry:other.id}),{status:404})
  await assert.rejects(submit({block:'different'}),{status:404})
  await assert.rejects(submit({},'Second'),{status:404})
  await assert.rejects(submit({website:'https://example.test'}),{status:403})
  await assert.rejects(submit({challenge:'unneeded'}),{status:400})
  await assert.rejects(submit({values:{slot:'Other'}}),{status:400})
  assert.equal(seen.length,1)
  await assert.rejects(submit({answers:{Session:'Morning',Address:'private@example.test'}}),{status:400})
  await assert.rejects(submit({answers:{Session:'Something else'}}),{status:400})
  await assert.rejects(submit({},'Studio',()=>{group.hidden=true}),{status:404})
  group.hidden=false
  page.visibility='private'
  await assert.rejects(submit(),{status:404})
  page.visibility='public'
  await assert.rejects(submit({},'Studio',()=>{item.values.slot='Evening'}),{status:400})
  assert.equal(seen[0].block.values.slot,'Morning')
  item.values.slot='Closed'
  await assert.rejects(submit(),{status:404})
  const messages:string[]=[]
  t.mock.method(console,'error',(message:unknown)=>messages.push(String(message)))
  for(const slot of ['Broken','','a'.repeat(181)]) {
    item.values.slot=slot
    await assert.rejects(submit(),{status:503,message:'Form unavailable.'})
  }
  assert.equal(messages.length,3)
  assert.doesNotMatch(messages.join(' '),/private plugin failure|Morning/)
  assert.equal(forms.inbox('Studio').length,1)
  item.values.slot='Evening'
  assert.deepEqual(await submit({answers:{Session:'Evening'}}),{received:true})
  assert.equal(forms.inbox('Studio').length,2)
  await assert.rejects(submit({},'Studio',()=>{site.plugins=[]}),{status:404})
})
