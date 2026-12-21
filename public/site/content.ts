type PageSet=Pick<Site,'pages'|'settings'|'categories'|'taxonomies'>
type Readable=Pick<Partial<Block>,'type'|'name'|'hidden'|'kind'|'text'|'children'|'html'|'caption'|'alt'|'items'|'rows'>
type DateSite=Pick<Site,'settings'>
type EntryList={rows:Entry[],positions:Map<string,number>}
import type {Block} from '../../types/blocks.ts'
import type {PluginPackage} from '../../types/extensions.ts'
import type {Entry,Site,Term} from '../../types/content.ts'
import {cleanHTML} from './html.ts'
import {locale} from './i18n.ts'

// Shared between the editor, dashboard, publisher and content API.
export const reserved = new Set(['admin','api','uploads','plugins','images','icons','fonts','feed','search','category','tag','author','archive','page','sitemap','login','network','type','template','taxonomy','preview'])
export const postFormats=['standard','aside','gallery','link','image','quote','status','video','audio','chat'].map(key=>[key,key[0].toUpperCase()+key.slice(1)])
export const validPostFormat=(key:unknown)=>postFormats.some(([value])=>key===value)
export const slugs = /^(?:[\p{Ll}\p{Lo}\p{Lm}\p{N}][\p{Ll}\p{Lo}\p{Lm}\p{N}\p{M}]*)(?:-[\p{Ll}\p{Lo}\p{Lm}\p{N}][\p{Ll}\p{Lo}\p{Lm}\p{N}\p{M}]*)*$/u
export function slugify(value:unknown) {
  return String(value).toLowerCase().normalize('NFKD').replace(/(\p{Script=Latin})\p{M}+/gu,'$1').normalize('NFC')
    .replace(/[^\p{Ll}\p{Lo}\p{Lm}\p{N}\p{M}]+/gu,'-').replace(/(^|-)\p{M}+/gu,'$1').replace(/-+/g,'-').replace(/^-|-$/g,'')
}
// Only child pages have a parent. All other entries share the flat slug namespace.
export const slugKey=({slug,parentId}:Pick<Entry,'slug'|'parentId'>)=>parentId?parentId+'/'+slug:slug
export function nextSlug(site:PageSet, title:string, parentId?:string) {
  const root = slugify(title) || 'entry'
  let slug=root, n=2
  while (reserved.has(slug) || site.pages.some(p=>p.slug===slug && (p.parentId||'')===(parentId||''))) slug=root+'-'+n++
  return slug
}
export function publishable(p:Partial<Entry>) {
  return !p.trashedAt && !p.draft && !p.pending
}
export function available(p:Partial<Entry>, now=Date.now()) {
  return publishable(p) && (!p.publishAt || Date.parse(p.publishAt)<=now)
}
export function isPublic(p:Partial<Entry>, now?:number) {
  return available(p,now) && (!p.visibility || p.visibility==='public')
}
export function postsIndex(site:DateSite,p:Partial<Entry>) {
  if(p.type!=='page') return false
  return site.settings?.homeMode==='latest' ? p.slug==='' : !!p.id && site.settings?.postsPageId===p.id
}
export function status(p:Partial<Entry>, now=Date.now()) {
  if (p.trashedAt) return 'Trash'
  if (p.pending) return 'In review'
  if (p.draft) return 'Draft'
  if (p.publishAt && Date.parse(p.publishAt)>now) return 'Scheduled'
  if (p.visibility==='private') return 'Private'
  if (p.visibility==='password') return 'Protected'
  return 'Ready'
}
export function pageDate(p:Partial<Entry>) {
  return p.publishAt || p.publishedAt || p.createdAt || ''
}
export function sortPosts<T extends Pick<Entry,'title'|'sticky'|'publishAt'|'publishedAt'|'createdAt'>>(list:T[]) {
  return [...list].sort((a,b)=>Number(!!b.sticky)-Number(!!a.sticky) ||
    pageDate(b).localeCompare(pageDate(a)) || a.title.localeCompare(b.title))
}
const formatters=new Map<string,Intl.DateTimeFormat>()
function formatter(locale:string,options:Intl.DateTimeFormatOptions) {
  const key=locale+JSON.stringify(options)
  if(!formatters.has(key)) {
    if(formatters.size>=64) formatters.delete(formatters.keys().next().value!)
    formatters.set(key,new Intl.DateTimeFormat(locale,options))
  }
  return formatters.get(key)!
}
export function dateLabel(site:DateSite, date:string|number|Date|undefined, withTime=false) {
  if (!date) return ''
  const options:Intl.DateTimeFormatOptions={timeZone:site.settings?.timezone || 'UTC', dateStyle:site.settings?.dateStyle || 'medium'}
  if(withTime) options.timeStyle=site.settings?.clock || 'short'
  return formatter(locale(site),options).format(new Date(date))
}
export function calendarParts(site:DateSite, date:string|Date|number) {
  const options:Intl.DateTimeFormatOptions={timeZone:site.settings?.timezone || 'UTC',year:'numeric',month:'2-digit',day:'2-digit'}
  return Object.fromEntries(formatter('en-GB',options).formatToParts(new Date(date)).map(p=>[p.type,p.value]))
}
export function permalink(site:PageSet,p:Entry):string {
  const cached=publishedLinks.get(site)?.get(p.id)
  if(cached) return cached
  if(!p.slug) return '/'
  if(p.type==='page') {
    const parts=[p.slug]
    let parent=p.parentId
    while(parent && parts.length < 32) {
      const row=site.pages.find(entry=>entry.id===parent)
      if(!row?.slug) break
      parts.unshift(row.slug)
      parent=row.parentId
    }
    return '/'+parts.join('/')
  }
  if(p.type!=='post') return '/'+p.type+'/'+p.slug
  const structure=site.settings?.permalink || '/:slug'
  if(structure==='/:slug') return '/'+p.slug
  const parts=calendarParts(site,pageDate(p) || '1970-01-01')
  const values:Record<string,string>={...parts,slug:p.slug,id:p.id,category:p.categories?.[0]||'uncategorized',author:p.authorId || 'local'}
  return structure.replace(/:([a-z]+)/g,(_,key)=>values[key])
}
export const pageLabel=(site:PageSet,p:Entry)=>p.parentId?p.title+' · '+permalink(site,p):p.title
export function walkBlocks(root:{children?:Block[]}, fn:(block:Block)=>void):void {
  for (const child of root.children || []) {
    fn(child)
    if (child.children) walkBlocks(child,fn)
  }
}
export function textContent(page:Readable,stopAtMore=false) {
  const words:string[]=[]
  let finished=false
  function read(b:Readable):void {
    if (finished || b.hidden || b.kind==='header' || b.type==='nav' || b.kind==='footer' || b.name==='Footer') return
    if(stopAtMore && b.type==='more') {finished=true;return}
    if(b.type==='classic' || b.type==='custom-html') words.push(cleanHTML(b.html))
    if (b.text) words.push(b.text)
    if (b.caption) words.push(b.caption)
    if (b.alt) words.push(b.alt)
    if (b.items && Array.isArray(b.items)) for(const item of b.items) {
      if(typeof item==='string') words.push(item)
      else {
        if(item?.title) words.push(item.title)
        if(item?.text) words.push(item.text)
        if(item?.caption) words.push(item.caption)
      }
    }
    if(Array.isArray(b.rows)) for (const row of b.rows) if(Array.isArray(row)) words.push(...row)
    b.children?.forEach(read)
  }
  read(page)
  return words.join(' ').replace(/\s+/g,' ').trim()
}
export function excerpt(page:Partial<Entry>, max=180) {
  const body=page.excerpt || page.description || textContent(page,true)
  return body.length<=max ? body : body.slice(0,max).replace(/\s+\S*$/,'')+'…'
}
export function termBranch(terms:Term[]|undefined,slug:string) {
  const result=new Set([slug])
  for(const parent of result) for(const item of terms || []) if(item.parent===parent) result.add(item.slug)
  return result
}
export const categoryBranch=(site:Pick<Site,'categories'>,slug:string)=>termBranch(site.categories,slug)
// Each publication is immutable. Mutable editor objects are never cached.
const publishedLists=new WeakMap<PageSet,Map<string,EntryList>>()
const publishedLinks=new WeakMap<PageSet,Map<string,string>>()
export function indexPublication(site:PageSet,source=site) {
  const lists=new Map<string,EntryList>()
  for(const entry of site.pages) {
    if(!lists.has(entry.type)) lists.set(entry.type,{rows:[],positions:new Map<string,number>()})
    lists.get(entry.type)!.rows.push(entry)
  }
  for(const list of lists.values()) {
    list.rows=sortPosts(list.rows)
    list.rows.forEach((entry,i)=>list.positions.set(entry.id,i))
  }
  publishedLists.set(site,lists)
  const links=new Map(site.pages.map(p=>[p.id,permalink(source,p)]))
  publishedLinks.set(site,links)
  return links
}
export function adjacent(site:PageSet,page:Entry) {
  const list=publishedLists.get(site)?.get(page.type)
  const rows=list?.rows || queryPosts(site,{postType:page.type})
  const i=list?list.positions.get(page.id):rows.findIndex(p=>p.id===page.id)
  return i===undefined||i<0 ? {} : {previous:rows[i+1],next:rows[i-1]}
}
export function queryPosts(site:PageSet,options:Partial<Block>={}) {
  const type=options.postType||'post'
  const branch=options.category && categoryBranch(site,options.category)
  const taxonomy=options.term && site.taxonomies?.find(t=>t.slug===options.taxonomy)
  const terms=taxonomy && termBranch(taxonomy.terms,options.term!)
  if(options.term && !taxonomy) return []
  let rows=publishedLists.get(site)?.get(type)?.rows || sortPosts(site.pages.filter(p=>p.type===type && isPublic(p)))
  const format=type==='post' && options.postFormat
  if(format || branch || terms || options.tag || options.authorId || options.exclude) rows=rows.filter(p=>
    (!format || (p.postFormat||'standard')===format) &&
    (!terms || p.terms?.[taxonomy.slug]?.some(t=>terms.has(t))) &&
    (!branch || p.categories?.some(c=>branch.has(c))) && (!options.tag || p.tags?.includes(options.tag)) &&
    (!options.authorId || p.authorId===options.authorId) && (!options.exclude || p.id!==options.exclude))
  if (options.sort==='oldest') rows=[...rows].reverse()
  if (options.sort==='title') rows=[...rows].sort((a,b)=>a.title.localeCompare(b.title))
  return options.limit ? rows.slice(0,options.limit) : rows
}
export const publicFieldKey=(key:string)=>/^[a-zA-Z][\w-]*$/.test(key) && key!=='prototype' && !Object.hasOwn(Object.prototype,key)

export interface PublicEntryQuery {
  type?:string
  category?:string
  sort?:'newest'|'oldest'|'title'
  fields?:readonly string[]
  details?:boolean
}

export type PublicEntry=Pick<Entry,'id'|'title'> & {fields:Partial<Record<string,string>>}
export type PublicEntryDetails=PublicEntry & {slug:string;url:string;date:string}

export function entryFields(page:Entry,keys:readonly string[]) {
  const values:PublicEntry['fields']={}
  for(const key of keys) {
    if(page.fields && publicFieldKey(key) && Object.hasOwn(page.fields,key)) values[key]=page.fields[key]
  }
  return values
}

// Keep the projection independent of the mutable draft and the release index.
// Callers can stop after enough usable rows, even when some values are missing.
export function publicEntries(site:PageSet,query:PublicEntryQuery & {details:true}):Generator<PublicEntryDetails>
export function publicEntries(site:PageSet,query?:PublicEntryQuery):Generator<PublicEntry>
export function* publicEntries(site:PageSet,{type,category,sort,fields=[],details}:PublicEntryQuery={}) {
  for(const page of queryPosts(site,{postType:type,category,sort})) {
    if(!isPublic(page)) continue
    const row={id:page.id,title:page.title,fields:entryFields(page,fields)}
    yield details?{...row,slug:page.slug,url:permalink(site,page),date:pageDate(page)}:row
  }
}

export function relink(site:Site, previous:PageSet, includePage:(page:Entry)=>boolean=()=>true) {
  const targets=new Map(site.pages.map(p=>[p.id,permalink(site,p)]))
  const changes=new Map<string,string>()
  for (const p of previous.pages) {
    const from=permalink(previous,p), to=targets.get(p.id)
    if(to && from!=='/' && to!==from) changes.set(from,to)
  }
  if(!changes.size) return
  function update<K extends string>(item:Partial<Record<K,string>>,key:K) {
    const url=item[key]
    if(typeof url!=='string' || !url.startsWith('/')) return
    const path=url.split(/[?#]/)[0]
    let decoded=path
    if(path.includes('%')) try {decoded=decodeURI(path).normalize('NFC')} catch {}
    if(changes.has(decoded)) item[key]=changes.get(decoded)+url.slice(path.length)
  }
  const visit=(b:Block)=>{
    update(b,'url')
    if(b.type==='social-icons' && Array.isArray(b.items)) for(const item of b.items) if(item) update(item,'url')
    if(b.type?.startsWith('plugin-') && b.values) {
      const pkg=site.packages?.find((p):p is PluginPackage=>p.kind==='plugin' && p.id===b.type.slice(7))
      for(const f of pkg?.block?.fields||[]) if(f.type==='url' && b.values[f.key]!=null) update(b.values,f.key)
    }
    if(Array.isArray(b.marks)) for(const mark of b.marks) if(mark) update(mark,'href')
  }
  for (const page of site.pages) if(includePage(page)) walkBlocks(page,visit)
  for (const tree of [...(site.patterns||[]),...(site.templates||[])]) walkBlocks(tree,visit)
  for (const menu of site.menus || []) for (const item of menu.items) if(!item.literal) update(item,'url')
}
