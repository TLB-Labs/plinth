import { backup } from 'node:sqlite'
import { statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { constants, lstat, mkdir, open, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve, sep } from 'node:path'

import { record, message } from '../server/input.ts'
import { isMain, projectRoot } from '../server/paths.ts'
import { openDatabase } from '../server/sqlite.ts'

const database = 'plinth.sqlite'
const folders = ['uploads','extensions','extensions/plugins','extensions/themes']
const uploadName = /^uploads\/[\w-]+\.(webp|jpg|png|gif|avif|mp3|wav|ogg|m4a|mp4|webm|pdf|vtt|glb)$/
const extensionName = /^extensions\/(plugins\/[\w-]+(?:\.server)?\.[jt]s|themes\/[\w-]+\.css)\.txt$/

function check(ok:unknown,message:string):asserts ok {
  if (!ok) throw Error(message)
}

async function directory(path:string) {
  check((await lstat(path)).isDirectory(),'Expected a directory, not a link: '+path)
}

async function regular(path:string) {
  check((await lstat(path)).isFile(),'Expected a regular file, not a link: '+path)
}

// Reserve a new private directory before writing anything. Never clean up a pre-existing path.
async function createDirectory(destination:string,write:()=>Promise<void>) {
  await mkdir(destination,{mode:0o700})
  try {
    for (const name of folders) await mkdir(join(destination,name),{mode:0o700})
    await write()
  } catch (error) {
    await rm(destination,{recursive:true})
    throw error
  }
}

// Read and hash a bounded chunk at a time, even for large uploads and databases.
async function checksum(source:string,destination?:string) {
  await regular(source)
  const file = await open(source,constants.O_RDONLY | constants.O_NOFOLLOW)
  const hash = createHash('sha256')
  let size = 0
  try {
    const out = destination ? await open(destination,'wx',0o600) : undefined
    try {
      for await (const chunk of file.createReadStream({autoClose:false})) {
        hash.update(chunk)
        size += chunk.length
        if (out) await out.writeFile(chunk)
      }
    } finally { await out?.close() }
  } finally { await file.close() }
  return {size,sha256:hash.digest('hex')}
}

function inspectSnapshot(path:string,revoke:boolean) {
  const db = openDatabase(path,revoke?'write':'read')
  try {
    db.exec('PRAGMA trusted_schema=OFF')
    const hasTable = db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?")
    const recovery = db.prepare('PRAGMA table_info(accounts)').all().some(column=>column.name==='recoveryRequested')
    if (revoke) {
      // Scrub only the copy. Keep it self-contained without WAL sidecars.
      db.exec('PRAGMA journal_mode=DELETE; PRAGMA secure_delete=ON;')
      if (recovery) db.exec('UPDATE accounts SET recoveryRequested=NULL WHERE recoveryRequested IS NOT NULL')
      if (hasTable.get('feed_sources')) db.exec('UPDATE feed_sources SET actor=NULL')
    }
    for (const table of ['sessions','application_passwords','account_links','account_recovery_codes','account_challenges','privacy_requests','recovery_secret','package_updates']) {
      if (['account_links','account_recovery_codes','account_challenges','privacy_requests','package_updates'].includes(table) && !hasTable.get(table)) continue
      if (revoke) db.exec('DELETE FROM '+table)
      check(!db.prepare('SELECT 1 FROM '+table+' LIMIT 1').get(),'Snapshot contains credentials, outstanding requests or active package updates.')
    }
    if (hasTable.get('feed_sources')) check(!db.prepare('SELECT 1 FROM feed_sources WHERE actor IS NOT NULL LIMIT 1').get(),
      'Snapshot contains active feed subscriptions.')
    if (recovery) check(!db.prepare('SELECT 1 FROM accounts WHERE recoveryRequested IS NOT NULL LIMIT 1').get(),
      'Snapshot contains outstanding recovery requests.')
    check(db.prepare('PRAGMA integrity_check').get()?.integrity_check==='ok','SQLite integrity check failed.')
    check(!db.prepare('PRAGMA foreign_key_check').get(),'SQLite foreign key check failed.')
    // Startup reads both documents before it can serve the site.
    const draft = db.prepare("SELECT CASE WHEN json_valid(draft) THEN json_type(draft,'$.pages') END AS pages FROM site WHERE id=1").get()
    const release = db.prepare("SELECT CASE WHEN json_valid(content) THEN json_type(content,'$.pages') END AS pages FROM releases ORDER BY id DESC LIMIT 1").get()
    check(draft?.pages==='array','Missing or invalid Plinth draft.')
    check(!release || release.pages==='array','Invalid latest Plinth release.')
    if (db.prepare('PRAGMA user_version').get()?.user_version===2) {
      check(hasTable.get('draft_copies'),'Missing Plinth draft copies table.')
      const invalid=db.prepare(`SELECT 1 FROM draft_copies WHERE
        typeof(id)!='integer' OR id<1 OR typeof(version)!='integer' OR version<0 OR
        typeof(actor)!='text' OR actor='' OR typeof(created)!='text' OR datetime(created) IS NULL OR
        source NOT IN ('release','recovery','import') OR typeof(content)!='text' OR
        CASE WHEN json_valid(content) THEN json_type(content,'$.pages') END IS NOT 'array' LIMIT 1`).get()
      check(!invalid,'Invalid Plinth draft copy.')
    }
    const files = new Map<string,{size:number;name:string}>()
    for (const {src,size,name} of db.prepare('SELECT src,size,name FROM media WHERE starter=0 ORDER BY src').iterate()) {
      check(typeof src==='string' && src.startsWith('/') && uploadName.test(src.slice(1)),'Unsafe media path in database.')
      check(typeof size==='number' && Number.isSafeInteger(size) && size>=0,'Invalid media size in database.')
      files.set(src.slice(1),{size,name:typeof name==='string'?name:''})
    }
    return files
  } finally { db.close() }
}

function missingOriginals(uploads:Map<string,{name:string}>) {
  const paths=Array.from(uploads,([path,{name}])=>path+' '+JSON.stringify(name))
  return Object.assign(Error('Backup failed. Missing originals:\n'+paths.join('\n')+
    '\nRestore referenced originals at their listed paths. Only unreferenced items can be permanently deleted from Media Trash.'),{code:'ENOENT'})
}

export async function createBackup(data:string,destination:string) {
  await directory(data)
  const missingFolder = await directory(join(data,'uploads')).catch(error=>{
    if (!record(error) || error.code!=='ENOENT') throw error
    return error
  })
  await regular(join(data,database))
  await createDirectory(destination,async()=>{
    const copy = join(destination,database)
    await (await open(copy,'wx',0o600)).close()
    const source = join(data,database)
    const live = openDatabase(source,'read')
    try {
      // Pin one committed snapshot so new writes cannot keep restarting the copy.
      // The read can delay checkpoints, so bound how long and how much WAL it can hold.
      const walSize = ()=>statSync(source+'-wal',{throwIfNoEntry:false})?.size || 0
      const initial = walSize(), deadline = performance.now()+60_000
      const progress = ()=>{
        check(performance.now()<deadline,'Database copy exceeded 60 seconds. Pause writers and retry in a new directory.')
        check(walSize()-initial<128*1024*1024,'SQLite log grew by 128 MiB during backup. Pause writers, check free space and retry in a new directory.')
      }
      live.exec('BEGIN; SELECT count(*) FROM sqlite_schema')
      await backup(live,copy,{rate:256,progress})
      progress()
    } finally { live.close() }
    const uploads = inspectSnapshot(copy,true)
    if (missingFolder) throw uploads.size ? missingOriginals(uploads) : missingFolder
    const files = [{path:database,...await checksum(copy)}]
    for (const [path,{size}] of uploads) {
      const source = join(data,path)
      try {
        const info = await checksum(source,join(destination,path))
        check(info.size===size,'Media size mismatch: '+path)
        files.push({path,...info})
        uploads.delete(path)
      } catch (error) {
        if (!record(error) || error.code!=='ENOENT' || error.path!==source) throw error
      }
    }
    if (uploads.size) throw missingOriginals(uploads)
    for (const folder of ['plugins','themes']) {
      const dir = join(projectRoot,folder)
      await directory(dir)
      for (const name of (await readdir(dir)).sort()) {
        const path = 'extensions/'+folder+'/'+name+'.txt'
        if (!extensionName.test(path)) continue
        files.push({path,...await checksum(join(dir,name),join(destination,path))})
      }
    }
    const manifest = {format:'plinth-backup',version:1,created:new Date().toISOString(),files}
    await writeFile(join(destination,'manifest.json'),JSON.stringify(manifest,null,2)+'\n',{flag:'wx',mode:0o600})
  })
}

async function inventory(source:string) {
  await directory(source)
  const names = new Set<string>()
  for (const folder of ['',...folders]) {
    const dir = join(source,folder)
    await directory(dir)
    for (const entry of await readdir(dir,{withFileTypes:true})) {
      const path = folder ? folder+'/'+entry.name : entry.name
      if (entry.isDirectory() && folders.includes(path)) continue
      check(entry.isFile() && (path==='manifest.json' || path===database || uploadName.test(path) || extensionName.test(path)),
        'Unexpected file or link in backup: '+path)
      names.add(path)
    }
  }
  check(names.delete('manifest.json') && names.has(database),'Missing manifest or database.')
  const file = await open(join(source,'manifest.json'),constants.O_RDONLY | constants.O_NOFOLLOW)
  let manifest:unknown
  try { manifest=JSON.parse(await file.readFile('utf8')) } finally { await file.close() }
  check(record(manifest) && manifest.format==='plinth-backup' && manifest.version===1 && Array.isArray(manifest.files),'Unsupported backup format.')
  const files:{path:string;size:number;sha256:string}[] = []
  for (const item of manifest.files) {
    check(record(item) && typeof item.path==='string' && names.delete(item.path) &&
      typeof item.size==='number' && Number.isSafeInteger(item.size) && item.size>=0 &&
      typeof item.sha256==='string' && /^[a-f0-9]{64}$/.test(item.sha256),'Invalid, duplicate or missing file in manifest.')
    files.push({path:item.path,size:item.size,sha256:item.sha256})
  }
  check(!names.size,'Backup has unlisted files.')
  return files
}

export async function restoreBackup(source:string,destination:string) {
  const files = await inventory(source)
  const snapshot = await realpath(source)
  const parent = await realpath(dirname(destination))
  check(parent!==snapshot && !parent.startsWith(snapshot+sep),'Choose a restore directory outside the backup.')
  await createDirectory(destination,async()=>{
    for (const item of files) {
      const info = await checksum(join(source,item.path),join(destination,item.path))
      check(info.size===item.size && info.sha256===item.sha256,'Checksum mismatch: '+item.path)
    }
    const uploads = inspectSnapshot(join(destination,database),false)
    for (const {path,size} of files) {
      if (!uploadName.test(path)) continue
      check(uploads.get(path)?.size===size,'Media does not match database: '+path)
      uploads.delete(path)
    }
    check(!uploads.size,'Missing media files referenced by database.')
  })
}

if (isMain(import.meta)) {
  const [action,first,second,...extra] = process.argv.slice(2)
  try {
    if (action==='create' && first && !second) {
      await createBackup(resolve(process.env.PLINTH_DATA || join(projectRoot,'data')),resolve(first))
      console.log('Backup created at '+resolve(first))
    } else if (action==='restore' && first && second && !extra.length) {
      await restoreBackup(resolve(first),resolve(second))
      console.log('Data restored at '+resolve(second)+'. Review extension source separately. Sign in again and issue new application passwords.')
    } else throw Error('Usage: npm run backup -- create DESTINATION or npm run backup -- restore BACKUP NEW_DIR')
  } catch (error) {
    console.error(message(error))
    process.exitCode = 1
  }
}
