import type {User,Entry,Site,Input,Store,Extensions,Request,Send,Body} from '../types.ts'
import type {SaveInput} from '../content/content-store.ts'
import type {ServerAbility} from '../extensions/server-extensions.ts'
import {record as isInput} from '../input.ts'
import {Ajv} from 'ajv'
import {can,requirePermission} from '../admin/accounts.ts'
import {check} from '../content/content-store.ts'
import {blankEntry} from '../../public/content/entry.ts'
import {permalink,status,textContent} from '../../public/site/content.ts'

type UpdateEntry=(page:Entry,data:Input,user:User)=>void
type Options={store:Store;hooks?:Extensions['hooks'];paginate:(rows:object[],params:URLSearchParams)=>unknown;updateEntry:UpdateEntry}
type Query={req:Request;parts:string[];params:URLSearchParams;body:Body;send:Send;user:User;authenticate:()=>User}
type Draft={site:Site;version:number;hasRelease:boolean}
type Context={user:User;input:Input;draft:()=>Draft;updateEntry:UpdateEntry;stage:(data:SaveInput)=>void}
type CoreAbility=Omit<ServerAbility,'handle'|'permission'> & {
  permission:ServerAbility['permission']|'account'
  handle:(context:Context)=>unknown
}
type Registered=ReturnType<typeof prepare> & ({core:true;handle:CoreAbility['handle']}|{core:false;handle:ServerAbility['handle']})

const categories=[
  {slug:'site',label:'Site',description:'Site identity, publishing state and installed extensions.'},
  {slug:'user',label:'Account',description:'Information about the authenticated user.'},
  {slug:'content',label:'Content',description:'Find and work with entries.'},
  {slug:'design',label:'Design',description:'Inspect layouts and reusable designs.'},
  {slug:'plugins',label:'Plugins',description:'Actions supplied by active server plugins.'}
]
const object=(properties:Input,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false})
const string={type:'string'},integer={type:'integer',minimum:0},flag={type:'boolean'}
const entry={id:string,title:string,type:string,status:string,url:string}
const describe=(site:Site,page:Entry)=>({id:page.id,title:page.title,type:page.type,status:status(page),url:permalink(site,page)})
const core:Record<string,CoreAbility>={
  'get-user-info':{
    label:'Get my account',description:'Read the current account identifier, display name and role.',
    category:'user',permission:'account',readOnly:true,inputSchema:object({}),outputSchema:object({id:string,name:string,role:string}),
    handle:({user})=>({id:user.id,name:user.name,role:user.role})
  },
  'get-site-info':{
    label:'Get site information',description:'Read the draft site name, theme, version and publication state.',
    category:'site',permission:'write',readOnly:true,inputSchema:object({}),
    outputSchema:object({name:string,theme:string,version:integer,hasRelease:flag}),
    handle({draft}) {
      const {site,version,hasRelease}=draft()
      return {name:site.name,theme:site.theme,version,hasRelease}
    }
  },
  'find-entries':{
    label:'Find entries',description:'Search titles and slugs in the working site, within the current account’s editing permissions.',
    category:'content',permission:'write',readOnly:true,
    inputSchema:object({query:{type:'string',maxLength:200},type:{type:'string',maxLength:100},limit:{type:'integer',minimum:1,maximum:100}},[]),
    outputSchema:object({version:integer,entries:{type:'array',items:object(entry)}}),
    handle({draft,input}) {
      const {site,version}=draft()
      const query=typeof input.query==='string'?input.query.toLowerCase():''
      const entries=[]
      for(const page of site.pages) {
        if(page.trashedAt || input.type && page.type!==input.type) continue
        if(query && !page.title.toLowerCase().includes(query) && !page.slug.includes(query)) continue
        entries.push(describe(site,page))
        if(entries.length===(input.limit||20)) break
      }
      return {version,entries}
    }
  },
  'get-entry':{
    label:'Get entry text',description:'Read plain text and basic details for an editable entry outside Trash.',
    category:'content',permission:'write',readOnly:true,inputSchema:object({id:{type:'string',minLength:1,maxLength:100}}),
    outputSchema:object({...entry,version:integer,content:string}),
    handle({draft,input}) {
      const {site,version}=draft()
      const page=site.pages.find(p=>p.id===input.id && !p.trashedAt)
      check(page,'Entry not found.',404)
      return {...describe(site,page),version,content:textContent(page)}
    }
  },
  'get-designs':{
    label:'List site designs',description:'List site templates and reusable patterns in the working site.',
    category:'design',permission:'admin',readOnly:true,inputSchema:object({}),
    outputSchema:object({version:integer,templates:{type:'array',items:object({id:string,title:string,slug:string,enabled:flag})},
      patterns:{type:'array',items:object({id:string,name:string,kind:string})}}),
    handle({draft}) {
      const {site,version}=draft()
      return {version,templates:(site.templates||[]).map(({id,title,slug,enabled})=>({id,title,slug,enabled:!!enabled})),
      patterns:(site.patterns||[]).map(({id,name,kind})=>({id,name,kind}))}
    }
  },
  'create-draft':{
    label:'Create a draft',description:'Create an unpublished post or page with a plain text paragraph. Pages require editor access.',
    category:'content',permission:'write',readOnly:false,
    inputSchema:object({version:integer,type:{type:'string',enum:['page','post']},title:{type:'string',minLength:1,maxLength:250},
      content:{type:'string',maxLength:500000}},['version','title','content']),
    outputSchema:object({...entry,version:integer}),
    handle({draft,input,user,stage,updateEntry}) {
      const {site,version}=draft()
      const type=typeof input.type==='string'?input.type:'post'
      if(type==='page') requirePermission(user,'site')
      check(input.version===version,'A newer draft exists. Read the current version again.',409)
      check(typeof input.title==='string' && input.title.trim(),'Enter a title.')
      const page=blankEntry(site,type,input.title,user.id)
      updateEntry(page,{content:input.content},user)
      stage({version,patch:{entries:[page],order:[...site.pages.map(p=>p.id),page.id]}})
      return {...describe(site,page),version:version+1}
    }
  }
}

// Only operator-authored schemas are compiled. The same schemas serve every site.
const ajv=new Ajv({strict:true,ownProperties:true,addUsedSchema:false})
function prepare(namespace:string,key:string,ability:ServerAbility|CoreAbility) {
  const {label,description,category,permission,readOnly,inputSchema,outputSchema,handle}=ability
  const name=namespace+'/'+key
  const permissions=namespace==='core'?['account','write','site','admin']:['write','site','admin']
  check(/^[a-z][a-z0-9-]{0,79}$/.test(key) && typeof label==='string' && label.trim() && typeof description==='string' &&
    description.trim() && categories.some(c=>c.slug===category) && permissions.includes(permission) && typeof readOnly==='boolean' &&
    inputSchema?.type==='object' && inputSchema.additionalProperties===false && outputSchema?.type==='object' &&
    outputSchema.additionalProperties===false && typeof handle==='function','Invalid ability definition for '+name)
  const validate=ajv.compile<Input>(inputSchema),validateOutput=ajv.compile(outputSchema)
  check(!('$async' in validate && validate.$async) && !('$async' in validateOutput && validateOutput.$async),'Use synchronous schemas for '+name)
  const method=readOnly?'GET':'POST'
  return {namespace,info:{name,label,description,category,permission,readOnly,inputSchema,outputSchema,
    method,path:'/api/v1/abilities/'+name+'/run'},validate,validateOutput}
}

function parseInput(value:string|Buffer):unknown {
  try { return JSON.parse(value.toString()) } catch {check(false,'Send a JSON object as input.')}
}

export function abilityCatalog(hooks?:Pick<NonNullable<Extensions['hooks']>,'abilities'>) {
  const catalog=new Map<string,Registered>()
  function add(record:Registered) {
    check(!catalog.has(record.info.name),'Duplicate ability '+record.info.name)
    catalog.set(record.info.name,record)
  }
  for(const [key,ability] of Object.entries(core)) add({...prepare('core',key,ability),core:true,handle:ability.handle})
  for(const {namespace,key,ability} of hooks?.abilities||[]) {
    check(namespace!=='core' && namespace!=='categories','Reserved ability namespace '+namespace)
    check(/^[\w-]+$/.test(namespace),'Invalid ability namespace '+namespace)
    add({...prepare(namespace,key,ability),core:false,handle:ability.handle})
  }
  return catalog
}

export function createAbilities({store,hooks,paginate,updateEntry}:Options) {
  const catalog=abilityCatalog(hooks)
  return async function abilities({req,parts,params,body,send,user,authenticate}:Query) {
    const [namespace,key,action]=parts
    const live=store.published()?.site
    const visible=(record:Registered)=>(record.namespace==='core' || live?.plugins.includes(record.namespace)) &&
      (record.info.permission==='account' || can(user,record.info.permission))
    const read=req.method==='GET' || req.method==='HEAD'
    const get=()=>check(read,'Method not allowed.',405)
    if(!namespace || namespace==='categories') {
      get()
      const allowed=[...catalog.values()].filter(visible).map(record=>record.info)
      if(!namespace) {
        const filter=params.get('category')
        return send(200,paginate(allowed.filter(a=>!filter || a.category===filter),params))
      }
      const groups=categories.filter(c=>allowed.some(a=>a.category===c.slug))
      if(!key) return send(200,paginate(groups,params))
      const group=groups.find(c=>c.slug===key)
      check(group && parts.length===2,'Unknown category.',404)
      return send(200,{item:group})
    }
    const record=catalog.get(namespace+'/'+key)
    check(record && visible(record) && (parts.length===2 || parts.length===3 && action==='run'),'Ability not found.',404)
    if(!action) {
      get()
      return send(200,{item:record.info})
    }
    check(record.info.readOnly?read:req.method==='POST','Method not allowed.',405)
    const verify=()=>{
      const active=authenticate()
      check(active.id===user.id && active.role===user.role,'Sign in again to continue.',401)
      if(namespace!=='core') check(store.published()?.site===live,'The site changed. Read the abilities again.',409)
    }
    let input:unknown
    if(read) {
      check(params.getAll('input').length<=1,'Pass a single JSON input.')
      input=parseInput(params.get('input')??'{}')
    } else {
      const data=parseInput(await body(req,1024*1024))
      check(isInput(data) &&
        Object.keys(data).length===1 && Object.hasOwn(data,'input'),'Send one input object.')
      input=data.input
      verify()
    }
    if(!record.validate(input)) {
      const error=record.validate.errors?.[0]
      check(error,'Invalid input.')
      check(false,'Invalid input'+(error.instancePath?' at '+error.instancePath:'')+'. '+error.message,400)
    }
    let output:unknown,commit:(()=>unknown)|undefined
    if(record.core) {
      output=record.handle({draft:()=>store.state(user,{readOnly:true}),user,input,updateEntry,stage:data=>{commit=()=>store.save(user,data,false,verify)}})
    } else {
      check(hooks && live,'Ability not found.',404)
      const result=await hooks.invokeAbility(live,namespace,record,input,user)
      output=result.output
      commit=result.commit
    }
    verify()
    // Validate exactly what the client will receive, before any staged mutation.
    const item:unknown=JSON.parse(JSON.stringify(output)??'null')
    check(record.validateOutput(item),'The ability returned an invalid result.',500)
    if(commit) await commit()
    return send(200,{item})
  }
}
