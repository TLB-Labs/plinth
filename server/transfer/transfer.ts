import {createHmac,randomBytes} from 'node:crypto'
import {requestOrigin} from '../api/request-origin.ts'
import {check,record,checkDraftKeys} from '../input.ts'
import {validate} from '../content/content-store.ts'
import {can,requirePermission} from '../admin/accounts.ts'
import {permalink,slugKey} from '../../public/site/content.ts'
import {validTaxonomySlug} from '../../public/content/taxonomies.ts'
import {protect} from './fields.ts'
import {fromWordPress,previewWordPressPattern} from './wordpress-import.ts'
import {exportWXR,exportWordPressPattern} from './wordpress-export.ts'
import type {Accounts,DB,Entry,Extensions,Request,Response,Send,Site,Store,Term,User} from '../types.ts'
import type {ImportReport,Options} from '../../types/transfer.ts'

export type TransferAccounts=Pick<Accounts,'byId'|'listAuthors'>
type TransferStore=Pick<Store,'state'|'save'|'protection'> & {published:()=>{site:Site}|null}
export type LibraryFile={src:string;name:string;kind:string}

const maxFile = 34 * 1024 * 1024

function importNative(source:string,site:Site,mode:string,user:User,accounts:TransferAccounts,store:TransferStore,report:ImportReport) {
  // Validate the assembled draft after conflicts, missing authors and protected pages are resolved.
  let data:{format:string;version:number;site:Site}
  try { data=JSON.parse(source) } catch { check(false,'Invalid JSON file.') }
  check(data?.format==='plinth-draft' && data.version===1 && Array.isArray(data.site?.pages) && data.site.pages.length,
    'Choose a Plinth draft export.')
  const incoming = data.site
  checkDraftKeys(incoming)
  for(const type of incoming.types || []) {
    check(!type.fields || Array.isArray(type.fields) && type.fields.every(key=>!['constructor','prototype','__proto__'].includes(key)),
      'Unsafe field in content type.')
  }
  for(const group of incoming.taxonomies || []) check(validTaxonomySlug(group.slug),'Invalid taxonomy URL.')
  const replace = mode==='replace'
  const ids = new Map(site.pages.map(p=>[p.id,p]))
  const slugs = new Map(site.pages.map(p=>[slugKey(p),p]))
  const sourcePages=new Map<string,Entry>(), added:Entry[] = []
  for (const page of incoming.pages) {
    check(page && typeof page==='object' && typeof page.id==='string' && !sourcePages.has(page.id) && typeof page.slug==='string','Invalid page in export.')
    sourcePages.set(page.id,page)
  }
  // A child can precede its parent in the file. Match in the destination parent's scope.
  const matches=new Map<string,Entry|undefined>()
  function match(page:Entry,depth=0):Entry|undefined {
    if(matches.has(page.id)) return matches.get(page.id)
    check(depth<32,'Choose a valid parent without circular references')
    const parent=page.parentId && sourcePages.get(page.parentId)
    if(parent) page.parentId=match(parent,depth+1)?.id || parent.id
    const previous=ids.get(page.id) || slugs.get(slugKey(page))
    matches.set(page.id,previous)
    return previous
  }
  for (const page of incoming.pages) {
    if (!replace && match(page)) {
      report.skipped++
      continue
    }
    if (!can(accounts.byId(page.authorId),'write')) {
      page.authorId = user.id
      if (page.slug) {
        page.draft = true
        delete page.publishAt
        report.reassigned++
      } else report.homeReassigned = true
    }
    if (page.visibility==='password' && !(typeof page.passwordId==='string' && store.protection(page.passwordId))) protect(page,report)
    added.push(page)
  }
  report.added = added.length
  if (replace) {
    // A draft from another site must never turn on a tracker or switch containers.
    if(incoming.settings && record(incoming.settings)) {
      if(record(incoming.settings.consent)) {
        incoming.settings.consent.mode='off'
        delete incoming.settings.consent.container
      }
      delete incoming.settings.pageCounts
    }
    report.replaced = site.pages.length
    return incoming
  }
  site.pages.push(...added)
  function mergeTerms(target:Term[],source:Term[]) {
    check(Array.isArray(source),'Invalid term library.')
    const known=new Set(target.map(t=>t.slug))
    for(const term of source) if(!known.has(term.slug)) {
      target.push(term)
      known.add(term.slug)
      report.terms++
    }
  }
  for(const key of ['categories','tags'] as const) if(incoming[key]) mergeTerms(site[key] ||= [],incoming[key])
  function append(target:string[],values:string[]) {
    for(const value of values) if(!target.includes(value)) {target.push(value);report.terms++}
  }
  for(const type of incoming.types || []) {
    const current=site.types?.find(t=>t.slug===type.slug)
    if(!current) {site.types ||= [];site.types.push(type);report.terms++}
    else if(type.fields?.length) append(current.fields ||= [],type.fields)
  }
  const conflicts=new Set<string>()
  for(const group of incoming.taxonomies || []) {
    const current=site.taxonomies?.find(t=>t.slug===group.slug)
    if(!current) {site.taxonomies ||= [];site.taxonomies.push(group);report.terms++}
    else if(current.hierarchical!==group.hierarchical) conflicts.add(group.slug)
    else {
      check(Array.isArray(group.types),'Invalid taxonomy content types.')
      append(current.types,group.types)
      mergeTerms(current.terms,group.terms)
    }
  }
  if(conflicts.size) {
    report.conflicts=[...conflicts]
    report.skippedTaxonomies=0
    for(const page of added) for(const key of Object.keys(page.terms || {})) if(conflicts.has(key)) {
      delete page.terms?.[key]
      report.skippedTaxonomies++
    }
  }
  return site
}

async function readFile(req:Request,limit=maxFile) {
  // Large attachment maps exceed browser/proxy header limits. The optional JSON
  // prefix is measured in bytes so the XML can still be submitted as a File.
  const prefix=Number(req.headers['x-transfer-options-length'] || 0)
  check(Number.isInteger(prefix) && prefix>=0 && prefix<=1024*1024,'Invalid import options size.')
  const message=limit===maxFile?'Choose a file up to 34 MiB.':'Choose a WordPress pattern file up to 8 MiB.'
  check(!(Number(req.headers['content-length'])>limit+prefix),message,413)
  const chunks:Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    check(size<=limit+prefix,message,413)
    chunks.push(chunk)
  }
  check(size>prefix,'Choose a non-empty export file.')
  const data=Buffer.concat(chunks), decoder=new TextDecoder('utf-8',{fatal:true})
  try {
    const settings=prefix?decoder.decode(data.subarray(0,prefix)):req.headers['x-transfer-options'] || '{}'
    return {source:decoder.decode(data.subarray(prefix)).trim(),settings:String(settings)}
  }
  catch { check(false,'Choose a UTF-8 XML or JSON export.') }
}

function validOptions(value:unknown):value is Options {
  if(!record(value)) return false
  for(const key of ['authors','types','taxonomies','originals']) {
    const map=value[key]
    if(map!==undefined && (!record(map) || Object.values(map).some(item=>typeof item!=='string'))) return false
  }
  return ['comments','filenames','menus'].every(k=>value[k]===undefined || typeof value[k]==='boolean') &&
    (value.fields===undefined || Array.isArray(value.fields) && value.fields.every(field=>typeof field==='string'))
}

export function createTransfer(store:TransferStore,accounts:TransferAccounts,extensions:Extensions,db:DB) {
  const key = randomBytes(32)
  return async function transfer(req:Request,res:Response,send:Send,user:User) {
    requirePermission(user,'admin')
    const {pathname,searchParams} = new URL(req.url,'http://localhost')
    const action = pathname.slice('/api/transfer/'.length)
    if(req.method==='POST' && action==='pattern-preview') {
      const {source}=await readFile(req,8*1024*1024)
      const {site}=store.state(user)
      return send(200,previewWordPressPattern(source,site,requestOrigin(req),db,extensions))
    }
    if(req.method==='GET' && action==='pattern') {
      const {site,version}=store.state(user,{readOnly:true})
      check(searchParams.get('version')===String(version),'The draft changed. Reload and try again.',409)
      const pattern=site.patterns?.find(p=>p.id===searchParams.get('id'))
      check(pattern,'Choose a saved pattern.',404)
      return send(200,exportWordPressPattern(pattern,site,requestOrigin(req),db,searchParams.get('media')==='1'))
    }
    if (['GET','HEAD'].includes(req.method) && ['json','wxr','wxr-preview'].includes(action)) {
      const {site} = store.state(user)
      const preview=action==='wxr-preview'
      if(!preview) res.setHeader('Content-Disposition','attachment; filename="plinth-draft.'+(action==='json'?'json':'xml')+'"')
      if(action==='json') return send(200,{format:'plinth-draft',version:1,site})
      const live=searchParams.get('comments')==='1' ? store.published()?.site : undefined
      const result=exportWXR(site,accounts,requestOrigin(req),searchParams,db,live,preview)
      return preview ? send(200,result) : send(200,result,'application/xml; charset=utf-8')
    }
    check(req.method==='POST' && ['preview','import'].includes(action),'Not found.',404)
    const mode = searchParams.get('mode') || 'merge'
    check(['merge','replace'].includes(mode),'Choose merge or replace.')
    const {source,settings} = await readFile(req)
    const {site,version} = store.state(user)
    const xml = source.startsWith('<')
    check(!(xml && mode==='replace'),'WordPress files can only be merged.')
    let options:unknown
    try {options=JSON.parse(settings)} catch {check(false,'Invalid import options.')}
    check(validOptions(options),'Invalid import options.')
    for(const key of ['types','taxonomies'] as const) check(Object.keys(options[key] || {}).every(value=>
      !['__proto__','constructor','prototype'].includes(value)),'Invalid mapping key.')
    const report:ImportReport = {entries:[],format:xml?'WordPress WXR':'Plinth JSON',mode,added:0,skipped:0,unsupported:0,protected:0,
      reassigned:0,replaced:0,terms:0}
    let next = site, beforeCommit
    try {
      if (xml) beforeCommit=fromWordPress(source,site,user,report,accounts,db,options)
      else next = importNative(source,site,mode,user,accounts,store,report)
      if(report.blocked) {
        check(action==='preview','Resolve the WordPress import conflicts and preview again.',409)
        return send(200,{...report,version})
      }
      validate(next,extensions)
      check(Buffer.byteLength(JSON.stringify(next))<32*1024*1024,'The resulting draft exceeds 32 MiB.',413)
    } catch (error) {
      if (record(error) && error.status) throw error
      check(false,'Invalid import data. Check the export and try again.')
    }
    report.entries = next.pages.slice(mode==='replace'?0:site.pages.length-report.added).slice(0,20)
      .map(p=>({title:p.title,slug:p.slug,type:p.type,url:permalink(next,p),authorId:p.authorId}))
    const token=createHmac('sha256',key).update(JSON.stringify([user.id,version,mode,options,report.mapping,report.files])).update(source).digest('hex')
    if (action==='preview') return send(200,{...report,token,version})
    check(req.headers['x-transfer-preview']===token,'File, draft or import options changed. Preview again.',409)
    check(req.headers['x-transfer-confirm']===mode,'Confirm this import first.',409)
    check(report.added || report.terms || report.menus?.length || report.patterns,'No changes to import.')
    const saved = store.save(user,{site:next,version},false,beforeCommit)
    return send(200,{...report,version:saved.version})
  }
}
