import type {DB,Site,User,Entry,Input} from '../types.ts'
import type {Plugins} from '../../types/extensions.ts'
import {select} from '../sqlite.ts'
import {logOperation} from '../operations.ts'
import {errorStatus,RouteError} from '../input.ts'
import {can,requirePermission} from '../admin/accounts.ts'
import {check} from '../content/content-store.ts'
import {fieldValues} from '../../public/extensions/extensions.ts'
import {permalink,textContent,excerpt,entryFields,pageDate,isPublic,type PublicEntryDetails} from '../../public/site/content.ts'
import {escape} from '../../public/site/render.ts'
import {safeName,validateRoutes} from './plugin-registration.ts'
import {PluginFailure,renderPlugin} from './plugin-recovery.ts'

export interface ExtensionContext {
  id:string
  siteName:string
  settings:Record<string,string>
  escape:(text:unknown)=>string
  getOption:(key:string,fallback?:unknown)=>unknown
}
type SetOption=(key:string,value?:unknown)=>void
type ChangeContext=ExtensionContext & {actorId:string;version:number;setOption:SetOption}
export interface PublicationContext {
  site:Readonly<{name:string;url:string;tagline:string;language:string;timezone:string}>
  entries:(type?:string,fields?:readonly string[])=>(PublicEntryDetails & {type:string;summary:string;text:()=>string})[]
}
type ClientContext=ExtensionContext & PublicationContext & {
  actor:Pick<User,'id'|'role'>|null
  setOption?:SetOption
}
type AbilityContext=ClientContext & {input:unknown}
type Permission='write'|'site'|'admin'
type Route=({method:'GET';permission:'public'|Permission}|{method:'POST';permission:Permission}) &
  {handle:(c:ClientContext & {params:URLSearchParams;input?:unknown})=>unknown}
export interface ServerAbility {
  label:string
  description:string
  category:string
  permission:Permission
  showInRest?:boolean
  readOnly:boolean
  inputSchema:Input
  outputSchema:Input
  handle:(context:AbilityContext)=>unknown
}
export type FormChoices=Readonly<Record<string,readonly string[]>>
export type FormChoiceContext={
  entry:Pick<PublicEntryDetails,'id'|'title'|'slug'|'url'|'date'>
  block:{id:string;values:Readonly<Record<string,string>>}
}
type Validation='validateDraft'|'validatePublication'
type Notification='activated'|'deactivated'|'published'
export type ServerPlugin=Partial<Record<Validation,(c:ExtensionContext & {site:Site;actorId:string})=>unknown>> &
  Partial<Record<Notification,(c:ChangeContext & PublicationContext)=>unknown>> & {
    draftSaved?:(c:ChangeContext)=>unknown
    apiVersion?:1
    formChoices?:FormChoices|((context:FormChoiceContext)=>FormChoices|null)
    abilities?:Record<string,ServerAbility>
    routes?:Record<string,Route>
    filterHTML?:(html:string,c:ExtensionContext & {path:string;entry:Partial<Entry>;text:()=>string})=>string
  }

// Operator-installed modules only. JSON packages have no server code or routes.
export function createServerExtensions(db:DB,modules:Record<string,ServerPlugin>,plugins:Plugins,origin?:string) {
  db.exec('CREATE TABLE IF NOT EXISTS plugin_options (plugin TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(plugin,key))')
  const get=select(db,'SELECT value FROM plugin_options WHERE plugin=? AND key=?',{value:'text'})
  const set=db.prepare('INSERT OR REPLACE INTO plugin_options(plugin,key,value) VALUES(?,?,?)')
  const remove=db.prepare('DELETE FROM plugin_options WHERE plugin=? AND key=?')
  const installed=modules
  const abilities:{namespace:string;key:string;ability:ServerAbility}[]=[]
  for(const [id,plugin] of Object.entries(installed)) {
    check(Object.hasOwn(plugins,id),'Missing browser module for '+id)
    for(const [key,ability] of Object.entries(plugin.abilities||{})) {
      if(ability?.showInRest===true) abilities.push({namespace:id,key,ability})
    }
    validateRoutes(id,plugin.routes)
  }
  const active=(site:Site|null|undefined)=>(site?.plugins||[]).filter(id=>Object.hasOwn(installed,id))
  function context(site:Site,id:string):ExtensionContext {
    return {id,siteName:site.name,settings:fieldValues(plugins[id].settings,site.pluginSettings?.[id]),escape,
      getOption(key:string,fallback:unknown=null) {
        check(safeName(key),'Check the option name.')
        const row=get.get(id,key)
        return row?JSON.parse(row.value):fallback
      }}
  }
  function writer(id:string,verify?:()=>void) {
    return (key:string,value:unknown)=>{
      check(safeName(key),'Check the option name.')
      verify?.()
      if(value===undefined) remove.run(id,key)
      else {
        const data=JSON.stringify(value)
        check(data && Buffer.byteLength(data)<=256*1024,'Plugin option exceeds 256 KiB.',413)
        set.run(id,key,data)
      }
    }
  }
  function validate(site:Site,hook:Validation,user:User) {
    for(const id of active(site)) {
      const fn=installed[id][hook]
      if(!fn) continue
      const phase=hook==='validateDraft'?'draft validation':'publication validation'
      let message
      try {
        message=fn({...context(site,id),actorId:user.id,site:structuredClone(site)})
        if(message instanceof Promise) {
          void message.catch(()=>{})
          throw Error('Use synchronous validators.')
        }
      } catch {throw new PluginFailure(id,phase)}
      if(message!=null && message!==true) {
        // A returned validation message is meant for the editor. It may mention draft content.
        const feedback=typeof message==='string'?message:'The extension declined this change.'
        logOperation(origin,'validation','rejected',{plugin:id,phase,next:'Review the validation message in the editor.'})
        check(false,(can(user,'admin')?id+' · '+phase+' · ':'')+feedback,422)
      }
    }
  }
  function notify(site:Site|null,hook:Notification|'draftSaved',actorId:string,version:number,ids=active(site)) {
    if(!site) return
    for(const id of ids) {
      const fn=installed[id][hook]
      if(!fn) continue
      const failed=()=>logOperation(origin,'notification','failed after commit',{plugin:id,phase:hook,next:'Check the plugin before relying on its side effects.'})
      try {
        const base={...context(site,id),actorId,version,setOption:writer(id)}
        const result=hook==='draftSaved'?installed[id].draftSaved?.(base):fn({...base,...publicationContext(site)})
        if(result && typeof result==='object' && 'then' in result) Promise.resolve(result).catch(failed)
      } catch {failed()}
    }
  }
  function committed(draft:Site,release:Site|null|undefined,prior:Site|null,user:User,version:number) {
    notify(draft,'draftSaved',user.id,version)
    if(!release) return
    const old=active(prior),now=active(release)
    notify(prior,'deactivated',user.id,version,old.filter(id=>!now.includes(id)))
    notify(release,'activated',user.id,version,now.filter(id=>!old.includes(id)))
    notify(release,'published',user.id,version,now)
  }
  function renderer(site:Site) {
    const filters=active(site).filter(id=>installed[id].filterHTML).map(id=>({
      id,fn:installed[id].filterHTML,base:context(site,id)
    }))
    if(!filters.length) return null
    return (html:string,page:Partial<Entry>,path:string)=>{
      for(const {id,fn,base} of filters) {
        const entry={id:page.id,title:page.title,type:page.type,slug:page.slug,visibility:page.visibility || 'public'}
        if(!fn) continue
        html=renderPlugin(id,'HTML filtering',()=>fn(html,{...base,path,entry,text:()=>textContent(page)}))
      }
      return html
    }
  }
  function discover(site:Site|undefined,user:User|null) {
    const routes=[]
    for(const id of active(site)) for(const [name,route] of Object.entries(installed[id].routes||{})) {
      if(route.permission==='public' || can(user,route.permission)) routes.push({path:'/api/v1/extensions/'+id+'/'+name,method:route.method,permission:route.permission})
    }
    return routes
  }
  function publicationContext(site:Site):PublicationContext {
    const settings=site.settings
    return {
      site:Object.freeze({name:site.name,url:settings?.url || origin || '',tagline:settings?.tagline || '',
        language:settings?.language || 'en-GB',timezone:settings?.timezone || 'UTC'}),
      entries(type='post',fields=[]) {
        return site.pages.filter(p=>p.type===type && isPublic(p)).map(p=>({id:p.id,type:p.type,title:p.title,slug:p.slug,
          url:permalink(site,p),date:pageDate(p),fields:entryFields(p,fields),summary:excerpt(p),text:()=>textContent(p)}))
      }
    }
  }
  function clientContext(site:Site,id:string,user:User|null) {
    return {...context(site,id),...publicationContext(site),actor:user && {id:user.id,role:user.role}}
  }
  async function runHandler(id:string,phase:string,run:()=>unknown) {
    try {return await run()}
    catch(error) {
      if(phase==='route' && error instanceof RouteError) throw error
      logOperation(origin,'plugin request','failed',{plugin:id,phase,next:'Check the server companion.'})
      // Preserve failures from the option writer and its authentication check.
      const status=errorStatus(error)
      check(false,'Could not complete request',[400,401,403,413].includes(status)?status:500)
    }
  }
  async function invokeAbility(site:Site,id:string,record:{info:{readOnly:boolean};handle:ServerAbility['handle']},input:unknown,user:User) {
    const options:AbilityContext={...clientContext(site,id,user),input}
    const changes=new Map<string,unknown>()
    if(!record.info.readOnly) {
      const read=options.getOption
      options.getOption=(key,fallback=null)=>changes.has(key)?(changes.get(key)===undefined?fallback:changes.get(key)):read(key,fallback)
      options.setOption=(key,value)=>{changes.set(key,structuredClone(value))}
    }
    const output=await runHandler(id,'ability',()=>record.handle(options))
    if(!changes.size) return {output}
    return {output,commit() {
      const write=writer(id)
      db.exec('BEGIN IMMEDIATE')
      try {
        for(const [key,value] of changes) write(key,value)
        db.exec('COMMIT')
      } catch(error) {db.exec('ROLLBACK');throw error}
    }}
  }
  async function endpoint(site:Site|undefined,parts:string[],method:string,params:URLSearchParams,authenticate:()=>User,readBody:()=>Promise<unknown>) {
    const [id,name]=parts
    const routes=active(site).includes(id) && installed[id].routes
    check(site && parts.length===2 && routes && Object.hasOwn(routes,name),'Unknown extension endpoint.',404)
    const route=routes[name]
    check(route.method===method || route.method==='GET' && method==='HEAD','Method not allowed.',405)
    const user=route.permission==='public'?null:authenticate()
    const verify=()=>{
      const current=authenticate()
      check(user?.id===current.id && current.role===user.role,'Sign in again to continue.',401)
      requirePermission(current,route.permission)
    }
    if(user) requirePermission(user,route.permission)
    const options:ClientContext & {params:URLSearchParams;input?:unknown}={...clientContext(site,id,user),params}
    if(method==='POST') {
      options.input=await readBody()
      verify()
      options.setOption=writer(id,verify)
    }
    return runHandler(id,'route',()=>route.handle(options))
  }
  return {validate,committed,renderer,discover,endpoint,abilities,invokeAbility}
}
