import type {User} from '../../types/admin.ts'
import {account} from './account-request.ts'
import { adminLanguages, setAdminLanguage, t } from './admin-i18n.ts'

const form = document.querySelector('form')!
const links = document.querySelector('#pa-links')!
const login = form.innerHTML
const params = new URLSearchParams(location.search)
const fragment = new URLSearchParams(location.hash.slice(1))
const kind = fragment.has('invite') ? 'invite' : fragment.has('reset') ? 'reset' : null
if (kind) history.replaceState(null,'','/admin/login')
// Pasting a handoff into an already-open sign-in page changes only its fragment.
window.addEventListener('hashchange',()=>{
  if (/^#(invite|reset)=/.test(location.hash)) location.reload()
})
let challenge='',route = '/login', registration = false, mailEnabled = false
let title='Sign in', description='', submit='Sign in', policy:HTMLAnchorElement|undefined, errorKey=''

// Keep the temporary login choice separate from both account and local editor preferences.
const language=document.querySelector<HTMLSelectElement>('#pa-language')!
const storageKey='plinth:login-language'
let initial='en'
try {initial=sessionStorage.getItem(storageKey) || 'en'} catch {}
for (const [code,name] of Object.entries(adminLanguages)) {
  const option=document.createElement('option')
  option.lang=option.value=code
  option.textContent=name
  language.append(option)
}
language.value=setAdminLanguage(initial)
language.onchange=()=>{
  const code=setAdminLanguage(language.value)
  try {sessionStorage.setItem(storageKey,code)} catch {}
  translateScreen()
}
function translateScreen() {
  document.title=t(title)+' — Plinth'
  form.querySelector('h1')!.textContent=t(title)
  form.querySelector('button')!.textContent=t(submit)
  if (description) form.querySelector('[data-description]')!.textContent=t(description)
  if (errorKey) form.querySelector('[role=alert]')!.textContent=t(errorKey)
  for (const node of form.querySelectorAll<HTMLElement>('[data-label]')) node.textContent=t(node.dataset.label!)
  language.previousElementSibling!.textContent=t('Language')
  if (policy) policy.textContent=t('Privacy policy')
  links.replaceChildren()
  function addLink(path:string,label:string) {
    const a=document.createElement('a')
    a.href='/admin/login'+path
    a.textContent=t(label)
    if (links.childNodes.length) links.append(' · ')
    links.append(a)
  }
  if (route==='/login') {
    addLink('?recover','Forgot your password?')
    if (registration) addLink('?register','Create an account')
  } else addLink('','Back to sign in')
}
translateScreen()

function openWorkspace(user:User) {
  const next = params.get('next') || ''
  const safe = /^\/admin(?:\/[a-z-]+)?(?:\?[^#]*)?$/.test(next) && !next.startsWith('/admin/login')
  location.replace(user.role === 'subscriber' ? '/admin/people' : safe ? next : '/admin/dashboard')
}
function signIn(message='') {
  route = '/login'
  errorKey=''
  history.replaceState(null,'','/admin/login')
  title=submit='Sign in'
  description=message
  form.innerHTML = login
  if (message) {
    const status = document.createElement('p')
    status.setAttribute('role','status')
    status.dataset.description=''
    form.querySelector('h1')!.after(status)
  }
  translateScreen()
  form.querySelector<HTMLInputElement>('[name=email]')!.focus()
}
function screen(path:string,heading:string,help:string,fields:string,button:string) {
  route = path
  errorKey=''
  title=heading
  description=help
  submit=button
  form.innerHTML = `<h1></h1><p data-description></p>${fields}<p role="alert"></p>
    <button class="pa-primary"></button>`
  translateScreen()
  form.querySelector('input')!.focus()
}

function showError(error:unknown) {
  errorKey=error instanceof Error && 'messageKey' in error && typeof error.messageKey==='string'?error.messageKey:''
  form.querySelector('[role=alert]')!.textContent=error instanceof Error?error.message:String(error)
}

form.addEventListener('submit', async event => {
  event.preventDefault()
  const button = form.querySelector('button')!
  button.disabled = true
  try {
    const data = Object.fromEntries(new FormData(form))
    if ('repeat' in data) {
      if (data.password!==data.repeat) {
        const messageKey='Enter the same password in both fields.'
        throw Object.assign(Error(t(messageKey)),{messageKey})
      }
      delete data.repeat
    }
    if (route==='/redeem') Object.assign(data,{kind,token:fragment.get(kind!)})
    if(route==='/challenge') data.challenge=challenge
    const result = await account<{user:User}|{challenge:string}|{ok:true}>(route,data)
    if ('challenge' in result) {
      challenge=result.challenge
      return screen('/challenge','Two-step sign-in','Enter the six digits from your authenticator or one recovery code. You have five minutes.',
        '<label><span data-label="Authenticator or recovery code"></span><input name="code" autocomplete="one-time-code" maxlength="64" autocapitalize="off" spellcheck="false" required></label>','Verify and sign in')
    }
    if ('user' in result) return openWorkspace(result.user)
    if (route==='/redeem') {
      fragment.delete(kind!)
      signIn('Password saved. Sign in with the email address linked to your account.')
    } else if (route==='/recover') {
      signIn(mailEnabled?
        'If an active account matches, check your inbox for a reset link. An existing link stays valid. If you need help, contact the site administrator.':
        'If an eligible account matches, the site administrator can now see your request. Contact them privately for a reset link. No email was sent.')
    } else {
      signIn('Sign in with your email and password. If you already had an account, your existing password still works.')
    }
  } catch (error) {
    showError(error)
    button.disabled = false
    form.querySelector<HTMLInputElement>('[name=password],[name=code]')?.select()
  }
})

const email = '<label><span data-label="Email address"></span><input type="email" name="email" autocomplete="username" maxlength="254" required></label>'
const password = `<label><span data-label="New password"></span><input type="password" name="password" autocomplete="new-password" minlength="15" maxlength="256" required>
  <small data-label="Use at least 15 characters."></small></label>
  <label><span data-label="Confirm password"></span><input type="password" name="repeat" autocomplete="new-password" maxlength="256" required></label>`
try {
  const state = await account()
  registration = state.registration
  mailEnabled = state.mailEnabled
  if (state.privacyURL) {
    policy=document.createElement('a')
    policy.href=state.privacyURL
    policy.textContent=t('Privacy policy')
    policy.target='_blank'
    policy.rel='noopener noreferrer'
    const note=document.createElement('p')
    note.append(policy)
    links.after(note)
  }
  if (kind) {
    screen('/redeem',kind==='invite'?'Accept invitation':'Reset password',
      kind==='invite'?'Set a password for your new Plinth account.':'This signs you out everywhere and revokes application passwords.',
      password,kind==='invite'?'Create account':'Save password')
  } else if (state.user) openWorkspace(state.user)
  else if (params.has('recover')) {
    screen('/recover','Request a reset',mailEnabled?
      'Enter your sign-in email to request a single-use password reset link. Links expire after 30 minutes.':
      'Ask a site administrator for a private reset link. Plinth does not send email. Site owners can recover access from the local command line.',email,'Request reset')
  } else if (params.has('register')) {
    if (registration) screen('/register','Create an account','Join this site as a subscriber. You can update your profile after signing in.',
      '<label><span data-label="Display name"></span><input name="name" autocomplete="name" maxlength="100" required></label>'+email+password,'Create account')
    else signIn('Registration is closed. Contact a site administrator to request an invitation.')
  } else if (registration) translateScreen()
} catch (error) { showError(error) }
