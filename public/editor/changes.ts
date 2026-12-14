import type {DraftPatch} from '../../types/admin.ts'
import type {Site,Entry,Pattern} from '../../types/content.ts'

// Stored snapshots are immutable. Share unchanged page trees between undo steps.
export function captureSite(site:Site,previous?:Site,copies?:WeakMap<Entry,Entry>):Site {
  if(site.pages.length<10) return structuredClone(site)
  if(!previous) {
    const saved=structuredClone(site)
    if(copies) site.pages.forEach((page,i)=>copies.set(page,saved.pages[i]))
    return saved
  }
  const byId=new Map(previous.pages.map(p=>[p.id,p]))
  const {pages,...metadata}=site
  return {...structuredClone(metadata),pages:pages.map(page=>{
    const cached=copies?.get(page)
    if(cached) return cached
    const old=byId.get(page.id)
    const saved=old && JSON.stringify(old)===JSON.stringify(page)?old:structuredClone(page)
    copies?.set(page,saved)
    return saved
  })}
}

// The builder edits one entry in place. Linked pattern operations invalidate
// every additional entry they touch. All other page replacements use fresh objects.
export function editorSnapshots() {
  const copies=new WeakMap<Entry,Entry>()
  function restore(saved:Site,working:Site):Site {
    if(saved.pages.length<10) return structuredClone(saved)
    const originals=new Map(working.pages.map(page=>[copies.get(page),page]))
    const {pages,...metadata}=saved
    return {...structuredClone(metadata),pages:pages.map(item=>{
      const current=originals.get(item)
      if(current) return current
      const page=structuredClone(item)
      copies.set(page,item)
      return page
    })}
  }
  return {capture:(site:Site,previous?:Site)=>captureSite(site,previous,copies),changed:(page:Entry|Pattern)=>'type' in page && copies.delete(page),restore}
}

type DraftPayload=({site:Site;patch?:never}|{site?:never;patch:DraftPatch}) & {removed?:string[]}
export function draftPayload(base:Site,site:Site):DraftPayload {
  const {pages,...metadata}=site
  const {pages:old,...previous}=base
  const orderChanged=old.length!==pages.length || pages.some((page,i)=>old[i].id!==page.id)
  const remaining=orderChanged && new Set(pages.map(p=>p.id))
  const removed=remaining?old.filter(p=>!remaining.has(p.id)).map(p=>p.id):[]
  const changes=removed.length?{removed}:{}
  if(old.length<10) return {site,...changes}
  const before=new Map(old.map(p=>[p.id,p]))
  const entries=pages.filter(page=>{
    const original=before.get(page.id)
    return original!==page && (!original || JSON.stringify(original)!==JSON.stringify(page))
  })
  if(entries.length===pages.length) return {site,...changes}
  const patch:DraftPatch={entries}
  if(orderChanged) patch.order=pages.map(p=>p.id)
  if(JSON.stringify(metadata)!==JSON.stringify(previous)) patch.metadata=metadata
  return {patch,...changes}
}
