import type {DB,Store,Term,Site,Input,User} from '../../types.ts'
import {integer,type ExternalID,type LocalID} from './xmlrpc-codec.ts'
import {requirePermission} from '../../admin/accounts.ts'
import {check} from '../../content/content-store.ts'
import {relink,slugify} from '../../../public/site/content.ts'
import {assigned,renameTerm,termsFor} from '../../../public/content/taxonomies.ts'

export const termMethods=['wp.getTaxonomies','wp.getTaxonomy','wp.getTerms','wp.getTerm','wp.newTerm','wp.editTerm','wp.deleteTerm']

type Options={db:DB;store:Pick<Store,'state'|'save'>;user:User;method:string;arg?:unknown;more?:unknown;extra?:unknown
  number:ExternalID;identify:LocalID;verify:()=>void}
export type TermGroup=ReturnType<typeof taxonomyGroups>[number]
export type TermWriter=Pick<Options,'db'|'store'|'user'|'number'|'identify'|'verify'>
function validate(input:unknown,fields:string[]):asserts input is Input {
  check(input && typeof input==='object' && !Array.isArray(input) && !(input instanceof Date) && !Buffer.isBuffer(input) &&
    Object.keys(input).every(k=>fields.includes(k)),'Unsupported or missing taxonomy fields.')
}

// Both term queries and post reads count only the entries in the writer's view.
export function taxonomyGroups({site,version}:{site:Site;version:number},number:ExternalID) {
  function group(name:string,key:string,label:string,singular:string,hierarchical:boolean,types=['post']) {
    const kind='term:'+name
    let counts:Map<string,number>|undefined
    function count(term:Term) {
      if(!counts) {
        counts=new Map()
        for(const page of site.pages) if(!page.trashedAt && types.includes(page.type)) {
          for(const slug of assigned(page,key)) counts.set(slug,(counts.get(slug)||0)+1)
        }
      }
      return counts.get(term.slug)||0
    }
    function describe(term:Term) {
      const id=String(number(kind,term.slug))
      return {term_id:id,term_taxonomy_id:id,term_group:'0',name:term.name,slug:term.slug,taxonomy:name,
        description:term.description||'',parent:String(number(kind,term.parent)),count:count(term),plinth_version:version}
    }
    return {name,key,kind,label,singular,hierarchical,types,builtin:name!==key,rows:termsFor(site,key),count,describe}
  }
  return [group('category','categories','Categories','Category',true),group('post_tag','tags','Tags','Tag',false),
    ...(site.taxonomies||[]).map(t=>group(t.slug,t.slug,t.name,t.singular??t.name,t.hierarchical,t.types))]
}

function taxonomy(group:TermGroup,fields:unknown=['labels','cap','object_type'],version:number) {
  check(Array.isArray(fields) && fields.every(v=>typeof v==='string'),'Supply taxonomy fields as an array.')
  const {name,label,singular,hierarchical,types,builtin}=group
  const value:Input={name,label,hierarchical,public:true,show_ui:true,_builtin:builtin,plinth_version:version}
  if(fields.includes('labels')) value.labels={name:label,singular_name:singular}
  if(fields.includes('cap')) value.cap={manage_terms:'manage_categories',edit_terms:'manage_categories',
    delete_terms:'manage_categories',assign_terms:'edit_posts'}
  if(fields.includes('object_type')) value.object_type=types
  if(fields.includes('menu')) value.show_in_menu=true
  return value
}

function list(group:TermGroup,filter:unknown={},number:ExternalID) {
  validate(filter,['number','offset','search','hide_empty','orderby','order'])
  const {number:limit=100,offset=0,search='',hide_empty=false,orderby='name',order='asc'}=filter
  check(typeof limit==='number' && typeof offset==='number' && Number.isInteger(limit) && limit>0 && limit<=100 && Number.isInteger(offset) && offset>=0,
    'Choose an offset and a limit between 1 and 100.')
  check(typeof search==='string' && (typeof hide_empty==='boolean' || hide_empty===0 || hide_empty===1) &&
    typeof orderby==='string' && ['name','slug','id','term_id','count'].includes(orderby) && typeof order==='string' && /^(asc|desc)$/i.test(order),'Invalid term filter.')
  const query=search.toLowerCase()
  const matches=group.rows.filter(t=>(!hide_empty || group.count(t)) && t.name.toLowerCase().includes(query))
  const direction=order.toLowerCase()==='asc'?1:-1
  if(orderby==='name' || orderby==='slug') matches.sort((a,b)=>direction*a[orderby].localeCompare(b[orderby]))
  else {
    const value=orderby==='count'?group.count:(t:Term)=>number(group.kind,t.slug)
    const keys=new Map(matches.map(t=>[t,value(t)]))
    matches.sort((a,b)=>direction*((keys.get(a)??0)-(keys.get(b)??0)))
  }
  return matches.slice(offset,offset+limit).map(group.describe)
}

export async function xmlrpcTerms({db,store,user,method,arg,more,extra,number,identify,verify}:Options) {
  const creating=method==='wp.newTerm',deleting=method==='wp.deleteTerm'
  const write=creating || deleting || method==='wp.editTerm'
  requirePermission(user,write?'site':'write')
  check(user.application && !user.local,'Use an application password.',403)
  const state=store.state(user,{readOnly:!write})
  const {version}=state
  const groups=taxonomyGroups(state,number)
  function lookup(name:unknown) {
    const group=groups.find(t=>t.name===name)
    check(group,'Unsupported taxonomy.')
    return group
  }
  if(method==='wp.getTaxonomy') return taxonomy(lookup(arg),more,version)
  if(method==='wp.getTaxonomies') {
    const filter=arg===undefined?{}:arg
    validate(filter,['name','hierarchical','public','show_ui','_builtin','object_type'])
    return groups.filter(group=>{
      const item=taxonomy(group,[],version)
      return Object.entries(filter).every(([key,value])=>key==='object_type'?typeof value==='string' && group.types.includes(value):item[key]===value)
    }).map(group=>taxonomy(group,more,version))
  }
  if(method==='wp.getTerms') return list(lookup(arg),more,number)
  const values=creating?arg:deleting?(extra===undefined?{}:extra):more
  let data:Input={}
  if(write) {
    validate(values,deleting?['plinth_version']:['taxonomy','name','slug','description','parent','plinth_version'])
    data=values
  }
  const group=lookup(deleting || !write?arg:data.taxonomy)
  if(!write) return group.describe(findTerm(group,identify,more))
  const result=saveTerm({db,store,user,number,identify,verify},state,group,data,creating?'create':deleting?'delete':'update',deleting?more:arg)
  return creating?String(result.id):true
}

export function findTerm(group:TermGroup,identify:LocalID,id:unknown) {
  const slug=identify(group.kind,integer(id))
  const term=group.rows.find(t=>t.slug===slug)
  check(term,'Term not found.',404)
  return term
}

// XML-RPC and REST change the working site and its numeric ID mapping together.
export function saveTerm({db,store,user,number,identify,verify}:TermWriter,{site,version}:{site:Site;version:number},
  group:TermGroup,data:Input,action:'create'|'update'|'delete',ref?:unknown) {
  requirePermission(user,'site')
  check(user.application && !user.local,'Use an application password.',403)
  check(data.plinth_version===undefined || data.plinth_version===version,'This draft has changed. Read it again.',409)
  const creating=action==='create',deleting=action==='delete'
  const {kind,key,rows}=group
  const term:Term=creating?{name:'',slug:''}:findTerm(group,identify,ref)
  const previous=term.slug
  const isDefault=previous && key==='categories' && site.settings?.defaultCategory===previous
  if(deleting) {
    check(!isDefault,'Choose a different default category first.',409)
    check(!rows.some(t=>t.parent===previous) && !site.pages.some(p=>assigned(p,key).includes(previous)),
      'Remove references to this term first.',409)
    rows.splice(rows.indexOf(term),1)
    renameTerm(site,key,previous,'')
  } else {
    if(creating || 'name' in data) {
      check(typeof data.name==='string' && data.name.trim(),'Enter a term name.')
      term.name=data.name.trim()
    }
    if('description' in data) {
      check(typeof data.description==='string' && data.description.length<=30000,'Invalid description.')
      term.description=data.description.trim()
    }
    if('parent' in data) {
      const root=data.parent===0 || data.parent==='0' || data.parent===''
      check(root || group.hierarchical,'This taxonomy does not support parents.')
      term.parent=root?'':findTerm(group,identify,data.parent).slug
    }
    if(creating || 'slug' in data) {
      check(data.slug===undefined || typeof data.slug==='string','Invalid term slug.')
      term.slug=data.slug?.trim() || slugify(term.name)
      check(!rows.some(t=>t!==term && t.slug===term.slug),'This term URL is already in use.',409)
    }
    if(creating) {
      if(key==='categories' || key==='tags') site[key]??=rows
      rows.push(term)
    } else if(previous!==term.slug) {
      if(isDefault) requirePermission(user,'admin')
      renameTerm(site,key,previous,term.slug)
      relink(site,store.state(user,{readOnly:true}).site)
    }
  }
  let id=integer(ref)
  const saved=store.save(user,{site,version},false,()=>{
    verify()
    // Move an explicit rename with the draft, before the store retires removed slugs.
    if(creating) id=number(kind,term.slug)
    else if(!deleting && previous!==term.slug) {
      const changed=db.prepare('UPDATE wordpress_ids SET local=? WHERE kind=? AND local=?').run(term.slug,kind,previous)
      check(changed.changes===1,'The term has changed. Read it again.',409)
    }
  })
  return {id,term,version:saved.version}
}
