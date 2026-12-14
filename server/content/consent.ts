import {createHash} from 'node:crypto'
import type {Site} from '../../types/content.ts'
import {privacyURL} from '../../public/admin/privacy-policy.ts'
import {cookieServices,servicePolicy} from '../../public/blocks/cookie-details.ts'
import {translate} from '../../public/site/i18n.ts'
import {escape} from '../../public/site/render.ts'
import {check,record} from '../input.ts'

const containerID=/^GTM-[A-Z0-9]{4,20}$/
const text=(value:unknown,max:number)=>typeof value==='string' && value.length<=max && value.trim().length>0
const optional=(value:unknown,max:number)=>value===undefined || (typeof value==='string' && value.length<=max)

export function validateConsent(input:unknown) {
  check(record(input) && (input.mode==='off' || input.mode==='basic' || input.mode==='advanced'),'Choose a consent mode.')
  const id=input.container
  check((input.mode!=='advanced' && (id===undefined || id==='')) || typeof id==='string' && containerID.test(id),
    'Enter a Google Tag Manager container ID such as GTM-ABC1234. Advanced mode requires an ID.')
  check(text(input.title,120) && text(input.notice,1000),'Enter a cookie heading and notice.')
  check(input.revision===undefined || typeof input.revision==='string' && /^[\w-]{1,100}$/.test(input.revision),'Invalid consent revision.')
  check(Array.isArray(input.categories) && input.categories.length>0 && input.categories.length<=24,
    'Include the necessary category and up to 23 optional categories.')
  const keys=new Set<string>()
  let services=0
  for(const category of input.categories) {
    check(record(category) && text(category.label,80) && text(category.description,500),'Give each cookie category a name and a description.')
    const key=category.key
    check(typeof key==='string' && /^[a-z][a-z0-9_]{0,39}$/.test(key) && !keys.has(key) &&
      key!=='constructor' && key!=='prototype' && (keys.size>0 || key==='necessary'),
      'Start with necessary. Use a unique lower-case key for each category.')
    keys.add(key)
    check(Array.isArray(category.services) && (services+=category.services.length)<=80,'Use up to 80 services in total.')
    for(const service of category.services) {
      check(record(service) && text(service.name,100) && text(service.purpose,500) &&
        optional(service.storage,300) && optional(service.retention,160),
        'Check the service name, purpose, storage and retention.')
      check(service.url===undefined || service.url==='' || servicePolicy(service.url),'Use an HTTPS privacy link without login details.')
    }
  }
}

// Generated once per publication. No visitor requests or identifiers enter this markup.
export function consentHTML(site:Site) {
  const config=site.settings?.consent
  if(!config || config.mode==='off') return ''
  const policy=privacyURL(site)
  const version=createHash('sha256').update(JSON.stringify([config,policy,site.settings?.privacyPageId])).digest('hex').slice(0,24)
  const t=(key:string)=>escape(translate(site,key))
  const link=policy?'<a href="'+escape(policy)+'">'+t('Privacy policy')+'</a>':''
  const notice='<p>'+escape(config.notice)+'</p>'+
    (config.mode==='advanced'?'<p>'+t('Google Tag Manager loads before you choose and may send cookieless requests.')+'</p>':'')+link
  const actions=`<button type="button" data-reject>${t('Reject all')}</button><button type="button" data-accept>${t('Accept all')}</button>`
  const customise=config.categories.some(category=>category.services.length)?t('Services and choices'):t('Customise')
  const categories=config.categories.map(category=>{
    const {key,label,description,services}=category
    const name=key==='necessary'?'<strong>'+escape(label)+'</strong><span>'+t('Required')+'</span>':
      '<label><input type="checkbox" value="'+escape(key)+'" aria-describedby="pc-'+escape(key)+'">'+escape(label)+'</label>'
    return `<section><div>${name}</div><p id="pc-${escape(key)}">${escape(description)}</p>
      ${services.length?'<details><summary>'+t('Services')+' · '+services.map(service=>escape(service.name)).join(', ')+'</summary>'+cookieServices(site,category,escape)+'</details>':''}</section>`
  }).join('')
  const root=site.assetRoot || ''
  return `<link rel="stylesheet" href="${root}/cookie-controls.css">
<div class="plinth-cookies" data-version="${version}" data-mode="${config.mode}" data-container="${escape(config.container || '')}" hidden>
  <aside aria-labelledby="pc-heading" hidden>
    <h2 id="pc-heading">${escape(config.title)}</h2>${notice}
    <div class="pc-actions">${actions}<button type="button" data-customise>${customise}</button></div>
  </aside>
  <button type="button" data-cookie-open hidden>${t('Cookie settings')}</button>
  <dialog aria-labelledby="pc-dialog-title">
    <header><h2 id="pc-dialog-title">${t('Cookie settings')}</h2><button type="button" data-close aria-label="${t('Close')}">×</button></header>
    <div class="pc-body" tabindex="0">${notice}${categories}<p>${t('We save your choice on this device for 180 days. You can change it at any time.')}</p></div>
    <div class="pc-actions">${actions}<button type="button" data-save>${t('Save choices')}</button></div>
  </dialog>
</div><script type="module" src="${root}/cookie-controls.js"></script>`
}
