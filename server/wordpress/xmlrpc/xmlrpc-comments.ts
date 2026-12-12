import type {DB,Discussion,User,Site,Input} from '../../types.ts'
import {select} from '../../sqlite.ts'
import {commentColumns} from '../../content/discussion.ts'
import {integer,type ExternalID,type LocalID} from './xmlrpc-codec.ts'
import {createHash} from 'node:crypto'
import {requirePermission} from '../../admin/accounts.ts'
import {check} from '../../content/content-store.ts'

export const commentMethods=['wp.getComments','wp.getComment','wp.getCommentCount','wp.getCommentStatusList',
  'wp.editComment','wp.deleteComment','wp.newComment']

type Options={db:DB;discussion:Pick<Discussion,'reviewRows'|'counts'|'moderate'>;user:User|null;live:Site;origin:string;method:string
  arg?:unknown;more?:unknown;number:ExternalID;identify:LocalID}
const columns={...commentColumns,isTrackback:'number'} as const
const states:Record<string,string>={hold:'pending',approve:'approved',spam:'spam',trash:'trash'}
const codes:Record<string,string>={pending:'hold',approved:'approve',spam:'spam',trash:'trash'}
const fields='id,pageId,parentId,name,text,created,status,erased,pingback,trackback IS NOT NULL AS isTrackback'
const revision=(row:object)=>createHash('sha256').update(JSON.stringify(row)).digest('base64url')
function validate(data:unknown,keys:string[]):asserts data is Input {
  check(data && typeof data==='object' && !Array.isArray(data) && !(data instanceof Date) && !Buffer.isBuffer(data) &&
    Object.keys(data).every(k=>keys.includes(k)),'Unsupported or missing comment fields.')
}
function state(status:unknown) {
  check(typeof status==='string' && Object.hasOwn(states,status),'Invalid comment status.')
  return states[status]
}

export function xmlrpcComments({db,discussion,user,live,origin,method,arg,more,number,identify}:Options) {
  requirePermission(user,'review')
  check(user.application && !user.local,'Use an application password.',403)
  check(commentMethods.includes(method),'Unknown comment method.',-32601)
  if(method==='wp.getCommentStatusList') return {hold:'Unapproved',approve:'Approved',spam:'Spam',trash:'Trash'}

  function id(kind:string,value:unknown) {
    const n=integer(value)
    const key=Number.isInteger(n) && n>0 && n<=2147483647 && identify(kind,n)
    check(key,kind==='post'?'Invalid post ID.':'Invalid comment ID.',404)
    return key
  }
  function comment(value:unknown) {
    const row=select(db,'SELECT '+fields+' FROM comments WHERE id=?',columns).get(id('comment',value))
    check(row,'Invalid comment ID.',404)
    return discussion.reviewRows([row],live)[0]
  }
  function describe(row:ReturnType<typeof comment>) {
    return {comment_id:String(number('comment',row.id)),parent:String(number('comment',row.parentId)),
      post_id:String(number('post',row.pageId)),post_title:row.title,date_created_gmt:new Date(row.created),
      status:codes[row.status],type:row.isTrackback?(row.pingback?'pingback':'trackback'):'comment',author:row.name,content:row.text,
      link:row.url && row.status==='approved' && !row.hiddenByParent?origin+row.url+'#comment-'+row.id:'',
      plinth_revision:revision(row)}
  }

  if(method==='wp.getComment') return describe(comment(arg))
  if(method==='wp.getCommentCount') {
    const {approved,pending,spam}=discussion.counts(id('post',arg))
    return {approved,awaiting_moderation:pending,spam,total_comments:approved+pending+spam}
  }
  if(method==='wp.getComments') {
    const filter=arg===undefined?{}:arg
    validate(filter,['status','post_id','post_type','number','offset'])
    const limit=integer(filter.number??10),offset=integer(filter.offset??0)
    check(Number.isInteger(limit) && limit>=1 && limit<=100 && Number.isInteger(offset) && offset>=0 && offset<=2147483647,
      'Choose an offset and a limit between 1 and 100.')
    const where=[],args=[]
    if(filter.status==='' || filter.status==='all' || filter.status===undefined) where.push("status IN ('approved','pending')")
    else if(filter.status!=='any') {where.push('status=?');args.push(state(filter.status))}
    if(filter.post_id!=='' && filter.post_id!==0 && filter.post_id!=='0' && filter.post_id!==undefined) {where.push('pageId=?');args.push(id('post',filter.post_id))}
    if(filter.post_type!==undefined && filter.post_type!=='') {
      check(typeof filter.post_type==='string' && ['post','page'].includes(filter.post_type),'Invalid post type.')
      where.push('pageId IN (SELECT value FROM json_each(?))')
      args.push(JSON.stringify(live.pages.filter(p=>p.type===filter.post_type).map(p=>p.id)))
    }
    const query='SELECT '+fields+' FROM comments'+(where.length?' WHERE '+where.join(' AND '):'')
    const rows=select(db,query+' ORDER BY created DESC,id DESC LIMIT ? OFFSET ?',columns).all(...args,limit,offset)
    return discussion.reviewRows(rows,live).map(describe)
  }

  const reply=method==='wp.newComment',remove=method==='wp.deleteComment'
  const data=remove && more===undefined?{}:more
  validate(data,remove?['plinth_revision']:reply?['content','comment_parent','plinth_revision']:['content','status','plinth_revision'])
  // Keep the revision check, optional content and status updates, and reply ID
  // assignment together. A bad second field cannot leave a partial edit.
  db.exec('BEGIN IMMEDIATE')
  try {
    const row=comment(reply?data.comment_parent:arg)
    check(data.plinth_revision===undefined || data.plinth_revision===revision(row),'This comment has changed. Read it again.',409)
    let result:boolean|number=true
    if(reply) {
      check(row.pageId===id('post',arg),'Choose a parent on this post.')
      check(row.canReply,'Choose a visible comment in an open discussion with room for a reply.',403)
      const added=discussion.moderate(user,{action:'reply',id:row.id,text:data.content})
      check('id' in added,'Expected a reply.',500)
      result=number('comment',added.id)
    } else {
      check(remove || 'content' in data || 'status' in data,'Supply content or a status.')
      if('content' in data) {
        check(row.status!=='trash','Restore this comment before editing.',409)
        discussion.moderate(user,{action:'edit',id:row.id,text:data.content})
      }
      if(remove || 'status' in data) discussion.moderate(user,{action:remove?'trash':state(data.status),ids:[row.id]})
    }
    db.exec('COMMIT')
    return result
  } catch (error) {db.exec('ROLLBACK');throw error}
}
