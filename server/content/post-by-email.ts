import type {DB,User,Store,Request,Send,Body} from '../types.ts'
import {select} from '../sqlite.ts'
import {createHash} from 'node:crypto'
import {check} from './content-store.ts'
import {cleanHTML} from '../../public/site/html.ts'
import {blankEntry} from '../../public/content/entry.ts'
import {block} from '../../public/blocks/model.ts'
import {requestOrigin} from '../api/request-origin.ts'

const digest=(value:string)=>createHash('sha256').update(value).digest('base64url')
const maxBytes=2*1024*1024
async function parseMessage(source:Buffer,account:User) {
  const {default:PostalMime,addressParser}=await import('postal-mime')
  let mail
  try {
    mail=await PostalMime.parse(source,{forceRfc822Attachments:true,maxNestingDepth:12,
      maxHeadersSize:64*1024,maxPartCount:100,maxForwardedAddresses:100})
  } catch {check(false,'Send a valid email within the message limits.')}
  const headers=(key:string)=>mail.headers.filter(h=>h.key.trim()===key)
  const from=headers('from')
  check(from.length===1 && from[0].key==='from','Supply one From address.')
  const addresses=addressParser(from[0].value)
  check(addresses.length===1 && addresses[0].address?.toLowerCase()===account.email,
    'Send from the address of the application password owner.',403)
  check(!headers('auto-submitted').some(h=>!/^no(?:\s*;|$)/i.test(h.value.trim())) &&
    !headers('list-id').length && !headers('in-reply-to').length,'Submit a new message, without replies or automated mail.')
  const title=mail.subject?.trim()
  check(headers('subject').length===1 && title && title.length<=300 && !/[\u0000-\u001f\u007f]/.test(title),'Use a single subject of up to 300 characters.')
  check(headers('message-id').length===1 && /^<[^<>\s]{1,510}>$/.test(mail.messageId||''),'Supply one Message-ID for delivery tracking.')
  const text=(mail.text || cleanHTML(mail.html)).replaceAll('\r\n','\n').replaceAll('\r','\n').trim()
  check(text && !text.includes('\0'),'Include a readable message body.')
  check(text.length<=250000,'Shorten the message to 250,000 characters.',413)
  const paragraphs=text.split(/\n(?:[ \t]*\n)+/).map(s=>s.trim()).filter(Boolean)
  check(paragraphs.length<=500,'Use up to 500 paragraphs.',413)
  return {title,paragraphs,omitted:mail.attachments.length,
    delivery:digest(account.id+'\0'+mail.messageId),content:digest(title+'\0'+text)}
}

export function createPostByEmail(db:DB,store:Store) {
  db.exec('CREATE TABLE IF NOT EXISTS inbound_messages (delivery TEXT PRIMARY KEY, content TEXT NOT NULL)')
  const received=select(db,'SELECT content FROM inbound_messages WHERE delivery=?',{content:'text'})
  const record=db.prepare('INSERT INTO inbound_messages VALUES(?,?)')
  return async function receive(req:Request,send:Send,body:Body,authenticate:()=>User) {
    const enabled=()=>store.published()?.site.settings?.postByEmail===true
    check(enabled(),'Not found.',404)
    check(req.method==='POST','Send a message with POST.',405)
    const origin=new URL(requestOrigin(req))
    check(origin.protocol==='https:' || ['127.0.0.1','localhost','[::1]'].includes(origin.hostname),'Use HTTPS or loopback.',403)
    check(req.headers.origin===undefined && req.headers['sec-fetch-site']===undefined,'Use the mail delivery client.',403)
    const user=authenticate()
    check(user.application,'Use an application password.',403)
    check(/^message\/rfc822(?:;|$)/i.test(req.headers['content-type']||''),'Send a message/rfc822 body.',415)
    const source=await body(req,maxBytes)
    check(source.length<=maxBytes,'Use a message of at most 2 MiB.',413)
    const {title,paragraphs,delivery,content,omitted}=await parseMessage(source,user)
    const verify=()=>{
      const active=authenticate()
      check(enabled() && active.application && active.id===user.id && active.role===user.role && active.email===user.email,
        'Verify the mail delivery account and site settings.',403)
    }
    verify()
    const receipt=received.get(delivery)
    if(receipt) {
      check(receipt.content===content,'This Message-ID was already used for different content.',409)
      return send(200,{duplicate:true})
    }
    const {site,version}=store.state(user)
    const page=blankEntry(site,'post',title,user.id)
    page.pending=true
    page.slug=store.nextSlug(title.slice(0,220))
    const article=page.children.find(b=>b.type==='section' && !b.kind)
    check(article?.children,'Missing post content area.',500)
    article.children.splice(-1,1,...paragraphs.map(text=>block('paragraph',{text,size:18})))
    site.pages.push(page)
    const saved=store.save(user,{site,version},false,()=>{
      verify()
      record.run(delivery,content)
    })
    return send(201,{id:page.id,version:saved.version,pending:true,omittedAttachments:omitted})
  }
}
