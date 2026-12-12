import type {Entry,Site} from '../../types/content.ts'
import type {User} from '../../types/admin.ts'
import type {Choices,Conflict,mergeDraft} from './collaboration.ts'

type Side=Partial<Omit<Site,'pages'>> & {pages:(Entry|string)[]}
type RecoveryCopy={before:Side,after:Side,positions?:number[]}
type Recovery={
  recoveryKey:string;user:Pick<User,'role'>;read:()=>{site:Site,page:Entry,change:number,saved:number}
  base:()=>Site;recover:(site:Site,pageId:string)=>void;merge:typeof mergeDraft
  resolve:(conflicts:Conflict[],local:Site,remote:Site)=>Promise<Choices|undefined>
  notify:(message:string)=>void;capture?:(site:Site,previous?:Site)=>Site
}

const prefix='plinth:recovery:v1:'
const logout=prefix+'signed-out'
const encoder = new TextEncoder()
const decoder = new TextDecoder()
const equal = (a:unknown,b:unknown)=>a===b || JSON.stringify(a)===JSON.stringify(b)

// Keep only modified page trees. An unchanged page only needs its place in the
// order, and must come from the current authorized server view at recovery time.
export function recoveryCopy(base:Site,site:Site):RecoveryCopy|null {
  const previous = new Map(base.pages.map(p=>[p.id,p]))
  const unchanged = new Set(site.pages.filter(p=>equal(previous.get(p.id),p)).map(p=>p.id))
  const project = (p:Entry)=>unchanged.has(p.id)?p.id:p
  // When only bodies changed, keep their positions instead of two complete
  // lists of IDs. On recovery unchanged entries follow the latest server order.
  const compact=site.pages.length>=10 && site.pages.length===base.pages.length && site.pages.every((p,i)=>p.id===base.pages[i].id)
  const positions=compact?site.pages.flatMap((p,i)=>unchanged.has(p.id)?[]:[i]):null
  const before:Side = {pages:positions?positions.map(i=>base.pages[i]):base.pages.map(project)}
  const after:Side = {pages:positions?positions.map(i=>site.pages[i]):site.pages.map(project)}
  for (const key of new Set([...Object.keys(base),...Object.keys(site)])) {
    if (key==='pages' || equal(Reflect.get(base,key),Reflect.get(site,key))) continue
    Reflect.set(before,key,Reflect.get(base,key))
    Reflect.set(after,key,Reflect.get(site,key))
  }
  return equal(before,after)?null:positions?{before,after,positions}:{before,after}
}
export function expandCopy(copy:RecoveryCopy,remote:Site,user:Pick<User,'role'>) {
  const pages = new Map(remote.pages.map(page=>[page.id,page]))
  if (!['administrator','editor'].includes(user.role) &&
      copy.before.pages.some(p=>typeof p!=='string' && !pages.has(p.id))) return null
  const fields = new Set([...Object.keys(copy.before),...Object.keys(copy.after)])
  function expand(side:Side):Site {
    const result = {...remote,...side,pages:remote.pages}
    for (const field of fields) if (!Object.hasOwn(side,field)) Reflect.deleteProperty(result,field)
    const positions=copy.positions
    if(positions) {
      const entries=side.pages.filter(p=>typeof p!=='string')
      const changed=new Map(entries.map(p=>[p.id,p]))
      result.pages=remote.pages.map(p=>changed.get(p.id) || p)
      entries.forEach((p,i)=>{if(!pages.has(p.id)) result.pages.splice(positions[i],0,p)})
    } else result.pages=side.pages.map(p=>typeof p==='string'?pages.get(p):p).filter(p=>p!==undefined)
    return result
  }
  return {base:expand(copy.before),local:expand(copy.after)}
}

function base64(bytes:Uint8Array) {
  let text=''
  for (let i=0;i<bytes.length;i+=16384) text+=String.fromCharCode(...bytes.subarray(i,i+16384))
  return btoa(text)
}
const bytes = (value:string)=>Uint8Array.from(atob(value),c=>c.charCodeAt(0))

export async function recoveryCipher(secret:string) {
  const raw = Uint8Array.from(secret.match(/../g) || [],pair=>parseInt(pair,16))
  const key = await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])
  const scope = prefix+base64(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)))+':'
  return {
    scope,
    async seal(slot:string,copy:RecoveryCopy & {pageId?:string,time?:number}) {
      const iv=crypto.getRandomValues(new Uint8Array(12))
      const data=encoder.encode(JSON.stringify(copy))
      const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(slot)},key,data)
      return JSON.stringify({iv:base64(iv),data:base64(new Uint8Array(encrypted)),expires:Date.now()+86400000})
    },
    async open(slot:string,value:string):Promise<RecoveryCopy & {pageId?:string,time?:number}> {
      const {iv,data}:{iv:string,data:string}=JSON.parse(value)
      const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(iv),additionalData:encoder.encode(slot)},key,bytes(data))
      return JSON.parse(decoder.decode(plain))
    }
  }
}

export function clearRecovery() {
  try {
    const storage=window.localStorage
    for (const key of Object.keys(storage)) if (key.startsWith(prefix)) storage.removeItem(key)
    // Notify other editor tabs, including ones still encrypting their first edit.
    storage.setItem(logout,'1')
    storage.removeItem(logout)
  } catch { /* Sign-out must still finish when storage is blocked. */ }
}

export function createRecovery({recoveryKey,user,read,base,recover,merge,resolve,notify,capture}:Recovery) {
  let storage:Storage,cipher:Awaited<ReturnType<typeof recoveryCipher>>,slot:string,adopted:string|null
  let release:(()=>void)|undefined,timer:ReturnType<typeof setTimeout>|undefined
  let stopped=false,warned=false,generation=0
  function unavailable() {
    if (!warned) notify('Browser recovery is unavailable. Keep this tab open until your draft is saved.')
    warned=true
  }
  function clear() {
    generation++
    clearTimeout(timer)
    timer=undefined
    try {
      if (slot) storage.removeItem(slot)
      if (adopted) storage.removeItem(adopted)
      adopted=null
    } catch {unavailable()}
  }
  function stop() {
    stopped=true
    clear()
    release?.()
    document.querySelector<HTMLDialogElement>('dialog[open][data-recovery],dialog[open].pc-review')?.close()
  }
  async function write() {
    timer=undefined
    const ticket=++generation
    try {
      await ready
      if (stopped || ticket!==generation) return
      const state=read()
      const previous=base()
      const copy=recoveryCopy(previous,capture?capture(state.site,previous):state.site)
      if (!copy) return clear()
      const data=await cipher.seal(slot,{...copy,pageId:state.page.id,time:Date.now()})
      if (ticket!==generation || stopped) return
      storage.setItem(slot,data)
      if (adopted) storage.removeItem(adopted)
      adopted=null
    } catch {unavailable()}
  }
  function checkpoint() {
    if (!stopped && !timer) timer=setTimeout(write,60)
  }
  async function offer(name:string) {
    const value=storage.getItem(name)
    if (!value) return
    let copy
    try {copy=await cipher.open(name,value)}
    catch {storage.removeItem(name);return}
    if (!copy.pageId || !copy.time || copy.time<Date.now()-86400000) {storage.removeItem(name);return}
    const state=read()
    if (stopped || state.change!==state.saved || document.querySelector('dialog[open]')) return true
    const expanded=expandCopy(copy,state.site,user)
    if (!expanded) {storage.removeItem(name);return}
    const {base,local}=expanded
    const choices:Choices={}
    let result=merge(base,local,state.site)
    if (!result.conflicts.length && equal(state.site,result.site)) {storage.removeItem(name);return}
    const {reviewRecovery}=await import('../content/revisions.ts')
    const current=()=>!stopped && read().site===state.site && read().change===state.change && storage.getItem(name)===value
    if (!current()) return true
    const action=await reviewRecovery(state.site,result.site,copy.time,result.conflicts.length)
    if (action==='discard') {storage.removeItem(name);return}
    if (action!=='restore' || !current()) return true
    while (result.conflicts.length) {
      const selected=await resolve(result.conflicts,local,state.site)
      if (!selected || !current()) return true
      Object.assign(choices,selected)
      result=merge(base,local,state.site,choices)
    }
    if (!result.site.pages.some(p=>!p.trashedAt)) return true
    adopted=name
    recover(result.site,copy.pageId)
    return true
  }
  async function initialize() {
    if (!recoveryKey || !navigator.locks || !crypto.subtle) throw Error('Browser recovery unavailable')
    storage=window.localStorage
    cipher=await recoveryCipher(recoveryKey)
    slot=cipher.scope+crypto.randomUUID()
    if (stopped) return
    // Claim this editor’s slot. The browser releases the lock on navigation or
    // a crash, so a second live tab cannot claim or discard its working copy.
    navigator.locks.request(slot,()=>new Promise<void>(done=>{
      release=done
      if (stopped) done()
    })).catch(unavailable)
    const records=[]
    for (const name of Object.keys(storage)) {
      if (!name.startsWith(prefix) || name===logout) continue
      let expires
      try {expires=JSON.parse(storage.getItem(name)??'null')?.expires} catch {}
      if (!Number.isFinite(expires) || expires<Date.now()) {storage.removeItem(name);continue}
      if (name.startsWith(cipher.scope) && name!==slot) records.push({name,expires})
    }
    for (const {name} of records.sort((a,b)=>b.expires-a.expires)) {
      if (await navigator.locks.request(name,{ifAvailable:true},lock=>lock && offer(name))) break
    }
  }
  window.addEventListener('storage',event=>{if (event.key===logout || event.key===null) stop()})
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden && timer) {clearTimeout(timer);write()}
  })
  const ready=initialize().catch(()=>{stopped=true;unavailable()})
  return {checkpoint,stop,saved(revision:number){if (revision===read().change) clear();else checkpoint()}}
}
