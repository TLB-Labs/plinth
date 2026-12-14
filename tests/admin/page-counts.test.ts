import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import test from 'node:test'
import type {EditorState,PageCounts} from '../../types/admin.ts'
import {createPageCounts} from '../../server/admin/page-counts.ts'
import {createCMS} from '../../server.ts'
import {port,publishSite} from '../helpers/http.ts'

test('page counts batch by path and UTC date, flush on close, expire without new views and clear pending totals',t=>{
  const start=Date.UTC(2026,1,28,23,59)
  t.mock.timers.enable({apis:['Date','setTimeout'],now:start})
  const db=new DatabaseSync(':memory:')
  let counts=createPageCounts(db)
  t.after(()=>{counts.close();db.close()})
  const table=()=>db.prepare("SELECT name FROM sqlite_schema WHERE name='page_counts'").get()
  const rows=()=>db.prepare('SELECT day,path,views FROM page_counts ORDER BY day,path').all().map(row=>({...row}))
  assert.equal(counts.report(null).enabled,false)
  assert.equal(table(),undefined)
  for(let n=0;n<1000;n++) counts.add('/')
  assert.equal(table(),undefined)
  t.mock.timers.tick(15000)
  assert.deepEqual(rows(),[{day:'2026-02-28',path:'/',views:1000}])
  counts.add('/')
  t.mock.timers.tick(45000)
  counts.add('/')
  counts.add('/garden')
  counts.close()
  assert.deepEqual(rows(),[{day:'2026-02-28',path:'/',views:1001},{day:'2026-03-01',path:'/',views:1},{day:'2026-03-01',path:'/garden',views:1}])
  counts=createPageCounts(db)
  t.mock.timers.tick(29*86400000)
  assert.deepEqual(rows().map(row=>row.day),['2026-03-01','2026-03-01'])
  const report=counts.report(null)
  assert.equal(report.days.length,30)
  assert.deepEqual(report.days[0],{day:'2026-03-01',views:2})
  assert.deepEqual(report.days.at(-1),{day:'2026-03-30',views:0})
  counts.add('/new')
  counts.report(null,true)
  t.mock.timers.tick(60000)
  assert.deepEqual(rows(),[])
  for(let n=0;n<513;n++) counts.add('/page-'+n)
  assert.equal(rows().length,512)
  assert.equal(counts.report(null).days.at(-1)?.views,513)
})

test('only released public HTML GETs count and only administrators can change, see or clear counts',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-page-counts-'))
  const server=createCMS(dir)
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const db=new DatabaseSync(join(dir,'plinth.sqlite'))
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    db.close()
    rmSync(dir,{recursive:true,force:true})
  })
  const post=(path:string,data:object,cookie='',source=origin)=>fetch(origin+'/api/'+path,{
    method:'POST',headers:{origin:source,cookie,'x-plinth':'editor'},body:JSON.stringify(data)})
  const get=(path:string,cookie='',headers:Record<string,string>={})=>fetch(origin+path,{headers:{cookie,...headers},redirect:'manual'})
  const password='temporary local account password'
  const auth=async(path:string,details:object)=>(await post('account/'+path,{...details,password})).headers.get('set-cookie')!.split(';')[0]
  const owner=await auth('setup',{name:'Owner',email:'owner@example.test'})
  const email='editor@example.test'
  assert.ok((await post('account/users',{name:'Editor',email,password,role:'editor'},owner)).ok)
  const editor=await auth('login',{email})
  const state=async(cookie=owner):Promise<EditorState>=>(await get('/api/site',cookie)).json()
  const report=async():Promise<PageCounts>=>(await get('/api/page-counts',owner)).json()
  const save=async(path:string,update:(site:EditorState['site'])=>void,cookie=owner)=>{
    const {site,version}=await state(cookie)
    update(site)
    return path==='publish'?publishSite(origin,{version,site},{cookie}):post(path,{version,site,intent:'edit'},cookie)
  }
  const protection=await (await post('protection',{password},owner)).json()
  assert.ok((await save('publish',site=>{
    Object.assign(site.pages[2],{visibility:'private'})
    Object.assign(site.pages[3],{visibility:'password',passwordId:protection.id})
  })).ok)
  assert.equal((await get('/')).status,200)
  assert.equal((await report()).enabled,false)
  const consent=(site:EditorState['site'])=>{
    site.settings={...site.settings,consent:{mode:'basic',title:'Your choices',notice:'Choose your settings.',
      categories:[{key:'necessary',label:'Necessary',description:'Save your choice.',services:[]}]}}
  }
  assert.equal((await save('draft',consent,editor)).status,403)
  assert.ok((await save('draft',consent)).ok)
  assert.equal((await save('publish',()=>{},editor)).status,403)
  assert.doesNotMatch(await (await get('/')).text(),/plinth-cookies/)
  assert.ok((await save('publish',()=>{})).ok)
  assert.match(await (await get('/')).text(),/plinth-cookies/)
  const enable=(site:EditorState['site'])=>{site.settings={...site.settings,pageCounts:true}}
  assert.equal((await save('draft',enable,editor)).status,403)
  assert.equal((await save('draft',site=>{site.settings={pageCounts:true};Object.assign(site.settings,{pageCounts:'yes'})})).status,400)
  assert.ok((await save('draft',enable)).ok)
  assert.equal((await get('/projects')).status,200)
  assert.equal((await save('publish',()=>{},editor)).status,403)
  assert.equal((await report()).enabled,false)
  assert.equal(db.prepare("SELECT name FROM sqlite_schema WHERE name='page_counts'").get(),undefined)
  assert.ok((await save('publish',()=>{})).ok)
  const home=await get('/?campaign=private-token','tracker=private-cookie',{'user-agent':'private-browser',referer:'https://elsewhere.test/private'})
  assert.equal(home.status,200)
  assert.equal(home.headers.get('set-cookie'),null)
  assert.equal((await get('/%70rojects?source=hidden')).status,200)
  assert.equal((await get('/projects')).status,200)
  assert.equal((await fetch(origin+'/',{method:'HEAD'})).status,200)
  assert.equal((await get('/','',{'if-none-match':home.headers.get('etag')!})).status,304)
  assert.equal((await get('/','',{'accept-encoding':'*;q=0'})).status,406)
  assert.equal((await get('/missing')).status,404)
  assert.equal((await get('/projects/')).status,301)
  assert.equal((await get('/?s=private-query')).status,302)
  assert.equal((await get('/search?q=private-query')).status,200)
  assert.equal((await get('/?feed=atom')).status,200)
  assert.equal((await get('/feed.xml')).status,200)
  assert.equal((await get('/studio',owner)).status,200)
  assert.equal((await get('/journal')).status,401)
  const {site}=await state()
  const unlock=await fetch(origin+'/api/unlock',{method:'POST',redirect:'manual',headers:{origin},body:new URLSearchParams({id:site.pages[3].id,password})})
  assert.equal((await get('/journal',unlock.headers.get('set-cookie')!.split(';')[0])).status,200)
  assert.equal((await get('/admin/preview?entry='+site.pages[0].id,owner)).status,200)
  assert.equal((await get('/admin/dashboard',owner)).status,200)
  assert.equal((await get('/api/page-counts')).status,401)
  assert.equal((await get('/api/page-counts',editor)).status,403)
  assert.equal((await post('page-counts',{clear:true},editor)).status,403)
  assert.equal((await post('page-counts',{clear:true},owner,'https://elsewhere.test')).status,403)
  assert.equal((await post('page-counts',{},owner)).status,400)
  const counts=await report()
  assert.equal(counts.enabled,true)
  assert.equal(counts.days.reduce((n,item)=>n+item.views,0),3)
  assert.deepEqual(counts.paths,[{path:'/projects',views:2},{path:'/',views:1}])
  assert.deepEqual(db.prepare('PRAGMA table_info(page_counts)').all().map(row=>row.name),['day','path','views'])
  assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM page_counts').all()),/private|hidden|tracker|campaign|127\.0\.0\.1|owner|editor/)
  await get('/')
  assert.ok((await save('publish',site=>{
    site.settings!.pageCounts=false
    site.pages[1].visibility='private'
  })).ok)
  await get('/')
  const stopped=await report()
  assert.equal(stopped.enabled,false)
  assert.deepEqual(stopped.paths,[{path:'/',views:2}])
  assert.equal(stopped.days.reduce((n,item)=>n+item.views,0),4)
  assert.ok((await post('page-counts',{clear:true},owner)).ok)
  assert.deepEqual((await report()).paths,[])
})
