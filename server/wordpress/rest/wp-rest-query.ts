import type {Response} from '../../types.ts'
export type Fields=ReturnType<typeof fieldsFor>
export type Pagination=ReturnType<typeof pagination>
// Lists may arrive as comma-separated values, repeated parameters or PHP arrays.
export function values(params:URLSearchParams,name:string) {
  return [...params].filter(([key])=>key===name || key.startsWith(name+'[') && /^\[\d*\]$/.test(key.slice(name.length)))
    .flatMap(([,value])=>value.split(',')).map(value=>value.trim()).filter(Boolean)
}
export function requireValue(ok:unknown,message='Invalid parameter.',status=400,code='rest_invalid_param'):asserts ok {
  if(!ok) throw Object.assign(new Error(message),{status,code})
}
export function found<T>(value:T|null|undefined|false,code='rest_no_route') {
  requireValue(value,'Resource not found.',404,code)
  return value
}
function integer(value:string,min=0,max=2147483647) {
  const n=Number(value)
  requireValue(/^\d{1,10}$/.test(value) && Number.isInteger(n) && n>=min && n<=max,'Supply a valid number.')
  return n
}
export function ids(params:URLSearchParams,key:string) {
  return values(params,key).map(value=>integer(value))
}
export function flag(params:URLSearchParams,key:string) {
  if(!params.has(key)) return
  const value=params.get(key)??''
  requireValue(['0','1','false','true'].includes(value),'Supply true or false.')
  return value==='1' || value==='true'
}
export function dateFilter(params:URLSearchParams,key:string) {
  if(!params.has(key)) return
  const value=params.get(key)??''
  const time=Date.parse(value)
  requireValue(/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value) && Number.isFinite(time),'Supply an ISO date.')
  return time
}
export function fieldsFor(params:URLSearchParams) {
  const fields=values(params,'_fields')
  requireValue(fields.length<=100 && fields.every(key=>key.length<=160 && /^[\w:-]+(?:\.[\w:-]+){0,7}$/.test(key)),'Invalid fields.')
  const embed=values(params,'_embed')
  function select(item:unknown,keys=fields):unknown {
    if(!keys.length || item==null || typeof item!=='object') return item
    if(Array.isArray(item)) return item.map(v=>select(v,keys))
    const entries:[string,unknown][]=[]
    for(const [key,value] of Object.entries(item)) {
      if(keys.includes(key)) entries.push([key,value])
      else {
        const sub=keys.filter(k=>k.startsWith(key+'.')).map(k=>k.slice(key.length+1))
        if(sub.length) entries.push([key,select(value,sub)])
      }
    }
    return Object.fromEntries(entries)
  }
  const wants=(name:string)=>!fields.length || fields.some(k=>k===name || k.startsWith(name+'.'))
  const embeds=(rel:string)=>wants('_embedded') && (params.has('_embed') || embed.length>0) &&
    (!embed.length || embed.includes('1') || embed.includes('true') || embed.includes(rel))
  return {select,wants,embeds}
}

export function pagination(params:URLSearchParams) {
  const page=integer(params.get('page')??'1',1)
  const size=integer(params.get('per_page')??'10',1,100)
  const offset=params.has('offset')?integer(params.get('offset')??''):(page-1)*size
  return {page,size,offset}
}
export function headers(res:Pick<Response,'setHeader'>,url:URL,nav:Pagination,total:number) {
  const {page,size}=nav
  const pages=Math.ceil(total/size)
  requireValue(page===1 || page<=pages,'The requested page does not exist.',400,'rest_invalid_page_number')
  res.setHeader('X-WP-Total',String(total))
  res.setHeader('X-WP-TotalPages',String(pages))
  if(url.searchParams.has('offset')) return
  const links:string[]=[]
  function link(n:number,rel:string) {
    const next=new URL(url)
    next.searchParams.set('page',String(n))
    links.push('<'+next.href+'>; rel="'+rel+'"')
  }
  if(page>1) link(page-1,'prev')
  if(page<pages) link(page+1,'next')
  if(links.length) res.setHeader('Link',links.join(', '))
}

export function collection<T extends {id:number;slug:string}>(rows:T[],params:URLSearchParams,orderBy:Record<string,(row:T)=>string|number>,defaultSort:string,defaultOrder='asc') {
  const include=ids(params,'include'),exclude=new Set(ids(params,'exclude'))
  const slugs=params.get('slug')===''?['']:values(params,'slug')
  const by=params.get('orderby')||defaultSort
  const order=params.get('order')||defaultOrder
  requireValue(['asc','desc'].includes(order) && (Object.hasOwn(orderBy,by) || by==='id' || by==='include' && include.length),
    'Choose a valid order and orderby.')
  const positions=new Map(include.map((id,i)=>[id,i]))
  const result=rows.filter(r=>(!include.length || positions.has(r.id)) && !exclude.has(r.id) && (!slugs.length || slugs.includes(r.slug)))
  const get:(row:T)=>string|number=by==='id'?r=>r.id:by==='include'?r=>positions.get(r.id)??0:orderBy[by]
  const dir=order==='asc' || by==='include'?1:-1
  return result.sort((a,b)=>{
    const x=get(a),y=get(b)
    return dir*((typeof x==='number' && typeof y==='number'?x-y:String(x).localeCompare(String(y))) || a.id-b.id)
  })
}
