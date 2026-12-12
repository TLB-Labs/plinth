import type {Block} from '../../types/blocks.ts'
import type {Site,Entry,Template} from '../../types/content.ts'
import {block,section,id,copy} from '../blocks/model.ts'
import {queryPosts,walkBlocks,postFormats} from '../site/content.ts'

export function scopes(site:Pick<Site,'types'|'taxonomies'>) {
  return [
    ['front-page','Front page','Only the home page.'],
    ['posts-index','Posts page','Latest posts on the home page or a page chosen under Reading.'],
    ['single-page','Pages','Standard pages without an individual override.'],
    ['single-post','Posts','The layout around each article.'],
    ...(site.types||[]).map(t=>['single-'+t.slug,t.name,'Individual entries of this type.']),
    ['archive','All archives','The posts archive and any collection without a specific template.'],
    ['category','Category archives','Entries grouped by category.'],
    ['tag','Tag archives','Entries sharing a tag.'],
    ['format','Post format archives','All posts that use a particular format.'],
    ...(site.taxonomies||[]).map(t=>['taxonomy-'+t.slug,t.name+' archives','Entries sharing a '+(t.singular||t.name).toLowerCase()+' term.']),
    ['author','Author archives','An author’s profile and posts.'],
    ['date','Date archives','Posts from a month or year.'],
    ...(site.types||[]).map(t=>['type-'+t.slug,t.name+' archive','The public collection for this type.']),
    ['search','Search results','Results for a visitor’s search.'],
    ['not-found','404 page','When a visitor opens an unknown address.'],
    ['query-card','Query card','Repeat a custom design for each result in a post list or archive.'],
    ['custom','Individual entries','Assign this layout in page or post settings.'],
    ...postFormats.slice(1).map(([key,name])=>['format-'+key,name+' posts','Use instead of the Posts template for this format.'])
  ]
}
export const isSingle=(slug:string)=>slug==='custom' || slug==='front-page' || slug.startsWith('single-') || slug.startsWith('format-')
export const isTemplate=(page:unknown):page is Template=>!!page && typeof page==='object' && 'type' in page && page?.type==='template'
export const layoutOnly=new Set(['post-content','query-results','query-pagination','archive-description','query-count'])
export function validScope(item:Pick<Entry,'type'|'slug'>,key:string) {
  if(isTemplate(item) && item.slug==='query-card') return !layoutOnly.has(key) && !['page-break','more','posts','comments','tabs','accordion','playlist'].includes(key)
  if(['page-break','more'].includes(key)) return !isTemplate(item)
  if(!layoutOnly.has(key)) return true
  if(!isTemplate(item)) return false
  if(isSingle(item.slug)) return key==='post-content'
  return item.slug!=='not-found' && key!=='post-content'
}
export function layoutFor(site:Pick<Site,'templates'>,page:Partial<Entry>) {
  if(!page.id || isTemplate(page) || page.layoutId==='standalone') return
  const list=site.templates||[]
  const custom=list.find(item=>item.enabled && item.id===page.layoutId && item.slug==='custom')
  if(custom) return custom
  if(!page.slug) {
    const front=list.find(item=>item.enabled && item.slug==='front-page')
    if(front) return front
  }
  if(page.type==='post' && page.postFormat) {
    const format=list.find(item=>item.enabled && item.slug==='format-'+page.postFormat)
    if(format) return format
  }
  return list.find(item=>item.enabled && item.slug==='single-'+page.type)
}
export function archiveLayout(site:Pick<Site,'templates'>,key:string) {
  const layout=(slug:string)=>site.templates?.find(item=>item.enabled && item.slug===slug)
  return layout(key) || (!['search','not-found'].includes(key)?layout('archive'):null)
}
export const isEdge=(b:Pick<Block,'kind'|'name'>)=>['header','footer'].includes(b.kind||'') || b.name==='Footer'
export function missingSlot(item:Pick<Entry,'children'|'slug'|'title'>) {
  if(['not-found','query-card'].includes(item.slug)) return ''
  const single=isSingle(item.slug)
  const slot=single?'post-content':'query-results'
  let count=0
  function visit(b:Pick<Block,'type'|'hidden'|'children'>) {
    if(b.hidden) return
    if(b.type===slot) count++
    if(b.children) b.children.forEach(visit)
  }
  item.children.forEach(visit)
  return count===1?'':'Use exactly one visible '+(single?'Entry content':'Query results')+' block in “'+item.title+'”.'
}
export function validateTemplates(site:Pick<Site,'types'|'taxonomies'|'templates'>,validateNode:(item:Template,depth:number)=>void,check:(condition:unknown,message:string)=>void) {
  if(site.templates===undefined) return
  check(Array.isArray(site.templates),'Invalid template list')
  const used=new Set<string>()
  const known=new Set(scopes(site).map(s=>s[0]))
  for(const item of site.templates) {
    check(isTemplate(item) && known.has(item.slug) && typeof item.enabled==='boolean' && typeof item.title==='string' && item.title.trim() && item.title.length<=120,'Choose a valid template and name')
    check(!used.has(item.slug) || ['custom','query-card'].includes(item.slug),'Only one template is allowed for this location')
    used.add(item.slug)
    validateNode(item,0)
    walkBlocks(item,b=>check(validScope(item,b.type),'This block is not available in this template'))
  }
}
export function newLayout(site:Pick<Site,'pages'>,slug:string,title:string) {
  const edges=site.pages[0].children
  const header=edges.find(b=>b.kind==='header'),footer=edges.find(b=>b.kind==='footer'||b.name==='Footer')
  const item:Template={id:id(),type:'template',slug,title,enabled:true,children:[]}
  if(slug==='query-card') {
    item.children.push(section('Entry card',[
      block('featured-image',{link:true,radius:10}),block('post-date',{dateKind:'published',size:14}),
      block('post-title',{level:2,size:32,link:true}),block('post-excerpt',{size:17,automatic:true}),
      block('post-link',{linkLabel:'Read more ↗',direction:'current',size:16})
    ],{padding:[0,0,0,0],gap:14}))
    return item
  }
  if(header) item.children.push(copy(header))
  if(isSingle(slug)) {
    item.children.push(block('post-content',{name:'Entry content',locked:true}))
  } else if(slug==='not-found') {
    item.children.push(section('Page not found',[
      block('paragraph',{text:'404',weight:610,size:17}),
      block('heading',{text:'Page not found',level:1,size:65}),
      block('paragraph',{text:'Try a search, or return to the home page.',size:20}),
      block('search',{placeholder:'Search this site'}),block('link',{text:'Return home',url:'/',arrow:true})
    ],{padding:[90,85,110,85],gap:20}))
  } else {
    const intro:Block[]=[block('post-title',{level:1,size:58})]
    if(slug==='search') intro.push(block('search',{placeholder:'Search this site'}))
    else intro.push(block('archive-description',{size:20}))
    item.children.push(section('Collection',[
      ...intro,block('query-results',{showImage:true,showDate:true,showExcerpt:true,locked:true}),
      block('query-pagination')
    ],{padding:[60,75,90,75],gap:26}))
  }
  if(footer) item.children.push(copy(footer))
  return item
}
export function samples(site:Pick<Site,'pages'>,template:Pick<Entry,'slug'>) {
  if(template.slug==='front-page') return [site.pages[0]]
  if(template.slug.startsWith('format-')) return site.pages.filter(p=>p.type==='post' && p.postFormat===template.slug.slice(7) && !p.trashedAt)
  if(template.slug==='query-card') return [...site.pages.filter(p=>p.type==='post'&&!p.trashedAt),...site.pages.filter(p=>p.type!=='post'&&!p.trashedAt)]
  const type=template.slug.startsWith('single-')?template.slug.slice(7):''
  return site.pages.filter(p=>!p.trashedAt && (!type||p.type===type))
}
export function sampleContext(site:Site,item:Pick<Entry,'slug'|'title'>,example?:string):{page:Entry,rows?:Entry[],query?:string} {
  if(isSingle(item.slug) || item.slug==='query-card') {
    const candidates=samples(site,item)
    return {page:candidates.find(p=>p.id===example) || candidates[0] ||
      {id:'',type:item.slug.startsWith('format-')?'post':item.slug.slice(7),postFormat:item.slug.startsWith('format-')?item.slug.slice(7):undefined,title:'Example entry',children:[],slug:'example'}}
  }
  const rows=queryPosts(site,{postType:item.slug.startsWith('type-')?item.slug.slice(5):'post',limit:site.settings?.postsPerPage||10})
  const labels:Record<string,string|undefined>={'archive':'All posts','posts-index':site.pages.find(p=>p.id===site.settings?.postsPageId)?.title || 'Latest posts','author':site.authors?.[0]?.name,'category':site.categories?.[0]?.name,
    'tag':site.tags?.[0]?.name,'search':'Search results','not-found':'Page not found','date':'Archive'}
  const title=labels[item.slug] || item.title
  return {page:{id:'',type:'',slug:'',title,description:site.settings?.tagline || '',children:[]},rows,query:item.slug==='search'?'':undefined}
}
