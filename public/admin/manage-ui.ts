import {escape as esc} from '../site/render.ts'
import {t} from './admin-i18n.ts'
import {appendErrorDetails} from '../editor/error-details.ts'
import type {ReplacementImpact} from '../../types/transfer.ts'

export function replacementSummary({removed,overwritten,unpublished,bytes,shared,templates,downgrades}:ReplacementImpact) {
  return [
    'Current draft entries removed: '+removed+' · overwritten: '+overwritten+' · affected entries with unpublished work: '+unpublished+'.',
    shared.length && 'Shared changes: '+shared.join(', ')+'.',
    templates.length && 'Site templates: '+templates.join(', ')+'.',
    downgrades.length && 'Package downgrades: '+downgrades.map(pkg=>pkg.kind+' '+pkg.id+' '+pkg.from+' → '+pkg.to).join(', ')+'.',
    'Plinth will keep the current saved draft as a recovery copy ('+bytes.toLocaleString()+' bytes). Unsaved edits in other tabs can be lost. Ask everyone to save before you continue.'
  ].filter(Boolean).join(' ')
}

export function required<T extends Element=HTMLElement>(scope:ParentNode,selector:string) {
  const element=scope.querySelector<T>(selector)
  if(!element) throw Error('Missing element '+selector)
  return element
}
export const errorMessage=(error:unknown)=>error instanceof Error?error.message:String(error)

export const icon=(name:string,size=17)=>'<i class="mi" style="--mask:var(--plinth-'+name+',url(/icons/'+name+'.svg));--size:'+size+'px" aria-hidden="true"></i>'
export const action=(doThis:string,label:string,symbol?:string,cls='')=>'<button type="button" class="mb '+cls+'" data-do="'+esc(doThis)+'" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+(symbol?icon(symbol):'')+(cls.includes('icon-only')?'':esc(label))+'</button>'
export const link=(url:string,label:string,symbol?:string,cls='')=>'<a class="mb '+cls+'" href="'+esc(url)+'">'+(symbol?icon(symbol):'')+esc(label)+'</a>'
export const heading=(title:string,actions='')=>'<div class="m-head"><h1>'+esc(title)+'</h1><div class="m-row">'+actions+'</div></div>'
export const empty=(title:string,description:string,button='',symbol='files')=>'<div class="m-empty">'+icon(symbol,24)+'<h2>'+esc(title)+'</h2><p>'+esc(description)+'</p>'+button+'</div>'
export const input=(key:string,label:string,value:string|number='',extra='')=>'<label>'+esc(label)+'<input name="'+key+'" value="'+esc(value)+'" '+extra+'></label>'
export const option=(value:string,label:string,current?:string)=>'<option value="'+esc(value)+'" '+(value===current?'selected':'')+'>'+esc(label)+'</option>'
export const select=(key:string,label:string,current:string|undefined,values:string[][])=>'<label>'+esc(label)+'<select name="'+key+'">'+values.map(([value,text])=>option(value,text,current)).join('')+'</select></label>'
export const flag=(key:string,label:string,checked?:boolean)=>'<label class="m-flag"><input type="checkbox" name="'+key+'" '+(checked?'checked':'')+'>'+esc(label)+'</label>'
let timer:ReturnType<typeof setTimeout>|undefined
export function notify(message:unknown,error=false) {
  const node=required(document,'#notice')
  node.hidden=false
  node.setAttribute('role',error?'alert':'status')
  node.classList.toggle('error',error)
  clearTimeout(timer)
  if(error) {
    const text=document.createElement('span')
    text.textContent=errorMessage(message)
    const dismiss=document.createElement('button')
    dismiss.type='button'
    dismiss.className='notice-dismiss'
    dismiss.textContent=t('Dismiss')
    dismiss.onclick=()=>node.hidden=true
    node.replaceChildren(text,dismiss)
    appendErrorDetails(node,message,undefined)
  } else {
    node.textContent=String(message)
    timer=setTimeout(()=>node.hidden=true,3700)
  }
}
export function formValues(form:HTMLFormElement) {
  const values:Record<string,string>={}
  for(const [key,value] of new FormData(form)) if(typeof value==='string') values[key]=value
  return values
}
// Only enrolled editors count. Redrawing a saved form replaces its baseline.
const edits=new WeakMap<HTMLElement,()=>boolean>()
export function fieldValues(root:HTMLElement) {
  return Array.from(root.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>('input,select,textarea'),
    field=>field instanceof HTMLInputElement && field.type==='checkbox'?field.checked:field.value)
}
export function watchEdits(root:HTMLElement,read=()=>JSON.stringify(fieldValues(root))) {
  const saved=read()
  const changed=()=>read()!==saved
  root.dataset.watchEdits=''
  edits.set(root,changed)
  return changed
}
export function hasEdits(except?:HTMLElement) {
  return [...document.querySelectorAll<HTMLElement>('[data-watch-edits]')].some(root=>root!==except && edits.get(root)?.())
}
export function confirmDiscard(changed=hasEdits()) {
  return !changed || confirm(t('Discard unsaved changes?'))
}
export function warnBeforeUnload(event:BeforeUnloadEvent) {
  if(hasEdits()) {event.preventDefault();event.returnValue=true}
}
export function modal(title:string,body:string,button:string,submit:(values:Record<string,string>,form:HTMLFormElement)=>unknown,{danger=false,wide=false,protect=false}={}) {
  const el=document.createElement('dialog')
  el.className='m-dialog'+(wide?' wide':'')
  el.setAttribute('aria-label',title)
  el.innerHTML=`<form class="m-form">
    <div class="m-row"><h2>${esc(title)}</h2><button type="button" data-close class="mb icon-only flat" aria-label="${esc(t('Close'))}">${icon('x')}</button></div>
    <div class="m-fields">${body}</div>
    <div role="alert"></div>
    <footer><button type="button" class="mb" data-close>${esc(t('Cancel'))}</button><button class="mb ${danger?'danger':'primary'}">${esc(button)}</button></footer></form>`
  const form=required<HTMLFormElement>(el,'form')
  const changed=protect && document.getElementById('workspace-header')?watchEdits(form):()=>false
  el.oncancel=event=>{if(!confirmDiscard(changed())) event.preventDefault()}
  el.querySelectorAll<HTMLButtonElement>('[data-close]').forEach(b=>b.onclick=()=>{if(confirmDiscard(changed())) el.close()})
  form.onsubmit=async e=>{
    e.preventDefault()
    const confirm=required<HTMLButtonElement>(form,'footer button:last-child')
    if(confirm.disabled) return
    confirm.disabled=true
    try {
      await submit(formValues(form),form)
      el.close()
    } catch(err) {
      const alert=required(form,'[role=alert]')
      alert.textContent=errorMessage(err)
      appendErrorDetails(alert,err,undefined)
    }
    finally {confirm.disabled=false}
  }
  document.body.append(el)
  el.onclose=()=>el.remove()
  el.showModal()
  return el
}
export function include(name:string) {
  const path=new URL(name+'.css',import.meta.url).pathname
  if(document.querySelector('link[href="'+path+'"]')) return
  const link=document.createElement('link')
  link.rel='stylesheet'
  link.href=path
  document.head.append(link)
}
