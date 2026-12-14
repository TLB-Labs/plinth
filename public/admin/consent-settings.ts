import type {ConsentCategory,ConsentService,CookieConsent} from '../../types/content.ts'
import {servicePolicy} from '../blocks/cookie-details.ts'
import {slugify} from '../site/content.ts'
import {escape as esc} from '../site/render.ts'
import {flag,icon,modal,required,select} from './manage-ui.ts'
import {tr} from './settings-i18n.ts'

const templates=[
  ['analytics_storage','Analytics','Allow tools that measure how people use this site.'],
  ['ad_storage','Advertising storage','Allow advertising tools to store information on your device.'],
  ['ad_user_data','Advertising data','Allow user data to be sent to Google for advertising.'],
  ['ad_personalization','Personalised ads','Allow advertising tailored to your interests.'],
  ['functionality_storage','Functionality','Remember settings that help site features work.'],
  ['personalization_storage','Personalisation','Remember preferences to adapt content for you.'],
  ['security_storage','Security','Allow storage to support security features.']
] as const

function category(key:string):ConsentCategory {
  const template=templates.find(row=>row[0]===key)
  return {key,label:template?tr(template[1]):'',description:template?tr(template[2]):'',services:[]}
}
function starter():CookieConsent {
  return {mode:'off',title:tr('Your cookie choices'),notice:tr('Choose which optional services to allow. You can change your choices later.'),
    categories:[{key:'necessary',label:tr('Necessary'),description:tr('Support essential features such as saving your cookie choices.'),services:[]},
      category('analytics_storage')]}
}

type Field=keyof ConsentService|'key'|'description'|'label'|'title'|'notice'|'container'
const field=(key:Field,label:string,value:string|undefined,max:number,options='',lines=0)=>{
  const attributes=`data-consent-field="${key}" maxlength="${max}" ${options}`
  return '<label>'+esc(tr(label))+(lines?
    `<textarea ${attributes} rows="${lines}">${esc(value||'')}</textarea>`:
    `<input ${attributes} value="${esc(value||'')}">`)+'</label>'
}
const button=(key:string,label:string)=>`<button type="button" class="mb ${key.startsWith('remove')?'flat red':''}" data-consent-action="${key}">${icon(key.startsWith('remove')?'trash-2':'plus')}${esc(tr(label))}</button>`
const hint=(key:string)=>'<small>'+esc(tr(key))+'</small>'
function serviceRow(item:ConsentService) {
  return `<details data-consent-service>
    <summary><strong>${esc(item.name||tr('New service'))}</strong></summary>
    <div class="cc-fields">
      ${field('name','Service name',item.name,100,'required')}
      ${field('purpose','Purpose, provider and data used',item.purpose,500,'required',3)}
      <div class="setting-grid">
        ${field('storage','Cookies or other storage (optional)',item.storage,300)}
        ${field('retention','Retention period (optional)',item.retention,160)}
      </div>
      ${field('url','Privacy URL (optional)',item.url,500,'type="url" placeholder="https://"')}
      <div class="m-row">${button('remove-service','Remove service')}</div>
    </div></details>`
}
function categoryRow(item:ConsentCategory) {
  const fixed=item.key==='necessary'
  return `<details data-consent-category>
    <summary><strong>${esc(item.label||tr('New category'))}</strong><code>${esc(item.key)}</code>${fixed?'<span>'+esc(tr('Always on'))+'</span>':''}<span data-service-count></span></summary>
    <div class="cc-fields">
      <div class="setting-grid">
        ${field('label','Category name',item.label,80,'required')}
        ${field('key','Consent key',item.key,40,fixed?'readonly':'required autocapitalize="none" spellcheck="false"')}
      </div>
      ${field('description','Category description',item.description,500,'required',2)}
      <div class="cc-services">${item.services.map(serviceRow).join('')}</div>
      <div class="m-row">${button('add-service','Add service')}${fixed?'':button('remove-category','Remove category')}</div>
    </div></details>`
}

export function consentSettings(config:CookieConsent=starter()) {
  return `<div data-consent>
    ${select('consentMode',tr('Consent mode'),config.mode,[['off',tr('Off')],['basic',tr('Basic')],['advanced',tr('Advanced')]])}
    <small role="status" data-consent-help></small>
    <details data-consent-editor ${config.mode==='off'?'':'open'}>
      <summary>${esc(tr('Banner and categories'))}</summary>
      <div class="cc-fields">
        ${field('container','GTM container ID',config.container,24,'placeholder="GTM-XXXXXXX" autocapitalize="characters" spellcheck="false"')}
        ${hint('Use the uppercase Google Tag Manager ID only. Leave it blank in Basic mode to use the banner without GTM.')}
        ${field('title','Banner heading',config.title,120,'required')}
        ${field('notice','Banner notice',config.notice,1000,'required',3)}
        <h3>${esc(tr('Categories and services'))}</h3>
        ${hint('List only the services you use. Add the Cookie details block to your policy page to show this list.')}
        <div class="cc-categories">${config.categories.map(categoryRow).join('')}</div>
        <div class="cc-add">
          ${select('consentTemplate',tr('Category template'),'',[['',tr('Custom category')],...templates.map(([key,name])=>[key,tr(name)+' · '+key])])}
          ${button('add-category','Add category')}
        </div>
        <small data-consent-size aria-live="polite"></small>
        ${hint('In GTM, check every optional tag on plinth_consent_update. Require plinth_consent.<key> to equal granted for its category.')}
        ${flag('renewConsent',tr('Ask everyone again on the next publication'))}
        ${hint('Publishing changed consent settings already asks visitors again. Use this for changes outside Plinth.')}
      </div>
    </details>
  </div>`
}

const control=(root:Element,key:Field)=>required<HTMLInputElement|HTMLTextAreaElement>(root,'[data-consent-field="'+key+'"]')
const value=(root:Element,key:Field)=>control(root,key).value.trim()
function readCategory(root:Element):ConsentCategory {
  const services=Array.from(root.querySelectorAll('[data-consent-service]'),row=>({
    name:value(row,'name'),purpose:value(row,'purpose'),storage:value(row,'storage')||undefined,
    retention:value(row,'retention')||undefined,url:value(row,'url')||undefined
  }))
  return {key:value(root,'key'),label:value(root,'label'),description:value(root,'description'),services}
}

export function bindConsentSettings(form:HTMLFormElement,previous?:CookieConsent) {
  const panel=required(form,'[data-consent]')
  const mode=required<HTMLSelectElement>(panel,'[name=consentMode]')
  const template=required<HTMLSelectElement>(panel,'[name=consentTemplate]')
  const container=control(panel,'container')
  const editor=required<HTMLDetailsElement>(panel,'[data-consent-editor]')
  const categories=required(panel,'.cc-categories')
  const addCategory=required<HTMLButtonElement>(panel,'[data-consent-action=add-category]')
  const rows=()=>Array.from(categories.querySelectorAll<HTMLDetailsElement>('[data-consent-category]'))
  let edited=false
  function displayMode() {
    const advanced=mode.value==='advanced'
    container.required=advanced
    if(!container.value.trim()) {
      container.value=''
      container.setCustomValidity('')
    }
    const help=required(panel,'[data-consent-help]')
    help.classList.toggle('cc-warning',advanced)
    help.textContent=tr(advanced?'Advanced loads GTM with consent denied by default. Requests can reach Google before visitors choose. A container ID is required.':
      mode.value==='basic'?'Basic waits for an optional choice to be granted before loading GTM.':'The banner and Google Tag Manager are off. You can prepare your settings below.')
  }
  function updateRows() {
    const all=rows(),keys=new Set<string>()
    let total=0
    for(const row of all) {
      const count=row.querySelectorAll('[data-consent-service]').length
      required(row,'[data-service-count]').textContent=count?tr('Services · {count}',{count}):''
      total+=count
      const field=control(row,'key'),key=field.value
      field.setCustomValidity(!/^[a-z][a-z0-9_]{0,39}$/.test(key)?tr('Start with a lowercase letter. Use lowercase letters, numbers and underscores.'):
        keys.has(key) || key==='constructor' || key==='prototype'?tr('Choose a unique consent key that is not reserved.'):'')
      keys.add(key)
    }
    for(const option of template.options) if(option.value) option.disabled=keys.has(option.value)
    if(keys.has(template.value)) template.value=''
    required(panel,'[data-consent-size]').textContent=tr('{categories} of 24 categories · {services} of 80 services',{categories:all.length,services:total})
    addCategory.disabled=template.disabled=all.length>=24
    for(const button of categories.querySelectorAll<HTMLButtonElement>('[data-consent-action=add-service]')) button.disabled=total>=80
  }
  displayMode()
  updateRows()
  mode.onchange=()=>{displayMode();if(mode.value!=='off') editor.open=true}
  panel.addEventListener('invalid',event=>{
    if(event.target instanceof Element) {
      for(let row=event.target.closest('details');row;row=row.parentElement?.closest('details')??null) row.open=true
    }
  },true)
  panel.oninput=event=>{
    const input=event.target
    if(!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)) return
    edited=true
    const key=input.dataset.consentField
    const text=input.value.trim()
    let error=''
    if(input.required && !text) error=tr('Enter a value.')
    if(key==='container' && text && !/^GTM-[A-Z0-9]{4,20}$/.test(text)) error=tr('Enter an uppercase GTM ID, for example GTM-ABC1234.')
    if(key==='url' && text && !servicePolicy(text)) error=tr('Use an HTTPS address without login details.')
    input.setCustomValidity(error)
    if(key==='label' || key==='name' || key==='key') {
      const row=input.closest('details')!
      if(key!=='key') required(row,'summary strong').textContent=text||tr(key==='label'?'New category':'New service')
      if(key!=='name') {
        const id=control(row,'key')
        if(key==='key') delete id.dataset.suggest
        if(id.dataset.suggest) id.value=slugify(text).replace(/[^a-z0-9]+/g,'_').replace(/^[^a-z]+/,'').slice(0,40)
        required(row,'summary code').textContent=id.value
        if(key==='key' || id.dataset.suggest) updateRows()
      }
    }
  }
  panel.onclick=event=>{
    const button=event.target instanceof Element && event.target.closest<HTMLButtonElement>('[data-consent-action]')
    if(!button) return
    const action=button.dataset.consentAction
    const row=button.closest('details')!
    if(action==='add-category' || action==='add-service') {
      const group=action==='add-category'
      const list=group?categories:required(row,'.cc-services')
      list.insertAdjacentHTML('beforeend',group?categoryRow(category(template.value)):serviceRow({name:'',purpose:''}))
      const item=required<HTMLDetailsElement>(list,':scope > details:last-child')
      item.open=true
      if(group) {
        if(!template.value) control(item,'key').dataset.suggest='true'
        template.value=''
      }
      edited=true
      updateRows()
      const first=control(item,group?'label':'name')
      first.focus()
      first.select()
    } else {
      const focus=action==='remove-category'?addCategory:required<HTMLButtonElement>(row.closest('[data-consent-category]')!,'[data-consent-action=add-service]')
      const remove=()=>{row.remove();edited=true;updateRows();focus.focus()}
      if(row.querySelector('[data-consent-service]')) {
        modal(tr('Remove category?'),'<p>'+esc(tr('This also removes the services in this category from your draft.'))+'</p>',tr('Remove category'),remove,{danger:true})
      } else remove()
    }
  }
  return ():CookieConsent|undefined=>{
    if(!edited && mode.value===(previous?.mode??'off')) return
    const renew=required<HTMLInputElement>(panel,'[name=renewConsent]')
    return {mode:mode.value==='advanced'?'advanced':mode.value==='basic'?'basic':'off',
      container:container.value.trim()||undefined,title:value(panel,'title'),notice:value(panel,'notice'),
      revision:renew.checked?crypto.randomUUID():previous?.revision,categories:rows().map(readCategory)}
  }
}
