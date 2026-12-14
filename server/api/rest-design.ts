import type {Site,User,Store,Menu,Pattern,Template,Block,Input,Extensions} from '../types.ts'
import type {PluginIssue} from '../../types/admin.ts'
import type {PluginField} from '../../types/extensions.ts'
import {record,message} from '../input.ts'
import {can,requirePermission} from '../admin/accounts.ts'
import {check,validate} from '../content/content-store.ts'
import {id,elements} from '../../public/blocks/model.ts'
import {walkBlocks} from '../../public/site/content.ts'
import {gallery} from '../../public/extensions/catalog.ts'
import {isSingle,newLayout,scopes} from '../../public/design/layouts.ts'
import {removePattern,savePattern,updatePatternDesign} from '../../public/design/patterns.ts'
import {comparePackageVersions,officialPlugins,resolveExtensions,validatePackage} from '../../public/extensions/extensions.ts'
import {withPackage,withoutPackage} from '../../public/extensions/package-ui.ts'
import {renderPage} from '../../public/site/render.ts'
import {logOperation} from '../operations.ts'

export const designRoutes=['statuses','block-types','block-renderer','catalog','plugins','themes','templates','patterns','menus','styles','releases','draft-copies','publish']
const statuses=['ready','draft','pending','private','protected','scheduled','trash'].map(id=>({id,title:id==='pending'?'In review':id[0].toUpperCase()+id.slice(1)}))
type Design=Menu|Pattern|Template
type DesignSection='menus'|'patterns'|'templates'
type PackageSection='plugins'|'themes'
type Summary={id:string;title?:string;name?:string;description?:string}
type Options={
  origin?:string
  resource:string;parts:string[];params:URLSearchParams;editing:boolean;user:User;action:string;read:boolean;site:Site;extensions:Extensions
  state:{version:number;releases:{id:number;created:string}[]};store:Store
  respond:(value:unknown,version?:number)=>void
  verify:()=>void
  list:<T>(rows:T[],serialize?:(row:T)=>unknown)=>void
  input:(keys:string[])=>Promise<Input>
  save:(item:object,created?:boolean,publish?:boolean,draft?:Site,review?:unknown)=>Promise<void>
}
const found=<T>(item:T|null|undefined)=>{check(item,'Resource not found.',404);return item}
const method=(ok:unknown)=>check(ok,'Method not allowed.',405)

function blocks(items:unknown,depth=0):Block[] {
  check(Array.isArray(items) && depth<31,'Send an array of blocks with fewer than 32 levels.')
  return items.map(item=>{
    check(record(item) && typeof item.type==='string' && (item.id==null || typeof item.id==='string'),'Invalid block.')
    const copy:Block={...item,id:item.id??id(),type:item.type}
    if(item.children!==undefined) copy.children=blocks(item.children,depth+1)
    return copy
  })
}

function installed(site:Site,extensions:Extensions,resource:PackageSection,issues?:PluginIssue[]) {
  const kind=resource==='themes'?'theme':'plugin'
  // An unavailable plugin can leave settings that cannot be validated until it is repaired.
  const entries=resolveExtensions(issues?{packages:site.packages}:site,extensions)[resource]
  const ids=new Set(Object.keys(entries))
  for(const issue of issues||[]) if(issue.id) ids.add(issue.id)
  return [...ids].map(id=>{
    const pkg=site.packages?.find(p=>p.kind===kind && p.id===id)
    const plugin=kind==='plugin'
    const phase=issues?.find(issue=>issue.id===id)?.phase
    const source=pkg?'package':plugin && officialPlugins.includes(id) && phase!=='reserved Plinth plugin ID'?'included':'operator'
    const active=plugin?site.plugins.includes(id):site.theme===id
    if(phase) return {id,kind,source,active,status:'failed',phase}
    const entry=entries[id]
    const extension=typeof entry==='string'?{}:entry
    return {id,kind,source,active,title:pkg?.title || extension.title || id,description:pkg?.description || extension.description || '',
      version:pkg?.version || extension.version,
      ...(plugin ? {block:typeof extension.render==='function',settings:site.pluginSettings?.[id] || {},fields:extension.settings||[]} : {}),
      ...(pkg?{package:pkg}:{})}
  })
}

function changePackage(site:Site,resource:PackageSection,key:string,data:Input,remove:boolean) {
  const kind=resource==='themes'?'theme':'plugin'
  if(remove) {
    try {Object.assign(site,withoutPackage(site,kind,key))}
    catch(err) {check(false,message(err),409)}
    return
  }
  if(data.allowDowngrade!==undefined) check(typeof data.allowDowngrade==='boolean' && data.package!==undefined,'Use a boolean allowDowngrade with a replacement package.')
  if(data.package!==undefined || !key) {
    const pkg=validatePackage(data.package,site)
    check(pkg.kind===kind && (!key || key===pkg.id),'Use a matching '+kind+' package.')
    const current=site.packages?.find(p=>p.kind===kind && p.id===pkg.id)
    check(key || !current,'Use PATCH to update an installed package.',409)
    check(!current || comparePackageVersions(pkg.version,current.version)>=0 || data.allowDowngrade===true,
      'Review the older package and set allowDowngrade to true to install it.',409)
    Object.assign(site,withPackage(site,pkg,false))
    key=pkg.id
  }
  if(data.active!==undefined) {
    check(typeof data.active==='boolean','Choose a boolean activation state.')
    if(kind==='theme') {
      check(data.active,'Choose a different theme to switch designs.')
      site.theme=key
    } else if(!data.active) site.plugins=site.plugins.filter(p=>p!==key)
    else if(!site.plugins.includes(key)) site.plugins.push(key)
  }
  if(data.settings!==undefined) {
    check(kind==='plugin' && record(data.settings),'Send a plugin settings object.')
    const settings=Object.fromEntries(Object.entries(data.settings).map(([name,value])=>{
      check(typeof value==='string','Plugin field values must be plain text.')
      return [name,value] as const
    }))
    site.pluginSettings={...site.pluginSettings,[key]:settings}
  }
  return key
}

function removeDesign(site:Site,resource:DesignSection,item:Design) {
  if(resource==='patterns') {
    check('kind' in item)
    return removePattern(site,item)
  }
  if(resource==='templates') site.templates=site.templates?.filter(t=>t!==item)
  else site.menus=site.menus?.filter(t=>t!==item)
  if(resource==='menus' && site.primaryMenu===item.id) site.primaryMenu=''
  for(const tree of [...site.pages,...(site.templates||[]),...(site.patterns||[])]) {
    if(resource==='templates' && 'layoutId' in tree && tree.layoutId===item.id) delete tree.layoutId
    walkBlocks(tree,b=>{
      if(resource==='menus' && b.menuId===item.id) b.menuId='local'
      if(resource==='templates' && b.cardId===item.id) delete b.cardId
    })
  }
}

function updateDesign(site:Site,resource:DesignSection,item:Design|undefined,data:Input,extensions:Extensions) {
  if(resource==='templates') {
    check(!item || 'slug' in item)
    const rows=site.templates??=[]
    if(!item) {
      check(typeof data.slug==='string' && typeof data.title==='string' && scopes(site).some(([key])=>key===data.slug),'Choose a valid template location.')
      item=newLayout(site,data.slug,data.title)
      rows.push(item)
    }
    if(data.children!==undefined) item.children=blocks(data.children)
    if(data.title!==undefined) {check(typeof data.title==='string');item.title=data.title}
    if(data.enabled!==undefined) {check(typeof data.enabled==='boolean');item.enabled=data.enabled}
  } else if(resource==='menus') {
    check(!item || 'items' in item)
    const rows=site.menus??=[]
    if(!item) {
      check(typeof data.name==='string','Name your menu.')
      item={id:id(),name:data.name,items:[]}
      rows.push(item)
    }
    if(data.items!==undefined) {
      check(Array.isArray(data.items) && data.items.every(record),'Send navigation items in display order.')
      item.items=data.items.map((link:Input)=>{
        check(typeof link.text==='string' && typeof link.url==='string' && (link.id==null || typeof link.id==='string'),'Invalid menu link')
        return {...link,text:link.text,url:link.url,id:link.id??id()}
      })
    }
    for(const key of ['name','collapse'] as const) if(data[key]!==undefined) {
      check(typeof data[key]==='string')
      item[key]=data[key]
    }
    if(data.primary!==undefined) {
      check(typeof data.primary==='boolean','Choose a boolean for primary.')
      if(data.primary) site.primaryMenu=item.id
      else if(site.primaryMenu===item.id) site.primaryMenu=''
    }
  } else {
    check(!item || 'kind' in item)
    const rows=site.patterns??=[]
    const children=data.children===undefined?undefined:blocks(data.children)
    const kind=item?.kind || data.kind || 'pattern'
    if(!item || children) check(children?.length && (kind==='template' || children.length===1),'Provide a single root block or a page layout.')
    if(!item) {
      check(children && typeof data.name==='string' && (kind==='pattern' || kind==='synced' || kind==='template'),'Choose a valid pattern type and name.')
      item=kind==='template'?savePattern(site,{children},data.name,kind):savePattern(site,children[0],data.name,kind)
    } else if(children && kind==='synced') {
      validate({...site,patterns:rows.map(row=>row===item?{...item,children}:row)},extensions)
      updatePatternDesign(site,item,children[0])
    } else if(children) item.children=children
    if(data.name!==undefined) {check(typeof data.name==='string');item.name=data.name}
  }
  return item
}

export async function designResource({resource,parts,params,editing,user,origin,action,read,site,extensions,state,store,respond,list,input,save,verify}:Options) {
  check(editing,'Use authenticated edit context for the design API.',401)
  const [key,sub,revision]=parts
  const methodGet=()=>method(read)
  const collection=<T extends Summary>(rows:T[],serialize:(row:T)=>unknown=x=>x)=>{
    const q=(params.get('search')||'').toLowerCase()
    return key?respond(serialize(found(rows.find(item=>item.id===key)))):
      list(q?rows.filter(t=>[t.id,t.title,t.name,t.description].some(s=>s?.toLowerCase().includes(q))):rows,serialize)
  }
  if(resource==='templates' && sub==='revisions') {
    requirePermission(user,'admin')
    methodGet()
    check(parts.length<=3 && (!revision || /^[1-9]\d*$/.test(revision)),'Invalid template revision.')
    found(site.templates?.some(t=>t.id===key))
    if(revision) return respond(store.revisions(user,key,Number(revision)))
    const entries=store.revisions(user,key)
    return list(entries)
  }
  if((resource==='releases' || resource==='draft-copies') && sub==='restore' && parts.length===2) {
    requirePermission(user,'admin')
    check(/^[1-9]\d*$/.test(key),'Choose a saved version.')
    const source=resource==='releases'?'release':'recovery'
    if(read) return respond(store.reviewRestore(user,source,Number(key)))
    method(action==='POST')
    const operation=source==='release'?'REST release restore':'REST draft recovery'
    try {
      const data=await input(['review'])
      const saved=store.restore(user,source,Number(key),data,verify)
      logOperation(origin,operation,'saved',{actorId:user.id})
      return respond({id:Number(key),restored:true,copyId:saved.copyId},saved.version)
    } catch(error) {
      logOperation(origin,operation,'failed',{actorId:user.id})
      throw error
    }
  }
  check(parts.length<=1,'Resource not found.',404)
  if(resource==='statuses') {
    methodGet()
    return collection(statuses.map(status=>({...status,canPublish:can(user,'site') || user.role==='author'})))
  }
  if(resource==='block-types') {
    methodGet()
    const {plugins}=resolveExtensions(site,extensions)
    const rows:(Summary & {icon?:string;fields?:PluginField[];create:()=>Block})[]=Object.entries(elements).map(([id,[title,icon,create]])=>({id,title,icon,create}))
    for(const name of site.plugins) {
      const plugin=plugins[name]
      if(!plugin?.render) continue
      rows.push({id:'plugin-'+name,title:plugin.title,icon:plugin.icon,fields:plugin.fields,
        create:()=>({id:id(),type:'plugin-'+name,...plugin.defaults})})
    }
    return collection(rows,({create,...type})=>({...type,example:create()}))
  }
  if(resource==='block-renderer') {
    requirePermission(user,'site')
    method(!key && action==='POST')
    const data=await input(['pageId','block'])
    const page=found(site.pages.find(p=>p.id===data.pageId))
    const sample={...page,children:blocks([data.block])}
    validate({...site,pages:site.pages.map(p=>p===page?sample:p)},extensions)
    const {plugins}=resolveExtensions(site,extensions)
    return respond({html:renderPage(site,sample,plugins,false,{fragment:true})})
  }
  requirePermission(user,'admin')
  if(resource==='draft-copies') {
    methodGet()
    check(!key,'Choose a draft recovery copy to review.',404)
    return respond(store.draftCopies(user,params.get('before')))
  }
  if(resource==='catalog') {
    methodGet()
    const kind=params.get('kind')
    const packages=extensions.catalog?(await extensions.catalog()).packages:gallery
    const rows=kind?packages.filter(item=>item.kind===kind):packages
    return collection(rows)
  }
  if(resource==='releases') {
    methodGet()
    if(!key) return list(state.releases)
    check(/^[1-9]\d*$/.test(key),'Choose a release.')
    return respond(store.release(user,Number(key)))
  }
  if(resource==='publish') {
    if(read && !key) return respond(store.reviewPublication(user,{site,version:state.version}))
    method(!key && action==='POST')
    const {review}=await input(['review'])
    return save({published:true},false,true,site,review)
  }
  if(resource==='styles') {
    check(!key,'Resource not found.',404)
    if(read) return respond(site.styles||{})
    method(action==='PATCH')
    const data=await input(['body','heading','paper','ink','accent','palette','elements','customCSS','duotones'])
    const styles=site.styles??={}
    for(const [key,value] of Object.entries(data)) if(key!=='version') {
      if(value===null) Reflect.deleteProperty(styles,key)
      else Object.assign(styles,{[key]:value})
    }
    return save(styles)
  }
  const remove=action==='DELETE'
  if(resource==='plugins' || resource==='themes') {
    const rows=installed(site,extensions,resource,read && resource==='plugins'?store.diagnostics()?.issues:undefined)
    if(read) return collection(rows)
    if(key) found(rows.find(t=>t.id===key))
    method(key?action==='PATCH'||remove:action==='POST')
    const data=await input(remove?[]:['package','active',...(key?['allowDowngrade']:[]),...(resource==='plugins'?['settings']:[])])
    const updated=changePackage(site,resource,key,data,remove)
    return save(remove?{id:key,deleted:true}:found(installed(site,extensions,resource).find(t=>t.id===updated)),!key)
  }
  check(resource==='menus' || resource==='templates' || resource==='patterns','Resource not found.',404)
  const rows:Design[]=site[resource]||[]
  const item=key?found(rows.find(t=>t.id===key)):undefined
  function describe(row:Design) {
    if(resource==='menus') return {...row,primary:site.primaryMenu===row.id}
    if(resource==='templates' && 'slug' in row) return {...row,individual:isSingle(row.slug)}
    return row
  }
  if(read) return collection(rows,describe)
  method(key?action==='PATCH'||remove:action==='POST')
  const keys={templates:['title','enabled','children',...(!item?['slug']:[])],
    patterns:['name','children',...(!item?['kind']:[])],menus:['name','items','collapse','primary']}
  const data=await input(remove?[]:keys[resource])
  if(remove) {
    removeDesign(site,resource,found(item))
    return save({id:key,deleted:true})
  }
  const result=updateDesign(site,resource,item,data,extensions)
  return save(describe(result),!item)
}
