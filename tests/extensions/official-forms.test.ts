import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import test,{type TestContext} from 'node:test'
import PlinthForms from '../../plugins/official/PlinthForms.ts'
import companion from '../../plugins/official/PlinthForms.server.ts'
import {blankStarter,block,section} from '../../public/blocks/model.ts'
import {renderPage} from '../../public/site/render.ts'
import {createForms} from '../../server/extensions/forms.ts'
import {createServerExtensions} from '../../server/extensions/server-extensions.ts'
import {request} from '../helpers/http.ts'

const questions=[
  {label:'Topic',kind:'choice',choices:'Classes\nOrders'},
  {label:'Subjects',kind:'multiple',choices:'Music\nArt',when:'Topic',equals:'Classes'},
  {label:'Name',kind:'text',when:'Subjects',equals:'Music'},
  {label:'Email',kind:'email'},
  {label:'Details',kind:'message',required:'false'}
].map(row=>({choices:'',when:'',equals:'',required:'true',...row}))
const results=[
  {when:'Subjects',equals:'Music',message:'See our timetable.'},
  {when:'Topic',equals:'Classes',message:'See our classes.'}
]
const valid={Topic:'Orders',Email:'visitor@example.test',Details:''}
const id='PlinthForms'
function setup(t:TestContext) {
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const site=blankStarter(),page=site.pages[0]
  site.plugins=[id]
  const values:Record<string,string>={title:'Enquiry',questions:JSON.stringify(questions),results:JSON.stringify(results),fallback:'Received.'}
  const form=block('plugin-PlinthForms',{values})
  const group=section('Contact',[form])
  page.children=[group]
  const modules={PlinthForms:companion}
  const hooks=createServerExtensions(db,modules,{PlinthForms})
  const forms=createForms(db,modules,()=>site)
  const origin='http://localhost:4090'
  let count=0
  function submit(answers:unknown,extra:Record<string,unknown>={},change?:()=>void,remoteAddress=String(count++)) {
    const req=request({plinthOrigin:origin,method:'POST',remoteAddress,
      headers:{origin,'x-plinth':'form','content-type':'application/json'}})
    return forms.submit(req,id,async()=>{change?.();return {entry:page.id,block:form.id,answers,...extra}})
  }
  return {forms,site,page,values,form,group,submit,hooks}
}

test('the inbox stores only visible fields and the first matching published result',async t=>{
  const {forms,submit}=setup(t)
  assert.deepEqual(await submit(valid),{received:true})
  assert.deepEqual(await submit({...valid,Topic:'Classes',Subjects:['Music','Art'],Name:'Avery',Details:'<b>Notes</b>\nLine two'}),{received:true})
  const [music,order]=forms.inbox(id)
  assert.deepEqual(music.answers,[['Form','Enquiry'],['Page','Home'],['Topic','Classes'],['Subjects','Music, Art'],
    ['Name','Avery'],['Email',valid.Email],['Details','<b>Notes</b>\nLine two'],['Result','See our timetable.']])
  assert.deepEqual(order.answers,[['Form','Enquiry'],['Page','Home'],['Topic','Orders'],['Email',valid.Email],['Details',''],['Result','Received.']])
  assert.deepEqual(forms.inbox(id,{remove:[music.id]}),[order])
})

test('two blocks share the last slot without mail and resume after an administrator deletes a response',async t=>{
  const {site,page,forms,values,submit}=setup(t)
  site.pluginSettings={PlinthForms:{fullContact:'Email hello@morrow.example instead.'}}
  const other=block('plugin-PlinthForms',{values:{...values,title:'Other enquiry'}})
  page.children.push(other)
  for(let i=0;i<99;i++) await submit({...valid,Details:String(i)},i%2?{block:other.id}:{})
  const earlier=forms.inbox(id)
  assert.deepEqual(earlier.slice(0,2).map(row=>row.answers[0][1]),['Enquiry','Other enquiry'])
  const results=await Promise.allSettled([submit(valid),submit(valid,{block:other.id})])
  assert.equal(results.filter(result=>result.status==='fulfilled').length,1)
  const failure=results.find(result=>result.status==='rejected')
  assert.equal(failure?.reason.status,409)
  assert.match(failure?.reason.message,/not saved.*Email hello@morrow\.example instead\./)
  const full=forms.inbox(id)
  assert.equal(full.length,100)
  assert.deepEqual(full.slice(1),earlier)
  delete site.pluginSettings.PlinthForms
  await assert.rejects(submit(valid),{status:409,message:'The inbox is full. Your response was not saved. Please try again later.'})
  assert.deepEqual(forms.inbox(id,{remove:[full[0].id]}),earlier)
  assert.deepEqual(await submit(valid,{block:other.id}),{received:true})
  assert.deepEqual(forms.inbox(id).slice(1),earlier)
})

test('local collection preserves the last slots for other visitors and never replaces earlier answers',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {site,forms,submit}=setup(t)
  site.pluginSettings={PlinthForms:{fullContact:'Call the studio.'}}
  const local=(source:string)=>submit(valid,{},undefined,source)
  for(let i=0;i<90;i++) await submit({...valid,Details:String(i)})
  const earlier=forms.inbox(id)
  assert.deepEqual(await local('2001:db8:1::1'),{received:true})
  await assert.rejects(local('2001:db8:1::2'),{status:429,message:/not saved.*Call the studio/})
  assert.deepEqual(await local('2001:db8:2::1'),{received:true})
  assert.equal(forms.formCount(),92)
  t.mock.timers.setTime(Date.now()+60001)
  await assert.rejects(local('2001:db8:1::1'),{status:429})
  t.mock.timers.setTime(Date.now()+540000)
  assert.deepEqual(await local('2001:db8:1::1'),{received:true})
  assert.deepEqual(forms.inbox(id).slice(3),earlier)
})

test('local collection limits repeated accepted answers over several minutes without tying up other sources',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {forms,submit}=setup(t)
  const send=(source:string)=>submit(valid,{},undefined,source)
  for(let i=0;i<10;i++) await send('192.0.2.1')
  t.mock.timers.setTime(Date.now()+60001)
  await assert.rejects(send('192.0.2.1'),{status:429,message:/not saved/})
  assert.deepEqual(await send('192.0.2.2'),{received:true})
  assert.equal(forms.formCount(),11)
  t.mock.timers.setTime(Date.now()+540000)
  assert.deepEqual(await send('192.0.2.1'),{received:true})
})

test('published questions control visibility, permitted choices, types and answer limits',async t=>{
  const {forms,submit}=setup(t)
  const classes={...valid,Topic:'Classes',Subjects:['Music'],Name:'Avery'}
  for(const answers of [null,[],{Topic:'Orders',Email:valid.Email},{...valid,Topic:'Something else'},{...valid,Email:123},
    {...valid,Email:'invalid'},{...valid,Email:'a'.repeat(254)+'@example.test'},{...valid,Details:'x'.repeat(4001)},
    {...valid,Details:'bad\0text'},{...valid,Name:'hidden'},{...valid,Subjects:['Music']},{...valid,Topic:'Classes'},
    {...classes,Subjects:[]},{...classes,Subjects:'Music'},{...classes,Subjects:['Music','Music']},
    {...classes,Subjects:['Music','Other']},{...classes,Subjects:['Art']},{...classes,Name:' '},
    {...classes,Name:'line\nbreak'},{...classes,Name:'x'.repeat(201)}])
    await assert.rejects(submit(answers),{status:400})
  await assert.rejects(submit(valid,{questions}),{status:400})
  await assert.rejects(submit(valid,{result:'Forged'}),{status:400})
  assert.deepEqual(forms.inbox(id),[])
})

test('submission rechecks the current public entry, active plugin and block after reading the body',async t=>{
  const {forms,site,page,group,form,submit,values}=setup(t)
  for(const patch of [{visibility:'private'},{visibility:'password'},{draft:true},{pending:true},
    {trashedAt:'2026-01-01'},{publishAt:'2999-01-01'}] as const) {
    site.pages=[{...page,...patch}]
    await assert.rejects(submit(valid),{status:404})
  }
  site.pages=[page]
  await assert.rejects(submit(valid,{entry:'unknown'}),{status:404})
  await assert.rejects(submit(valid,{block:'unknown'}),{status:404})
  await assert.rejects(submit(valid,{},()=>{group.hidden=true}),{status:404})
  group.hidden=false
  await assert.rejects(submit(valid,{},()=>{values.collect='false'}),{status:404})
  values.collect='true'
  await assert.rejects(submit(valid,{},()=>{form.hidden=true}),{status:404})
  form.hidden=false
  await assert.rejects(submit(valid,{},()=>{site.plugins=[]}),{status:404})
  assert.deepEqual(forms.inbox(id),[])
})

test('invalid references block publication while drafts remain editable and content stays escaped',t=>{
  const {site,page,values,hooks}=setup(t)
  const user={id:'owner',name:'Owner',role:'administrator'} as const
  values.title='<Enquiry "form">'
  values.intro='<script>alert(1)</script>'
  values.fallback='</form><img src=x>'
  hooks.validate(site,'validatePublication',user)
  const html=renderPage(site,page,{PlinthForms})
  assert.match(html,/&lt;Enquiry &quot;form&quot;&gt;/)
  assert.doesNotMatch(html,/<script|<img/)
  values.questions=JSON.stringify([...questions].reverse())
  hooks.validate(site,'validateDraft',user)
  assert.throws(()=>hooks.validate(site,'validatePublication',user),/match an earlier question/)
  assert.match(renderPage(site,page,{PlinthForms},true),/match an earlier question/)
  values.questions=JSON.stringify(questions)
  values.results=JSON.stringify([{when:'Topic',equals:'Unknown',message:'Details'}])
  assert.throws(()=>hooks.validate(site,'validatePublication',user),/result 1/)
  page.draft=true
  hooks.validate(site,'validatePublication',user)
})

test('renaming an earlier question requires repairing both follow-up and result conditions',t=>{
  const {site,values,hooks}=setup(t)
  const user={id:'owner',name:'Owner',role:'administrator'} as const
  const rows=structuredClone(questions)
  rows[0].label='Interest'
  rows[0].choices='Lessons\nOrders'
  values.questions=JSON.stringify(rows)
  hooks.validate(site,'validateDraft',user)
  assert.throws(()=>hooks.validate(site,'validatePublication',user),/question 2/)
  rows[1].when='Interest'
  rows[1].equals='Lessons'
  values.questions=JSON.stringify(rows)
  assert.throws(()=>hooks.validate(site,'validatePublication',user),/result 2/)
  values.results=JSON.stringify([results[0],{...results[1],when:'Interest',equals:'Lessons'}])
  hooks.validate(site,'validatePublication',user)
})
