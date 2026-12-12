import type {User} from '../../types/admin.ts'
import { escape as esc } from '../site/render.ts'
import { api } from '../content/entry.ts'
import { adminLanguage } from './admin-i18n.ts'
import { t } from './community-i18n.ts'
import {mediaSize,mediaCategories,mt} from '../media/media-i18n.ts'
import { empty, flag, heading, icon, input, modal, notify, select, required } from './manage-ui.ts'

type Address={slug:string,origin:string}
type Usage={quotaMiB:number,allowed:string[]|null,used:number}
export type NetworkSite={name:string,slug:string,origin:string|null,owner:string,members:number,available:boolean,suspended:boolean,published:boolean,media:Usage}
export type Invitation={id:string,name:string,recipient:string,expires:number,role:string}
type PrivateLink={link:string,expires:number}
const text=(key:string,values?:Record<string,string|number>)=>esc(t(key,values))
const roleName=(role:string)=>t(role[0].toUpperCase()+role.slice(1))
const button = (key:string,label:string,symbol?:string,style='')=>`<button type="button" class="mb ${style}" data-network="${key}">${symbol?icon(symbol,16):''}${text(label)}</button>`
const external = (site:NetworkSite,path:string,label:string)=>`<a href="${esc(site.origin+path)}" target="_blank" rel="noopener" class="mb">${text(label)}${icon('external-link',14)}</a>`
const usage=(media:Usage)=>text(media.quotaMiB?'Media · {used} of {limit}':'Media · {used} used',{used:mediaSize(media.used),limit:mediaSize(media.quotaMiB*1048576)})

function siteRow(site:NetworkSite) {
  const active = site.available && !site.suspended
  const state = !site.origin?'Unmapped':!site.available?'Unavailable':site.suspended?'Suspended':site.published?'Published':'Draft'
  const address = site.origin?.startsWith('https://') ? site.slug+' · '+site.origin : site.origin?.slice(7) || site.slug
  return `<article class="nw-site" data-slug="${esc(site.slug)}">
    <div class="nw-row"><span class="nw-symbol">${icon('globe',19)}</span>
      <div class="nw-identity">
        <div class="m-row"><h2>${esc(site.name)}</h2><span class="m-badge" data-state="${state}">${text(state)}</span></div>
        <small>${esc(address)}</small>
        ${site.media?`<small class="nw-usage">${usage(site.media)}</small>`:''}
      </div>
      <div class="nw-owner">${site.available?`<strong>${esc(site.owner)}</strong><small>${text('Owner')} · ${text(site.members===1?'{count} active member':'{count} active members',{count:site.members})}</small>`:
        site.origin?'<small>'+text('Check the site directory and owner before restoring access.')+'</small>':
        '<small>'+text('Offline until the operator maps this site key to a hostname.')+'</small>'}</div>
      <div class="m-row nw-links">
        ${active ? external(site,'/admin/dashboard','Dashboard'):''}
        ${site.available ? button('members','Members','users'):''}
        ${site.available ? button('media','Media limits','hard-drive'):''}
        ${site.origin && !site.suspended ? button('suspend','Suspend','','flat red') : site.available ? button('restore','Restore','play'):''}
      </div>
    </div>
    <div class="nw-members" hidden></div>
  </article>`
}

const expiry=(value:number)=>new Date(value).toLocaleString(adminLanguage(),{dateStyle:'medium',timeStyle:'short'})
function memberList(site:NetworkSite,members:User[],invites:Invitation[]) {
  return `<div class="nw-row"><p>${text('Roles apply only to this site.')} ${text(site.suspended?'Restore the site to manage invitations.':'Manage administrator access in the site’s People screen.')}</p>
      ${site.suspended?'':`<div class="m-row">${external(site,'/admin/people','Open People')}${button('invite','Invite member','plus','primary')}</div>`}</div>
    ${invites.length?`<div class="nw-invites"><h3>${text('Pending invitations')} · ${invites.length}</h3>
      ${invites.map(invite=>`<div class="nw-row">
        <div class="nw-identity"><strong>${esc(invite.name)}</strong><small>${esc(invite.recipient)} · ${text('Expires {date}',{date:expiry(invite.expires)})}</small></div>
        <span class="nw-role">${esc(roleName(invite.role))}</span>
        ${button('revoke:'+invite.id,'Revoke','x','flat red')}
      </div>`).join('')}</div>`:''}
    ${members.map(member=>`<div class="nw-row">
      <div class="nw-identity"><strong>${esc(member.name)}</strong> <small>${text('Account {id}',{id:member.id.slice(0,8)})}</small></div>
      <span class="nw-role">${member.owner?text('Owner'):esc(roleName(member.role))}</span>
      <span class="m-badge">${text(member.disabled?'Inactive':'Active')}</span>
      ${member.owner || member.role==='administrator' ? '<span class="nw-locked">'+icon('lock-keyhole',15)+' '+text('Site managed')+'</span>' :
        button('edit:'+member.id,'Edit access','settings-2')}
    </div>`).join('')}`
}

function showInvitation(site:NetworkSite,{link,expires}:PrivateLink) {
  const dialog=document.createElement('dialog')
  dialog.className='m-dialog'
  dialog.setAttribute('aria-label',t('Private invitation'))
  dialog.innerHTML=`<div class="m-form">
    <h2>${text('Private invitation')}</h2>
    <strong>${esc(site.name)}</strong><p>${text('Share this single-use link privately. It expires {date}. No email was sent.',{date:expiry(expires)})}</p>
    <label>${text('Invitation link')}<input readonly autocomplete="off"></label>
    <small>${text('Copy the link now. To replace it later, revoke this invitation and create a new one.')}</small>
    <p role="status"></p>
    <footer><button type="button" class="mb" data-done>${text('Done')}</button>
      <button type="button" class="mb primary" data-copy>${icon('copy')}${text('Copy link')}</button></footer>
    </div>`
  const field=required<HTMLInputElement>(dialog,'input')
  const status=required(dialog,'[role=status]')
  field.value=link
  required(dialog,'[data-copy]').onclick=async()=>{
    try {await navigator.clipboard.writeText(field.value);status.textContent=t('Link copied.')}
    catch {field.select();status.textContent=t('Select Copy from your browser’s Edit menu.')}
  }
  required(dialog,'[data-done]').onclick=()=>dialog.close()
  dialog.onclose=()=>{field.value='';dialog.remove()}
  document.body.append(dialog)
  dialog.showModal()
  field.select()
}

export async function mountNetwork(main:Pick<HTMLElement,'replaceChildren'>) {
  const root = document.createElement('div')
  root.className = 'plinth-network'
  main.replaceChildren(root)
  let sites:NetworkSite[]=[],addresses:Address[]|undefined
  const roles=['editor','author','contributor','subscriber'].map(role=>[role,roleName(role)])
  const create = button('create','Create site','plus','primary')
  async function draw() {
    ;({sites,addresses}=await api<{sites:NetworkSite[],addresses?:Address[]}>('network'))
    const canCreate = !addresses || addresses.length>0
    const active=sites.filter(site=>site.available && !site.suspended)
    root.innerHTML = heading(t('Site network'),canCreate?create:'')+`
      <div class="m-stack">
        <section class="m-card nw-guide">
          ${icon('network',23)}
          <div><h2>${text(addresses?'Hosted sites':'Local sites')}</h2>
          <p>${text('Each site has its own accounts, sign-in, content and uploads. Installed themes and plugins are shared. Only the primary site owner can use this screen.')}</p></div>
        </section>
        ${!canCreate?'<p class="nw-hint">'+text('All approved addresses are in use. The server operator can configure additional addresses.')+'</p>':''}
        ${sites.length?`<section class="m-card">
          <div class="m-toolbar">
            <strong>${text('{active} active · {suspended} suspended',{active:active.length,suspended:sites.filter(site=>site.suspended).length})}</strong>
            <input type="search" aria-label="${text('Search sites')}" placeholder="${text('Search sites or owners')}">
          </div>
          ${sites.map(siteRow).join('')}
          <p class="nw-no-results" hidden>${text('No matching sites.')}</p>
        </section>`:empty(t('Create a separate workspace'),t(addresses?'Choose an approved HTTPS address and create a dedicated owner.':'Give another site a local address and a dedicated owner.'),button('create','Create site','plus'),'globe')}
      </div>`
  }
  function createSite() {
    const address = addresses ? select('slug',t('Approved site address'),addresses[0].slug,addresses.map(({slug,origin})=>[slug,slug+' · '+origin])) :
      `<label>${text('Site address')}<div class="nw-address"><input name="slug" required maxlength="63" pattern="[a-z0-9]+(-[a-z0-9]+)*" autocomplete="off" placeholder="studio">
        <span>.localhost:${esc(location.port)}</span></div>
        <small>${text('Use lowercase letters, numbers and single hyphens. This address stays on this machine.')}</small></label>`
    const dialog = modal(t(addresses?'Create hosted site':'Create local site'),`
      ${input('name',t('Site name'),'','required maxlength="120"')}
      ${address}
      <div class="nw-owner-title"><h2>${text('Site owner')}</h2>
      <p>${text('Create independent sign-in details for this site. No invitation email is sent.')}</p></div>
      ${input('owner',t('Display name'),'','required maxlength="100" autocomplete="off"')}
      ${input('email',t('Email address'),'','required type="email" maxlength="254" autocomplete="off"')}
      ${input('password',t('New password'),'','required type="password" minlength="15" maxlength="256" autocomplete="new-password"')}
      <small>${text('Use at least 15 characters. Share the credentials privately with the new owner.')}</small>
      `,t('Create site'),async values=>{
        await api('network',{name:values.name,slug:values.slug,owner:{name:values.owner,email:values.email,password:values.password}})
        await draw()
        notify(t('Site created. Open its dashboard to sign in with the new owner account.'))
      })
    required<HTMLFormElement>(dialog,'form').method='post'
  }
  function mediaLimits(site:NetworkSite) {
    const {quotaMiB,allowed,used}=site.media
    const kinds=Object.keys(mediaCategories) as (keyof typeof mediaCategories)[]
    modal(t('Media limits'),`
      <strong>${esc(site.name)}</strong>
      <p>${usage(site.media)} · ${text('{count} bytes',{count:used})}</p>
      ${input('quotaMiB',t('Storage limit (MiB)'),quotaMiB,'type="number" min="0" step="1" required')}
      <small>${text('Zero means unlimited. Original uploads count, including Trash. Lowering the limit keeps existing files.')}</small>
      <fieldset class="nw-categories"><legend>${text('Allowed uploads')}</legend>
      ${kinds.map(kind=>flag(kind,mt(mediaCategories[kind]),!allowed || allowed.includes(kind))).join('')}
      </fieldset>
      <small>${text('These limits apply to everyone on this site. Existing files remain available.')}</small>`,
    t('Save limits'),async values=>{
      const selected=kinds.filter(kind=>values[kind])
      if(!selected.length) throw Error(t('Choose at least one upload category.'))
      await api('network/'+site.slug+'/media',{quotaMiB:Number(values.quotaMiB),allowed:selected,previous:{quotaMiB,allowed}})
      await draw()
      notify(t('Media limits updated.'))
    })
  }
  async function showMembers(site:NetworkSite,article:HTMLElement) {
    const body = required(article,'.nw-members')
    const {members,invites} = await api<{members:User[],invites:Invitation[]}>('network/'+site.slug+'/members')
    body.innerHTML=memberList(site,members,invites)
    body.hidden=false
    required(article,'[data-network=members]').setAttribute('aria-expanded','true')
    body.onclick = event=>{
      if(!(event.target instanceof Element)) return
      const key = event.target.closest<HTMLElement>('[data-network]')?.dataset.network
      if (key==='invite') {
        const dialog=modal(t('Invite a member'),`
          <p><strong>${esc(site.name)}</strong> · ${esc(site.origin)}</p>
          <p>${text('Create a one-time link and share it privately within 24 hours. No email will be sent.')}</p>
          ${input('name',t('Display name'),'','required maxlength="100" autocomplete="off"')}
          ${input('email',t('Email address'),'','type="email" required maxlength="254" autocomplete="off"')}
          ${select('role',t('Site role'),'subscriber',roles)}
          <small>${text('The recipient chooses a password for this site. Their other accounts stay separate.')}</small>`,
          t('Create private link'),async values=>{
            const result=await api<PrivateLink>('network/'+site.slug+'/invites',values)
            dialog.close()
            showInvitation(site,result)
            showMembers(site,article).catch(error=>notify(error,true))
          })
        required<HTMLFormElement>(dialog,'form').method='post'
        return
      }
      if (key?.startsWith('revoke:')) {
        const invite=invites.find(item=>item.id===key.slice(7))
        if(!invite) return
        return modal(t('Revoke invitation?'),`
          <p>${text('The invitation for {name} ({email}) on {site} will stop working immediately.',{name:invite.name,email:invite.recipient,site:site.name})}</p>`,
          t('Revoke invitation'),async()=>{
            await api('network/'+site.slug+'/invites/'+invite.id+'/revoke',{})
            await showMembers(site,article)
            notify(t('Invitation revoked.'))
          },{danger:true})
      }
      if (!key?.startsWith('edit:')) return
      const member = members.find(item=>item.id===key.slice(5))
      if(!member) return
      modal(t('Edit site access'),`
        <p>${text('Update {name} on {site} only.',{name:member.name,site:site.name})}</p>
        ${select('role',t('Role'),member.role,roles)}
        ${flag('disabled',t('Deactivate membership'),member.disabled)}
        <p>${text('Changing access signs this person out of this site and revokes its application passwords and pending links. Their work stays intact.')}</p>`,
        t('Save access'),async values=>{
          await api('network/'+site.slug+'/members/'+member.id,{role:values.role,disabled:!!values.disabled,
            previous:{role:member.role,disabled:member.disabled}})
          await draw()
          await showMembers(site,required(root,'[data-slug="'+site.slug+'"]'))
          notify(t('Site access updated.'))
        })
    }
  }
  root.addEventListener('input',event=>{
    if (!(event.target instanceof HTMLInputElement) || event.target.type!=='search') return
    const query=event.target.value.toLowerCase().trim()
    let visible=0
    for (const article of root.querySelectorAll<HTMLElement>('[data-slug]')) {
      const site=sites.find(site=>site.slug===article.dataset.slug)!
      article.hidden=![site.name,site.slug,site.origin,site.owner].some(value=>value?.toLowerCase().includes(query))
      if (!article.hidden) visible++
    }
    required(root,'.nw-no-results').hidden=visible>0
  })
  root.addEventListener('click',async event=>{
    const control=event.target instanceof Element && event.target.closest<HTMLButtonElement>('[data-network]')
    if (!control) return
    const key=control.dataset.network
    if (key==='create') return createSite()
    const article=control.closest<HTMLElement>('[data-slug]')!
    const site=sites.find(item=>item.slug===article.dataset.slug)
    if(!site) return
    if(key==='media') return mediaLimits(site)
    if (key==='members') {
      const details=required(article,'.nw-members')
      if (!details.hidden) {details.hidden=true;control.setAttribute('aria-expanded','false');return}
      control.disabled=true
      try { await showMembers(site,article) } catch (error) {notify(error,true)}
      finally {control.disabled=false}
    }
    if (key==='restore' || key==='suspend') {
      const pause=key==='suspend'
      modal(t(pause?'Suspend site?':'Restore site?'),`
        <p><strong>${esc(site.name)}</strong> · ${esc(site.origin)}</p>
        <p>${text(pause?'The public site, sign-in, dashboard and API will be unavailable until you restore access. Content, members and uploads will be kept.':
          'Visitors and members can access this site again. Its existing publication and accounts will be restored.')}</p>`,
        t(pause?'Suspend site':'Restore site'),async()=>{
          await api('network/'+site.slug+'/'+key,{})
          await draw()
          notify(t(pause?'Site suspended.':'Site restored.'))
        },{danger:pause})
    }
  })
  await draw()
}
