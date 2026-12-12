import type {DB,Request,Send,Body,Response,Site,Store,User,Entry,Input} from '../../types.ts'
import type {Fields} from './wp-rest-query.ts'
import {record} from '../../input.ts'
import {can,requirePermission} from '../../admin/accounts.ts'
import {pageDate,permalink,textContent} from '../../../public/site/content.ts'
import {localDate,utcDate} from '../../../public/content/entry.ts'
import {assigned} from '../../../public/content/taxonomies.ts'
import {escape} from '../../../public/site/render.ts'
import {wordpressHTML,wordpressPosts,wordpressStatus} from '../xmlrpc/xmlrpc.ts'
import {content} from './wp-rest-content.ts'
import {draftTerms} from './wp-rest-terms.ts'
import {collection,flag,headers,ids,pagination,requireValue,values} from './wp-rest-query.ts'

export type Login={applicationUser:(token:string)=>User|null|undefined}
export type DraftStore=Pick<Store,'state'|'save'> & {published:()=>{site:Site}|null|undefined}
type EditRequest<T>={req:Request;res:Response;send:Send<T>;body?:Body;url:URL;base:string;ref?:string;fields:Fields}
type Posts=ReturnType<typeof wordpressPosts>
type State={site:Site;version:number}
const statuses=['draft','pending','publish','private','future']
const aliases:Record<string,string>={status:'post_status',slug:'post_name',parent:'post_parent',comment_status:'comment_status',
  format:'post_format',featured_media:'post_thumbnail',sticky:'sticky',plinth_version:'plinth_version'}
const etag=(version:number)=>'"plinth-'+version+'"'

function credentials(req:Request,accounts:Login) {
  requireValue(req.headers.origin===undefined && req.headers.cookie===undefined &&
    !Object.keys(req.headers).some(key=>key.startsWith('sec-fetch-')),'Use a server publishing client.',403,'rest_forbidden')
  const auth=req.headers.authorization
  const match=typeof auth==='string' && auth.length<=1024 && /^Basic ([a-z0-9+/]+={0,2})$/i.exec(auth)
  const bytes=match && Buffer.from(match[1],'base64')
  const decoded=bytes && match && bytes.toString('base64')===match[1]?bytes.toString('utf8'):''
  const separator=decoded.indexOf(':')
  const password=separator>0?decoded.slice(separator+1):''
  const user=password && password.length<=256?accounts.applicationUser(password):null
  requireValue(user?.application && !user.local && user.email===decoded.slice(0,separator).trim().toLowerCase(),
    'Use a matching account email and application password.',401,'rest_not_logged_in')
  requirePermission(user,'write')
  return user
}

function date(raw:unknown,local:boolean,timezone:string) {
  requireValue(typeof raw==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)?$/.test(raw),
    'Use an ISO date and time.')
  let value=raw
  const clock=value.slice(0,19)
  const parsed=new Date(clock+'Z')
  requireValue(Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0,19)===clock,'Choose a valid date and time.')
  const absolute=/(?:Z|[+-]\d\d:\d\d)$/.test(value)
  if(local && !absolute) {
    let utc
    try {utc=utcDate(value.slice(0,16),timezone)} catch {requireValue(false,'Choose an existing local time.')}
    value=utc.slice(0,17)+value.slice(17)
  }
  const result=new Date(absolute?value:value+'Z')
  requireValue(Number.isFinite(result.valueOf()),'Choose a valid time zone offset.')
  return result
}

function changes(input:Input,type:string,version:number,timezone:string) {
  const data:Input & {terms?:Input}={post_type:type,plinth_version:version}
  for(const [key,value] of Object.entries(input)) {
    if(['title','content','excerpt'].includes(key)) {
      const text=record(value)?value.raw:value
      requireValue(typeof text==='string','Supply text or a raw field.')
      data['post_'+key]=text
    } else if(key==='categories' || key==='tags') {
      requireValue(type==='post' && Array.isArray(value) && value.every(v=>Number.isSafeInteger(v) && v>0),'Supply existing numeric term IDs.')
      data.terms??={}
      data.terms[key==='categories'?'category':'post_tag']=value
    } else if(key==='date' || key==='date_gmt') {
      requireValue(!data.post_date_gmt,'Supply one publication date.')
      data.post_date_gmt=date(value,key==='date',timezone)
    } else {
      requireValue(Object.hasOwn(aliases,key),'Unsupported post field.')
      if(key==='featured_media' || key==='parent') requireValue(typeof value==='number' && Number.isSafeInteger(value) && value>=0,'Supply a nonnegative ID.')
      if(key==='status') requireValue(typeof value==='string' && statuses.includes(value),'Choose a valid post status.')
      if(key==='plinth_version') requireValue(value===version,'This draft has changed. Read it again.',409,'rest_conflict')
      data[aliases[key]]=value
    }
  }
  return data
}

async function readJSON(req:Request,body:Body,deleting:boolean) {
  const bytes=await body(req,2*1024*1024)
  if(deleting && !bytes.length) return {}
  requireValue(/^application\/json(?:\s*;.*)?$/i.test(req.headers['content-type']||''),'Send a JSON object.',415,'rest_invalid_json')
  let data:unknown
  try {data=JSON.parse(bytes.toString('utf8'))} catch {}
  requireValue(record(data),'Send a JSON object.',400,'rest_invalid_json')
  return data
}

function list(state:State,params:URLSearchParams,posts:Posts,type:string,user:User) {
  const statusesWanted=values(params,'status')
  requireValue(statusesWanted.every(s=>s==='any' || statuses.includes(s)),'Choose a valid post status.')
  const author=ids(params,'author'),parents=ids(params,'parent')
  const search=params.get('search')?.trim().toLowerCase()
  const rows=[]
  for(const page of state.site.pages) {
    if(page.type!==type || page.trashedAt || !can(user,'edit',page)) continue
    if(statusesWanted.length && !statusesWanted.includes('any') && !statusesWanted.includes(wordpressStatus(page))) continue
    if(search && ![page.title,page.excerpt,textContent(page)].join(' ').toLowerCase().includes(search)) continue
    if(author.length && !author.includes(posts.number('user',page.authorId))) continue
    if(parents.length && !parents.includes(posts.number('post',page.parentId))) continue
    rows.push({id:posts.number('post',page.id),slug:page.slug,page})
  }
  return collection(rows,params,{date:r=>pageDate(r.page),modified:r=>r.page.updatedAt||'',title:r=>r.page.title,slug:r=>r.slug},'date','desc')
}

function describe(posts:Posts,state:State,page:Entry,origin:string,fields:Fields) {
  const {site,version}=state
  const id=posts.number('post',page.id),link=origin+permalink(site,page)
  const base=origin+'/wp-json/wp/v2/'+page.type+'s'
  const protectedEntry=page.visibility==='password'
  const result:Input={id,slug:page.slug,status:wordpressStatus(page),type:page.type,link,
    title:{raw:page.title,rendered:escape(page.title)},author:posts.number('user',page.authorId),
    comment_status:(page.comments??site.settings?.discussion?.[page.type==='post'?'posts':'pages']??(page.type==='post'))?'open':'closed',
    featured_media:posts.thumbnail(page.featuredImage),plinth_version:version,
    _links:{self:[{href:base+'/'+id}],collection:[{href:base}]}}
  if(fields.wants('content')) result.content={raw:wordpressHTML(page,site,origin),
    rendered:content(site,page,origin),protected:protectedEntry}
  if(fields.wants('excerpt')) {
    const text=page.excerpt||textContent(page,true).trim().split(/\s+/).slice(0,55).join(' ')
    result.excerpt={raw:page.excerpt||'',rendered:text?'<p>'+escape(text)+'</p>':'',protected:protectedEntry}
  }
  for(const [key,value] of [['date',pageDate(page)],['modified',page.updatedAt]] as const) {
    if(!value) continue
    const utc=new Date(value).toISOString().slice(0,19)
    result[key+'_gmt']=utc
    result[key]=localDate(value,site.settings?.timezone||'UTC')+utc.slice(16)
  }
  if(page.type==='page') result.parent=posts.number('post',page.parentId)
  else {
    result.format=page.postFormat||'standard'
    result.sticky=!!page.sticky
    result.categories=assigned(page,'categories').map(s=>posts.number('term:category',s))
    result.tags=assigned(page,'tags').map(s=>posts.number('term:post_tag',s))
  }
  return fields.select(result)
}

export function createWPEditor(db:DB,store:DraftStore,accounts:Login) {
  const posts=wordpressPosts(db,store)
  return async function edit<T>({req,res,send,body,url,base,ref,fields}:EditRequest<T>) {
    const params=url.searchParams,origin=url.origin
    const user=credentials(req,accounts)
    const read=['GET','HEAD'].includes(req.method)
    const termBase=base==='categories' || base==='tags'?base:undefined
    const type=base==='posts'?'post':'page'
    if(base==='pages' || (termBase && !read)) requirePermission(user,'site')
    const verify=()=>{
      const current=credentials(req,accounts)
      requireValue(current.id===user.id && current.role===user.role && store.published()?.site.settings?.[termBase?'wpRestTerms':'wpRestEditing']===true,
        'Publishing access changed. Sign in again.',403,'rest_forbidden')
    }
    const state=posts.working(user,termBase?undefined:type)
    const terms=(snapshot:typeof state,key:'categories'|'tags')=>draftTerms(snapshot,key,
      {db,store,user,verify,number:posts.number,identify:posts.identify},url)
    if(read) {
      res.setHeader('ETag',etag(state.version))
      if(ref) return send(200,termBase?fields.select(terms(state,termBase).one(ref)):describe(posts,state,state.entry(ref),origin,fields))
      const nav=pagination(params)
      if(termBase) {
        const group=terms(state,termBase)
        const rows=group.list()
        headers(res,url,nav,rows.length)
        return send(200,rows.slice(nav.offset,nav.offset+nav.size).map(row=>fields.select(group.describe(row.term,row.id))))
      }
      const rows=list(state,params,posts,type,user)
      headers(res,url,nav,rows.length)
      return send(200,rows.slice(nav.offset,nav.offset+nav.size).map(row=>describe(posts,state,row.page,origin,fields)))
    }

    const deleting=req.method==='DELETE'
    if(!termBase) requireValue(!flag(params,'force'),'Permanent deletion is unavailable.',403,'rest_forbidden')
    const match=req.headers['if-match']
    requireValue(match===undefined || match===etag(state.version),'The working version has changed.',412,'rest_precondition_failed')
    if(ref && !termBase) state.entry(ref)
    requireValue(body,'Request body unavailable.',500)
    const data=await readJSON(req,body,deleting)
    verify()
    if(termBase) {
      const current=posts.working(user,undefined,true)
      requireValue(current.version===state.version,'This draft has changed. Read it again.',409,'rest_conflict')
      const saved=terms(current,termBase).write(data,ref,deleting)
      res.setHeader('ETag',etag(saved.version))
      if(!ref) res.setHeader('Location',saved.location)
      return send(ref?200:201,fields.select(saved.result))
    }
    if(deleting) {
      requireValue(Object.keys(data).every(k=>['force','plinth_version'].includes(k)) && (!('force' in data) || data.force===false),
        'Only moving to Trash is supported.')
      delete data.force
    } else requireValue(Object.keys(data).some(k=>k!=='plinth_version'),'Supply a post field to change.')
    const input=changes(data,type,state.version,state.site.settings?.timezone||'UTC')
    const method=deleting?'wp.deletePost':ref?'wp.editPost':'wp.newPost'
    const saved=await posts.save({user,expectedType:type,method,arg:ref,input,origin,verify})
    res.setHeader('ETag',etag(saved.version))
    if(!ref) res.setHeader('Location',origin+'/wp-json/wp/v2/'+type+'s/'+posts.number('post',saved.page.id))
    return send(ref?200:201,describe(posts,saved,saved.page,origin,fields))
  }
}
