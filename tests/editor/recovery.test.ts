import type {TestContext} from 'node:test'
import type {Site,SiteSettings} from '../../types/content.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
import {recoveryCopy,expandCopy,recoveryCipher,createRecovery,clearRecovery} from '../../public/editor/recovery.ts'
import {mergeDraft} from '../../public/editor/collaboration.ts'

const editor={role:'editor'} as const,key='5a'.repeat(32)
const draft=():Site & {settings:SiteSettings & {email:string},logo?:string}=>({theme:'Forma',plugins:[],pages:[
  {id:'home',type:'page',slug:'',title:'Home',children:[{id:'a',type:'paragraph',text:'Welcome'},{id:'b',type:'paragraph',text:'Second'}]},
  {id:'news',type:'page',slug:'news',title:'Unchanged private entry',children:[]}
],settings:{email:'private@example.test'},name:'My site'})

test('the encrypted slot is session-bound, tamper-evident, randomized and free of plaintext',async()=>{
  const local=draft()
  local.pages[0].title='Private announcement'
  const copy=recoveryCopy(draft(),local)
  assert.ok(copy)
  assert.doesNotMatch(JSON.stringify(copy),/private@example|Unchanged private/)
  assert.equal(recoveryCopy(draft(),draft()),null)
  const cipher=await recoveryCipher(key)
  const other=await recoveryCipher('ae'.repeat(32))
  assert.notEqual(cipher.scope,other.scope)
  assert.doesNotMatch(cipher.scope,new RegExp(key))
  const slot=cipher.scope+'tab'
  const value=await cipher.seal(slot,copy)
  assert.doesNotMatch(value,/Private announcement|Home|Welcome/)
  assert.notEqual(value,await cipher.seal(slot,copy))
  assert.deepEqual(await cipher.open(slot,value),copy)
  await assert.rejects(other.open(slot,value))
  await assert.rejects(cipher.open('another slot',value))
  const changed=JSON.parse(value)
  changed.data=(changed.data[0]==='A'?'B':'A')+changed.data.slice(1)
  await assert.rejects(cipher.open(slot,JSON.stringify(changed)))
})

test('recovered changes merge with newer server edits and keep unrelated private state from the server',()=>{
  const local=draft(),remote=draft()
  local.pages[0].children[0].text='Edited offline'
  local.pages.push({id:'new',type:'page',title:'New draft',slug:'new',children:[]})
  Reflect.deleteProperty(local,'name')
  local.logo='new.svg'
  remote.pages[0].children[1].text='Latest paragraph'
  remote.pages[1].title='Edited by a colleague'
  remote.pages.unshift({id:'newer',type:'page',title:'New on server',slug:'newer',children:[]})
  remote.settings.email='another@example.test'
  const copy=JSON.parse(JSON.stringify(recoveryCopy(draft(),local)))
  const expanded=expandCopy(copy,remote,editor)
  assert.ok(expanded)
  const {site,conflicts}=mergeDraft(expanded.base,expanded.local,remote)
  assert.deepEqual(conflicts,[])
  assert.deepEqual(site.pages.map(p=>p.id),['newer','home','news','new'])
  assert.deepEqual(site.pages[1].children.map(b=>b.text),['Edited offline','Latest paragraph'])
  assert.equal(site.pages[2].title,remote.pages[2].title)
  assert.deepEqual(site.settings,remote.settings)
  assert.equal(Object.hasOwn(site,'name'),false)
  assert.equal('logo' in site && site.logo,'new.svg')
})

test('overlapping changes require a decision and a lost author assignment cannot be recovered',()=>{
  const local=draft(),remote=draft()
  local.pages[0].children[0].text='Local words'
  remote.pages[0].children[0].text='Server words'
  const copy=recoveryCopy(draft(),local)
  assert.ok(copy)
  const expanded=expandCopy(copy,remote,editor)
  assert.ok(expanded)
  const {conflicts}=mergeDraft(expanded.base,expanded.local,remote)
  assert.equal(conflicts.length,1)
  for (const choice of ['local','remote'] as const) {
    const result=mergeDraft(expanded.base,expanded.local,remote,{[conflicts[0].key]:choice})
    assert.deepEqual(result.conflicts,[])
    const selected=conflicts[0][choice]
    assert.ok(selected && typeof selected==='object' && 'text' in selected)
    assert.equal(result.site.pages[0].children[0].text,selected.text)
  }
  remote.pages.shift()
  assert.equal(expandCopy(copy,remote,{role:'author'}),null)
  assert.equal(expandCopy(copy,remote,{role:'contributor'}),null)
  const removed=expandCopy(copy,remote,editor)
  assert.ok(removed)
  assert.equal(mergeDraft(removed.base,removed.local,remote).conflicts.length,1)
})

class Storage {
  getItem(key:string) {const value:unknown=Reflect.get(this,key);return typeof value==='string'?value:null}
  removeItem(key:string) {Reflect.deleteProperty(this,key)}
  setItem(key:string,value:string) {Reflect.set(this,key,value)}
}
function browser(t:TestContext,storage:Storage) {
  Object.defineProperty(globalThis,'window',{configurable:true,value:Object.assign(new EventTarget(),{localStorage:storage})})
  Object.defineProperty(globalThis,'document',{configurable:true,value:Object.assign(new EventTarget(),{querySelector:()=>null})})
  const site=draft()
  const state={site,page:site.pages[0],change:1,saved:0}
  state.page.title='First edit'
  const notices:string[]=[]
  const recovery=createRecovery({recoveryKey:key,user:editor,read:()=>state,base:draft,merge:mergeDraft,recover:()=>assert.fail('Unexpected recovery'),resolve:async()=>undefined,notify:msg=>notices.push(msg)})
  t.after(()=>{recovery.stop();Reflect.deleteProperty(globalThis,'window');Reflect.deleteProperty(globalThis,'document')})
  return {state,notices,recovery}
}
async function until(check:()=>unknown) {
  for (let i=0;i<100;i++) {
    if (check()) return
    await wait(15)
  }
  assert.fail('Expected browser recovery state was not reached.')
}

test('late saves preserve newer typing, successful saves and logout clear only recovery records',async t=>{
  const storage=new Storage()
  storage.setItem('other','keep')
  storage.setItem('plinth:recovery:v1:old',JSON.stringify({expires:Date.now()-100}))
  const {recovery,state,notices}=browser(t,storage)
  const cipher=await recoveryCipher(key)
  const slot=()=>Object.keys(storage).find(k=>k.startsWith(cipher.scope))
  recovery.checkpoint()
  await until(slot)
  const name=slot()!
  const first=storage.getItem(name)!
  assert.equal(storage.getItem('plinth:recovery:v1:old'),null)
  const firstPage=(await cipher.open(name,first)).after.pages[0]
  assert.equal(typeof firstPage!=='string' && firstPage.title,'First edit')
  state.page.title='Newer edit'
  state.change++
  recovery.saved(1)
  await until(()=>storage.getItem(name)!==first)
  const latest=(await cipher.open(name,storage.getItem(name)!)).after.pages[0]
  assert.equal(typeof latest!=='string' && latest.title,'Newer edit')
  recovery.checkpoint()
  recovery.saved(2)
  await wait(90)
  assert.equal(slot(),undefined)
  state.change++
  recovery.checkpoint()
  await until(slot)
  clearRecovery()
  window.dispatchEvent(Object.assign(new Event('storage'),{key:'plinth:recovery:v1:signed-out'}))
  recovery.checkpoint()
  await wait(90)
  assert.deepEqual(Object.keys(storage),['other'])
  assert.deepEqual(notices,[])
})

test('quota errors warn once without breaking saving or logout',async t=>{
  const storage=new Storage()
  storage.setItem=()=>{throw Error('No storage available')}
  const {recovery,notices}=browser(t,storage)
  recovery.checkpoint()
  await until(()=>notices.length)
  recovery.checkpoint()
  await wait(90)
  recovery.saved(1)
  assert.doesNotThrow(clearRecovery)
  assert.equal(notices.length,1)
  assert.match(notices[0],/Keep this tab open/)
})

test('compact recovery keeps edits and deletion conflicts without saving unrelated page IDs or restoring old order',()=>{
  const base=draft()
  for(let i=0;i<25;i++) base.pages.push({id:'entry-'+i,type:'page',slug:'entry-'+i,title:'Project '+i,children:[]})
  const local=structuredClone(base)
  local.pages[5].title='Unsaved'
  const copy=JSON.parse(JSON.stringify(recoveryCopy(base,local)))
  assert.deepEqual(copy.positions,[5])
  assert.doesNotMatch(JSON.stringify(copy),/entry-22|news|home/)
  const remote=structuredClone(base)
  remote.pages.push(remote.pages.splice(1,1)[0])
  remote.pages[6].title='Other edit'
  let expanded=expandCopy(copy,remote,editor)
  assert.ok(expanded)
  const merged=mergeDraft(expanded.base,expanded.local,remote)
  assert.deepEqual(merged.conflicts,[])
  assert.deepEqual(merged.site.pages.map(p=>p.id),remote.pages.map(p=>p.id))
  assert.equal(merged.site.pages[4].title,'Unsaved')
  assert.equal(merged.site.pages[6].title,'Other edit')
  remote.pages.splice(4,1)
  assert.equal(expandCopy(copy,remote,{role:'author'}),null)
  expanded=expandCopy(copy,remote,editor)
  assert.ok(expanded)
  assert.equal(mergeDraft(expanded.base,expanded.local,remote).conflicts.length,1)
  local.pages.reverse()
  const reordered=recoveryCopy(base,local)
  assert.ok(reordered)
  assert.equal(reordered.positions,undefined)
  assert.deepEqual(expandCopy(reordered,base,editor)?.local,local)
})
