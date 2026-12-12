import {cleanHTML} from '../site/html.ts'
import {escape,safeURL,mediaURL} from '../site/render.ts'

import type {Block,Icon} from '../../types/blocks.ts'

const clean=(source?:string)=>cleanHTML(source,{escape,safeURL,mediaURL})
export function classicEditor(block:Block,icon:Icon) {
  const modal=document.createElement('dialog')
  modal.className='classic-editor'
  modal.setAttribute('aria-label','Classic editor')
  const tools=[['strong','bold','Bold'],['em','italic','Italic'],['u','underline','Underline'],['s','strikethrough','Strikethrough'],
    ['a','link','Link'],['ul','list','Bulleted list'],['ol','list-ordered','Numbered list'],['blockquote','quote','Quote']]
  modal.innerHTML='<header><strong>Classic editor</strong><button data-close aria-label="Close">'+icon('x')+'</button></header>'+
    '<div class="classic-tools"><select aria-label="Format paragraph"><option value="p">Paragraph</option><option value="h2">Heading 2</option><option value="h3">Heading 3</option><option value="h4">Heading 4</option><option value="pre">Preformatted</option></select>'+
    tools.map(([tag,ic,title])=>'<button class="icon-btn" data-tag="'+tag+'" title="'+title+'" aria-label="'+title+'">'+icon(ic)+'</button>').join('')+'</div>'+
    '<form hidden><input aria-label="Link destination" placeholder="/projects or https://…" required><button class="primary">Apply link</button></form>'+
    '<div class="classic-content" role="textbox" aria-label="Article body" aria-multiline="true" contenteditable="true"></div>'+
    '<footer><span role="status"></span><button data-close class="secondary">Cancel</button><button class="primary" data-save>Update block</button></footer>'
  const body=modal.querySelector<HTMLElement>('.classic-content')!
  const status=modal.querySelector<HTMLElement>('[role=status]')!
  const form=modal.querySelector('form')!
  const input=form.querySelector('input')!
  body.innerHTML=clean(block.html)||'<p><br></p>'
  document.body.append(modal)
  let stored:Range|undefined
  function remember() {
    const selection=getSelection()
    if(selection?.rangeCount && body.contains(selection.anchorNode) && body.contains(selection.focusNode)) stored=selection.getRangeAt(0).cloneRange()
  }
  function choose(range:Range) {
    body.focus()
    const selection=getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    stored=range.cloneRange()
  }
  function format(tag:string,href?:string) {
    const range=stored
    status.textContent=''
    if(!range || !body.contains(range.commonAncestorContainer)) return
    const at=range.startContainer
    const element=at instanceof Element?at:at.parentElement
    if(!element) return
    const existing=element.closest(tag)
    if(existing && existing!==body && body.contains(existing) && existing.contains(range.endContainer)) {
      if(tag==='a' && href) existing.setAttribute('href',href)
      else existing.replaceWith(...existing.childNodes)
      body.focus()
      return
    }
    let wrapper=document.createElement(tag)
    if(['p','h2','h3','h4','pre','blockquote','ul','ol'].includes(tag)) {
      const current=element.closest('p,h2,h3,h4,pre,blockquote,div,ul,ol')
      const list=tag==='ol'||tag==='ul'
      if(current && current!==body && body.contains(current) && current.contains(range.endContainer)) {
        if(list) {
          const item=document.createElement('li')
          item.append(...current.childNodes)
          wrapper.append(item)
        } else wrapper.append(...current.childNodes)
        current.replaceWith(wrapper)
      } else {
        const fragment=range.extractContents()
        if(list) {
          for(const node of [...fragment.childNodes]) {
            const li=document.createElement('li')
            li.append(node)
            wrapper.append(li)
          }
        } else wrapper.append(fragment)
        range.insertNode(wrapper)
      }
    } else {
      if(range.collapsed) {status.textContent='Select text first.';return}
      if(href) wrapper.setAttribute('href',href)
      wrapper.append(range.extractContents())
      range.insertNode(wrapper)
    }
    range.selectNodeContents(wrapper)
    choose(range)
  }
  document.addEventListener('selectionchange',remember)
  modal.querySelector<HTMLElement>('.classic-tools')!.onpointerdown=e=>{remember();if(e.target instanceof Element && e.target.closest('button')) e.preventDefault()}
  const formatSelect=modal.querySelector('select')!
  formatSelect.onchange=()=>format(formatSelect.value)
  modal.querySelectorAll<HTMLButtonElement>('[data-tag]').forEach(button=>button.onclick=()=>{
    const tag=button.dataset.tag!
    if(tag==='a') {
      if(!stored || stored.collapsed) {status.textContent='Select the link text first.';return}
      form.hidden=false
      input.focus()
    } else format(tag)
  })
  form.onsubmit=e=>{
    e.preventDefault()
    if(safeURL(input.value)==='#') {input.setCustomValidity('Use a site path, anchor or complete URL.');input.reportValidity();return}
    form.hidden=true
    format('a',input.value)
    input.value=''
  }
  input.oninput=()=>input.setCustomValidity('')
  body.onpaste=e=>{
    e.preventDefault()
    remember()
    if(!stored || !e.clipboardData) return
    const html=e.clipboardData.getData('text/html')
    const scratch=document.createElement('template')
    scratch.innerHTML=html?clean(html):escape(e.clipboardData.getData('text/plain')).replaceAll('\n','<br>')
    const end=scratch.content.lastChild
    if(!end) return
    stored.deleteContents()
    stored.insertNode(scratch.content)
    stored.setStartAfter(end)
    stored.collapse(true)
    choose(stored)
  }
  body.ondrop=e=>e.preventDefault()
  modal.querySelectorAll<HTMLButtonElement>('[data-close]').forEach(button=>button.onclick=()=>modal.close())
  modal.querySelector<HTMLButtonElement>('[data-save]')!.onclick=()=>modal.close('save')
  modal.showModal()
  body.focus()
  return new Promise<string|null>(resolve=>{
    modal.onclose=()=>{
      document.removeEventListener('selectionchange',remember)
      resolve(modal.returnValue==='save'?clean(body.innerHTML):null)
      modal.remove()
    }
  })
}
