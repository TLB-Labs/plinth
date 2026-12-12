import type {Input,Site,Term} from '../../types.ts'
import type {TermGroup,TermWriter} from '../xmlrpc/xmlrpc-terms.ts'
import {assigned,termBase} from '../../../public/content/taxonomies.ts'
import {findTerm,saveTerm} from '../xmlrpc/xmlrpc-terms.ts'
import {flag,found,requireValue} from './wp-rest-query.ts'
import {termCollection} from './wp-rest-resources.ts'

type Working={site:Site;version:number;groups:TermGroup[]}

export function draftTerms(state:Working,base:'categories'|'tags',writer:TermWriter,url:URL) {
  const {number,identify}=writer
  const {origin,searchParams:params}=url
  const group=found(state.groups.find(g=>g.key===base))
  const endpoint=origin+'/wp-json/wp/v2/'+base
  const {kind}=group
  const describe=(term:Term,id=number(kind,term.slug),version=state.version)=>{
    const parent=number(kind,term.parent)
    return {id,name:term.name,slug:term.slug,description:term.description||'',count:group.count(term),taxonomy:group.name,
      ...(group.hierarchical?{parent}:{}),link:origin+termBase(base)+term.slug,plinth_version:version,
      _links:{self:[{href:endpoint+'/'+id}],collection:[{href:endpoint}],...(parent?{up:[{href:endpoint+'/'+parent}]}:{})}}
  }
  function list() {
    const items=group.rows.map(term=>({term,id:number(kind,term.slug),name:term.name,slug:term.slug,
      description:term.description||'',parent:number(kind,term.parent),count:group.count(term)}))
    return termCollection(items,params,params.get('search')?.toLowerCase().trim()||'',id=>{
      const key=identify('post',id)
      const page=state.site.pages.find(p=>p.id===key && p.type==='post' && !p.trashedAt)
      return page?assigned(page,base).map(slug=>number(kind,slug)):[]
    })
  }
  function write(data:Input,ref:string|undefined,deleting:boolean) {
    const force=flag(params,'force')
    if(deleting) {
      requireValue(Object.keys(data).every(k=>k==='force' || k==='plinth_version'),'Unsupported deletion field.')
      requireValue(params.getAll('force').length<=1 && (!('force' in data) || typeof data.force==='boolean' &&
        (force===undefined || data.force===force)),'Supply one consistent force value.')
      requireValue(force || data.force===true,
        'Terms do not support Trash. Confirm deletion with force=true.',501,'rest_trash_not_supported')
    } else {
      const keys=Object.keys(data)
      requireValue(!force && keys.some(k=>k!=='plinth_version') &&
        keys.every(k=>['name','slug','description','plinth_version'].includes(k) || (k==='parent' && group.hierarchical)),
        'Supply supported term fields.')
      if('parent' in data) requireValue(typeof data.parent==='number' && Number.isSafeInteger(data.parent) && data.parent>=0,'Supply a nonnegative parent ID.')
    }
    if(params.has('plinth_version')) requireValue(params.getAll('plinth_version').length===1 && params.get('plinth_version')===String(state.version),
      'This draft has changed. Read it again.',409,'rest_conflict')
    const action=deleting?'delete':ref?'update':'create'
    const {id,term,version}=saveTerm(writer,state,group,data,action,ref)
    const result=deleting?{deleted:true,previous:describe(term,id),plinth_version:version}:describe(term,id,version)
    return {location:endpoint+'/'+id,version,result}
  }
  return {list,describe,write,one:(ref:string)=>describe(findTerm(group,identify,ref))}
}
