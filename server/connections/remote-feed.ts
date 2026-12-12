import type {FeedEntry} from '../../types/content.ts'
import {errorStatus} from '../input.ts'
import {requestPublic,sourceURL} from './public-request.ts'
export {sourceURL,publicAddress} from './public-request.ts'
import {SaxesParser} from 'saxes'
import {cleanHTML} from '../../public/site/html.ts'
import {check} from '../content/content-store.ts'

const max=1024*1024
function reject():never {check(false,'Choose a valid UTF-8 RSS or Atom feed without a document type.')}
export async function fetchFeed(value:unknown) {
  const url=sourceURL(value)
  let result
  try {
    result=await requestPublic(url,'application/rss+xml, application/atom+xml, application/xml, text/xml',max)
  } catch(error) {
    if(errorStatus(error)===413) check(false,'Use a feed up to 1 MiB.',413)
    check(false,'Unable to read this public HTTPS feed. Use its direct URL or import an XML file.',502)
  }
  let xml
  try {xml=new TextDecoder('utf-8',{fatal:true}).decode(result.bytes)}
  catch {reject()}
  return readFeed(xml,url)
}

export function readFeed(xml:unknown,base?:string) {
  check(typeof xml==='string' && xml.trim(),'Choose a feed XML file.')
  check(Buffer.byteLength(xml)<=max,'Use a feed up to 1 MiB.',413)
  const parser=new SaxesParser()
  const stack:{tag:string;text:string}[]=[],entries:FeedEntry[]=[],seen=new Set<string>()
  const local=(name:string)=>name.toLowerCase().slice(name.lastIndexOf(':')+1)
  const trim=(value:string,n:number)=>cleanHTML(value).replace(/\s+/g,' ').trim().slice(0,n)
  function link(address:string) {
    if(!address || address.length>2000) return ''
    const url=URL.parse(address,base)
    return url && ['https:','http:'].includes(url.protocol) && !url.username && !url.password && url.href.length<=2000?url.href:''
  }
  let title='',item:(FeedEntry & {depth:number;fallback?:string})|null=null,nodes=0
  parser.on('error',reject)
  parser.on('doctype',reject)
  parser.on('xmldecl',({encoding})=>{if(encoding && !/^utf-?8$/i.test(encoding)) reject()})
  parser.on('opentag',({name,attributes})=>{
    const tag=local(name),parent=stack.at(-1)?.tag
    if(stack.length>32 || ++nodes>15000) reject()
    if(!parent) {
      const root=tag
      if(!['rss','rdf','feed'].includes(root)) reject()
    }
    const frame={tag,text:''}
    stack.push(frame)
    if(!item && ((tag==='entry' && parent==='feed') || (tag==='item' && ['channel','rdf'].includes(parent||'')))) {
      item={depth:stack.length,title:'',author:'',url:'',date:'',excerpt:''}
    } else if(item && item.depth+1===stack.length && tag==='link' && attributes.href &&
      (!attributes.rel || attributes.rel==='alternate')) item.url ||= link(attributes.href)
  })
  const text=(s:string)=>{const frame=stack.at(-1);if(frame && frame.text.length<12000) frame.text+=s.slice(0,12000-frame.text.length)}
  parser.on('text',text)
  parser.on('cdata',text)
  parser.on('closetag',()=>{
    const frame=stack.pop(),parent=stack.at(-1)
    if(!frame) reject()
    const {tag}=frame
    if(!item && tag==='title' && ['feed','channel'].includes(parent?.tag||'')) title ||= trim(frame.text,180)
    if(!item) return
    if(stack.length>=item.depth+1) {
      if(parent?.tag!=='author' || tag==='name') text(' '+frame.text+' ')
      return
    }
    if(stack.length===item.depth) {
      const value=frame.text.trim()
      if(tag==='title') item.title ||= trim(value,300)
      if(tag==='link') item.url ||= link(value)
      if(tag==='guid' && /^https?:\/\//i.test(value)) item.fallback=link(value)
      if(['description','summary','content','encoded'].includes(tag) && (!item.excerpt || tag==='summary')) item.excerpt=trim(value,1200)
      if(['published','updated','pubdate','date'].includes(tag) && (!item.date || tag==='published')) {
        const time=Date.parse(value)
        if(Number.isFinite(time)) item.date=new Date(time).toISOString()
      }
      if(tag==='author' || tag==='creator') {
        const author=trim(value,180).replace(/^\S+@\S+\s+\((.+)\)$/,'$1')
        if(author && !author.includes('@')) item.author=author
      }
      return
    }
    const {depth,fallback,...entry}=item
    entry.url ||= fallback || ''
    if(entries.length<20 && entry.title && entry.url && !seen.has(entry.url)) {
      entries.push(entry)
      seen.add(entry.url)
    }
    item=null
  })
  parser.write(xml).close()
  check(entries.length,'This feed has no readable entries with a title and web link.')
  return {title:title || entries[0].title,entries}
}
