import type {Block} from '../../types/blocks.ts'
import type {User} from '../../types/admin.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {preferenceState,blockPreferences} from '../../public/editor/preferences.ts'
import {blockChoices,searchBlocks} from '../../public/editor/inserter.ts'
import {commandItems} from '../../public/editor/builder-tools.ts'
import {elements,starter} from '../../public/blocks/model.ts'

function browser() {
  const entries=new Map<string,string>()
  return {localStorage:{getItem:(key:string)=>entries.get(key)??null,setItem:(key:string,data:string)=>entries.set(key,data)}}
}

test('preferences belong to one browser origin and account and recover from corrupt saved data',()=>{
  const host=browser(),user={id:'u1'}
  const settings=preferenceState(user,host)
  settings.spotlight=true
  settings.distractionFree=true
  settings.hidden.add('image')
  assert.ok(settings.save())
  const loaded=preferenceState(user,host)
  assert.equal(loaded.spotlight,true)
  assert.equal(loaded.distractionFree,true)
  assert.deepEqual([...loaded.hidden],['image'])
  assert.equal(preferenceState(user,browser()).hidden.size,0)
  assert.equal(preferenceState({id:'u2'},host).spotlight,false)
  host.localStorage.getItem=()=>'{'
  assert.equal(preferenceState(user,host).hidden.size,0)
  host.localStorage.getItem=()=>'{"hidden":[null,1,"list"],"spotlight":"true"}'
  const recovered=preferenceState(user,host)
  assert.deepEqual([...recovered.hidden],['list'])
  assert.equal(recovered.spotlight,false)
})

test('denied storage and quota errors preserve changes in memory',()=>{
  const deny=()=>{throw Error('No storage')}
  for(const host of [{get localStorage(){return deny()}},{localStorage:{getItem:()=>null,setItem:deny}}]) {
    const state=preferenceState({id:'user'},host)
    state.hidden.add('heading')
    state.distractionFree=true
    assert.equal(state.save(),false)
    assert.equal(state.distractionFree,true)
    assert.ok(state.hidden.has('heading'))
  }
})

function example() {
  const site=starter(),user:User={role:'administrator',id:'u1',name:'Admin'}
  return {site,preview:false,page:site.pages[0],user,canAdmin:true,preferences:preferenceState(user,browser())}
}
const commands=(ctx:ReturnType<typeof example>)=>commandItems(ctx,(b:Block)=>b.type,(b:Block)=>b.type)
const keyList=(ctx:ReturnType<typeof example>)=>blockChoices(ctx).map(item=>item.key)

test('the checklist removes only insertion choices and keeps saved layers and document permissions',()=>{
  const ctx=example(),before=structuredClone(ctx.site)
  ctx.preferences.hidden=new Set(['image','gallery','post-content'])
  const choices=blockChoices(ctx)
  assert.ok(!choices.some(row=>ctx.preferences.hidden.has(row.key)))
  assert.ok(!searchBlocks(choices,'picture').some((row:{key:string})=>row.key==='image'))
  const actions=commands(ctx)
  assert.ok(actions.some(row=>row.group==='Layers on this page' && row.title==='image'))
  assert.ok(actions.some(row=>row.action==='preferences:blocks'))
  for(const key of ['image','gallery','post-content']) {
    assert.ok(!actions.some(row=>row.action==='insert:'+key))
    assert.ok(blockChoices(ctx,true).some(row=>row.key===key))
  }
  assert.deepEqual(ctx.site,before)
  ctx.preferences.hidden.clear()
  assert.ok(keyList(ctx).includes('image'))
  assert.ok(!keyList(ctx).includes('post-content'))
  ctx.page={id:'layout',title:'Post',type:'template',slug:'single-post',children:[]}
  assert.ok(keyList(ctx).includes('post-content'))
  ctx.page.slug='query-card'
  for(const key of ['post-content','posts','tabs']) assert.ok(!commands(ctx).some(item=>item.action==='insert:'+key))
  ctx.user.role='editor'
  assert.equal(blockChoices(ctx,true).length,0)
  assert.ok(!commands(ctx).some(row=>row.action.startsWith('insert:')))
})

test('new plugins appear automatically and hidden plugins stay hidden after reactivation',t=>{
  const ctx=example(),key='plugin-Studio'
  elements[key]=['Studio & <work>','image',()=>assert.fail('Preferences never create blocks')]
  t.after(()=>delete elements[key])
  assert.ok(!blockChoices(ctx,true).some(row=>row.key===key))
  ctx.site.plugins.push('Studio')
  assert.ok(keyList(ctx).includes(key))
  ctx.preferences.hidden.add(key)
  ctx.site.plugins.pop()
  assert.ok(!blockChoices(ctx,true).some(row=>row.key===key))
  ctx.site.plugins.push('Studio')
  assert.ok(!commands(ctx).some(item=>item.action==='insert:'+key))
  const checklist=(filter:string)=>blockPreferences(blockChoices(ctx,true),ctx.preferences.hidden,'studio',filter,()=>'')
  assert.match(checklist('hidden'),/Studio &amp; &lt;work&gt;/)
  assert.doesNotMatch(checklist('hidden'),/ checked|<work>/)
  assert.doesNotMatch(checklist('visible'),/plugin-Studio/)
  ctx.preferences.hidden.delete(key)
  assert.match(checklist('visible'),/data-block-key="plugin-Studio" checked/)
})

test('palette mode labels reflect the current settings',()=>{
  const ctx=example()
  const name=(action:string)=>commands(ctx).find(item=>item.action===action)!.title
  assert.match(name('spotlight'),/^Enable/)
  assert.match(name('distraction-free'),/^Enter/)
  ctx.preferences.spotlight=ctx.preferences.distractionFree=true
  assert.match(name('spotlight'),/^Disable/)
  assert.match(name('distraction-free'),/^Exit/)
})
