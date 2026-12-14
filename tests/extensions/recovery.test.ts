import test,{type TestContext} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {migrateDatabase} from '../../server/sqlite.ts'
import {createAccounts} from '../../server/admin/accounts.ts'
import {createServerExtensions,type ServerPlugin} from '../../server/extensions/server-extensions.ts'
import {createPluginRecovery} from '../../server/extensions/plugin-recovery.ts'
import {createContentStore} from '../../server/content/content-store.ts'
import {compilePublication} from '../../server/content/publication.ts'
import {block,section} from '../../public/blocks/model.ts'
import Quote from '../../plugins/Quote.ts'
import type {Plugins} from '../../types/extensions.ts'

function setup(t:TestContext,origin?:string) {
  const db=new DatabaseSync(':memory:')
  migrateDatabase(db)
  const accounts=createAccounts(db)
  const admin=accounts.byId('local')!
  const modules:Record<string,ServerPlugin>={}
  const plugins:Plugins={Quote}
  const failures=new Map<string,string>()
  let builds=0
  function start(safeMode=false) {
    const hooks=createServerExtensions(db,modules,plugins,origin)
    const recovery=createPluginRecovery(db,plugins,modules,failures,safeMode)
    const extensions={themes:{Forma:'.site{}'},plugins,hooks,recovery}
    const store=createContentStore(db,accounts,extensions,(site,mode)=>{
      builds++
      return compilePublication(site,{...extensions,accounts,...mode})
    },{origin})
    t.after(store.close)
    return store
  }
  t.after(()=>db.close())
  return {db,admin,modules,plugins,failures,start,builds:()=>builds}
}

test('failed refresh retains valid output, stops at the scheduled boundary and recovers on the next transition',async t=>{
  t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.UTC(2026,0,1)})
  const logs:string[]=[]
  t.mock.method(console,'error',(...args:unknown[])=>logs.push(args.join(' ')))
  const {admin,modules,start,builds}=setup(t,'https://child.example.test')
  let broken=false
  modules.Quote={filterHTML(html){if(broken) throw Error('private renderer details');return html}}
  const store=start()
  const state=store.state(admin)
  state.site.pages[1].publishAt=new Date(Date.now()+5000).toISOString()
  state.site.pages[2].publishAt=new Date(Date.now()+10000).toISOString()
  await store.save(admin,state,true)
  const good=store.published()
  assert.ok(good)
  broken=true
  store.refresh()
  assert.equal(store.published(),good)
  assert.equal(store.diagnostics()?.status,'retained')
  assert.equal(store.diagnostics()?.issues[0].id,'Quote')
  assert.doesNotMatch(JSON.stringify(store.diagnostics()),/private renderer/)
  store.refresh()
  const before=builds()
  t.mock.timers.tick(5000)
  for(let n=0;n<20;n++) assert.equal(store.published(),null)
  assert.equal(builds(),before+1)
  assert.equal(store.ready(),false)
  assert.equal(store.diagnostics()?.status,'maintenance')
  broken=false
  t.mock.timers.tick(5000)
  assert.ok(store.published()?.site.pages.some(p=>p.id===state.site.pages[2].id))
  assert.equal(store.ready(),true)
  assert.equal(store.diagnostics(),undefined)
  assert.equal(store.state(admin).version,1)
  assert.equal(logs.length,3)
  assert.match(logs[0],/child.example.test.*retained.*Quote.*HTML filtering/)
  assert.match(logs[1],/entered maintenance.*unavailable/)
  assert.match(logs[2],/left maintenance.*ready/)
  assert.doesNotMatch(logs.join(' '),/private renderer/)
})

test('a failed refresh after a profile or access change cannot reuse old output',async t=>{
  const {admin,modules,start}=setup(t)
  const store=start()
  await store.save(admin,store.state(admin),true)
  assert.ok(store.published())
  modules.Quote={filterHTML(){throw Error('offline')}}
  store.refresh(false)
  assert.equal(store.published(),null)
  assert.equal(store.ready(),false)
})

test('a throwing validator or renderer leaves the newer draft and committed release untouched',async t=>{
  const {admin,modules,plugins,start}=setup(t)
  let reject=false,calls=0
  modules.Quote={validatePublication(){calls++;if(reject) throw Error('private validator details')}}
  const store=start()
  const state=store.state(admin)
  state.site.pages[0].children.push(block('plugin-Quote',{text:'Committed'}))
  await store.save(admin,state,true)
  const release=store.published()
  const draft=store.state(admin)
  draft.site.name='Saved changes'
  store.save(admin,draft)
  const next=store.state(admin)
  next.site.name='Rejected change'
  reject=true
  await assert.rejects(async()=>store.save(admin,next,true),{status:422,message:/Quote.*publication validation/})
  assert.equal(calls,2)
  reject=false
  plugins.Quote={...Quote,render(){throw Error('private block details')}}
  await assert.rejects(async()=>store.save(admin,next,true),{status:422,message:/Quote.*block rendering/})
  assert.equal(calls,3)
  assert.equal(store.published(),release)
  assert.equal(store.state(admin).site.name,'Saved changes')
  assert.equal(store.state(admin).version,2)
  assert.equal(store.state(admin).releases.length,1)
})

test('failed withdrawals warn that the previous page may still be public without bypassing validators or rendering',async t=>{
  const logs:string[]=[]
  t.mock.method(console,'error',(...args:unknown[])=>logs.push(args.join(' ')))
  for(const phase of ['none','target','home','HTML filtering','draft validation','publication validation']) {
    for(const change of [{draft:true},{trashedAt:new Date().toISOString()},{visibility:'private'}]) {
      const {admin,modules,plugins,start}=setup(t)
      const fail=()=>{throw Error('PRIVATE_SENTINEL /private/plugin.ts')}
      const store=start()
      const state=store.state(admin)
      const target=state.site.pages.find(page=>page.type==='post')!
      const path='/'+target.slug
      if(phase==='home' || phase==='target') {
        const entry=phase==='home'?state.site.pages[0]:target
        entry.children.push(block('plugin-Quote',{text:'Previously public'}))
      }
      await store.save(admin,state,true)
      assert.ok(store.published()?.files.has(path))
      if(phase==='home' || phase==='target') plugins.Quote={...Quote,render:fail}
      if(phase==='HTML filtering') modules.Quote={filterHTML:fail}
      if(phase==='draft validation') modules.Quote={validateDraft:fail}
      if(phase==='publication validation') modules.Quote={validatePublication:fail}
      const next=store.state(admin)
      Object.assign(next.site.pages.find(page=>page.id===target.id)!,change)
      const publish=async()=>store.save(admin,{...next,pageId:target.id},true)
      if(phase==='none' || phase==='target' && !('visibility' in change)) {
        await publish()
        assert.equal(store.published()?.files.has(path),false)
      } else {
        await assert.rejects(publish,{status:422,message:/Quote.*previous page may still be public/})
        assert.ok(store.published()?.files.has(path))
        assert.equal(store.state(admin).version,1)
      }
    }
  }
  assert.equal(logs.length,13)
  assert.doesNotMatch(logs.join(' '),/PRIVATE_SENTINEL|private\/plugin/)
})

test('a replacement that drops a saved block renderer identifies the plugin in the draft and release',async t=>{
  const {admin,plugins,start}=setup(t)
  const first=start()
  const state=first.state(admin)
  state.site.pages[0].children.push(block('plugin-Quote',{text:'Preserved'}))
  await first.save(admin,state,true)
  first.close()
  plugins.Quote={title:'Quote'}
  const missing=start()
  assert.equal(missing.ready(),false)
  const issues=missing.diagnostics()?.issues
  assert.equal(issues?.length,1)
  assert.equal(issues?.[0].id,'Quote')
  assert.equal(issues?.[0].phase,'missing block renderer')
  assert.equal(issues?.[0].draft?.locations.length,1)
  assert.equal(issues?.[0].live,true)
  assert.equal(missing.state(admin).site.pages[0].children.at(-1)?.text,'Preserved')
})

test('removing only the companion or validator cannot silently bypass an existing publication check',async t=>{
  const {admin,modules,start}=setup(t)
  modules.Quote={validatePublication(){return true}}
  const first=start()
  await first.save(admin,first.state(admin),true)
  first.close()
  delete modules.Quote
  const missing=start()
  assert.equal(missing.ready(),false)
  assert.equal(missing.diagnostics()?.issues[0].phase,'missing server companion')
  const bypass=missing.state(admin)
  bypass.site.plugins=[]
  assert.throws(()=>missing.save(admin,bypass,true),{status:422})
  missing.close()
  modules.Quote={}
  const incomplete=start()
  assert.equal(incomplete.diagnostics()?.issues[0].phase,'missing publication validator')
  assert.equal(incomplete.published(),null)
  incomplete.close()
  modules.Quote={validatePublication(){return true}}
  const restored=start()
  assert.ok(restored.published())
  assert.equal(restored.state(admin).version,1)
})

test('rolling back a deactivation keeps its publication validator required in the running process',t=>{
  const {db,admin,modules,plugins,failures,start}=setup(t)
  modules.Quote={validatePublication(){return true}}
  const site=start().state(admin).site
  const recovery=createPluginRecovery(db,plugins,modules,failures,false)
  recovery.requireActive(site)
  db.exec('BEGIN IMMEDIATE')
  recovery.record({...site,plugins:[]},null)
  db.exec('ROLLBACK')
  delete modules.Quote
  assert.throws(()=>recovery.requireActive(site),/Quote.*missing server companion/)
})

test('removing a plugin leaves built-in shortcodes with the same name intact',t=>{
  const {db,admin,plugins,start}=setup(t)
  const site=start().state(admin).site
  site.plugins=['Search']
  site.pages[0].children=[block('shortcode',{shortcode:'[search]'}),block('shortcode',{shortcode:'[Search]'})]
  const recovery=createPluginRecovery(db,plugins,{},new Map(),true)
  assert.deepEqual(recovery.remove(site,'Search').pages[0].children,[site.pages[0].children[0]])
})

test('safe mode requires a current administrative review of all dependent content and only changes the draft',async t=>{
  const {admin,plugins,start}=setup(t)
  const first=start()
  const state=first.state(admin)
  const quote=()=>block('plugin-Quote',{text:'Keep until confirmed'})
  state.site.pluginSettings={Quote:{caption:'Saved'}}
  state.site.pages[0].children.push(section('Extras',[quote(),block('shortcode',{shortcode:'[quote text="Here"]'})]))
  state.site.patterns=[{id:'reusable',name:'Studio quote',kind:'pattern',children:[quote()]}]
  await first.save(admin,state,true)
  first.close()
  delete plugins.Quote
  const offline=start(true)
  const review=offline.diagnostics()?.issues[0]
  assert.equal(review?.draft?.settings,1)
  assert.equal(review?.draft?.locations.length,2)
  assert.equal(review?.live,true)
  const input={id:'Quote',version:1,confirm:'Quote'}
  assert.throws(()=>offline.removePlugin({...admin,role:'editor',owner:false,local:false},input),{status:403})
  assert.throws(()=>offline.removePlugin(admin,{...input,version:0}),{status:409})
  assert.throws(()=>offline.removePlugin(admin,{...input,confirm:'Other'}),{status:400})
  assert.equal(offline.state(admin).version,1)
  await offline.removePlugin(admin,input)
  assert.equal(offline.state(admin).version,2)
  assert.deepEqual(offline.state(admin).site.pages[0].children.at(-1)?.children,[])
  assert.deepEqual(offline.state(admin).site.patterns,[])
  assert.equal(offline.state(admin).site.pluginSettings?.Quote,undefined)
  assert.equal(offline.release(admin,1).pluginSettings?.Quote.caption,'Saved')
  assert.equal(offline.ready(),false)
  assert.throws(()=>offline.save(admin,offline.state(admin),true),{status:422})
  offline.close()
  const normal=start()
  assert.equal(normal.ready(),false)
  await normal.save(admin,normal.state(admin),true)
  assert.equal(normal.ready(),true)
  assert.equal(normal.state(admin).releases.length,2)
})
