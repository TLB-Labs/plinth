import type {PublicationReview,AddressNotice} from '../../types/admin.ts'
import type {Entry} from '../../types/content.ts'
import {t,adminLanguage} from '../admin/admin-i18n.ts'
import {escape as esc} from '../site/render.ts'
import {api} from './entry.ts'

// Review and publish the same saved version, without resubmitting editable trees.
export function publicationPayload(version:number,actorId:string,approval?:PublicationReview) {
  if(approval && (approval.version!==version || !approval.review || !(Date.parse(approval.expiresAt)>Date.now()))) {
    throw Error(t('This review is out of date. Close it and review the site again.'))
  }
  return {version,actorId,patch:{entries:[]},review:approval?.review}
}

const groups={
  public:'Becoming public now',scheduled:'Becoming public later',withdrawn:'Going offline',
  restricted:'Restricted access',updated:'Updates to published entries'
} as const

function addressWarnings(addresses?:AddressNotice[]) {
  if(!addresses?.length) return ''
  return '<h3>'+esc(t('Review these addresses'))+'</h3><ul class="address-notices">'+addresses.map(item=>{
    const note=item.kind==='reuse'?t('This address belonged to another entry. Reusing it replaces any redirect. Check links to this address.'):
      item.kind==='inherited'?t('This public address includes a parent that is not public.'):t('This child page will move with its parent.')
    const links=item.kind==='reuse' && item.links.length?'<div>'+esc(t('Links to check'))+' · '+item.links.map(source=>'<bdi>'+esc(source)+'</bdi>').join(', ')+'</div>':''
    return '<li><div><strong><bdi>'+esc(item.title)+'</bdi> · <bdi>'+esc(item.path)+'</bdi></strong><div>'+esc(note)+'</div>'+links+'</div></li>'
  }).join('')+'</ul>'
}

export async function entryWarnings(version:number,actorId:string,page:Entry) {
  const result=await api<{addresses:AddressNotice[]}>('publish/paths',{version,actorId,pageId:page.id,patch:{entries:[page]}})
  return addressWarnings(result.addresses)
}

function changes({entries,shared,templates,timezone,addresses}:PublicationReview) {
  const format=new Intl.DateTimeFormat(adminLanguage(),{timeZone:timezone,dateStyle:'medium',timeStyle:'short'})
  let html=addressWarnings(addresses)
  for(const [kind,label] of Object.entries(groups)) {
    const rows=entries.filter(entry=>entry.kind===kind)
    if(!rows.length) continue
    html+='<h3>'+esc(t(label))+' ('+rows.length+')</h3><ul>'+rows.map(entry=>{
      const previous=entry.previousPath?'<bdi>'+esc(entry.previousPath)+'</bdi> → ':''
      const access=entry.visibility==='private'?t('Private'):entry.visibility==='password'?t('Password protected'):t('Public')
      const when=entry.publishAt?' · <time datetime="'+esc(entry.publishAt)+'">'+esc(format.format(new Date(entry.publishAt)))+' '+esc(timezone)+'</time>':''
      const prior=entry.previous==='Absent'?t('New to this release'):t('Previously {status}',{status:t(entry.previous)})
      const audience=kind==='updated'?access:kind==='withdrawn' || entry.previous==='Absent' && entry.visibility==='public'?
        prior:prior+' → '+access
      return '<li><div><strong><bdi>'+esc(entry.title)+'</bdi></strong><div>'+previous+'<bdi>'+esc(entry.path)+'</bdi></div></div>'+
        '<div>'+esc(audience)+when+'</div></li>'
    }).join('')+'</ul>'
  }
  if(shared.length) html+='<h3>'+esc(t('Shared changes'))+'</h3>'+shared.map(key=>esc(t(key))).join(' · ')
  if(templates.length) html+='<h3>'+esc(t('Site templates'))+'</h3>'+templates.map(title=>'<bdi>'+esc(title)+'</bdi>').join(' · ')
  return html || esc(t('No changes since the last publication.'))
}

export function reviewPlaceholder() {
  return '<div class="publication-review"><p role="status">'+esc(t('Checking site changes…'))+'</p></div>'
}

export async function reviewPublication(dialog:HTMLDialogElement,version:number,actorId:string) {
  const host=dialog.querySelector<HTMLElement>('.publication-review')!
  const status=host.querySelector('p')!
  try {
    const approval=await api<PublicationReview>('publish/review',publicationPayload(version,actorId))
    if(!dialog.open || !host.isConnected) return
    publicationPayload(version,actorId,approval)
    const list=document.createElement('section')
    list.setAttribute('aria-label',t('Site changes'))
    list.innerHTML=changes(approval)
    status.textContent=t('Review the whole site before publishing.')+' '+t(approval.total===1?'1 entry ready.':'{count} entries ready.',{count:approval.total})
    host.append(list)
    if(list.scrollHeight>list.clientHeight) list.tabIndex=0
    return approval
  } catch(error) {
    status.setAttribute('role','alert')
    status.textContent=t('Could not review the site. Close this dialog and try again.')+' '+(error instanceof Error?error.message:'')
  }
}
