import type {Block,Icon} from '../../types/blocks.ts'
import type {Entry} from '../../types/content.ts'
import {api} from '../content/entry.ts'
import {escape as esc} from '../site/render.ts'
import {bt} from './builder-i18n.ts'

type Options={
  page:Entry
  version:number
  selected?:Block
  label:(block:Block)=>string
  icon:Icon
  apply:(blocks:Block[])=>void
}

export function parseSource(source:string):unknown[] {
  const blocks:unknown=JSON.parse(source)
  if (!Array.isArray(blocks)) throw Error(bt('Use a JSON array of blocks.'))
  return blocks
}

export function layerIndex(source:string,id:string) {
  if (!id) return 0
  for (const match of source.matchAll(/"id"\s*:\s*"([\w-]+)"/g)) {
    if (match[1]===id) return match.index
  }
  return -1
}

export function codeEditor({page,version,selected,label,icon,apply}:Options) {
  const original=JSON.stringify(page.children,null,2)
  const dialog=document.createElement('dialog')
  dialog.className='code-editor'
  dialog.setAttribute('aria-label',bt('Code editor'))
  function options(items:Block[],depth=0):string {
    return items.map(item=>{
      const detail=item.text?.trim().replace(/\s+/g,' ').slice(0,50)
      return '<option value="'+esc(item.id)+'">'+'  '.repeat(depth)+esc(label(item))+
        (detail?' · '+esc(detail):'')+'</option>'+(item.children?options(item.children,depth+1):'')
    }).join('')
  }
  const tool=(key:string,symbol:string,title:string)=>'<button type="button" data-source="'+key+'" title="'+bt(title)+
    '" aria-label="'+bt(title)+'">'+icon(symbol,15)+'<span>'+bt(title)+'</span></button>'
  dialog.innerHTML='<header>'+icon('code-xml',19)+'<strong>'+bt('Code editor')+'</strong><span class="truncate">'+esc(page.title)+'</span>'+
    '<button type="button" class="icon-btn" data-close aria-label="'+bt('Close code editor')+'">'+icon('x',18)+'</button></header>'+
    '<div class="source-tools">'+icon('list-tree',16)+'<select aria-label="'+bt('Jump to layer')+'"><option value="">'+bt('Start of document')+
    '</option>'+options(page.children)+'</select>'+tool('format','braces','Format JSON')+tool('copy','copy','Copy all')+
    tool('check','list-checks','Check blocks')+'</div>'+
    '<div class="source-area"><pre aria-hidden="true"></pre><textarea wrap="off" autofocus dir="ltr" autocorrect="off" autocapitalize="off" spellcheck="false" aria-label="'+
    bt('Block JSON')+'" aria-describedby="source-message"></textarea></div>'+
    '<footer><span role="status" id="source-message"></span><button type="button" class="secondary" data-close>'+bt('Cancel')+'</button>'+
    '<button type="button" class="primary" data-apply>'+bt('Apply changes')+'</button></footer>'
  const input=dialog.querySelector('textarea')!
  const gutter=dialog.querySelector('pre')!
  const layers=dialog.querySelector('select')!
  const status=dialog.querySelector<HTMLElement>('[role=status]')!
  const commit=dialog.querySelector<HTMLButtonElement>('[data-apply]')!
  const check=dialog.querySelector<HTMLButtonElement>('[data-source=check]')!
  const format=dialog.querySelector<HTMLButtonElement>('[data-source=format]')!
  const copy=dialog.querySelector<HTMLButtonElement>('[data-source=copy]')!
  input.value=original
  const note=(message:string,error=false)=>{
    status.textContent=message
    status.classList.toggle('invalid',error)
    input.setAttribute('aria-invalid',String(error))
  }
  function update() {
    const lines=input.value.split('\n').length
    gutter.textContent=Array.from({length:lines},(_,i)=>i+1).join('\n')
    gutter.scrollTop=input.scrollTop
    note(bt('Keep existing IDs. Omit id on a new block.'))
  }
  function jump(position:number) {
    if (position<0) return note(bt('This layer is no longer in the source.'),true)
    input.focus()
    input.setSelectionRange(position,position)
    const line=input.value.slice(0,position).split('\n').length
    input.scrollTop=Math.max(0,(line-4)*parseFloat(getComputedStyle(input).lineHeight))
  }
  function report(error:unknown) {
    const message=error instanceof Error?error.message:String(error)
    if (error instanceof SyntaxError) {
      const position=message.match(/position (\d+)/)
      if (position) jump(Number(position[1]))
    }
    note(bt(message),true)
  }
  function discard() {
    if (input.value===original || confirm(bt('Discard your changes in the code editor?'))) dialog.close()
  }
  function warn(event:BeforeUnloadEvent) {
    if (dialog.open && input.value!==original) {event.preventDefault();event.returnValue=true}
  }
  async function validate(save:boolean) {
    if (input.readOnly) return
    if (save && input.value===original) return dialog.close()
    input.readOnly=commit.disabled=check.disabled=format.disabled=true
    note(bt('Checking blocks…'))
    try {
      const blocks=parseSource(input.value)
      const result=await api<{blocks:Block[]}>('blocks/check',{pageId:page.id,version,blocks})
      if (!dialog.open) return
      if (!save) return note(bt('Blocks checked. No changes saved.'))
      if (JSON.stringify(result.blocks,null,2)!==original) apply(result.blocks)
      dialog.close()
    } catch(error) {report(error)}
    finally {
      input.readOnly=commit.disabled=check.disabled=format.disabled=false
      if (dialog.open && document.activeElement===document.body) input.focus({preventScroll:true})
    }
  }
  layers.onchange=()=>jump(layerIndex(input.value,layers.value))
  input.oninput=update
  input.onscroll=()=>{gutter.scrollTop=input.scrollTop}
  check.onclick=()=>validate(false)
  commit.onclick=()=>validate(true)
  format.onclick=()=>{
    try {
      input.value=JSON.stringify(parseSource(input.value),null,2)
      update()
      jump(layerIndex(input.value,layers.value))
    } catch(error) {report(error)}
  }
  copy.onclick=async()=>{
    try {await navigator.clipboard.writeText(input.value);note(bt('Source copied'))}
    catch {input.focus();input.select();note(bt('Use your keyboard to copy the selected source.'))}
  }
  for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-close]')) button.onclick=discard
  dialog.oncancel=e=>{e.preventDefault();discard()}
  dialog.onkeydown=e=>{
    if (e.isComposing || e.getModifierState('AltGraph') || !(e.ctrlKey || e.metaKey)) return
    if (e.code==='KeyS' && !e.shiftKey && !e.altKey || e.shiftKey && e.altKey && (e.metaKey ? e.code==='KeyM' : e.key.toLowerCase()==='m')) {
      e.preventDefault()
      e.stopPropagation()
      validate(true)
    }
  }
  dialog.onclose=()=>{
    window.removeEventListener('beforeunload',warn)
    dialog.remove()
  }
  update()
  window.addEventListener('beforeunload',warn)
  document.body.append(dialog)
  dialog.showModal()
  layers.value=selected?.id || ''
  jump(layerIndex(original,layers.value))
}
