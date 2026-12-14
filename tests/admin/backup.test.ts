import type {EditorState} from '../../types/admin.ts'
import type {TestContext} from 'node:test'
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { chmodSync, mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, statSync, symlinkSync, unlinkSync } from 'node:fs'
import { open } from 'node:fs/promises'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createCMS } from '../../server.ts'
import {publishSite} from '../helpers/http.ts'
import { openDatabase } from '../../server/sqlite.ts'
import { createBackup, restoreBackup } from '../../scripts/backup.ts'
import {authenticator} from '../helpers/authenticator.ts'
import sharp from 'sharp'

const image = readFileSync(new URL('../../public/images/interior.webp',import.meta.url))
const cli = fileURLToPath(new URL('../../scripts/backup.ts',import.meta.url))
const account = {name:'Site owner',email:'owner@example.test',password:'An isolated test passphrase'}

async function listen(t:TestContext,dir:string) {
  const server = createCMS(dir)
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>new Promise<void>(resolve=>server.close(()=>resolve())))
  const address=server.address()
  assert.ok(address && typeof address==='object')
  const origin = 'http://127.0.0.1:'+address.port
  let headers:Record<string,string> = process.env.PLINTH_PASSWORD ? {authorization:'Basic '+Buffer.from('admin:'+process.env.PLINTH_PASSWORD).toString('base64')} : {}
  async function post(path:string,data:object) {
    const response = path==='publish'?await publishSite(origin,data,headers):
      await fetch(origin+'/api/'+path,{method:'POST',headers:{...headers,origin,'x-plinth':'editor'},
        body:Buffer.isBuffer(data)?new Uint8Array(data):JSON.stringify(data)})
    const json = await response.json()
    assert.ok(response.ok,json.error)
    if (response.headers.has('set-cookie')) headers={cookie:response.headers.get('set-cookie')!.split(';')[0]}
    return json
  }
  const get = (path:string,auth=headers)=>fetch(origin+path,{headers:auth})
  const purge = (id:number)=>fetch(origin+'/api/media/'+id,{method:'DELETE',headers:{...headers,origin,'x-plinth':'editor'}})
  return {get,post,purge,credentials:()=>headers}
}

async function fixture(t:TestContext) {
  const root = mkdtempSync(join(tmpdir(),'plinth-backup-'))
  const data = join(root,'source'), backup = join(root,'snapshot'), target = join(root,'restored')
  const original = await listen(t,data)
  t.after(()=>rmSync(root,{recursive:true}))
  const upload = await original.post('uploads?name=original.webp',image)
  return {root,data,backup,target,original,upload}
}

test('retention previews exact records, keeps live and retained references, and restores either side of approval',async t=>{
  const {root,data,backup,target,original,upload}=await fixture(t)
  const {post,get,purge}=original
  const {site}:EditorState=await (await get('/api/site')).json()
  const home=site.pages[0]
  home.title='First edition'
  home.featuredImage=upload.src
  await post('publish',{site,version:0})
  home.title='Live edition'
  delete home.featuredImage
  await post('publish',{site,version:1})
  home.title='Draft edition'
  await post('draft',{intent:'edit',site,version:2})
  await post('media/'+upload.id+'/trash',{})
  const review=async (instance:typeof original)=>instance.post('retention',{policy:{}})
  const empty=await review(original)
  assert.equal(empty.storage.releases.count,2)
  assert.equal(empty.storage.revisions.count,3)
  assert.equal(empty.storage.trash.bytes,image.length)
  assert.equal(empty.storage.responses.count,0)
  assert.deepEqual(empty.candidates,[])
  assert.equal((await purge(upload.id)).status,409)
  await createBackup(data,backup)
  const policy={keepReleases:1,keepRevisions:2}
  const preview=await post('retention',{policy})
  assert.deepEqual(preview.candidates.map(({kind,id}:{kind:string,id:number})=>[kind,id]),[['release',1],['revision',1]])
  assert.equal(preview.candidates[1].pageId,home.id)
  assert.equal(preview.candidates[1].title,'Home')
  assert.doesNotMatch(JSON.stringify(preview),/Draft edition|Live edition/)
  assert.deepEqual((await review(original)).storage,empty.storage)
  await assert.rejects(post('retention',{policy,stamp:preview.stamp}),/confirm/i)
  await assert.rejects(post('retention',{policy:{...policy,keepRevisions:1},confirm:true,stamp:preview.stamp}),/preview/i)
  const pruned=await post('retention',{policy,confirm:true,stamp:preview.stamp})
  assert.equal(pruned.removed,2)
  assert.equal((await purge(upload.id)).status,409,'retained revision protects upload')
  await assert.rejects(post('retention',{policy,confirm:true,stamp:preview.stamp}),/preview/i)
  const next={keepRevisions:1}
  const latest=await post('retention',{policy:next})
  assert.deepEqual(latest.candidates.map(({id}:{id:number})=>id),[2])
  await post('retention',{policy:next,stamp:latest.stamp,confirm:true})
  assert.equal((await review(original)).storage.revisions.count,1)
  const after=join(root,'after')
  await createBackup(data,after)
  for (const [snapshot,destination,before] of [[backup,target,true],[after,join(root,'pruned'),false]] as const) {
    await restoreBackup(snapshot,destination)
    const restored=await listen(t,destination)
    assert.match(await (await restored.get('/')).text(),/Live edition/)
    const current:EditorState=await (await restored.get('/api/site')).json()
    assert.equal(current.site.pages[0].title,'Draft edition')
    assert.equal(current.version,3)
    const state=await review(restored)
    assert.equal(state.storage.releases.count,before?2:1)
    assert.equal(state.storage.revisions.count,before?3:1)
    assert.equal((await restored.get(upload.src)).status,200)
    assert.equal((await restored.purge(upload.id)).status,before?409:200)
  }
})

test('Forms expiry excludes recent responses and styles and rolls back partial deletion',async t=>{
  const {original,data}=await fixture(t)
  const db=openDatabase(join(data,'plinth.sqlite'))
  t.after(()=>db.close())
  db.exec(`CREATE TABLE IF NOT EXISTS form_responses (id INTEGER PRIMARY KEY AUTOINCREMENT, plugin TEXT NOT NULL, created TEXT NOT NULL, answers TEXT NOT NULL);
    INSERT INTO form_responses (plugin,created,answers) VALUES ('PlinthForms','2020-01-01T00:00:00.000Z','[["Secret","Do not return"]]'),
      ('Survey','2020-02-01T00:00:00.000Z','[]');
    INSERT INTO revisions (pageId,content) VALUES ('@styles','{}'),('@styles','{}');
    INSERT INTO revisions (pageId,created,content) VALUES ('a','2020-01-01','{}'),('a','2020-02-01','{}'),('b','2020-01-01','{}');`)
  const now=new Date()
  now.setUTCDate(now.getUTCDate()-7)
  now.setUTCHours(0,0,0,0)
  db.prepare("INSERT INTO form_responses(plugin,created,answers) VALUES('PlinthForms',?,'[]')").run(now.toISOString())
  const policy={responseDays:7,keepRevisions:1}
  const {post}=original
  const preview=await post('retention',{policy})
  assert.equal(preview.cutoff,now.toISOString())
  assert.equal(preview.storage.styles.count,2)
  assert.equal(preview.storage.responses.count,3)
  assert.deepEqual(preview.candidates.map(({kind,id}:{kind:string;id:number})=>[kind,id]),[['revision',3],['response',1],['response',2]])
  assert.doesNotMatch(JSON.stringify(preview),/Secret|Do not return/)
  const approval={policy,stamp:preview.stamp,confirm:true}
  db.exec("CREATE TRIGGER protect BEFORE DELETE ON form_responses BEGIN SELECT RAISE(IGNORE); END")
  await assert.rejects(post('retention',approval),/preview/i)
  assert.equal((await post('retention',{policy})).candidates.length,3)
  db.exec('DROP TRIGGER protect')
  await post('retention',approval)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM revisions').get()?.count,4)
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM form_responses').get()?.count,1)
  assert.equal(db.prepare('SELECT id FROM form_responses').get()?.id,3)
  for(const invalid of [{keepReleases:0},{keepRevisions:-1},{responseDays:2.1},{responseDays:'2'},{unknown:1},null]) {
    await assert.rejects(post('retention',{policy:invalid}),/policy|positive/i)
  }
})

test('new SQLite databases and sidecars are private even in existing shared directories',{skip:process.platform==='win32'},async t=>{
  const root=mkdtempSync(join(tmpdir(),'plinth-modes-'))
  const shared=join(root,'shared'), fresh=join(root,'fresh'), legacy=join(root,'legacy')
  mkdirSync(shared)
  chmodSync(shared,0o755)
  mkdirSync(legacy)
  const existing=join(legacy,'plinth.sqlite')
  writeFileSync(existing,'')
  chmodSync(existing,0o640)
  for (const dir of [fresh,shared,legacy]) await listen(t,dir)
  t.after(()=>rmSync(root,{recursive:true}))
  assert.equal(statSync(existing).mode & 0o777,0o640)
  assert.equal(statSync(fresh).mode & 0o777,0o700)
  assert.equal(statSync(shared).mode & 0o777,0o755)
  for (const dir of [fresh,shared]) {
    for (const suffix of ['','-wal','-shm']) {
      assert.equal(statSync(join(dir,'plinth.sqlite'+suffix)).mode & 0o777,0o600,dir+suffix)
    }
  }
})

test('linked entry scripts start a site, create a real backup and restore to a new location',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-linked-'))
  const link=join(dir,'current'),backup=join(dir,'snapshot'),target=join(dir,'restored')
  const env={...process.env,PLINTH_DATA:join(dir,'data'),PORT:'0'}
  symlinkSync(fileURLToPath(new URL('../../',import.meta.url)),link,'dir')
  const server=spawn(process.execPath,[join(link,'server.ts')],{env})
  const done=once(server,'exit')
  const timer=setTimeout(()=>server.kill(),15000)
  t.after(async()=>{
    clearTimeout(timer)
    server.kill()
    await done
    rmSync(dir,{recursive:true})
  })
  const [line]=await Promise.race([once(server.stdout,'data'),done])
  const origin=String(line).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
  assert.ok(origin,'A linked server must listen before reporting success')
  assert.equal((await fetch(origin+'/api/ready')).status,200)
  const run=(...args:string[])=>spawnSync(process.execPath,[join(link,'scripts/backup.ts'),...args],{env,encoding:'utf8'})
  assert.match(run('create',backup).stdout,/Backup created/)
  assert.ok(existsSync(join(backup,'manifest.json')))
  assert.match(run('restore',backup,target).stdout,/Data restored/)
  assert.ok(statSync(join(target,'plinth.sqlite')).size>0)
  assert.equal(run('restore',backup,target).status,1)
  assert.equal(run('invalid').status,1)
  const imports=[new URL('../../server.ts',import.meta.url),new URL('../../scripts/backup.ts',import.meta.url)]
  const check=spawnSync(process.execPath,['--input-type=module','-e',imports.map(url=>'import '+JSON.stringify(url.href)).join(';')],{env,encoding:'utf8',timeout:10000})
  assert.equal(check.status,0,check.stderr)
  assert.equal(check.stdout,'')
})

test('CLI snapshots an open WAL site, restores the release, draft, history, media, comments and accounts with revoked credentials',async t=>{
  const {data,backup,target,original,upload} = await fixture(t)
  await original.post('account/setup',account)
  const {password} = await original.post('account/apps',{name:'Before backup',currentPassword:account.password})
  const {site}:EditorState = await (await original.get('/api/site')).json()
  site.settings={tagline:'Portable'}
  site.pages[0].title='Release title'
  site.pages[0].featuredImage=upload.src
  await original.post('publish',{site,version:0})
  const post = site.pages.find(p=>p.type==='post')!
  await original.post('comments',{pageId:post.id,text:'A published comment'})
  site.pages[0].title='Draft only'
  await original.post('draft',{intent:'edit',site,version:1})
  await original.post('media/'+upload.id+'/trash',{})
  const run = (...args:string[])=>{
    const result=spawnSync(process.execPath,[cli,...args],{encoding:'utf8',env:{...process.env,PLINTH_DATA:data}})
    assert.equal(result.status,0,result.stderr)
  }
  run('create',backup)
  assert.equal((await original.get('/api/site')).status,200)
  const bearer={authorization:'Bearer '+password}
  assert.equal((await original.get('/api/v1/posts?context=edit',bearer)).status,200)
  const manifest:{files:{path:string}[]} = JSON.parse(readFileSync(join(backup,'manifest.json'),'utf8'))
  assert.ok(manifest.files.some(file=>file.path==='extensions/themes/Forma.css.txt'))
  assert.ok(manifest.files.some(file=>file.path==='extensions/plugins/Quote.ts.txt'))
  assert.equal(statSync(backup).mode & 0o077,0)
  for (const file of manifest.files) assert.equal(statSync(join(backup,file.path)).mode & 0o177,0)
  run('restore',backup,target)
  assert.equal(statSync(target).mode & 0o077,0)
  assert.equal(existsSync(join(target,'plugins','Quote.ts')),false)
  assert.deepEqual(readFileSync(join(target,'extensions/plugins/Quote.ts.txt')),readFileSync(new URL('../../plugins/Quote.ts',import.meta.url)))
  const restored=await listen(t,target)
  assert.equal((await restored.get('/api/site',original.credentials())).status,401)
  assert.equal((await restored.get('/api/v1/posts?context=edit',bearer)).status,401)
  assert.match(await (await restored.get('/')).text(),/Release title/)
  assert.deepEqual(Buffer.from(await (await restored.get(upload.src)).arrayBuffer()),image)
  assert.equal(existsSync(join(target,'uploads','.sizes')),false)
  const thumb=upload.variants[0].src
  const rebuilt=await restored.get(thumb)
  assert.equal(rebuilt.status,200)
  assert.equal(rebuilt.headers.get('content-type'),'image/webp')
  assert.deepEqual(await rebuilt.arrayBuffer(),await (await original.get(thumb)).arrayBuffer())
  await restored.post('account/login',account)
  const state = await (await restored.get('/api/site')).json()
  assert.equal(state.site.pages[0].title,'Draft only')
  assert.equal(state.site.settings.tagline,'Portable')
  assert.equal(state.version,2)
  assert.equal(state.releases.length,1)
  assert.equal(state.user.name,account.name)
  const current = await (await restored.get('/api/media/'+upload.id)).json()
  assert.equal(current.trashed,1)
  assert.equal(current.name,'original.webp')
  assert.equal((await (await restored.get('/api/comments?pageId='+post.id)).json()).comments[0].text,'A published comment')
  assert.ok((await (await restored.get('/api/revisions/'+site.pages[0].id)).json()).length)
})

for(const schema of [0,1]) test('schema '+schema+' upgrades atomically and leaves a usable rollback snapshot',async t=>{
  const {root,data,backup,target}=await fixture(t)
  const source=new DatabaseSync(join(data,'plinth.sqlite'))
  try {
    assert.equal(source.prepare('PRAGMA user_version').get()?.user_version,2)
    source.exec('DROP TABLE draft_copies; PRAGMA user_version='+schema)
    if(schema===0) source.exec('DROP TABLE plugin_requirements; ALTER TABLE network_sites DROP COLUMN mediaPolicy')
    await createBackup(data,backup)
    await restoreBackup(backup,target)
  } finally { source.close() }

  const file=join(target,'plinth.sqlite')
  const reader=new DatabaseSync(file,{readOnly:true})
  const policy="SELECT 1 FROM pragma_table_info('network_sites') WHERE name='mediaPolicy'"
  const requirements="SELECT 1 FROM sqlite_schema WHERE name='plugin_requirements'"
  const copies="SELECT 1 FROM sqlite_schema WHERE name='draft_copies'"
  try {
    // The self-contained snapshot uses a rollback journal. A reader blocks COMMIT.
    reader.exec('BEGIN')
    assert.equal(reader.prepare('PRAGMA user_version').get()?.user_version,schema)
    assert.throws(()=>openDatabase(file).close(),/locked/)
    reader.exec('COMMIT')
    assert.equal(reader.prepare('PRAGMA user_version').get()?.user_version,schema)
    assert.equal(!!reader.prepare(policy).get(),schema===1)
    assert.equal(!!reader.prepare(requirements).get(),schema===1)
    assert.equal(reader.prepare(copies).get(),undefined)
    openDatabase(file).close()
    assert.equal(reader.prepare('PRAGMA user_version').get()?.user_version,2)
    assert.ok(reader.prepare(policy).get())
    assert.ok(reader.prepare(requirements).get())
    assert.ok(reader.prepare(copies).get())
    const migrated=readFileSync(file)
    openDatabase(file).close()
    assert.deepEqual(readFileSync(file),migrated)
    const rollback=join(root,'rollback')
    await restoreBackup(backup,rollback)
    const previous=new DatabaseSync(join(rollback,'plinth.sqlite'),{readOnly:true})
    try {
      assert.equal(previous.prepare('PRAGMA user_version').get()?.user_version,schema)
      assert.equal(previous.prepare(copies).get(),undefined)
      assert.deepEqual(previous.prepare('SELECT * FROM site').get(),reader.prepare('SELECT * FROM site').get())
    } finally { previous.close() }
  } finally { reader.close() }
})

test('backup and restore retain private draft copies separately from the current draft and release',async t=>{
  const {data,backup,target,original}=await fixture(t)
  const {site}:EditorState=await (await original.get('/api/site')).json()
  await original.post('publish',{site,version:0})
  site.pages[0].title='Unpublished studio brief'
  await original.post('draft',{intent:'edit',site,version:1})
  const db=new DatabaseSync(join(data,'plinth.sqlite'))
  const copies='SELECT * FROM draft_copies ORDER BY id'
  try {
    const insert=db.prepare('INSERT INTO draft_copies(version,created,actor,source,content) SELECT version,?,?,?,draft FROM site')
    for(const source of ['release','import','recovery']) insert.run(new Date().toISOString(),'local',source)
    site.pages[0].title='Current working title'
    await original.post('draft',{intent:'edit',site,version:2})
    await createBackup(data,backup)
    await restoreBackup(backup,target)
    const restored=new DatabaseSync(join(target,'plinth.sqlite'),{readOnly:true})
    try {
      assert.deepEqual(restored.prepare(copies).all(),db.prepare(copies).all())
      assert.equal(restored.prepare("SELECT count(*) AS n FROM draft_copies WHERE json_extract(content,'$.pages[0].title')=?").get('Unpublished studio brief')?.n,3)
    } finally { restored.close() }
  } finally { db.close() }
  const candidate=await listen(t,target)
  const state:EditorState=await (await candidate.get('/api/site')).json()
  assert.equal(state.site.pages[0].title,'Current working title')
  assert.doesNotMatch(await (await candidate.get('/')).text(),/Unpublished studio brief|Current working title/)
  const listing=await candidate.get('/api/draft-copies')
  assert.equal(listing.status,200)
  assert.equal((await listing.json()).copies.length,3)
})

test('schema 2 rejects corrupt or missing draft copies even with a matching snapshot checksum',async t=>{
  const {root,data,backup,target}=await fixture(t)
  await createBackup(data,backup)
  const file=join(backup,'plinth.sqlite')
  const path=join(backup,'manifest.json')
  const manifest=JSON.parse(readFileSync(path,'utf8'))
  const item=manifest.files.find((f:{path:string})=>f.path==='plinth.sqlite')
  const copy=join(root,'copy')
  for(const sql of [`INSERT INTO draft_copies(version,created,actor,source,content)
    VALUES(1,'2026-01-02T12:00:00.000Z','local','release','incomplete')`,
    "UPDATE draft_copies SET content='{}'",'DROP TABLE draft_copies']) {
    const db=new DatabaseSync(file)
    try { db.exec(sql) } finally { db.close() }
    const bytes=readFileSync(file)
    item.size=bytes.length
    item.sha256=createHash('sha256').update(bytes).digest('hex')
    writeFileSync(path,JSON.stringify(manifest))
    await assert.rejects(restoreBackup(backup,target),/Plinth draft cop/)
    await assert.rejects(createBackup(backup,copy),/Plinth draft cop/)
    assert.equal(existsSync(target),false)
    assert.equal(existsSync(copy),false)
  }
})

test('startup refuses an unrelated unversioned database before initializing a site',t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-unrecognized-'))
  t.after(()=>rmSync(dir,{recursive:true}))
  const file=join(dir,'plinth.sqlite')
  const db=new DatabaseSync(file)
  try { db.exec('CREATE TABLE ledger (id INTEGER)') } finally { db.close() }
  const before=readFileSync(file)
  assert.throws(()=>createCMS(dir).close(),/unrecognized.*database/i)
  assert.deepEqual(readFileSync(file),before)
  assert.equal(existsSync(join(dir,'uploads')),false)
})

test('rejecting a newer schema in a pending WAL leaves the database and log untouched',t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-future-wal-'))
  t.after(()=>rmSync(dir,{recursive:true}))
  const file=join(dir,'plinth.sqlite')
  const db=new DatabaseSync(join(dir,'source'))
  try {
    db.exec('PRAGMA journal_mode=WAL; PRAGMA user_version=999')
    // Model an interrupted shutdown with the committed version still in the WAL.
    for (const suffix of ['','-wal']) writeFileSync(file+suffix,readFileSync(join(dir,'source'+suffix)))
  } finally { db.close() }
  const before=readFileSync(file),log=readFileSync(file+'-wal')
  assert.throws(()=>createCMS(dir).close(),/schema 999/)
  assert.deepEqual(readFileSync(file),before)
  assert.deepEqual(readFileSync(file+'-wal'),log)
})

test('startup, recovery and backup tools reject a newer schema without changing its contents',async t=>{
  const {root,data,backup,target,original}=await fixture(t)
  await original.post('account/setup',account)
  await createBackup(data,backup)
  const file=join(backup,'plinth.sqlite')
  const db=new DatabaseSync(file)
  try { db.exec('PRAGMA user_version=999') } finally { db.close() }
  const before=readFileSync(file)
  const manifest=join(backup,'manifest.json')
  const contents=JSON.parse(readFileSync(manifest,'utf8'))
  contents.files.find((item:{path:string})=>item.path==='plinth.sqlite').sha256=createHash('sha256').update(before).digest('hex')
  writeFileSync(manifest,JSON.stringify(contents))
  const unsupported=/schema 999.*restore/i
  await assert.rejects(restoreBackup(backup,target),unsupported)
  assert.equal(existsSync(target),false)
  const copy=join(root,'copy')
  await assert.rejects(createBackup(backup,copy),unsupported)
  assert.equal(existsSync(copy),false)
  const result=spawnSync(process.execPath,['scripts/reset-password.ts',account.email],{
    input:'a fresh password for testing\n',env:{...process.env,PLINTH_DATA:backup},encoding:'utf8'})
  assert.equal(result.status,1)
  assert.match(result.stderr,unsupported)
  assert.throws(()=>createCMS(backup).close(),unsupported)
  assert.deepEqual(readFileSync(file),before)
})

test('rehearsing a media schema upgrade leaves an unchanged snapshot for rollback',async t=>{
  const {root,data,backup,target,original,upload} = await fixture(t)
  const {site}:EditorState = await (await original.get('/api/site')).json()
  site.pages[0].title='Before upgrade'
  await original.post('publish',{site,version:0})
  const source = new DatabaseSync(join(data,'plinth.sqlite'))
  try {
    // Model the previous media schema, before startup added animation metadata.
    source.exec('ALTER TABLE media DROP COLUMN animated')
    await createBackup(data,backup)
    await restoreBackup(backup,target)
    const candidate = await listen(t,target)
    assert.match(await (await candidate.get('/')).text(),/Before upgrade/)
    assert.equal((await (await candidate.get('/api/media/'+upload.id)).json()).animated,0)
    site.pages[0].title='Rehearsal only'
    await candidate.post('publish',{site,version:1})
    assert.match(await (await candidate.get('/')).text(),/Rehearsal only/)
    const rollback = join(root,'rollback')
    await restoreBackup(backup,rollback)
    const saved = new DatabaseSync(join(rollback,'plinth.sqlite'),{readOnly:true})
    try {
      for (const db of [source,saved]) {
        assert.equal(db.prepare("SELECT 1 FROM pragma_table_info('media') WHERE name='animated'").get(),undefined)
        assert.equal(db.prepare('SELECT version FROM site').get()?.version,1)
      }
      assert.deepEqual(readFileSync(join(rollback,upload.src)),image)
    } finally { saved.close() }
  } finally { source.close() }
})

test('restored AVIF originals retain their metadata and rebuild their responsive sizes',async t=>{
  const {data,backup,target,original} = await fixture(t)
  const avif = await sharp(image).resize(360,240).avif({effort:0}).toBuffer()
  const item = await original.post('uploads?name=poster.avif',avif)
  await original.post('account/setup',account)
  await original.post('account/profile',{name:account.name,email:account.email,avatar:item.src})
  await createBackup(data,backup)
  await restoreBackup(backup,target)
  const restored = await listen(t,target)
  assert.equal(existsSync(join(target,'uploads','.sizes')),false)
  assert.equal((await restored.post('account/login',account)).user.avatar,item.src)
  assert.deepEqual(await (await restored.get('/api/media/'+item.id)).json(),item)
  const file = await restored.get(item.src)
  assert.equal(file.headers.get('content-type'),'image/avif')
  assert.deepEqual(Buffer.from(await file.arrayBuffer()),avif)
  const thumb = await restored.get(item.variants[0].src)
  assert.equal(thumb.headers.get('content-type'),'image/webp')
  assert.equal((await sharp(Buffer.from(await thumb.arrayBuffer())).metadata()).width,240)
})

test('existing destinations are untouched and unsafe or tampered snapshots cannot be restored',async t=>{
  const {root,data,backup,target,upload} = await fixture(t)
  await createBackup(data,backup)
  await assert.rejects(createBackup(data,backup),{code:'EEXIST'})
  await assert.rejects(restoreBackup(backup,join(backup,'restored')),/outside the backup/)
  const alias = join(root,'alias')
  symlinkSync(join(backup,'uploads'),alias,'dir')
  await assert.rejects(restoreBackup(backup,join(alias,'restored')),/outside the backup/)
  const occupied=join(root,'occupied')
  mkdirSync(occupied)
  writeFileSync(join(occupied,'keep'),'unchanged')
  await assert.rejects(restoreBackup(backup,occupied),{code:'EEXIST'})
  assert.equal(readFileSync(join(occupied,'keep'),'utf8'),'unchanged')
  const path = join(backup,'manifest.json')
  const json = readFileSync(path,'utf8'), manifest = JSON.parse(json)
  manifest.files[0].path='../occupied/keep'
  writeFileSync(path,JSON.stringify(manifest))
  await assert.rejects(restoreBackup(backup,target),/manifest/)
  writeFileSync(path,json)
  const file = join(backup,upload.src)
  writeFileSync(file,Buffer.alloc(image.length))
  await assert.rejects(restoreBackup(backup,target),/Checksum/)
  assert.equal(existsSync(target),false)
  unlinkSync(file)
  symlinkSync(join(data,upload.src),file)
  await assert.rejects(restoreBackup(backup,target),/link/)
  assert.equal(existsSync(target),false)
  assert.equal(readFileSync(join(occupied,'keep'),'utf8'),'unchanged')
})

test('a snapshot must contain a readable draft and latest release and consistent media attachments',async t=>{
  const {data,backup} = await fixture(t)
  const db = new DatabaseSync(join(data,'plinth.sqlite'))
  try {
    db.exec('PRAGMA foreign_keys=OFF')
    db.exec("INSERT INTO media_attachments VALUES(-1,'page')")
    await assert.rejects(createBackup(data,backup),/foreign key/)
    db.exec("DELETE FROM media_attachments; INSERT INTO releases(content) VALUES('incomplete')")
    await assert.rejects(createBackup(data,backup),/release/)
    db.exec("DELETE FROM releases; UPDATE site SET draft='{}'")
    await assert.rejects(createBackup(data,backup),/draft/)
    assert.equal(existsSync(backup),false)
  } finally { db.close() }
})

test('backup reports every missing original and succeeds after restoring used files and purging unused records',async t=>{
  const {data,backup,target,original,upload} = await fixture(t)
  const lost = await original.post('uploads?name=unused.webp',image)
  const {site}:EditorState = await (await original.get('/api/site')).json()
  site.pages[0].featuredImage=upload.src
  await original.post('publish',{site,version:0})
  await original.post('media/'+upload.id+'/trash',{})
  for (const item of [upload,lost]) unlinkSync(join(data,item.src))
  const failure=spawnSync(process.execPath,[cli,'create',backup],{encoding:'utf8',env:{...process.env,PLINTH_DATA:data}})
  assert.equal(failure.status,1)
  assert.equal(existsSync(backup),false)
  assert.match(failure.stderr,/missing originals/i)
  for (const item of [upload,lost]) {
    assert.ok(failure.stderr.includes(item.src.slice(1)),failure.stderr)
    assert.ok(failure.stderr.includes(item.name),failure.stderr)
  }
  assert.match(failure.stderr,/restore.*referenced/i)
  assert.equal((await original.purge(upload.id)).status,409)
  assert.equal((await original.purge(lost.id)).status,409)
  await original.post('media/'+lost.id+'/trash',{})
  assert.equal((await original.purge(lost.id)).status,200)
  await assert.rejects(createBackup(data,backup),{code:'ENOENT'})
  writeFileSync(join(data,upload.src),image)
  await createBackup(data,backup)
  await restoreBackup(backup,target)
  const restored=await listen(t,target)
  assert.equal((await restored.get('/api/media/'+lost.id)).status,404)
  assert.deepEqual(Buffer.from(await (await restored.get(upload.src)).arrayBuffer()),image)
  assert.equal((await restored.purge(upload.id)).status,409)
})

test('backup preserves permission errors when another original is missing',{skip:process.platform==='win32'||process.getuid?.()===0},async t=>{
  const {data,backup,original,upload} = await fixture(t)
  const other = await original.post('uploads?name=other.webp',image)
  const [missing,unreadable] = [upload.src,other.src].sort()
  unlinkSync(join(data,missing))
  chmodSync(join(data,unreadable),0)
  await assert.rejects(createBackup(data,backup),{code:'EACCES'})
  assert.equal(existsSync(backup),false)
})

test('a missing uploads directory reports the affected originals',async t=>{
  const {data,backup,upload} = await fixture(t)
  rmSync(join(data,'uploads'),{recursive:true})
  await assert.rejects(createBackup(data,backup),(error:Error)=>error.message.includes(upload.src.slice(1)))
  assert.equal(existsSync(backup),false)
})

test('online copy pins one snapshot across writes and removes a timed-out destination',async t=>{
  const {data,backup,target,root}=await fixture(t)
  const db=new DatabaseSync(join(data,'plinth.sqlite'))
  t.after(()=>db.close())
  db.exec('CREATE TABLE activity(id INTEGER PRIMARY KEY, data BLOB); INSERT INTO activity(data) VALUES(zeroblob(4194304))')
  // Write between SQLite steps instead of relying on disk speed or timer scheduling.
  let steps=0
  const clock=t.mock.method(performance,'now',()=>{
    if(statSync(join(backup,'plinth.sqlite'),{throwIfNoEntry:false})?.size) db.exec('INSERT INTO activity DEFAULT VALUES')
    return ++steps*1000
  })
  await createBackup(data,backup)
  clock.mock.restore()
  assert.ok(steps>2)
  assert.ok(Number(db.prepare('SELECT count(*) AS n FROM activity').get()?.n)>2)
  await restoreBackup(backup,target)
  const copy=new DatabaseSync(join(target,'plinth.sqlite'),{readOnly:true})
  try {assert.equal(copy.prepare('SELECT count(*) AS n FROM activity').get()?.n,1)}
  finally {copy.close()}
  const failed=join(root,'timed-out')
  let tick=0
  const expired=t.mock.method(performance,'now',()=>tick++*60000)
  await assert.rejects(createBackup(data,failed),/60 seconds.*Pause writers/)
  expired.mock.restore()
  assert.equal(existsSync(failed),false)
  assert.equal(db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get()?.busy,0)
})

test('a full backup volume fails the copy and removes its incomplete destination',async t=>{
  const {data,backup,upload} = await fixture(t)
  const file=await open(join(data,upload.src))
  await file.close()
  t.mock.method(Object.getPrototypeOf(file),'writeFile',async()=>{throw Object.assign(Error('Disk full'),{code:'ENOSPC'})})
  await assert.rejects(createBackup(data,backup),{code:'ENOSPC'})
  assert.equal(existsSync(backup),false)
})

test('refuses source links and missing database-listed uploads and cleans up incomplete copies',async t=>{
  const {data,backup,upload,root} = await fixture(t)
  const path = join(data,upload.src)
  unlinkSync(path)
  await assert.rejects(createBackup(data,backup),{code:'ENOENT'})
  assert.equal(existsSync(backup),false)
  const outside=join(root,'outside')
  writeFileSync(outside,image)
  symlinkSync(outside,path)
  await assert.rejects(createBackup(data,backup),/regular file/)
  assert.equal(existsSync(backup),false)
  assert.deepEqual(readFileSync(outside),image)
  const db = new DatabaseSync(join(data,'plinth.sqlite'))
  try { db.prepare("UPDATE media SET src='/uploads/../outside' WHERE id=?").run(upload.id) }
  finally { db.close() }
  await assert.rejects(createBackup(data,backup),/Unsafe media path/)
})

test('snapshots exclude pending verification, invitation and recovery data without changing the source',async t=>{
  const {data,backup,target}=await fixture(t)
  const db=new DatabaseSync(join(data,'plinth.sqlite'))
  try {
    const {createPrivacy}=await import('../../server/admin/privacy.ts')
    createPrivacy(db)
    db.exec(`INSERT INTO feed_sources(id,url,data,actor,checked) VALUES('rss','https://example.test/feed','{"title":"News","entries":[]}','local',9999999999999);
      INSERT INTO package_updates(kind,id,actor,next,status) VALUES('plugin','Notice','local',9999999999999,'waiting');
      INSERT INTO accounts(id,name,email,password,role,recoveryRequested)
      VALUES('member','Member','member@example.test','unused','author',123);
      INSERT INTO account_links(id,kind,issuerId,hash,expires,userId) VALUES('reset','reset','member','digest',9999999999999,'member');
      INSERT INTO account_links(id,kind,issuerId,hash,expires,email) VALUES('invite','invite','member','digest-two',9999999999999,'new@example.test');
      INSERT INTO privacy_requests(id,email,action,created,expires) VALUES('pending','member@example.test','erase',123,9999999999999);`)
    await createBackup(data,backup)
    assert.equal(db.prepare('SELECT actor FROM feed_sources').get()!.actor,'local')
    assert.equal(db.prepare('SELECT count(*) AS n FROM package_updates').get()!.n,1)
    assert.equal(db.prepare('SELECT count(*) AS n FROM account_links').get()!.n,2)
    assert.equal(db.prepare('SELECT count(*) AS n FROM privacy_requests').get()!.n,1)
    assert.equal(db.prepare('SELECT recoveryRequested FROM accounts').get()!.recoveryRequested,123)
  } finally {db.close()}
  await restoreBackup(backup,target)
  const copy=new DatabaseSync(join(target,'plinth.sqlite'),{readOnly:true})
  try {
    assert.equal(copy.prepare('SELECT actor FROM feed_sources').get()!.actor,null)
    assert.equal(copy.prepare('SELECT 1 FROM package_updates').get(),undefined)
    assert.equal(copy.prepare('SELECT 1 FROM account_links').get(),undefined)
    assert.equal(copy.prepare('SELECT 1 FROM privacy_requests').get(),undefined)
    assert.equal(copy.prepare('SELECT recoveryRequested FROM accounts').get()!.recoveryRequested,null)
  } finally {copy.close()}
})

test('restored media includes WebVTT captions at their original URL',async t=>{
  const {data,backup,target,original}=await fixture(t)
  const cues='WEBVTT\n\n00:00.000 --> 00:02.000\nWelcome'
  const track=await original.post('uploads?name=welcome.vtt',Buffer.from(cues))
  await createBackup(data,backup)
  await restoreBackup(backup,target)
  const restored=await listen(t,target)
  const response=await restored.get(track.src)
  assert.equal(response.headers.get('content-type'),'text/vtt')
  assert.equal(await response.text(),cues)
})

test('a snapshot keeps authenticator enrolment but excludes its key, outstanding sign-ins and recovery codes',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const {data,backup,target,original}=await fixture(t)
  await original.post('account/setup',account)
  const {secret}=await original.post('account/two-factor/setup',{currentPassword:account.password})
  await original.post('account/two-factor/enable',{code:authenticator(secret)})
  const pending=await original.post('account/login',account)
  assert.ok(pending.challenge)
  await createBackup(data,backup)
  await restoreBackup(backup,target)
  const key='plinth-totp.key'
  assert.equal(existsSync(join(backup,key)),false)
  assert.equal(existsSync(join(target,key)),false)
  assert.equal(statSync(join(data,key)).mode&0o077,0)
  const db=new DatabaseSync(join(target,'plinth.sqlite'),{readOnly:true})
  try {
    assert.ok(db.prepare('SELECT 1 FROM account_totp').get())
    for(const table of ['account_challenges','account_recovery_codes','sessions'])
      assert.equal(db.prepare('SELECT 1 FROM '+table).get(),undefined)
  } finally {db.close()}
  const restored=await listen(t,target)
  t.mock.timers.setTime(Date.now()+30000)
  const {challenge}=await restored.post('account/login',account)
  assert.ok(challenge)
  const code=authenticator(secret)
  await assert.rejects(restored.post('account/challenge',{challenge,code}),/authenticator key is unavailable/)
  assert.equal(existsSync(join(target,key)),false)
  writeFileSync(join(target,key),readFileSync(join(data,key)),{mode:0o600})
  const verified=await restored.post('account/challenge',{challenge,code})
  assert.equal(verified.user.email,account.email)
  assert.deepEqual(await (await restored.get('/api/account/two-factor')).json(),{enabled:true,remaining:0})
})
