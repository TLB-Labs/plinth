import type {Entry,Site,Term} from '../../types/content.ts'
import {reserved,slugs,walkBlocks} from '../site/content.ts'

export function validTaxonomySlug(value:unknown):value is string {
  return typeof value==='string' && value.length<=60 && value===value.normalize('NFC') &&
    slugs.test(value) && !reserved.has(value) && !['categories','tags','constructor','prototype'].includes(value)
}
export const taxonomyFor=(site:Pick<Site,"taxonomies">,key:string)=>site.taxonomies?.find(t=>t.slug===key)
export const attached=(site:Pick<Site,"taxonomies">,type:string)=>(site.taxonomies||[]).filter(t=>t.types.includes(type))
export const termBase=(key:string)=>key==='categories'?'/category/':key==='tags'?'/tag/':'/taxonomy/'+key+'/'
export const termsFor=(site:Pick<Site,'taxonomies'|'categories'|'tags'>,key:string)=>key==='categories'||key==='tags'?site[key]||[]:taxonomyFor(site,key)?.terms||[]
export const assigned=(p:Pick<Entry,'categories'|'tags'|'terms'>,key:string)=>key==='categories'||key==='tags'?p[key]||[]:p.terms?.[key]||[]

export function renameTerm(site:Site,key:string,previous:string,slug:string) {
  const native=['categories','tags'].includes(key)
  if(key==='categories' && site.settings?.defaultCategory===previous) site.settings.defaultCategory=slug
  for(const t of termsFor(site,key)) if(t.parent===previous) t.parent=slug
  for(const p of site.pages) {
    const group=key==='categories'||key==='tags'?p[key]:p.terms?.[key]
    if(group) {
      const removed=group.includes(previous)
      const next=group.map(value=>value===previous?slug:value).filter(Boolean)
      if(key==='categories'||key==='tags') p[key]=next
      else if(p.terms) p.terms[key]=next
      if(removed && key==='categories' && p.type==='post' && !next.length && site.settings?.defaultCategory) next.push(site.settings.defaultCategory)
    }
  }
  const prop=key==='tags'?'tag':key==='categories'?'category':'term'
  for(const root of [...site.pages,...(site.patterns||[]),...(site.templates||[])]) walkBlocks(root,b=>{
    if(b.type==='posts' && (native || b.taxonomy===key) && b[prop]===previous) b[prop]=slug
  })
}

export function validateTaxonomies(site:Pick<Site,'taxonomies'|'pages'>,types:ReadonlySet<string>,check:(ok:unknown,message:string)=>void,validateHierarchy:(terms:Term[],id:'slug',parent:'parent')=>void) {
  const keys=new Map<string,{types:string[],values:Set<string>}>()
  check(site.taxonomies==null || Array.isArray(site.taxonomies),'Choose valid taxonomies.')
  const named=(value:unknown,n:number)=>typeof value==='string' && value.trim() && value.length<=n
  for(const t of site.taxonomies||[]) {
    check(validTaxonomySlug(t?.slug) && !keys.has(t.slug) && named(t.name,80) && named(t.singular,80),
      'Choose a unique taxonomy URL and valid singular and plural names.')
    check(Array.isArray(t.types) && t.types.length && new Set(t.types).size===t.types.length && t.types.every(type=>types.has(type)),
      'Select one or more existing content types for this taxonomy.')
    check(typeof t.hierarchical==='boolean' && Array.isArray(t.terms),'Check the taxonomy structure.')
    const values=new Set<string>()
    for(const term of t.terms) {
      check(named(term?.name,150) && named(term.slug,250) && slugs.test(term.slug) && term.slug.normalize('NFC')===term.slug &&
        !values.has(term.slug) && (!term.parent || t.hierarchical) &&
        (term.description==null || typeof term.description==='string' && term.description.length<=30000),
        'Choose a unique term URL, name and a supported parent.')
      values.add(term.slug)
    }
    validateHierarchy(t.terms,'slug','parent')
    keys.set(t.slug,{types:t.types,values})
  }
  for(const p of site.pages) if(p?.terms!=null) {
    check(typeof p.terms==='object' && !Array.isArray(p.terms),'Check entry terms.')
    for(const [key,list] of Object.entries(p.terms)) {
      const definition=keys.get(key)
      check(definition?.types.includes(p.type) && Array.isArray(list) && new Set(list).size===list.length && list.every(slug=>definition.values.has(slug)),
        'Select existing terms from a taxonomy attached to this content type.')
    }
  }
}
