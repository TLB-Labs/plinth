import type {Site} from '../../types/content.ts'
import type {User} from '../../types/admin.ts'
import { escape as esc } from '../site/render.ts'
import { tr } from './settings-i18n.ts'
import { adminLanguage } from './admin-i18n.ts'
import { numberLabel } from '../site/i18n.ts'
import { t } from './community-i18n.ts'
import { postsIndex, status } from '../site/content.ts'
import { icon, link, modal, notify, select, required, errorMessage, confirmDiscard, warnBeforeUnload } from './manage-ui.ts'

export function privacySettings(site:Site) {
  const selected=site.settings?.privacyPageId || ''
  const pages=site.pages.filter(p=>p.type==='page' && !p.trashedAt && (!p.visibility || p.visibility==='public') && !postsIndex(site,p))
  const options=pages.map(p=>[p.id,p.title+(status(p)==='Ready'?'':' · '+tr(status(p)))])
  return `<section class="m-card setting-card">
    <div class="m-panel-header"><h2>${esc(tr('Privacy policy'))}</h2></div>
    <div class="setting-body">
      <p>${esc(tr('Link to your policy from sign-in, registration and guest comment forms.'))}</p>
      ${select('privacyPageId',tr('Policy page'),selected,[['',tr('No policy page')],...options])}
      <small data-policy-help aria-live="polite"></small>
      <div class="m-row">
        <a class="mb" data-policy-edit>${icon('pencil')}${esc(tr('Edit page'))}</a>
        <button class="mb" type="button" data-policy-create>${icon('plus')}${esc(tr('Create a blank draft'))}</button>
      </div>
      <small>${esc(tr('Creating a draft selects it as the new policy and opens the builder. Your current public link stays in place until you publish the site.'))}</small>
    </div></section>
    <section class="m-card setting-card">
      <div class="m-panel-header"><h2>${esc(tr('Personal data requests'))}</h2></div>
      <div class="setting-body"><div class="m-row">${link('/admin/tools#privacy',tr('Manage exports and erasure'),'shield-check')}</div></div>
    </section>`
}

export function bindPrivacySettings(form:HTMLFormElement,site:Site,commit:(site:Site,options:{stay:boolean})=>Promise<void>,user:User) {
  const field=required<HTMLSelectElement>(form,'[name=privacyPageId]')
  const edit=required<HTMLAnchorElement>(form,'[data-policy-edit]')
  const create=required<HTMLButtonElement>(form,'[data-policy-create]')
  function display() {
    const page=site.pages.find(p=>p.id===field.value)
    edit.hidden=!page
    if (page) edit.href='/admin?page='+encodeURIComponent(page.id)
    required(form,'[data-policy-help]').textContent=page ?
      tr('The link appears only when the selected page is public and the site settings have been published.') :
      site.settings?.privacyPageId ? tr('Save and publish the site to remove the link. This keeps the page itself.') :
      tr('Choose a page or start a new draft. Private pages, protected pages and posts indexes are excluded.')
  }
  field.onchange=display
  display()
  create.onclick=async()=>{
    if(!confirmDiscard()) return
    create.disabled=true
    try {
      const {blankEntry}=await import('../content/entry.ts')
      const page=blankEntry(site,'page','Privacy policy',user.id)
      const body=page.children.find(b=>!b.kind && b.name==='Section')
      const paragraph=body?.children?.find(b=>b.type==='paragraph')
      if(paragraph) paragraph.text=''
      await commit({...site,pages:[...site.pages,page],settings:{...site.settings,privacyPageId:page.id}},{stay:false})
      window.removeEventListener('beforeunload',warnBeforeUnload)
      location.href='/admin?page='+page.id
    } catch (error) {notify(error,true);create.disabled=false}
  }
}

type RequestRow={id:string,email:string,action:string,verified:number|null,expires:number}
export type PrivacyPreview={counts:Record<string,number>,account:boolean,action:string,retained?:string,email:string,stamp:string,
  formMatches:{id:number,plugin:string,created:string}[]}
async function request<T=unknown>(path='',data?:object):Promise<T> {
  const response = await fetch('/api/privacy'+path,data ? {
    method:'POST',headers:{'X-Plinth':'editor','Content-Type':'application/json'},
    credentials:path==='/verify'?'omit':'same-origin',body:JSON.stringify(data)
  } : {})
  const result = await response.json()
  if (!response.ok) throw Error(result.error || t('Unable to complete this request.'))
  return result
}

async function verify(root:HTMLElement) {
  const token = location.hash.slice(1)
  history.replaceState(null,'',location.pathname)
  const message = required(root,'[role=status]'), button = required<HTMLButtonElement>(root,'button')
  try {
    const {action} = await request<{action:string}>('/verify',{token})
    const label = action==='erase'?'erase personal data':'export personal data'
    message.textContent = 'Confirm your request to '+label+'. An administrator will review it before taking action. If you did not request this, close this page.'
    button.hidden = false
    button.onclick = async () => {
      button.disabled = true
      try {
        await request('/verify',{token,confirm:true})
        message.textContent = 'Request confirmed. You can close this page.'
        button.hidden = true
      } catch (error) {
        message.textContent = errorMessage(error)
        button.disabled = false
      }
    }
  } catch (error) { message.textContent = errorMessage(error) }
}

const text=(key:string,values?:Record<string,string|number>)=>esc(t(key,values))

function review(preview:PrivacyPreview) {
  const {counts,account,action,retained,email,formMatches} = preview
  const erase = action==='erase'
  const rows = {comments:'Comments',notes:'Editorial notes',mentions:'Note mentions',readNotes:'Read notes',reactions:'Reactions',entries:'Attributed entries',
    applications:'Application passwords',sessions:'Sessions',links:'Invitations or reset links'}
  return `<div class="pv-review"><strong>${esc(email)}</strong>
    <dl><div><dt>${text('Account')}</dt><dd>${text(account?'Yes':'No')}</dd></div>
    ${Object.entries(rows).map(([key,label])=>`<div><dt>${text(label)}</dt><dd>${numberLabel(adminLanguage(),counts[key])}</dd></div>`).join('')}</dl>
    ${formMatches.length?`<details><summary>${text('Form responses to review separately ({count})',{count:formMatches.length})}</summary>
      <p>${text('An answer mentions this address. Verify who submitted each response before sharing or deleting it. This request leaves the answers out of the export and keeps them in the inbox.')}</p>
      <ul>${formMatches.map(row=>`<li>${esc(row.plugin)} #${row.id} · ${esc(new Date(row.created).toLocaleString(adminLanguage()))}</li>`).join('')}</ul>
      <a href="/admin/plugins${formMatches.some(row=>row.plugin==='PlinthForms')?'?responses=PlinthForms':''}">${text('Review responses in Plugins')}</a></details>`:''}
    ${erase ? `<p>${text('Matching comments and notes will lose their author and text. Reactions and invitations to this address will be removed.')}</p>
      ${account ? `<p>${retained ? esc(retained)+' '+text('Its profile and sign-in access will remain.') :
        text('The account will be anonymized and disabled. Sessions, application passwords and account links will be revoked.')}</p>` : ''}
      <p>${text('Editorial work and its author IDs, uploads, revisions, releases and backups remain. Review embedded personal information separately.')}</p>
      <label class="m-flag"><input type="checkbox" required>${text('I verified the requester and understand this action cannot be undone.')}</label>` :
      `<p>${text('The JSON includes matching profile and activity records, entry references and credential metadata. It excludes passwords, secret tokens, full editorial content, uploads, revisions and backups.')}</p>
      <p>${text('Keep this file private. The request closes when the export is generated.')}</p>`}
    </div>`
}

function download(data:unknown) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  link.download = 'plinth-personal-data.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}

export async function mountPrivacy(root:HTMLElement,canPrivacy=true) {
  if (!canPrivacy) {
    root.innerHTML = `<section class="m-card pv-tool" aria-labelledby="pv-heading">
      <h2 id="pv-heading">${icon('shield-check',19)}${esc(tr('Privacy'))}</h2>
      <p>${text('Sign in as an administrator to manage privacy requests.')} <a href="/admin/people">${text('Set up a site owner')}</a></p></section>`
    return
  }
  root.innerHTML = `<section class="m-card pv-tool" aria-labelledby="pv-heading">
    <div class="m-row"><h2 id="pv-heading">${icon('shield-check',19)}${esc(tr('Privacy'))}</h2>
      <button type="button" class="mb flat" data-refresh>${text('Refresh requests')}</button></div>
    <p>${text('Verify the person’s identity separately. Confirmation links are single use and expire after 24 hours. Creating another request for the same address and action replaces the previous one.')}</p>
    <form class="m-form" hidden><label>${text('Email address')}<input type="email" name="email" required maxlength="254" autocomplete="off"></label>
      <label>${text('Request')}<select name="action"><option value="export">${text('Export personal data')}</option><option value="erase">${text('Erase personal data')}</option></select></label>
      <label hidden>${text('Delivery')}<select name="delivery"><option value="copy">${text('Private link to copy')}</option><option value="email">${text('Email to this address')}</option></select></label>
      <button class="mb primary">${text('Create link')}</button></form>
    <div class="pv-link m-form" hidden><label>${text('Confirmation link')}<input readonly></label>
      <small>${text('Share privately with the verified requester. On a local site, open this link on the computer running Plinth.')}</small>
      <div class="m-row"><button type="button" class="mb" data-copy>${text('Copy link')}</button><button type="button" class="mb flat" data-hide>${text('Hide link')}</button></div></div>
    <p role="status" tabindex="-1"></p><div class="pv-list"></div>
    </section>`
  const $ = <T extends HTMLElement=HTMLElement>(selector:string)=>required<T>(root,selector)
  const form = $<HTMLFormElement>('form'), notice = $('[role=status]'), list = $('.pv-list'), box = $('.pv-link'), link = $<HTMLInputElement>('.pv-link input')
  const delivery=$<HTMLSelectElement>('[name=delivery]')
  const syncDelivery=delivery.onchange=()=>{form.querySelector('button')!.textContent=t(delivery.value==='email'?'Send email':'Create link')}
  function hideLink() {
    box.hidden = true
    link.value = ''
  }
  function failed(error:unknown) {
    notice.textContent = errorMessage(error)
    notice.classList.add('pv-error')
  }
  function report(text:string) {
    notice.textContent = text
    notice.classList.remove('pv-error')
  }
  async function refresh() {
    try {
      const {requests,mailEnabled} = await request<{requests:RequestRow[],mailEnabled:boolean}>()
      delivery.parentElement!.hidden=delivery.disabled=!mailEnabled
      if (!mailEnabled) {delivery.value='copy';syncDelivery()}
      form.hidden = false
      list.innerHTML = requests.map(row=>`<div class="pv-request m-row">
        <div><strong>${esc(row.email)}</strong><small>${text(row.action==='erase'?'Erase':'Export')} · ${text(row.verified?'Confirmed':'Awaiting confirmation')} · ${text('Expires {date}',{date:new Date(row.expires).toLocaleString(adminLanguage(),{dateStyle:'medium',timeStyle:'short'})})}</small></div>
        ${row.verified ? `<button type="button" class="mb" data-preview="${esc(row.id)}">${text('Review')}</button>` : ''}
        <button type="button" class="mb flat red" data-cancel="${esc(row.id)}">${text('Cancel')}</button>
        </div>`).join('') || '<small>'+text('No open requests.')+'</small>'
      if (!requests.some(r=>r.id===box.dataset.id && !r.verified)) hideLink()
    } catch (error) {
      list.replaceChildren()
      hideLink()
      form.hidden = true
      failed(error)
    }
  }
  form.onsubmit = async event => {
    event.preventDefault()
    const button = form.querySelector('button')!
    button.disabled = true
    hideLink()
    try {
      const result = await request<{id:string,link?:string,sent?:boolean}>('',Object.fromEntries(new FormData(form)))
      if (result.link) {
        link.value = new URL(result.link,location.origin).href
        box.hidden = false
        box.dataset.id = result.id
      }
      report((result.sent?t('Email queued.')+' ':'')+t('After the requester confirms, refresh the list to review the request.'))
    } catch (error) {failed(error)}
    finally {
      delivery.value='copy'
      syncDelivery()
      await refresh()
      button.disabled=false
    }
  }
  $('[data-copy]').onclick = async () => {
    try {await navigator.clipboard.writeText(link.value);report(t('Link copied.'))}
    catch {link.select();report(t('Copy the selected link.'))}
  }
  $('[data-hide]').onclick = hideLink
  $('[data-refresh]').onclick = ()=>{report('');refresh()}
  list.onclick = async event => {
    const button = event.target instanceof Element && event.target.closest('button')
    if (!button) return
    const id = button.dataset.preview || button.dataset.cancel
    try {
      if (button.dataset.cancel) {
        await request('/'+id+'/cancel',{})
        report(t('Request cancelled.'))
        return refresh()
      }
      const preview = await request<PrivacyPreview>('/'+id+'/preview')
      const erase = preview.action==='erase'
      const dialog=modal(t(erase?'Review erasure':'Review export'),review(preview),t(erase?'Erase personal data':'Download JSON'),async()=>{
        const result = await request<{retained?:string}>('/'+id+'/'+preview.action,{stamp:preview.stamp,confirm:true})
        if (!erase) download(result)
        report(erase ? t('Erasure complete.')+' '+(result.retained || '') : t('Export prepared. Keep the downloaded file private.'))
        await refresh()
        dialog.addEventListener('close',()=>notice.focus(),{once:true})
      },{danger:erase,wide:true})
    } catch (error) {failed(error)}
  }
  await refresh()
}

const confirmation = document.getElementById('privacy-verify')
if (confirmation) verify(confirmation)
