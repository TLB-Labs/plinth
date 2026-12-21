import type {Site,Entry} from '../../types/content.ts'
import type {EditorState,PublishedPage} from '../../types/admin.ts'
import {t,setAdminLanguage,adminLanguage} from './admin-i18n.ts'
import {thumbnail} from '../editor/editor-images.ts'
import {draftPayload} from '../editor/changes.ts'
import {assigned,taxonomyFor} from '../content/taxonomies.ts'
import {bulkChanges,bulkEdit,listGroups,listPreferences,screenOptions,selectableEntry} from '../content/entry-list.ts'
import {termBranch} from '../site/content.ts'
import {api,authorLabel,entryDialog,revisionDialog} from '../content/entry.ts'
import {entryWarnings,publicationPayload,reviewPlaceholder,reviewPublication} from '../content/publication-review.ts'
import {addressError,childNotice,childPaths,pageParents} from '../content/entry-address.ts'
import {escape as esc,mediaURL,coverImage} from '../site/render.ts'
import {copy} from '../blocks/model.ts'
import {dateLabel,permalink,relink,nextSlug,status,pageDate} from '../site/content.ts'
import {icon,action,link,heading,empty,option,modal,notify,include,required,formValues,confirmDiscard,warnBeforeUnload} from './manage-ui.ts'
import {account} from './account-request.ts'
import {renderPeople} from './accounts.ts'
import {activityPanel,mountDashboard} from './dashboard.ts'

const route=location.pathname.split('/').at(-1)!
const params=new URLSearchParams(location.search)
const root=required(document,'#content')
window.addEventListener('beforeunload',warnBeforeUnload)
const {user:actor}=await account()
if(!actor) throw Error(t('Sign in again to continue.'))
const user=actor
setAdminLanguage(user.adminLanguage)
const admin=user.role==='administrator'
const review=admin || user.role==='editor'
const upload=review || user.role==='author'
const write=user.role!=='subscriber'
type Draft=EditorState & {view?:undefined,cover?:undefined}
type Summary=Pick<EditorState,'user'|'version'|'hasRelease'|'canNetwork'|'canPrivacy'|'canTrackback'|'comments'|'formCount'> & {
  view:'entries'|'navigation'
  cover?:string
  site:Pick<Site,'name'|'types'|'tags'|'categories'|'taxonomies'|'settings'> & {pages:Omit<Entry,'children'>[]}
  authors?:EditorState['authors']
  releases?:EditorState['releases']
  publishedPages?:PublishedPage[]
}
type Compact=Omit<Summary,'site'|'authors'|'releases'> & Pick<EditorState,'site'|'authors'|'releases'>
let current:Draft|Compact,site:Site,publication:Map<string,PublishedPage>
const siteRequest=['people','comments','network','media','tools'].includes(route)?'site?view=navigation':
  ['dashboard','library','pages','posts','entries'].includes(route)?'site?view=entries':'site'
let type=route==='posts'?'post':route==='pages'?'page':params.get('type') || ''
let filter=params.get('status')||'All', query='', category='', term='', author='', order='recent', pageNum=1
const checked=new Set<string>()
let prefs:ReturnType<typeof listPreferences>
const logoName=user.name.split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase()
type NavItem=[string]|[string,string,string,boolean]
const menu:NavItem[]=[
  ['dashboard','Dashboard','layout-dashboard',write],
  ['Content'],
  ['posts','Posts','newspaper',write],
  ['pages','Pages','files',review],
  ['media','Media','image',upload],
  ['comments','Comments','messages-square',review],
  ['terms','Categories & tags','tags',review],
  ['Design'],
  ['design','Appearance','palette',admin],
  ['templates','Site templates','layout-template',admin],
  ['navigation','Navigation','menu',admin],
  ['plugins','Plugins','blocks',admin],
  ['updates','Updates','refresh-cw',admin],
  ['Manage'],
  ['people',admin?'People':'My profile','users',true],
  ['tools','Tools','wrench',admin],
  ['settings','Settings','settings',admin]
]
const editorLink=(p:Entry)=>'/admin?page='+p.id
const getPage=(id:string)=>site.pages.find(p=>p.id===id)
function getAuthor(id?:string) {
  const person=current.authors.find(a=>a.id===id)
  return person?authorLabel(person):id==='local'?t('Site owner'):t('Former author')
}
const published=(p:Entry)=>publication.get(p.id)
const typeName=(type:string)=>type==='page'?t('Page'):type==='post'?t('Post'):site.types?.find(item=>item.slug===type)?.singular || t('Entry')
const title=(type:string)=>type==='page'?t('Pages'):type==='post'?t('Posts'):site.types?.find(item=>item.slug===type)?.name || t('Entries')
const displayDate=(date?:string,withTime?:boolean)=>dateLabel({settings:{...site.settings,language:adminLanguage()==='en'?'en-GB':adminLanguage()}},date,withTime)
const visible=()=>site.pages.filter(p=>!p.trashedAt)
const safe=<A extends unknown[]>(fn:(...args:A)=>unknown)=>async(...args:A)=>{try{return await fn(...args)}catch(err){notify(err,true)}}
const pageLabel=(p:Entry)=>{
  const label=status(p)
  if(label!=='Ready') return label
  const live=published(p)
  if(!live) return 'Ready'
  return live.updatedAt===p.updatedAt ? 'Published' : 'Changes'
}
const badge=(p:Entry)=>{
  const state=pageLabel(p)
  return '<span class="m-badge" data-state="'+state+'">'+esc(t(state))+'</span>'
}
function renderShell() {
  required(document,'.skip').textContent=t('Skip to content')
  required(document,'#sections').setAttribute('aria-label',t('Dashboard'))
  required(document,'.backdrop').setAttribute('aria-label',t('Hide sidebar'))
  let nav='',group=''
  const entries=menu.map<NavItem>(item=>item.length===1?[t(item[0])]:[item[0],t(item[1]),item[2],item[3]])
  if(current?.canNetwork) entries.push(['network',t('Network'),'network',true])
  if(review) entries.splice(4,0,...(site.types||[]).map<NavItem>(t=>['entries?type='+t.slug,t.name,'layers',true]))
  for (const [url,label,symbol,enabled] of entries) {
    if(!label) {group='<div class="nav-title">'+esc(url)+'</div>';continue}
    if(!enabled || !symbol) continue
    nav+=group
    group=''
    const active=url===route || url==='entries?type='+type
    const count=url==='comments'?current?.comments?.pending:0
    nav+='<a href="/admin/'+url+'" '+(active?'aria-current="page"':'')+'>'+icon(symbol,18)+'<span>'+esc(label)+'</span>'+(count?'<b>'+count+'</b>':'')+'</a>'
  }
  required(document,'#sections').innerHTML=nav
  required(document,'#profile').innerHTML='<a href="/admin/people#profile"><b>'+(mediaURL(user.avatar)?'<img src="'+user.avatar+'" alt="">':esc(logoName))+'</b><span><strong>'+esc(user.local?t('Local administrator'):user.name)+'</strong>'+esc(t(user.role[0].toUpperCase()+user.role.slice(1)))+'</span></a>'+
    (user.local?'':action('logout',t('Sign out'),'log-out','icon-only flat'))
  const label=route==='entries'?title(type):route==='library'?t('All content'):entries.find(([path])=>path===route)?.[1]
  document.title=(label||t('Dashboard'))+' — Plinth'
  required(document,'#workspace-header').innerHTML=action('sidebar',t('Menu'),'menu','icon-only flat side-open')+
    '<div class="m-site">'+icon('panels-top-left',18)+'<strong>'+esc(site.name)+'</strong></div>'+
    (current?.hasRelease?'<a target="_blank" class="mb flat live-link" href="/">'+esc(t('View site'))+' '+icon('arrow-up-right',15)+'</a>':'')+
    (write?link('/admin',t('Open builder'),'pencil-ruler','open-builder'):'')
}

async function refresh() {
  const state:Draft|Summary=write?await api<Draft|Summary>(siteRequest):{
    view:'navigation' as const,site:{name:'Plinth',pages:[]},version:0,user,hasRelease:false,canPrivacy:false,canNetwork:false
  }
  // Compact views never pass through commit. loadDraft retrieves full trees before editing.
  current=state.view?{...state,authors:state.authors || [],releases:state.releases || [],
    site:{...state.site,theme:'',plugins:[],pages:state.site.pages.map(p=>({...p,children:[]}))}}:state
  site=current.site
  publication=new Map(current.publishedPages?.map(row=>[row.id,row]))
  renderShell()
}
// Lists omit block trees. Load the exact revision before opening a writing action.
async function loadDraft() {
  if(!current.view) return
  const draft=await api('site')
  if(draft.version!==current.version || draft.user.id!==user.id || draft.user.role!==user.role) throw Error(t('The draft changed. Reload this page before editing.'))
  current=draft
  site=current.site
}
async function commit(next:Site,{message=t('Draft saved'),publish=false,pageId,stay=true}:{message?:string,publish?:boolean,pageId?:string,stay?:boolean}={}) {
  if(current.view) throw Error(t('The draft changed. Reload this page before editing.'))
  await api(publish?'publish':'draft',{...draftPayload(current.site,next),version:current.version,pageId})
  checked.clear()
  await refresh()
  if(stay) await draw()
  if(message) notify(message)
}
function overview() {
  include('dashboard')
  const pages=visible()
  const recent=[...pages].sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||'')).slice(0,6)
  const drafts=pages.filter(p=>p.draft && !p.pending)
  const pending=pages.filter(p=>p.pending)
  const scheduled=pages.filter(p=>pageLabel(p)==='Scheduled')
  const home=site.pages.find(p=>!p.slug)
  const cover=home?.children?.find(b=>!b.hidden && coverImage(b,home))
  const preview=current.cover || home && cover && coverImage(cover,home) || home?.featuredImage
  const stat=(label:string,n:number,url:string,symbol:string)=>'<a class="m-stat" href="'+url+'">'+icon(symbol,19)+'<strong>'+n+'</strong><span>'+esc(t(label))+'</span></a>'
  const release=current.releases[0]
  const sitePanel=home?`<section class="m-summary m-card" data-panel="site">
    <div class="m-cover">${preview?'<img alt="" src="'+esc(thumbnail(preview,480))+'">':icon('panels-top-left',42)}</div>
    <div class="m-info">
      <div class="m-row"><span class="m-dot ${current.hasRelease?'live':''}"></span>${esc(t(current.hasRelease?'Published':'Working draft'))}</div>
      <h2>${esc(site.name)}</h2><p>${esc(release?t('Last published {date}',{date:displayDate(release.created,true)}):t('Preview the home page before your first release.'))}</p>
      <div class="m-row">${link(editorLink(home),t('Edit home page'),'pencil','primary')}${review?action('publish',t('Publish site'),'globe'):''}</div>
    </div></section>`:''
  const count=current.formCount
  root.innerHTML=heading(t('Dashboard'),action('dashboard-options',t('Screen options'),'columns-3')+action('new:post',t('New post'),'plus','primary'))+
    (count && count>=90?'<a class="m-card m-queue" href="/admin/plugins?responses=PlinthForms">'+icon('inbox')+
      esc(t(count>=100?'Plinth Forms inbox full · 100 of 100 responses':'Plinth Forms inbox almost full · {count} of 100 responses',{count}))+icon('chevron-right',14)+'</a>':'')+
    '<div class="dashboard-panels m-stack">'+sitePanel+
    '<section class="m-stats m-card" data-panel="counts">'+stat('Posts',pages.filter(p=>p.type==='post').length,'/admin/posts','newspaper')+
    (review?stat('Pages',pages.filter(p=>p.type==='page').length,'/admin/pages','files'):'')+
    stat('Drafts',drafts.length,'/admin/library?status=Draft','file-pen-line')+
    (review?stat('Pending comments',current.comments?.pending||0,'/admin/comments','messages-square'):'')+'</section>'+
    '<section class="m-card" data-panel="recent"><div class="m-panel-header"><h2>'+esc(t('Recently edited'))+'</h2>'+link('/admin/library',t('All content'),'arrow-right','flat')+'</div>'+
    (recent.map(p=>'<a class="m-recent" href="'+editorLink(p)+'">'+icon(p.type==='post'?'newspaper':'file',18)+'<span><strong>'+esc(p.title)+'</strong><small>'+esc(typeName(p.type))+' · '+esc(displayDate(p.updatedAt,true))+'</small></span>'+badge(p)+'</a>').join('')||
     empty(t('No entries yet'),t('Create your first post to start writing.'),action('new:post',t('New post'),'plus')))+
    '</section><section class="m-card" data-panel="publishing"><div class="m-panel-header"><h2>'+esc(t('Publishing'))+'</h2></div>'+
    '<a class="m-queue" href="/admin/library?status=In%20review">'+icon('inbox')+esc(t('In review'))+' <strong>'+pending.length+'</strong>'+icon('chevron-right',14)+'</a>'+
    '<a class="m-queue" href="/admin/library?status=Scheduled">'+icon('calendar-days')+esc(t('Scheduled'))+' <strong>'+scheduled.length+'</strong>'+icon('chevron-right',14)+'</a>'+
    '<a class="m-queue" href="/admin/library?status=Trash">'+icon('trash-2')+esc(t('Trash'))+' <strong>'+site.pages.filter(p=>p.trashedAt).length+'</strong>'+icon('chevron-right',14)+'</a></section>'+
    '<section class="m-card" data-panel="quick"><div class="m-panel-header"><h2>'+esc(t('Quick draft'))+'</h2></div><form id="quick-draft" class="m-form"><input placeholder="'+esc(t('Post title'))+'" aria-label="'+esc(t('Post title'))+'" name="title" maxlength="300" required><textarea aria-label="'+esc(t('Start writing'))+'" rows="4" placeholder="'+esc(t('Start writing'))+'…" name="body"></textarea><button class="mb">'+esc(t('Save draft'))+'</button></form></section>'+
    activityPanel({site,user},displayDate)+'</div>'
  mountDashboard(root,user)
  const quick=required<HTMLFormElement>(document,'#quick-draft')
  quick.onsubmit=safe(async (e:SubmitEvent)=>{
    e.preventDefault()
    const {blankEntry}=await import('../content/entry.ts')
    const values=formValues(quick)
    await loadDraft()
    const next=structuredClone(site)
    const p=blankEntry(next,'post',values.title.trim(),user.id)
    p.children.find(b=>b.name==='Article')!.children!.at(-1)!.text=values.body
    next.pages.push(p)
    await commit(next)
  })
}
function listScreen() {
  include('entry-list')
  prefs ||= listPreferences(user,type)
  const rows=site.pages.filter(p=>!type || p.type===type)
  const groups=site.taxonomies?.filter(t=>t.terms.length && (!type || t.types.includes(type)))
  const label=type?title(type):t('All content')
  const options=['All','Published','Ready','Changes','Draft','In review','Scheduled','Private','Protected','Trash']
  const totals=new Map<string,number>()
  for(const p of rows) {
    const label=pageLabel(p)
    totals.set(label,(totals.get(label) || 0)+1)
  }
  const counts=(state:string)=>state==='All'?rows.length-(totals.get('Trash')||0):totals.get(state)||0
  const pageType=type || 'post'
  const create=pageType==='post'?t('New post'):pageType==='page'?t('New page'):t('New {type}',{type:typeName(pageType)})
  const search=!type?t('Search all content…'):type==='page'?t('Search pages…'):type==='post'?t('Search posts…'):t('Search {type}…',{type:label})
  root.innerHTML=heading(label,action('screen-options',t('Screen options'),'columns-3')+action('new:'+pageType,create,'plus','primary'))+
    '<div class="m-filters">'+options.filter(state=>state==='All' || counts(state) || filter===state).map(state=>
      '<button data-do="filter:'+state+'" aria-pressed="'+(state===filter)+'">'+esc(t(state))+' <span>'+counts(state)+'</span></button>').join('')+'</div>'+
    '<section class="m-card m-list"><div class="m-toolbar"><label class="m-search">'+icon('search')+
    '<input type="search" placeholder="'+esc(search)+'" aria-label="'+esc(t('Search entries'))+'" value="'+esc(query)+'"></label>'+
    (type!=='page' && site.categories?.length?'<select id="by-category" aria-label="'+esc(t('Category'))+'">'+option('',t('All categories'),category)+site.categories.map(c=>option(c.slug,c.name,category)).join('')+'</select>':'')+
    (groups?.length?'<select id="by-term" aria-label="'+esc(t('Custom term'))+'">'+option('',t('All terms'),term)+groups.map(t=>'<optgroup label="'+esc(t.name)+'">'+t.terms.map(c=>option(t.slug+':'+c.slug,c.name,term)).join('')+'</optgroup>').join('')+'</select>':'')+
    (current.authors.length>1 && review?'<select id="by-author" aria-label="'+esc(t('Author'))+'">'+option('',t('All authors'),author)+current.authors.map(a=>option(a.id,authorLabel(a),author)).join('')+'</select>':'')+
    '<select id="sort" aria-label="'+esc(t('Sort entries'))+'">'+[['recent','Last edited'],['oldest','Oldest first'],['title','Title A–Z'],['date','Publish date']].map(([k,name])=>option(k,t(name),order)).join('')+'</select></div>'+
    '<div id="results"></div></section>'
  const reset=()=>{pageNum=1;checked.clear();results(rows)}
  const searchBox=required<HTMLInputElement>(root,'.m-search input')
  searchBox.oninput=()=>{query=searchBox.value;reset()}
  const sort=required<HTMLSelectElement>(root,'#sort')
  sort.onchange=()=>{order=sort.value;reset()}
  const byAuthor=root.querySelector<HTMLSelectElement>('#by-author'),byCategory=root.querySelector<HTMLSelectElement>('#by-category')
  if(byAuthor) byAuthor.onchange=()=>{author=byAuthor.value;reset()}
  if(byCategory) byCategory.onchange=()=>{category=byCategory.value;reset()}
  const byTerm=root.querySelector<HTMLSelectElement>('#by-term')
  if(byTerm) byTerm.onchange=()=>{term=byTerm.value;reset()}
  results(rows)
}
function results(all:Entry[]) {
  const [group,slug]=term.split(':')
  const matching=term && termBranch(taxonomyFor(site,group)?.terms,slug)
  const filtered=all.filter(p=>(filter==='All'?!p.trashedAt:pageLabel(p)===filter) &&
    (!matching || p.terms?.[group]?.some(t=>matching.has(t))) &&
    (!category || p.categories?.includes(category)) && (!author || p.authorId===author) &&
    [p.title,p.slug,p.excerpt,p.description,...(p.tags||[])].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  filtered.sort((a,b)=>{
    if(order==='oldest') return (a.createdAt || '').localeCompare(b.createdAt || '')
    if(order==='title') return a.title.localeCompare(b.title,adminLanguage())
    if(order==='date') return pageDate(b).localeCompare(pageDate(a))
    return (b.updatedAt||'').localeCompare(a.updatedAt||'')
  })
  const pageSize=prefs.size
  const count=Math.ceil(filtered.length/pageSize) || 1
  pageNum=Math.min(pageNum,count)
  const rows=filtered.slice((pageNum-1)*pageSize,pageNum*pageSize)
  const trash=filter==='Trash'
  const container=required(document,'#results')
  const selectable=rows.filter(p=>selectableEntry(site,user,p))
  const selectAll='<input aria-label="'+esc(t('Select all on page'))+'" type="checkbox" id="select-page" '+(!selectable.length?'disabled':'')+'>'
  const toolbar='<div class="m-bulk m-row" hidden><strong role="status"></strong>'+
    (trash?action('bulk:restore',t('Restore'),'archive-restore')+(review?action('bulk:purge',t('Delete permanently'),'trash-2','red'):''):
      action('bulk:edit',t('Bulk edit'),'sliders-horizontal')+(review?action('bulk:ready',t('Mark ready'),'check'):'')+
      action('bulk:draft',t('Move to draft'),'file-pen-line')+action('bulk:trash',t('Trash'),'trash-2','red'))+
    action('bulk:clear',t('Clear selection'),'x','icon-only flat')+'</div>'
  const columns:[string,string,(entry:Entry)=>string][]=[['status',t('Status'),badge],['author',t('Author'),p=>esc(getAuthor(p.authorId))],
    ['updated',t(trash?'Trashed':filter==='Scheduled'?'Scheduled':'Updated'),p=>esc(pageLabel(p)==='Scheduled'?
      displayDate(p.publishAt,true)+' '+(site.settings?.timezone || 'UTC'):displayDate(p.trashedAt || p.updatedAt))]]
  for(const group of listGroups(site,type)) {
    const key='term:'+group.slug
    if(!prefs.columns.includes(key)) continue
    const names=new Map(group.terms.map(t=>[t.slug,t.name]))
    columns.push([key,group.name,p=>esc(assigned(p,group.slug).map(slug=>names.get(slug) || slug).join(', ') || '—')])
  }
  const visibleColumns=columns.filter(([key])=>prefs.columns.includes(key))
  const row=(p:Entry)=>`<tr><td>${selectableEntry(site,user,p)?'<input aria-label="'+esc(t('Select {title}',{title:p.title}))+'" type="checkbox" data-check="'+p.id+'">':''}</td>
    <td><div class="m-title">${prefs.columns.includes('image') && p.featuredImage?'<img loading="lazy" src="'+esc(thumbnail(p.featuredImage))+'" alt="">':''}<span>
      ${trash?'<strong>'+esc(p.title)+'</strong>':'<a href="'+editorLink(p)+'">'+esc(p.title)+'</a>'}
      <small>${esc(permalink(site,p))}</small></span></div></td>
    ${visibleColumns.map(([,label,render])=>'<td class="list-meta" data-label="'+esc(label)+'">'+render(p)+'</td>').join('')}
    <td><div class="m-row m-end">${trash?action('restore:'+p.id,t('Restore'),'archive-restore','flat'):
      action('edit:'+p.id,t('Quick edit {title}',{title:p.title}),'sliders-horizontal','icon-only flat')+action('more:'+p.id,t('More actions for {title}',{title:p.title}),'ellipsis','icon-only flat')}</div></td></tr>`
  container.innerHTML=rows.length?toolbar+'<div class="m-table"><table><thead><tr><th>'+selectAll+'</th><th>'+esc(t('Title'))+'</th>'+
    visibleColumns.map(([,label])=>'<th class="list-meta">'+esc(label)+'</th>').join('')+'<th scope="col">'+esc(t('Actions'))+'</th></tr></thead><tbody>'+rows.map(row).join('')+'</tbody></table></div>'+
    '<div class="m-row m-pages"><span>'+esc(t(filtered.length===1?'{count} entry':'{count} entries',{count:filtered.length}))+'</span><span>'+esc(t('Page {page} of {total}',{page:pageNum,total:count}))+'</span><button class="mb icon-only" aria-label="'+esc(t('Previous page'))+'" data-do="prev" '+(pageNum===1?'disabled':'')+'>'+icon('chevron-left')+'</button><button class="mb icon-only" aria-label="'+esc(t('Next page'))+'" data-do="next" '+(pageNum===count?'disabled':'')+'>'+icon('chevron-right')+'</button></div>':
    empty(t('No entries found'),t('Try another search or filter.'),query || category || term || author || filter!=='All'?action('clear',t('Clear filters')):action('new:'+(type||'post'),t('Create entry'),'plus'))
  if(!rows.length) return
  const allBox=required<HTMLInputElement>(container,'#select-page'), bar=required(container,'.m-bulk')
  function selection() {
    let count=0
    for(const box of container.querySelectorAll<HTMLInputElement>('[data-check]')) {
      box.checked=checked.has(box.dataset.check!)
      if(box.checked) count++
    }
    allBox.checked=count>0 && count===selectable.length
    allBox.indeterminate=count>0 && count<selectable.length
    bar.hidden=!checked.size
    bar.querySelector('strong')!.textContent=t('{count} selected',{count:checked.size})
  }
  container.onchange=e=>{
    if(!(e.target instanceof HTMLInputElement)) return
    const ids=e.target===allBox?selectable.map(p=>p.id):[e.target.dataset.check!]
    for(const id of ids) if(e.target.checked) checked.add(id);else checked.delete(id)
    selection()
  }
  selection()
}
function more(p:Entry) {
  const dialog=document.createElement('dialog')
  dialog.className='m-dialog m-menu'
  dialog.setAttribute('aria-label',t('Actions for {title}',{title:p.title}))
  const live=published(p)
  dialog.innerHTML='<div class="m-row"><strong>'+esc(p.title)+'</strong>'+action('dismiss',t('Close'),'x','icon-only flat')+'</div>'+
    link(editorLink(p),t('Edit in builder'),'pencil-ruler','flat')+action('edit:'+p.id,t('Entry settings'),'sliders-horizontal','flat')+
    '<a class="mb flat" target="_blank" rel="noopener noreferrer" href="/admin/preview?entry='+encodeURIComponent(p.id)+'">'+icon('eye')+esc(t('Preview draft'))+'</a>'+
    (live && (!live.publishAt || Date.parse(live.publishAt)<=Date.now())?link(live.url,t('View live'),'arrow-up-right','flat'):'')+
    action('history:'+p.id,t('Revisions'),'history','flat')+action('duplicate:'+p.id,t('Duplicate as draft'),'copy','flat')+
    (upload && current.hasRelease?action('publish-one:'+p.id,t((p.publishAt && Date.parse(p.publishAt)>Date.now())?'Schedule publication':'Publish now'),'send','flat'):'')+
    (live && p.slug && upload?action('unpublish:'+p.id,t('Unpublish'),'eye-off','flat'):'')+
    (p.slug?action('trash:'+p.id,t('Move to Trash'),'trash-2','flat red'):'')
  document.body.append(dialog)
  dialog.onclose=()=>dialog.remove()
  dialog.showModal()
}
function updateRows(mode:string,ids:string[]) {
  if(mode==='edit') return bulkEdit(current,ids,commit)
  if(mode==='clear') {checked.clear();return listScreen()}
  if(mode==='ready' || mode==='draft') {
    const {next}=bulkChanges(current,ids,{workflow:mode})
    const save=()=>commit(next,{message:t('Entries updated in the draft')})
    const warning=mode==='draft' && childNotice(childPaths(next,new Set(ids)))
    if(warning) return modal(t('Move to draft'),'<p>'+esc(warning)+'</p>',t('Move to draft'),save)
    return save()
  }
  const next=structuredClone(site)
  const selected=new Set(ids)
  const targets=next.pages.filter(p=>selected.has(p.id) && selectableEntry(site,user,p))
  if(!targets.length || targets.length!==selected.size) throw Error('Select editable entries outside the homepage and posts index.')
  for(const p of targets) {
    if(mode==='restore') delete p.trashedAt
    if(mode==='trash') p.trashedAt=new Date().toISOString()
  }
  if(mode==='purge') {
    const children=site.pages.filter(p=>p.parentId && selected.has(p.parentId) && !selected.has(p.id))
    if(children.length) return moveChildren(children,selected)
    next.pages=next.pages.filter(p=>!targets.includes(p))
    return modal(t('Delete permanently?'),'<p>'+esc(t('This removes the selected entries from the draft. Earlier releases are kept.'))+'</p><ul>'+
      targets.map(p=>'<li>'+esc(p.title+' · '+permalink(site,p))+'</li>').join('')+'</ul>',t('Delete permanently'),()=>commit(next,{message:t('Removed from draft')}),{danger:true})
  }
  const save=()=>commit(next,{message:t(mode==='trash'?'Moved to Trash. Publish the site to update live URLs.':mode==='restore'?'Restored from Trash':'Entries updated')})
  if(mode==='trash') return modal(t('Move to Trash?'),'<p>'+esc(t('You can restore these entries later. Published URLs stay available until the next site release.'))+'</p><p>'+esc(childNotice(childPaths(next,selected)))+'</p>',t('Move to Trash'),save,{danger:true})
  return save()
}
function moveChildren(children:Entry[],removing:Set<string>) {
  const fields=children.map((p,i)=>'<label>'+esc(p.title+' · '+permalink(site,p))+
    '<select required name="move-'+i+'"><option value="">'+esc(t('Choose a new parent'))+'</option>'+option('/',t('Top level'))+
    pageParents(site,p).filter(row=>!removing.has(row.id)).map(row=>option(row.id,row.title+' · '+permalink(site,row))).join('')+'</select></label>').join('')
  const indices=new Map(children.map((p,i)=>[p.id,i]))
  function preview(values:Record<string,string>) {
    const moved:Entry[]=[]
    const pages=site.pages.map(p=>{
      const i=indices.get(p.id)
      if(i===undefined) return p
      const target=values['move-'+i]
      if(!target) return p
      const page={...p,parentId:target==='/'?'':target}
      moved.push(page)
      return page
    })
    return {next:{...site,pages},moved}
  }
  const dialog=modal(t('Move child pages first'),'<p>'+esc(t('Choose where to move each child. Then return to Trash to delete the parent.'))+'</p>'+fields+
    '<div data-paths role="status"></div>',t('Move child pages'),async values=>{
    const {next,moved}=preview(values)
    for(const page of moved) {
      const issue=addressError(next,page)
      if(issue) throw Error(issue)
    }
    const draft=structuredClone(next)
    relink(draft,site)
    await commit(draft,{message:t('Child pages moved. The parent is still in Trash.')})
  },{wide:true})
  dialog.onchange=()=>{
    const {next,moved}=preview(formValues(required<HTMLFormElement>(dialog,'form')))
    const paths=moved.map(p=>permalink(next,p)).concat(childPaths(next,new Set(moved.map(p=>p.id))))
    required(dialog,'[data-paths]').textContent=paths.join(', ')
  }
}
async function publish(id?:string,off=false) {
  if(id) {
    const next=structuredClone(site)
    const p=next.pages.find(row=>row.id===id)
    if(!p) return
    p.draft=off
    p.pending=false
    const scheduled=!off && status(p)==='Scheduled'
    const verb=off?'Unpublish':scheduled?'Schedule':'Publish'
    const question=off?'Unpublish {title}?':scheduled?'Schedule {title}?':'Publish {title}?'
    const detail=scheduled?t('This entry will go live on {date}.',{date:displayDate(p.publishAt,true)+' '+(site.settings?.timezone || 'UTC')}):t('Only this entry changes on the live site.')
    const warnings=review?await entryWarnings(current.version,user.id,p):''
    return modal(t(question,{title:p.title}),'<p>'+esc(detail)+'</p>'+warnings,t(verb),
      ()=>commit(next,{message:t(off?'Entry unpublished':scheduled?'Publication scheduled':'Entry published'),publish:true,pageId:id}))
  }
  if(!review) return
  const dialog=modal(t('Publish site?'),reviewPlaceholder(),t('Publish site'),async()=>{
    if(!approval) throw Error(t('Checking site changes…'))
    try {
      await api('publish',publicationPayload(current.version,user.id,approval))
      await refreshAndDraw()
      notify(t('Site published'))
    } catch(error) {
      confirm.hidden=true
      throw error
    }
  })
  const confirm=required<HTMLButtonElement>(dialog,'footer button:last-child')
  confirm.disabled=true
  const approval=await reviewPublication(dialog,current.version,user.id)
  if(approval) confirm.disabled=false
}
async function refreshAndDraw() {
  await refresh()
  await draw()
}
async function draw() {
  switch(route) {
    case 'dashboard':return overview()
    case 'library':case 'pages':case 'posts':case 'entries':return listScreen()
    case 'updates':
      if(current.view) return
      return (await import('../extensions/updates.ts')).updateScreen(root,current,commit,refreshAndDraw)
    case 'templates':
      if(current.view) return
      return (await import('../design/template-screen.ts')).templatesScreen(root,current,commit)
    case 'network':include('network');return (await import('./network.ts')).mountNetwork(root)
    case 'people':include('accounts');return renderPeople(root,user,renderShell)
    case 'media':return (await import('../media/media.ts')).mountMedia(root,{readOnlyMetadata:!review})
    case 'comments':include('discussion');return (await import('./discussion.ts')).mountDiscussion(root,user,current.canTrackback)
    case 'tools': {
      include('transfer')
      include('privacy')
      include('health')
      root.innerHTML='<div id="transfer"></div><div id="privacy"></div><div id="retention"></div><div id="backups"></div>'
      await (await import('./transfer.ts')).mountTransfer(required(document,'#transfer'),refresh)
      await (await import('./privacy.ts')).mountPrivacy(required(document,'#privacy'),current.canPrivacy)
      const {mountRetention}=await import('./retention.ts')
      mountRetention(required(document,'#retention'))
      await (await import('./health.ts')).mountHealth(required(document,'#backups'))
      if(location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView()
      return
    }
    case 'terms':case 'settings':case 'design':case 'navigation':case 'plugins':
      if(current.view) return
      return (await import('./settings.ts')).settingsScreen(root,route,current,commit)
  }
}
document.addEventListener('click',safe(async (e:MouseEvent)=>{
  const button=e.target instanceof Element && e.target.closest<HTMLButtonElement>('[data-do]')
  if(!button) return
  const [command,key]=button.dataset.do!.split(':')
  button.closest<HTMLDialogElement>('.m-menu')?.close()
  if(current?.view==='entries' && ['new','edit','restore','trash','bulk','duplicate','history','publish-one','unpublish'].includes(command)) {
    button.disabled=true
    try {await loadDraft()} finally {button.disabled=false}
  }
  const p=getPage(key)
  switch(command) {
    case 'sidebar':document.body.classList.toggle('nav-open');break
    case 'logout':
      if(!confirmDiscard()) return
      await account('/logout',{})
      window.removeEventListener('beforeunload',warnBeforeUnload)
      location.href='/admin/login'
      break
    case 'new':case 'edit': {
      const result=await entryDialog(current,p?.type || key,p)
      if(!result) break
      await commit(result.site,{stay:!!p})
      if(!p) location.href='/admin?page='+result.id
      break
    }
    case 'more':if(p) more(p);break
    case 'screen-options':return screenOptions(current,type,prefs,options=>{
      prefs=options
      pageNum=1
      listScreen()
    })
    case 'prev':pageNum--;listScreen();break
    case 'next':pageNum++;listScreen();break
    case 'filter':filter=key;pageNum=1;checked.clear();listScreen();break
    case 'clear':query=category=author=term='';filter='All';pageNum=1;checked.clear();listScreen();break
    case 'bulk':return updateRows(key,[...checked])
    case 'restore':case 'trash':return updateRows(command,[key])
    case 'duplicate':{
      if(!p) return
      const duplicate=copy(p)
      const now=new Date().toISOString()
      Object.assign(duplicate,{title:p.title+' (copy)',slug:nextSlug(site,p.slug+'-copy'),draft:true,pending:false,publishAt:'',authorId:user.id,createdAt:now,updatedAt:now})
      delete duplicate.publishedAt
      await commit({...site,pages:[...site.pages,duplicate]},{message:t('Duplicated as a draft')})
      break
    }
    case 'history':if(p) return revisionDialog(site,p,previous=>{
      const next=structuredClone(site)
      next.pages[next.pages.findIndex(page=>page.id===p.id)]=previous
      relink(next,site)
      return commit(next,{message:t('Earlier revision restored to draft')})
    });break
    case 'publish':return publish()
    case 'publish-one':case 'unpublish':return publish(key,command==='unpublish')
  }
}))
document.addEventListener('keydown',e=>{
  if(e.key==='Escape') document.body.classList.remove('nav-open')
})
await safe(async()=>{await refresh();await draw()})()
