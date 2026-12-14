import type {Author,User,Role} from '../../types/admin.ts'
import type {Labels} from './admin-i18n.ts'
import {required,errorMessage,formValues,watchEdits,hasEdits,confirmDiscard,warnBeforeUnload} from './manage-ui.ts'
import {account} from './account-request.ts'
import { escape as esc, mediaURL } from '../site/render.ts'
import { t, adminLanguages, adminLanguage, saveLocalLanguage } from './admin-i18n.ts'
import { clearRecovery } from '../editor/recovery.ts'

type Member=User & {email:string,recoveryRequested?:number|null}
type AccountLink={id:string,expires:number}&({kind:'invite',email:string,role:Role}|{kind:'reset',userId:string})
type Team={users:Member[],links:AccountLink[],mailEnabled:boolean}
type App={id:string,name:string,created:string}
type Session={id:string,current:boolean,created:number,expires:number}
type Removal={user:Member,version:number,count:number,authors:Author[]}
type FactorStatus={enabled:boolean,remaining:number}
type Update={secret?:string,qr?:string,codes?:string[],user?:Member,sent?:boolean,link?:string,expires?:number,password?:string,changed?:number,reassigned?:number}
const roles:Record<Role,string> = {
  administrator:'Manages the site, settings and people.',
  editor:'Edits and publishes everyone’s pages and posts.',
  author:'Writes and publishes their own posts.',
  contributor:'Drafts posts for an editor to review.',
  subscriber:'Can sign in and manage their profile.'
}
const label = (key:string,values?:Labels) => esc(t(key,values))
const title = (value:string) => label(value[0].toUpperCase() + value.slice(1))
const icon = (name:string) => `<i aria-hidden="true" style="--pa-icon:url(/icons/${name}.svg)"></i>`
const action = (key:string,text:string,style='',symbol='') => `<button type="button" data-account="${key}" class="${style}">${symbol?icon(symbol):''}${label(text)}</button>`
const avatar = (user:Pick<User,'avatar'|'name'>) => `<span class="pa-avatar" aria-hidden="true">${mediaURL(user.avatar) ? `<img src="${mediaURL(user.avatar)}" alt="">` :
  esc(user.name.split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase())}</span>`
function picture(user:Pick<User,'avatar'|'name'>,choose:boolean) {
  return `<div class="pa-picture pa-actions">${avatar(user)}
    <input type="hidden" hidden name="avatar" value="${esc(user.avatar)}">
    ${choose?action('choose-image',user.avatar?'Change image':'Choose image'):''}
    ${user.avatar?action('clear-image','Use initials'):''}</div>`
}
const identity = (user?:User) => `
  <label>${label('Display name')}<input name="name" autocomplete="name" required maxlength="100" value="${esc(user?.name)}"></label>
  <label>${label('Email address')}<input name="email" type="email" autocomplete="username" required maxlength="254" value="${esc(user?.email)}"></label>`
const profileFields = (user:User) => `
  <label>${label('Biography')}<textarea name="bio" rows="3" maxlength="1000">${esc(user.bio)}</textarea></label>
  <label>${label('Website')}<input name="url" type="url" placeholder="https://example.com" maxlength="2048" value="${esc(user.url)}"></label>
  <p>${label('Your display name, image, biography and website can appear on your published work. Your email stays private.')}</p>`
const datetime = (value:number|string)=>new Date(value).toLocaleString(adminLanguage(),{dateStyle:'medium',timeStyle:'short'})
const passwordField = (optional=false) => `
  <label>${label(optional ? 'Reset password (optional)' : 'New password')}<input type="password" name="password" autocomplete="new-password" minlength="15" maxlength="256" ${optional ? '' : 'required'}>
  <small>${optional ? label('Leave blank to keep the current password.')+' ' : ''}${label('Use at least 15 characters.')}</small></label>`
const username = (user:User) => `<input hidden autocomplete="username" value="${esc(user.email)}">`
const currentPassword = (optional=false) => `
  <label>${label('Current password')}<input name="currentPassword" type="password" autocomplete="current-password" ${optional ? '' : 'required'}>
  ${optional ? `<small>${label('Required when you change your email address.')}</small>` : ''}</label>`
const submit = (text:string) => `<p role="alert"></p><div class="pa-actions"><button class="pa-primary">${label(text)}</button></div>`

const languageField = (local=false) => `<label>${label('Dashboard language')}
  <select name="adminLanguage">${Object.entries(adminLanguages).map(([code,name])=>
    `<option lang="${code}" value="${code}" ${code===adminLanguage()?'selected':''}>${name}</option>`).join('')}</select>
  <small>${label(local?'Before setup, this choice is saved in this browser only.':'Only changes your dashboard and editor. The site language stays the same.')}</small></label>`

function setup() {
  return `<header><h1>${label('People')}</h1></header>
    <div class="pa-grid">
      <form class="pa-card" data-route="/setup" method="post">
        <h2>${icon('shield-check')}${label('Create the owner account')}</h2>
        <p>${label('Set up sign-in before adding teammates. You’ll need this email and password to open Plinth on this device.')}</p>
        ${identity()}${passwordField()}${submit('Create owner account')}
      </form>
      <div class="pa-stack">
        <form class="pa-card" data-route="/local-language" method="post">
          ${languageField(true)}${submit('Save language')}
        </form>
        <div class="pa-guide">
          <h2>${label('Who can do what?')}</h2>
          ${Object.entries(roles).map(([role,text])=>`<h3>${title(role)}</h3><p>${label(text)}</p>`).join('')}
        </div>
      </div>
    </div>`
}

function team(users:Member[],me:User,links:AccountLink[]) {
  const pending = users.filter(user=>user.recoveryRequested && user.id!==me.id)
  return `<div class="pa-stack">
    ${pending.length?`<section class="pa-card"><h2>${icon('key-round')}${label('Password requests')}</h2>
      <p>${label('Verify each person’s identity before sharing a link.')}</p>
      ${pending.map(user=>`<div class="pa-row">
        <div class="pa-person"><strong>${esc(user.name)}</strong><p>${esc(user.email)} · ${datetime(user.recoveryRequested!)}</p></div>
        ${action('reset:'+user.id,'Create reset link')}
      </div>`).join('')}</section>`:''}
    <div class="pa-card pa-list">
      <div class="pa-filters">
        <input type="search" name="search" aria-label="${label('Search people')}" placeholder="${label('Search name or email')}">
        <select name="roleFilter" aria-label="${label('Filter by role')}"><option value="">${label('All roles')}</option>
          ${Object.keys(roles).map(key=>`<option value="${key}">${title(key)}</option>`).join('')}</select>
        <select name="statusFilter" aria-label="${label('Filter by status')}"><option value="">${label('All statuses')}</option>
          <option value="active">${label('Active')}</option><option value="inactive">${label('Inactive')}</option></select>
      </div>
      <div class="pa-results"></div>
    </div>
    ${links.length?`<section class="pa-card"><h2>${label('Active links')}</h2><p>${label('Links work once. Create a new one to replace a lost link.')}</p>
      ${links.map(link=>{
        const target = link.kind==='invite' ? link : users.find(person=>person.id===link.userId)
        return `<div class="pa-row">
          <div class="pa-person"><strong>${link.kind==='invite'?label('Invitation')+' · '+title(link.role):label('Password reset')} · ${esc(target?.email)}</strong>
          <p>${label('Expires {date}',{date:datetime(link.expires)})}</p></div>${action('cancel-link:'+link.id,'Revoke','pa-danger')}
        </div>`
      }).join('')}</section>`:''}
  </div>`
}

function results(users:Member[],me:User,page:number,pages:number,total:number) {
  const eligible = (person:Member)=>person.role!=='administrator' && !person.owner && person.id!==me.id
  return `<div class="pa-selection pa-actions">
    ${users.some(eligible)?`<input type="checkbox" data-select-page aria-label="${label('Select all eligible people on this page')}">
      <button type="button" data-account="bulk" disabled>${label('Change access')}</button>`:''}
    <span aria-live="polite">${label(total===1?'{count} person':'{count} people',{count:total})}</span></div>
    ${users.map(person=>{
      const self = me.id===person.id
      return `<div class="pa-row">
        ${eligible(person)?`<input type="checkbox" data-member="${person.id}" aria-label="${label('Select {name}',{name:person.name})}">`:'<span class="pa-protected"></span>'}
        ${avatar(person)}
        <div class="pa-person"><strong>${esc(person.name)}${self ? ' '+label('(you)') : ''}</strong><p>${esc(person.email)}</p></div>
        <span class="pa-role">${person.disabled?label('Inactive')+' · ':''}${person.owner?label('Owner'):title(person.role)}</span>
        ${self ? action('profile','Edit') : person.owner ? '' : action('edit:'+person.id,'Manage')}
      </div>`
    }).join('') || `<p class="pa-no-results">${label('No matching people. Try another name or change the filters.')}</p>`}
    ${pages>1?`<nav aria-label="${label('People pages')}" class="pa-actions">${page>1?action('previous','Previous'):''}
      ${label('Page {page} of {total}',{page,total:pages})}${page<pages?action('next','Next'):''}</nav>`:''}`
}

function changeAccess(selected:Member[]) {
  return `<form data-route="/bulk" method="post">
    <div class="pa-actions"><h2 id="pa-title">${label('Change access')}</h2>${action('close','Cancel')}</div>
    <p>${label(selected.length===1?'Apply to {count} person':'Apply to {count} people',{count:selected.length})}</p>
    <ul class="pa-selected">${selected.map(person=>`<li>${esc(person.name)} · ${esc(person.email)}</li>`).join('')}</ul>
    <label>${label('Change')}<select name="assignment" required>
      <option value="">${label('Choose an action')}</option>
      <option value="disable">${label('Deactivate accounts')}</option><option value="enable">${label('Reactivate accounts')}</option>
      ${Object.keys(roles).filter(role=>role!=='administrator').map(role=>`<option value="${role}">${label('Change role to {role}',{role:t(role[0].toUpperCase()+role.slice(1))})}</option>`).join('')}
    </select></label>
    <p>${label('Changing access signs people out and revokes application passwords and outstanding links. Changing a role preserves active or inactive status.')}</p>
    ${submit('Apply changes')}</form>`
}

function removal({user,version,count,authors}:Removal,users:Member[]) {
  return `<form data-route="/users/${user.id}/remove" method="post">
    <div class="pa-actions"><h2 id="pa-title">${label('Remove account?')}</h2>${action('close','Cancel')}</div>
    <p>${label('{name} will permanently lose access. This revokes all sessions, application passwords and links. The email can be used for a new account.',{name:user.name})}</p>
    ${count?`<label>${label(count===1?'Reassign {count} entry to':'Reassign {count} entries to',{count})}<select name="reassignTo" required>
      <option value="">${label('Choose an active author')}</option>
      ${authors.map(person=>`<option value="${person.id}">${esc(person.name)} · ${esc(users.find(u=>u.id===person.id)?.email || person.id)}</option>`).join('')}
      </select></label>
      <p>${label('All current entries, including Trash, move in the draft. Publish the site to update live bylines.')}</p>`:`<p>${label('No current entries need reassignment.')}</p>`}
    <p>${label('Earlier releases and revisions keep this name and account ID. Comments and editorial notes stay intact. To anonymize personal data, use Tools → Personal data before removal.')}</p>
    <input type="hidden" hidden name="version" value="${version}">
    <label>${label('Type {email} to confirm',{email:user.email})}<input name="confirm" required autocomplete="off" type="email"></label>
    <p role="alert"></p><button class="pa-primary pa-remove">${label('Remove account permanently')}</button>
  </form>`
}

const deliveryField=(enabled:boolean)=>enabled?`<label>${label('Delivery')}<select name="delivery">
  <option value="copy">${label('Private link to copy')}</option><option value="email">${label('Email to this address')}</option>
  </select><small>${label('Emailed links won’t appear here for copying.')}</small></label>`:
  `<p>${label('Copy the link and share it privately. No email is sent.')}</p>`

function editPerson(user:Member|undefined,invite=false,mailEnabled=false) {
  const role = user?.role || 'subscriber'
  return `<form data-route="${invite?'/invites':'/users'+(user ? '/'+user.id : '')}" method="post">
    <div class="pa-actions"><h2 id="pa-title">${label(invite?'Invite someone':user ? 'Manage account' : 'Add person')}</h2>${action('close','Cancel')}</div>
    ${user?picture(user,true):''}${identity(user)}
    <label>${label('Role')}<select name="role">${Object.keys(roles).map(key=>`<option value="${key}" ${key===role?'selected':''}>${title(key)}</option>`).join('')}</select>
      <small id="pa-role-info">${label(roles[role])}</small></label>
    ${invite?'':passwordField(!!user)}
    ${user ? `<label class="pa-check"><input name="disabled" type="checkbox" ${user.disabled?'checked':''}>${label('Deactivate account')}</label>
      <p>${label('Changing access, email or password signs this person out and revokes application passwords. Deactivation keeps their published work.')}</p>
      <div class="pa-actions">${!user.disabled?action('reset:'+user.id,'Create reset link'):''}
      ${action('remove:'+user.id,'Remove account','pa-danger')}</div>` :
      invite?`<p>${label('This invitation expires after 24 hours and replaces any previous invitation to this address.')}</p>`+deliveryField(mailEnabled):
      `<p>${label('Share these sign-in details privately. No email is sent when you add an account directly.')}</p>`}
    ${submit(invite?'Create invitation link':user ? 'Save changes' : 'Add person')}
  </form>`
}

function profile(user:User,apps:App[],sessions:Session[],factor:FactorStatus) {
  return `<div class="pa-grid">
    <div class="pa-stack">
      <form class="pa-card" data-route="/profile" method="post">
        <div><h2>${label('Profile details')}</h2><p>${user.owner ? label('Owner') : title(user.role)}</p></div>
        ${picture(user,['administrator','editor','author'].includes(user.role))}
        ${identity(user)}${profileFields(user)}${languageField()}${currentPassword(true)}${submit('Save profile')}
      </form>
      <form class="pa-card" data-route="/password" method="post">
        <h2>${icon('lock-keyhole')}${label('Change password')}</h2>
        ${username(user)}${currentPassword()}${passwordField()}
        <p>${label('Changing your email or password signs out other sessions and revokes application passwords.')}</p>
        ${submit('Change password')}
      </form>
    </div>
    <div class="pa-stack">
    <section class="pa-card">
      <h2>${icon('shield-check')}${label('Two-step sign-in')}</h2>
      ${factor.enabled?
        `<strong>${label('Authenticator enabled')}</strong>
        <p>${label('Recovery codes left: {count}',{count:factor.remaining})}</p>
        ${factor.remaining<3?'<p role="alert">'+label('Replace your codes before you run out.')+'</p>':''}
        <div class="pa-actions">${action('factor:codes','Replace recovery codes')}${action('factor:disable','Turn off','pa-danger')}</div>`:
        `<p>${label('Use an authenticator app alongside your password when you sign in.')}</p>
        ${action('factor:setup','Set up authenticator','pa-primary')}`}
    </section>
    <section class="pa-card">
      <h2>${icon('monitor')}${label('Signed-in sessions')}</h2>
      ${sessions.map(item=>`<div class="pa-row">
        <div class="pa-person"><strong>${label(item.current?'This session':'Other session')}</strong>
        <p>${label('Signed in {date}',{date:datetime(item.created)})}</p><p>${label('Expires {date}',{date:datetime(item.expires)})}</p></div>
        ${item.current?'':action('session:'+item.id,'Sign out')}
      </div>`).join('')}
      ${sessions.length>1?action('session:others','Sign out all other sessions'):''}
    </section>
    <section class="pa-card">
      <h2>${icon('key-round')}${label('Application passwords')}</h2>
      <p>${label('Give a REST client your content permissions without sharing your sign-in password.')}</p>
      ${apps.map(app=>`<div class="pa-row">
        <div class="pa-person"><strong>${esc(app.name)}</strong><p>${label('Created {date}',{date:new Date(app.created).toLocaleDateString(adminLanguage())})}</p></div>
        ${action('revoke:'+app.id,'Revoke','pa-danger')}
      </div>`).join('')}
      ${action('add-app','New application password','','plus')}
    </section>
    </div>
  </div>`
}

export async function renderPeople(main:HTMLElement,user:User,renderShell:()=>void) {
  const root = document.createElement('div')
  root.className = 'plinth-accounts'
  main.replaceChildren(root)
  const admin = user.role === 'administrator'
  let personal = !admin || location.hash === '#profile'
  let users:Member[] = [], mailEnabled=false
  const filters:Record<string,string> = {search:'',roleFilter:'',statusFilter:''}
  let page = 1
  function drawResults() {
    const query = filters.search.trim().toLowerCase()
    const filtered = users.filter(person=>(person.name+' '+person.email).toLowerCase().includes(query) &&
      (!filters.roleFilter || person.role===filters.roleFilter) &&
      (!filters.statusFilter || person.disabled===(filters.statusFilter==='inactive')))
    const size = 25
    const pages = Math.max(1,Math.ceil(filtered.length/size))
    page = Math.min(page,pages)
    required(root,'.pa-results').innerHTML=results(filtered.slice((page-1)*size,page*size),user,page,pages,filtered.length)
  }
  function selectedPeople() {
    const ids = new Set([...root.querySelectorAll<HTMLInputElement>('[data-member]:checked')].map(el=>el.dataset.member))
    return users.filter(person=>ids.has(person.id))
  }
  function watchForms() {
    for(const form of root.querySelectorAll<HTMLFormElement>('form[data-route]')) watchEdits(form)
  }
  async function draw(message='') {
    document.title=t(personal && !user.local?'My profile':'People')+' — Plinth'
    if (user.local) {
      root.innerHTML = setup()
      watchForms()
      return
    }
    let content
    if (personal) {
      const [{apps},{sessions},factor] = await Promise.all([account<{apps:App[]}>('/apps'),
        account<{sessions:Session[]}>('/sessions'),account<FactorStatus>('/two-factor')])
      content = profile(user,apps,sessions,factor)
    } else {
      const result = await account<Team>('/users')
      users = result.users
      mailEnabled = result.mailEnabled
      content = team(users,user,result.links)
    }
    root.innerHTML = `<header><h1>${label(personal ? 'My profile' : 'People')}</h1>
      <div class="pa-actions">
        ${admin ? action(personal?'team':'profile',personal?'All people':'My profile') : ''}
        ${personal ? action('logout','Sign out') : action('add','Add person')+action('invite','Invite','pa-primary','plus')}
      </div></header>
      <p role="status">${esc(message)}</p>${content}
      <dialog aria-labelledby="pa-title"></dialog>`
    if (!personal) {
      for (const [key,value] of Object.entries(filters)) required<HTMLInputElement|HTMLSelectElement>(root,'[name='+key+']').value=value
      drawResults()
    }
    watchForms()
  }
  function modal(html:string) {
    const dialog = required<HTMLDialogElement>(root,'dialog')
    dialog.innerHTML = html
    const form=dialog.querySelector('form')
    const changed=form?watchEdits(form):()=>false
    dialog.oncancel=event=>{if(!confirmDiscard(changed())) event.preventDefault()}
    dialog.onclose=()=>dialog.replaceChildren()
    if (!dialog.open) dialog.showModal()
    dialog.querySelector<HTMLElement>('input:not([hidden],[readonly]),select,textarea')?.focus()
  }
  function reveal(title:string,description:string,label:string,value:string,notice:string) {
    modal(`<h2 id="pa-title">${esc(title)}</h2><p>${esc(description)}</p>
      <label>${esc(label)}${value.includes('\n')?`<textarea class="pa-codes" rows="10" readonly spellcheck="false">${esc(value)}</textarea>`:`<input readonly value="${esc(value)}">`}</label>
      <div class="pa-actions">${action('copy','Copy','pa-primary')}${action('close','Done')}</div>
      <p role="status"></p>`)
    const dialog = required<HTMLDialogElement>(root,'dialog')
    dialog.querySelector<HTMLInputElement|HTMLTextAreaElement>('input,textarea')!.select()
    dialog.onclose = () => {
      dialog.replaceChildren()
      dialog.onclose = null
      draw(notice).catch(error=>required(root,'[role=status]').textContent=errorMessage(error))
    }
  }
  root.addEventListener('input', event=>{
    if(!(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)) return
    if (!Object.hasOwn(filters,event.target.name)) return
    filters[event.target.name]=event.target.value
    page=1
    drawResults()
  })
  root.addEventListener('change', event=>{
    if(!(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement)) return
    if (event.target.name === 'role') required(root,'#pa-role-info').textContent = t(roles[event.target.value as Role])
    if (event.target.name==='delivery') {
      const form=event.target.form!, invite=form.dataset.route==='/invites'
      required<HTMLButtonElement>(form,'.pa-primary').textContent=t(event.target.value==='email'?
        (invite?'Email invitation':'Email reset link'):(invite?'Create invitation link':'Create reset link'))
    }
    if (!event.target.matches('[data-select-page],[data-member]')) return
    const all=required<HTMLInputElement>(root,'[data-select-page]')
    const boxes=root.querySelectorAll<HTMLInputElement>('[data-member]')
    if (event.target===all) for (const box of boxes) box.checked=all.checked
    const selected=root.querySelectorAll<HTMLInputElement>('[data-member]:checked').length
    all.checked=selected===boxes.length
    all.indeterminate=selected>0 && !all.checked
    const bulk=required<HTMLButtonElement>(root,'[data-account=bulk]')
    bulk.disabled=!selected
    bulk.textContent=t('Change access')+(selected?' ('+selected+')':'')
  })
  root.addEventListener('click', async event=>{
    const button = event.target instanceof Element && event.target.closest<HTMLButtonElement>('[data-account]')
    if (!button) return
    const [key,id] = button.dataset.account!.split(':')
    try {
      if (key === 'close') required<HTMLDialogElement>(root,'dialog').requestClose()
      if (key === 'profile' || key === 'team') {
        if(!confirmDiscard()) return
        personal = key === 'profile'
        history.replaceState(null,'',location.pathname + (personal ? '#profile' : ''))
        await draw()
      }
      if (key === 'add' || key === 'edit' || key === 'invite') modal(editPerson(users.find(u=>u.id===id),key==='invite',mailEnabled))
      if (key==='previous' || key==='next') {
        page+=key==='next'?1:-1
        drawResults()
      }
      if (key==='bulk') modal(changeAccess(selectedPeople()))
      if (key==='remove') {
        const form=button.closest('form')!
        if(!confirmDiscard()) return
        try {modal(removal(await account<Removal>('/users/'+id+'/removal'),users))}
        catch (error) {required(form,'[role=alert]').textContent=errorMessage(error)}
      }
      if (key==='choose-image' || key==='clear-image') {
        const selected=key==='choose-image' ? await (await import('../media/media.ts')).pickMedia('image') : {src:''}
        if (!selected) return
        const name=required<HTMLInputElement>(button.closest('form')!,'[name=name]').value
        button.closest('.pa-picture')!.outerHTML=picture({name,avatar:selected.src},['administrator','editor','author'].includes(user.role))
      }
      if (key === 'copy') {
        const input = required<HTMLInputElement|HTMLTextAreaElement>(root,'dialog input,dialog textarea')
        const status = required(root,'dialog [role=status]')
        try { await navigator.clipboard.writeText(input.value); status.textContent=t('Copied.') }
        catch { input.select(); status.textContent=t('Select Copy from your browser’s Edit menu.') }
      }
      if (key === 'reset') {
        const person = users.find(item=>item.id===id)
        if(!person) return
        modal(`<form data-route="/users/${id}/reset" method="post">
          <div class="pa-actions"><h2 id="pa-title">${label('Create a reset link?')}</h2>${action('close','Cancel')}</div>
          <p>${label('Verify the identity of {name} before sharing the link for {email}. It expires in 30 minutes and replaces their previous link.',{name:person.name,email:person.email})}</p>
          <p>${label('Using the link signs them out everywhere and revokes application passwords.')}</p>
          ${deliveryField(mailEnabled)}
          ${submit('Create reset link')}</form>`)
      }
      if (key === 'cancel-link') modal(`<form data-route="/links/${id}/revoke" method="post">
        <div class="pa-actions"><h2 id="pa-title">${label('Revoke this link?')}</h2>${action('close','Cancel')}</div>
        <p>${label('The recipient will need a new link.')}</p>${submit('Revoke link')}</form>`)
      if (key === 'session') modal(`<form data-route="/sessions/revoke" method="post">
        <div class="pa-actions"><h2 id="pa-title">${label(id==='others'?'Sign out other sessions?':'Sign out this session?')}</h2>${action('close','Cancel')}</div>
        <p>${label('This browser will stay signed in. Application passwords will keep working.')}</p>
        <input type="hidden" name="id" value="${id}">${submit('Sign out')}</form>`)
      if (key === 'logout') {
        if(!confirmDiscard()) return
        await account('/logout',{})
        window.removeEventListener('beforeunload',warnBeforeUnload)
        location.replace('/admin/login')
      }
      if(key==='factor') {
        const heading=id==='setup'?'Set up authenticator':id==='disable'?'Turn off two-step sign-in?':'Replace recovery codes'
        modal(`<form data-route="/two-factor/${id}" method="post">
          <div class="pa-actions"><h2 id="pa-title">${label(heading)}</h2>${action('close','Cancel')}</div>
          <p>${label(id==='setup'?'Confirm your password to get a private setup key.':
            id==='codes'?'Your previous recovery codes will stop working.':'You will only need your password to sign in.')}</p>
          <p>${label('This change signs out all other sessions. Application passwords stay active.')}</p>
          ${username(user)}${currentPassword()}
          ${id==='setup'?'':`<label>${label('Authenticator or recovery code')}<input name="code" autocomplete="one-time-code" maxlength="64" spellcheck="false" required></label>`}
          ${submit(id==='setup'?'Continue':id==='disable'?'Turn off':'Replace recovery codes')}</form>`)
      }
      if (key === 'add-app') modal(`<form data-route="/apps" method="post">
        <div class="pa-actions"><h2 id="pa-title">${label('New application password')}</h2>${action('close','Cancel')}</div>
        <label>${label('Application name')}<input name="name" required maxlength="80" placeholder="${label('Publishing tool')}" autocomplete="off"></label>
        ${username(user)}${currentPassword()}${submit('Generate password')}</form>`)
      if (key === 'revoke') modal(`<form data-route="/apps/${id}/revoke" method="post">
        <div class="pa-actions"><h2 id="pa-title">${label('Revoke password?')}</h2>${action('close','Cancel')}</div>
        <p>${label('This client will lose access immediately.')}</p>${submit('Revoke password')}</form>`)
    } catch (error) { required(root,'[role=status]').textContent = errorMessage(error) }
  })
  root.addEventListener('submit', async event=>{
    event.preventDefault()
    const form = event.target
    if(!(form instanceof HTMLFormElement) || !form.dataset.route) return
    const route = form.dataset.route
    if(route!=='/local-language' && !confirmDiscard(hasEdits(form))) return
    const fields=formValues(form)
    const data:Record<string,unknown> = {...fields}
    if (/^\/users\/[\w-]+$/.test(route)) data.disabled = !!data.disabled
    if (route.endsWith('/remove')) data.version=Number(data.version)
    if (route==='/bulk') {
      data.users=selectedPeople().map(({id,role,disabled})=>({id,role,disabled}))
      data.action=Object.hasOwn(roles,fields.assignment)?'role':data.assignment
      if (data.action==='role') data.role=data.assignment
      delete data.assignment
    }
    const button = required<HTMLButtonElement>(form,'.pa-primary')
    button.disabled = true
    try {
      if (user.local && route==='/local-language') {
        try { saveLocalLanguage(fields.adminLanguage) }
        catch { throw Error(t('This browser could not save your language.')) }
        // Keep partially filled setup inputs in the browser, including the password.
        const setupFields=root.querySelectorAll<HTMLInputElement>('[data-route="/setup"] input')
        renderShell()
        await draw()
        for (const field of setupFields) required(root,'[data-route="/setup"] [name="'+field.name+'"]').replaceWith(field)
        required(root,'[name=adminLanguage]').focus()
        return
      }
      if (route==='/setup') data.adminLanguage=adminLanguage()
      const result = await account<Update>(route,data)
      if(route==='/two-factor/setup' && result.secret && result.qr) {
        return modal(`<form data-route="/two-factor/enable" method="post">
          <div class="pa-actions"><h2 id="pa-title">${label('Set up authenticator')}</h2>${action('close','Cancel')}</div>
          <p>${label('Scan this QR code in your authenticator or enter the key manually. Keep both private.')}</p>
          <img class="pa-qr" src="${esc(result.qr)}" alt="${label('Authenticator setup QR code')}">
          <label>${label('Manual setup key')}<input class="pa-key" readonly spellcheck="false" value="${esc(result.secret)}"></label>
          <label>${label('Six-digit code')}<input name="code" inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code" maxlength="6" required>
            <small>${label('Finish within ten minutes. Use a fresh code each time.')}</small></label>
          ${submit('Turn on two-step sign-in')}</form>`)
      }
      if(result.codes) {
        reveal(t('Save your recovery codes'),t('Store these somewhere safe, away from your device. Each works once. You won’t see them again.'),
          t('Recovery codes'),result.codes.join('\n'),t('Authenticator enabled'))
        return
      }
      if (route==='/profile' && user.email!==result.user?.email) clearRecovery()
      if (route==='/setup' || route==='/profile' && (user.name!==result.user?.name || user.avatar!==result.user?.avatar || user.adminLanguage!==result.user?.adminLanguage)) {
        window.removeEventListener('beforeunload',warnBeforeUnload)
        return location.reload()
      }
      if (result.sent) {
        return await draw(t(route==='/invites'?'Invitation email queued. The link expires {date}.':'Password reset email queued. The link expires {date}.',{date:datetime(result.expires!)}))
      }
      if (result.link) {
        const invite=route==='/invites'
        reveal(t(invite?'Invitation link':'Password reset link'),t('Share this single-use link privately. It expires {date}. No email was sent.',{date:datetime(result.expires!)}),
          t('Link to copy'),location.origin+result.link,t(invite?'Invitation link created.':'Password reset link created.'))
        return
      }
      if (route === '/apps') {
        reveal(t('Save your application password'),t('Copy it now. You won’t see it again. Use it as a Bearer token in the Authorization header.'),
          t('Application password'),result.password!,t('Application password created.'))
        return
      }
      if (result.user?.id === user.id) user = result.user
      await draw(route === '/password' ? t('Password changed.') : route === '/users' ? t('Person added.') :
        route==='/bulk' ? t(result.changed===1?'{count} account updated.':'{count} accounts updated.',{count:result.changed ?? 0}) :
        route.endsWith('/remove') ? t('Account removed.')+(result.reassigned?' '+t('Publish the site to update live bylines.'):'') :
        route==='/sessions/revoke' ? t('Selected sessions signed out.') : route.startsWith('/links/') ? t('Link revoked.') :
        route.endsWith('/revoke') ? t('Application password revoked.') : t('Changes saved.'))
    } catch (error) {
      required(form,'[role=alert]').textContent = errorMessage(error)
      button.disabled = false
    }
  })
  if (admin && !user.local) window.addEventListener('hashchange',()=>{
    if(!confirmDiscard()) {
      history.replaceState(null,'',location.pathname+(personal?'#profile':''))
      return
    }
    personal=location.hash==='#profile'
    document.body.classList.remove('nav-open')
    draw().catch(error=>required(root,'[role=status]').textContent=errorMessage(error))
  })
  await draw()
}
