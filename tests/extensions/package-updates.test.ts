import type {Input} from '../../server/types.ts'
import type {Package} from '../../types/extensions.ts'
import type {User} from '../../types/admin.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {createAccounts} from '../../server/admin/accounts.ts'
import {createContentStore} from '../../server/content/content-store.ts'
import {createPackageUpdates,readCatalog} from '../../server/extensions/package-updates.ts'
import {gallery} from '../../public/extensions/catalog.ts'
import {withPackage,withoutPackage,updatePackages} from '../../public/extensions/package-ui.ts'
import Quote from '../../plugins/Quote.ts'
import ReadingTime from '../../plugins/ReadingTime.ts'

const extensions={themes:{Forma:''},plugins:{Quote,ReadingTime}}
function pkg(id:string,version='0.9.0'):Package {
  const item=gallery.find(p=>p.id===id)
  assert.ok(item)
  return {...structuredClone(item),version}
}
function fixture(t:test.TestContext) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-catalog-'))
  const catalog=(value:unknown)=>writeFileSync(join(dir,'catalog.json'),typeof value==='string'?value:JSON.stringify(value))
  const db=new DatabaseSync(':memory:')
  const accounts=createAccounts(db)
  const admin=accounts.byId('local')!
  const store=createContentStore(db,accounts,extensions,site=>({site}))
  const state=()=>store.state(admin)
  let service:ReturnType<typeof createPackageUpdates>
  const start=(safeMode=false)=>{
    service?.close()
    service=createPackageUpdates({dir,db,store,accounts,extensions,safeMode})
  }
  start()
  t.after(()=>{service.close();store.close();db.close();rmSync(dir,{recursive:true})})
  const handle=(input?:Input,user:User=admin)=>service.handle(user,input)
  const automatic=async()=>{
    const result=await handle()
    assert.ok('automatic' in result)
    return result.automatic
  }
  const configure=(ids:string[],enabled=true)=>handle({version:state().version,action:'configure',ids,enabled})
  const run=()=>handle({version:state().version,action:'run'})
  const install=(pkgs:Package[],active=true)=>{
    let {site,version}=state()
    for(const p of pkgs) site=withPackage(site,p,active)
    store.save(admin,{site,version},true)
  }
  return {dir,catalog,db,admin,store,state,start,handle,automatic,configure,run,install}
}

test('the site catalog can add packages and override only older gallery versions',async t=>{
  const {dir,catalog}=fixture(t)
  const read=()=>readCatalog(dir,extensions)
  assert.deepEqual((await read()).packages,gallery)
  const fresh={...pkg('Tidal'),id:'Coastal'}
  const newer=pkg('Notice','1.2.3')
  catalog([fresh,newer,pkg('Testimonial')])
  const result=await read()
  assert.deepEqual(result.local,['theme/Coastal','plugin/Notice'])
  assert.deepEqual(result.packages.filter(item=>item.id==='Notice'),[newer])
  assert.deepEqual(result.packages.find(item=>item.id==='Testimonial'),pkg('Testimonial','1.0.0'))
  for(const invalid of ['{',' '.repeat(4*1024*1024+1),[fresh,fresh],[{...fresh,id:'Forma'}],[fresh,{...newer,script:'bad'}]]) {
    catalog(invalid)
    assert.deepEqual(await read(),{packages:gallery,local:[],warning:true})
  }
})

test('an unsupported catalog pauses updates with a private diagnostic and recovery never downgrades',async t=>{
  const {catalog,install,state,configure,run,handle,admin,store}=fixture(t)
  const current=pkg('Notice','1.5.0')
  install([current])
  await configure(['plugin/Notice'])
  for(const [item,reason] of [
    [{...pkg('Notice','2.0.0'),apiVersion:2},/Notice.*apiVersion.*1/],
    [{...pkg('Tidal'),apiVersion:'1'},/Tidal.*apiVersion.*1/],
    [{...pkg('Notice'),id:'PlinthFuture'},/PlinthFuture.*reserved/]
  ] as const) {
    catalog([item])
    const source=await handle()
    assert.ok('automatic' in source && source.warning)
    assert.match(source.issue||'',reason)
    assert.deepEqual(await run(),{updated:0,skipped:1})
    assert.equal(state().version,1)
  }
  catalog([{...pkg('Notice','1.4.0'),apiVersion:1}])
  assert.deepEqual(await run(),{updated:0,skipped:0})
  assert.equal(state().version,1)
  catalog([{...pkg('Notice','2.0.0'),apiVersion:1}])
  assert.deepEqual(await run(),{updated:1,skipped:0})
  assert.equal(state().site.packages?.[0].version,'2.0.0')
  assert.deepEqual(store.packageHistory(admin,'plugin','Notice'),current)
})

test('automatic package updates are opt-in, keep live content unchanged and preserve a rollback',async t=>{
  const {admin,store,state,install,configure,handle,automatic,run}=fixture(t)
  const initial=pkg('Notice')
  install([initial,pkg('Letterpress')],false)
  assert.deepEqual(await run(),{updated:0,skipped:0})
  await assert.rejects(handle(undefined,{name:'Editor',id:'editor',role:'editor'}),{status:403})
  await assert.rejects(configure(['plugin/Notice','theme/Missing']),{status:400})
  assert.deepEqual((await automatic()),[])
  await assert.rejects(handle({action:'run',version:0}),{status:409})
  await configure(['plugin/Notice','theme/Letterpress'])
  await configure(['theme/Letterpress'],false)
  assert.deepEqual(await run(),{updated:1,skipped:0})
  const {site,version}=state()
  assert.equal(version,2)
  assert.deepEqual(site.packages!.map(p=>p.version),['1.0.0','0.9.0'])
  assert.ok(!site.plugins.includes('Notice'))
  assert.equal(store.published()!.site.packages![0].version,'0.9.0')
  const prior=store.packageHistory(admin,'plugin','Notice')
  assert.deepEqual(prior,initial)
  const [policy]=(await automatic())
  assert.equal(policy.status,'updated')
  assert.ok(policy.next>Date.now())
  assert.ok(!Object.hasOwn(policy,'actor'))
  store.save(admin,{site:withPackage(site,prior,false),version})
  assert.deepEqual((await automatic()),[])
  await configure(['plugin/Notice'])
  store.save(admin,{site:withoutPackage(state().site,'plugin','Notice'),version:state().version})
  assert.deepEqual((await automatic()),[])
})

test('an incompatible plugin is skipped without blocking an independent theme update',async t=>{
  const {install,state,store,admin,catalog,configure,run,automatic}=fixture(t)
  const incompatible={...pkg('Notice','2.0.0'),id:'Testimonial'}
  catalog([incompatible])
  install([pkg('Testimonial'),pkg('Afterglow')])
  const draft=state()
  draft.site.pages[0].children.push({type:'plugin-Testimonial',id:'quote1'})
  store.save(admin,draft)
  await configure(['plugin/Testimonial','theme/Afterglow'])
  assert.deepEqual(await run(),{updated:1,skipped:1})
  assert.deepEqual(state().site.packages!.map(p=>p.version),['0.9.0','1.0.0'])
  assert.deepEqual((await automatic()).map(p=>p.status),['blocked','updated'])
  assert.deepEqual(store.packageHistory(admin).map(p=>p.id),['Afterglow'])
})

test('safe mode, invalid catalogs, stale setup identity and revoked admins cannot silently change the draft',async t=>{
  const {install,state,db,start,configure,run,catalog,automatic}=fixture(t)
  install([pkg('Notice')])
  await configure(['plugin/Notice'])
  start(true)
  await assert.rejects(run(),{status:409})
  await assert.rejects(configure(['plugin/Notice']),{status:409})
  start()
  catalog('bad')
  assert.deepEqual(await run(),{updated:0,skipped:1})
  assert.equal((await automatic())[0].status,'unavailable')
  catalog([])
  db.exec("INSERT INTO accounts (id,name,email,password,role,owner) VALUES ('owner','Owner','test@example.org','unused','administrator',1)")
  db.exec("UPDATE package_updates SET next=0")
  start()
  for(let i=0;i<80 && db.prepare('SELECT 1 FROM package_updates').get();i++) await new Promise(r=>setTimeout(r,5))
  assert.equal(db.prepare('SELECT 1 FROM package_updates').get(),undefined)
  assert.equal(state().version,1)
})

test('a disabled administrator can no longer update installed packages',async t=>{
  const {db,install,handle,automatic,state,run}=fixture(t)
  install([pkg('Notice')])
  db.exec("INSERT INTO accounts (id,name,email,password,role) VALUES ('installer','Alex','test@example.org','unused','administrator')")
  await handle({action:'configure',ids:['plugin/Notice'],enabled:true,version:1},{name:'Alex',id:'installer',role:'administrator'})
  db.exec("UPDATE accounts SET disabled=1 WHERE id='installer'")
  assert.deepEqual(await run(),{updated:0,skipped:1})
  assert.equal(state().version,1)
  assert.equal((await automatic()).length,0)
})

test('bulk review updates only installed, newer packages and preserves all activation choices',t=>{
  const {install,state,admin,store}=fixture(t)
  install([pkg('Notice'),pkg('Letterpress'),pkg('Afterglow','1.2.0')])
  const {site,version}=state()
  const next=updatePackages(site,gallery)
  assert.deepEqual(site.packages!.map(p=>p.version),['0.9.0','0.9.0','1.2.0'])
  assert.deepEqual(next.packages.map(p=>p.version),['1.0.0','1.0.0','1.2.0'])
  store.save(admin,{site:next,version})
  assert.deepEqual(state().site.plugins,site.plugins)
  assert.equal(state().site.theme,site.theme)
  assert.equal(store.packageHistory(admin).length,2)
})

test('past-due checks run on restart once, then wait twelve hours',async t=>{
  const {install,state,start,db,configure,automatic}=fixture(t)
  install([pkg('Notice')])
  await configure(['plugin/Notice'])
  db.exec('UPDATE package_updates SET next=0')
  start()
  for(let i=0;i<80 && state().version===1;i++) await new Promise(r=>setTimeout(r,5))
  assert.equal(state().version,2)
  const [row]=(await automatic())
  assert.ok(Math.abs(row.next-Date.now()-12*3600000)<2000)
  assert.equal(row.status,'updated')
})
