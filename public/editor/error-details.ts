import {t} from '../admin/admin-i18n.ts'

const actions=new Map([
  ['draft','Save draft'],['publish','Publish site'],['publishEntry','Publish entry'],
  ['load','Load draft'],['entry','Edit entry']
])

// Only exact, static validation text is safe to share. Other messages can
// contain arbitrary plugin output, draft text, names, private links or keys.
const publicMessages=new Set([
  'Enter a title.','Enter a title and choose a valid content type',
  'Use lower-case letters, numbers and single hyphens between words.',
  'This URL slug is reserved by Plinth. Choose another slug.',
  'Another entry already uses this URL slug. Change the slug or parent and check Trash.',
  'Choose a unique, non-reserved URL','A page URL conflicts with another route',
  'Choose a valid parent page','This would create a circular parent relationship.',
  'Set a password on the Publishing tab.','Set the page password first',
  'Choose an active author','The home page must be public and available',
  'Choose a media file from the library','Choose a valid date',
  'Check global styles, palette names and element settings.',
  'The draft exceeds the site storage limit','The server returned an unexpected response.'
])

export function errorReport(error:unknown,action?:string) {
  const details=error && typeof error==='object'?error:{}
  if(action===undefined && 'reportAction' in details && typeof details.reportAction==='string') action=details.reportAction
  const status='status' in details && typeof details.status==='number' && Number.isInteger(details.status) && details.status>=100 && details.status<=599 ? details.status : null
  let message='The action could not be completed.'
  let next='Check the message on screen and try again.'
  if('paused' in details && details.paused===true) {
    message='Draft changes overlap.'
    next='Choose Review edits and resolve the conflict before saving.'
  } else if(status===401) {
    message='Sign-in is required.'
    next='Sign in again in another tab, then retry.'
  } else if(status===403) {
    message='Access was denied.'
    next='Check your permissions with a site administrator before retrying.'
  } else if(status===404) {
    message='The requested item was not found.'
    next='Check that the item is still available before trying again.'
  } else if(status===409) {
    message='The request conflicts with the current site state.'
    next='Keep a copy of unsaved work and review the latest changes before retrying.'
  } else if(status===413) {
    message='The request was too large.'
    next='Reduce the size of the content and try again.'
  } else if(status===429) {
    message='Too many requests were made.'
    next='Wait a few minutes before retrying.'
  } else if(status && status>=500) {
    message='The server could not complete the request.'
    next='Wait briefly and retry. If this continues, contact the site administrator.'
  } else if(status===400 || status===422) {
    message='The server rejected the changes.'
    next='Review the validation message and correct the issue before retrying.'
  } else if(!status && error instanceof TypeError) {
    message='No confirmation was received.'
    next='Keep this tab open, check the connection and try again.'
  }
  if('message' in details && typeof details.message==='string' && publicMessages.has(details.message)) message=details.message
  if(action==='publish' || action==='publishEntry') next='Check the live site and History before publishing again. '+next
  return ['Action · '+(actions.get(action??'')||'Dashboard action'),'Message · '+message,
    'HTTP status · '+(status??'Unavailable'),'Next step · '+next].join('\n')
}

export function appendErrorDetails(container:Pick<ParentNode,'append'>,error:unknown,action?:string) {
  const report=errorReport(error,action)
  const details=document.createElement('details')
  details.className='error-details'
  details.innerHTML='<summary></summary><pre tabindex="-1"></pre>'+
    '<button type="button"></button><span role="status"></span>'
  const output=details.querySelector('pre')!
  const feedback=details.querySelector('span')!
  const copy=details.querySelector('button')!
  details.querySelector('summary')!.textContent=t('Error details')
  copy.textContent=t('Copy details')
  output.textContent=report
  copy.onclick=async()=>{
    try {
      await navigator.clipboard.writeText(report)
      feedback.textContent=t('Details copied.')
    } catch {
      output.focus()
      window.getSelection()?.selectAllChildren(output)
      feedback.textContent=t('Details selected. Use your device’s Copy command.')
    }
  }
  container.append(details)
}
