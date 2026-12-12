import {createHash} from 'node:crypto'
import type {DB,Entry,Input,Publication,Store} from '../types.ts'
import type {Submission} from '../content/discussion.ts'
import type {TrackbackPreview,TrackbackSources} from '../../types/admin.ts'
import {isPublic,permalink,postsIndex} from '../../public/site/content.ts'
import {cleanHTML} from '../../public/site/html.ts'
import {allowSubmission} from '../content/discussion.ts'
import {check} from '../input.ts'
import {requestPublic,sourceURL} from './public-request.ts'

const digest=(value:string)=>createHash('sha256').update(value).digest('hex')
const plain=(text:string|undefined,max:number)=>Array.from(cleanHTML(text)
  .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\s]+/g,' ').trim()).slice(0,max).join('')

function destination(value:unknown,peers:Set<string>) {
  check(typeof value==='string' && /^https:\/\//i.test(value) && !/[\s\\<>"#\x00-\x1f\x7f]|%(?![0-9a-f]{2})/i.test(value),
    'Enter a complete HTTPS Trackback URL.')
  const url=new URL(sourceURL(value))
  check(peers.has(url.origin),'Choose a Trackback URL on an approved site.')
  check(/\/trackback\/?$/.test(url.pathname) && !url.search ||
    /\/wp-trackback\.php$/.test(url.pathname) && /^\?p=[1-9]\d{0,19}$/.test(url.search),
    'Use an address ending in /trackback/ or /wp-trackback.php?p=ID.')
  return url.origin+url.pathname+url.search
}

function eligible({site,files}:Publication,page:Entry) {
  return (page.type==='post' || page.type==='page') && isPublic(page) && !postsIndex(site,page) && files.has(permalink(site,page))
}

export function createTrackbacks(db:DB,origin:string,peers:Set<string>,published:Store['published']) {
  db.exec('CREATE TABLE IF NOT EXISTS sent_trackbacks (digest TEXT PRIMARY KEY)')
  const sent=db.prepare('SELECT 1 FROM sent_trackbacks WHERE digest=?')
  const remember=db.prepare('INSERT OR IGNORE INTO sent_trackbacks(digest) VALUES(?)')
  const sending=new Set<string>(),recent:Submission[]=[]
  function release() {
    const live=published()
    check(!live?.site.settings?.url || live.site.settings.url===origin,'The published site URL must match the hosted origin.',409)
    return live
  }
  function sources():TrackbackSources {
    const live=release()
    const entries=live?live.site.pages.filter(page=>eligible(live,page))
      .map(page=>({id:page.id,title:page.title,path:permalink(live.site,page)})):[]
    return {peers:[...peers],entries}
  }
  async function submit(input:Input) {
    const live=release(),page=live?.site.pages.find(item=>item.id===input.pageId)
    check(live && page && eligible(live,page),'Choose a publicly available post or page.',409)
    const endpoint=destination(input.endpoint,peers)
    const fields={url:origin+encodeURI(permalink(live.site,page)),title:plain(page.title,250),
      blog_name:plain(live.site.name,88),excerpt:plain(page.excerpt,252)}
    check(fields.title && fields.url.length<=2048,'The published entry needs a title and a shorter public URL.')
    const key=digest(fields.url+'\n'+endpoint.replace(/\/$/,''))
    check(!sent.get(key) && !sending.has(key),'This Trackback was already sent or is in progress.',409)
    // Recreate the form from the release on both requests. A draft edit can
    // never change the payload and a changed release needs a new review.
    const form=new URLSearchParams({...fields,charset:'UTF-8'})
    const token=digest(endpoint+'\n'+form)
    if(input.action==='preview') return {endpoint,fields,token} satisfies TrackbackPreview
    check(input.action==='send' && input.token===token,'Review the current Trackback before sending.',409)
    check(sending.size<4 && allowSubmission(recent,'site'),'Try again later.',429)
    sending.add(key)
    try {
      const result=await requestPublic(endpoint,'text/xml, application/xml',16*1024,form).catch(()=>undefined)
      check(result && /^(?:text|application)\/xml(?:\s*;|$)/i.test(result.headers['content-type'] || '') &&
        /^(?:<\?xml\s+[^?]*\?>\s*)?<response>\s*<error>\s*0\s*<\/error>\s*<\/response>$/.test(result.bytes.toString().trim()),
        'The other site did not confirm receipt. Check with its owner before retrying.',502)
      remember.run(key)
      return {sent:true}
    } finally {sending.delete(key)}
  }
  return {sources,submit}
}
