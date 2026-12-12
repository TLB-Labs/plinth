import type {CurrentUser} from '../admin/accounts.ts'
import type {Request,Send,Body,DB,Accounts,Discussion,User,Input} from '../types.ts'
import {select,type Row,type Schema} from '../sqlite.ts'
import {commentColumns} from '../content/discussion.ts'
import { createHash } from 'node:crypto'
import { can, requirePermission } from '../admin/accounts.ts'
import { check } from '../content/content-store.ts'

type Options={db:DB;accounts:Accounts;discussion:Discussion;pagination:(params:URLSearchParams,total:number)=>{page:number;perPage:number;total:number;pages:number}}
const reviewColumns={...commentColumns,trackback:'text?'} as const
const memberColumns={id:'text',name:'text',email:'text',bio:'text',url:'text',avatar:'text',role:'role',owner:'number',disabled:'number'} as const
const commentFields='id,pageId,parentId,name,text,created,status,erased,trackback,pingback'
const memberFields='id,name,email,bio,url,avatar,role,owner,disabled'
const commentStates=['pending','approved','spam','trash']
const memberRoles=['administrator','editor','author','contributor','subscriber']
const method=(ok:unknown)=>check(ok,'Method not allowed.',405)
const found=<T>(item:T|undefined|null)=>{check(item,'Resource not found.',404);return item}

// Comments and accounts change independently of the site draft, including in
// People and Comments. Fingerprint only the fields visible to this client.
function versioned<T extends object>(item:T) {
  return {...item,revision:createHash('sha256').update(JSON.stringify(item)).digest('base64url')}
}
function validate(input:Input,fields:string[],item?:{revision:string}) {
  for (const key of Object.keys(input)) check(fields.includes(key) || (item && key==='revision'),'Unexpected field: '+key)
  if (!item) return
  check(typeof input.revision==='string','Include the current revision from context=edit.')
  check(input.revision===item.revision,'The record changed. Read the edit context again.',409)
}
function member(row:Row<typeof memberColumns>|User) {
  const {id,name,email,bio,url,avatar,role,owner,disabled}=row
  return versioned({id,name,email,bio,url,avatar,role,owner:!!owner,disabled:!!disabled})
}

export function createCommunity({db,accounts,discussion,pagination}:Options) {
  const version=()=>select(db,'SELECT version FROM site WHERE id=1',{version:'number'}).one().version
  function collection<S extends Schema>(columns:S,fields:string,source:string,order:string,args:(string|number|null)[],params:URLSearchParams,format:(rows:Row<S>[])=>unknown[]) {
    const {total}=select(db,'SELECT count(*) AS total FROM '+source,{total:'number'}).one(...args)
    const nav=pagination(params,total)
    const rows=select(db,'SELECT '+fields+' FROM '+source+' ORDER BY '+order+' LIMIT ? OFFSET ?',columns)
      .all(...args,nav.perPage,(nav.page-1)*nav.perPage)
    return {items:format(rows),...nav}
  }
  function comment(id:string) {
    const row=found(select(db,'SELECT '+commentFields+' FROM comments WHERE id=?',reviewColumns).get(id))
    return versioned(discussion.reviewRows([row])[0])
  }
  function comments(req:Request,send:Send,actor:User,parts:string[],params:URLSearchParams,input?:Input) {
    requirePermission(actor,'review')
    const [id,action]=parts
    check(parts.length<=2 && (!action || ['reply','restore'].includes(action)),'Resource not found.',404)
    if (!input) {
      method(!action)
      if (id) return send(200,{item:comment(id)})
      const status=params.get('status') || 'all'
      check(status==='all' || commentStates.includes(status),'Choose a comment status.')
      const search=(params.get('search') || '').trim()
      const pageId=params.get('pageId')
      return send(200,collection(reviewColumns,commentFields,
        "comments WHERE (?='all' OR status=?) AND (? IS NULL OR pageId=?) AND (instr(lower(name),lower(?)) OR instr(lower(text),lower(?)))",
        'created DESC,id',[status,status,pageId,pageId,search,search],params,rows=>discussion.reviewRows(rows).map(versioned)))
    }
    method(id && (action ? req.method==='POST' : ['PATCH','DELETE'].includes(req.method)))
    const item=comment(id)
    const moderate=(values:Input)=>discussion.moderate(actor,values,req)
    if (action==='reply') {
      validate(input,['text'],item)
      const reply=moderate({action:'reply',id,text:input.text})
      check('id' in reply,'Expected a reply.',500)
      return send(201,{item:comment(reply.id)})
    }
    if (action==='restore') {
      validate(input,[],item)
      check(item.status==='trash','Only trashed comments can be restored.',409)
      moderate({action:'pending',ids:[id]})
    } else if (req.method==='DELETE') {
      validate(input,['force'],item)
      check(!('force' in input) || typeof input.force==='boolean','Use a boolean for force.')
      moderate({action:input.force?'delete':'trash',ids:[id]})
      if (input.force) return send(200,{item:{id,deleted:true}})
    } else {
      validate(input,['text','status'],item)
      check(('text' in input)!==('status' in input),'Change either text or status.')
      check(item.status!=='trash','Restore this comment before editing.',409)
      if ('text' in input) moderate({action:'edit',id,text:input.text})
      else {
        check(typeof input.status==='string' && commentStates.includes(input.status),'Choose a comment status.')
        moderate({action:input.status,ids:[id]})
      }
    }
    return send(200,{item:comment(id)})
  }
  function account(id:string) {
    return member(found(select(db,"SELECT "+memberFields+" FROM accounts WHERE id=? AND password!=''",memberColumns).get(id)))
  }
  async function users(req:Request,send:Send,actor:CurrentUser,parts:string[],params:URLSearchParams,input?:Input) {
    const [id,action]=parts
    check(!actor.local,'Create an owner account in People first.',403)
    check(parts.length<=2 && (!action || action==='removal'),'Resource not found.',404)
    if (id==='me') {
      check(!action,'Resource not found.',404)
      if (!input) return send(200,{item:member(actor)})
      method(req.method==='PATCH')
      const fields=['name','bio','url','avatar']
      validate(input,fields,member(actor))
      check(fields.some(key=>key in input) && fields.every(key=>!(key in input) || typeof input[key]==='string'),
        'Supply one or more public profile fields as text.')
      return send(200,{item:member(found(accounts.updateProfile(actor,{name:actor.name,...input})))})
    }
    if (!input && !can(actor,'admin')) {
      requirePermission(actor,'site')
      check(!action && !params.has('role') && !params.has('status'),'Administrator access required.',403)
      const search=(params.get('search') || '').trim().toLowerCase()
      const authors=accounts.listAuthors().map(({id,name})=>({id,name}))
      if (id) return send(200,{item:found(authors.find(a=>a.id===id)),version:version()})
      const rows=authors.filter(a=>a.name.toLowerCase().includes(search))
      const nav=pagination(params,rows.length)
      return send(200,{items:rows.slice((nav.page-1)*nav.perPage,nav.page*nav.perPage),...nav,version:version()})
    }
    requirePermission(actor,'admin')
    if (!id && !input) {
      const role=params.get('role'), status=params.get('status') || 'all'
      check(!role || memberRoles.includes(role),'Choose a valid role.')
      check(['all','active','disabled'].includes(status),'Choose a valid account status.')
      const disabled=status==='all'?null:Number(status==='disabled')
      const search=(params.get('search') || '').trim()
      const list=collection(memberColumns,memberFields,
        "accounts WHERE password!='' AND (? IS NULL OR role=?) AND (? IS NULL OR disabled=?) AND (instr(lower(name),lower(?)) OR instr(email,lower(?)))",
        'owner DESC,name COLLATE NOCASE,id',[role,role,disabled,disabled,search,search],params,rows=>rows.map(member))
      return send(200,{...list,version:version()})
    }
    if (!id) {
      method(req.method==='POST')
      check(input,'Missing invitation.')
      validate(input,['name','email','role','delivery'])
      check(input.delivery==='email','Request email delivery explicitly. Use People for a private handoff.')
      check(input.role!=='administrator','Manage administrators in People.',403)
      const result=await accounts.inviteUser(actor,input,false)
      check('sent' in result,'Expected email delivery.',500)
      return send(202,{item:{sent:result.sent,expires:result.expires}})
    }
    const item=account(id)
    if (!input && !action) return send(200,{item,version:version()})
    check(!item.owner && item.role!=='administrator' && item.id!==actor.id,'Manage administrators in People.',403)
    if (action) {
      method(!input)
      const {count,authors,version}=accounts.removeUser(actor,id)
      return send(200,{item,count,authors,version})
    }
    check(input,'Missing account changes.')
    if (req.method==='DELETE') {
      validate(input,['confirm','version','reassignTo'],item)
      const {reassigned,version}=accounts.removeUser(actor,id,input)
      return send(200,{item:{id,deleted:true,reassigned},version})
    }
    method(req.method==='PATCH')
    validate(input,['role','disabled'],item)
    check(('role' in input)!==('disabled' in input),'Change either role or disabled.')
    check(!('disabled' in input) || typeof input.disabled==='boolean','Use a boolean for disabled.')
    check(input.role!=='administrator','Manage administrators in People.',403)
    accounts.changeAccess(actor,{users:[item],action:'role' in input?'role':input.disabled?'disable':'enable',role:input.role})
    return send(200,{item:account(id),version:version()})
  }
  return async function community(req:Request,send:Send,body:Body,user:CurrentUser,resource:string,parts:string[],params:URLSearchParams) {
    let input:Input|undefined
    if (!['GET','HEAD'].includes(req.method)) {
      const raw=await body(req,32*1024)
      try {input=JSON.parse(raw.toString())} catch {check(false,'Send a JSON object.')}
      check(input && typeof input==='object' && !Array.isArray(input),'Send a JSON object.')
      const current=accounts.current(req)
      check(current && current.id===user.id && current.role===user.role,'Sign in again to continue.',401)
      user=current
    }
    return resource==='comments'?comments(req,send,user,parts,params,input):users(req,send,user,parts,params,input)
  }
}
