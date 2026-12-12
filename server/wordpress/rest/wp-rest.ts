import type {Request,Response,DB,Send,Body,Discussion} from '../../types.ts'
import type {DraftStore,Login} from './wp-rest-edit.ts'
import type {Snapshot} from './wp-rest-model.ts'
import type {Route} from './wp-rest-resources.ts'
import {message,errorStatus,record} from '../../input.ts'
import {commentIDs} from './wp-rest-ids.ts'
import {publicSnapshot} from './wp-rest-model.ts'
import {fieldsFor,found,headers,pagination,requireValue} from './wp-rest-query.ts'
import {readResource} from './wp-rest-resources.ts'
import {createWPEditor} from './wp-rest-edit.ts'

type Options={db:DB;store:DraftStore;discussion:Pick<Discussion,'visible'>;accounts?:Login}
const namespace='wp/v2'
const methods=['GET','HEAD','OPTIONS']
function routes(view:Snapshot) {
  const rows:Route[]=[...view.types.filter(t=>t.base!=='media').map(t=>({kind:'entry' as const,...t})),
    ...view.taxonomies.map(group=>({kind:'term' as const,base:group.base,group})),
    ...(['media','comments','users','search','types','taxonomies'] as const).map(kind=>({kind,base:kind}))]
  return new Map(rows.map(route=>[route.base,route]))
}
function routeMethods(base:string,single:boolean,editing:ReadonlySet<string>) {
  if(!editing.has(base)) return ['GET']
  return single?['GET','POST','PUT','PATCH','DELETE']:['GET','POST']
}
function discovery(routes:Map<string,Route>,editing:ReadonlySet<string>,route?:Route,ref?:string) {
  function info(route:Route,single:boolean) {
    const methods=routeMethods(route.base,single,editing)
    return {namespace,methods,endpoints:[{methods,args:{}}]}
  }
  if(route) return info(route,!!ref)
  const result:Record<string,ReturnType<typeof info>>={}
  for(const item of routes.values()) {
    const {base,kind}=item
    const path='/'+namespace+'/'+base
    result[path]=info(item,false)
    if(kind!=='search') {
      const suffix=kind==='types'?'(?P<type>[\\w-]+)':kind==='taxonomies'?'(?P<taxonomy>[\\w-]+)':'(?P<id>[\\d]+)'
      result[path+'/'+suffix]=info(item,true)
    }
  }
  return result
}

export function createWPRest({db,store,discussion,accounts}:Options) {
  commentIDs(db)
  const edit=accounts && createWPEditor(db,store,accounts)
  let view:Snapshot|undefined
  return function wpRest<T>(req:Request,res:Response,send:Send<T>,body?:Body) {
    const origin=req.plinthOrigin
    function failure(error:unknown) {
      const code=errorStatus(error)
      const status=Number.isInteger(code)?code:500
      return send(status,{code:status===500?'rest_server_error':record(error) && error.code||'rest_invalid_param',
        message:status===500?'Unable to complete this request.':message(error),data:{status}})
    }
    res.setHeader('Allow',methods.join(', '))
    try {
      const site=found(store.published()?.site)
      const enabled=new Set<string>()
      if(edit && site.settings?.wpRestEditing===true) enabled.add('posts').add('pages')
      if(edit && site.settings?.wpRestTerms===true) enabled.add('categories').add('tags')
      requireValue(origin,'Missing site origin.',500)
      const url=new URL(origin+req.url)
      const params=url.searchParams
      let path
      try {path=decodeURI(url.pathname).normalize('NFC').replace(/\/$/,'')} catch {requireValue(false)}
      requireValue(!params.has('password') && !params.has('_method') && !params.has('_jsonp'),'Unsupported request parameter.')
      const fields=fieldsFor(params)
      const write=!methods.includes(req.method)
      const context=params.get('context')??'view'
      requireValue(['view','embed','edit'].includes(context),'Choose a valid context.')
      if(write || context==='edit') {
        const match=/^\/wp-json\/wp\/v2\/(posts|pages|categories|tags)(?:\/([1-9]\d{0,9}))?$/.exec(path)
        requireValue(match && enabled.has(match[1]) && edit,write?'This endpoint is read-only.':'Only public content is available.',
          write?405:401,write?'rest_no_route':'rest_forbidden_context')
        const [,base,ref]=match
        const allowed=routeMethods(base,!!ref,enabled).concat('HEAD','OPTIONS')
        res.setHeader('Allow',allowed.join(', '))
        requireValue(allowed.includes(req.method),'Method not allowed.',405,'rest_no_route')
        if(req.method!=='OPTIONS') return edit({req,res,send,body,url,base,ref,fields}).catch(failure)
      } else if(origin.startsWith('https://')) {
        res.setHeader('Access-Control-Allow-Origin','*')
        res.setHeader('Access-Control-Expose-Headers','X-WP-Total, X-WP-TotalPages, Link')
        res.setHeader('Access-Control-Allow-Methods',methods.join(', '))
      }
      if(view?.site!==site) view=publicSnapshot(db,site)
      const catalog=routes(view)
      const base='/wp-json/'+namespace
      if(path==='/wp-json' || path===base) {
        const index=path===base?{namespace}:{name:site.name,description:site.settings?.tagline||'',url:origin,home:origin,
          timezone_string:site.settings?.timezone||'UTC',namespaces:[namespace],authentication:{}}
        return send(200,fields.select({...index,routes:discovery(catalog,enabled)}))
      }
      found(path.startsWith(base+'/'))
      const parts=path.slice(base.length+1).split('/')
      const route=found(catalog.get(parts[0]))
      const keyed=['types','taxonomies'].includes(route.kind)
      const ref=parts[1]
      found(parts.length===1 || parts.length===2 && ref && route.kind!=='search' && (keyed || /^[1-9]\d{0,9}$/.test(ref)))
      if(enabled.has(route.base)) res.setHeader('Allow',routeMethods(route.base,!!ref,enabled).concat('HEAD','OPTIONS').join(', '))
      if(req.method==='OPTIONS') return send(200,discovery(catalog,enabled,route,ref))
      const nav=!ref && !keyed?pagination(params):null
      const result=readResource({db,discussion,view,route,ref,nav,fields,params,origin})
      if(nav && result.total!==undefined) headers(res,url,nav,result.total)
      return send(200,result.data)
    } catch(error) {return failure(error)}
  }
}
