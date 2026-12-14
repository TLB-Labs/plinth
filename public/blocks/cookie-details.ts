import type {ConsentCategory,Site} from '../../types/content.ts'
import type {Escape} from '../../types/blocks.ts'
import {translate} from '../site/i18n.ts'

export function servicePolicy(url:unknown):url is string {
  if(typeof url!=='string' || url.length>500 || !/^https:\/\/[^/?#]+/i.test(url) || /[\s\\<>"'\x00-\x1f\x7f]/.test(url)) return false
  try {
    const parsed=new URL(url)
    return !parsed.username && !parsed.password && !url.split('/')[2].includes('@')
  } catch {return false}
}

export function cookieServices(site:Site,category:ConsentCategory,escape:Escape):string {
  if(!category.services.length) return ''
  const detail=(key:string,value?:string)=>value?.trim()?'<div><dt>'+escape(translate(site,key))+'</dt><dd>'+escape(value)+'</dd></div>':''
  return '<ul class="cookie-services" role="list">'+category.services.map(service=>{
    const details=detail('Storage',service.storage)+detail('Retention',service.retention)
    const policy=servicePolicy(service.url)?'<a href="'+escape(service.url)+'" rel="external noreferrer" aria-label="'+
      escape(translate(site,'Privacy policy for {service}',{service:service.name}))+'">'+escape(translate(site,'Privacy policy'))+'</a>':''
    return '<li><strong>'+escape(service.name)+'</strong><p>'+escape(service.purpose)+'</p>'+
      (details?'<dl>'+details+'</dl>':'')+policy+'</li>'
  }).join('')+'</ul>'
}

export function cookieDetails(site:Site|undefined,escape:Escape,label?:string) {
  const consent=site?.settings?.consent
  if(!site || !consent || !['basic','advanced'].includes(consent.mode) || !consent.categories.length) return ''
  const t=(key:string)=>escape(translate(site,key))
  return consent.categories.map(category=>'<section><div class="cookie-heading"><h2>'+escape(category.label)+'</h2>'+
    '<span>'+t(category.key==='necessary'?'Required':'Optional')+'</span></div><p>'+escape(category.description)+'</p>'+
    cookieServices(site,category,escape)+'</section>').join('')+
    '<button type="button" data-cookie-open hidden>'+(label?.trim()?escape(label):t('Cookie settings'))+'</button>'
}

export const cookieDetailsCSS=`
.site .cookie-details {display:grid;gap:1.25em;line-height:1.55;text-align:start;overflow-wrap:anywhere;--cookie-line:color-mix(in srgb,currentColor 21%,transparent)}
.site .cookie-details :where(section,li,dl,dd,h2,p,ul) {min-width:0;margin:0}
.site .cookie-details>section {display:grid;gap:.65em}
.site .cookie-details .cookie-heading {display:flex;flex-wrap:wrap;align-items:center;gap:.4em .8em}
.site .cookie-details h2 {font-size:1.3em;line-height:1.25}
.site .cookie-details .cookie-heading span {font-size:.84em;font-weight:600;border:1px solid var(--cookie-line);border-radius:1em;padding:.12em .65em}
.site .cookie-details :where(p,dd) {white-space:pre-line}
.site .cookie-details .cookie-services {list-style:none;padding:0;border:1px solid var(--cookie-line);border-radius:12px}
.site .cookie-details .cookie-services>li {display:grid;gap:.35em;justify-items:start;padding:1em 1.15em}
.site .cookie-details li+li {border-block-start:1px solid var(--cookie-line)}
.site .cookie-details dl {display:flex;flex-wrap:wrap;gap:.6em 2em;margin-block:.3em;width:100%}
.site .cookie-details dl>div {min-width:0;flex:1 1 13em}
.site .cookie-details dt {font-size:.9em;font-weight:600}
.site .cookie-details a {text-decoration:underline;text-underline-offset:.2em}
.site .cookie-details [data-cookie-open] {justify-self:start;padding:.65em 1em;border:1px solid currentColor;border-radius:8px;font-weight:600}
.site .cookie-details [data-cookie-open][hidden] {display:none}
.site .cookie-details [data-cookie-open]:hover {background:color-mix(in srgb,currentColor 8%,transparent)}
.site .cookie-details :focus-visible {outline:2px solid currentColor;outline-offset:3px}
`
