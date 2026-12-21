import type {Request,Response,Body,Send,DB,Accounts,Entry,Site,User,Block,Input} from '../types.ts'
import type {DiscussionSettings} from '../../types/content.ts'
import {select,type Row} from '../sqlite.ts'
import {errorStatus} from '../input.ts'
import {requestAddress,requestOrigin,sourceGroup} from '../api/request-origin.ts'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { can, requirePermission } from '../admin/accounts.ts'
import { pageDate, permalink, postsIndex } from '../../public/site/content.ts'
import { cleanHTML } from '../../public/site/html.ts'
import { escape } from '../../public/site/render.ts'
import { isEdge, layoutFor } from '../../public/design/layouts.ts'
import { commentContent, discussionOn } from '../../public/blocks/comment-blocks.ts'
import { prepare, serve } from './publication.ts'

type Published=Site|null|undefined
type Reference={name:string;text:string;source:string}
export type Submission={time:number;source?:string}
export const commentColumns={id:'text',pageId:'text',parentId:'text?',name:'text',text:'text',created:'text',status:'text',erased:'number',pingback:'number'} as const
type Comment=Row<typeof commentColumns>
const states = ['pending','approved','spam','trash']
const validState=(state:unknown):state is 'pending'|'approved'|'spam'|'trash'=>typeof state==='string' && states.includes(state)
const pageSize = 20
const reviewLimit = 200
const reviewFields = 'id,pageId,parentId,name,text,created,status,erased,trackback,pingback'
const reviewColumns = {...commentColumns,trackback:'text?'} as const
const guestLifetime = 90*86400
const guestToken = (req:Request)=>req.headers.cookie?.match(/(?:^|;\s*)plinth_guest=([\w-]{43})(?:;|$)/)?.[1]
const guestHash = (req:Request,token:string,email:string)=>createHash('sha256').update(requestOrigin(req)+'\0'+token+'\0'+email).digest('hex')
function rememberGuest(req:Request,res:Response,token:string) {
  res.setHeader('Set-Cookie','plinth_guest='+token+'; Path=/api/comments; HttpOnly; SameSite=Strict; Max-Age='+
    (token?guestLifetime:0)+(requestOrigin(req).startsWith('https://')?'; Secure':''))
}
const depthLimit=(site:Published)=>site?.settings?.discussion?.threadDepth ?? 2
const clean = (value:unknown) => typeof value === 'string' ? value.trim() : ''
function check(ok:unknown,message:string,status=400):asserts ok {
  if (!ok) throw Object.assign(new Error(message),{status})
}
function address(value:unknown) {
  const email = clean(value).toLowerCase()
  check(email.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email),'Enter a valid email address.')
  return email
}
function commentText(value:unknown) {
  const text = clean(value)
  check(text && text.length <= 4000 && !text.includes('\0'),'Enter a comment of up to 4,000 characters.')
  return text
}
export function closed(site:Site,page:Entry) {
  const days = site.settings?.discussion?.closeAfterDays??0
  return days>0 && Date.parse(pageDate(page)||'')+days*86400000<=Date.now()
}
function matches(terms:string|undefined,content:string) {
  return terms?.toLowerCase().split('\n').some(line=>line.trim() && content.includes(line.trim()))
}
export function acceptsReference(site:Site,page?:Entry):page is Entry {
  return !!page && !site.settings?.discussion?.loginRequired && discussionOn(site,page) && !postsIndex(site,page) && !closed(site,page)
}
export function allowSubmission(recent:Submission[],source?:string) {
  const now=Date.now()
  while (recent.length && recent[0].time<=now-60000) recent.shift()
  const group=source && sourceGroup(source)
  const prior=recent.filter(item=>item.source===group).length
  // Keep the last fifth of each service's minute for first-time sources.
  if (recent.length>=120 || prior>=10 || (recent.length>=96 && prior>0)) return false
  recent.push({time:now,source:group})
  return true
}
function trackbackFields(raw:Buffer) {
  const form=new URLSearchParams(raw.toString())
  for (const key of ['url','title','blog_name','excerpt','charset']) {
    if (form.getAll(key).length>1 || /[\0\ufffd]/.test(form.get(key)||'')) return
  }
  if (form.get('charset') && !/^utf-?8$/i.test(form.get('charset')||'')) return
  const value=form.get('url') || ''
  if (value.length>2048 || !/^https?:\/\/[^/?#]/i.test(value) || /[\x00-\x20\x7f\\<>"\s]|%(?![a-f\d]{2})/i.test(value)) return
  let url
  try {url=new URL(value)} catch {return}
  if (url.username || url.password) return
  // Only preserve a numeric WordPress permalink query. Never keep fragments,
  // tracking parameters or signed query strings in a moderator's queue.
  const query=url.search.match(/^\?(?:p|page_id)=\d{1,20}(?=&|$)/)?.[0] || ''
  const source=url.origin+url.pathname.replace(/\/$/,'')+query
  if (source.length>2048) return
  const plain=(key:string,max:number)=>Array.from(cleanHTML(form.get(key)??undefined).replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\s]+/g,' ').trim()).slice(0,max).join('')
  const title=plain('title',250), blog=plain('blog_name',88), excerpt=plain('excerpt',252)
  if (!title) return
  return {source,name:blog?'Trackback · '+blog:'Trackback',text:excerpt?title+'\n\n'+excerpt:title}
}
function render(site:Site,page:Entry) {
  if (!discussionOn(site,page)) return ''
  const layout = layoutFor(site,page)
  const hasArea = (b:Block):boolean=>!b.hidden && (b.type==='comments' || !!b.children?.some(hasArea))
  if (layout?.children.some(hasArea) || page.children?.some(b=>(!layout || !isEdge(b)) && hasArea(b))) return ''
  return commentContent(site,page,{type:'comments'},{escape})??''
}
const xml = (value:unknown)=>escape(value).replace(/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,'')

export function createDiscussion(db:DB,accounts:Partial<Pick<Accounts,'current'|'requireUser'>>,published:()=>Published,notifyModeration?:()=>void) {
  db.exec(`CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY, pageId TEXT NOT NULL, parentId TEXT, userId TEXT,
      name TEXT NOT NULL, email TEXT NOT NULL, text TEXT NOT NULL, created TEXT NOT NULL,
      status TEXT NOT NULL, erased INTEGER NOT NULL DEFAULT 0, guestHash TEXT, trackback TEXT, pingback INTEGER NOT NULL DEFAULT 0
    );
    DROP TRIGGER IF EXISTS wordpress_comment_created;
    DROP TRIGGER IF EXISTS wordpress_comment_approved;
    CREATE INDEX IF NOT EXISTS comment_threads ON comments(pageId,status,created);
    CREATE INDEX IF NOT EXISTS comment_queue ON comments(status,created);
    CREATE INDEX IF NOT EXISTS comment_emails ON comments(email);
    CREATE INDEX IF NOT EXISTS comment_authors ON comments(userId,status);
    CREATE INDEX IF NOT EXISTS comment_replies ON comments(parentId);`)
  const columns=db.prepare('PRAGMA table_info(comments)').all().map(col=>col.name)
  if (!columns.includes('guestHash')) db.exec('ALTER TABLE comments ADD COLUMN guestHash TEXT')
  if (!columns.includes('trackback')) db.exec('ALTER TABLE comments ADD COLUMN trackback TEXT')
  if (!columns.includes('pingback')) db.exec('ALTER TABLE comments ADD COLUMN pingback INTEGER NOT NULL DEFAULT 0')
  db.exec(`CREATE INDEX IF NOT EXISTS returning_guests ON comments(guestHash) WHERE guestHash IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS trackback_sources ON comments(pageId,trackback) WHERE trackback IS NOT NULL;
    CREATE TRIGGER IF NOT EXISTS forget_trackback AFTER UPDATE OF erased ON comments
    WHEN NEW.erased=1 AND NEW.trackback IS NOT NULL BEGIN UPDATE comments SET trackback=NULL WHERE id=NEW.id; END;
    CREATE TRIGGER IF NOT EXISTS forget_guest AFTER UPDATE OF erased ON comments
    WHEN NEW.erased=1 AND NEW.guestHash IS NOT NULL BEGIN UPDATE comments SET guestHash=NULL WHERE id=NEW.id; END;`)
  const find = select(db,'SELECT * FROM comments WHERE id=?',commentColumns)
  const insert = db.prepare('INSERT INTO comments (id,pageId,parentId,userId,name,email,text,created,status,guestHash) VALUES (?,?,?,?,?,?,?,?,?,?)')
  // Start only at approved roots. A hidden ancestor takes its entire branch out
  // of threads, counts and feeds. Existing replies survive a lower depth setting.
  const visible = `WITH RECURSIVE visible(id,pageId,depth,rootDate,rootId,path) AS (
    SELECT id,pageId,1,created,id,'' FROM comments
      WHERE status='approved' AND parentId IS NULL AND pageId IN (SELECT value FROM json_each(?))
    UNION ALL
    SELECT c.id,c.pageId,v.depth+1,v.rootDate,v.rootId,v.path||'/'||c.created||'/'||c.id
      FROM visible v JOIN comments c ON c.parentId=v.id AND c.pageId=v.pageId
      WHERE c.status='approved' AND v.depth<10)`
  const totalVisible = select(db,visible+' SELECT count(*) AS total FROM visible',{total:'number'})
  const cardCounts = select(db,visible+' SELECT pageId,count(*) AS total FROM visible GROUP BY pageId',{pageId:'text',total:'number'})
  function threads(direction:'ASC'|'DESC') {
    const order='ORDER BY rootDate '+direction+',rootId '+direction+',path'
    return {
      thread:select(db,`${visible} SELECT c.id,c.parentId,c.name,c.text,c.created,c.erased,p.name AS replyTo,v.depth
        FROM visible v JOIN comments c ON c.id=v.id LEFT JOIN comments p ON p.id=c.parentId ${order} LIMIT ? OFFSET ?`,
        {id:'text',parentId:'text?',name:'text',text:'text',created:'text',erased:'number',replyTo:'text?',depth:'number'}),
      position:select(db,`${visible} SELECT n FROM (SELECT id,row_number() OVER (${order}) AS n FROM visible) WHERE id=?`,{n:'number'})
    }
  }
  const oldest=threads('ASC'), newest=threads('DESC')
  const latestRows = select(db,`${visible} SELECT c.id,c.pageId,c.name,c.text,c.created
    FROM visible v JOIN comments c ON c.id=v.id WHERE c.erased=0 ORDER BY c.created DESC,c.id LIMIT ?`,
    {id:'text',pageId:'text',name:'text',text:'text',created:'text'})
  const approvedBefore = db.prepare("SELECT 1 FROM comments WHERE userId=? AND status='approved' AND erased=0 LIMIT 1")
  const approvedGuest = db.prepare("SELECT 1 FROM comments WHERE guestHash=? AND userId IS NULL AND erased=0 AND status='approved' AND created>=? LIMIT 1")
  function counts(filter='',values:string[]=[]) {
    const result = {all:0,pending:0,approved:0,spam:0,trash:0}
    const totals=select(db,'SELECT status,count(*) AS total FROM comments'+filter+' GROUP BY status',{status:'text',total:'number'})
    for (const row of totals.all(...values)) {
      check(validState(row.status),'Invalid comment state.',500)
      result[row.status] = row.total
      result.all += row.total
    }
    return result
  }
  function pagination(params:URLSearchParams,total:number,size=pageSize) {
    const pages = Math.max(1,Math.ceil(total/size))
    const page = Math.min(pages,Math.max(1,parseInt(params.get('page')||'',10) || 1))
    return {total,pages,page}
  }
  function entry(site:Published,id:unknown) {
    const page = site?.pages.find(p=>p.id===id)
    check(site && page && discussionOn(site,page),'Comments are unavailable for this page.',404)
    return page
  }
  function publicThread(site:Published,pageId:string|null,params:URLSearchParams) {
    const page=entry(site,pageId)
    const ids=JSON.stringify([page.id])
    const settings=site?.settings?.discussion
    const size=settings?.perPage ?? pageSize
    const {thread,position}=settings?.order==='oldest'?oldest:newest
    const nav=pagination(params,totalVisible.one(ids).total,size)
    const target = params.get('commentId')
    if (target) {
      const row = position.get(ids,target)
      if (row) nav.page=Math.ceil(row.n/size)
    }
    return {...nav,comments:thread.all(ids,size,(nav.page-1)*size)}
  }
  function latest(site:Site,limit:number,page?:Entry|null) {
    const entries = page ? [page] : site.pages.filter(item=>discussionOn(site,item))
    const pages = new Map(entries.map(item=>[item.id,item]))
    return latestRows.all(JSON.stringify([...pages.keys()]),limit).map(row=>{
      const item=pages.get(row.pageId)
      check(item,'Missing comment entry.',500)
      return {...row,title:item.title,url:permalink(site,item)+'#comment-'+row.id}
    })
  }
  function feed(site:Site,origin:string,params:URLSearchParams) {
    const page = params.has('pageId') ? entry(site,params.get('pageId')) : null
    const base = site.settings?.url || origin
    const title = 'Comments on '+(page?.title || site.name)
    const limit = Math.max(1,Math.min(100,Number(site.settings?.feedSize)||20))
    return '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>'+
      '<title>'+xml(title)+'</title><link>'+xml(base+(page?permalink(site,page):'/'))+'</link><description>'+xml(title)+'</description>'+
      latest(site,limit,page).map(row=>'<item><title>'+xml(row.name+' on '+row.title)+'</title><link>'+xml(base+row.url)+'</link>'+
        '<guid isPermaLink="false">comment-'+xml(row.id)+'</guid><pubDate>'+new Date(row.created).toUTCString()+'</pubDate>'+
        '<description>'+xml(escape(row.text))+'</description></item>').join('')+'</channel></rss>'
  }
  const recent:Submission[]=[], recentTrackbacks:Submission[]=[]
  async function trackback<T>(req:Request,path:string,send:Send<T>,body:Body) {
    const reply=(ok:boolean|undefined,status=200)=>send(status,'<?xml version="1.0" encoding="UTF-8"?>\n<response>'+
      (ok?'<error>0</error>':'<error>1</error><message>Trackback not accepted.</message>')+'</response>','text/xml; charset=utf-8')
    if (req.method!=='POST' || path.includes('//') || !/\/trackback\/?$/.test(path) || published()?.settings?.discussion?.trackbacks!==true) return reply(false)
    if (!allowSubmission(recentTrackbacks,requestAddress(req))) return reply(false,429)
    if (!/^application\/x-www-form-urlencoded(?:\s*;\s*charset\s*=\s*(?:"utf-?8"|utf-?8))?$/i.test(req.headers['content-type'] || '')) return reply(false,415)
    let raw
    try {raw=await body(req,16*1024)} catch (error) {
      if (errorStatus(error)===413) return reply(false,413)
      throw error
    }
    // Ignore cookies, authorization and all identity fields. Check the current
    // release after receiving the body in case the entry changed meanwhile.
    const site=published(), settings=site?.settings?.discussion
    if (!site || settings?.trackbacks!==true) return reply(false)
    const target=path.replace(/\/trackback\/?$/,'') || '/'
    const page=site.pages.find(p=>permalink(site,p)===target)
    if (!acceptsReference(site,page)) return reply(false)
    const fields=trackbackFields(raw)
    return reply(fields && saveReference(page,settings,fields))
  }
  function hasReference(page:Entry,source:string) {
    return !!db.prepare('SELECT 1 FROM comments WHERE pageId=? AND trackback=?').get(page.id,source)
  }
  function saveReference(page:Entry,settings:DiscussionSettings,{name,text,source}:Reference,pingback=false) {
    const content=(name+'\n'+text+'\n'+source).toLowerCase()
    const status=matches(settings.blockedKeywords,content)?'spam':'pending'
    const result=db.prepare("INSERT INTO comments(id,pageId,name,email,text,created,status,trackback,pingback) VALUES(?,?,?,'',?,?,?,?,?) ON CONFLICT DO NOTHING")
      .run(randomUUID(),page.id,name,text,new Date().toISOString(),status,source,Number(pingback))
    return result.changes===1
  }
  function visibleDepth(row:Comment|undefined,pageId:string) {
    for (let depth=1;depth<=10;depth++) {
      if (!row || row.pageId!==pageId || row.status!=='approved') return 0
      if (!row.parentId) return depth
      row=find.get(row.parentId)
    }
    return 0
  }
  function add(site:Published,actor:User|null|undefined,input:Input,req?:Request,moderator=false,res?:Response) {
    check(site,'Comments are unavailable for this page.',404)
    const page = entry(site,input.pageId)
    const settings = site.settings?.discussion || {}
    check(!closed(site,page),'Comments are closed for this entry.',403)
    check(actor || !settings.loginRequired,'Sign in to comment.',401)
    const name = actor?.name || clean(input.name) || (settings.requireName===false ? 'Anonymous' : '')
    check(name && name.length <= 100 && !/[\x00-\x1f]/.test(name),'Enter your name.')
    const email = actor ? actor.email??'' : settings.requireEmail===false && !clean(input.email) ? '' : address(input.email)
    const text = commentText(input.text)
    const parentId = input.parentId ?? null
    if (parentId !== null) {
      check(typeof parentId==='string','Reply to a visible comment on this page.')
      const parent = find.get(parentId)
      const depth=visibleDepth(parent,page.id)
      check(depth && parent && !parent.erased,'Reply to a visible comment on this page.')
      check(depth<depthLimit(site),'This comment has reached the reply limit.')
    }
    if (!moderator) check(allowSubmission(recent,actor?.id || req && requestAddress(req)),
      'Please wait a minute before posting another comment.',429)
    // A guest address is unverified. Require the same consenting browser too.
    const remember=!actor && settings.approveReturning && input.remember===true
    check(!remember || email,'Enter an email address to remember this browser.')
    const token=remember && req && (guestToken(req) || randomBytes(32).toString('base64url'))
    const proof=token && req ? guestHash(req,token,email) : null
    const trusted=settings.approveReturning && (actor ? approvedBefore.get(actor.id) :
      proof && approvedGuest.get(proof,new Date(Date.now()-guestLifetime*1000).toISOString()))
    const content=(name+'\n'+email+'\n'+text).toLowerCase()
    const tooMany=!!settings.maxLinks && settings.maxLinks>0 && (text.match(/\b(?:https?:\/\/|www\.)[^\s<>]+/gi)?.length || 0)>=settings.maxLinks
    let status='approved'
    if (!can(actor,'review')) {
      if (matches(settings.blockedKeywords,content)) status='trash'
      else if (tooMany || matches(settings.moderationKeywords,content) || (settings.moderate!==false && !trusted)) status='pending'
    }
    const id = randomUUID()
    insert.run(id,page.id,parentId,actor?.id || null,name,email,text,new Date().toISOString(),status,proof)
    if (token && req && res) rememberGuest(req,res,token)
    else if (req && res && !actor && input.remember===false && guestToken(req)) rememberGuest(req,res,'')
    if (status==='pending') notifyModeration?.()
    return {id,status:status==='trash'?'pending':status}
  }
  function reviewRows<T extends Comment>(rows:T[],site=published()) {
    const pages = new Map(site?.pages.map(p=>[p.id,p]))
    return rows.map(row=>{
      const page = pages.get(row.pageId)
      const active = !!site && !!page && discussionOn(site,page)
      const depth=visibleDepth(row,row.pageId)
      const parent=row.parentId?find.get(row.parentId):undefined
      const isClosed=active && closed(site,page)
      return {...row,title:page?.title || 'Unpublished content',url:active?permalink(site,page):null,closed:isClosed,
        replyTo:parent?.pageId===row.pageId?parent.name:null,hiddenByParent:row.status==='approved' && !depth,
        canReply:!!(active && !isClosed && !row.erased && depth && depth<depthLimit(site))}
    })
  }
  function queue(params:URLSearchParams,site:Published) {
    const status=params.get('status') || 'all'
    const size=Number(params.get('perPage') || pageSize)
    check(status==='all' || validState(status),'Choose a comment status.')
    check([20,50,100].includes(size),'Choose 20, 50 or 100 comments per page.')
    const search=clean(params.get('search')),author=clean(params.get('author')),pageId=clean(params.get('pageId'))
    check(search.length<=200 && author.length<=100 && pageId.length<=128,'Shorten the comment filters.')
    const conditions:string[]=[], values:string[]=[]
    if(search) {
      conditions.push('(instr(lower(name),lower(?)) OR instr(lower(text),lower(?)))')
      values.push(search,search)
    }
    if(author) {conditions.push('name=? COLLATE NOCASE');values.push(author)}
    if(pageId) {conditions.push('pageId=?');values.push(pageId)}
    const where=()=>conditions.length?' WHERE '+conditions.join(' AND '):''
    const totals=counts(where(),values)
    const nav=pagination(params,totals[status],size)
    if(status!=='all') {conditions.push('status=?');values.push(status)}
    const source=' FROM comments'+where()+' ORDER BY created DESC,id LIMIT ?'
    const rows=select(db,'SELECT '+reviewFields+source+' OFFSET ?',reviewColumns).all(...values,size,(nav.page-1)*size)
    // Freeze the matching IDs when the list is shown. New arrivals must never join a bulk action.
    const matching=nav.total>size?select(db,'SELECT id'+source,{id:'text'}).all(...values,reviewLimit).map(row=>row.id):[]
    const withComments=new Set(select(db,'SELECT DISTINCT pageId FROM comments',{pageId:'text'}).all().map(row=>row.pageId))
    const entries=site?.pages.filter(p=>withComments.has(p.id) || p.id===pageId).map(p=>({id:p.id,title:p.title})) || []
    return {...nav,matching,entries,comments:reviewRows(rows,site),counts:totals}
  }
  function moderate(actor:User,input:Input,req?:Request) {
    requirePermission(actor,'review')
    if (input.action==='edit' || input.action==='reply') {
      check(input.preview===undefined && input.revision===undefined,'Review a status change or deletion.')
      const row = typeof input.id === 'string' && find.get(input.id)
      check(row && !row.erased,'Comment not found.',404)
      if (input.action==='reply') {
        return add(published(),actor,{pageId:row.pageId,parentId:row.id,text:input.text},req,true)
      }
      db.prepare('UPDATE comments SET text=? WHERE id=?').run(commentText(input.text),row.id)
      return {changed:1}
    }
    const {ids,action} = input
    check(validState(action) || action==='delete','Choose a moderation action.')
    check(Array.isArray(ids) && ids.length && ids.length<=reviewLimit && ids.every(id=>typeof id==='string'),'Select up to 200 comments.')
    const match = 'id IN ('+ids.map(()=>'?').join(',')+')'
    const rows = select(db,'SELECT '+reviewFields+' FROM comments WHERE '+match+' ORDER BY created DESC,id',reviewColumns).all(...ids)
    check(rows.length===ids.length,'Refresh the list and select existing comments.',409)
    if (action==='delete') {
      check(rows.every(row=>row.status==='trash'),'Only trashed comments can be permanently deleted.')
      const replies = select(db,'SELECT id FROM comments WHERE parentId IN ('+ids.map(()=>'?').join(',')+')',{id:'text'}).all(...ids)
      check(replies.every(row=>ids.includes(row.id)),'Delete the replies first or select them too.',409)
    }
    if(input.preview===true || input.revision!==undefined || ids.length>pageSize) {
      const comments=reviewRows(rows)
      const revision=createHash('sha256').update(JSON.stringify([action,comments])).digest('base64url')
      if(input.preview===true) return {comments,revision}
      check(revision===input.revision,'The selection changed. Refresh the list and review it again.',409)
    }
    if(action==='delete') db.prepare('DELETE FROM comments WHERE '+match).run(...ids)
    else db.prepare('UPDATE comments SET status=? WHERE '+match).run(action,...ids)
    return {changed:ids.length}
  }
  async function handle(req:Request,res:Response,path:string,send:Send,body:Body) {
    if (path!=='/api/comments' && !path.startsWith('/api/comments/')) return false
    const route = path.slice('/api/comments'.length)
    const params = new URL(req.url,'http://localhost').searchParams
    const reply = (data:unknown,status=200)=>{send(status,data);return true}
    const read = ['GET','HEAD'].includes(req.method)
    let input:Input={}
    if (!read) {
      check(req.method==='POST','Method not allowed.',405)
      check(req.headers.origin===requestOrigin(req) && req.headers['x-plinth']==='editor',
        'Only same-origin requests are allowed.',403)
      const raw = await body(req,32*1024)
      try { input = JSON.parse(raw.toString()) } catch { check(false,'Invalid JSON.') }
      check(input && typeof input==='object' && !Array.isArray(input),'Invalid comment data.')
    }
    const site = published()
    if (read && (route==='/latest' || route==='/count')) {
      check(site,'Comments are unavailable.',404)
      let data
      if (route==='/latest') {
        const limit = Number(params.get('limit') ?? 5)
        check(Number.isInteger(limit) && limit>=1 && limit<=20,'Choose between 1 and 20 comments.')
        data={comments:latest(site,limit)}
      } else {
        const ids=params.getAll('pageId')
        if (ids.length<=1) data=totalVisible.get(JSON.stringify([entry(site,ids[0]).id]))
        else {
          check(ids.length<=100,'Choose up to 100 entries.')
          const include=new Set(ids)
          const pages=site.pages.filter(page=>include.has(page.id) && discussionOn(site,page)).map(page=>page.id)
          const counts=Object.fromEntries(pages.map(id=>[id,0]))
          for (const row of cardCounts.all(JSON.stringify(pages))) counts[row.pageId]=row.total
          data={counts}
        }
      }
      serve(req,res,send,prepare(JSON.stringify(data),'application/json; charset=utf-8'))
      return true
    }
    check(accounts.current && accounts.requireUser,'Accounts unavailable.',503)
    const actor = accounts.current(req)
    check(!actor?.application,'Sign in through the browser to manage comments.',403)
    if (!route) {
      const viewer = actor?.local ? null : actor
      if (!read) return reply(add(site,viewer,input,req,false,res),201)
      check(site,'Comments are unavailable for this page.',404)
      const page = entry(site,params.get('pageId'))
      const settings=site.settings?.discussion || {}
      return reply({...publicThread(site,page.id,params),viewer:viewer?.name || null,loginRequired:!!settings.loginRequired,closed:closed(site,page),
        threadDepth:depthLimit(site),oldestFirst:settings.order==='oldest',requireName:settings.requireName!==false,
        requireAddress:settings.requireEmail!==false,allowRemember:!!settings.approveReturning,remembered:!!guestToken(req)})
    }
    if (!accounts.requireUser(req,res,actor)) return true
    requirePermission(actor,'review')
    const privacy = can(actor,'admin') && (!actor.local || !!process.env.PLINTH_PASSWORD)
    if (route==='/manage') {
      if (read) return reply({...queue(params,site),privacy})
      if(input.revision===undefined || input.preview===true) return reply(moderate(actor,input,req))
      // Keep the revision check and the complete batch in one write transaction.
      db.exec('BEGIN IMMEDIATE')
      let result
      try {
        result=moderate(actor,input,req)
        db.exec('COMMIT')
      } catch(error) {db.exec('ROLLBACK');throw error}
      return reply(result)
    }
    check(privacy,'Sign in as a site administrator to manage personal data.',403)
    if (read && route==='/export') {
      res.setHeader('Content-Disposition','attachment; filename="plinth-comments.json"')
      return reply({comments:db.prepare('SELECT id,pageId,parentId,userId,name,email,text,created,status,erased,trackback,pingback FROM comments ORDER BY created,id').all()})
    }
    return reply({error:'Comment route not found.'},404)
  }
  return {render,handle,counts,publicThread,feed,reviewRows,moderate,trackback,hasReference,saveReference}
}
