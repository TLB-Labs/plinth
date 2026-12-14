import {createHash,randomUUID} from 'node:crypto'
import {SaxesParser} from 'saxes'
import {check,record} from '../input.ts'
import {validate} from '../content/content-store.ts'
import {can} from '../admin/accounts.ts'
import {select} from '../sqlite.ts'
import {block,section} from '../../public/blocks/model.ts'
import {patternCopy,savePattern} from '../../public/design/patterns.ts'
import {isPublic,permalink,reserved,validPostFormat} from '../../public/site/content.ts'
import {mediaURL,safeURL} from '../../public/site/render.ts'
import {validRel} from '../../public/content/menu-model.ts'
import {termBase,validTaxonomySlug} from '../../public/content/taxonomies.ts'
import {navigationGroup,navigationReferences,menuURL} from './wordpress-navigation.ts'
import {htmlBlocks,plain} from './html-blocks.ts'
import {custom,fieldAllowed,protect,slug} from './fields.ts'
import type {Block,DB,Entry,Extensions,Input,Menu,MenuItem,Pattern,Site,Taxonomy,Term,User} from '../types.ts'
import type {ImportReport,Options} from '../../types/transfer.ts'
import type {ResolveMedia,FileKind,HTMLReport} from './wordpress-blocks.ts'
import type {MenuRows,MenuTarget} from './wordpress-navigation.ts'
import type {Reusable} from './html-blocks.ts'
import type {TransferAccounts,LibraryFile} from './transfer.ts'

type WXRFields=Record<string,string>
type WXRRow={
  fields:WXRFields
  terms:{domain:string;slug:string;name:string}[]
  meta:[string,string][]
  comments:WXRFields[]
}
type WXRTerm={id:string;name:string;parent?:string;description?:string}
type WXRReport=Required<Omit<ImportReport,'token'|'version'|'error'|'conflicts'|'blocked'|'homeReassigned'>>
type ImportedComment={id:string;pageId:string;text:string;created:string;parent:string;parentId?:string}
type PendingEntry={page:Entry;row:WXRRow;link?:string}
type Selection={row:WXRRow;type:string;path:string;wordpressId:string;existing?:Entry[];link?:string}

// Read only WXR record fields, never plugin code, private comment metadata or XML declarations.
function parseWXR(source:string) {
  const parser = new SaxesParser()
  const stack:string[] = [], items:WXRRow[] = [], authors = new Map<string,string>(), terms = new Map<string,WXRTerm>()
  const commentKeys = new Set(['wp:comment_id','wp:comment_parent','wp:comment_type','wp:comment_content','wp:comment_approved','wp:comment_date_gmt'])
  let row:WXRRow|null=null, sub:WXRFields|null=null, value='', version='', base:string|undefined
  parser.on('doctype',()=>check(false,'XML document types and entity declarations are not allowed.'))
  parser.on('error',()=>check(false,'Malformed WordPress XML.'))
  parser.on('opentag',tag=>{
    stack.push(tag.name)
    check(stack.length <= 48,'XML nesting is too deep.')
    if (stack.length === 1) check(tag.name==='rss','Choose a WordPress WXR file.')
    if (stack.length === 2) check(tag.name==='channel','Missing WordPress channel.')
    if (stack.length===3 && ['item','wp:author','wp:category','wp:tag','wp:term'].includes(tag.name)) {
      row = {fields:Object.create(null),terms:[],meta:[],comments:[]}
    }
    if (stack.length===4 && row && ['wp:postmeta','wp:comment'].includes(tag.name)) sub=Object.create(null)
    value = ''
  })
  const append = (text:string) => { if (stack.length<=5) value += text }
  parser.on('text',append)
  parser.on('cdata',append)
  parser.on('closetag',({name,attributes})=>{
    if (stack.length===5 && sub && (commentKeys.has(name) || name==='wp:meta_key' || name==='wp:meta_value')) sub[name]=value.trim()
    if (stack.length===4 && row) {
      if (name==='category') row.terms.push({domain:attributes.domain,slug:attributes.nicename,name:value.trim()})
      else if (sub && name==='wp:postmeta') row.meta.push([sub['wp:meta_key'],sub['wp:meta_value']])
      else if (sub && name==='wp:comment') row.comments.push(sub)
      else row.fields[name] = value.trim()
      sub=null
    }
    if (stack.length===3) {
      if(name==='wp:wxr_version') version=value.trim()
      if(name==='wp:base_blog_url' || !base && ['link','wp:base_site_url'].includes(name)) base=value.trim()
      if(!row) {stack.pop();return}
      if(name==='item') {
        check(items.length < 10000,'Import at most 10,000 entries at a time.',413)
        items.push(row)
      }
      if(name==='wp:author') authors.set(row.fields['wp:author_login'],row.fields['wp:author_display_name'])
      if(name==='wp:category') terms.set('category:'+row.fields['wp:category_nicename'],{id:row.fields['wp:term_id'],name:row.fields['wp:cat_name'],parent:row.fields['wp:category_parent'],description:row.fields['wp:category_description']})
      if(name==='wp:tag') terms.set('post_tag:'+row.fields['wp:tag_slug'],{id:row.fields['wp:term_id'],name:row.fields['wp:tag_name'],description:row.fields['wp:tag_description']})
      if(name==='wp:term') terms.set(row.fields['wp:term_taxonomy']+':'+row.fields['wp:term_slug'],{id:row.fields['wp:term_id'],name:row.fields['wp:term_name'],parent:row.fields['wp:term_parent'],description:row.fields['wp:term_description']})
      row=null
    }
    stack.pop()
  })
  parser.write(source).close()
  check(/^1\.\d+$/.test(version),'Choose a WordPress WXR 1.x export.')
  return {items,authors,terms,base}
}

function wpDate(row:WXRFields) {
  for (const key of ['wp:post_date_gmt','pubDate','wp:post_date']) {
    const value = row[key]
    if (!value || value.startsWith('0000-00-00')) continue
    const date = new Date(key==='pubDate' ? value : value.replace(' ','T')+'Z')
    if (Number.isFinite(date.getTime())) return date.toISOString()
  }
}

function collectComments(row:WXRRow,page:Entry,comments:ImportedComment[],report:WXRReport) {
  const byId=new Map<string,ImportedComment>()
  const first=comments.length
  for(const item of row.comments) {
    if(!['0','1'].includes(item['wp:comment_approved']) || !['','comment'].includes(item['wp:comment_type'] || '')) continue
    const text=plain(item['wp:comment_content'])
    const created=wpDate({'wp:post_date_gmt':item['wp:comment_date_gmt']}) || page.createdAt
    if(!text || text.length>4000 || !created) continue
    const comment:ImportedComment={id:randomUUID(),pageId:page.id,text,created,parent:item['wp:comment_parent']}
    if(item['wp:comment_id'] && item['wp:comment_id']!=='0') byId.set(item['wp:comment_id'],comment)
    comments.push(comment)
  }
  for(const item of comments.slice(first)) {
    if(!item.parent || item.parent==='0') continue
    const parent=byId.get(item.parent)
    let ancestor=parent
    for(let depth=1;ancestor && depth<10;depth++) ancestor=byId.get(ancestor.parent)
    if(parent && !ancestor) item.parentId=parent.id
    else report.flattened++
  }
}

const uploadFormats:Record<string,string[]>={image:['jpg','jpeg','png','webp','gif','avif'],video:['mp4','webm'],audio:['mp3','ogg','wav','m4a'],document:['pdf']}
function attachmentPath(row:WXRRow) {
  let path=row.meta.find(([key])=>key==='_wp_attached_file')?.[1]
  if (!path) {
    if(!row.fields['wp:attachment_url']) return
    try {
      const url=new URL(row.fields['wp:attachment_url'],'https://plinth.invalid')
      if(!['http:','https:'].includes(url.protocol) || url.username || url.password) return
      const pathname=decodeURIComponent(url.pathname)
      path=pathname.split('/uploads/')[1] || pathname.match(/\/(\d{4}\/\d{2}\/[^/]+)$/)?.[1] || pathname.split('/').pop()
    } catch {return}
  }
  if(!path || path.length>1024 || path.split('/').some(p=>!p || p.startsWith('.') || p.length>255 || /[\\:\x00-\x1f?#]/.test(p))) return
  return path.normalize('NFC')
}

// Index just local library records. Ambiguous filenames are never selected.
type Attachment={id:string;url:string;path?:string;name:string;row:WXRRow;file?:LibraryFile;alt?:string;caption:string}
type MediaReport=Pick<WXRReport,'unmatched'|'matched'|'originals'|'files'>
function localMedia(db:DB,items:WXRRow[],report:MediaReport,options:Options) {
  const attachments=new Map<string,Attachment>(), urls=new Map<string,Attachment|null>(), names=new Map<string,LibraryFile|null>()
  const duplicates=new Set<string>(), sourceNames=new Set<string>(), repeated=new Set<string>()
  const originals=options.originals || {}
  report.originals=[]
  function urlKeys(value:string) {
    if(!value) return []
    try {
      const url=new URL(value,'https://plinth.invalid')
      if(!['http:','https:'].includes(url.protocol) || url.username || url.password) return []
      const path=decodeURIComponent(url.pathname).normalize('NFC')
      return [url.origin+path,path]
    } catch {return []}
  }
  for(const item of items) if(item.fields['wp:post_type']==='attachment') {
    const id=item.fields['wp:post_id'], url=item.fields['wp:attachment_url']
    if(!id || item.fields['wp:post_password'] || !['inherit','publish'].includes(item.fields['wp:status'])) continue
    const path=attachmentPath(item)
    if(!url && !path) continue
    const name=path?.split('/').pop() || ''
    if(name && sourceNames.has(name)) repeated.add(name)
    if(name) sourceNames.add(name)
    if(attachments.has(id)) duplicates.add(id)
    const asset={id,url,path,name,row:item,alt:item.meta.find(([key])=>key==='_wp_attachment_image_alt')?.[1],caption:plain(item.fields['excerpt:encoded'])}
    attachments.set(id,asset)
    for(const key of urlKeys(url)) urls.set(key,urls.has(key)?null:asset)
  }
  const library=db.prepare("SELECT 1 FROM sqlite_schema WHERE name='media'").get()
  const columns={src:'text',name:'text',kind:'text'} as const
  const find=library && select(db,'SELECT src,name,kind FROM media WHERE src=? AND trashed=0',columns)
  for(const [id,src] of Object.entries(originals)) {
    const asset=attachments.get(id)
    check(/^\d{1,20}$/.test(id) && asset?.path && !duplicates.has(id) && mediaURL(src).startsWith('/uploads/'),'Invalid attachment mapping.')
    const file=find?.get(src)
    check(file && uploadFormats[file.kind]?.includes(asset.name.split('.').at(-1)?.toLowerCase() || ''),
      'A mapped original is missing, in Trash or the wrong type. Check the media library and preview again.',409)
    asset.file=file
  }
  if(library && options.filenames) {
    for(const file of select(db,'SELECT src,name,kind FROM media WHERE trashed=0 AND starter=0',columns).iterate()) {
      if(!file.name) continue
      names.set(file.name,names.has(file.name)?null:file)
    }
  }
  const matches=new Set<string>(), suggested=new Set<string>()
  function media(url:string,id:string|undefined,kind:FileKind,offer=true) {
    let item:Attachment|null|undefined=id?attachments.get(id):undefined
    if(!item && url) {
      const [absolute,relative]=urlKeys(url)
      item=urls.get(absolute) || (url.startsWith('/') && !url.startsWith('//') ? urls.get(relative) : undefined)
    }
    let path=item?.url || item?.path || url || ''
    try { path=decodeURIComponent(new URL(path,'https://plinth.invalid').pathname) } catch {}
    const file=item?.file || (mediaURL(path) && find?.get(path)) || ((!item || !repeated.has(item.name)) && names.get(path.split('/').pop() || ''))
    if(!file || file.kind!==kind) {
      report.unmatched++
      if(offer && item?.path && /^\d{1,20}$/.test(item.id) && !duplicates.has(item.id) && !suggested.has(item.id) &&
        uploadFormats[kind].includes(item.name.split('.').at(-1)?.toLowerCase() || '')) {
        suggested.add(item.id)
        report.originals.push({id:item.id,path:item.path,kind,unique:!repeated.has(item.name),title:plain(item.row.fields.title).slice(0,255),
          alt:(item.alt || '').slice(0,1000),caption:item.caption.slice(0,2000),description:plain(item.row.fields['content:encoded']?.slice(0,16000)).slice(0,4000)})
      }
      return
    }
    report.matched++
    if(!matches.has(file.src)) {
      matches.add(file.src)
      report.files.push({name:file.name,src:file.src})
    }
    return {...file,caption:item?.caption,alt:item?.alt}
  }
  return media
}

const linkKey=(url:URL)=>url.origin+url.pathname.replace(/\/$/,'')+url.search
const linkId=(url:URL)=>url.searchParams.get('p') || url.searchParams.get('page_id')

function menuGroups(items:WXRRow[],terms:Map<string,WXRTerm>,report:WXRReport) {
  const groups=new Map<string|WXRRow,{name:string;children:MenuRows;source?:string;promoted?:number}>()
  const ids=new Set<string>(), duplicates=new Set<string>()
  for(const row of items) {
    const id=row.fields['wp:post_id']
    if(id && ids.has(id)) duplicates.add(id)
    ids.add(id)
    if(row.fields['wp:post_type']!=='nav_menu_item' || row.fields['wp:status']!=='publish' || row.fields['wp:post_password']) continue
    const term=row.terms.find(t=>t.domain==='nav_menu' && t.slug)
    if(!term || !/^[1-9]\d{0,19}$/.test(id)) continue
    let group=groups.get(term.slug)
    if(!group) {
      const name=plain(terms.get('nav_menu:'+term.slug)?.name || term.name || term.slug).slice(0,100).trim()
      group={name,children:new Map()}
      groups.set(term.slug,group)
    }
    const {children}=group
    const meta=Object.fromEntries(row.meta)
    const parent=meta._menu_item_menu_item_parent || '0'
    const entries=children.get(parent) || []
    children.set(parent,entries)
    entries.push({row:row.fields,id,meta,order:Number(row.fields['wp:menu_order']) || 0})
  }
  for(const row of items) {
    if(row.fields['wp:post_type']!=='wp_navigation' || row.fields['wp:status']!=='publish' || row.fields['wp:post_password']) continue
    const source=row.fields['wp:post_id']
    if(!/^[1-9]\d{0,19}$/.test(source) || duplicates.has(source)) continue
    const group=navigationGroup(row.fields['content:encoded'] || '',report)
    if(group) groups.set(row,{...group,source,name:plain(row.fields.title).slice(0,100).trim()})
  }
  return {groups,duplicates}
}

function importMenus(site:Site,items:WXRRow[],terms:Map<string,WXRTerm>,origin:URL|undefined,
  pages:Map<string,Entry>,links:Map<string,Entry>,pending:PendingEntry[],archives:Map<string,MenuTarget>,report:WXRReport) {
  const names=new Set((site.menus || []).map(m=>m.name.trim().toLowerCase()))
  const menus=new Map<string,Menu>()
  const {groups,duplicates}=menuGroups(items,terms,report)
  // The general link map also resolves verified repeats to existing entries. Menus
  // must match a newly imported public row by its own ID or original URL.
  const visible=new Map<Entry,{id:string;link?:string}>()
  for(const {page,row,link} of pending) {
    const id=row.fields['wp:post_id']
    if(isPublic(page) && !duplicates.has(id)) visible.set(page,{id,link})
  }
  function entry(page:Entry|undefined,id:string|null,link?:string,hash='') {
    if(!page) return
    const match=visible.get(page)
    if(match && (id ? match.id===id : link && match.link===link))
      return {entryId:page.id,url:permalink(site,page)+hash,text:page.title}
  }
  function destination(meta:WXRFields):MenuTarget|undefined {
    const {_menu_item_type:type,_menu_item_object:object,_menu_item_object_id:id}=meta
    if(type==='post_type' && pages.get(id)?.type===object) return entry(pages.get(id),id)
    if(type==='taxonomy') return archives.get(object+':'+id)
    if(type==='custom') return menuURL(meta._menu_item_url,origin,url=>{
      const path=url.pathname.replace(/\/$/,'')
      const sourceId=linkId(url)
      const key=linkKey(url)
      const page=links.get(key) || (sourceId && pages.get(sourceId))
      if(page) return entry(page,sourceId,key,url.hash)
      if(!path && !url.search) return {url:'/'+url.hash,text:'Home'}
      if(!url.search) return archives.get(path)
    })
  }
  for(const {name,children,source,promoted} of groups.values()) {
    if(!name) continue
    if(names.has(name.toLowerCase())) {report.existingMenus++;continue}
    const menu:Menu={id:randomUUID(),name,items:[]}
    function visit(parent:string|number,depth:number) {
      if(depth>5) return
      const siblings=new Set()
      for(const {row,id,meta} of (children.get(parent) || []).sort((a,b)=>a.order-b.order)) {
        if(typeof id==='string' && duplicates.has(id)) continue
        const target=destination(meta)
        if(!target || safeURL(target.url)==='#' || target.url.length>4096) continue
        const text=(plain(row.title) || target.text || target.url).slice(0,150).trim()
        const key=JSON.stringify([text,target.url])
        if(!text || siblings.has(key)) continue
        siblings.add(key)
        const item:MenuItem={...target,id:randomUUID(),text,depth}
        if(meta._menu_item_target==='_blank') item.external=true
        if(meta._menu_item_xfn && validRel(meta._menu_item_xfn)) item.rel=meta._menu_item_xfn
        if(row['excerpt:encoded']) item.title=plain(row['excerpt:encoded']).slice(0,300)
        if(row['content:encoded']) item.description=plain(row['content:encoded']).slice(0,300)
        menu.items.push(item)
        visit(id,depth+1)
      }
    }
    visit('0',0)
    if(menu.items.length) {
      names.add(name.toLowerCase())
      site.menus ||= []
      site.menus.push(menu)
      report.menus.push(name)
      report.menuLinks+=menu.items.length
      if(source) {
        menus.set(source,menu)
        report.promotedSubmenus+=promoted || 0
      }
    }
  }
  report.skippedLinks=report.mapping.menuCount+report.blockMenuItems-report.menuLinks
  report.skippedBlockMenus=report.blockMenus-menus.size
  return navigationReferences(menus,report)
}

// Run before changing the draft or offering uploads. The detail list is independent
// of the normal twenty-entry sample and includes references in either source order.
function entryConflicts(site:Site,selected:Selection[],items:WXRRow[],terms:Map<string,WXRTerm>,origin:URL|undefined,report:WXRReport) {
  const used=new Map(site.pages.map(p=>[p.slug,p]))
  const first=new Map<string,Selection>(), conflicts=new Map<string,{rows:Set<Selection>,local:Entry[]}>()
  const affected=new Set<Selection>()
  function collision(key:string,entry:Selection,local?:Entry[]) {
    const other=first.get(key)
    if(!other && !local) {first.set(key,entry);return}
    const conflict=conflicts.get(key) || {rows:new Set<Selection>(),local:local || []}
    if(other) conflict.rows.add(other)
    conflict.rows.add(entry)
    conflicts.set(key,conflict)
  }
  for(const entry of selected) {
    const {row,path,existing,link}=entry
    const id=row.fields['wp:post_id']
    if(id && id!=='0') collision('Repeated WordPress ID '+id,entry)
    if(link) collision('Repeated source URL '+link,entry)
    if(existing && existing.length>1) collision('Multiple draft entries match WordPress ID '+id+' from this site.',entry,existing)
    if(existing) continue
    const local=used.get(path)
    if(local) collision('Slug “'+path+'” is already in the draft.',entry,[local])
    else if(reserved.has(path)) collision('Slug “'+path+'” is reserved by Plinth.',entry,[])
    else collision('Shared slug “'+path+'”',entry)
  }
  if(!conflicts.size) return
  function label(row:WXRRow,link?:string) {
    const f=row.fields,id=f['wp:post_id'],parent=f['wp:post_parent']
    return [(f.title || 'Untitled').slice(0,300),f['wp:post_type'],id && '#'+id,
      parent && parent!=='0' && 'parent #'+parent,link?.split('?')[0]].filter(Boolean).join(' · ')
  }
  const blocked:NonNullable<ImportReport['blocked']>={conflicts:[],children:[],links:[],menus:[]}
  for(const [reason,{rows,local}] of conflicts) {
    const sources=local.map(page=>'Draft · '+page.title+' · '+page.type+' · '+permalink(site,page))
    for(const entry of rows) {
      sources.push(label(entry.row,entry.link))
      affected.add(entry)
    }
    blocked.conflicts.push({reason:reason.startsWith('Repeated source URL ')?reason.split('?')[0]:reason,sources})
  }
  const children=new Map<string,Selection[]>(), ids=new Set<string>(), urls=new Set<string>()
  for(const entry of selected) {
    const parent=entry.row.fields['wp:post_parent']
    if(!parent || parent==='0' || entry.type!=='page') continue
    const list=children.get(parent) || []
    list.push(entry)
    children.set(parent,list)
  }
  for(const {row,link} of affected) {
    if(link) urls.add(link)
    const id=row.fields['wp:post_id']
    if(!id || id==='0') continue
    ids.add(id)
    for(const child of children.get(id) || []) {
      blocked.children.push(label(child.row,child.link))
      affected.add(child)
    }
    children.delete(id)
  }
  function target(url:URL) {
    const id=linkId(url)
    if(origin?.origin===url.origin && id && ids.has(id)) return '#'+id
    if(urls.has(linkKey(url))) return url.pathname
  }
  const selectedRows=new Set(selected.map(entry=>entry.row))
  for(const row of items) {
    if(row.fields['wp:post_type']!=='wp_block' && !selectedRows.has(row)) continue
    htmlBlocks(row.fields['content:encoded'] || '',{resolve(value) {
      if(!value || value.startsWith('#')) return value
      let url
      try {url=new URL(value,row.fields.link || origin)} catch {return ''}
      const match=target(url)
      if(match) blocked.links.push(label(row)+' → '+match)
      return value
    }})
  }
  for(const {name,children} of menuGroups(items,terms,report).groups.values()) {
    for(const links of children.values()) for(const {meta,row} of links) {
      const id=meta._menu_item_object_id
      let match
      if(meta._menu_item_type==='post_type' && ids.has(id)) match='#'+id
      if(meta._menu_item_type==='custom') match=menuURL(meta._menu_item_url,origin,target)
      if(typeof match==='string') blocked.menus.push(name+' · '+(row.title || 'Menu link')+' → '+match)
    }
  }
  return blocked
}

// Resolve only definitions present in this file. A source ID alone must never
// grant access to a local design or cause an edited pattern to be overwritten.
type PatternSource={levels:number;pattern:Pattern;size:number}
function importPatterns(site:Site,items:WXRRow[],namespace:string,convert:(row:WXRRow,offer:boolean,reuse:Reusable)=>Block[],report:WXRReport) {
  const definitions=new Map<string,WXRRow>(), resolved=new Map<string,PatternSource|null>(), seen=new Set<string>(), duplicates=new Set<string>()
  const existing=new Map((site.patterns || []).filter(p=>p.wordpressId).map(p=>[p.wordpressId,p]))
  for(const row of items) {
    const id=row.fields['wp:post_id']
    if(seen.has(id)) duplicates.add(id)
    seen.add(id)
  }
  for(const row of items) if(row.fields['wp:post_type']==='wp_block') {
    const id=row.fields['wp:post_id']
    if(!/^[1-9]\d{0,19}$/.test(id) || duplicates.has(id) || row.fields['wp:status']!=='publish' || row.fields['wp:post_password']) {
      report.skippedPatterns++
    } else definitions.set(id,row)
  }
  const content=(root:Block)=>JSON.stringify(root,(key,value)=>key==='id' || key==='syncKey'?undefined:value)
  let budget=8*1024*1024, copies=0
  function build(id:string,depth:number):PatternSource|null|undefined {
    if(resolved.has(id)) return resolved.get(id)
    const row=definitions.get(id)
    if(!row) return
    check(depth<8,'WordPress patterns can nest at most eight levels.',413)
    resolved.set(id,null) // A reference back to an unfinished pattern is circular.
    const result={levels:1}
    const children=convert(row,true,attrs=>instance(attrs,depth+1,result))
    if(!children.length) {report.skippedPatterns++;return}
    const root=children.length===1?children[0]:section('Pattern',children,{padding:[0,0,0,0]})
    const name=(row.fields.title || 'WordPress pattern '+id).slice(0,100)
    const kind=row.meta.some(([key,value])=>key==='wp_pattern_sync_status' && value)?'pattern':'synced'
    const source=namespace || createHash('sha256').update(row.fields['content:encoded']).digest('hex').slice(0,24)
    const wordpressId=source+':'+id
    let pattern=existing.get(wordpressId)
    if(!pattern) {
      pattern=savePattern(site,root,name,kind)
      pattern.wordpressId=wordpressId
      report.patterns++
      if(kind==='pattern') report.localPatterns++
    } else {
      report.keptPatterns++
      if(pattern.kind!==kind || content(pattern.children[0])!==content(root)) pattern={...pattern,kind:'pattern',children:[root]}
    }
    const sourcePattern={...result,pattern,size:Buffer.byteLength(JSON.stringify(pattern.children))}
    resolved.set(id,sourcePattern)
    return sourcePattern
  }
  function instance({ref,content}:Input,depth=0,nested?:{levels:number}):Block|undefined {
    const item=typeof ref==='number' && Number.isSafeInteger(ref) && ref>0 && (!content || !Object.keys(content).length) && build(String(ref),depth)
    if(!item) {report.missingPatterns++;return}
    check(depth+item.levels<=8,'WordPress patterns can nest at most eight levels.',413)
    if(nested) nested.levels=Math.max(nested.levels,item.levels+1)
    budget-=item.size
    check(++copies<=10000 && budget>=0,'Expanded WordPress patterns exceed 10,000 copies or 8 MiB. Import a smaller selection.',413)
    // Plinth supports a single sync owner for a tree. Keep inner references local.
    const link=!nested && item.pattern.kind==='synced'
    if(link) report.linkedPatterns++
    else report.detachedPatterns++
    return patternCopy(item.pattern,link)
  }
  for(const id of definitions.keys()) build(id,0)
  return instance
}

export function fromWordPress(source:string,site:Site,user:User,baseReport:ImportReport,accounts:TransferAccounts,db:DB,options:Options) {
  const {items,authors,terms,base}=parseWXR(source)
  const builtins=['post','page']
  const selectable=items.filter(item=>custom(item.fields['wp:post_type']) && item.fields['wp:status']!=='auto-draft')
  const authorsUsed=[...new Set(selectable.map(row=>row.fields['dc:creator']).filter(Boolean))]
  const authorNames=authorsUsed.map((key,i)=>{
    const name=authors.get(key)
    return !name || name.includes('@')?'Author '+(i+1):name.slice(0,150)
  })
  const available=accounts.listAuthors?.() || [user]
  const types=[...new Set(selectable.map(r=>r.fields['wp:post_type']).filter(t=>!builtins.includes(t)))]
  const taxonomies=[...new Set(selectable.flatMap(r=>r.terms.map(t=>t.domain)).filter(t=>
    (custom(t) || validTaxonomySlug(t)) && !['category','post_tag','post_format'].includes(t)))]
  const native=(site.taxonomies || []).map(({slug,name,types})=>({slug,name,types}))
  const created=new Map<string,Taxonomy>(), hierarchical=new Set([...terms].filter(([,t])=>t.parent).map(([key])=>key.split(':')[0]))
  const fields=[...new Set(selectable.flatMap(r=>r.meta.filter(([k,v])=>fieldAllowed(k,v)).map(([k])=>k)))]
  const destinations=(site.types||[]).map(({slug,name})=>({slug,name}))
  const commentCount=items.reduce((n,r)=>n+r.comments.length,0)
  const menuCount=items.filter(r=>r.fields['wp:post_type']==='nav_menu_item').length
  const blockMenus=items.filter(r=>r.fields['wp:post_type']==='wp_navigation').length
  const report:WXRReport=Object.assign(baseReport,{
    mapping:{menuCount,blockMenus,authors:authorNames,users:available.map(({id,name,role})=>({id,name,role})),types,destinations,taxonomies,native,fields,commentCount},
    blockMenus,menus:[],menuLinks:0,existingMenus:0,skippedLinks:0,blockMenuItems:0,promotedSubmenus:0,menuReferences:0,
    missingMenuReferences:0,skippedBlockMenus:0,comments:0,flattened:0,files:[],originals:[],matched:0,unmatched:0,removed:0,
    layouts:0,malformedBlocks:0,unsupportedBlocks:0,customFields:0,skippedFields:0,skippedTaxonomies:0,held:0,rewritten:0,
    createdTypes:[],createdTaxonomies:[],attachments:0,patterns:0,localPatterns:0,keptPatterns:0,skippedPatterns:0,
    linkedPatterns:0,detachedPatterns:0,missingPatterns:0
  })
  const previously=new Map<string,Entry[]>()
  for(const page of site.pages) if(page.wordpressId) {
    const matches=previously.get(page.wordpressId) || []
    matches.push(page)
    previously.set(page.wordpressId,matches)
  }
  const pages=new Map<string,Entry>(), links=new Map<string,Entry>(), archives=new Map<string,MenuTarget>()
  const pending:PendingEntry[]=[], comments:ImportedComment[]=[]
  const known:Record<string,Set<string>>={categories:new Set(site.categories?.map(c=>c.slug)),tags:new Set(site.tags?.map(t=>t.slug))}
  let origin:URL|undefined
  try {
    origin=base ? new URL(base) : new URL(new URL(items.find(r=>r.fields.link)?.fields.link || '').origin)
  } catch {}
  const namespace=origin?createHash('sha256').update(origin.host+origin.pathname.replace(/\/$/,'')).digest('hex').slice(0,24):''
  const sourceSite=base && origin && ['http:','https:'].includes(origin.protocol) && !origin.username && !origin.password
  const kind=new Map(builtins.map(t=>[t,t]))
  for(const name of types) {
    const choice=options.types?.[name]
    if(!choice) continue
    if(choice===':create') {
      const key=slug(name)
      check(key && !reserved.has(key) && !builtins.includes(key) && !destinations.some(t=>t.slug===key) && ![...kind.values()].includes(key),
        'Choose an existing content type or skip a conflicting type.')
      kind.set(name,key)
    } else {
      check(builtins.includes(choice) || destinations.some(t=>t.slug===choice),'Choose an existing content type.')
      kind.set(name,choice)
    }
  }
  function nativeTarget(domain:string,choice:string,type:string) {
    if(choice!==':create') {
      const existing=site.taxonomies?.find(t=>t.slug===choice)
      check(existing && validTaxonomySlug(choice),'Choose an existing taxonomy.')
      return existing.types.includes(type) ? existing : null
    }
    let group=created.get(domain)
    if(!group) {
      const key=slug(domain)
      check(validTaxonomySlug(key) && !site.taxonomies?.some(t=>t.slug===key),
        'Choose an existing taxonomy or skip a conflicting taxonomy.')
      const name=domain.replace(/[_-]/g,' ').replace(/\b[a-z]/g,c=>c.toUpperCase())
      group={slug:key,name,singular:name,types:[],hierarchical:hierarchical.has(domain),terms:[]}
      site.taxonomies ||= []
      site.taxonomies.push(group)
      created.set(domain,group)
      report.createdTaxonomies.push(key)
    }
    if(!group.types.includes(type)) group.types.push(type)
    return group
  }
  function term(kind:string,domain:string,key:string,label:string,group:Taxonomy|undefined,depth=0):string {
    const prefix=!group && !['category','post_tag'].includes(domain) ? domain+'-' : ''
    const path=slug(prefix+(key || label))
    const library=group ? group.terms : kind==='categories' ? (site.categories ||= []) : (site.tags ||= [])
    if(group && !Object.hasOwn(known,kind)) known[kind]=new Set(library.map(t=>t.slug))
    if(!path || known[kind].has(path)) return path
    known[kind].add(path)
    const record=terms.get(domain+':'+key)
    const item:Term={slug:path,name:(record?.name || label || key).slice(0,150)}
    if(record?.description) item.description=plain(record.description).slice(0,30000)
    if((kind==='categories' || group?.hierarchical) && record?.parent && depth<30 && terms.has(domain+':'+record.parent)) {
      item.parent=term(kind,domain,record.parent,record.parent,group,depth+1)
    }
    library.push(item)
    report.terms++
    return path
  }
  const selected:Selection[]=[]
  let additions=0
  for(const row of items) {
    const sourceType=row.fields['wp:post_type'], type=kind.get(sourceType), status=row.fields['wp:status']
    if(sourceType==='nav_menu_item' || sourceType==='wp_navigation' || sourceType==='wp_block') continue
    if(sourceType==='attachment' && (row.fields['wp:attachment_url'] || attachmentPath(row))) {report.attachments++;continue}
    if(!type || status==='auto-draft') {report.unsupported++;continue}
    const title=row.fields.title || 'Untitled'
    const id=row.fields['wp:post_id']
    let path=row.fields['wp:post_name'] || title
    try {path=decodeURIComponent(path)} catch {}
    path=slug(path) || 'entry-'+(slug(id) || additions+1)
    const wordpressId=sourceSite && /^[1-9]\d{0,19}$/.test(id) ? namespace+':'+id : ''
    const existing=previously.get(wordpressId)
    let link
    if(row.fields.link || row.fields.guid) {
      try {link=linkKey(new URL(row.fields.link || row.fields.guid,base))} catch {}
    }
    selected.push({row,type,path,wordpressId,existing,link})
    if(!existing) additions++
  }
  baseReport.blocked=entryConflicts(site,selected,items,terms,origin,report)
  if(baseReport.blocked) return
  const media=localMedia(db,items,report,options)
  for(const {row,type,path,wordpressId,existing,link} of selected) {
    const sourceType=row.fields['wp:post_type'],status=row.fields['wp:status'],title=row.fields.title || 'Untitled'
    const id=row.fields['wp:post_id']
    function register(page:Entry) {
      if(id && id!=='0') pages.set(id,page)
      if(link) links.set(link,page)
    }
    if(existing) {
      if(!existing[0].trashedAt) register(existing[0])
      report.skipped++
      continue
    }
    if(options.types?.[sourceType]===':create' && !report.createdTypes.includes(type)) {
      const label=sourceType.replace(/[_-]/g,' ').replace(/\b[a-z]/g,c=>c.toUpperCase())
      site.types ||= []
      site.types.push({slug:type,name:label,fields:[]})
      report.createdTypes.push(type)
    }
    const index=authorsUsed.indexOf(row.fields['dc:creator']), author=authorNames[index]
    const assigned=index>=0 && options.authors?.[index]
    if(assigned) check(available.some(a=>a.id===assigned) && can(accounts.byId(assigned),'write'),'An assigned author is unavailable. Preview again.')
    const date=wpDate(row.fields)
    const page:Entry={id:randomUUID(),type,title,slug:path,authorId:assigned || user.id,children:[section('Content',[])],categories:[],tags:[],
      excerpt:plain(row.fields['excerpt:encoded']),draft:!['publish','private','future'].includes(status),sticky:row.fields['wp:is_sticky']==='1'}
    const format=row.terms.find(t=>t.domain==='post_format')?.slug?.replace(/^post-format-/,'')
    if(type==='post' && validPostFormat(format)) page.postFormat=format
    if(wordpressId) page.wordpressId=wordpressId
    if(author) page.fields={wordpress_author:author}
    if(date) page.createdAt=date
    if(status==='publish' && date) page.publishedAt=date
    if(status==='private') page.visibility='private'
    if(status==='pending') page.pending=true
    if(status==='trash') page.trashedAt=date || new Date().toISOString()
    if(status==='future') {
      if(date) page.publishAt=date
      else page.draft=true
    }
    if(row.fields['wp:post_password']) protect(page,report)
    if(row.fields['wp:comment_status']==='closed') page.comments=false
    let hold=!builtins.includes(sourceType)
    for(const [key,value] of row.meta) {
      if(key==='_thumbnail_id') {
        const image=media('',value,'image',!page.visibility && !page.trashedAt)
        if(image) {page.featuredImage=image.src;page.imageAlt=image.alt || ''}
      } else if(fieldAllowed(key,value) && options.fields?.includes(key) && !Object.hasOwn(page.fields || {},key)) {
        page.fields ||= {}
        page.fields[key]=value
        const schema=report.createdTypes.includes(type) && site.types?.find(t=>t.slug===type)
        if(schema && !(schema.fields ||= []).includes(key)) schema.fields.push(key)
        report.customFields++
        hold=true
      } else report.skippedFields++
    }
    if(hold) {page.draft=true;delete page.publishAt;report.held++}
    for(const t of row.terms) {
      if(page.visibility==='private' || page.trashedAt) {report.skippedTaxonomies++;continue}
      const target=t.domain==='category'?'categories':t.domain==='post_tag'?'tags':taxonomies.includes(t.domain) && options.taxonomies?.[t.domain]
      const builtin=target==='categories' || target==='tags'
      const group=!builtin && target ? nativeTarget(t.domain,target,type) || undefined : undefined
      if(!target || !builtin && !group) {report.skippedTaxonomies++;continue}
      const key=term(group?.slug || target,t.domain,t.slug,t.name,group)
      const values=group ? ((page.terms ||= {})[group.slug] ||= []) : (target==='categories' ? (page.categories ||= []) : (page.tags ||= []))
      if(key && !values.includes(key)) values.push(key)
      if(options.menus && key && isPublic(page)) {
        const record=terms.get(t.domain+':'+t.slug)
        const archive={url:termBase(group?.slug || target)+key,text:record?.name || t.name || key}
        archives.set(archive.url,archive)
        if(record?.id) archives.set(t.domain+':'+record.id,archive)
      }
    }
    if(options.comments && status==='publish' && !page.visibility && builtins.includes(type)) collectComments(row,page,comments,report)
    const body=page.children[0].children ||= []
    body.push(block('post-title',{size:52,level:1}))
    if(author) body.push(assigned?block('post-author',{size:15}):block('custom-field',{field:'wordpress_author',size:15}))
    register(page)
    site.pages.push(page)
    pending.push({page,row,link})
  }
  for(const {page,row} of pending) {
    const parent=pages.get(row.fields['wp:post_parent'])
    if(page.type==='page' && parent?.type==='page') page.parentId=parent.id
  }
  const navigation=options.menus?importMenus(site,items,terms,origin,pages,links,pending,archives,report):undefined
  function convert(row:WXRRow,offer:boolean,reusable:Reusable) {
    function resolve(value:string,embed=false) {
      if(!value || value.startsWith('#')) return value
      let url
      try {url=new URL(value,row.fields.link || base || 'https://plinth.invalid')} catch {return ''}
      if(url.username || url.password || /(?:pass|nonce|token|secret|key|signature)=/i.test(url.search)) return ''
      if(!['http:','https:'].includes(url.protocol)) return value
      let target=links.get(linkKey(url))
      if(!target && origin?.origin===url.origin) target=pages.get(linkId(url) || '')
      if(!target) return value
      report.rewritten++
      return embed ? 'entry:'+target.id : permalink(site,target)+url.hash
    }
    const forPage:ResolveMedia=(url,id,kind)=>media(url,id,kind,offer)
    const themeLayout=row.fields['wp:post_type']==='wp_block'?undefined:navigation
    return htmlBlocks(row.fields['content:encoded'] || '',{resolve,media:forPage,report,reusable,themeLayout})
  }
  const reusable=importPatterns(site,items,namespace,convert,report)
  for(const {page,row} of pending) {
    (page.children[0].children ||= []).push(...convert(row,!page.visibility && !page.trashedAt,reusable))
  }
  report.added=pending.length
  report.comments=comments.length
  if(comments.length) {
    check(db?.prepare("SELECT 1 FROM sqlite_schema WHERE name='comments'").get(),'Comment import is unavailable.')
    const insert=db.prepare("INSERT INTO comments(id,pageId,parentId,name,email,text,created,status) VALUES(?,?,?,'Guest','',?,?,'pending')")
    return ()=>{for(const c of comments) insert.run(c.id,c.pageId,c.parentId || null,c.text,c.created)}
  }
}

export function previewWordPressPattern(source:string,site:Site,origin:string,db:DB,extensions:Extensions) {
  let data:unknown
  try { data=JSON.parse(source) } catch {}
  check(record(data) && data.__file==='wp_block' && typeof data.title==='string' && data.title.trim() &&
    typeof data.content==='string' && (data.syncStatus===undefined || typeof data.syncStatus==='string' && ['','unsynced','partial'].includes(data.syncStatus)),
    'Choose one WordPress pattern JSON file.')
  const report:MediaReport & HTMLReport={matched:0,unmatched:0,files:[],originals:[],removed:0,layouts:0,unsupportedBlocks:0,malformedBlocks:0}
  const local=localMedia(db,[],report,{})
  const base=site.settings?.url || origin
  function media(value:string,id:string|undefined,kind:FileKind) {
    if(value) {
      try {
        const url=new URL(value,base)
        if(!url.username && !url.password && (url.origin===origin || url.origin===base)) return local(url.pathname,undefined,kind)
      } catch {}
    }
    report.unmatched++
  }
  function resolve(value:string) {
    if(!value || safeURL(value)==='#') return ''
    try {
      const url=new URL(value,base)
      if(!url.username && !url.password && !/(?:pass|nonce|token|secret|key|signature)=/i.test(url.search)) return value
    } catch {}
    report.removed++
    return ''
  }
  const children=htmlBlocks(data.content,{resolve,media,report})
  check(children.length,'This pattern contains no supported blocks.')
  const root=children.length===1?children[0]:section('Pattern',children,{padding:[0,0,0,0]})
  const pattern=savePattern(site,root,data.title.trim().slice(0,100),data.syncStatus?'pattern':'synced')
  validate(site,extensions)
  return {pattern,report}
}
