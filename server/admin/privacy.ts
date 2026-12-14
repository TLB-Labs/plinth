import type {Request,Response,Send,Body,DB,Store,Accounts,User,Input} from '../types.ts'
import type {Mail} from './mail.ts'
import {select,type Row} from '../sqlite.ts'
import {requestOrigin} from '../api/request-origin.ts'
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto'
import { requirePermission } from './accounts.ts'
import { check } from '../content/content-store.ts'

const lifetime = 24*60*60*1000
const requestColumns={id:'text',email:'text',accountId:'text?',action:'text',verified:'number?'} as const
type PrivacyRow=Row<typeof requestColumns>
const digest = (value:string) => createHash('sha256').update(value).digest('hex')
const verificationPage = `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>Confirm a privacy request · Plinth</title>
<link rel="stylesheet" href="/manage.css"><link rel="stylesheet" href="/privacy.css">
<script type="module" src="/privacy.js"></script></head>
<body class="privacy-confirm"><main class="m-card" id="privacy-verify">
<h1>Confirm a privacy request</h1><p role="status">Checking the link…</p>
<button class="mb primary" hidden>Confirm request</button>
<noscript>Enable JavaScript to confirm this request.</noscript></main></body></html>`

export function createPrivacy(db:DB,accounts?:Pick<Accounts,'current'|'limitOutgoing'|'requireUser'>,store?:Pick<Store,'refresh'>,mail?:Mail|null) {
  db.exec(`CREATE TABLE IF NOT EXISTS privacy_requests (
    id TEXT PRIMARY KEY, email TEXT NOT NULL, accountId TEXT, action TEXT NOT NULL,
    hash TEXT UNIQUE, created INTEGER NOT NULL, expires INTEGER NOT NULL, verified INTEGER,
    UNIQUE(email,action)
  )`)
  const secret = randomBytes(32)
  const profile = select(db,'SELECT id,name,email,role,bio,url,avatar,adminLanguage,owner,disabled,recoveryRequested FROM accounts WHERE email=?',
    {id:'text',name:'text',email:'text',role:'role',bio:'text',url:'text',avatar:'text',adminLanguage:'text',owner:'number',disabled:'number',recoveryRequested:'number?'})
  const commentsWhere = ' WHERE erased=0 AND (userId=? OR (userId IS NULL AND email=?))'

  async function request(raw:unknown,action:unknown,delivery:unknown='copy') {
    check(typeof raw==='string','Enter an email address.')
    const email = raw.trim().toLowerCase()
    check(email.length<=254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email),'Enter a valid email address.')
    check(typeof action==='string' && ['export','erase'].includes(action),'Choose export or erasure.')
    check(delivery==='copy' || (delivery==='email' && accounts && mail),'Email delivery is unavailable. Create a private link instead.')
    if (delivery==='email') accounts?.limitOutgoing(email)
    const token = randomBytes(32).toString('base64url')
    const id = randomUUID(), created = Date.now(), expires = created+lifetime
    db.prepare(`INSERT OR REPLACE INTO privacy_requests(id,email,action,accountId,hash,created,expires)
      VALUES(?,?,?,?,?,?,?)`).run(id,email,action,profile.get(email)?.id || null,digest(token),created,expires)
    const link='/api/privacy/verify#'+token
    if (delivery==='copy') return {id,expires,link}
    if (await mail?.send('privacy',email,link)) return {id,expires,sent:true}
    // A replacement request may already be in progress for this address.
    db.prepare('DELETE FROM privacy_requests WHERE id=?').run(id)
    check(false,'Email could not be queued. Create a new private link or try again.',502)
  }

  function verify(input:Input) {
    check(typeof input.token==='string' && /^[\w-]{43}$/.test(input.token),'Invalid or expired link.',410)
    const row = select(db,'SELECT id,action,expires FROM privacy_requests WHERE hash=? AND expires>?',{id:'text',action:'text',expires:'number'}).get(digest(input.token),Date.now())
    check(row,'Invalid or expired link.',410)
    if (input.confirm===true) {
      const result=db.prepare('UPDATE privacy_requests SET verified=?,hash=NULL WHERE id=? AND hash=? AND expires>?')
        .run(Date.now(),row.id,digest(input.token),Date.now())
      check(result.changes,'Invalid or expired link.',410)
    }
    return {action:row.action,expires:row.expires,confirmed:input.confirm===true}
  }

  function formReview(email:string) {
    if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='form_responses'").get()) return []
    const rows=select(db,'SELECT id,plugin,created,answers FROM form_responses ORDER BY id DESC',
      {id:'number',plugin:'text',created:'text',answers:'text'})
    const matches=[]
    for(const {id,plugin,created,answers} of rows.iterate()) {
      const pairs:[string,string][]=JSON.parse(answers)
      // Plinth Forms wraps submitted values with the form, page and result labels.
      const values=plugin==='PlinthForms' && pairs[0]?.[0]==='Form' && pairs[1]?.[0]==='Page' && pairs.at(-1)?.[0]==='Result'
        ? pairs.slice(2,-1) : pairs
      if(values.some(([,value])=>value.toLowerCase().includes(email))) matches.push({id,plugin,created})
    }
    return matches
  }

  function personalData(row:PrivacyRow,actor:User) {
    const {email,accountId:id} = row
    const account = profile.get(email) || null
    check((account?.id || null)===id,'The account has changed. Create a new request.',409)
    let retained = ''
    if (account?.owner) retained = 'The site owner account is protected.'
    else if (id===actor.id) retained = 'You cannot erase the account you are using.'
    else if (account?.role==='administrator' && !account.disabled &&
      !db.prepare("SELECT 1 FROM accounts WHERE role='administrator' AND disabled=0 AND id!=?").get(id)) {
      retained = 'The last active administrator must keep access.'
    }
    const comments = db.prepare('SELECT id,pageId,parentId,name,email,text,created,status FROM comments'+commentsWhere+' ORDER BY id').all(id,email)
    const applications = db.prepare('SELECT name,created FROM application_passwords WHERE userId=? ORDER BY id').all(id)
    const sessions = db.prepare('SELECT expires FROM sessions WHERE userId=? ORDER BY expires').all(id)
    const links = db.prepare('SELECT kind,name,email,role,expires FROM account_links WHERE userId=? OR email=? ORDER BY id').all(id,email)
    const notes = db.prepare(`SELECT id,pageId,blockId,parentId,text,created,edited,resolved,a.quote,a.start
      FROM editorial_notes n LEFT JOIN note_anchors a ON n.id=a.noteId WHERE authorId=? ORDER BY id`).all(id)
    const mentions = db.prepare('SELECT noteId FROM note_mentions WHERE userId=? ORDER BY noteId').all(id)
    const readNotes = db.prepare('SELECT noteId FROM note_reads WHERE userId=? ORDER BY noteId').all(id)
    const reactions = db.prepare('SELECT noteId,emoji FROM note_reactions WHERE userId=? ORDER BY noteId,emoji').all(id)
    const entries = id ? db.prepare(`SELECT json_extract(p.value,'$.id') AS id,json_extract(p.value,'$.title') AS title,
      json_extract(p.value,'$.type') AS type FROM site,json_each(site.draft,'$.pages') p
      WHERE json_extract(p.value,'$.authorId') IN (?,?)`).all(id,account?.owner?'local':id) : []
    const data = {email,account,comments,applications,sessions,links,notes,mentions,readNotes,reactions,entries}
    const counts = Object.fromEntries(Object.entries(data).flatMap(([k,v])=>Array.isArray(v)?[[k,v.length]]:[]))
    // A mention is a lead for the administrator, never evidence of ownership.
    const formMatches=formReview(email)
    const stamp = createHmac('sha256',secret).update(JSON.stringify([row.id,actor.id,retained,data,formMatches])).digest('hex')
    return {data,preview:{action:row.action,email,account:!!account,retained,counts,formMatches,stamp}}
  }

  function erase(row:PrivacyRow,preview:{retained:string}) {
    const {email,accountId:id} = row
    db.prepare("UPDATE comments SET userId=NULL,name='Anonymous',email='',text='[Comment removed]',erased=1"+commentsWhere).run(id,email)
    for (const table of ['note_mentions','note_reads']) {
      db.prepare('DELETE FROM '+table+' WHERE userId=? OR noteId IN (SELECT id FROM editorial_notes WHERE authorId=?)').run(id,id)
    }
    db.prepare('DELETE FROM note_anchors WHERE noteId IN (SELECT id FROM editorial_notes WHERE authorId=?)').run(id)
    db.prepare("UPDATE editorial_notes SET text='[Note removed]',authorId='' WHERE authorId=?").run(id)
    db.prepare('DELETE FROM note_reactions WHERE userId=?').run(id)
    db.prepare('DELETE FROM account_links WHERE email=?').run(email)
    if (id && !preview.retained) {
      // Retain a non-login identity for page ownership and revision history.
      db.prepare(`UPDATE accounts SET name='Former editor',email=?,password='',bio='',url='',avatar='',adminLanguage='en',disabled=1,
        recoveryRequested=NULL WHERE id=?`).run('erased-'+randomUUID()+'@example.invalid',id)
      db.prepare('DELETE FROM account_links WHERE userId=?').run(id)
    }
    db.prepare('DELETE FROM privacy_requests WHERE email=? OR accountId=?').run(email,id)
  }

  return async function privacy(req:Request,res:Response,send:Send,body:Body) {
    const path = req.url.split('?')[0]
    const read = ['GET','HEAD'].includes(req.method)
    const publicLink = path==='/api/privacy/verify'
    if (read && publicLink) {
      res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
      return send(200,verificationPage,'text/html; charset=utf-8')
    }
    let input:Input={}
    if (!read) {
      check(req.method==='POST','Use POST for this action.',405)
      const origin=requestOrigin(req)
      check(req.headers.origin===origin && req.headers['x-plinth']==='editor','Use the same-origin request form.',403)
      const raw = await body(req,4096)
      try {input=JSON.parse(raw.toString())} catch {check(false,'Invalid JSON.')}
      check(input && typeof input==='object' && !Array.isArray(input),'Expected a JSON object.')
      if (publicLink) return send(200,verify(input))
    }
    check(accounts && store,'Privacy services unavailable.',503)
    const actor = accounts.current(req)
    if (!accounts.requireUser(req,res,actor)) return
    requirePermission(actor,'admin')
    check(!actor.application && (!actor.local || process.env.PLINTH_PASSWORD),'Sign in as an administrator to manage privacy requests.',403)
    db.prepare('DELETE FROM privacy_requests WHERE expires<=?').run(Date.now())
    if (path==='/api/privacy') {
      if (read) return send(200,{mailEnabled:!!mail,requests:db.prepare('SELECT id,email,action,created,expires,verified FROM privacy_requests ORDER BY created DESC').all()})
      return send(201,await request(input.email,input.action,input.delivery))
    }
    const route = /^\/api\/privacy\/([\w-]+)\/(preview|export|erase|cancel)$/.exec(path)
    check(route && read===(route[2]==='preview'),'Privacy route not found.',404)
    const [,id,action] = route
    if (action==='cancel') {
      db.prepare('DELETE FROM privacy_requests WHERE id=?').run(id)
      return send(200,{cancelled:true})
    }
    db.exec('BEGIN IMMEDIATE')
    let result
    try {
      const row = select(db,'SELECT * FROM privacy_requests WHERE id=? AND expires>?',requestColumns).get(id,Date.now())
      check(row,'Request expired or no longer available.',410)
      check(row.verified,'The requester must confirm the link first.',409)
      const {data,preview} = personalData(row,actor)
      if (read) result=preview
      else {
        check(action===row.action && input.confirm===true && input.stamp===preview.stamp,
          'Confirm a current preview for this action. Refresh if the records changed.',409)
        if (action==='export') {
          db.prepare('DELETE FROM privacy_requests WHERE id=?').run(id)
          result={format:'plinth-personal-data',version:1,created:new Date().toISOString(),...data}
        } else {
          erase(row,preview)
          result={erased:true,profileChanged:preview.account && !preview.retained,retained:preview.retained,counts:preview.counts}
        }
      }
      db.exec('COMMIT')
    } catch (error) {db.exec('ROLLBACK');throw error}
    if (action==='erase' && 'profileChanged' in result && result.profileChanged) store.refresh(false)
    if (action==='export') res.setHeader('Content-Disposition','attachment; filename="plinth-personal-data.json"')
    send(200,result)
  }
}
