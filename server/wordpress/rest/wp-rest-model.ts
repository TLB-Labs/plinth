import type {DB,Site,Entry,Author,Block} from '../../types.ts'
import {select} from '../../sqlite.ts'
import {isPublic,pageDate,slugify,textContent} from '../../../public/site/content.ts'
import {assigned,termsFor} from '../../../public/content/taxonomies.ts'
import {resolveBindings} from '../../../public/blocks/bindings.ts'
import {isEdge,layoutFor} from '../../../public/design/layouts.ts'
import {mediaURL,safeURL} from '../../../public/site/render.ts'
import {publicMediaSources} from '../../api/rest.ts'

export type TypeRow={slug:string;name:string;base:string;key?:string}
export type AuthorRow={id:number;slug:string;profile:Author;archive?:boolean}
export type EntryRow={id:number;slug:string;type:string;page:Entry;position:number;author:number;parent:number
  date:string;modified:string;terms:Map<string,number[]>;search?:string}
export type Group=TypeRow & {key:string;types:string[];hierarchical:boolean;items:TermRow[];byID:Map<number,TermRow>}
export type TermRow={id:number;name:string;slug:string;parent:number;description:string;count:number;group:Group}
export type Snapshot=ReturnType<typeof publicSnapshot>
export type MediaRow=ReturnType<Snapshot['media']>['items'][number]

// Resolve bindings before indexing text and media. A bound block can contain
// different fallback copy or a different image that readers never see.
function visiblePage(site:Site,page:Entry) {
  function blocks(items:Block[]):Block[] {
    return items.filter(b=>!b.hidden && b.type!=='nav' && !b.type.startsWith('plugin-')).map(item=>{
      const b=resolveBindings(site,page,item,{safeURL,mediaURL})
      return b.children?{...b,children:blocks(b.children)}:b
    })
  }
  const children=layoutFor(site,page)?page.children.filter(b=>!isEdge(b)):page.children
  return {...page,children:blocks(children)}
}

export function publicSnapshot(db:DB,site:Site) {
  const numbers=new Map(select(db,"SELECT kind,local,external FROM wordpress_ids WHERE kind IN ('post','user')",{kind:'text',local:'text',external:'number'}).all()
    .map(row=>[row.kind+':'+row.local,row.external]))
  const termIDs=new Map(select(db,'SELECT * FROM wordpress_public_terms',{kind:'text',slug:'text',external:'number'}).all().map(r=>[r.kind+':'+r.slug,r.external]))
  const pages=site.pages.filter(p=>isPublic(p)).map(p=>visiblePage(site,p))
  const authorIDs=new Set(pages.map(p=>p.authorId))
  const slugs=new Set()
  const users:AuthorRow[]=[]
  for(const profile of site.authors||[]) {
    const id=numbers.get('user:'+profile.id)
    if(!id || !authorIDs.has(profile.id)) continue
    let slug=slugify(profile.name)||'author'
    while(slugs.has(slug)) slug+='-'+id
    slugs.add(slug)
    users.push({id,slug,profile})
  }
  const byAuthor=new Map(users.map(row=>[row.profile.id,row]))
  const entries=pages.map((page,position):EntryRow=>({
    id:numbers.get('post:'+page.id)??0,type:page.type,parent:0,slug:page.slug,page,position,author:byAuthor.get(page.authorId||'')?.id||0,
    date:pageDate(page),modified:page.updatedAt||pageDate(page),terms:new Map()
  })).filter(row=>row.id)
  const byLocal=new Map(entries.map(row=>[row.page.id,row]))
  for(const row of entries) {
    row.parent=byLocal.get(row.page.parentId||'')?.id||0
    const author=byAuthor.get(row.page.authorId||'')
    if(author && row.page.type==='post') author.archive=true
  }

  // Taxonomy bases also become post fields and query parameters. A custom
  // taxonomy called "id" must not replace the numeric entry ID.
  const bases=new Set(('posts pages categories tags media users comments search types taxonomies '+
    'id date modified guid slug status type link title content excerpt author parent sticky format template '+
    'include exclude page offset order orderby after before context password').split(' '))
  function unique(slug:string,prefix:string) {
    while(bases.has(slug)) slug=prefix+'-'+slug
    bases.add(slug)
    return slug
  }
  const types:TypeRow[]=[{slug:'post',name:'Posts',base:'posts'},{slug:'page',name:'Pages',base:'pages'},{slug:'attachment',name:'Media',base:'media'}]
  for(const t of site.types||[]) {
    let slug=t.slug
    while(types.some(type=>type.slug===slug)) slug='type-'+slug
    types.push({slug,key:t.slug,name:t.name,base:unique(slug,'type')})
  }
  const typeName=(key:string)=>types.find(t=>t.base!=='media' && (t.key||t.slug)===key)?.slug??key
  for(const row of entries) row.type=typeName(row.page.type)
  const definitions=[
    {slug:'category',name:'Categories',base:'categories',key:'categories',types:['post'],hierarchical:true},
    {slug:'post_tag',name:'Tags',base:'tags',key:'tags',types:['post'],hierarchical:false},
    ...(site.taxonomies||[]).map(t=>({slug:t.slug,name:t.name,base:unique(t.slug,'taxonomy'),key:t.slug,types:t.types.map(typeName),hierarchical:t.hierarchical}))
  ]
  const taxonomies=definitions.map((definition):Group=>{
    const group:Group={...definition,items:[],byID:new Map()}
    const all=termsFor(site,group.key)
    const bySlug=new Map(all.map(t=>[t.slug,t]))
    const counts=new Map<string,number>()
    for(const row of entries) if(group.types.includes(row.type)) {
      const slugs=assigned(row.page,group.key)
      for(const slug of slugs) counts.set(slug,(counts.get(slug)||0)+1)
      row.terms.set(group.base,slugs.map(slug=>termIDs.get('term:'+group.slug+':'+slug)).filter(id=>id!==undefined))
    }
    // Include ancestors for navigation, never unused terms from a private post.
    for(const slug of counts.keys()) {
      const parent=bySlug.get(slug)?.parent
      if(parent && !counts.has(parent)) counts.set(parent,0)
    }
    const number=(slug?:string)=>slug && termIDs.get('term:'+group.slug+':'+slug)||0
    group.items=all.filter(t=>counts.has(t.slug) && number(t.slug)).map(t=>({
      id:number(t.slug),name:t.name,slug:t.slug,parent:number(t.parent)||0,description:t.description||'',count:counts.get(t.slug)??0,group
    }))
    group.byID=new Map(group.items.map(row=>[row.id,row]))
    return group
  })
  const sources=publicMediaSources({...site,pages})
  const alt=new Map<string,string>()
  function findImages(b:Pick<Block,'src'|'alt'|'type'|'items'|'children'>) {
    if(b.src && b.alt) alt.set(b.src,b.alt)
    if(b.type==='gallery') for(const item of b.items||[]) if(item.src && item.alt) alt.set(item.src,item.alt)
    for(const child of b.children||[]) findImages(child)
  }
  for(const page of pages) {
    if(page.featuredImage && page.imageAlt) alt.set(page.featuredImage,page.imageAlt)
    findImages(page)
  }
  const sourceList=JSON.stringify([...sources])
  function media() {
    // Do not expose upload names, private library titles, descriptions or usage.
    const items=select(db,`SELECT id,src,kind,mime,size,width,height,animated,created FROM media
      WHERE trashed=0 AND src IN (SELECT value FROM json_each(?))`,
      {id:'number',src:'text',kind:'mediaKind',mime:'text',size:'number',width:'number?',height:'number?',animated:'number',created:'text'}).all(sourceList)
      .map(item=>({...item,alt:alt.get(item.src)||'',slug:slugify(item.src.slice(item.src.lastIndexOf('/')+1).split('.')[0])}))
    return {items,bySrc:new Map(items.map(item=>[item.src,item]))}
  }
  const byID=new Map(entries.map(row=>[row.id,row]))
  const byUser=new Map(users.map(row=>[row.id,row]))
  return {site,types,taxonomies,users,byUser,entries,byID,byLocal,media}
}

export function matches(row:EntryRow,search:string) {
  if(!search) return true
  const p=row.page
  row.search??=[p.title,p.excerpt,textContent(p)].join(' ').toLowerCase()
  return row.search.includes(search)
}
