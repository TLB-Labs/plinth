import {createHmac,randomBytes} from 'node:crypto'
import {check,record,checkDraftKeys} from '../input.ts'
import {validate} from '../content/content-store.ts'
import {can,requirePermission} from '../admin/accounts.ts'
import {permalink,slugKey} from '../../public/site/content.ts'
import {validTaxonomySlug} from '../../public/content/taxonomies.ts'
import type {Accounts,Entry,Extensions,Request,Response,Send,Site,Store,Term,User} from '../types.ts'
import type {ImportReport} from '../../types/transfer.ts'
import {logOperation} from '../operations.ts'

type TransferAccounts=Pick<Accounts,'byId'|'current'>
type TransferStore=Pick<Store,'state'|'save'|'protection'|'reviewReplacement'|'replaceImport'>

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
    if (page.visibility==='password' && !(typeof page.passwordId==='string' && store.protection(page.passwordId))) {
      page.visibility='private'
      page.draft=true
      delete page.passwordId
      delete page.publishAt
      report.protected++
    }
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

async function readFile(req:Request) {
  const message='Choose a Plinth draft up to 34 MiB.'
  check(!(Number(req.headers['content-length'])>maxFile),message,413)
  const chunks:Buffer[]=[]
  let size=0
  for await(const chunk of req) {
    size+=chunk.length
    check(size<=maxFile,message,413)
    chunks.push(chunk)
  }
  check(size,'Choose a non-empty export file.')
  try {return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)).trim()}
  catch {check(false,'Choose a UTF-8 Plinth JSON export.')}
}

export function createTransfer(store:TransferStore,accounts:TransferAccounts,extensions:Extensions) {
  const key = randomBytes(32)
  return async function transfer(req:Request,res:Response,send:Send,user:User) {
    requirePermission(user,'admin')
    const {pathname,searchParams} = new URL(req.url,'http://localhost')
    const action = pathname.slice('/api/transfer/'.length)
    if(['GET','HEAD'].includes(req.method) && action==='json') {
      const {site}=store.state(user,{readOnly:true})
      res.setHeader('Content-Disposition','attachment; filename="plinth-draft.json"')
      return send(200,{format:'plinth-draft',version:1,site})
    }
    check(req.method==='POST' && ['preview','import'].includes(action),'Not found.',404)
    const mode = searchParams.get('mode') || 'merge'
    check(['merge','replace'].includes(mode),'Choose merge or replace.')
    if(action==='import' && mode==='replace') {
      try {
        await importFile(req,send,user,action,mode)
      } catch(error) {
        logOperation(req.plinthOrigin,'replace draft','failed',{actorId:user.id})
        throw error
      }
      logOperation(req.plinthOrigin,'replace draft','saved',{actorId:user.id})
      return
    }
    return importFile(req,send,user,action,mode)
  }
  async function importFile(req:Request,send:Send,user:User,action:string,mode:string) {
    const source=await readFile(req)
    const verify=()=>{
      const active=accounts.current(req)
      check(active?.id===user.id && active.role===user.role,'Sign in again before importing.',401)
    }
    verify()
    const {site,version}=store.state(user)
    const report:ImportReport={entries:[],format:'Plinth JSON',mode,added:0,skipped:0,protected:0,reassigned:0,replaced:0,terms:0}
    let next:Site
    try {
      next=importNative(source,site,mode,user,accounts,store,report)
      validate(next,extensions)
      check(Buffer.byteLength(JSON.stringify(next))<32*1024*1024,'The resulting draft exceeds 32 MiB.',413)
    } catch (error) {
      if (record(error) && error.status) throw error
      check(false,'Invalid import data. Check the export and try again.')
    }
    if(mode==='replace') report.impact=store.reviewReplacement(user,next).impact
    report.entries = next.pages.slice(mode==='replace'?0:site.pages.length-report.added).slice(0,20)
      .map(p=>({title:p.title,slug:p.slug,type:p.type,url:permalink(next,p),authorId:p.authorId}))
    const token=createHmac('sha256',key).update(JSON.stringify([user.id,version,mode,report])).update(source).digest('hex')
    if (action==='preview') return send(200,{...report,token,version})
    check(req.headers['x-transfer-preview']===token,'File, draft or import mode changed. Preview again.',409)
    check(req.headers['x-transfer-confirm']===mode,'Confirm this import first.',409)
    check(report.added || report.terms,'No changes to import.')
    const saved=mode==='replace'?store.replaceImport(user,next,version,verify):store.save(user,{site:next,version},false,verify)
    return send(200,{...report,version:saved.version,copyId:saved.copyId})
  }
}
