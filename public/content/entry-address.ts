import type {Entry,Site} from '../../types/content.ts'
import {isPublic,permalink,reserved,slugKey,slugs} from '../site/content.ts'
import {t} from '../admin/admin-i18n.ts'

export function pageParents(site:Site,page:Entry) {
  const byId=new Map(site.pages.map(row=>[row.id,row]))
  return site.pages.filter(row=>{
    if(row.type!=='page' || !row.slug || row.trashedAt) return false
    let parent:Entry|undefined=row
    for(let depth=1;parent;depth++) {
      if(depth>=32 || parent.id===page.id) return false
      parent=parent.parentId?byId.get(parent.parentId):undefined
    }
    return true
  })
}

export function addressError(site:Site,page:Entry) {
  if(!page.slug && page.id===site.pages[0]?.id) return ''
  if(!slugs.test(page.slug) || page.slug!==page.slug.normalize('NFC'))
    return t('Use lower-case letters, numbers and single hyphens between words.')
  if(reserved.has(page.slug)) return t('“{slug}” is reserved by Plinth. Choose another URL slug.',{slug:page.slug})
  const seen=new Set([page.id])
  let parent=page.parentId
  while(parent) {
    if(seen.has(parent)) return t('This would create a circular parent relationship.')
    if(seen.size>=32) return t('Choose a parent closer to the top level.')
    seen.add(parent)
    const row=site.pages.find(p=>p.id===parent)
    if(!row || row.type!=='page') return t('Choose an available parent page.')
    parent=row.parentId
  }
  const path=permalink(site,page)
  const other=site.pages.find(row=>row.id!==page.id && (slugKey(row)===slugKey(page) || permalink(site,row)===path))
  if(other) {
    const location=permalink(site,other)
    const message=location===path?'“{title}” already uses {path}. Change the slug or parent.':
      '“{title}” at {path} already uses that slug. Choose a different slug.'
    return t(message,{title:other.title,path:location})+(other.trashedAt?' '+t('Check Trash.'):'')
  }
  if(page.type==='page') {
    const branch=descendants(site,new Set([page.id]))
    if(branch.length) {
      const paths=new Map(branch.map(child=>[permalink(site,child),child.id]))
      for(const row of site.pages) {
        const url=permalink(site,row)
        if(paths.has(url) && paths.get(url)!==row.id)
          return t('“{title}” already uses {path}. Change the slug or parent.',{title:row.title,path:url})
      }
    }
  }
  return ''
}

// Public children keep their own availability even if a parent is withdrawn.
function descendants(site:Site,ids:Set<string>) {
  const children=new Map<string,Entry[]>()
  for(const page of site.pages) if(page.parentId) {
    const branch=children.get(page.parentId) || []
    branch.push(page)
    children.set(page.parentId,branch)
  }
  const pending=new Set(ids),branch:Entry[]=[]
  for(const id of pending) for(const page of children.get(id)||[]) {
    if(pending.has(page.id)) continue
    pending.add(page.id)
    branch.push(page)
  }
  return branch
}

export function childPaths(site:Site,ids:Set<string>) {
  return descendants(site,ids).filter(p=>isPublic(p)).map(p=>permalink(site,p))
}

export function childNotice(paths:string[]) {
  return paths.length?t('These child pages stay public and include the parent address.')+' '+paths.join(', '):''
}
