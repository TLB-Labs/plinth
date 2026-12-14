import type {Entry,Site,Term} from '../../types/content.ts'
import type {EditorState,User,Author} from '../../types/admin.ts'
import {escape as esc} from '../site/render.ts'
import {relink} from '../site/content.ts'
import {childPaths,childNotice} from './entry-address.ts'
import {t as tr} from '../admin/admin-i18n.ts'
import {assigned} from './taxonomies.ts'
import {flag,input,modal,select} from '../admin/manage-ui.ts'

type Group={slug:string,name:string,terms:Term[],types?:string[]}
type Preferences={size:number,columns:string[]}
type ListContext=Pick<EditorState,'user'|'site'|'authors'>
const reviewer=(user:Pick<Author,'role'>)=>['administrator','editor'].includes(user.role || '')
const canDiscuss=(p:Entry)=>['page','post'].includes(p.type)
const supports=(group:Group,p:Entry)=>group.types?group.types.includes(p.type):p.type!=='page'
const defaults=['image','status','author','updated']

export function selectableEntry(site:Pick<Site,'settings'>,user:Pick<User,'id'|'role'|'disabled'>,p:Entry) {
  if(!p.slug || site.settings?.postsPageId===p.id || user.disabled) return false
  if(reviewer(user)) return true
  if(p.type!=='post' || p.authorId!==user.id) return false
  return user.role==='author' || (user.role==='contributor' && p.draft===true && !p.trashedAt &&
    !p.publishAt && (!p.visibility || p.visibility==='public'))
}

export function listGroups(site:Pick<Site,'taxonomies'|'categories'|'tags'>,type?:string):Group[] {
  const core=type==='page'?[]:[{slug:'categories',name:tr('Categories'),terms:site.categories || []},
    {slug:'tags',name:tr('Tags'),terms:site.tags || []}]
  return core.concat((site.taxonomies || []).filter(t=>!type || t.types.includes(type)))
}

const storageKey=(user:Pick<User,'id'>,type?:string)=>'plinth:entry-list:'+user.id+':'+(type || ':all')
export function listPreferences(user:Pick<User,'id'>,type?:string):Preferences {
  let data:Partial<Preferences>|undefined
  try {data=JSON.parse(localStorage.getItem(storageKey(user,type)) || '{}')} catch {}
  return {size:data?.size && Number.isInteger(data.size) && data.size>=1 && data.size<=100?data.size:20,
    columns:Array.isArray(data?.columns)?data.columns.filter(key=>typeof key==='string'):defaults}
}

export function screenOptions({user,site}:Pick<ListContext,'site'|'user'>,type:string,prefs:Preferences,apply:(next:Preferences)=>void) {
  const columns=[['image',tr('Featured image')],['status',tr('Status')],['author',tr('Author')],['updated',tr('Date')],
    ...listGroups(site,type).map(t=>['term:'+t.slug,t.name])]
  modal(tr('Screen options'),input('size',tr('Entries per page'),prefs.size,'type="number" required min="1" max="100"')+
    '<fieldset class="list-columns"><legend>'+esc(tr('Show columns'))+'</legend>'+
    columns.map(([key,name])=>flag(key,name,prefs.columns.includes(key))).join('')+
    '</fieldset><small>'+esc(tr('Saved for this account and list in this browser. The title and actions always stay visible.'))+'</small>',
    tr('Apply'),values=>{
      const next={size:Number(values.size),columns:columns.filter(([key])=>values[key]).map(([key])=>key)}
      try {localStorage.setItem(storageKey(user,type),JSON.stringify(next))} catch {}
      apply(next)
    })
}

function selected({site,user}:ListContext,ids:Iterable<string>) {
  const wanted=new Set(ids)
  const pages=site.pages.filter(p=>wanted.has(p.id))
  if(!pages.length || pages.length!==wanted.size || pages.some(p=>p.trashedAt || !selectableEntry(site,user,p))) {
    throw Error('Choose active entries you can edit. The homepage and posts index must stay available.')
  }
  return pages
}

function eligibleAuthor(author:Author|undefined,pages:Entry[]) {
  return author && !author.disabled && (reviewer(author) ||
    (['author','contributor'].includes(author.role || '') && pages.every(p=>p.type==='post')))
}

export function bulkChanges(current:ListContext,ids:Iterable<string>,values:Record<string,string>) {
  const {site,user,authors}=current
  const targets=selected(current,ids)
  const {workflow,authorId,comments,sticky}=values
  if(workflow && (!['draft','pending','ready'].includes(workflow) || workflow==='ready' && user.role==='contributor')) {
    throw Error('Choose an available workflow status.')
  }
  if(comments && (!['open','closed','default'].includes(comments) || !targets.some(canDiscuss))) throw Error('Choose a supported comment setting.')
  if(sticky && (!['pin','unpin'].includes(sticky) || !reviewer(user) || !targets.some(p=>p.type==='post'))) throw Error('Only editors can pin posts in bulk.')
  const author=authors.find(a=>a.id===authorId)
  if(authorId && (!reviewer(user) || !eligibleAuthor(author,targets))) throw Error('Choose an active author for these entries.')
  const groups=listGroups(site)
  const operations=[]
  for(const [key,action] of Object.entries(values)) if(key.startsWith('term:') && action) {
    const [,name,slug]=key.split(':')
    const group=groups.find(t=>t.slug===name)
    if(!['add','remove'].includes(action) || !group?.terms.some(t=>t.slug===slug) || !targets.some(p=>supports(group,p))) {
      throw Error('Choose existing terms attached to these content types.')
    }
    operations.push({group,slug,action})
  }
  const updates=new Map<string,Entry>()
  for(const original of targets) {
    const p={...original}
    if(workflow) {
      p.draft=workflow!=='ready'
      p.pending=workflow==='pending'
    }
    if(authorId) {
      if(author?.role==='contributor' && (!p.draft || p.publishAt || p.visibility && p.visibility!=='public')) {
        throw Error('A contributor can only be assigned public, unscheduled draft posts.')
      }
      p.authorId=authorId
    }
    if(comments && canDiscuss(p)) {
      if(comments==='default') delete p.comments
      else p.comments=comments==='open'
    }
    if(sticky && p.type==='post') p.sticky=sticky==='pin'
    for(const {group,slug,action} of operations) {
      if(!supports(group,p)) continue
      const terms=assigned(p,group.slug)
      if((action==='add')===terms.includes(slug)) continue
      const changed=action==='add'?[...terms,slug]:terms.filter(t=>t!==slug)
      if(group.types) p.terms={...p.terms,[group.slug]:changed}
      else if(group.slug==='categories' || group.slug==='tags') p[group.slug]=changed
    }
    if((['authorId','draft','pending','comments','sticky','categories', 'tags','terms'] as const).some(key=>p[key]!==original[key])) updates.set(p.id,p)
  }
  if(!updates.size) throw Error(tr('Choose at least one change that applies to the selected entries.'))
  let next={...site,pages:site.pages.map(p=>updates.get(p.id)||p)}
  // Only ownership and category changes can affect a permalink here.
  if(reviewer(user) && ((authorId && site.settings?.permalink?.includes(':author')) ||
      (operations.some(op=>op.group.slug==='categories') && site.settings?.permalink?.includes(':category')))) {
    next=structuredClone(next)
    relink(next,site)
  }
  return {next,count:updates.size}
}

export function bulkEdit(current:ListContext,ids:Iterable<string>,commit:(site:Site,options:{message:string})=>Promise<void>) {
  const {site,user,authors}=current
  const pages=selected(current,ids)
  const review=reviewer(user)
  const choose=(key:string,label:string,values:string[][])=>select(key,label,'',[['',tr('No change')],...values])
  const statuses=[['draft',tr('Draft')],['pending',tr('In review')]]
  if(user.role!=='contributor') statuses.push(['ready',tr('Ready for publication')])
  const options=choose('workflow',tr('Status'),statuses)+
    (review?choose('authorId',tr('Author'),authors.filter(a=>eligibleAuthor(a,pages)).map(a=>[a.id,a.name])):'')+
    (pages.some(canDiscuss)?choose('comments',tr('Comments · posts and pages'),[['open',tr('Allow')],['closed',tr('Close')],['default',tr('Site default')]]):'')+
    (review && pages.some(p=>p.type==='post')?choose('sticky',tr('Sticky posts'),[['pin',tr('Pin to top')],['unpin',tr('Unpin')]]):'')
  const groups=listGroups(site).filter(t=>t.terms.length && pages.some(p=>supports(t,p)))
  const terms=groups.map(t=>{
    const applicable=pages.filter(p=>supports(t,p))
    const counts=new Map<string,number>()
    for(const p of applicable) for(const slug of assigned(p,t.slug)) counts.set(slug,(counts.get(slug)||0)+1)
    return '<details class="list-terms"><summary>'+esc(t.name)+' · '+esc(tr('{count} eligible',{count:applicable.length}))+'</summary><div>'+
      t.terms.map(term=>choose('term:'+t.slug+':'+term.slug,term.name+' ('+(counts.get(term.slug)||0)+'/'+applicable.length+')',
        [['add',tr('Add')],['remove',tr('Remove')]])).join('')+'</div></details>'
  }).join('')
  const selection='<details class="list-terms"><summary>'+esc(tr('Selected entries ({count})',{count:pages.length}))+'</summary><ul>'+
    pages.map(p=>'<li>'+esc(p.title)+'</li>').join('')+'</ul></details>'
  const paths=childNotice(childPaths(site,new Set(pages.map(p=>p.id))))
  modal(tr('Bulk edit'),selection+'<div class="list-properties">'+options+'</div>'+terms+(paths?'<p>'+esc(paths)+'</p>':'')+
    '<small>'+esc(tr('Only selected settings and terms change. Saving updates the draft and keeps existing schedules and visibility. Publish separately.'))+'</small>',
    tr('Save to draft'),async values=>{
      const {next,count}=bulkChanges(current,ids,values)
      await commit(next,{message:tr(count===1?'{count} entry updated in the draft':'{count} entries updated in the draft',{count})})
    },{wide:true})
}
