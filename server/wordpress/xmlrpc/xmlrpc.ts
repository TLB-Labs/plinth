import type {DB,Request,Send,Body,Entry,Site,Block,Store,User,Input,Media,Discussion} from '../../types.ts'
import {select} from '../../sqlite.ts'
import {message,errorStatus} from '../../input.ts'
import type {MethodCall} from './xmlrpc-classic.ts'
import {can,requirePermission} from '../../admin/accounts.ts'
import {check} from '../../content/content-store.ts'
import {blankEntry,localDate,utcDate} from '../../../public/content/entry.ts'
import {permalink,pageDate,postFormats,relink,status} from '../../../public/site/content.ts'
import {assigned} from '../../../public/content/taxonomies.ts'
import {mediaURL} from '../../../public/site/render.ts'
import {block} from '../../../public/blocks/model.ts'
import {exportHTML,htmlBlocks} from '../../transfer/html-blocks.ts'
import {parseCall,rpcResponse,integer as idNumber} from './xmlrpc-codec.ts'
import {classicCall,classicMethods} from './xmlrpc-classic.ts'
import {xmlrpcMedia} from './xmlrpc-media.ts'
import {commentMethods,xmlrpcComments} from './xmlrpc-comments.ts'
import {taxonomyGroups,termMethods,xmlrpcTerms} from './xmlrpc-terms.ts'

type PostingStore=Pick<Store,'state'|'save'> & {published:()=>{site:Site}|null|undefined}
type Lookup={get(src:string,kind:string):{src:string;alt:string;caption:string}|undefined}
type Change={user:User;expectedType?:string;method:string;arg?:unknown;input:unknown;origin:string;verify:()=>void}
type Authentication={applicationUser(password:string):User|null|undefined}
const uploads=['wp.uploadFile','metaWeblog.newMediaObject']
const mediaMethods=[...uploads,'wp.getMediaLibrary','wp.getMediaItem']
const methods=['system.listMethods',...classicMethods,...mediaMethods,...commentMethods,'wp.getUsersBlogs','wp.getProfile','wp.getOptions','wp.getPostStatusList',
  'wp.getPostFormats',...termMethods,'wp.getPosts','wp.getPost','wp.newPost','wp.editPost','wp.deletePost']
const types=['page','post']
const fields=['post_title','post_type','post_excerpt','post_content','post_status','post_name','post_format','sticky',
  'comment_status','post_date','post_date_gmt','post_parent','post_thumbnail','terms','terms_names','plinth_version']
const codes={'Trash':'trash','Scheduled':'future','In review':'pending','Draft':'draft','Private':'private','Protected':'publish','Ready':'publish'}
export const wordpressStatus=(page:Entry)=>codes[status(page)]
const record=(value:unknown):value is Input=>!!value && typeof value==='object' && !Array.isArray(value) && !(value instanceof Date) && !Buffer.isBuffer(value)
function options(input:Input={},count=10) {
  const {number=count,offset=0}=input
  check(record(input) && typeof offset==='number' && typeof number==='number' && Number.isInteger(offset) && offset>=0 && Number.isInteger(number) && number>0 && number<=100,
    'Choose an offset and a limit between 1 and 100.')
  return [offset,offset+number]
}
function layout(page:Entry) {
  const bodies=page.children.filter(b=>b.kind!=='header' && b.kind!=='footer' && b.name!=='Footer')
  const section=bodies.length===1?bodies[0]:undefined
  if(section?.type!=='section' || section.children?.[0]?.type!=='post-title') return
  const start=section.children[1]?.type==='post-meta'?2:1
  return {section,children:section.children,start,blocks:section.children.slice(start)}
}
export function wordpressHTML(page:Entry,site:Site,origin:string) {
  const body=layout(page)
  return exportHTML(body?{...page,children:body.blocks}:page,origin,(src:string)=>mediaURL(src)?origin+src:'',site)
}
function replaceBody(page:Entry,content:unknown,site:Site,origin:string,lookup:Lookup) {
  check(typeof content==='string','Send post_content as HTML.')
  if(content===wordpressHTML(page,site,origin)) return
  const body=layout(page)
  const simple=['paragraph','heading','list','ordered-list','pullquote','image','code','separator','preformatted','more','page-break']
  const editable=(b:Block)=>!b.hidden && !b.locked && !b.syncId && !b.syncKey && !b.bindings && !b.marks?.some(m=>m.type==='footnote')
  check(body && editable(body.section) && body.blocks.every(b=>simple.includes(b.type) && editable(b)),
    'Open this layout in the visual editor to replace its content.',409)
  const report={unsupportedBlocks:0,malformedBlocks:0,removed:0,layouts:0}
  const media=(url:string,id:string|undefined,kind:string)=>{
    let path
    try {
      const local=new URL(url,origin)
      if(local.origin===origin) path=mediaURL(local.pathname)
    } catch {}
    const match=path && lookup.get(path,kind)
    check(match,'Upload this media to the site first.')
    return match
  }
  const blocks:Block[]=htmlBlocks(content,{media,report})
  check(!report.unsupportedBlocks && !report.malformedBlocks && !report.removed && blocks.every(b=>simple.includes(b.type)),
    'Use paragraphs, headings, lists, quotes, code or local images. Open the visual editor for other blocks.')
  check(blocks.length || !content.trim(),'No supported content was found.')
  if(!blocks.length) blocks.push(block('paragraph',{text:'',size:18}))
  for(const [index,b] of blocks.entries()) {
    const old=body.blocks[index]
    if(old?.type===b.type) {
      // Keep the existing layer ID, local styles and note threads for an edit in place.
      const {text,marks,src,alt,caption,start,...existing}=old
      blocks[index]={...existing,...b,id:old.id,size:old.size??b.size}
    }
  }
  body.children.splice(body.start,body.blocks.length,...blocks)
}

// UUIDs stay internal. XML-RPC callers can send the same positive 32-bit IDs
// after a rename, reordering, trash/restore or server restart.
export function wordpressPosts(db:DB,store:Pick<Store,'state'|'save'>) {
  const find=select(db,'SELECT external FROM wordpress_ids WHERE kind=? AND local=?',{external:'number'})
  const insert=db.prepare('INSERT INTO wordpress_ids(kind,local) VALUES(?,?)')
  const local=select(db,'SELECT local FROM wordpress_ids WHERE kind=? AND external=?',{local:'text'})
  const lookup=select(db,'SELECT src,alt,caption FROM media WHERE src=? AND kind=? AND trashed=0',{src:'text',alt:'text',caption:'text'})
  const number=(kind:string,key?:string|null)=>key?find.get(kind,key)?.external ?? Number(insert.run(kind,key).lastInsertRowid):0
  const identify=(kind:string,id:unknown)=>local.get(kind,idNumber(id))?.local

  function thumbnail(src?:string) {
    return src?select(db,"SELECT id FROM media WHERE src=? AND kind='image' AND trashed=0",{id:'number'}).get(src)?.id||0:0
  }
  function working(user:User,expectedType?:string,write=false) {
    const state=store.state(user,{readOnly:!write})
    const {site}=state
    const groups=taxonomyGroups(state,number)
    const entry=(id:unknown)=>{
      const key=identify('post',id)
      const page=site.pages.find(p=>p.id===key && types.includes(p.type) && !p.trashedAt)
      check(page && (!expectedType || page.type===expectedType),'Entry not found.',404)
      requirePermission(user,'edit',page)
      return page
    }
    return {...state,entry,groups}
  }
  async function save({user,expectedType,method,arg,input,origin,verify}:Change) {
    const state=working(user,expectedType,true)
    const {site,version,entry,groups}=state
    const creating=method==='wp.newPost',deleting=method==='wp.deletePost'
    check(record(input) && Object.keys(input).every(k=>fields.includes(k)),'Unsupported or missing post fields.')
    check(input.plinth_version===undefined || input.plinth_version===version,'This draft has changed. Read it again.',409)
    const previous=creating?null:entry(arg)
    const type=input.post_type??previous?.type??'post'
    check(typeof type==='string' && types.includes(type) && (!previous || type===previous.type),'Unsupported change of post type.')
    if(type==='page') requirePermission(user,'site')
    const title=input.post_title??previous?.title
    check(typeof title==='string' && title.trim(),'Enter a title.')
    const page:Entry=previous?structuredClone(previous):blankEntry(site,type,title.trim(),user.id)
    const released=!creating && state.publishedPages.find(p=>p.id===page.id)
    const wasLive=!!released
    let publish=wasLive && !page.draft && !page.pending && released.updatedAt===page.updatedAt
    if(deleting) {
      requirePermission(user,'delete',page)
      check(page.slug,'Choose another home page first.',409)
      page.trashedAt=new Date().toISOString()
      publish=wasLive
    } else {
      page.title=title.trim()
      if('post_excerpt' in input) {
        check(typeof input.post_excerpt==='string','Invalid excerpt.')
        page.excerpt=input.post_excerpt
      }
      if('post_name' in input && input.post_name!==page.slug) {
        check(page.slug && typeof input.post_name==='string' && input.post_name,'Enter a valid slug.')
        page.slug=input.post_name
      }
      if(creating || 'post_content' in input) replaceBody(page,input.post_content??'',site,origin,lookup)
      if('post_thumbnail' in input) {
        const id=idNumber(input.post_thumbnail)
        check(Number.isInteger(id) && id>=0,'Choose a featured image.')
        if(id!==thumbnail(page.featuredImage) || !id && page.featuredImage) {
          requirePermission(user,'upload')
          const image=id?select(db,"SELECT src,alt FROM media WHERE id=? AND kind='image' AND trashed=0",{src:'text',alt:'text'}).get(id):undefined
          check(!id || image,'Choose an active image from the library.')
          page.featuredImage=image?.src||''
          page.imageAlt=image?.alt||''
        }
      }
      if('post_parent' in input) {
        check(type==='page' && page.slug,'Choose a child page.')
        const parent=idNumber(input.post_parent)===0?null:entry(input.post_parent)
        check(!parent || parent.type==='page' && parent.id!==page.id && parent.slug,'Choose a parent page.')
        page.parentId=parent?.id||''
      }
      if('post_format' in input) {
        check(type==='post' && typeof input.post_format==='string' && postFormats.some(([key])=>key===input.post_format),'Unknown post format.')
        page.postFormat=input.post_format
      }
      if('sticky' in input) {
        check(type==='post' && typeof input.sticky==='boolean','Expected a sticky flag.')
        if(!!page.sticky!==input.sticky) requirePermission(user,'site')
        page.sticky=input.sticky
      }
      if('comment_status' in input) {
        check(input.comment_status==='open' || input.comment_status==='closed','Invalid comment status.')
        page.comments=input.comment_status==='open'
      }
      check(!input.terms || !input.terms_names,'Supply term IDs or names.')
      const assignments=input.terms||input.terms_names
      if(assignments!==undefined) {
        check(record(assignments),'Supply terms by taxonomy.')
        for(const [name,items] of Object.entries(assignments)) {
          const group=groups.find(g=>g.name===name && g.types.includes(type))
          check(group,'Choose a taxonomy available on this content type.')
          check(Array.isArray(items) && items.length<=100,'Supply up to 100 terms.')
          const slugs=[...new Set(items.map(item=>{
            const slug=input.terms && identify(group.kind,item)
            const matches=group.rows.filter(t=>input.terms?t.slug===slug:t.name===item)
            check(matches.length===1,'Choose an existing, unambiguous term.')
            return matches[0].slug
          }))]
          if(group.key==='categories' || group.key==='tags') page[group.key]=slugs
          else (page.terms??={})[group.key]=slugs
        }
      }
      if(input.post_date_gmt!==undefined) {
        check(input.post_date_gmt instanceof Date,'Use an XML-RPC date.')
        page.publishAt=input.post_date_gmt.toISOString()
      } else if(input.post_date!==undefined) {
        check(input.post_date instanceof Date,'Use an XML-RPC date.')
        const time=input.post_date.toISOString()
        const offset=utcDate(time.slice(0,16),site.settings?.timezone||'UTC')
        page.publishAt=offset.slice(0,17)+time.slice(17)
      }
      if(input.post_status!==undefined) {
        const target=input.post_status
        check(typeof target==='string' && ['draft','pending','publish','private','future'].includes(target),'Unsupported post status.')
        check(target!=='future' || Date.parse(page.publishAt||'')>Date.now(),'Enter a future publication date.')
        page.pending=target==='pending'
        page.draft=target==='draft' || page.pending
        if(!page.draft) {
          requirePermission(user,'publish',page)
          if(target==='private') page.visibility='private'
          else if(page.visibility==='private') page.visibility='public'
        }
        publish=wasLive || !page.draft
      }
    }
    if(publish) requirePermission(user,'publish',page)
    const prior={...site,pages:site.pages.slice()}
    if(!previous) site.pages.push(page)
    else {
      site.pages[site.pages.indexOf(previous)]=page
      relink(site,prior)
    }
    const saved=await store.save(user,{site,version,pageId:publish?page.id:undefined},publish,verify)
    return {page,site,version:saved.version}
  }
  return {working,save,number,identify,thumbnail}
}

export function createXMLRPC(db:DB,store:PostingStore,accounts:Authentication,media?:Media,discussion?:Discussion) {
  const {working,save,number,identify,thumbnail}=wordpressPosts(db,store)

  async function run({method,params,expectedType}:MethodCall,origin:string):Promise<unknown> {
    check(methods.includes(method),'Unknown XML-RPC method.',-32601)
    if(method==='system.listMethods') return methods
    if(classicMethods.includes(method)) return classicCall(method,params,origin,run)
    const discover=method==='wp.getUsersBlogs'
    if(!discover) check([0,1].includes(idNumber(params.shift())),'Unknown site.',404)
    const [email,password,arg,more]=params
    const authenticate=()=>{
      const actor=typeof password==='string' && password.length<=256 && accounts.applicationUser(password)
      check(actor && typeof email==='string' && actor.email===email.trim().toLowerCase(),'Invalid application credentials.',403)
      requirePermission(actor,'write')
      return actor
    }
    const user=authenticate()
    const live=store.published()?.site
    check(live?.settings?.xmlRpc,'Remote publishing is disabled.',403)
    const verify=()=>{
      const actor=authenticate()
      check(actor.id===user.id && actor.role===user.role && store.published()?.site.settings?.xmlRpc,'Sign in again.',403)
    }
    if(commentMethods.includes(method)) {
      check(discussion,'Discussion unavailable.',503)
      return xmlrpcComments({db,discussion,user,live,origin,method,arg,more,number,identify})
    }
    if(termMethods.includes(method)) return xmlrpcTerms({db,store,user,method,arg,more,extra:params[4],number,identify,verify})
    if(mediaMethods.includes(method)) {
      check(media,'Media unavailable.',503)
      return xmlrpcMedia({db,media,user,verify,origin,method,arg})
    }
    if(discover) return [{isAdmin:can(user,'admin'),blogid:'1',blogName:live.name,url:origin+'/',xmlrpc:origin+'/xmlrpc.php'}]
    if(method==='wp.getProfile') return {user_id:String(number('user',user.id)),username:user.email,email:user.email,
      display_name:user.name,roles:[user.role],bio:user.bio||'',url:user.url||''}
    if(method==='wp.getOptions') {
      const values={blog_title:live.name,blog_tagline:live.settings.tagline||'',home_url:origin,siteurl:origin,software_name:'Plinth',
        time_zone:live.settings.timezone||'UTC',blog_public:!live.settings.discourageSearch}
      check(arg===undefined || Array.isArray(arg),'Supply option names as an array.')
      return Object.fromEntries(Object.entries(values).filter(([k])=>!arg?.length || arg.includes(k))
        .map(([key,value])=>[key,{desc:key,readonly:true,value}]))
    }
    if(method==='wp.getPostStatusList') return {draft:'Draft',pending:'Pending review',
      ...(user.role!=='contributor'?{publish:'Published',private:'Private',future:'Scheduled'}:{})}
    if(method==='wp.getPostFormats') return Object.fromEntries(postFormats)
    const write=['wp.newPost','wp.editPost','wp.deletePost'].includes(method)
    if(write) {
      const input=method==='wp.newPost'?arg:method==='wp.deletePost'?{}:more
      const {page}=await save({user,expectedType,method,arg,input,origin,verify})
      return method==='wp.newPost'?number('post',page.id):true
    }
    const {site,version,groups,entry}=working(user,expectedType)
    function describe(page:Entry) {
      check(more===undefined || Array.isArray(more) && more.every(v=>typeof v==='string'),'Supply fields as an array.')
      const full=!more?.length || more.includes('post')
      const date=pageDate(page)||page.updatedAt
      const data:Input={post_id:String(number('post',page.id)),post_type:page.type,post_title:page.title,post_name:page.slug,
        post_status:wordpressStatus(page),post_author:String(number('user',page.authorId)),post_parent:String(number('post',page.parentId)),
        post_thumbnail:thumbnail(page.featuredImage),post_excerpt:page.excerpt||'',post_format:page.postFormat||'standard',sticky:!!page.sticky,
        comment_status:(page.comments??(site.settings?.discussion?.[page.type==='post'?'posts':'pages']??page.type==='post'))?'open':'closed',
        link:origin+permalink(site,page),plinth_version:version}
      function addDate(name:string,date?:string) {
        if(!date) return
        const utc=new Date(date)
        data[name+'_gmt']=utc
        data[name]=new Date(localDate(date,site.settings?.timezone||'UTC')+utc.toISOString().slice(16))
      }
      addDate('post_date',date)
      addDate('post_modified',page.updatedAt)
      if(full || more?.includes('post_content')) data.post_content=wordpressHTML(page,site,origin)
      if(!more?.length || more.includes('terms')) data.terms=groups.filter(g=>g.types.includes(page.type)).flatMap(g=>
        g.rows.filter(t=>assigned(page,g.key).includes(t.slug)).map(g.describe))
      return full?data:Object.fromEntries(Object.entries(data).filter(([key])=>key==='post_id'||more?.includes(key)))
    }
    if(method==='wp.getPost') return describe(entry(arg))
    if(method==='wp.getPosts') {
      const filter=arg??{}
      check(record(filter),'Choose an offset and a limit between 1 and 100.')
      const type=filter.post_type||'post'
      check(typeof type==='string' && types.includes(type),'Unsupported post type.')
      const range=options(filter)
      const search=String(filter.s||'').toLowerCase()
      const statuses=filter.post_status?(Array.isArray(filter.post_status)?filter.post_status:[filter.post_status]):undefined
      const field:(page:Entry)=>string=filter.orderby==='title'?p=>p.title:filter.orderby==='modified'?p=>p.updatedAt||'':pageDate
      const direction=String(filter.order).toLowerCase()==='asc'?1:-1
      return site.pages.filter(p=>p.type===type && !p.trashedAt && can(user,'edit',p) &&
        (!statuses || statuses.includes('any') || statuses.includes(wordpressStatus(p))) && p.title.toLowerCase().includes(search))
        .sort((a,b)=>direction*field(a).localeCompare(field(b))).slice(...range).map(describe)
    }

  }
  return async function xmlrpc<T>(req:Request,send:Send<T>,body:Body) {
    if(!store.published()?.site.settings?.xmlRpc) return send(404,{error:'Not found.'})
    if(req.method!=='POST') return send(405,{error:'Use POST.'})
    if(req.headers.origin!==undefined || req.headers['sec-fetch-site']!==undefined) return send(403,{error:'Use a publishing client.'})
    if(!/^(?:application|text)\/xml(?:\s*;.*)?$/i.test(req.headers['content-type']||'')) return send(415,{error:'Send XML.'})
    let xml
    try {
      const raw=await body(req,12*1024*1024)
      const call=parseCall(raw)
      check(raw.length<=2*1024*1024 || uploads.includes(call.method),'Request body too large.',413)
      check(req.plinthOrigin,'Missing site origin.',500)
      xml=rpcResponse(await run(call,req.plinthOrigin))
      check(Buffer.byteLength(xml)<=8*1024*1024,'Request fewer entries or fields.',413)
    } catch(error) {
      const code=errorStatus(error)
      const faultCode=Number.isInteger(code)?code:500
      xml=rpcResponse({faultCode,faultString:faultCode===500?'Unable to complete this operation.':message(error)},true)
    }
    return send(200,xml,'text/xml; charset=utf-8')
  }
}
