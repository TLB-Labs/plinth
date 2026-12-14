import type {DB,Accounts,User,Store,Input} from '../types.ts'
import type {Extensions,Package} from '../../types/extensions.ts'
import {select} from '../sqlite.ts'
import {message,record as isRecord} from '../input.ts'
import {open} from 'node:fs/promises'
import {join} from 'node:path'
import {can,requirePermission} from '../admin/accounts.ts'
import {check} from '../content/content-store.ts'
import {gallery} from '../../public/extensions/catalog.ts'
import {comparePackageVersions,PackageCompatibilityError,validatePackage} from '../../public/extensions/extensions.ts'
import {withPackage} from '../../public/extensions/package-ui.ts'

const interval=12*60*60*1000
type UpdateOptions={dir:string;db:DB;store:Pick<Store,'state'|'save'|'packageHistory'>;accounts:Accounts;extensions:Extensions;safeMode?:boolean}
type Catalog={packages:Package[];local:string[];warning?:boolean;issue?:string}
const key=(p:{kind:string;id:string})=>p.kind+'/'+p.id

// Only operators can supply the extra catalog. It contains manifests, never
// executable modules or URLs to fetch from the web.
export async function readCatalog(dir:string,extensions:Extensions):Promise<Catalog> {
  let file
  try {
    file=await open(join(dir,'catalog.json'),'r')
    const stat=await file.stat()
    check(stat.isFile() && stat.size<=4*1024*1024)
    const items:Package[]=JSON.parse(await file.readFile('utf8'))
    check(Array.isArray(items) && items.length<=200)
    const available=new Map(gallery.map(p=>[key(p),p]))
    const seen=new Set(),local=[]
    for(const item of items) {
      validatePackage(item)
      const id=key(item)
      const builtins=item.kind==='plugin'?extensions.plugins:extensions.themes
      check(!seen.has(id) && !Object.hasOwn(builtins,item.id) && Buffer.byteLength(JSON.stringify(item))<=512*1024)
      seen.add(id)
      const current=available.get(id)
      if(!current || comparePackageVersions(item.version,current.version)>0) {
        available.set(id,item)
        local.push(id)
      }
    }
    return {packages:[...available.values()],local}
  } catch(error) {
    if(error instanceof PackageCompatibilityError) return {packages:gallery,local:[],warning:true,issue:error.message}
    return {packages:gallery,local:[],warning:!isRecord(error) || error.code!=='ENOENT'}
  } finally {await file?.close()}
}

export function createPackageUpdates({dir,db,store,accounts,extensions,safeMode}:UpdateOptions) {
  const catalog=()=>readCatalog(dir,extensions)
  const policies=select(db,'SELECT * FROM package_updates ORDER BY kind,id',{kind:'text',id:'text',actor:'text',next:'number',status:'text',previous:'text?'})
  const save=db.prepare('INSERT OR REPLACE INTO package_updates(kind,id,actor,next,status,previous) VALUES(?,?,?,?,?,?)')
  const remove=db.prepare('DELETE FROM package_updates WHERE kind=? AND id=?')
  const earliest=select(db,'SELECT min(next) AS due FROM package_updates',{due:'number?'})
  let timer:NodeJS.Timeout|undefined,closed=false
  function schedule(retry=false) {
    clearTimeout(timer)
    if(closed || safeMode) return
    const due=earliest.one().due
    if(due==null) return
    timer=setTimeout(async()=>{
      try {
        const source=await catalog()
        if(!closed) apply(source)
      } catch(error) {
        console.error('Package update check failed',message(error))
        schedule(true)
      }
    },Math.max(retry?60000:1,Math.min(interval,due-Date.now()))).unref()
  }
  function apply(source:Catalog,now=false) {
    const time=Date.now(),available=new Map(source.packages.map(p=>[key(p),p]))
    let updated=0,skipped=0
    for(const row of policies.all()) {
      if(!now && row.next>time) continue
      const actor=accounts.byId(row.actor)
      if(actor?.id!==row.actor || !can(actor,'admin')) {
        remove.run(row.kind,row.id)
        skipped++
        continue
      }
      const {site,version}=store.state(actor,{readOnly:true})
      const old=site.packages?.find(p=>key(p)===key(row))
      if(!old) {
        remove.run(row.kind,row.id)
        continue
      }
      const target=available.get(key(row))
      const record=(status:string,previous:string|null=null)=>save.run(row.kind,row.id,row.actor,time+interval,status,previous)
      if(source.warning || !target) {
        record('unavailable')
        skipped++
      } else if(comparePackageVersions(target.version,old.version)<=0) {
        record('current')
      } else {
        try {
          const next=withPackage(site,target,false)
          // The draft write, rollback copy and renewed permission are atomic.
          store.save(actor,{site:next,version},false,()=>record('updated',old.version))
          updated++
        } catch {
          record('blocked')
          skipped++
        }
      }
    }
    schedule()
    return {updated,skipped}
  }
  async function handle(user:User,input?:Input) {
    requirePermission(user,'admin')
    const source=await catalog()
    if(input) {
      const actor=accounts.byId(user.id)
      check(actor?.id===user.id && can(actor,'admin'),'Sign in again to manage updates.',403)
      const {site,version}=store.state(actor,{readOnly:true})
      check(version===input.version,'The draft changed. Reload before updating.',409)
      if(input.action==='run') {
        check(!safeMode,'Automatic updates are paused in safe mode.',409)
        return apply(source,true)
      }
      const {ids,enabled}=input
      check(input.action==='configure' && typeof enabled==='boolean' && Array.isArray(ids) && ids.length && new Set(ids).size===ids.length,
        'Choose the packages to change.')
      const installed=new Map((site.packages||[]).map(p=>[key(p),p]))
      check(ids.every(id=>installed.has(id)),'Select installed JSON packages only.')
      if(enabled) {
        check(!safeMode && !source.warning,'Automatic updates are unavailable.',409)
        const keys=new Set(source.packages.map(key))
        check(ids.every(id=>keys.has(id)),'Choose packages available in the catalog.')
      }
      const next=Date.now()+interval
      db.exec('BEGIN IMMEDIATE')
      try {
        for(const id of ids) {
          const pkg=installed.get(id)
          check(pkg)
          if(enabled) save.run(pkg.kind,pkg.id,user.id,next,'waiting',null)
          else remove.run(pkg.kind,pkg.id)
        }
        db.exec('COMMIT')
      } catch(error) {db.exec('ROLLBACK');throw error}
      schedule()
    }
    const automatic=policies.all().map(({actor,...rest})=>rest)
    return {...source,automatic,history:store.packageHistory(user)}
  }
  schedule()
  return {catalog,handle,close(){closed=true;clearTimeout(timer)}}
}
