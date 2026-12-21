import type {Request,Response,Send,PreparedFile,Publication,Block,Site,Entry,Accounts,Extensions,Store,User,Author} from '../types.ts'
import type {Extensions as Registry} from '../../types/extensions.ts'
import { createHash, timingSafeEqual, randomBytes } from 'node:crypto'
import {setImmediate as nextTurn} from 'node:timers/promises'
import { gzipSync } from 'node:zlib'
import { isDeepStrictEqual as equal } from 'node:util'
import { type BlockStyles, documentHTML, themeCSS, renderPage, renderPostsIndex, escape, mediaURL, safeURL } from '../../public/site/render.ts'
import { indexPublication,queryPosts,available, isPublic, publishable, permalink, pageDate, calendarParts, textContent, categoryBranch,postsIndex,termBranch,sortPosts,postFormats } from '../../public/site/content.ts'
import {preferredURL} from '../../public/site/search-metadata.ts'
import { postRows, searchForm, searchType } from '../../public/blocks/dynamic.ts'
import {consentHTML} from './consent.ts'
import { readerRoutes } from './reader-routes.ts'
import { can, passwordHash } from '../admin/accounts.ts'
import {attemptWindow} from '../admin/attempts.ts'
import {sourceGroup} from '../api/request-origin.ts'
import { check } from './content-store.ts'
import { resolveExtensions } from '../../public/extensions/extensions.ts'
import {guardRendering,PluginFailure} from '../extensions/plugin-recovery.ts'
import {logOperation} from '../operations.ts'
import { splitEntry,partURL,partNavigation } from '../../public/blocks/story.ts'
import { archiveLayout, missingSlot, isTemplate, sampleContext } from '../../public/design/layouts.ts'
import { translate,monthLabel } from '../../public/site/i18n.ts'

type Translate=(key:string,values?:Parameters<typeof translate>[2])=>string
type DiscussionHTML=(site:Site,page:Entry)=>string
type AuthorLookup={byId:(id:string)=>Pick<Author,'name'>|null|undefined;publicProfile?:(id:string)=>Author|null}
type CompileOptions=Registry & {
  accounts:AuthorLookup;origin?:string;assetRoot?:string;discussion?:DiscussionHTML
  safeMode?:boolean;cooperative?:boolean;previous?:Publication|null;hooks?:Extensions['hooks'];bodyEdit?:string|null
}
type PreviewOptions=Pick<Site,'image'|'feedSources'|'assetRoot'> & {
  extensions:Extensions;accounts:Pick<Accounts,'publicProfile'>;live?:Site;origin?:string;discussion:DiscussionHTML
}
type PageTitle=Pick<Entry,'title'|'description'> & Partial<Entry>

export function prepare(data:string|Uint8Array,type='text/html; charset=utf-8',previous?:PreparedFile):PreparedFile {
  const content=Buffer.isBuffer(data) ? data : Buffer.from(data)
  if(previous?.type===type && previous.content.equals(content)) return previous
  const etag='W/"'+createHash('sha256').update(content).digest('base64url')+'"'
  const gzip=/^text\/|xml|json/.test(type) && content.length>750 ? gzipSync(content) : null
  return {content,type,etag,gzip}
}

export function acceptedEncoding(header:string|undefined,file:{br?:unknown;gzip?:unknown}) {
  if(!header) return ''
  if(!header.includes(';') && !header.includes('*')) {
    if(file.br && /(?:^|,)\s*br\s*(?:,|$)/i.test(header)) return 'br'
    return file.gzip && /(?:^|,)\s*gzip\s*(?:,|$)/i.test(header)?'gzip':''
  }
  const q:Record<string,number>=Object.create(null)
  for(const value of header.toLowerCase().split(',')) {
    const match=/^\s*([\w*-]+)\s*(?:;\s*q\s*=\s*(0(?:\.\d{0,3})?|1(?:\.0{0,3})?))?\s*$/.exec(value)
    if(match) q[match[1]]=Number(match[2]??1)
  }
  const br=file.br?(q.br??q['*']??0):0
  const gzip=file.gzip?(q.gzip??q['*']??0):0
  if(q.identity>Math.max(br,gzip)) return ''
  if(br || gzip) return br>=gzip?'br':'gzip'
  return (q.identity??q['*'])===0?null:''
}

export function serve(req:Request,res:Response,send:Send,file:PreparedFile,status=200) {
  const {type,etag}=file
  const cache=file.immutable?'public, max-age=31536000, immutable':file.cache||'no-cache'
  const encoding=acceptedEncoding(req.headers['accept-encoding'],file)
  if(file.gzip || file.br || encoding===null) res.setHeader('Vary','Accept-Encoding')
  if(encoding===null) return send(406,null,'text/plain')
  res.setHeader('ETag',etag)
  const match=req.headers['if-none-match']
  if(status===200 && match && (match==='*' || match===etag || match.split(',').some(value=>value.trim().replace(/^W\//,'')===etag.slice(2)))) return send(304,null,type,cache)
  const content=encoding?file[encoding]:file.content
  check(content,'Missing encoded content',500)
  if(encoding) res.setHeader('Content-Encoding',encoding)
  res.setHeader('Content-Length',content.length)
  send(status,content,type,cache)
}

function sitemap(site:Site,origin:string) {
  return '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
    (site.settings?.discourageSearch?'':site.pages.map(p=>{
      const url=origin+permalink(site,p)
      if(p.noIndex || preferredURL(p,url)!==url) return ''
      return '<url><loc>'+escape(url)+'</loc>'+(p.updatedAt?'<lastmod>'+escape(p.updatedAt)+'</lastmod>':'')+'</url>'
    }).join(''))+'</urlset>'
}
type SearchQuery={q:string,type?:string}
function pageLinks(path:string,page:number,count:number,query:SearchQuery|undefined,t:Translate) {
  if(count<=1) return ''
  function link(number:number,label:string) {
    const url=query===undefined ? path+(number===1?'':'/page/'+number) : '/search?'+new URLSearchParams({...query,page:String(number)})
    return '<a href="'+escape(url)+'">'+label+'</a>'
  }
  return '<nav aria-label="'+t('Pagination')+'" class="pagination">'+(page>1?link(page-1,'← '+t('Newer')):'')+
    '<span>'+t('Page {page} of {total}',{page,total:count})+'</span>'+(page<count?link(page+1,t('Older')+' →'):'')+'</nav>'
}

// All anonymous HTML, including the archive pages, is compiled before the release becomes visible.
export function compilePublication(release:Site,options:CompileOptions & {cooperative?:false}):Publication
export function compilePublication(release:Site,options:CompileOptions):Publication|Promise<Publication>
export function compilePublication(release:Site,options:CompileOptions) {
  const build=renderRelease(release,options)
  function resume():Publication|Promise<Publication> {
    const until=performance.now()+4
    do {
      const result=build.next()
      if(result.done) return result.value
    } while(!options.cooperative || performance.now()<until)
    return nextTurn().then(resume)
  }
  return resume()
}

function visibleEntry(release:Site,p:Entry) {
  function visibleBlocks(blocks:Block[]):Block[] {
    return blocks.filter(b=>!b.hidden && (!b.type.startsWith('plugin-')||release.plugins.includes(b.type.slice(7))))
      .map(b=>b.children?{...b,children:visibleBlocks(b.children)}:b)
  }
  const children=visibleBlocks(p.children)
  if(!postsIndex(release,p)) return {...p,children}
  return {...p,children:children.filter(b=>['header','footer'].includes(b.kind||'') || b.name==='Footer'),
    ...(p.slug?{}:{title:translate(release,'Latest posts'),description:release.settings?.tagline || '',excerpt:'',seoTitle:'',featuredImage:''})}
}

// A preview uses the caller's permitted working copy. Other writers' contributions
// to query blocks on a restricted account must come from the public snapshot.
export function previewPage(draft:Site,params:URLSearchParams,user:User,{extensions,accounts,live,origin,assetRoot,image,feedSources,discussion}:PreviewOptions) {
  const id=params.get('entry')
  const entry=draft.pages.find(p=>p.id===id) || (can(user,'admin') && draft.templates?.find(p=>p.id===id))
  check(entry && !entry.trashedAt && can(user,'edit',entry),'Entry not found',404)
  const number=Number(params.get('part')??1)
  check(Number.isSafeInteger(number) && number>0,'Invalid preview page',404)
  const {themes,plugins}=resolveExtensions(draft,extensions)
  const pages=draft.pages.filter(p=>isPublic(p)).map(p=>visibleEntry(draft,p))
  const site:Site={...draft,pages,assetRoot,image,feedSources,fonts:extensions.fonts?.(),
    previewPart:n=>'/admin/preview?entry='+encodeURIComponent(entry.id)+'&amp;part='+n}
  if(!can(user,'site') && live) {
    const own=new Set(draft.pages.map(p=>p.id))
    pages.push(...structuredClone(live.pages.filter(p=>!own.has(p.id))))
    site.menus=structuredClone(live.menus)
    site.primaryMenu=live.primaryMenu
  }
  const template=isTemplate(entry)
  const context=template?sampleContext(draft,entry,params.get('example')??undefined):null
  const page=context?context.page:visibleEntry(draft,entry)
  const authors=new Set([...pages,page].map(p=>p.authorId).filter((id):id is string=>!!id))
  site.authors=Array.from(authors,id=>accounts.publicProfile(id)).filter(author=>author!==null)
  indexPublication(site,{...draft,pages:[...draft.pages,...pages]})
  const blockStyles:BlockStyles=new Map()
  let content
  if(context) {
    check(number===1,'Preview page not found',404)
    content=renderPage(site,entry,plugins,false,{...context,landmarks:true,blockStyles})
  } else if(postsIndex(site,page)) {
    check(number<=Math.max(1,Math.ceil(queryPosts(site).length/(site.settings?.postsPerPage||10))),'Preview page not found',404)
    content=renderPostsIndex(site,page,plugins,number,false,blockStyles)
  } else {
    const parts=splitEntry(page),part=parts[number-1]
    check(part,'Preview page not found',404)
    const navigation=partNavigation('',number,parts.length,false,false,site)
    content=renderPage(site,part,plugins,false,{landmarks:true,thread:navigation+discussion(site,part),blockStyles})
  }
  const path=partURL(permalink(draft,page),number)
  const html=documentHTML(site,page,plugins,themes[site.theme],{content,blockStyles,noIndex:true,origin:draft.settings?.url || origin,path,pageNumber:number})
  const filter=extensions.hooks?.renderer(site)
  return filter?filter(html,page,path):html
}

// Only blocks whose output is independent of every other entry's body qualify.
// New block types, queries, embeds, shortcodes and operator blocks render afresh.
const localBlocks=new Set(('section heading paragraph list ordered-list details tabs accordion pullquote verse math icon social-icons '+
  'code preformatted separator spacer table image gallery media-text audio playlist video file custom-html classic more page-break '+
  'button link nav brand search post-title post-meta post-format featured-image post-excerpt site-title site-tagline site-logo '+
  'post-navigation post-link custom-field word-count reading-time date post-date post-type-label').split(' '))
function independent(blocks:Block[]):boolean {
  return blocks.every(b=>localBlocks.has(b.type) && (!b.children || independent(b.children)))
}

function* renderRelease(release:Site,{plugins:nativePlugins,themes:nativeThemes,accounts,origin,discussion,previous,hooks,assetRoot,bodyEdit,safeMode}:CompileOptions):Generator<void,Publication> {
  // Inactive settings stay in the stored release for repair. They are not render inputs.
  const pluginSettings=release.pluginSettings && Object.fromEntries(Object.entries(release.pluginSettings).filter(([id])=>release.plugins.includes(id)))
  const {plugins,themes}=resolveExtensions({...release,pluginSettings},{plugins:nativePlugins,themes:nativeThemes})
  for(const id of release.plugins) if(nativePlugins[id]) plugins[id]=guardRendering(id,nativePlugins[id])
  for(const template of release.templates||[]) {
    const error=template.enabled && missingSlot(template)
    check(!error,error || undefined)
  }
  const settings=release.settings || {}
  const t:Translate=(key,values)=>translate(release,key,values)
  const serverOrigin=origin
  origin=settings.url || origin || ''
  const now=Date.now()
  const published=release.pages.filter(p=>available(p,now)).map(p=>visibleEntry(release,p))
  const visible=published.filter(p=>!p.visibility || p.visibility==='public')
  const authors:Author[]=[...new Set(visible.map(p=>p.authorId||'local'))].map(id=>accounts.publicProfile?.(id) || {id,name:accounts.byId(id)?.name || t('Former author')})
  const site:Site={...release,pages:visible,authors,assetRoot}
  const lookup=release.image
  if(lookup) {
    const images=new Map<string,ReturnType<typeof lookup>>()
    site.image=src=>{
      if(!images.has(src)) images.set(src,lookup(src))
      return images.get(src)
    }
  }
  const consent=safeMode?'':consentHTML(site)
  const paths=indexPublication(site,release)
  const files:Publication['files']=new Map(), guarded:Publication['guarded']=new Map()
  const scheduled=release.pages.filter(p=>publishable(p) && p.publishAt && Date.parse(p.publishAt)>now)
  const next=scheduled.length ? Math.min(...scheduled.map(p=>Date.parse(p.publishAt||''))) : null
  const theme=themes[site.theme]
  const css=themeCSS(site,theme)
  const filterHTML=hooks?.renderer(site)
  const reuse=bodyEdit && previous && (!previous.next || previous.next>now) && !filterHTML &&
    !site.plugins.some(key=>plugins[key]?.beforeContent || plugins[key]?.afterContent) &&
    !site.templates?.some(t=>t.enabled) && equal(site.fonts,previous.site.fonts) && equal(authors,previous.site.authors)
  function document(page:PageTitle,options:{path:string;origin?:string;content:string;blockStyles:BlockStyles;noIndex?:boolean;pageNumber?:number}) {
    const html=documentHTML(site,page,plugins,theme,{css,consent:options.noIndex?'':consent,...options})
    return filterHTML?filterHTML(html,page,options.path):html
  }
  const posts=queryPosts(site)
  const archives=new Map([['/',{title:site.name,path:'/',rows:posts}]])
  const termNames=new Map((site.taxonomies||[]).map(t=>[t.slug,new Map(t.terms.map(term=>[term.slug,term.name]))]))
  const searchRows=visible.map(p=>({page:p,title:p.title.toLowerCase().trim(),text:[p.title,p.description,p.excerpt,textContent(p),...(p.categories||[]),...(p.tags||[]),
    ...Object.entries(p.terms||{}).flatMap(([key,slugs])=>slugs.map(slug=>termNames.get(key)?.get(slug)))].join(' ').toLowerCase()}))
  const pageSize=Math.max(1,Math.min(100,Number(settings.postsPerPage)||10))
  const home=site.pages[0]
  const header=home.children.find(b=>b.kind==='header')
  const footer=home.children.find(b=>b.kind==='footer' || b.name==='Footer')
  const reuseLists=reuse && independent([header,footer].filter(block=>block!==undefined))
  function frame(page:PageTitle,body:string,path:string,noIndex=false,pageNumber=1) {
    const children=[header,footer].filter(block=>block!==undefined)
    const blockStyles:BlockStyles=new Map()
    const content=renderPage(site,{...page,children},plugins,false,{landmarks:true,blockStyles,listing:'<section class="listing">'+body+'</section>'})
    return document(page,{content,origin,path,noIndex,pageNumber,blockStyles})
  }
  function listing(path:string,title:string,rows:Entry[],n=1,query?:SearchQuery,description='',website='') {
    const count=Math.max(1,Math.ceil(rows.length/pageSize))
    const items=rows.slice((n-1)*pageSize,n*pageSize)
    const profile=/^https?:\/\//i.test(website)?'<p><a rel="me" href="'+safeURL(website)+'">'+t('Author website')+' ↗</a></p>':''
    const key=path.startsWith('/archive/format/')?'format':path.startsWith('/archive/')?'date':path.startsWith('/type/')?'type-'+path.slice(6):
      path.startsWith('/taxonomy/')?'taxonomy-'+path.split('/')[2]:path.split('/')[1]
    const template=archiveLayout(site,key)
    const location=path+(n===1?'':'/page/'+n)
    const navigation=pageLinks(path,n,count,query,t)
    if(template) {
      const page={title,description,children:[]}
      const blockStyles:BlockStyles=new Map()
      const content=renderPage(site,page,plugins,false,{landmarks:true,blockStyles,template,rows:items,navigation,profile,query:query?.q,searchType:query?.type})
      return document(page,{origin,path:location,content,blockStyles,noIndex:query!==undefined,pageNumber:n})
    }
    const result=postRows(site,items,{showImage:true,showDate:true,showExcerpt:true},escape,mediaURL)
    const body='<h1>'+escape(title)+'</h1>'+(description?'<p>'+escape(description)+'</p>':'')+profile+
      (query?searchForm(escape,query.q,'',site,query.type):'')+'<div class="posts">'+(result || '<p>'+t('No matches found.')+'</p>')+'</div>'+navigation
    return frame({title,description},body,location,query!==undefined,n)
  }
  function* addListing(path:string,title:string,rows:Entry[],description?:string,website?:string) {
    archives.set(path,{title,rows,path})
    const count=Math.max(1,Math.ceil(rows.length/pageSize))
    for(let n=1;n<=count;n++) {
      const url=partURL(path,n)
      const old=previous?.files.get(url)
      if(reuseLists && old && !rows.slice((n-1)*pageSize,n*pageSize).some(p=>p.id===bodyEdit)) files.set(url,old)
      else files.set(url,prepare(listing(path,title,rows,n,undefined,description,website),undefined,old))
      yield
    }
  }
  for(const page of published) {
    const url=permalink(release,page)
    if(postsIndex(site,page)) {
      archives.set(url,{title:page.title,rows:posts,path:url})
      const count=Math.max(1,Math.ceil(posts.length/pageSize))
      for(let number=1;number<=count;number++) {
        const path=partURL(url,number)
        check(!files.has(path) && !guarded.has(path),'The posts page conflicts with another URL.')
        const blockStyles:BlockStyles=new Map()
        const content=renderPostsIndex(site,page,plugins,number,false,blockStyles)
        files.set(path,prepare(document(page,{origin,path,content,pageNumber:number,blockStyles}),undefined,previous?.files.get(path)))
        yield
      }
      continue
    }
    const parts=splitEntry(page)
    const privatePage=page.visibility==='private' || page.visibility==='password'
    const keep=reuse && !privatePage && page.id!==bodyEdit && independent(page.children)
    for(const [i,part] of parts.entries()) {
      const path=partURL(url,i+1)
      check(!files.has(path)&&!guarded.has(path),'A page break conflicts with another URL.')
      const existing=keep && previous?.files.get(path)
      if(existing) {
        files.set(path,existing)
        yield
        continue
      }
      const navigation=partNavigation(url,i+1,parts.length,false,false,site)
      const thread=privatePage?'':discussion?.(site,part)||''
      const blockStyles:BlockStyles=new Map()
      const content=renderPage(site,part,plugins,false,{landmarks:true,blockStyles,thread:navigation+thread})
      const old=privatePage?previous?.guarded.get(path)?.html:previous?.files.get(path)
      const html=prepare(document(page,{origin,path,content,blockStyles,noIndex:privatePage,pageNumber:i+1}),undefined,old)
      if(privatePage) guarded.set(path,{page,html})
      else files.set(path,html)
      yield
    }
  }
  yield* addListing('/archive',t('All posts'),posts,settings.tagline)
  for(const [key,name] of postFormats) {
    const rows=posts.filter(p=>(p.postFormat||'standard')===key)
    if(rows.length) yield* addListing('/archive/format/'+key,t('{format} posts',{format:t(name)}),rows)
  }
  for(const key of ['categories','tags'] as const) for(const term of site[key]||[]) {
    const match=key==='tags'?new Set([term.slug]):categoryBranch(site,term.slug)
    const rows=posts.filter(p=>p[key]?.some(slug=>match.has(slug)))
    yield* addListing((key==='tags'?'/tag/':'/category/')+term.slug,term.name,rows,term.description)
  }
  for(const author of authors) {
    const rows=posts.filter(p=>p.authorId===author.id)
    if(rows.length) yield* addListing('/author/'+author.id,author.name,rows,author.bio,author.url)
  }
  for(const t of site.taxonomies||[]) {
    const entries=sortPosts(visible.filter(p=>p.terms?.[t.slug]?.length))
    for(const term of t.terms) {
      const match=termBranch(t.terms,term.slug)
      const rows=entries.filter(p=>p.terms?.[t.slug]?.some(key=>match.has(key)))
      yield* addListing('/taxonomy/'+t.slug+'/'+term.slug,term.name,rows,term.description)
    }
  }
  const periods=new Map<string,Entry[]>()
  for(const post of posts) {
    if(!pageDate(post)) continue
    const {year,month}=calendarParts(site,pageDate(post))
    for(const period of [year,year+'/'+month]) {
      if(!periods.has(period)) periods.set(period,[])
      periods.get(period)?.push(post)
    }
  }
  for(const [period,rows] of periods) yield* addListing('/archive/'+period,monthLabel(site,period),rows)
  for(const type of site.types || []) yield* addListing('/type/'+type.slug,type.name,queryPosts(site,{postType:type.slug}))
  const routes=readerRoutes(site,origin,archives,prepare)
  const rss=routes.feed('/','rss2')
  check(rss,'Missing publication feed',500)
  files.set('/feed.xml',rss)
  files.set('/feed',rss)
  files.set('/robots.txt',prepare('User-agent: *\n'+(settings.discourageSearch?'Disallow: /':'Disallow: /admin\nDisallow: /api/\nSitemap: '+origin+'/sitemap.xml')+'\n','text/plain; charset=utf-8'))
  files.set('/sitemap.xml',prepare(sitemap(site,origin),'application/xml; charset=utf-8'))
  const missing=archiveLayout(site,'not-found')
  const errorPage={title:t('Page not found'),children:[]}
  const errorStyles:BlockStyles=new Map()
  const notFound=prepare(missing ? document(errorPage,{origin,path:'/404',noIndex:true,blockStyles:errorStyles,
    content:renderPage(site,errorPage,plugins,false,{landmarks:true,template:missing,blockStyles:errorStyles})}) :
    frame(errorPage,'<h1>'+errorPage.title+'</h1><p>'+t('Try a search or')+' <a href="/">'+t('return home')+'</a>.</p>'+searchForm(escape,'','',site),'/404',true))
  function matches(q:string,type?:string) {
    const phrase=q.toLowerCase().trim()
    const words=phrase.split(/\s+/).filter(Boolean)
    const exact:Entry[]=[],titles:Entry[]=[],other:Entry[]=[]
    for(const row of searchRows) {
      if(type && row.page.type!==type) continue
      if(row.title===phrase) exact.push(row.page)
      else if(words.every(word=>row.title.includes(word))) titles.push(row.page)
      else if(words.every(word=>row.text.includes(word))) other.push(row.page)
    }
    return exact.concat(titles,other)
  }
  function search(params:URLSearchParams) {
    const query=(params.get('q')||'').trim().slice(0,250)
    const page=Math.max(1,parseInt(params.get('page')||'',10)||1)
    const type=params.get('type')||''
    const scope=searchType(site,type)
    const title=query?t('Search results for “{query}”',{query}):t('Search')
    return listing('/search',scope?title+' · '+scope:title,query?matches(query,scope?type:undefined):[],page,scope?{q:query,type}:{q:query})
  }
  function prompt(page:Entry,failed:boolean,returnPath=permalink(release,page)) {
    const body='<h1>'+t('Password required')+'</h1><p>'+t('This page is protected.')+'</p>'+
      (failed?'<p role="alert">'+t('The password was incorrect.')+'</p>':'')+
      '<label for="plinth-page-password">'+t('Page password')+'</label>'+
      '<form class="site-search" action="/api/unlock" method="post"><input type="hidden" name="id" value="'+escape(page.id)+'">'+
      '<input type="hidden" name="returnPath" value="'+escape(returnPath)+'">'+
      '<input id="plinth-page-password" required type="password" autocomplete="current-password" name="password">'+
      '<button type="submit">'+t('Open page')+'</button></form>'
    return frame({title:t('Password required')},body,permalink(release,page),true)
  }
  // Dynamic pages run after publication. Don't retry a failed renderer for each
  // visitor or withdraw the static pages that already compiled successfully.
  let renderFailure:Publication['renderFailure']
  function dynamic<Args extends unknown[]>(render:(...args:Args)=>string) {
    let failure:PluginFailure|undefined
    return (...args:Args)=>{
      if(failure) throw failure
      try {return render(...args)}
      catch(error) {
        if(error instanceof PluginFailure) {
          failure=error
          renderFailure={id:error.id,phase:error.phase,live:true}
          logOperation(serverOrigin,'on-demand rendering','view unavailable, prepared pages retained',
            {plugin:error.id,phase:error.phase,next:'Repair the plugin and restart. Check the affected view again.'})
        }
        throw error
      }
    }
  }
  previous=null
  return {files,guarded,paths,next,search:dynamic(search),matches,notFound,prompt:dynamic(prompt),site,resolve:routes.resolve,
    get renderFailure(){return renderFailure}}
}

export function pageAccess(store:Store,accounts:Pick<Accounts,'current'>,secure=false) {
  const passes=new Map<string,{page:string;key:string;expires:number}>()
  const attempts=attemptWindow(20,10,4)
  function allowed(req:Request,page:Entry) {
    if(page.visibility==='private') {
      const user=accounts.current(req)
      return (!user?.local || !!process.env.PLINTH_PASSWORD) && can(user,'readPrivate',page)
    }
    const prefix='plinth_view_'+page.id+'='
    const token=req.headers.cookie?.split(/;\s*/).find(v=>v.startsWith(prefix))?.slice(prefix.length)
    const pass=token && passes.get(token)
    return pass && pass.page===page.id && pass.key===page.passwordId && pass.expires>Date.now()
  }
  async function unlock(data:URLSearchParams,source:string,res:Response,send:Send) {
    const published=store.published()
    const id=data.get('id')
    const target=data.get('returnPath')
    const entry=published && [...published.guarded].find(([url,item])=>(!target || url===target) && item.page.id===id && item.page.visibility==='password')
    const t=(key:string)=>translate(published?.site,key)
    check(entry,t('Page not found'),404)
    const [path,{page}]=entry
    const expected=page.passwordId && store.protection(page.passwordId)
    check(page.passwordId && expected,t('Page unavailable'),404)
    const release=attempts(page.passwordId,page.passwordId+':'+sourceGroup(source))
    check(release,t('Too many attempts. Please wait a minute.'),429)
    const actual=await passwordHash(data.get('password')||'',expected.split('$')[1],source).catch(error=>{
      release()
      throw error
    })
    if(!timingSafeEqual(Buffer.from(actual),Buffer.from(expected))) return send(403,published.prompt(page,true,path),'text/html; charset=utf-8')
    release()
    const now=Date.now()
    const token=randomBytes(32).toString('base64url')
    // Keep the previous daily upper bound on in-memory passes. Oldest expire first.
    for(const [key,pass] of passes) {
      if(pass.expires>now && passes.size<20*1440) break
      passes.delete(key)
    }
    passes.set(token,{page:page.id,key:page.passwordId,expires:now+86400000})
    res.writeHead(303,{'Location':path,'Cache-Control':'no-store','Set-Cookie':'plinth_view_'+id+'='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400'+(secure?'; Secure':'')})
    res.end()
  }
  return {allowed,unlock}
}
