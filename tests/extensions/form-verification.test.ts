import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import test,{type TestContext} from 'node:test'
import PlinthForms from '../../plugins/official/PlinthForms.ts'
import companion from '../../plugins/official/PlinthForms.server.ts'
import {formSiteKey} from '../../plugins/official/forms/verify.ts'
import {blankStarter,block} from '../../public/blocks/model.ts'
import {createForms} from '../../server/extensions/forms.ts'
import {createServerExtensions} from '../../server/extensions/server-extensions.ts'
import {request} from '../helpers/http.ts'

const origin='https://forms.example.test:8443'
const valid={success:true,hostname:'forms.example.test',action:'plinth_forms'}
const endpoints={
  turnstile:'https://challenges.cloudflare.com/turnstile/v0/siteverify',
  recaptcha:'https://www.google.com/recaptcha/api/siteverify',
  hcaptcha:'https://api.hcaptcha.com/siteverify'
}
const id='PlinthForms'
const answers={'How will you join?':'Online'}
function setup(t:TestContext,spam='turnstile') {
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  for(const provider of Object.keys(endpoints)) {
    const prefix='PLINTH_'+provider.toUpperCase()
    for(const [suffix,value] of [['_SITE_KEY','test-site-'+provider],['_SECRET','test-private-'+provider]]) {
      const key=prefix+suffix,original=process.env[key]
      t.after(()=>{if(original===undefined) delete process.env[key];else process.env[key]=original})
      process.env[key]=value
    }
  }
  let site=blankStarter()
  const page=site.pages[0],values:Record<string,string>={spam}
  const item=block('plugin-PlinthForms',{values})
  page.children=[item]
  site.plugins=[id]
  const modules={PlinthForms:companion}
  const hooks=createServerExtensions(db,modules,{PlinthForms})
  const validate=()=>hooks.validate(site,'validatePublication',{id:'owner',name:'Owner',role:'administrator'})
  let notices=0
  const forms=createForms(db,modules,()=>site,()=>notices++)
  const calls:{url:string,init:RequestInit}[]=[]
  let respond:()=>Response|Promise<Response>=()=>Response.json(valid)
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    calls.push({url,init})
    return respond()
  })
  let count=0
  function submit(extra:Record<string,unknown>={},requestOrigin=origin,source=String(count++)) {
    const req=request({plinthOrigin:origin,method:'POST',remoteAddress:source,
      headers:{origin:requestOrigin,'x-plinth':'form','content-type':'application/json'}})
    return forms.submit(req,id,async()=>({entry:page.id,block:item.id,answers,website:'',...extra}))
  }
  function empty() {
    assert.deepEqual(forms.inbox(id),[])
    assert.equal(notices,0)
  }
  return {validate,submit,values,page,site,calls,empty,notices:()=>notices,inbox:()=>forms.inbox(id),
    replace:()=>{site=structuredClone(site)},response:(handler:typeof respond)=>{respond=handler}}
}

test('only collecting published forms need configured public and private keys',t=>{
  const {validate,values,page,calls}=setup(t)
  assert.equal(formSiteKey('turnstile'),'test-site-turnstile')
  for(const name of ['local','constructor','__proto__','missing']) assert.equal(formSiteKey(name),undefined)
  for(const bad of ['',' ','test-site-turnstile','abc\nxyz']) {
    process.env.PLINTH_TURNSTILE_SECRET=bad
    assert.equal(formSiteKey('turnstile'),undefined)
    assert.throws(validate,{status:422,message:/configure both keys for turnstile/})
  }
  process.env.PLINTH_TURNSTILE_SECRET='test-private-turnstile'
  process.env.PLINTH_TURNSTILE_SITE_KEY='invalid "key"'
  assert.throws(validate,{status:422})
  values.collect='false'
  validate()
  values.collect='true'
  page.draft=true
  validate()
  page.draft=false
  values.spam='local'
  validate()
  assert.equal(calls.length,0)
})

test('local honeypots and field validation reject extra keys before any provider request',async t=>{
  const {submit,values,calls,empty}=setup(t,'local')
  for(const website of ['bot',' ',null,0,[],{}]) await assert.rejects(submit({website}),{status:403})
  for(const fields of [{challenge:'extra'},{provider:'local'},{spam:'local'}]) await assert.rejects(submit(fields),{status:400})
  values.spam='turnstile'
  for(const challenge of [undefined,123,{},'',' ','bad\ntoken','x'.repeat(2049)]) await assert.rejects(submit({challenge}),{status:403})
  await assert.rejects(submit({challenge:'ok',website:'filled'}),{status:403})
  await assert.rejects(submit({challenge:'ok',answers:{}}),{status:400})
  await assert.rejects(submit({challenge:'ok',provider:'hcaptcha'}),{status:400})
  await assert.rejects(submit({challenge:'ok'},'https://other.example.test'),{status:403})
  delete process.env.PLINTH_TURNSTILE_SECRET
  await assert.rejects(submit({challenge:'ok'}),{status:503})
  assert.equal(calls.length,0)
  empty()
})

test('verification uses the published provider only and sends no visitor identity or form data',async t=>{
  const {submit,values,calls,inbox,notices,validate}=setup(t)
  for(const [provider,url] of Object.entries(endpoints)) {
    values.spam=provider
    validate()
    const challenge='response+&='+provider
    assert.deepEqual(await submit({challenge}),{received:true})
    const call=calls.at(-1)!
    assert.equal(call.url,url)
    assert.equal(call.init.method,'POST')
    assert.equal(call.init.redirect,'error')
    assert.ok(call.init.signal instanceof AbortSignal)
    assert.ok(call.init.body instanceof URLSearchParams)
    assert.deepEqual(Object.fromEntries(call.init.body),{secret:'test-private-'+provider,response:challenge,
      ...provider==='hcaptcha'?{sitekey:'test-site-hcaptcha'}:{}})
    await assert.rejects(submit({challenge}),{status:403})
  }
  assert.equal(notices(),3)
  assert.equal(calls.length,3)
  assert.equal(inbox().length,3)
  assert.doesNotMatch(JSON.stringify(inbox()),/response\+|test-private|test-site|website|challenge/)
})

test('failed, unavailable and misdirected verifications never write or notify',async t=>{
  const {response,submit,empty}=setup(t)
  let seq=0
  for(const result of [{success:false},{...valid,hostname:'other.example.test'},{...valid,hostname:undefined},
    {...valid,action:'contact'},{...valid,action:undefined}]) {
    response(()=>Response.json(result))
    await assert.rejects(submit({challenge:'invalid-'+seq++}),{status:403})
  }
  for(const failure of [
    ()=>{throw Error('provider-private')},
    ()=>new Response('provider-private',{status:503}),
    ()=>new Response(null,{status:302,headers:{location:'https://other.example.test'}}),
    ()=>new Response('provider-private'),
    ()=>Response.json({...valid,success:'true'}),
    ()=>Response.json({success:false,'error-codes':['invalid-input-secret']})
  ]) {
    response(failure)
    await assert.rejects(submit({challenge:'unavailable-'+seq++}),{status:503,message:'The spam check is unavailable. Please try again later.'})
  }
  empty()
})

test('pending tokens are reserved and a replaced or deactivated form cannot receive a late response',async t=>{
  const {response,submit,calls,empty,replace,values,site}=setup(t)
  let finish!:(value:Response)=>void
  const pending=new Promise<Response>(resolve=>{finish=resolve})
  response(()=>pending)
  const submission=submit({challenge:'pending'})
  await assert.rejects(submit({challenge:'pending'}),{status:403})
  assert.equal(calls.length,1)
  values.spam='local'
  finish(Response.json(valid))
  await assert.rejects(submission,{status:404})
  values.spam='turnstile'
  response(()=>{site.plugins=[];return Response.json(valid)})
  await assert.rejects(submit({challenge:'disabled'}),{status:404})
  site.plugins=[id]
  response(()=>{replace();return Response.json(valid)})
  await assert.rejects(submit({challenge:'new-release'}),{status:404})
  response(()=>{delete process.env.PLINTH_TURNSTILE_SECRET;return Response.json(valid)})
  await assert.rejects(submit({challenge:'revoked'}),{status:503})
  empty()
})

test('the answer limit excludes tokens but counts UTF-8 bytes, and throttling precedes verification',async t=>{
  const {values,submit,calls}=setup(t,'hcaptcha')
  const labels=['a','b','c','d']
  values.questions=JSON.stringify(labels.map(label=>({label,kind:'message',required:'true',choices:'',when:'',equals:''})))
  values.results='[]'
  const payload=(text:string)=>Object.fromEntries(labels.map(label=>[label,text]))
  await assert.rejects(submit({answers:payload('ä'.repeat(3000)),challenge:'too-big'}),{status:413})
  assert.equal(calls.length,0)
  await submit({answers:payload('x'.repeat(4000)),challenge:'x'.repeat(6000)})
  for(let n=0;n<10;n++) await assert.rejects(submit({website:'spam'},origin,'same'),{status:403})
  await assert.rejects(submit({answers:payload('ok'),challenge:'throttled'},origin,'same'),{status:429})
  assert.equal(calls.length,1)
})
