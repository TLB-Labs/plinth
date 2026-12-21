import type {Site,Template} from '../../types/content.ts'
import type {EditorState} from '../../types/admin.ts'
import type {PluginPackage} from '../../types/extensions.ts'
import type {HealthCheck,HealthReport} from '../../public/admin/health.ts'
import type {TestContext} from 'node:test'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash,randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { chmodSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCMS } from '../../server.ts'
import {publishSite} from '../helpers/http.ts'
import { block,id } from '../../public/blocks/model.ts'

const hash = (text:string)=>createHash('sha256').update(text).digest('hex')

async function setup(t:TestContext,starter?:'blank'|'studio') {
  const dir=mkdtempSync(join(tmpdir(),'plinth-health-'))
  const server=createCMS(dir,{starter})
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  const db=new DatabaseSync(join(dir,'plinth.sqlite'))
  t.after(async()=>{
    db.close()
    await new Promise<void>(resolve=>server.close(()=>resolve()))
    rmSync(dir,{recursive:true})
  })
  const address=server.address()
  assert.ok(address && typeof address==='object')
  const origin='http://127.0.0.1:'+address.port
  const request=(path='/api/health',body?:object|null,cookie='plinth_owner=owner')=>{
    if(path==='/api/publish' && body && !('pageId' in body)) return publishSite(origin,body,{cookie})
    return fetch(origin+path,{
      method:body?'POST':'GET',headers:{origin,'x-plinth':'editor',cookie},
      body:body && (Buffer.isBuffer(body)?new Uint8Array(body):JSON.stringify(body))
    })
  }
  for (const [id,role] of [['owner','administrator'],['other','editor']]) {
    db.prepare('INSERT INTO accounts(id,name,email,password,role,owner) VALUES(?,?,?,?,?,?)')
      .run(id,'Personal name',id+'@example.test','secret-password',role,Number(id==='owner'))
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(id),id,Date.now()+60000)
  }
  async function report() {
    const response=await request()
    const data:HealthReport&{error?:string}=await response.json()
    assert.equal(response.status,200,data.error)
    assert.equal(response.headers.get('cache-control'),'no-store')
    assert.ok(!JSON.stringify(data).includes(dir))
    assert.doesNotMatch(JSON.stringify(data),/example\.test|Personal name|secret|private-text|plinth\.sqlite/)
    const checks:Record<string,HealthCheck>=Object.fromEntries(data.checks.map(check=>[check.id,check]))
    return {info:data.info,checks}
  }
  async function save(site:Site,version:number,path='/api/draft') {
    const response=await request(path,{site,version,intent:path==='/api/draft'?'edit':undefined})
    const data=await response.json()
    assert.equal(response.status,200,data.error)
    return data.version
  }
  const state:EditorState=await (await request('/api/site')).json()
  return {dir,db,request,origin,report,save,...state}
}

test('link checks ignore withdrawn navigation branches and still flag visible custom destinations',async t=>{
  const {site,save,report}=await setup(t)
  site.pages[2].trashedAt=new Date().toISOString()
  site.menus=[{id:'links',name:'Media',items:[
    {id:'a',entryId:site.pages[2].id,text:'Studio',url:'/studio'},
    {id:'b',depth:1,text:'Inside',url:'/unavailable'}
  ]}]
  site.primaryMenu='links'
  const version=await save(site,0)
  assert.equal((await report()).checks.links.level,'ok')
  site.menus[0].items.push({id:'c',text:'Outside',url:'/unavailable'})
  await save(site,version)
  assert.equal((await report()).checks.links.level,'issue')
})

test('cleanup requires the same administrator and a fresh review after a save',async t=>{
  const {db,request,origin,site,save}=await setup(t)
  const path='/api/retention',policy={keepReleases:1}
  assert.equal((await request(path,{policy},'')).status,401)
  assert.equal((await request(path,{policy},'plinth_owner=other')).status,403)
  assert.equal((await request(path)).status,405)
  const headers={cookie:'plinth_owner=owner',origin:'https://other.test','x-plinth':'editor'}
  assert.equal((await fetch(origin+path,{method:'POST',headers,body:JSON.stringify({policy})})).status,403)
  await save(site,0,'/api/publish')
  site.pages[0].title='Updated'
  await save(site,1,'/api/publish')
  const preview=await request(path,{policy})
  assert.equal(preview.status,200)
  assert.equal(preview.headers.get('cache-control'),'no-store')
  const {stamp}=await preview.json()
  const approval={policy,stamp,confirm:true}
  db.exec("UPDATE accounts SET role='administrator' WHERE id='other'")
  // Changing roles revokes earlier sessions.
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash('second'),'other',Date.now()+60000)
  assert.equal((await request(path,approval,'plinth_owner=second')).status,409)
  site.pages[0].title='Changed while reviewing'
  await save(site,2)
  assert.equal((await request(path,approval)).status,409)
  assert.equal(db.prepare('SELECT count(*) AS n FROM releases').get()?.n,2)
})

test('cleanup identifies saved revisions after entry removal and rejects a changed historical title',async t=>{
  const {db,request}=await setup(t)
  const add=db.prepare("INSERT INTO revisions (pageId,created,content) VALUES ('gone','2026-01-01',?)")
  for(const value of [{},{slug:'old-path'},{title:'One',children:[{text:'private-text'}]},{title:'New'}]) add.run(JSON.stringify(value))
  const policy={keepRevisions:1}
  const {candidates,stamp}=await (await request('/api/retention',{policy})).json()
  assert.deepEqual(candidates.map((item:{title:string|null})=>item.title),['One','old-path',null])
  assert.ok(candidates.every((item:{pageId:string})=>item.pageId==='gone'))
  assert.doesNotMatch(JSON.stringify(candidates),/private-text/)
  db.exec(`UPDATE revisions SET content=replace(content,'One','Two') WHERE pageId='gone'`)
  assert.equal((await request('/api/retention',{policy,stamp,confirm:true})).status,409)
  assert.equal(db.prepare("SELECT count(*) AS n FROM revisions WHERE pageId='gone'").get()?.n,4)
})

test('only a signed-in administrator can read the report on a configured site',async t=>{
  const {db,request,origin,report,site}=await setup(t)
  assert.equal((await request(undefined,null,'')).status,401)
  assert.equal((await request(undefined,null,'plinth_owner=other')).status,403)
  db.prepare('INSERT INTO application_passwords VALUES(?,?,?,?,?)').run('app','owner','Automation',hash('secret-token'),'2026-01-01')
  assert.equal((await fetch(origin+'/api/health',{headers:{authorization:'Bearer secret-token'}})).status,403)
  db.prepare('INSERT INTO privacy_requests(id,email,action,created,expires,verified) VALUES(?,?,?,?,?,?)')
    .run('request','guest@example.test','export',Date.now(),Date.now()+60000,Date.now())
  const before=db.prepare('PRAGMA data_version').get()
  const result=await report()
  assert.deepEqual(db.prepare('PRAGMA data_version').get(),before)
  assert.equal(result.checks.owner.level,'ok')
  assert.equal(result.checks.privacy.level,'review')
  assert.equal(result.checks.database.level,'ok')
  assert.equal(result.checks.integrity.level,'info')
  assert.match(result.checks.integrity.detail,/Source checkout/)
  for (const name of ['paths','links','alt','media']) assert.equal(result.checks[name].level,'ok',result.checks[name].detail)
  assert.equal(result.info.entries,site.pages.length)
  assert.equal(result.info.publicEntries,0)
  assert.equal(result.info.node,process.versions.node)
  assert.ok(result.info.databaseBytes>0)
  db.exec('UPDATE site SET version=version+1')
  assert.equal((await report()).checks.database.level,'issue')
})

test('Site health warns about shared data and database permissions without changing them',{skip:process.platform==='win32'},async t=>{
  const {dir,report}=await setup(t)
  const file=join(dir,'plinth.sqlite')
  assert.equal((await report()).checks.permissions.level,'ok')
  for (const [path,mode] of [[dir,0o750],[file,0o644]] as const) {
    chmodSync(path,mode)
    assert.equal((await report()).checks.permissions.level,'review')
    assert.equal(statSync(path).mode & 0o777,mode)
    chmodSync(path,path===dir?0o700:0o600)
  }
  assert.equal((await report()).checks.permissions.level,'ok')
})

test('reports draft problems and release counts without disclosing content or link parameters',async t=>{
  const {dir,site,version,save,report,request}=await setup(t)
  const published=await save(site,version,'/api/publish')
  const gif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64')
  const {src}=await (await request('/api/uploads',gif)).json()
  assert.match(src,/^\/uploads\//)
  const home=site.pages[0]
  home.children.push(
    block('image',{src,alt:' ',anchor:'contact'}),
    block('link',{text:'private-text',url:'/removed?secret=value'}),
    block('paragraph',{text:'Visit',marks:[{type:'link',start:0,end:5,href:'#unknown'}]}),
    block('button',{text:'Hidden',url:'/hidden',hidden:true}),
    block('link',{text:'External',url:'https://example.test/remote'}),
    block('link',{text:'Search',url:'/search?q=secret'}),
    block('link',{text:'Valid',url:'/projects#contact'})
  )
  site.pages.at(-1)!.draft=true
  await save(site,published)
  const result=await report()
  assert.equal(result.info.publicEntries,site.pages.length)
  assert.match(result.checks.publication.detail,/1 drafts?\b/)
  assert.match(result.checks.paths.detail,/^1 duplicate/)
  assert.match(result.checks.links.detail,/^2 links/)
  assert.deepEqual(result.checks.links.examples,[{href:'/admin?page='+home.id,label:'/'}])
  assert.equal(result.checks.alt.level,'review')
  assert.match(result.checks.alt.detail,/^1 image/)
  assert.equal(result.checks.media.level,'ok')
  assert.equal(result.info.uploadBytes,gif.length)
  writeFileSync(join(dir,src),'damaged')
  assert.match((await report()).checks.media.detail,/1 missing or inconsistent/)
})

test('separates backup originals including unused Trash from the draft and public media',async t=>{
  const {dir,request,site,save,report}=await setup(t,'blank')
  const gif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64')
  const upload=async()=> (await request('/api/uploads',gif)).json()
  const used=await upload(),unused=await upload(),trash=await upload()
  site.pages[0].featuredImage=used.src
  await save(site,0,'/api/publish')
  delete site.pages[0].featuredImage
  await save(site,1)
  assert.equal((await request('/api/media/'+trash.id+'/trash',{})).status,200)
  assert.equal((await report()).checks.originals.level,'ok')
  for(const file of [used,unused,trash]) rmSync(join(dir,file.src))
  const {checks}=await report()
  assert.equal(checks.media.level,'ok')
  assert.equal(checks['live-media'].level,'issue')
  assert.equal(checks.originals.level,'issue')
  assert.match(checks.originals.detail,/3 missing or inconsistent, including 1 in Trash/)
  assert.ok(checks.originals.examples.some(row=>row.label.includes('Trash #'+trash.id) && row.label.includes(trash.src)))
  assert.ok(checks.originals.examples.some(row=>row.label.includes(unused.src)))
  assert.equal(checks.originals.href,'/admin/media')
})

test('health counts saved UTF-8 bytes and full release growth including one-entry publishes',async t=>{
  const {site,db,report,save,request}=await setup(t)
  const empty=await report()
  assert.equal(empty.info.releases,0)
  assert.equal(empty.info.latestReleaseBytes,0)
  site.pages[0].title='Café ☕'
  const version=await save(site,0,'/api/publish')
  db.exec("UPDATE releases SET created='2020-01-01T00:00:00.000Z'")
  site.pages[0].title='Café ☕☕'
  const published=await request('/api/publish',{site,version,pageId:site.pages[0].id})
  assert.equal(published.status,200,await published.text())
  const {info,checks}=await report()
  const sizes=db.prepare('SELECT content FROM releases ORDER BY id').all().map(row=>Buffer.byteLength(String(row.content)))
  assert.equal(info.releases,2)
  assert.equal(info.releaseBytes,sizes[0]+sizes[1])
  assert.equal(info.latestReleaseBytes,sizes[1])
  assert.equal(info.recentReleaseBytes,sizes[1])
  assert.equal(info.draftBytes,Buffer.byteLength(String(db.prepare('SELECT draft FROM site').get()!.draft)))
  assert.equal(info.draftLimit,32*1024*1024)
  assert.match(checks['draft-size'].detail,/33,554,432 bytes/)
  assert.match(checks.releases.detail,/2 full snapshots/)
  assert.equal(checks.releases.href,'/admin/tools#retention')
})

test('health accounts for in-progress and legacy upload files separately without removing them',async t=>{
  const {dir,report}=await setup(t,'blank')
  assert.equal((await report()).checks['temporary-uploads'],undefined)
  const old='.'+randomUUID()
  for(const file of [old,'.plinth-upload-'+process.pid+'-'+randomUUID(),'.other']) {
    writeFileSync(join(dir,'uploads',file),Buffer.alloc(1024))
  }
  const {info,checks}=await report()
  assert.equal(info.uploadBytes,0)
  assert.equal(checks['temporary-uploads'].level,'review')
  assert.match(checks['temporary-uploads'].detail,/2 KiB in 2 temporary files/)
  assert.ok(!JSON.stringify(checks).includes(old))
  assert.equal((await report()).checks['temporary-uploads'].detail,checks['temporary-uploads'].detail)
  rmSync(join(dir,'uploads'),{recursive:true})
  assert.equal((await report()).checks['temporary-uploads'].level,'issue')
})

test('blank sites can use bundled images but still report missing files and unindexed uploads',async t=>{
  const {dir,site,version,save,report}=await setup(t,'blank')
  const home=site.pages[0]
  home.children.push(block('image',{src:'/images/coast.webp',alt:'Coast'}))
  const next=await save(site,version)
  assert.equal((await report()).checks.media.level,'ok')
  writeFileSync(join(dir,'uploads/unindexed.webp'),'unindexed')
  home.children.push(block('image',{src:'/images/missing.webp'}),block('image',{src:'/uploads/unindexed.webp'}))
  await save(site,next)
  assert.match((await report()).checks.media.detail,/Checked 3 of 3 distinct files\. 2 missing or inconsistent/)
})

test('checks enabled package URLs and limits file inspection to 200 distinct references',async t=>{
  const {site,version,save,report}=await setup(t)
  const pkg:PluginPackage={kind:'plugin',version:'1.0.0',id:'Action',title:'Button',
    settings:[{type:'url',key:'dest',label:'Link'}],
    block:{fields:[{type:'url',key:'path',label:'Action'}],view:{tag:'a',text:'Action',href:'{{path}}'}}}
  site.packages=[pkg,{...pkg,id:'Disabled'}]
  site.plugins.push(pkg.id)
  site.pluginSettings={Action:{dest:'/missing?secret=123'},Disabled:{dest:'/ignored'}}
  const items=Array.from({length:205},(_,i)=>({src:'/uploads/'+i+'.gif',alt:'File '+i}))
  site.pages[0].children.unshift(block('gallery',{items}),block('plugin-Action',{values:{path:'/not-found'}}))
  await save(site,version)
  const result=await report()
  assert.equal(result.info.packages,2)
  assert.match(result.checks.links.detail,/^2 links/)
  assert.ok(result.checks.links.examples.some(row=>row.href==='/admin/plugins'))
  assert.match(result.checks.media.detail,/^Checked 200 of \d+ distinct files\. 200 missing/)
  assert.equal(result.checks.media.examples.length,1)
})

test('resolves template anchors, ignores replaced headers and flags missing dynamic slots',async t=>{
  const {site,version,save,report}=await setup(t)
  const page=site.pages[0]
  page.children[0].children!.push(block('link',{text:'Old',url:'/removed'}))
  page.children.push(block('link',{text:'Jump',url:'#target'}))
  const template=(layout:Omit<Template,'id'|'type'>):Template=>({...layout,id:id(),type:'template'})
  site.templates=[
    template({slug:'front-page',enabled:true,title:'Home layout',children:[
      block('post-content',{anchor:'contact'}),block('paragraph',{anchor:'target',text:'End'})
    ]}),
    template({slug:'archive',enabled:true,title:'Archive',children:[block('query-results')]}),
    template({slug:'search',enabled:false,title:'Inactive',children:[block('link',{url:'/ignored'})]})
  ]
  const next=await save(site,version)
  const result=await report()
  assert.equal(result.info.templates,3)
  assert.equal(result.checks.templates.level,'ok')
  assert.equal(result.checks.links.level,'ok')
  site.templates[0].children.shift()
  const archive=site.templates[1]
  archive.children.push(block('image',{src:'/uploads/missing.png',alt:'Archive'}))
  await save(site,next)
  const problems=await report()
  assert.equal(problems.checks.templates.level,'issue')
  assert.equal(problems.checks.media.examples[0].href,'/admin?template='+archive.id)
})
