import type {Design,StyleHistory,StyleRevision} from '../../types/design.ts'
import type {Site} from '../../types/content.ts'
import type {EditorState,Commit} from '../../types/admin.ts'
import {adminLanguage} from '../admin/admin-i18n.ts'
import {dt} from './design-i18n.ts'
import {elementRules,validDesign} from './design.ts'
import {bookPreview,bookSamples} from './style-book.ts'
import {dateLabel} from '../site/content.ts'
import {icon,include,required} from '../admin/manage-ui.ts'
import {escape as esc,themeCSS} from '../site/render.ts'
import {toneFilter,toneDefinitions,tonesFor} from '../site/tones.ts'
import {images} from '../blocks/model.ts'

const groups:Record<string,[string,...(keyof Design)[]]>={
  colors:['Colors','paper','ink','accent'],
  typography:['Typography','heading','body'],
  palette:['Color palette','palette'],
  duotones:['Duotone presets','duotones'],
  elements:['Blocks and elements','elements'],
  css:['Additional CSS','customCSS']
}
const fields:Record<string,string>={paper:'Background',ink:'Text',accent:'Accent',heading:'Heading font',body:'Body font'}
const defaults:Design={palette:[],duotones:[],elements:{}}
const keys=(group:string)=>{const [, ...keys]=groups[group];return keys}
const different=(a:Design,b:Design,key:keyof Design)=>JSON.stringify(a?.[key]??defaults[key]??'')!==JSON.stringify(b?.[key]??defaults[key]??'')

export function changedStyles(current:Design={},prior:Design={}) {
  return Object.keys(groups).filter(name=>keys(name).some(key=>different(current,prior,key)))
}

// Restore only known fields. A missing value in the revision restores theme inheritance.
export function restoreStyles<T extends Pick<Site,'styles'>,P extends Design>(site:T,prior:P,selected:ReadonlySet<string>) {
  const styles={...site.styles}
  for(const name of Object.keys(groups)) {
    if(!selected.has(name)) continue
    for(const key of keys(name)) {
      if(prior[key]==null) delete styles[key]
      else Object.assign(styles,{[key]:structuredClone(prior[key])})
    }
  }
  return {...site,styles}
}

function description(group:string,current:Design,prior:Design) {
  if(group==='elements') {
    return Object.entries(elementRules).filter(([key])=>JSON.stringify(current.elements?.[key])!==JSON.stringify(prior.elements?.[key]))
      .map(([,rule])=>dt(rule[0])).join(', ')
  }
  if(group==='palette' || group==='duotones') return prior[group]?.map(p=>p.name).join(', ') || dt('Theme default')
  return keys(group).filter(key=>fields[key] && different(current,prior,key)).map(key=>dt(fields[key])).join(', ')
}

function options(current:Design,prior:Design,changes:string[]) {
  if(!changes.length) return '<p>'+esc(dt('These styles match the current draft.'))+'</p>'
  return '<fieldset><legend>'+esc(dt('Choose what to restore'))+'</legend>'+changes.map(name=>{
    const detail=description(name,current,prior)
    return '<label class="m-flag"><input type="checkbox" data-style-group="'+name+'" checked><span>'+esc(dt(groups[name][0]))+
      (detail?'<small>'+esc(detail)+'</small>':'')+'</span></label>'
  }).join('')+'</fieldset>'+
    (changes.includes('css')?'<details><summary>'+esc(dt('Revision CSS'))+'</summary><pre>'+esc(prior.customCSS || dt('No additional rules.'))+'</pre></details>':'')
}

function timeline(site:Site,items:StyleRevision[]) {
  const dates={settings:{...site.settings,language:adminLanguage()==='en'?'en-GB':adminLanguage()}}
  return items.map(({created,actor,theme,styles,id},i)=>{
    const date=created?dateLabel(dates,created,true):dt('Starting styles')
    const name=[actor,theme].filter(Boolean).join(' · ')
    const colors=[styles.paper,styles.ink,styles.accent].filter(Boolean)
    return '<label class="m-flag"><input type="radio" name="revision" value="'+i+'" '+(i?'':'checked')+'>'+
      '<span>'+esc(date)+'<small>'+esc(name)+' · #'+esc(id)+'</small></span>'+
      '<span class="sh-chips" aria-hidden="true">'+colors.map(color=>'<i style="background:'+color+'"></i>').join('')+'</span></label>'
  }).join('')
}

function toneSamples(site:Site) {
  const tones=tonesFor(site,false)
  if(!tones.length) return ''
  const filters=new Map<string,string>()
  const samples=tones.map(tone=>'<figure><img loading="lazy" src="'+images[0]+'" alt="" style="filter:'+toneFilter(tone,filters)+'">'+
    '<figcaption>'+esc(tone.name)+'</figcaption></figure>').join('')
  return '<div class="sb-colors sb-tone-samples">'+samples+'</div>'+toneDefinitions(filters)
}

export function openStyleHistory({current,theme,history,dirty,commit,api}:{
  current:EditorState,theme:string,history:StyleHistory,dirty:boolean,commit:Commit
  api:(path:string,data:object)=>Promise<unknown>
}) {
  const {site,fonts}=current,base=site.styles||{}
  const rows=history.revisions.filter((r,i)=>r.styles && validDesign(r.styles) && (i || changedStyles(base,r.styles).length))
  include('style-book')
  include('style-history')
  const dialog=document.createElement('dialog')
  dialog.className='style-book style-history'
  dialog.setAttribute('aria-label',dt('Style history'))
  dialog.innerHTML='<header><strong>'+icon('history',18)+esc(dt('Style history'))+'</strong><span class="sb-theme">'+esc(site.theme)+'</span>'+
    '<button type="button" class="mb flat" data-done>'+esc(dt('Close'))+'</button>'+
    '<button type="button" class="mb primary" data-restore disabled>'+esc(dt('Restore to draft'))+'</button></header>'+
    '<div class="sb-main m-form"><div class="sb-preview"></div><section class="sb-editor" aria-label="'+esc(dt('Revisions'))+'">'+
    '<div class="sb-choices" role="group" aria-label="'+esc(dt('Compare styles'))+'">'+
    '<button type="button" data-current>'+esc(dt('Current draft'))+'</button><button type="button" data-prior>'+esc(dt('Restore preview'))+'</button></div>'+
    '<div class="sb-controls"><p role="status" class="sh-status"></p><button type="button" class="mb" hidden data-reload>'+esc(dt('Reload Appearance'))+'</button>'+
    (rows.length?'<fieldset><legend>'+esc(dt('Revisions'))+'</legend><div class="sh-timeline">'+timeline(site,rows)+'</div></fieldset>':
      '<p>'+esc(dt('No earlier styles yet. Save a change to global styles to start the history.'))+'</p>')+
    '<div class="sh-options"></div><p>'+esc(dt('Only the selected styles change. Your theme, pages and published site stay as they are.'))+'</p></div></section></div>'
  const find=<T extends HTMLElement=HTMLElement>(query:string)=>required<T>(dialog,query)
  const {stage,sheet,rules,resize,group}=bookPreview(dialog,site)
  sheet.inert=true
  const restore=find<HTMLButtonElement>('[data-restore]'),close=find<HTMLButtonElement>('[data-done]'),reload=find<HTMLButtonElement>('[data-reload]'),status=find('.sh-status')
  const original=find<HTMLButtonElement>('[data-current]'),preview=find<HTMLButtonElement>('[data-prior]'),controls=find('.sh-options')
  const approved=new Set([base.customCSS])
  let prior:Design|undefined,selected=new Set<string>(),compare=false,stale=current.version!==history.version,saving=false,checking=false
  let warning=''
  function update() {
    const notice=stale && dirty?dt('A newer draft exists. Close history and copy your unsaved Appearance changes before reloading.'):
      stale?dt('A newer draft exists. Reload Appearance before restoring styles.'):
      dirty?dt('You have unsaved Appearance changes. Close history and save them before restoring.'):
      checking?dt('Checking CSS…'):warning
    status.textContent=notice
    reload.hidden=!stale || dirty
    original.setAttribute('aria-pressed',String(compare))
    preview.setAttribute('aria-pressed',String(!compare))
    preview.disabled=!prior
    restore.disabled=stale || dirty || saving || checking || compare || !selected.size
    const sample=compare || !prior?site:restoreStyles(site,prior,selected)
    rules.textContent=themeCSS({...sample,fonts},theme)
    sheet.innerHTML=bookSamples(group.value,sample)+(['Media','Overview'].includes(group.value)?toneSamples(sample):'')
  }
  async function choose(index:number) {
    prior=rows[index].styles
    const changes=changedStyles(base,prior)
    controls.innerHTML=options(base,prior,changes)
    selected=new Set(changes)
    compare=false
    warning=''
    const source=prior.customCSS
    checking=!!source && !approved.has(source)
    if(checking) selected.delete('css')
    const css=controls.querySelector<HTMLInputElement>('[data-style-group=css]')
    if(css) css.disabled=checking
    update()
    if(!checking || !css) return
    try {
      await api('styles/check',{css:source})
      approved.add(source)
      if(!dialog.open || prior!==rows[index].styles) return
      selected.add('css')
      css.disabled=false
    } catch {
      if(!dialog.open || prior!==rows[index].styles) return
      css.checked=false
      warning=dt('This revision’s CSS could not be verified. You can still restore the other styles.')
    }
    checking=false
    update()
  }
  original.onclick=()=>{compare=true;update()}
  preview.onclick=()=>{compare=false;update()}
  group.onchange=()=>{stage.scrollTop=0;update()}
  dialog.onchange=e=>{
    if(!(e.target instanceof HTMLInputElement)) return
    if(e.target.name==='revision') return choose(Number(e.target.value))
    const key=e.target.dataset.styleGroup
    if(!key) return
    if(e.target.checked) selected.add(key)
    else selected.delete(key)
    compare=false
    update()
  }
  close.onclick=()=>dialog.close()
  reload.onclick=()=>location.reload()
  dialog.oncancel=e=>{if(saving) e.preventDefault()}
  dialog.onclose=()=>{
    dialog.remove()
    document.querySelector<HTMLElement>('[data-do=style-history]')?.focus()
  }
  restore.onclick=async()=>{
    if(restore.disabled || !prior) return
    saving=true
    close.disabled=restore.disabled=true
    find('.sb-main').inert=true
    try {
      await commit(restoreStyles(site,prior,selected),{message:dt('Styles restored to draft')})
      dialog.close()
    } catch(error) {
      stale=!!error && typeof error==='object' && 'status' in error && error.status===409
      warning=dt('Styles could not be restored. Check the selected settings and try again.')
      saving=close.disabled=false
      find('.sb-main').inert=false
      update()
      status.scrollIntoView({block:'nearest'})
    }
  }
  document.body.append(dialog)
  dialog.showModal()
  resize()
  if(rows.length) choose(0)
  else {compare=true;update()}
}
