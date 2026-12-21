import type {DB,Accounts,Store,Media,Discussion,Extensions,Entry,Site,Block,User,Input,Body,Send,Request,Response,Term,Taxonomy} from '../types.ts'
import {select as query} from '../sqlite.ts'
import {requestOrigin} from './request-origin.ts'
import { requirePermission } from '../admin/accounts.ts'
import { check } from '../content/content-store.ts'
import { blankEntry } from '../../public/content/entry.ts'
import { isPublic, pageDate, permalink, relink, slugify, status, textContent,termBranch,validPostFormat } from '../../public/site/content.ts'
import { taxonomyFor,termBase,renameTerm } from '../../public/content/taxonomies.ts'
import { coverImage, mediaURL } from '../../public/site/render.ts'
import {designResource,designRoutes} from './rest-design.ts'
import {createCommunity} from './rest-community.ts'
import {createPostByEmail} from '../content/post-by-email.ts'
import {createAbilities} from './abilities.ts'

type Options={db:DB;accounts:Accounts;store:Store;media:Media;discussion:Discussion;extensions:Extensions}
type EntryList=Pick<Block,'type'|'hidden'|'src'|'source'|'url'|'slides'|'coverSource'|'coverVideo'|'items'|'poster'|'tracks'|'children'>
const base = '/api/v1'
const resources = ['posts','pages','content/{type}','search','categories','tags','types','taxonomies','taxonomies/{slug}/terms','users','media','comments','settings','mail','abilities',...designRoutes]
const pageFields = ['title','slug','authorId','children','description','excerpt','seoTitle','focusPhrase','socialTitle','socialDescription','canonicalUrl','parentId','featuredImage','imageAlt',
  'draft','pending','publishAt','visibility','comments','sticky','noIndex','noFollow','categories','tags','terms','fields','postFormat']
const settingsFields = ['tagline','publisherType','publisherName','shareImage','shareImageAlt','url','language','timezone','dateStyle','clock','weekStarts','rtl','logo','icon','postsPerPage','feedSize','permalink','homeMode','postsPageId','defaultFormat','defaultCategory']
const builtIns = [{slug:'page',name:'Pages'},{slug:'post',name:'Posts'}]
const lower = (value:unknown) => String(value || '').toLowerCase()
const project = (value:object,keys:string[]):Input => Object.fromEntries(Object.entries(value).filter(([key])=>keys.includes(key)))
const found = <T>(value:T|null|undefined) => { check(value,'Resource not found.',404); return value }
function method(allowed:unknown):asserts allowed {check(allowed,'Method not allowed.',405)}

function authenticate(accounts:Accounts,req:Request,read:boolean,allowSubscriber=false) {
  const user = accounts.current(req)
  check(user && (!user.local || process.env.PLINTH_PASSWORD),'Sign in with a configured account or application password.',401)
  const origin = requestOrigin(req)
  const noOrigin = req.headers.origin===undefined
  const same = req.headers.origin===origin || (read && noOrigin)
  check(!['cross-site','same-site'].includes(String(req.headers['sec-fetch-site'])) &&
    ((user.application && noOrigin) || (same && req.headers['x-plinth']==='editor')),
    'Only same-origin editor requests are allowed.',403)
  if(!allowSubscriber) requirePermission(user,'write')
  return user
}

async function input(req:Request,body:Body,allowed:string[],version?:number) {
  const raw = await body(req,4*1024*1024)
  let data:Input
  try { data = JSON.parse(raw.toString()) } catch { check(false,'Send a JSON object with the current draft version.') }
  check(data && typeof data==='object' && !Array.isArray(data),'Send a JSON object.')
  for (const key of Object.keys(data)) check(key==='version' || allowed.includes(key),'Unexpected field: '+key)
  check(Number.isSafeInteger(data.version),'Include the current draft version.')
  check(data.version===version,'A newer draft exists. Read the edit context again.',409)
  return data
}

function pagination(params:URLSearchParams,total:number) {
  const page = Number(params.get('page') ?? 1), perPage = Number(params.get('per_page') ?? 20)
  check(Number.isSafeInteger(page*perPage) && Number.isInteger(page) && page>=1 && Number.isInteger(perPage) && perPage>=1 && perPage<=100,
    'Use a positive page number and per_page between 1 and 100.')
  return {total,page,perPage,pages:Math.ceil(total/perPage)}
}

function paginate<T>(list:T[],params:URLSearchParams,version?:number,serialize:(value:T)=>unknown=value=>value) {
  const nav = pagination(params,list.length)
  const {page,perPage} = nav
  const items = list.slice((page-1)*perPage,page*perPage).map(serialize)
  return {items,...nav,version}
}

function publicEntry(site:Site,p:Entry,detail:boolean) {
  const entry = project(p,['id','type','slug','title','description','excerpt','featuredImage','imageAlt','createdAt','updatedAt',
    'publishedAt','categories','tags','terms','authorId','sticky','postFormat'])
  if(p.type==='post') entry.postFormat ||= 'standard'
  entry.url = permalink(site,p)
  entry.date = pageDate(p)
  if (detail) entry.content = textContent(p)
  return entry
}

function entries(site:Site,type:string|null,params:URLSearchParams,editing:boolean) {
  const format=params.get('format')
  if(format) check(validPostFormat(format),'Choose a valid post format.')
  const search = lower(params.get('search') || params.get('q')).trim()
  const taxonomy=params.get('taxonomy'), term=params.get('term')
  const group=taxonomy && taxonomyFor(site,taxonomy)
  if(taxonomy || term) check(group && term,'Supply a taxonomy and term to filter the collection.')
  const branch=group && term && termBranch(group.terms,term)
  const filter = params.get('status')
  const order = params.get('order') || 'desc', by = params.get('orderby') || 'date'
  check(['asc','desc'].includes(order) && ['date','title','updated'].includes(by),'Choose a valid order and orderby.')
  if (filter) check(editing && ['all','draft','ready','pending','private','protected','scheduled','trash'].includes(filter),
    'Use a valid status in edit context.')
  const rows = site.pages.filter(p=>{
    if(format && (p.type!=='post' || (p.postFormat||'standard')!==format)) return false
    if (type && p.type!==type) return false
    if (editing) {
      const current = p.trashedAt ? 'trash' : p.pending ? 'pending' : lower(status(p))
      if (filter ? filter!=='all' && current!==filter : p.trashedAt) return false
    }
    if (params.has('slug') && params.get('slug')!==p.slug) return false
    if (params.has('author') && params.get('author')!==p.authorId) return false
    if (params.has('category') && !p.categories?.includes(params.get('category')||'')) return false
    if (params.has('tag') && !p.tags?.includes(params.get('tag')||'')) return false
    if (group && branch && !p.terms?.[group.slug]?.some(t=>branch.has(t))) return false
    return !search || lower([p.title,p.description,p.excerpt,textContent(p)].join(' ')).includes(search)
  })
  const key:(page:Entry)=>string = by==='title' ? p=>p.title : by==='updated' ? p=>p.updatedAt || '' : pageDate
  return rows.sort((a,b)=>key(a).localeCompare(key(b))*(order==='asc'?1:-1))
}

function updateEntry(page:Entry,data:Input,user:User) {
  for (const field of ['draft','pending','sticky','noIndex','noFollow','comments','publish']) {
    if (field in data) check(typeof data[field]==='boolean','Expected a boolean for '+field+'.')
  }
  if ('authorId' in data && data.authorId!==page.authorId) requirePermission(user,'site')
  if ('content' in data) {
    check(!('children' in data) && typeof data.content==='string','Supply either plain content or block children.')
    const paragraph = page.children.find(b=>b.type==='section' && !b.kind)?.children?.find(b=>b.type==='paragraph')
    check(paragraph,'Use children to edit this layout.')
    paragraph.text = data.content
    delete paragraph.marks
  }
  if ('imageAlt' in data) check(typeof data.imageAlt==='string','Image alternative text must be a string.')
  Object.assign(page,project(data,pageFields))
  if (data.publish) {
    requirePermission(user,'publish',page)
    if (!('draft' in data)) page.draft = false
    if (!('pending' in data)) page.pending = false
  }
}

function newTerm(data:Input):Term {
  check(typeof data.name==='string','Enter a term name.')
  check(data.slug===undefined || typeof data.slug==='string','Choose a valid slug.')
  return {name:data.name,slug:data.slug||slugify(data.name)}
}
function changeTerm(site:Site,key:'categories'|'tags'|'types',slug:string,verb:string,data:Input) {
  const list:Term[] = site[key] ||= []
  const entry = slug ? found(list.find(t=>t.slug===slug)) : newTerm(data)
  if (verb==='DELETE') {
    check(!list.some(t=>t.parent===slug) && !site.pages.some(p=>key==='types'?p.type===slug:p[key]?.includes(slug)),
      'Remove references to this term or type first.',409)
    if(key==='categories') check(site.settings?.defaultCategory!==slug,'Choose a different default category first.')
    list.splice(list.indexOf(entry),1)
    if(key!=='types') renameTerm(site,key,slug,'')
    return {deleted:true,slug}
  }
  if ('description' in data) check(typeof data.description==='string' && data.description.length<=30000,'Invalid description.')
  if ('fields' in data) check(Array.isArray(data.fields) && data.fields.every(k=>typeof k==='string' && /^[a-zA-Z][\w-]*$/.test(k)),
    'Use a list of field keys.')
  Object.assign(entry,project(data,['name','parent','description','fields']))
  if (!slug) list.push(entry)
  return entry
}

function publicMediaSources(site:Site) {
  const sources = new Set<string>()
  function add(value:unknown) { const path=mediaURL(value);if(path) sources.add(path) }
  function visit(node:EntryList,page:Entry) {
    if (node.hidden) return
    add(node.src)
    add(node.source)
    add(node.url)
    if (node.coverSource==='video') add(node.coverVideo)
    if (node.coverSource==='video' || node.coverSource==='featured') add(coverImage(node,page))
    else node.slides?.forEach(add)
    if (node.type==='gallery') node.items?.forEach(item=>add(item.src))
    if (node.source && (node.type==='video' || node.type==='audio')) {
      if (node.type==='video') add(node.poster)
      if (Array.isArray(node.tracks)) node.tracks.forEach(track=>add(track.src))
    }
    for (const child of node.children || []) visit(child,page)
  }
  add(site.settings?.icon)
  add(site.settings?.logo)
  add(site.settings?.shareImage)
  for (const page of site.pages) { add(page.featuredImage); visit(page,page) }
  return sources
}

function publicMedia(db:DB,site:Site,id:string,params:URLSearchParams) {
  const sources=publicMediaSources(site)
  const sql = ' FROM media WHERE trashed=0 AND src IN (SELECT value FROM json_each(?)) AND (? IS NULL OR kind=?)'
  const select = 'SELECT id,src,kind,mime,size,width,height'+sql
  const columns={id:'number',src:'text',kind:'mediaKind',mime:'text',size:'number',width:'number?',height:'number?'} as const
  const json = JSON.stringify([...sources])
  if (id) return {item:found(query(db,select+' AND id=?',columns).get(json,null,null,id))}
  const kind = params.get('kind')
  const nav = pagination(params,query(db,'SELECT count(*) AS total'+sql,{total:'number'}).one(json,kind,kind).total)
  const items = query(db,select+' ORDER BY id DESC LIMIT ? OFFSET ?',columns).all(json,kind,kind,nav.perPage,(nav.page-1)*nav.perPage)
  return {items,...nav}
}

export function createREST({db,store,accounts,extensions,media,discussion}:Options) {
  const receiveMail=createPostByEmail(db,store)
  const community=createCommunity({db,accounts,discussion,pagination})
  const abilities=createAbilities({store,hooks:extensions?.hooks,paginate,updateEntry})
  return async function rest(req:Request,res:Response,send:Send,body:Body) {
    const {pathname,search,searchParams:params} = new URL(req.url,'http://localhost')
    let path
    try {path=decodeURI(pathname.slice(base.length)).normalize('NFC').replace(/^\/|\/$/g,'')} catch {check(false,'Invalid URL')}
    check(!path || /^[\p{L}\p{N}\p{M}_-]+(?:\/[\p{L}\p{N}\p{M}_-]+)*$/u.test(path),'Resource not found.',404)
    const [resource,...parts] = path.split('/')
    const read = ['GET','HEAD'].includes(req.method)
    check(['view','edit'].includes(params.get('context') ?? 'view'),'Use context=view or context=edit.')
    if(resource==='mail') {
      check(!parts.length,'Resource not found.',404)
      return receiveMail(req,send,body,()=>authenticate(accounts,req,false))
    }
    if(resource==='abilities') {
      const signedIn=()=>authenticate(accounts,req,read,true)
      return abilities({req,parts,params,body,send,user:signedIn(),authenticate:signedIn})
    }
    const editing = !read || params.get('context')==='edit'
    const user = editing ? authenticate(accounts,req,read,resource==='users' && parts.length===1 && parts[0]==='me') : null
    if(user && (resource==='comments' || resource==='users')) return community(req,send,body,user,resource,parts,params)
    if (!resource) {
      method(read)
      return send(200,{namespace:'v1',routes:resources.map(route=>base+'/'+route),
        extensions:extensions.hooks?.discover(store.published()?.site,user)||[],
        context:['view','edit'],authentication:'Bearer application password',version:user?store.state(user).version:undefined})
    }
    if(resource==='extensions' && extensions.hooks) {
      const item=await extensions.hooks.endpoint(store.published()?.site,parts,req.method,params,()=>authenticate(accounts,req,read),async()=>{
        const raw=await body(req,1024*1024)
        let input:Input
        try {input=JSON.parse(raw.toString())} catch {check(false,'Send a JSON object.')}
        check(input && typeof input==='object' && !Array.isArray(input),'Send a JSON object.')
        return input
      })
      return send(200,{item:found(item)})
    }
    if (resource==='media' && editing) {
      requirePermission(user,read || !parts.length ? 'upload':'site')
      if (!parts.length && !read) method(req.method==='POST')
      const original = req.url
      req.url = (!parts.length && !read ? '/api/uploads' : '/api/'+path) + search
      try { return await media(req,res,send,user) } finally { req.url = original }
    }
    const state = user ? store.state(user) : null
    const version = state?.version
    const live = editing ? null : store.published()?.site
    const site:Site = state?.site || (live ? {...live,pages:live.pages.filter(p=>isPublic(p))} : {name:'',theme:'',plugins:[],pages:[]})
    const respond = (item:unknown,updated=version) => send(200,{item:found(item),version:updated})
    const list = <T>(rows:T[],serialize?:(item:T)=>unknown) => send(200,paginate(rows,params,version,serialize))
    const verify=()=>{
      const active=accounts.current(req)
      check(user && active?.id===user.id && active.role===user.role,'Sign in again to save.',401)
    }
    const save = async (item:object,created=false,publish=false,draft=site,review?:unknown) => {
      check(user && version!==undefined,'Sign in again to save.',401)
      check(accounts.current(req)?.id===user.id,'Sign in again to save.',401)
      const id='id' in item && typeof item.id==='string'?item.id:undefined
      const proposed={site:draft,version,pageId:publish?id:undefined,
        removed:id && 'deleted' in item && item.deleted && (resource==='posts' || resource==='pages' || resource==='content')?[id]:undefined}
      const saved=publish?await store.publish(user,proposed,review,verify):store.save(user,proposed,false,verify)
      send(created?201:200,{item,version:saved.version})
    }
    if(designRoutes.includes(resource)) {
      check(user && state,'Use authenticated edit context for the design API.',401)
      return designResource({resource,parts,params,editing,user,origin:req.plinthOrigin,action:req.method,read,site,extensions,state,store,respond,list,save,verify,
      input:async (keys:string[])=>{
        const data=await input(req,body,keys,version)
        const active=accounts.current(req)
        check(active?.id===user.id && active.role===user.role,'Sign in again to continue.',401)
        return data
      }})
    }
    if (resource==='settings') {
      check(!parts.length,'Resource not found.',404)
      if (editing) requirePermission(user,'admin')
      if (read) return respond({name:live || state?site.name:undefined,...project(site.settings || {},settingsFields)})
      method(req.method==='PATCH')
      const data = await input(req,body,['name',...settingsFields],version)
      for (const key of settingsFields) {
        if (!(key in data)) continue
        if (['postsPerPage','feedSize'].includes(key)) check(typeof data[key]==='number' && Number.isInteger(data[key]) && data[key]>=1 && data[key]<=100,'Use a value between 1 and 100.')
        else if (key==='weekStarts') check(typeof data[key]==='number' && Number.isInteger(data[key]) && data[key]>=0 && data[key]<=6,'Choose a day between Sunday (0) and Saturday (6).')
        else if (key==='rtl') check(typeof data[key]==='boolean','Use a boolean for rtl.')
        else check(typeof data[key]==='string' && data[key].length<=1000,'Invalid setting: '+key)
      }
      if ('name' in data) {check(typeof data.name==='string','Choose a site name.');site.name = data.name}
      const previous={...site}
      site.settings = {...site.settings,...project(data,settingsFields)}
      if('permalink' in data || 'timezone' in data) {
        try {relink(site,previous)} catch {check(false,'Check the new permalink and time zone.')}
      }
      return save({name:site.name,...project(site.settings,settingsFields)})
    }
    if (resource==='comments') {
      method(read)
      check(!parts.length && params.get('pageId'),'Specify a pageId for the comment thread.')
      const result = discussion.publicThread(store.published()?.site,params.get('pageId'),params)
      return send(200,{items:result.comments,page:result.page,pages:result.pages,total:result.total})
    }
    if (resource==='media') {
      check(parts.length<=1,'Resource not found.',404)
      return send(200,publicMedia(db,site,parts[0],params))
    }
    if (resource==='users') {
      method(read)
      check(parts.length<=1,'Resource not found.',404)
      const authors = new Set(site.pages.map(p=>p.authorId))
      const rows = (site.authors || []).filter(a=>authors.has(a.id))
        .map(({id,name,bio,url,avatar})=>({id,name,...(bio?{bio}:{}),...(url?{url}:{}),...(avatar?{avatar}:{})}))
      return parts.length ? respond(rows.find(a=>a.id===parts[0])) : list(rows)
    }
    if(resource==='taxonomies') {
      const [key,collection,slug]=parts
      check(parts.length<=3 && (!collection || collection==='terms'),'Resource not found.',404)
      const group=key?found(taxonomyFor(site,key)):undefined
      const describe=(t:Taxonomy)=>project(t,['slug','name','singular','hierarchical','types'])
      if(!collection) {
        if(read) return group?respond(describe(group)):list((site.taxonomies||[]).map(describe))
        requirePermission(user,'admin')
        method(key?['PATCH','DELETE'].includes(req.method):req.method==='POST')
        const data=await input(req,body,req.method==='DELETE'?[]:['name','singular','types','hierarchical',...(!key?['slug']:[])],version)
        if(req.method==='DELETE') {
          check(group && site.taxonomies && !group.terms.length,'Remove the terms in this taxonomy first.',409)
          site.taxonomies=site.taxonomies.filter(t=>t!==group)
          for(const page of site.pages) if(page.terms) delete page.terms[key]
          return save({deleted:true,slug:key})
        }
        check(data.slug===undefined || typeof data.slug==='string','Choose a valid slug.')
        const next:Taxonomy=group || {name:'',slug:data.slug || slugify(typeof data.singular==='string'?data.singular:''),terms:[],hierarchical:false,types:['post']}
        Object.assign(next,project(data,['name','singular','types','hierarchical']))
        if(!key) (site.taxonomies??=[]).push(next)
        return save(describe(next),!key)
      }
      check(group,'Resource not found.',404)
      if(read) {
        let rows=group.terms
        if(!editing) {
          const used=new Set(site.pages.flatMap(p=>p.terms?.[key]||[]))
          const parents=new Map(rows.map(t=>[t.slug,t.parent]))
          for(const value of used) {const parent=parents.get(value);if(parent) used.add(parent)}
          rows=rows.filter(t=>used.has(t.slug))
        }
        const items=rows.map(({slug,name,parent,description})=>({slug,name,parent,description,url:termBase(key)+slug}))
        if(slug) return respond(items.find(t=>t.slug===slug))
        return list(items.filter(t=>lower(t.name).includes(lower(params.get('search')))))
      }
      requirePermission(user,'site')
      method(slug?['PATCH','DELETE'].includes(req.method):req.method==='POST')
      const data=await input(req,body,req.method==='DELETE'?[]:['name','description','parent',...(!slug?['slug']:[])],version)
      const item=slug?found(group.terms.find(t=>t.slug===slug)):newTerm(data)
      if(req.method==='DELETE') {
        check(!group.terms.some(t=>t.parent===slug) && !site.pages.some(p=>p.terms?.[key]?.includes(slug)),'Remove references to this term first.',409)
        group.terms.splice(group.terms.indexOf(item),1)
        renameTerm(site,key,slug,'')
        return save({deleted:true,slug})
      }
      Object.assign(item,project(data,['name','description','parent']))
      if(!slug) group.terms.push(item)
      return save(item,!slug)
    }
    if (resource==='categories' || resource==='tags' || resource==='types') {
      check(parts.length<=1,'Resource not found.',404)
      const [slug] = parts
      const types = resource==='types'
      if (read) {
        let rows:Term[] = site[resource] || []
        if (types) rows = [...builtIns,...rows]
        else if (!editing) {
          const used = new Set(site.pages.flatMap(p=>p[resource] || []))
          const parents = new Map(rows.map(t=>[t.slug,t.parent]))
          for (const key of used) {const parent=parents.get(key);if(parent) used.add(parent)}
          rows = rows.filter(t=>used.has(t.slug))
        }
        if (!editing) rows = rows.map(({slug,name,parent,description})=>({slug,name,parent,description}))
        if (slug) return respond(rows.find(row=>row.slug===slug))
        const query = lower(params.get('search'))
        return list(rows.filter(row=>lower(row.name).includes(query)))
      }
      requirePermission(user,types?'admin':'site')
      method(slug ? ['PATCH','DELETE'].includes(req.method) : req.method==='POST')
      const fields = ['name','description',...(types?['fields']:['parent'])]
      if (!slug) fields.push('slug')
      const data = await input(req,body,req.method==='DELETE'?[]:fields,version)
      return save(changeTerm(site,resource,slug,req.method,data),!slug)
    }

    let type
    if (resource==='search') {
      method(read)
      check(!parts.length,'Resource not found.',404)
      type = params.get('type')
    } else if (resource==='posts') type = 'post'
    else if (resource==='pages') type = 'page'
    else if (resource==='content') type = found(parts.shift())
    else check(false,'Resource not found.',404)
    if (type && !['page','post'].includes(type)) found(site.types?.some(t=>t.slug===type))
    const [id,action,revision] = parts
    check(parts.length<=3 && (!revision || action==='revisions' && /^[1-9]\d*$/.test(revision) && Number.isSafeInteger(Number(revision))),'Resource not found.',404)
    const page = id?found(site.pages.find(p=>p.type===type && p.id===id)):undefined
    if (action==='revisions') {
      check(user,'Use context=edit to read revisions.',401)
      method(read)
      if(revision) return respond(store.revisions(user,id,Number(revision)))
      const rows=store.revisions(user,id)
      return list(rows)
    }
    if (read) {
      check(!action,'Resource not found.',404)
      if (page) return respond(editing?page:publicEntry(live??site,page,true))
      return list(entries(site,type,params,editing),editing ? p=>p : p=>publicEntry(live??site,p,false))
    }
    check(user && state && type,'Sign in again to save.',401)
    if (type!=='post') requirePermission(user,'site')
    if (page) requirePermission(user,req.method==='DELETE'?'delete':'edit',page)
    if (action || req.method==='DELETE') {
      method(page && (action ? req.method==='POST' && ['publish','restore'].includes(action) : req.method==='DELETE'))
      const data = await input(req,body,action?[]:['publish','force'],version)
      for (const key of ['publish','force']) if (key in data) check(typeof data[key]==='boolean','Expected a boolean for '+key+'.')
      if (action==='publish') {
        requirePermission(user,'publish',page)
        check(!page.trashedAt,'Restore this entry before publishing.',409)
        page.draft = page.pending = false
        return save(page,false,true)
      }
      if (action==='restore') {
        check(page.trashedAt,'This entry is not in Trash.',409)
        delete page.trashedAt
        page.draft = true
        return save(page)
      }
      if (data.force===true) {
        requirePermission(user,'site')
        check(page.trashedAt && !state.publishedPages.some(p=>p.id===id),'Trash and unpublish this entry first.',409)
        site.pages.splice(site.pages.indexOf(page),1)
        return save({id,deleted:true})
      }
      page.trashedAt = new Date().toISOString()
      return save(page,false,data.publish===true)
    }
    method(id ? req.method==='PATCH' : req.method==='POST')
    const data = await input(req,body,[...pageFields,'content','publish'],version)
    if (!page) check(typeof data.title==='string' && data.title.trim(),'Enter a title.')
    const item = page || blankEntry(site,type,String(data.title),user.id,typeof data.parentId==='string'?data.parentId:undefined)
    const previous=page && {...site,pages:site.pages.map(p=>p===page?{...page}:p)}
    updateEntry(item,data,user)
    if (!page) site.pages.push(item)
    else if(previous && ['slug','parentId','publishAt','authorId','categories'].some(key=>key in data)) {
      try {relink(site,previous)} catch {check(false,'Check the entry URL, date and content.')}
    }
    return save(item,!page,data.publish===true)
  }
}
