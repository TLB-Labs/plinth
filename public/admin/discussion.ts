import type {User,CommentCounts,TrackbackSources,TrackbackPreview} from '../../types/admin.ts'
import type {Labels} from './admin-i18n.ts'
import {required,errorMessage,modal as reviewDialog,notify,input,select} from './manage-ui.ts'
import {api} from '../content/entry.ts'
import { escape as esc, safeURL } from '../site/render.ts'
import { adminLanguage } from './admin-i18n.ts'
import { numberLabel } from '../site/i18n.ts'
import { t } from './community-i18n.ts'

const text=(key:string,values?:Labels)=>esc(t(key,values))

const labels = {all:'All',pending:'Pending',approved:'Approved',spam:'Spam',trash:'Trash'}
const actions = {approved:'Approve',pending:'Move to pending',spam:'Mark as spam',trash:'Move to Trash',delete:'Delete permanently'}
const button = (key:string,label:string,style='') => `<button type="button" data-comment-action="${key}" class="${style}">${text(label)}</button>`

type CommentRow={id:string,status:Exclude<keyof CommentCounts,'all'>,name:string,created:string,replyTo?:string,url?:string,title:string,
  hiddenByParent?:boolean,closed?:boolean,trackback?:string,pingback?:boolean,text:string,canReply?:boolean,erased?:boolean}
type CommentPage={comments:CommentRow[],privacy:boolean,counts:CommentCounts,page:number,pages:number,total:number,
  matching:string[],entries:{id:string,title:string}[]}
async function request<T=unknown>(route:string,data?:object):Promise<T> {
  const response = await fetch('/api/comments/'+route,data ? {
    method:'POST',headers:{'Content-Type':'application/json','X-Plinth':'editor'},body:JSON.stringify(data)
  } : {})
  const result = await response.json()
  if (!response.ok) throw Error(result.error)
  return result
}
function row(item:CommentRow) {
  const control = (key:keyof typeof actions)=>button(key+':'+item.id,actions[key],key==='delete'?'dc-danger':'')
  const trashed = item.status==='trash'
  return `<article>
    <input type="checkbox" value="${item.id}" aria-label="${text('Select comment by {name}',{name:item.name})}">
    <div class="dc-body">
      <div class="dc-line"><strong>${esc(item.name)}</strong>
        <span class="dc-tag dc-${item.status}">${text(labels[item.status])}</span>
        <time>${new Date(item.created).toLocaleString(adminLanguage(),{dateStyle:'medium',timeStyle:'short'})}</time>
      </div>
      <p class="dc-source">${item.replyTo?text('Reply to {name} on',{name:item.replyTo}):text('On')} ${item.url ? `<a href="${safeURL(item.url+(item.status==='approved' && !item.hiddenByParent?'#comment-'+item.id:''))}" target="_blank" rel="noopener">${esc(item.title)}</a>` : esc(item.title)}${item.hiddenByParent?' · '+text('Hidden by parent'):''}${item.closed?' · '+text('Comments closed'):''}</p>
      ${item.trackback?'<p class="dc-trackback"><strong>'+text(item.pingback?'Verified Pingback source':'Unverified Trackback source')+'</strong><bdi dir="ltr">'+esc(item.trackback)+'</bdi></p>':''}
      <p class="dc-text">${esc(item.text)}</p>
      <div class="dc-line dc-controls">
        ${item.status==='approved'?control('pending'):control('approved')}
        ${item.canReply ? button('reply:'+item.id,'Reply') : ''}
        ${!trashed && !item.erased ? button('edit:'+item.id,'Edit') : ''}
        ${!trashed && item.status!=='spam' ? control('spam') : ''}
        ${trashed ? control('delete') : control('trash')}
      </div>
    </div>
  </article>`
}
async function prepareTrackback() {
  const {peers,entries}=await api<TrackbackSources>('trackbacks')
  if(!entries.length) throw Error(t('Publish a public post or page first.'))
  reviewDialog(t('New Trackback'),
    select('pageId',t('Published entry'),undefined,entries.map(entry=>[entry.id,entry.title+' · '+entry.path]))+
    input('endpoint',t('Trackback URL'),'','type="url" required maxlength="2000" placeholder="https://…/trackback/"')+
    '<p class="dc-address">'+text('Approved sites')+'<br>'+peers.map(esc).join('<br>')+'</p>',
    t('Review Trackback'),async ({pageId,endpoint},form)=>{
      const preview=await api<TrackbackPreview>('trackbacks',{action:'preview',pageId,endpoint})
      if(!form.closest('dialog')?.open) return
      const {fields,token}=preview
      const line=(label:string,value:string)=>'<div><dt>'+text(label)+'</dt><dd><bdi>'+esc(value)+'</bdi></dd></div>'
      reviewDialog(t('Review Trackback'),
        '<p>'+text('The other site can publish this information. Sending cannot be undone.')+'</p>'+
        '<dl class="dc-receipt">'+line('Trackback URL',preview.endpoint)+line('Published URL',fields.url)+
        line('Site name',fields.blog_name)+line('Title',fields.title)+(fields.excerpt?line('Excerpt',fields.excerpt):'')+'</dl>',
        t('Send Trackback'),async()=>{
          await api('trackbacks',{action:'send',pageId,endpoint:preview.endpoint,token})
          notify(t('Trackback received by the other site.'))
        },{wide:true})
    },{wide:true})
}

export async function mountDiscussion(main:Pick<HTMLElement,'replaceChildren'>,user:Pick<User,'role'>,canTrackback=false) {
  const root = document.createElement('div')
  root.className = 'plinth-discussion'
  main.replaceChildren(root)
  let status = 'all', page = 1, comments:CommentRow[] = [], matching:string[] = [],drawId=0
  let filters={search:'',author:'',pageId:'',perPage:'20'}
  async function draw(message='') {
    const call=++drawId
    const result = await request<CommentPage>('manage?'+new URLSearchParams({...filters,status,page:String(page)}))
    if(call!==drawId) return
    const filtered=!!(filters.search || filters.author || filters.pageId)
    matching=result.matching
    comments = result.comments
    page = result.page
    root.innerHTML = `<header><h1>${text('Comments')}</h1>
      ${user.role==='administrator' && (canTrackback || result.privacy)?`<div class="dc-line">
        ${result.privacy?`<a href="/admin/tools#privacy">${text('Personal data')}</a><a href="/api/comments/export" download>${text('Export JSON')}</a>`:''}
        ${canTrackback?button('trackback','New Trackback'):''}</div>`:''}
      </header>
      <div class="dc-tabs" role="group" aria-label="${text('Filter by status')}">
        ${Object.entries(labels).map(([key,label])=>`<button data-comment-action="filter:${key}" aria-pressed="${status===key}">${text(label)} <span>${numberLabel(adminLanguage(),result.counts[key as keyof CommentCounts])}</span></button>`).join('')}
      </div>
      <form class="dc-filters" data-operation="filter" role="search">
        <label>${text('Search comments')}<input type="search" name="search" maxlength="200" value="${esc(filters.search)}"></label>
        <label>${text('Exact author name')}<input type="text" name="author" maxlength="100" value="${esc(filters.author)}"></label>
        <label>${text('Entry')}<select name="pageId"><option value="">${text('All entries')}</option>
          ${result.entries.map(entry=>`<option value="${esc(entry.id)}" ${entry.id===filters.pageId?'selected':''}>${esc(entry.title)}</option>`).join('')}
        </select></label>
        <label>${text('Per page')}<select name="perPage">${['20','50','100'].map(n=>`<option ${filters.perPage===n?'selected':''}>${n}</option>`).join('')}</select></label>
        <button class="dc-primary">${text('Filter')}</button>${filtered?button('clear','Clear filters'):''}
      </form>
      <p role="status" tabindex="-1">${esc(message)}</p><p role="alert"></p>
      <div class="dc-card">
        ${comments.length ? `<div class="dc-bulk dc-line">
          <input type="checkbox" aria-label="${text('Select all on page')}" data-check>
          <select aria-label="${text('Bulk actions')}"><option value="">${text('Bulk actions')}</option>
            ${Object.entries(actions).filter(([key])=>key!==status && (key!=='delete' || status==='trash')).map(([key,label])=>`<option value="${key}">${text(label)}</option>`).join('')}
          </select>
          ${button('apply','Apply')}
          ${matching.length?button('matching',t(matching.length===result.total?'Review all {count} matches':'Review newest {count} matches',{count:matching.length})):''}
          <span class="dc-number">${text('comments',{count:result.total})}</span>
        </div>${comments.map(row).join('')}` :
        `<div class="dc-empty"><i aria-hidden="true"></i><h2>${text(filtered?'No matching comments':status==='all'?'No comments yet.':'No comments here')}</h2>
        <p>${text(filtered?'Try another search or filter.':status==='all'?'Comments on published posts and pages will appear here.':'Choose another status to see more comments.')}</p></div>`}
      </div>
      ${result.pages>1 ? `<nav aria-label="${text('Comment pages')}" class="dc-line">
        ${page>1?button('previous','Previous'):''}${text('Page {page} of {total}',{page,total:result.pages})}${page<result.pages?button('next','Next'):''}
      </nav>` : ''}
      <dialog aria-labelledby="dc-title"></dialog>`
    if(message) required(root,'[role=status]').focus()
  }
  function modal(title:string,html:string,action:string) {
    const dialog = required<HTMLDialogElement>(root,'dialog')
    dialog.innerHTML = `<form method="post" data-operation="${action}">
      <div class="dc-line"><h2 id="dc-title">${esc(title)}</h2>${button('close','Cancel')}</div>
      ${html}<p role="alert"></p></form>`
    dialog.showModal()
    required(dialog,'textarea,input').focus()
  }
  async function change(action:string,ids:string[],review=false) {
    if (!Object.hasOwn(actions,action) || !ids.length) throw Error(t('Select an action and at least one comment.'))
    async function apply(revision?:string) {
      const {changed} = await request<{changed:number}>('manage',{action,ids,revision})
      await draw(t(changed===1?'Comment updated.':'{count} comments updated.',{count:changed}))
    }
    if(!review && action!=='delete' && action!=='trash') return apply()
    const call=drawId
    const preview=await request<{comments:CommentRow[],revision:string}>('manage',{action,ids,preview:true})
    if(call!==drawId) return
    const label=t(actions[action as keyof typeof actions])
    const warning=action==='delete'?'<p>'+text('Permanently delete the selected comments? This cannot be undone.')+'</p>':''
    const items=preview.comments.map(item=>`<li><strong>${esc(item.name)}</strong> · ${esc(item.title)} · ${text(labels[item.status])}
      <time>${new Date(item.created).toLocaleString(adminLanguage())}</time><p>${esc(item.text)}</p></li>`).join('')
    const dialog=reviewDialog(label+' · '+t('comments',{count:ids.length}),warning+
      '<ol class="dc-preview" tabindex="0" aria-label="'+text('Selected comments')+'">'+items+'</ol>',label,async()=>{
        await apply(preview.revision)
        dialog.addEventListener('close',()=>required(root,'[role=status]').focus(),{once:true})
      },{wide:true,danger:action==='delete' || action==='trash'})
  }
  root.addEventListener('change',event=>{
    const boxes = [...root.querySelectorAll<HTMLInputElement>('article input')]
    const all = root.querySelector<HTMLInputElement>('[data-check]')
    if (!all || !(event.target instanceof HTMLInputElement) || event.target.type!=='checkbox') return
    if (event.target===all) boxes.forEach(box=>box.checked=all.checked)
    all.checked = boxes.every(box=>box.checked)
    all.indeterminate = !all.checked && boxes.some(box=>box.checked)
  })
  root.addEventListener('click',async event=>{
    const control = event.target instanceof Element && event.target.closest<HTMLButtonElement>('[data-comment-action]')
    if (!control) return
    const [action,id] = control.dataset.commentAction!.split(':')
    try {
      if (action==='close') return required<HTMLDialogElement>(root,'dialog').close()
      if (action==='trackback' && canTrackback) return await prepareTrackback()
      if (action==='filter' || action==='next' || action==='previous' || action==='clear') {
        if(action==='clear') {filters={...filters,search:'',author:'',pageId:''};status='all';page=1}
        else if (action==='filter') {status=id;page=1}
        else page+=action==='next'?1:-1
        await draw()
      } else if (action==='reply' || action==='edit') {
        const item = comments.find(row=>row.id===id)
        if(!item) return
        modal(action==='edit'?t('Edit comment'):t('Reply to {name}',{name:item.name}),`
          ${action==='reply'?`<blockquote>${esc(item.text)}</blockquote>`:''}
          <label>${text(action==='edit'?'Comment':'Public reply')}<textarea name="text" rows="5" required maxlength="4000">${action==='edit'?esc(item.text):''}</textarea></label>
          <button class="dc-primary">${text(action==='edit'?'Save changes':'Publish reply')}</button>`,action+':'+id)
      } else if (action==='apply' || action==='matching') {
        const chosen=action==='matching'?matching:[...root.querySelectorAll<HTMLInputElement>('article input:checked')].map(box=>box.value)
        await change(required<HTMLSelectElement>(root,'.dc-bulk select').value,chosen,true)
      } else await change(action,[id])
    } catch (error) { root.querySelector('[role=alert]')!.textContent = errorMessage(error) }
  })
  root.addEventListener('submit',async event=>{
    event.preventDefault()
    const form = event.target
    if(!(form instanceof HTMLFormElement) || !(event.submitter instanceof HTMLButtonElement)) return
    const [action,id] = form.dataset.operation!.split(':')
    const data = Object.fromEntries(new FormData(form))
    const submit = event.submitter
    submit.disabled = true
    try {
      if(action==='filter') {
        filters={search:String(data.search).trim(),author:String(data.author).trim(),pageId:String(data.pageId),perPage:String(data.perPage)}
        page=1
        await draw()
        required(root,'input[name=search]').focus()
        return
      }
      await request('manage',{action,id,...data})
      await draw(t(action==='edit'?'Comment saved.':'Reply published.'))
    } catch (error) { required(action==='filter'?root:form,'[role=alert]').textContent = errorMessage(error) }
    finally { submit.disabled = false }
  })
  await draw()
}
