import {DatabaseSync} from 'node:sqlite'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createForms} from '../../server/extensions/forms.ts'
import {starter} from '../../public/blocks/model.ts'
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
