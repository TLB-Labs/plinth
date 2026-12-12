import {createHash} from 'node:crypto'
import {check} from '../input.ts'
import {select} from '../sqlite.ts'
import {calendarParts,categoryBranch,isPublic,pageDate,permalink,validPostFormat} from '../../public/site/content.ts'
import {escape,mediaURL} from '../../public/site/render.ts'
import {discussionOn} from '../../public/blocks/comment-blocks.ts'
import {menuDepth} from '../../public/content/menu-model.ts'
import {termBase} from '../../public/content/taxonomies.ts'
import {menuURL} from './wordpress-navigation.ts'
import {exportHTML} from './html-blocks.ts'
import {fieldAllowed,slug} from './fields.ts'
import type {Block,DB,Entry,Pattern,Site,Term} from '../types.ts'
import type {ExportReport} from '../../types/transfer.ts'
import type {TransferAccounts,LibraryFile} from './transfer.ts'

const wxrStatus = (p:Entry)=>p.trashedAt?'trash':p.visibility==='password'?'protected':p.pending?'pending':
  p.draft?'draft':p.visibility==='private'?'private':Date.parse(p.publishAt || '')>Date.now()?'future':'publish'
// IDs must stay stable when a later export uses different filters.
const wpId = (key:string)=>parseInt(createHash('sha256').update(key).digest('hex').slice(0,12),16)+1
const stamp = (value:string|number|Date)=>new Date(value).toISOString().slice(0,19).replace('T',' ')
const cdata = (value:unknown)=>'<![CDATA['+String(value ?? '').replaceAll(']]>',']]]]><![CDATA[>')+']]>'
const postmeta = (key:string,value:unknown)=>'<wp:postmeta><wp:meta_key>'+cdata(key)+'</wp:meta_key><wp:meta_value>'+cdata(value)+'</wp:meta_value></wp:postmeta>'

function selection(site:Site,accounts:TransferAccounts,params:URLSearchParams) {
  const type=params.get('type') || ':standard', category=params.get('category'), author=params.get('author')
  const from=params.get('from'), to=params.get('to'), status=params.get('status')
  const types=[['post','Posts'],['page','Pages'],...(site.types || []).map(t=>[t.slug,t.name])]
  check([':standard',':all'].includes(type) || types.some(([key])=>key===type),'Choose an existing content type.')
  check(!status || ['publish','draft','private','protected','pending','future','trash'].includes(status),'Choose a valid status.')
  for(const day of [from,to]) if(day) check(/^\d{4}-\d\d-\d\d$/.test(day) && Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().startsWith(day),'Choose valid dates.')
  check(!from || !to || from<=to,'The start date must be on or before the end date.')
  const categories=(site.categories || []).map(t=>[t.slug,t.name])
  const branch=category && categoryBranch(site,category)
  const authors=new Map<string,string>(), fields=new Set<string>()
  const pages=site.pages.filter(p=>{
    if(p.authorId && !authors.has(p.authorId)) {
      const name=accounts.byId(p.authorId)?.name
      authors.set(p.authorId,name && !name.includes('@') ? name : 'Writer '+(authors.size+1))
    }
    for(const [key,value] of Object.entries(p.fields || {})) if(fieldAllowed(key,value)) fields.add(key)
    if(type!==':all' && (type===':standard' ? !['post','page'].includes(p.type) : p.type!==type)) return false
    if((branch && !p.categories?.some(slug=>branch.has(slug))) || (author && p.authorId!==author) ||
      (status && wxrStatus(p)!==status)) return false
    if(from || to) {
      if(!pageDate(p)) return false
      const {year,month,day}=calendarParts(site,pageDate(p)), date=[year,month,day].join('-')
      if((from && date<from) || (to && date>to)) return false
    }
    return true
  })
  return {pages,options:{types,categories,authors:[...authors],fields:[...fields].sort()}}
}

type ExportTerm=Term & {domain:string}
type ExportComment={id:string;parentId:string|null;text:string;created:string}
type ExportFile=LibraryFile & {wpId:number;parent:number;created?:string;title?:string;description?:string;caption?:string;alt?:string}
type WXRTarget={type?:string;object?:string;id?:number;url?:string}
type WXRDestination=WXRTarget & {path:string}

function taxonomyXML({domain,slug,name,parent,description}:ExportTerm,id:number) {
  const category=domain==='category', tag=domain==='post_tag'
  const kind=category?'category':tag?'tag':'term'
  const element=(key:string,value:unknown)=>'<wp:'+key+'>'+cdata(value)+'</wp:'+key+'>'
  return '<wp:'+kind+'>'+element('term_id',id)+
    (kind==='term'?element('term_taxonomy',domain):'')+
    element(category?'category_nicename':kind+'_slug',slug)+
    (!tag?element(kind+'_parent',parent):'')+
    element(category?'cat_name':kind+'_name',name)+element(kind+'_description',description)+'</wp:'+kind+'>'
}

function commentXML(c:ExportComment) {
  return `<wp:comment><wp:comment_id>${wpId(c.id)}</wp:comment_id><wp:comment_parent>${c.parentId?wpId(c.parentId):0}</wp:comment_parent>
<wp:comment_author>Guest</wp:comment_author><wp:comment_type>comment</wp:comment_type><wp:comment_approved>1</wp:comment_approved>
<wp:comment_date>${stamp(c.created)}</wp:comment_date><wp:comment_date_gmt>${stamp(c.created)}</wp:comment_date_gmt>
<wp:comment_content>${cdata(escape(c.text))}</wp:comment_content></wp:comment>`
}

function attachmentXML(base:string,file:ExportFile) {
  const url=escape(base+file.src), date=stamp(file.created || Date.now())
  return `<item><title>${cdata(file.title || file.name)}</title><link>${url}</link><guid isPermaLink="false">${url}</guid>
<content:encoded>${cdata(escape(file.description || ''))}</content:encoded><excerpt:encoded>${cdata(escape(file.caption || ''))}</excerpt:encoded>
<wp:post_id>${file.wpId}</wp:post_id><wp:post_parent>${file.parent}</wp:post_parent><wp:post_type>attachment</wp:post_type>
<wp:post_date>${date}</wp:post_date><wp:post_date_gmt>${date}</wp:post_date_gmt><wp:status>inherit</wp:status>
<wp:attachment_url>${url}</wp:attachment_url>${file.kind==='image'?postmeta('_wp_attachment_image_alt',file.alt):''}</item>`
}

function exportMenus(site:Site,base:string,pages:Entry[],ids:Map<string,number>,groups:Map<string,Map<string,Term>>,
  terms:Map<string,ExportTerm>,summary:Pick<ExportReport,'menus'|'menuLinks'|'skippedLinks'>) {
  const origin=new URL(base), byId=new Map<string,WXRDestination>(), destinations=new Map<string,WXRDestination>(), archives=new Map<string,ExportTerm>()
  for(const page of pages) {
    if(!isPublic(page)) continue
    const path=permalink(site,page)
    const entry={type:'post_type',object:page.type,id:ids.get(page.id),path}
    byId.set(page.id,entry)
    destinations.set(new URL(path,origin).pathname,entry)
    function archive(domain:string,slug:string) {
      const item=groups.get(domain)?.get(slug)
      if(!item) return
      const key=domain==='category'?'categories':domain==='post_tag'?'tags':domain
      const url=termBase(key)+slug
      archives.set(new URL(url,origin).pathname,{...item,domain})
    }
    for(const key of page.categories || []) archive('category',key)
    for(const key of page.tags || []) archive('post_tag',key)
    for(const [domain,list] of Object.entries(page.terms || {})) for(const key of list) archive(domain,key)
  }
  const termIds=new Map([...terms.keys()].map((key,i)=>[key,i+1]))
  function resolve(url:URL):WXRTarget|undefined {
    if(url.search) return
    const path=url.pathname.replace(/\/$/,'') || '/'
    const entry=destinations.get(path)
    if(entry) return url.hash?{url:base+entry.path+url.hash}:entry
    const term=archives.get(path)
    if(!term || url.hash) return
    const key=term.domain+':'+term.slug
    if(!termIds.has(key)) {
      termIds.set(key,terms.size+1)
      terms.set(key,{domain:term.domain,slug:term.slug,name:term.name})
    }
    return {type:'taxonomy',object:term.domain,id:termIds.get(key)}
  }
  const entries:string[]=[], names=new Set<string>()
  for(const menu of site.menus || []) {
    const name=menu.name.trim(), slugName=slug(name).slice(0,170)+'-'+wpId('menu:'+menu.id)
    summary.skippedLinks+=menu.items.length
    if(names.has(name.toLowerCase())) continue
    const branch:number[]=[], seen=new Set<string>()
    let order=0
    for(const [index,item] of menu.items.entries()) {
      const depth=menuDepth(item,index)
      branch.length=depth
      const parent=depth?branch[depth-1]:0
      if(depth && !parent) continue
      const entry=item.entryId?byId.get(item.entryId):undefined
      if(item.entryId && !entry) continue
      const suffix=item.url.match(/[?#].*$/)?.[0]
      const target:WXRTarget|undefined=item.entryId && !suffix?entry:menuURL(entry?entry.path+suffix:item.url,origin,resolve)
      if(!target) continue
      const key=JSON.stringify([parent,item.text,target.type,target.id,target.url])
      if(seen.has(key)) continue
      seen.add(key)
      if(!order) {
        names.add(name.toLowerCase())
        terms.set('nav_menu:'+slugName,{domain:'nav_menu',slug:slugName,name})
        summary.menus.push(name)
      }
      const id=wpId('menu-item:'+menu.id+':'+item.id)
      branch.push(id)
      const metadata={type:target.type || 'custom',object:target.object || 'custom',object_id:target.id || id,
        menu_item_parent:parent,url:target.url || '',target:item.external?'_blank':'',xfn:item.rel || '',classes:''}
      entries.push('<item><title>'+cdata(item.text)+'</title><content:encoded>'+cdata(escape(item.description || ''))+
        '</content:encoded><excerpt:encoded>'+cdata(escape(item.title || ''))+'</excerpt:encoded>'+
        '<wp:post_type>nav_menu_item</wp:post_type><wp:post_id>'+id+'</wp:post_id><wp:status>publish</wp:status>'+
        '<wp:menu_order>'+(++order)+'</wp:menu_order><category domain="nav_menu" nicename="'+escape(slugName)+'">'+cdata(name)+'</category>'+
        Object.entries(metadata).map(([key,value])=>postmeta('_menu_item_'+key,value)).join('')+'</item>')
    }
    summary.menuLinks+=order
    summary.skippedLinks-=order
  }
  return entries
}

export function exportWXR(site:Site,accounts:TransferAccounts,origin:string,params:URLSearchParams,db:DB,live:Site|undefined,preview:boolean):ExportReport|string {
  const base=site.settings?.url || origin
  const {pages,options}=selection(site,accounts,params)
  const summary={options,entries:pages.length,comments:0,fields:0,protected:0,menus:[] as string[],menuLinks:0,skippedLinks:0}
  const ids=new Map(pages.map(p=>[p.id,wpId(p.id)]))
  const authors=new Map<string,string>(), terms=new Map<string,ExportTerm>(), files=new Map<string,ExportFile>(), missing=new Set<string>()
  const selectedFields=new Set(params.getAll('field'))
  const trees=params.get('taxonomies')==='1'
  const libraries=new Map([['category',site.categories || []],['post_tag',site.tags || []]])
  if(trees) for(const t of site.taxonomies || []) libraries.set(t.slug,t.terms)
  const groups=new Map<string,Map<string,Term>>()
  for(const [key,list] of libraries) groups.set(key,new Map(list.map(t=>[t.slug,t])))
  function term(domain:string,slug:string):string {
    const key=domain+':'+slug, item=groups.get(domain)?.get(slug)
    if(trees && item && !terms.has(key)) {
      if(item.parent) term(domain,item.parent)
      terms.set(key,{...item,domain})
    }
    return `<category domain="${escape(domain)}" nicename="${escape(slug)}">${cdata(item?.name || slug)}</category>`
  }
  const media=params.get('attachments')==='1' && db.prepare('SELECT * FROM media WHERE src=? AND trashed=0')
  const comments=params.get('comments')==='1' && select(db,`WITH RECURSIVE visible(id,pageId,depth) AS (
    SELECT id,pageId,1 FROM comments WHERE pageId=? AND status='approved' AND erased=0 AND parentId IS NULL
    UNION ALL
    SELECT c.id,c.pageId,p.depth+1 FROM visible p JOIN comments c ON c.parentId=p.id AND c.pageId=p.pageId
      WHERE c.status='approved' AND c.erased=0 AND p.depth<10)
    SELECT c.id,c.parentId,c.text,c.created FROM visible v JOIN comments c ON c.id=v.id
      ORDER BY v.depth,c.created,c.id`,{id:'text',parentId:'text?',text:'text',created:'text'})
  const released=new Set(live?.pages.filter(p=>discussionOn(live,p)).map(p=>p.id))
  const entries=[]
  for(const p of pages) {
    const id=wpId(p.id), metadata:string[]=[]
    function file(src:string) {
      if(!media || !mediaURL(src) || missing.has(src)) return ''
      if(!files.has(src)) {
        const asset=media.get(src)
        if(!asset) {missing.add(src);return ''}
        const text=(key:string)=>typeof asset[key]==='string'?asset[key]:undefined
        check(typeof asset.name==='string' && typeof asset.kind==='string','Invalid media record.')
        files.set(src,{src,name:asset.name,kind:asset.kind,wpId:wpId('file:'+src),parent:id,
          created:text('created'),title:text('title'),description:text('description'),caption:text('caption'),alt:text('alt')})
      }
      return base+src
    }
    if(p.featuredImage && file(p.featuredImage)) metadata.push(postmeta('_thumbnail_id',files.get(p.featuredImage)?.wpId))
    const html=(!preview || media) && exportHTML(p,base,file,site)
    for(const [key,value] of Object.entries(p.fields || {})) if(selectedFields.has(key) && fieldAllowed(key,value)) {
      summary.fields++
      metadata.push(postmeta(key,value))
    }
    const relations=(p.categories || []).map(key=>term('category',key)).concat((p.tags || []).map(key=>term('post_tag',key)))
    if(p.type==='post' && p.postFormat && p.postFormat!=='standard' && validPostFormat(p.postFormat)) relations.push(
      '<category domain="post_format" nicename="post-format-'+p.postFormat+'">'+cdata(p.postFormat)+'</category>')
    if(trees) for(const [domain,list] of Object.entries(p.terms || {})) for(const key of list) relations.push(term(domain,key))
    const responses=comments && released.has(p.id) && discussionOn(site,p) ? comments.all(p.id) : []
    summary.comments+=responses.length
    const status=wxrStatus(p)
    if(status==='protected') summary.protected++
    if(preview) continue
    const label=p.fields?.wordpress_author || accounts.byId(p.authorId)?.name
    const name=label && !label.includes('@') ? label : 'Editor'
    if(!authors.has(name)) authors.set(name,'author-'+(authors.size+1))
    const date=new Date(pageDate(p) || Date.now()), url=escape(base+permalink(site,p))
    entries.push(`<item>
<title>${cdata(p.title)}</title><link>${url}</link><guid isPermaLink="false">${url}</guid>
<pubDate>${date.toUTCString()}</pubDate><dc:creator>${cdata(authors.get(name))}</dc:creator>
<content:encoded>${cdata(html)}</content:encoded><excerpt:encoded>${cdata(escape(p.excerpt || ''))}</excerpt:encoded>
<wp:post_id>${id}</wp:post_id><wp:post_type>${escape(p.type)}</wp:post_type>
<wp:post_name>${cdata(p.slug || 'home')}</wp:post_name><wp:post_parent>${ids.get(p.parentId || '') || 0}</wp:post_parent>
<wp:post_date>${stamp(date)}</wp:post_date><wp:post_date_gmt>${stamp(date)}</wp:post_date_gmt>
<wp:status>${status==='protected'?'draft':status}</wp:status><wp:is_sticky>${p.sticky ? 1 : 0}</wp:is_sticky>
<wp:comment_status>closed</wp:comment_status><wp:ping_status>closed</wp:ping_status>
${[...relations,...metadata,...responses.map(commentXML)].join('\n')}
</item>`)
  }
  const menus=params.get('menus')==='1'?exportMenus(site,base,pages,ids,groups,terms,summary):[]
  if(preview) return {...summary,attachments:files.size,missing:missing.size,terms:terms.size-summary.menus.length}
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:wp="http://wordpress.org/export/1.2/" xmlns:excerpt="http://wordpress.org/export/1.2/excerpt/"
 xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel><title>${cdata(site.name)}</title><link>${escape(base)}</link><description></description>
<wp:wxr_version>1.2</wp:wxr_version><wp:base_site_url>${escape(base)}</wp:base_site_url><wp:base_blog_url>${escape(base)}</wp:base_blog_url>
${[...authors].map(([name,login],i)=>`<wp:author><wp:author_id>${i+1}</wp:author_id><wp:author_login>${login}</wp:author_login><wp:author_display_name>${cdata(name)}</wp:author_display_name></wp:author>`).join('\n')}
${[...terms.values()].map((t,i)=>taxonomyXML(t,i+1)).join('\n')}
${entries.join('\n')}
${menus.join('\n')}
${[...files.values()].map(file=>attachmentXML(base,file)).join('\n')}
</channel></rss>`.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/(?<![\p{L}\p{N}_.+-])[\p{L}\p{N}_.+-]+@[\p{L}\p{N}_.-]+\.[\p{L}\p{N}_-]+/gu,'[email removed]')
}

const portableBlocks=new Set(['section','heading','paragraph','button','link','more','page-break','list','ordered-list',
  'table','image','separator','spacer','details','code','preformatted','tabs','accordion','embed'])

export function exportWordPressPattern(pattern:Pattern,site:Site,origin:string,db:DB,withMedia:boolean) {
  const base=site.settings?.url || origin
  const report={unsupportedBlocks:0,matched:0,unmatched:0}
  const files=withMedia && db.prepare('SELECT src FROM media WHERE src=? AND trashed=0')
  function media(src:string) {
    if(!files || !mediaURL(src) || !files.get(src)) {report.unmatched++;return ''}
    report.matched++
    return base+src
  }
  // Shared parts become ordinary sections. Do not render plugins, dynamic site
  // content, private bindings or user HTML into a portable WordPress file.
  function portable(children:Block[]):Block[] {
    return children.flatMap(b=>{
      if(b.hidden || b.bindings || !portableBlocks.has(b.type)) {report.unsupportedBlocks++;return []}
      if(b.type==='section') return [{...b,kind:'',name:'',children:portable(b.children || [])}]
      return [b]
    })
  }
  const content=exportHTML({children:portable(pattern.children)},base,media,site)
  check(content,'No supported blocks to export. Include media links for an image-only design.')
  check(content.length<=1024*1024,'This WordPress pattern exceeds 1 MiB.',413)
  return {pattern:{__file:'wp_block',title:pattern.name,content,syncStatus:pattern.kind==='synced'?'':'unsynced'},report}
}
