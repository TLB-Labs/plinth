import type {DB,User,Entry,Site,Block,Input,Request,Response,Send,Body} from '../types.ts'
import type {Mail} from '../admin/mail.ts'
import {select,type Row} from '../sqlite.ts'
import {record} from '../input.ts'
import {requestOrigin} from '../api/request-origin.ts'
import { randomUUID } from 'node:crypto'
import { can, requirePermission } from '../admin/accounts.ts'
import { walkBlocks } from '../../public/site/content.ts'

type Presence={userId:string;pageId:string;blockId:string|null;expires:number;color:number;cursor?:{version:number;start:number;end:number}}
type Directory={
  current:(req:Request)=>User|null|undefined
  requireUser:(req:Request,res:Response,user:User|null|undefined)=>boolean
  byId:(id:string)=>User|null|undefined
  listAuthors:()=>User[]
}
type Drafts={editing:(id:string)=>{page?:Entry;version:number};published:()=>{site:Site}|null|undefined}
const noteColumns={id:'text',pageId:'text',blockId:'text?',parentId:'text?',authorId:'text',text:'text',created:'text',edited:'text?',resolved:'number'} as const
type Note=Row<typeof noteColumns>
export type PublicNote=Omit<Note,'authorId'> & {
  name:string;mine:boolean;canDelete:boolean;unread:boolean;start:number|null;quote:string|null
  reactions:{emoji:string;count:number;mine:boolean}[]
  mentions:{userId:string;start:number;length:number;mine:boolean}[]
}

function check(ok:unknown,message:string,status=400):asserts ok {
  if (!ok) throw Object.assign(new Error(message),{status})
}
function text(value:unknown) {
  check(typeof value==='string' && value.trim() && value.length<=2000 && !value.includes('\0'),'Enter a note of up to 2,000 characters.')
  return value.trim()
}
function findBlock(page:Entry,id:unknown) {
  let found:Block|undefined
  walkBlocks(page,block=>{if (block.id===id) found=block})
  return found
}
const eligible=(person:User|null|undefined,page:Entry):person is User=>can(person,page.type==='template'?'admin':'edit',page)

export function createCollaboration(db:DB,accounts:Directory,store:Drafts,mail?:Mail|null) {
  db.exec(`CREATE TABLE IF NOT EXISTS editorial_notes (
      id TEXT PRIMARY KEY, pageId TEXT NOT NULL, blockId TEXT, parentId TEXT, authorId TEXT NOT NULL,
      text TEXT NOT NULL, created TEXT NOT NULL, edited TEXT, resolved INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS notes_by_page ON editorial_notes(pageId,created);
    CREATE TABLE IF NOT EXISTS note_reactions (
      noteId TEXT NOT NULL REFERENCES editorial_notes(id) ON DELETE CASCADE,
      userId TEXT NOT NULL, emoji TEXT NOT NULL, PRIMARY KEY(noteId,userId,emoji)
    );
    CREATE TABLE IF NOT EXISTS note_mentions (
      noteId TEXT NOT NULL REFERENCES editorial_notes(id) ON DELETE CASCADE,
      userId TEXT NOT NULL, start INTEGER NOT NULL, length INTEGER NOT NULL, PRIMARY KEY(noteId,userId)
    );
    CREATE TABLE IF NOT EXISTS note_reads (
      noteId TEXT NOT NULL REFERENCES editorial_notes(id) ON DELETE CASCADE,
      userId TEXT NOT NULL, PRIMARY KEY(noteId,userId)
    );
    CREATE TABLE IF NOT EXISTS note_anchors (
      noteId TEXT PRIMARY KEY REFERENCES editorial_notes(id) ON DELETE CASCADE,
      start INTEGER NOT NULL, quote TEXT NOT NULL
    );`)
  const lookup = select(db,'SELECT * FROM editorial_notes WHERE id=? AND pageId=?',noteColumns)
  const insert = db.prepare('INSERT INTO editorial_notes (id,pageId,blockId,parentId,authorId,text,created) VALUES (?,?,?,?,?,?,?)')
  const unread = "n.authorId!='' AND n.authorId!=? AND r.noteId IS NULL"
  const counts=select(db,`SELECT count(*) FILTER (WHERE n.parentId IS NULL AND n.resolved=0) AS open,
    count(*) FILTER (WHERE ${unread}) AS unread, count(*) FILTER (WHERE ${unread} AND m.noteId IS NOT NULL) AS mentions
    FROM editorial_notes n LEFT JOIN note_reads r ON n.id=r.noteId AND r.userId=?
    LEFT JOIN note_mentions m ON n.id=m.noteId AND m.userId=? WHERE n.pageId=?`,{open:'number',unread:'number',mentions:'number'})
  const pageNotes=select(db,`SELECT n.*,(${unread}) AS unread,a.start,a.quote FROM editorial_notes n
    LEFT JOIN note_reads r ON n.id=r.noteId AND r.userId=? LEFT JOIN note_anchors a ON n.id=a.noteId
    WHERE n.pageId=? ORDER BY n.created,n.rowid`,{...noteColumns,unread:'number',start:'number?',quote:'text?'})
  const mentions=select(db,`SELECT m.* FROM note_mentions m JOIN editorial_notes n ON m.noteId=n.id WHERE n.pageId=? ORDER BY m.start`,{noteId:'text',userId:'text',start:'number',length:'number'})
  const readNote=db.prepare(`INSERT OR IGNORE INTO note_reads (noteId,userId)
    SELECT id,? FROM editorial_notes WHERE pageId=? AND id=? AND edited IS ? AND authorId!=? AND authorId!=''`)
  const reactions=select(db,`SELECT r.noteId,r.emoji,count(*) AS count,max(r.userId=?) AS mine
    FROM note_reactions r JOIN editorial_notes n ON r.noteId=n.id WHERE n.pageId=? GROUP BY r.noteId,r.emoji`,{noteId:'text',emoji:'text',count:'number',mine:'number'})
  const presence = new Map<string,Presence>()
  let nextColor=0
  function participants(page:Entry,user:User,input:Input,version:number) {
    const now = Date.now()
    for (const [key,item] of presence) if (item.expires<=now) presence.delete(key)
    const key = user.id+':'+input.clientId
    const block = input.selected?findBlock(page,input.selected):undefined
    const marker:Presence={userId:user.id,pageId:page.id,blockId:block?.id || null,expires:now+45000,
      color:presence.get(key)?.color ?? nextColor++%6}
    const cursor=input.cursor
    // Only share offsets for the saved version both clients have in common.
    if(record(cursor) && cursor.version===version && block && ['heading','paragraph'].includes(block.type) &&
      !block.bindings?.text && typeof block.text==='string' && typeof cursor.start==='number' && typeof cursor.end==='number' && Number.isInteger(cursor.start) && Number.isInteger(cursor.end) &&
      cursor.start>=0 && cursor.end>=cursor.start && cursor.end<=block.text.length) {
      marker.cursor={version,start:cursor.start,end:cursor.end}
    }
    presence.set(key,marker)
    const others = []
    for (const [id,item] of presence) {
      if (key===id || item.pageId!==page.id) continue
      const person = accounts.byId(item.userId)
      if (!eligible(person,page)) continue
      others.push({name:person.name,blockId:item.blockId,ownTab:item.userId===user.id,color:item.color,
        cursor:item.cursor?.version===version?item.cursor:undefined})
    }
    return others
  }
  function list(page:Entry,user:User) {
    const byId = new Map<string,PublicNote>()
    const names = new Map<string,string>()
    for (const {authorId,unread,...note} of pageNotes.all(user.id,user.id,page.id)) {
      const name=names.get(authorId) || accounts.byId(authorId)?.name || 'Former editor'
      names.set(authorId,name)
      const mine=authorId===user.id
      byId.set(note.id,{...note,name,mine,canDelete:mine || can(user,'review'),reactions:[],mentions:[],unread:!!unread})
    }
    for (const {noteId,emoji,count,mine} of reactions.all(user.id,page.id)) {
      byId.get(noteId)?.reactions.push({emoji,count,mine:!!mine})
    }
    for (const {noteId,userId,start,length} of mentions.all(page.id)) {
      if (eligible(accounts.byId(userId),page)) byId.get(noteId)?.mentions.push({userId,start,length,mine:userId===user.id})
    }
    return [...byId.values()]
  }
  const notified=new Map<string,number>()
  function notify(page:Entry,user:User,id:string,recipients:Set<string>) {
    if (!mail || !store.published()?.site.settings?.notifyNotes || page.trashedAt) return
    const now=Date.now()
    for (const [key,until] of notified) if (until<=now) notified.delete(key)
    for (const target of recipients) {
      const person=accounts.byId(target)
      if (!eligible(person,page) || !person.email || person.local || person.id===user.id || notified.has(person.id) || notified.size>=30) continue
      notified.set(person.id,now+300000)
      const section=page.type==='template'?'template':'page'
      void mail.send('note',person.email,'/admin?'+section+'='+page.id+'&note='+id)
    }
  }
  function saveNote(page:Entry,user:User,input:Input,previous?:Note) {
    const editing=input.action==='edit', replying=input.action==='reply'
    const blockId=previous ? previous.blockId : input.blockId ?? null
    check(blockId===null || typeof blockId==='string','Save this block before adding a note.',409)
    const block=blockId?findBlock(page,blockId):undefined
    check(previous || blockId===null || block,'Save this block before adding a note.',409)
    if (replying) check(previous && !previous.parentId && !previous.resolved,'Reply to an open note.',409)
    if (editing) {
      check(previous && previous.authorId===user.id,'Only the writer can edit a note.',403)
      check(input.previous===previous.text && (input.previousEdit??null)===previous.edited,'The note has changed. Reopen it to see the latest text.',409)
    }
    check(typeof input.text==='string','Enter a note of up to 2,000 characters.')
    const content=text(input.text)
    const targets=new Map<string,{start:number;length:number}>()
    const tags=input.mentions ?? []
    check(Array.isArray(tags) && tags.length<=10,'Mention up to 10 people.')
    const indent=input.text.length-input.text.trimStart().length
    for (const tag of tags) {
      check(record(tag) && typeof tag.userId==='string','Choose another person who can edit this page.',403)
      const target=accounts.byId(tag.userId)
      check(eligible(target,page) && !target.local && target.id===tag.userId && target.id!==user.id,
        'Choose another person who can edit this page.',403)
      check(typeof tag.start==='number','Choose each mention from the list once.')
      const start=tag.start-indent, length=target.name.length+1
      check(Number.isInteger(tag.start) && start>=0 && content.slice(start,start+length)==='@'+target.name &&
        (!start || /\s/.test(content[start-1])) && !targets.has(target.id) &&
        ![...targets.values()].some(mark=>start<mark.start+mark.length && mark.start<start+length),'Choose each mention from the list once.')
      targets.set(target.id,{start,length})
    }
    let selection:{start:number;quote:string}|undefined
    const anchor=input.anchor
    if (anchor) {
      check(record(anchor) && !previous && typeof block?.text==='string' && typeof anchor.quote==='string' && anchor.quote.trim() &&
        anchor.quote.length<=280 && typeof anchor.start==='number' && Number.isInteger(anchor.start) && anchor.start>=0 &&
        block.text.slice(anchor.start,anchor.start+anchor.quote.length)===anchor.quote,
        'The selected text changed. Save the block and select the text again.',409)
      selection={start:anchor.start,quote:anchor.quote}
    }
    const id=editing && previous?previous.id:randomUUID()
    const recipients=new Set(targets.keys())
    if (!previous && page.authorId) recipients.add(page.authorId)
    db.exec('BEGIN IMMEDIATE')
    try {
      if (editing) {
        for (const {userId} of select(db,'SELECT userId FROM note_mentions WHERE noteId=?',{userId:'text'}).all(id)) recipients.delete(userId)
        db.prepare('DELETE FROM note_mentions WHERE noteId=?').run(id)
        db.prepare('DELETE FROM note_reads WHERE noteId=?').run(id)
        const stamp=Math.max(Date.now(),previous?.edited?Date.parse(previous.edited)+1:0)
        db.prepare('UPDATE editorial_notes SET text=?,edited=? WHERE id=?').run(content,new Date(stamp).toISOString(),id)
      } else insert.run(id,page.id,blockId,replying && previous?previous.id:null,user.id,content,new Date().toISOString())
      if (selection) db.prepare('INSERT INTO note_anchors VALUES (?,?,?)').run(id,selection.start,selection.quote)
      for (const [target,{start,length}] of targets) db.prepare('INSERT INTO note_mentions VALUES (?,?,?,?)').run(id,target,start,length)
      db.exec('COMMIT')
    } catch (error) {db.exec('ROLLBACK');throw error}
    notify(page,user,id,recipients)
  }
  function write(page:Entry,user:User,input:Input) {
    const {action,id,emoji} = input
    if (action==='add') return saveNote(page,user,input)
    if (action==='read') {
      check(Array.isArray(input.items) && input.items.length<=200 && input.items.every(item=>typeof item?.id==='string' &&
        (item.edited===null || typeof item.edited==='string')),'Choose notes to mark as read.')
      for (const item of input.items) readNote.run(user.id,page.id,item.id,item.edited,user.id)
      return
    }
    const note = typeof id==='string' && lookup.get(id,page.id)
    check(typeof id==='string' && note,'Note not found.',404)
    if (action==='reply' || action==='edit') return saveNote(page,user,input,note)
    if (action==='delete') {
      check(note.authorId===user.id || can(user,'review'),'Only the writer or an editor can remove a note.',403)
      check(!db.prepare('SELECT 1 FROM editorial_notes WHERE parentId=?').get(id),'Resolve this conversation or remove its replies first.',409)
      db.prepare('DELETE FROM editorial_notes WHERE id=?').run(id)
    } else if (action==='resolve' || action==='reopen') {
      check(!note.parentId,'Choose a conversation, not a reply.')
      db.prepare('UPDATE editorial_notes SET resolved=? WHERE id=?').run(Number(action==='resolve'),id)
    } else if (action==='react') {
      check(typeof emoji==='string' && ['👍','❤️','👀'].includes(emoji),'Choose a supported reaction.')
      const removed = db.prepare('DELETE FROM note_reactions WHERE noteId=? AND userId=? AND emoji=?').run(id,user.id,emoji)
      if (!removed.changes) db.prepare('INSERT INTO note_reactions VALUES (?,?,?)').run(id,user.id,emoji)
    } else check(false,'Unknown note action.')
  }
  async function handle(req:Request,res:Response,path:string,send:Send,body:Body) {
    if (path!=='/api/collaboration') return false
    check(req.method==='POST','Method not allowed.',405)
    check(req.headers.origin===requestOrigin(req) && req.headers['x-plinth']==='editor',
      'Only same-origin editor requests are allowed.',403)
    const raw = await body(req,24*1024)
    let input:Input
    try { input=JSON.parse(raw.toString()) } catch { check(false,'Invalid JSON.') }
    check(typeof input?.pageId==='string' && typeof input.clientId==='string' && /^[\w-]{1,100}$/.test(input.clientId),'Invalid editor session.')
    const actor = accounts.current(req)
    if (!accounts.requireUser(req,res,actor) || !actor) return true
    check(!actor.application,'Sign in to collaborate in the editor.',403)
    check(input.actorId===actor.id,'Your account has changed. Sign in again to continue.',403)
    if(input.action==='leave') {
      presence.delete(actor.id+':'+input.clientId)
      send(200,{})
      return true
    }
    const {page,version} = store.editing(input.pageId)
    check(page,'Save this page before adding notes.',404)
    requirePermission(actor,page.type==='template'?'admin':'edit',page)
    if(input.action==='presence') {
      send(200,{version,pageId:page.id,people:participants(page,actor,input,version)})
      return true
    }
    if (input.action!=='ping') write(page,actor,input)
    const detail=input.notes || input.action!=='ping'
    const candidates=detail && accounts.listAuthors().filter(person=>person.id!==actor.id && eligible(person,page))
      .map(({id,name})=>({id,name}))
    send(200,{version,pageId:page.id,people:participants(page,actor,input,version),...counts.get(actor.id,actor.id,actor.id,actor.id,page.id),
      candidates:detail?candidates:undefined,notes:detail ? list(page,actor) : undefined})
    return true
  }
  return {handle}
}
