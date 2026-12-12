import type {DB,Discussion,Publication,Site,Entry,Block,Request,Send,Body} from '../types.ts'
import type {Submission} from '../content/discussion.ts'
import {errorStatus} from '../input.ts'
import {Parser} from 'htmlparser2'
import {createHash} from 'node:crypto'
import {setImmediate as nextTurn} from 'node:timers/promises'
import {sourceURL,requestPublic} from './public-request.ts'
import {encodeValue,parseCall,parseResponse,rpcResponse} from '../wordpress/xmlrpc/xmlrpc-codec.ts'
import {allowSubmission,acceptsReference} from '../content/discussion.ts'
import {isPublic,permalink,postsIndex} from '../../public/site/content.ts'
import {partURL,splitEntry} from '../../public/blocks/story.ts'

type Job={path:string;url:string;id:string}
type Release=Pick<Publication,'site'|'files'>
type Snapshot=Partial<Release>|null|undefined
type Options={db:DB;discussion:Pick<Discussion,'hasReference'|'saveReference'>;origin:string;peers:Set<string>;live:()=>Release|null|undefined}
const compiled=(release:Snapshot):release is Release=>!!release?.site && !!release.files

function peerURL(value:unknown,peers:Set<string>) {
  if(typeof value!=='string' || value.length>2000 || !/^https:\/\//i.test(value) ||
    /[\s\\<>"\x00-\x1f\x7f]|%(?![0-9a-f]{2})/i.test(value)) return
  const url=URL.parse(value)
  if(!url || !peers.has(url.origin) || url.username || url.password ||
    url.search && !/^\?(?:p|page_id)=\d{1,20}$/.test(url.search)) return
  return url.origin+url.pathname+url.search
}

const inert=new Set(['template','script','style','textarea','noscript','iframe','xmp','title'])
function inspect(html:string,href:(value:string)=>boolean) {
  let blocked=0,inTitle=false,title='',endpoint='',link='',found=false,depth=0
  const parser=new Parser({
    onopentag(tag,attrs) {
      if(blocked) {blocked++;return}
      if(inert.has(tag) || Object.hasOwn(attrs,'hidden')) {
        blocked=1
        inTitle=tag==='title'
        return
      }
      if(tag==='link' && attrs.rel?.toLowerCase().split(/\s+/).includes('pingback')) endpoint ||= attrs.href
      if(depth) depth++
      else if(!found && tag==='a' && attrs.href && href(attrs.href)) {found=true;depth=1}
    },
    onclosetag() {
      if(blocked) {if(!--blocked) inTitle=false}
      else if(depth) depth--
    },
    ontext(text) {
      if(inTitle && title.length<500) title+=text.slice(0,500)
      if(!blocked && depth && link.length<500) link+=text.slice(0,500)
    }
  })
  parser.end(html)
  const plain=(value:string)=>Array.from(value.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\s]+/g,' ').trim()).slice(0,250).join('')
  return {found,link:plain(link),title:plain(title),endpoint}
}

async function readPage(url:string,href:(value:string)=>boolean) {
  const {bytes,headers}=await requestPublic(url,'text/html',1024*1024)
  if(!/^text\/html(?:\s*;|$)/i.test(headers['content-type'] || '')) throw Error('Expected an HTML page')
  const page=inspect(new TextDecoder('utf-8',{fatal:true}).decode(bytes),href)
  if(typeof headers['x-pingback']==='string') page.endpoint=headers['x-pingback'] || page.endpoint
  return page
}

export function pingbackPeers(origin?:string,approved?:string) {
  if(!origin?.startsWith('https://') || !approved) return
  const peers=new Set(approved.split(',').map(value=>value.trim()).filter(Boolean))
  if(!peers.size) return
  if(peers.size>20 || [...peers].some(peer=>peer===origin || URL.parse(peer)?.origin!==peer || sourceURL(peer)!==peer+'/')) {
    throw Error('PLINTH_PINGBACK_ORIGINS requires up to 20 other public HTTPS origins without trailing slashes.')
  }
  return peers
}

export function createPingbacks({db,discussion,origin,peers,live}:Options) {
  const recent:Submission[]=[],checking=new Set<string>(),targets=new WeakMap<Site,Map<string,Entry>>()
  const matching=(site?:Site):site is Site=>!!site && (!site.settings?.url || site.settings.url===origin)
  const receives=(site?:Site)=>matching(site) && site.settings?.discussion?.pingbacks===true && !site.settings.discussion.loginRequired
  const sends=(site?:Site)=>matching(site) && site.settings?.discussion?.notifyLinks===true
  let stopped=false
  function target(site:Site|undefined,path:string) {
    if(stopped || !site || !receives(site)) return
    if(!targets.has(site)) targets.set(site,new Map(site.pages.map(page=>[permalink(site,page),page])))
    const page=targets.get(site)?.get(path)
    return acceptsReference(site,page)?page:undefined
  }
  async function receive<T>(req:Request,send:Send<T>,body:Body) {
    if(req.method!=='POST' || !receives(live()?.site)) return send(404,{error:'Not found'})
    const reply=(result:string|{faultCode:number;faultString:string},status=200)=>send(status,rpcResponse(result,typeof result==='object'),'text/xml; charset=utf-8')
    const fault=(faultCode:number,faultString:string,status?:number)=>reply({faultCode,faultString},status)
    if(!allowSubmission(recent,req.socket.remoteAddress) || checking.size>=4) return fault(49,'Try again later.',429)
    if(!/^(?:text|application)\/xml(?:\s*;\s*charset\s*=\s*(?:"utf-?8"|utf-?8))?$/i.test(req.headers['content-type']||'')) {
      return fault(-32600,'Expected XML.',415)
    }
    let call
    try {call=parseCall(await body(req,16*1024))}
    catch(error) {return fault(-32700,'Invalid request.',errorStatus(error)===413?413:200)}
    if(call.method!=='pingback.ping') return fault(-32601,'Method not found.')
    const [from,to]=call.params
    if(call.params.length!==2 || typeof from!=='string' || typeof to!=='string') return fault(-32602,'Expected two URLs.')
    const address=URL.parse(to)
    let path
    try {if(address?.origin===origin && address.href===origin+address.pathname) path=decodeURI(address.pathname).normalize('NFC')} catch {}
    const page=path && !stopped && target(live()?.site,path)
    if(!page || !address || !path) return fault(33,'Target unavailable.')
    const url=peerURL(from,peers)
    if(!url) return fault(49,'Source unavailable.')
    const source=url.replace(/\/(\?|$)/,'$1'),key=page.id+'\n'+source
    if(checking.has(key) || discussion.hasReference(page,source)) return fault(48,'Already received.')
    if(checking.size>=4) return fault(49,'Try again later.',429)
    checking.add(key)
    try {
      const result=await readPage(url,href=>{
        if(!/^(?:https:)?\/\//i.test(href)) return false
        const link=URL.parse(href,url)
        return !!link && link.href.split('#')[0]===origin+address.pathname
      })
      if(!result.found) return fault(17,'Link not found.')
      const site=live()?.site
      if(stopped || !site?.settings?.discussion || target(site,path)?.id!==page.id) return fault(33,'Target unavailable.')
      const name='Pingback · '+new URL(url).hostname.slice(0,88)
      const text=[result.title,result.link].filter(Boolean).join('\n\n') || 'Linked to this entry.'
      if(!discussion.saveReference(page,site.settings.discussion,{source,name,text},true)) return fault(48,'Already received.')
      return reply('Pingback received for review.')
    } catch {return fault(16,'Source unavailable.')}
    finally {checking.delete(key)}
  }

  db.exec('CREATE TABLE IF NOT EXISTS sent_pingbacks (digest TEXT PRIMARY KEY)')
  const sent=db.prepare('SELECT 1 FROM sent_pingbacks WHERE digest=?')
  const remember=db.prepare('INSERT OR IGNORE INTO sent_pingbacks(digest) VALUES(?)')
  const jobs=new Map<string,Job>()
  let running=false,accepted=0,failed=0,skipped=0
  function links(entry:Entry) {
    const result=new Set<string>()
    function add(value:unknown) {
      const url=peerURL(value,peers)
      if(url) result.add(url)
    }
    function visit(block:Block) {
      if(block.hidden || block.type==='nav' || block.kind==='header' || block.kind==='footer' || block.name==='Footer') return
      if(block.type==='link' || block.type==='button') add(block.url)
      for(const mark of block.marks || []) if(mark.type==='link') add(mark.href)
      for(const child of block.children || []) visit(child)
    }
    entry.children.forEach(visit)
    return result
  }
  function stillLinked({path,url,id}:Job) {
    const release=!stopped && live()
    if(!release || !sends(release.site)) return false
    const page=release.site.pages.find(page=>page.id===id)
    if(!page || !isPublic(page) || postsIndex(release.site,page) || !links(page).has(url)) return false
    const file=release.files.get(path)
    return file && splitEntry(page).some((_,index)=>partURL(permalink(release.site,page),index+1)===path) &&
      inspect(file.content.toString(),href=>peerURL(href,peers)===url).found
  }
  async function deliver(job:Job) {
    if(!stillLinked(job)) return
    const {endpoint}=await readPage(job.url,()=>false)
    const endpointURL=endpoint && URL.parse(endpoint,job.url)
    if(!endpointURL || endpointURL.origin!==new URL(job.url).origin || endpointURL.search || endpointURL.hash ||
      endpointURL.username || endpointURL.password || !stillLinked(job)) return false
    const params=[origin+encodeURI(job.path),job.url].map(item=>'<param>'+encodeValue(item)+'</param>').join('')
    const xml='<?xml version="1.0" encoding="UTF-8"?>\n<methodCall><methodName>pingback.ping</methodName><params>'+params+'</params></methodCall>'
    const {bytes}=await requestPublic(endpointURL.href,'text/xml, application/xml',32*1024,xml)
    const response=parseResponse(bytes)
    return typeof response.result==='string' || response.faultCode===48
  }
  async function drain() {
    if(running) return
    running=true
    try {
      for(const [digest,job] of jobs) {
        const result=await deliver(job).catch(()=>false)
        if(stopped) return
        if(result) {remember.run(digest);accepted++}
        else if(result===false) failed++
        else skipped++
        jobs.delete(digest)
      }
    } finally {running=false}
  }
  async function scan(release:Release,previous?:Release) {
    await nextTurn()
    if(stopped) return
    const before=new Map(previous?.site.pages.map(page=>[page.id,page]))
    let until=performance.now()+4,count=0
    for(const page of release.site.pages) {
      if(performance.now()>until) {
        await nextTurn()
        if(stopped) return
        until=performance.now()+4
      }
      if(!['post','page'].includes(page.type) || !isPublic(page) || postsIndex(release.site,page)) continue
      const url=permalink(release.site,page),prior=before.get(page.id)
      if(previous && prior && release.files.get(url)===previous.files.get(url) && !previous.files.has(partURL(url,2))) continue
      const old=previous && prior && url===permalink(previous.site,prior)?links(prior):new Set()
      for(const [index,part] of splitEntry(page).entries()) {
        const path=partURL(url,index+1)
        for(const url of links(part)) {
          if(old.has(url)) continue
          const digest=createHash('sha256').update(origin+path+'\n'+url).digest('hex')
          if(jobs.has(digest) || sent.get(digest)) continue
          if(count>=20 || jobs.size>=40) {skipped++;continue}
          jobs.set(digest,{path,url,id:page.id})
          count++
        }
      }
    }
    await drain()
  }
  function published(release:Snapshot,previous?:Snapshot) {
    if(!stopped && compiled(release) && sends(release.site)) scan(release,compiled(previous)?previous:undefined).catch(()=>{failed++})
  }
  return {receive,target,published,status:()=>({peers:[...peers],queued:jobs.size,accepted,failed,skipped}),
    close(){stopped=true;jobs.clear()}}
}
