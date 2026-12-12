import type {DB,Discussion} from '../../types.ts'
import type {Snapshot} from './wp-rest-model.ts'
import {select} from '../../sqlite.ts'
export type CommentRow=ReturnType<typeof comments>['rows'][number]
import {discussionOn} from '../../../public/blocks/comment-blocks.ts'
import {dateFilter,ids,requireValue,values} from './wp-rest-query.ts'

// Use the public discussion tree, including the rule that a hidden ancestor
// hides the entire thread. Never select email, source URLs, account IDs or IPs.
export function comments(db:DB,discussion:Pick<Discussion,'visible'>,view:Snapshot,params:URLSearchParams,ref?:string|null,nav?:{size:number;offset:number;page?:number}|null) {
  const post=ids(params,'post')
  const entries=post.length?post.map(id=>view.byID.get(id)).filter(row=>row!==undefined):view.entries
  const pages=entries.filter(r=>discussionOn(view.site,r.page)).map(r=>r.page.id)
  const args:(string|number)[]=[JSON.stringify(pages)]
  const filters=[]
  if(ref) {filters.push('w.external=?');args.push(Number(ref))}
  for(const key of ['parent','parent_exclude','include','exclude']) {
    const numbers=ids(params,key)
    if(!numbers.length) continue
    const column=key.startsWith('parent')?'coalesce(p.external,0)':'w.external'
    filters.push(column+(key.endsWith('exclude')?' NOT':'')+' IN (SELECT value FROM json_each(?))')
    args.push(JSON.stringify(numbers))
  }
  const search=params.get('search')?.trim()
  if(search) {
    filters.push('c.erased=0 AND instr(lower(c.text),lower(?))>0')
    args.push(search)
  }
  for(const key of ['after','before']) {
    const time=dateFilter(params,key)
    if(time!==undefined) {
      filters.push('c.created'+(key==='after'?'>':'<')+'?')
      args.push(new Date(time).toISOString())
    }
  }
  requireValue(!params.has('status') || ['approve','approved'].includes(params.get('status')||''),'Only approved comments are public.')
  const type=values(params,'type')
  const kind="CASE WHEN c.pingback THEN 'pingback' WHEN c.trackback IS NOT NULL THEN 'trackback' ELSE 'comment' END"
  if(type.length) {
    requireValue(type.every(t=>['comment','trackback','pingback'].includes(t)))
    filters.push(kind+' IN (SELECT value FROM json_each(?))')
    args.push(JSON.stringify(type))
  }
  const order=params.get('order')||'desc',by=params.get('orderby')||'date_gmt'
  const keys:Record<string,string>={date:'c.created',date_gmt:'c.created',id:'w.external',parent:'p.external'}
  requireValue(['asc','desc'].includes(order) && Object.hasOwn(keys,by),'Choose a valid order and orderby.')
  const from=` FROM visible v JOIN comments c ON c.id=v.id
    JOIN wordpress_ids w ON w.kind='comment' AND w.local=c.id
    LEFT JOIN wordpress_ids p ON p.kind='comment' AND p.local=c.parentId`+(filters.length?' WHERE '+filters.join(' AND '):'')
  const total=nav?.page?select(db,discussion.visible+' SELECT count(*) AS total'+from,{total:'number'}).one(...args).total:undefined
  const rows=select(db,discussion.visible+` SELECT w.external AS id,p.external AS parent,c.id AS anchor,
    c.pageId,c.name,c.text,c.created,c.erased,`+kind+' AS type'+from+' ORDER BY '+keys[by]+' '+order+',w.external '+order+' LIMIT ? OFFSET ?',
    {id:'number',parent:'number?',anchor:'text',pageId:'text',name:'text',text:'text',created:'text',erased:'number',type:'text'})
    .all(...args,nav?.size||1,nav?.offset||0)
  return {rows,total}
}
