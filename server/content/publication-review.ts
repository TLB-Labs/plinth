import {isDeepStrictEqual as equal} from 'node:util'
import {permalink,publishable,status,isPublic,walkBlocks} from '../../public/site/content.ts'
import type {Entry,Site} from '../../types/content.ts'
import type {AddressNotice,PublicationReview} from '../../types/admin.ts'

type Change=PublicationReview['entries'][number]

function previous(page:Entry|undefined,now:number):Change['previous'] {
  if(!page) return 'Absent'
  const label=status(page,now)
  if(label==='Scheduled' && page.visibility==='private') return 'Private'
  if(label==='Scheduled' && page.visibility==='password') return 'Protected'
  return label==='Ready'?'Public':label
}

function content({createdAt,updatedAt,publishedAt,...entry}:Entry) {return entry}

// A withdrawn page can still supply part of a child's public path. A redirect
// records the original entry, while a literal link only records its address.
export function addressNotices(live:Site|null,next:Site,now:number,moved:ReadonlyMap<string,string>,single?:string) {
  const notices:AddressNotice[]=[]
  const before=new Map(live?.pages.map(p=>[p.id,p]))
  const after=new Map(next.pages.map(p=>[p.id,p]))
  const prior=new Map<string,string>()
  if(live) for(const page of live.pages) if(isPublic(page,now)) prior.set(permalink(live,page),page.id)
  const reused=new Map<string,Set<string>>()
  for(const page of next.pages) {
    const when=Math.max(now,Date.parse(page.publishAt||'') || now)
    if(!isPublic(page,when)) continue
    const path=permalink(next,page)
    const old=before.get(page.id)
    const changed=!old || !live || !isPublic(old,when) || permalink(live,old)!==path
    let hidden=false,withdrawn=false,child=false
    for(let parent=page.parentId;parent;) {
      const ancestor=after.get(parent)!
      if(parent===single) child=true
      if(!isPublic(ancestor,when)) {
        hidden=true
        const previous=before.get(parent)
        if(previous && isPublic(previous,when)) withdrawn=true
      }
      parent=ancestor.parentId
    }
    if(single && page.id!==single && !child) continue
    if(hidden && (changed || withdrawn)) notices.push({kind:'inherited',title:page.title,path})
    else if(child && changed) notices.push({kind:'moved',title:page.title,path})
    const owner=prior.get(path) || moved.get(path)
    if(changed && owner && owner!==page.id) reused.set(path,new Set())
  }
  if(!reused.size) return notices
  function check(value:string|undefined,source:string) {
    if(!value || typeof value!=='string') return
    const base=next.settings?.url
    if(base && value.startsWith(base+'/')) value=value.slice(base.length)
    if(!value.startsWith('/')) return
    const path=value.split(/[?#]/)[0].replace(/\/$/,'')
    try {reused.get(decodeURI(path).normalize('NFC'))?.add(source)} catch {}
  }
  for(const item of [...next.pages,...(next.templates||[]),...(next.patterns||[])]) {
    const source='name' in item?item.name:item.type==='template'?item.title:permalink(next,item)
    walkBlocks(item,block=>{
      check(block.url,source)
      if(Array.isArray(block.marks)) for(const mark of block.marks) check(mark?.href,source)
      if(Array.isArray(block.items)) for(const link of block.items) check(link?.url,source)
    })
  }
  for(const menu of next.menus||[]) for(const item of menu.items) if(!item.entryId) check(item.url,menu.name)
  for(const page of next.pages) {
    const path=permalink(next,page),links=reused.get(path)
    if(links) notices.push({kind:'reuse',path,title:page.title,links:[...links]})
  }
  return notices
}

// Use the committed snapshot, including withdrawn entries that the visitor index omits.
export function publicationChanges(live:Site|null,next:Site,now:number) {
  const before=new Map(live?.pages.map(p=>[p.id,p]))
  const after=new Map(next.pages.map(p=>[p.id,p]))
  const entries:Change[]=[]
  let total=0,expiry=now+15*60*1000
  for(const id of new Set([...after.keys(),...before.keys()])) {
    const old=before.get(id),page=after.get(id)
    const was=old && publishable(old),ready=page && publishable(page)
    if(!was && !ready) continue
    if(ready) total++
    // A scheduled boundary can change the reviewed audience without changing the draft version.
    for(const entry of [old,page]) {
      if(!entry?.publishAt || !publishable(entry)) continue
      const time=Date.parse(entry.publishAt)
      if(time>now) expiry=Math.min(expiry,time)
    }
    const from=old && live?permalink(live,old):undefined
    const path=page && ready?permalink(next,page):from!
    if(was && ready && from===path && equal(content(old),content(page))) continue
    const prior=previous(old,now)
    const visibility=page?.visibility||'public'
    const scheduled=ready && page.publishAt && Date.parse(page.publishAt)>now
    const kind:Change['kind']=!ready?'withdrawn':visibility!=='public'?'restricted':
      scheduled?'scheduled':prior==='Public'?'updated':'public'
    entries.push({id,title:ready?page.title:old!.title,path,previous:prior,kind,visibility,
      previousPath:from!==path?from:undefined,publishAt:scheduled?page.publishAt:undefined})
  }
  return {entries,total,...sharedChanges(live,next),timezone:next.settings?.timezone||'UTC',expiresAt:new Date(expiry).toISOString()}
}

export function sharedChanges(live:Site|null,next:Site) {
  const shared:string[]=[]
  function changed(label:string,...keys:(keyof Site)[]) {
    if(keys.some(key=>!equal(live?.[key],next[key]))) shared.push(label)
  }
  changed('Site details','name')
  changed('Settings','settings')
  changed('Theme','theme')
  changed('Styles','styles')
  changed('Plugins','plugins','pluginSettings')
  changed('Packages','packages')
  changed('Navigation','menus','primaryMenu')
  changed('Patterns','patterns')
  changed('Content types','types')
  changed('Taxonomies','categories','tags','taxonomies')
  const order=(pages:Entry[],other:Entry[])=>{
    const ids=new Set(other.map(p=>p.id))
    return pages.filter(p=>ids.has(p.id)).map(p=>p.id)
  }
  if(live && !equal(order(live.pages,next.pages),order(next.pages,live.pages))) shared.push('Entry order')
  const past=new Map(live?.templates?.map(t=>[t.id,t]))
  const proposed=new Map(next.templates?.map(t=>[t.id,t]))
  const templates:string[]=[]
  for(const id of new Set([...proposed.keys(),...past.keys()])) {
    const a=past.get(id),b=proposed.get(id)
    if(!equal(a,b)) templates.push((b||a)!.title)
  }
  return {shared,templates}
}
