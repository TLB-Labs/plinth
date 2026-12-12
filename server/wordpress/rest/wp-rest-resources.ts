import type {EntryRow,TermRow,Snapshot,Group,TypeRow} from './wp-rest-model.ts'
import type {Pagination} from './wp-rest-query.ts'
import type {ReaderContext} from './wp-rest-content.ts'
import {comments} from './wp-rest-comments.ts'
import {matches} from './wp-rest-model.ts'
import {collection,dateFilter,flag,found,ids,requireValue,values} from './wp-rest-query.ts'
import {representations} from './wp-rest-content.ts'

type EntryRoute=TypeRow & {kind:'entry'}
type TermRoute={kind:'term';base:string;group:Group}
export type Route=EntryRoute|TermRoute|{kind:'users'|'comments'|'media'|'search'|'types'|'taxonomies';base:string}
type Context=ReaderContext & {route:Route;ref?:string;nav:Pagination|null}
function within<K extends string>(params:URLSearchParams,key:K,modified=false) {
  const after=dateFilter(params,modified?'modified_after':'after')
  const before=dateFilter(params,modified?'modified_before':'before')
  return (row:Record<K,string>)=>(after===undefined || Date.parse(row[key])>after) && (before===undefined || Date.parse(row[key])<before)
}

function membership(params:URLSearchParams,key:string) {
  const only=new Set(ids(params,key)),except=new Set(ids(params,key+'_exclude'))
  return (id:number)=>(!only.size || only.has(id)) && !except.has(id)
}

function entries(view:Snapshot,route:EntryRoute,params:URLSearchParams,search:string) {
  requireValue(values(params,'status').every(status=>status==='publish'),'Only published entries are public.')
  const created=within(params,'date'),modified=within(params,'modified',true)
  const author=membership(params,'author'),parent=membership(params,'parent')
  const sticky=flag(params,'sticky')
  const filters:((row:EntryRow)=>boolean|undefined)[]=[]
  for(const group of view.taxonomies) {
    const only=new Set(ids(params,group.base)),except=new Set(ids(params,group.base+'_exclude'))
    if(only.size) filters.push(row=>row.terms.get(group.base)?.some(id=>only.has(id)))
    if(except.size) filters.push(row=>!row.terms.get(group.base)?.some(id=>except.has(id)))
  }
  const relation=params.get('tax_relation')?.toUpperCase()||'AND'
  requireValue(['AND','OR'].includes(relation))
  const rows=view.entries.filter(row=>row.type===route.slug && author(row.author) && parent(row.parent) &&
    (sticky===undefined || !!row.page.sticky===sticky) && created(row) && modified(row) && matches(row,search) &&
    (!filters.length || (relation==='OR'?filters.some(f=>f(row)):filters.every(f=>f(row)))))
  return collection(rows,params,{date:r=>r.date,modified:r=>r.modified,title:r=>r.page.title,slug:r=>r.slug,
    parent:r=>r.parent,author:r=>r.author,menu_order:r=>r.position,relevance:r=>Number(r.page.title.toLowerCase().includes(search))},'date','desc')
}

export function termCollection<T extends Omit<TermRow,'group'>>(items:T[],params:URLSearchParams,search:string,byPost:(id:number)=>number[]) {
  const hide=flag(params,'hide_empty')
  const parents=ids(params,'parent'),posts=ids(params,'post')
  const terms=new Set(posts.flatMap(byPost))
  const rows=items.filter(row=>(!hide || row.count) && (!parents.length || parents.includes(row.parent)) &&
    (!posts.length || terms.has(row.id)) && row.name.toLowerCase().includes(search))
  return collection(rows,params,{name:r=>r.name,slug:r=>r.slug,count:r=>r.count,description:r=>r.description},'name')
}

function searchRows(view:Snapshot,params:URLSearchParams,search:string) {
  const type=params.get('type')||'post',kinds=values(params,'subtype')
  requireValue(['post','term'].includes(type),'Choose post or term search.')
  const allows=(slug:string)=>!kinds.length || kinds.includes('any') || kinds.includes(slug)
  const rows=type==='term'?view.taxonomies.filter(g=>allows(g.slug)).flatMap(g=>g.items)
    .filter(row=>row.name.toLowerCase().includes(search)):view.entries.filter(row=>allows(row.type) && matches(row,search))
  return collection<EntryRow|TermRow>(rows,params,{title:r=>'name' in r?r.name:r.page.title,date:r=>'date' in r?r.date:''},type==='term'?'title':'date',type==='term'?'asc':'desc')
}

export function readResource(context:Context):{data:unknown;total?:number} {
  const {db,discussion,view,route,ref,nav,fields,params}=context
  const kind=route.kind
  let media:ReturnType<Snapshot['media']>|undefined
  const library=()=>media??=view.media()
  const format=representations(context,library)
  const search=(params.get('search')||'').toLowerCase().trim()
  function single(item:unknown) {return {data:fields.select(item)}}
  function keyed<T extends TypeRow>(rows:T[],format:(row:T)=>unknown) {
    if(ref) return single(format(found(rows.find(row=>row.slug===ref))))
    return {data:Object.fromEntries(rows.map(row=>[row.slug,fields.select(format(row))]))}
  }
  function many<T>(rows:T[],format:(row:T)=>unknown) {
    requireValue(nav)
    return {total:rows.length,data:rows.slice(nav.offset,nav.offset+nav.size).map(row=>fields.select(format(row)))}
  }
  if(kind==='types') return keyed(view.types,format.types)
  if(kind==='taxonomies') {
    const type=params.get('type')
    return keyed(view.taxonomies.filter(row=>type===null || row.types.includes(type)),format.taxonomies)
  }
  if(kind==='comments') {
    const {rows,total}=comments(db,discussion,view,params,ref,nav)
    return ref?single(format.comments(found(rows[0],'rest_comment_invalid_id'))):{data:rows.map(row=>fields.select(format.comments(row))),total}
  }
  const id=Number(ref)
  if(kind==='entry') {
    if(!ref) return many(entries(view,route,params,search),format.entry)
    const row=view.byID.get(id)
    return single(format.entry(found(row?.type===route.slug?row:undefined,'rest_post_invalid_id')))
  }
  if(kind==='term') return ref?single(format.term(found(route.group.byID.get(id),'rest_term_invalid'))):
    many(termCollection(route.group.items,params,search,id=>view.byID.get(id)?.terms.get(route.base)||[]),format.term)
  if(kind==='search') return many(searchRows(view,params,search),format.search)
  if(kind==='users') {
    if(ref) return single(format.users(found(view.byUser.get(id),'rest_user_invalid_id')))
    requireValue(!params.has('roles') && !params.has('capabilities'),'User roles are private.',401,'rest_forbidden_context')
    const types=values(params,'has_published_posts')
    const authors=new Set(view.entries.filter(row=>types.includes(row.type)).map(row=>row.author))
    const rows=collection(view.users.filter(r=>r.profile.name.toLowerCase().includes(search) &&
      (!types.length || types.includes('true') || authors.has(r.id))),params,{name:r=>r.profile.name,slug:r=>r.slug},'name')
    return many(rows,format.users)
  } else {
    if(ref) return single(format.media(found(library().items.find(row=>row.id===id),'rest_post_invalid_id')))
    requireValue(values(params,'status').every(s=>s==='inherit'),'Only public attachments are available.')
    const date=within(params,'created'),parent=membership(params,'parent')
    const type=params.get('media_type'),mime=params.get('mime_type')
    const rows=collection(library().items.filter(r=>date(r) && parent(0) &&
      (!type || type===r.mime.split('/')[0] || type==='file' && !['image','audio','video'].includes(r.kind)) &&
      (!mime || mime===r.mime) && (r.alt+' '+r.slug).toLowerCase().includes(search)),params,
      {date:r=>r.created,modified:r=>r.created,title:r=>r.alt||r.slug,slug:r=>r.slug},'date','desc')
    return many(rows,format.media)
  }
}
