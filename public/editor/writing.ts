import type {Block,TextBlock,Mark,TextRange,TextRun} from '../../types/blocks.ts'
import type {Site} from '../../types/content.ts'
import {bt} from './builder-i18n.ts'
import {isPublic,permalink} from '../site/content.ts'

export function setMarks(b:Pick<Block,'marks'>,marks:Mark[]) {
  marks.sort((a,b)=>a.type.localeCompare(b.type) || a.start-b.start)
  b.marks=[]
  for (const mark of marks) {
    const last=b.marks.at(-1)
    if (mark.type!=='footnote' && last && last.type===mark.type && last.end===mark.start && last.href===mark.href && !!last.external===!!mark.external) last.end=mark.end
    else b.marks.push(mark)
  }
  if (!b.marks.length) delete b.marks
}

function flowing(b:Block|undefined):b is TextBlock {
  return !!b && ['heading','paragraph'].includes(b.type) && typeof b.text==='string' &&
    !b.locked && !b.syncId && !b.syncKey && !b.syncFields && !b.bindings?.text && !b.hidden
}

export function splitTextBlock(b:Block,{start,end}:TextRange):[Block,Block]|undefined {
  if (!flowing(b)) return
  const left={...b,text:b.text.slice(0,start)}
  const right:Block=b.type==='heading'?{id:crypto.randomUUID(),type:'paragraph',size:18}:{...structuredClone(b),id:crypto.randomUUID()}
  delete right.name
  delete right.anchor
  // A blank line above a title must not turn the title into body text.
  if (!start && !end && b.text) {
    right.text=''
    delete right.marks
    return [right,b]
  }
  right.text=b.text.slice(end)
  const marks=b.marks || []
  setMarks(left,marks.filter(m=>m.start<start).map(m=>({...m,end:Math.min(start,m.end)})))
  setMarks(right,marks.filter(m=>m.end>end).map(m=>({...m,start:Math.max(0,m.start-end),end:m.end-end})))
  return [left,right]
}

export function joinTextBlocks(first:Block|undefined,second:Block|undefined) {
  if (!flowing(first) || !flowing(second)) return
  // Removing a blank line before a heading should leave the heading intact.
  if (!first.text && !first.anchor) return second
  if (second.anchor) return
  const joined={...first,text:first.text+second.text}
  setMarks(joined,[
    ...(first.marks || []).map(m=>({...m})),
    ...(second.marks || []).map(m=>({...m,start:first.text.length+m.start,end:first.text.length+m.end}))
  ])
  return joined
}

// Keep the paragraph's identity, layout and any formatting after the shortcut.
export function writingShortcut(b:Block,offset:number) {
  if (b.type!=='paragraph' || !b.text || b.locked || offset<1 || offset>6 || offset>b.text.length) return
  const prefix=b.text.slice(0,offset)
  let settings
  if (/^#{1,6}$/.test(prefix)) {
    const level=prefix.length
    settings={type:'heading',level,size:[0,44,36,30,26,22,18][level]}
  } else if (prefix==='>') settings={type:'pullquote',citation:'',size:28}
  else if (/^[-*+]$/.test(prefix)) settings={type:'list',start:1}
  else if (/^[1-9]\d{0,4}[.)]$/.test(prefix)) settings={type:'ordered-list',start:parseInt(prefix,10)}
  else return
  const item={...b,...settings,text:b.text.slice(offset)}
  const marks=b.marks?.filter(m=>m.end>offset).map(m=>({...m,start:Math.max(0,m.start-offset),end:m.end-offset}))
  if (marks?.length) item.marks=marks
  else delete item.marks
  return item
}

// Replace the selected range exactly. Existing marks are clipped at the two
// boundaries so links in a pasted fragment never nest inside an old link.
export function inlinePaste(b:Pick<TextRun,'text'|'marks'>,{start,end}:TextRange,blocks:Pick<TextRun,'text'|'marks'>[]) {
  let text=b.text.slice(0,start)
  const marks=[]
  for (const m of b.marks || []) if (m.start<start) marks.push({...m,end:Math.min(m.end,start)})
  for (const [i,part] of blocks.entries()) {
    if (i) text+='\n'
    for (const m of part.marks || []) marks.push({...m,start:m.start+text.length,end:m.end+text.length})
    text+=part.text
  }
  const caret=text.length
  for (const m of b.marks || []) if (m.end>end) {
    marks.push({...m,start:caret+Math.max(m.start-end,0),end:caret+m.end-end})
  }
  return {text:text+b.text.slice(end),marks,caret}
}

export function pasteParts(b:TextBlock,range:TextRange,blocks:Block[]) {
  if (!blocks?.length) return
  const types=['paragraph','heading','pullquote','list','ordered-list','code','preformatted','separator']
  if (blocks.some(part=>!types.includes(part.type))) return
  const whole=range.start===0 && range.end===b.text.length
  if (!whole || b.type!=='paragraph' || b.locked || b.syncId && blocks.length>1 ||
      blocks.length===1 && blocks[0].type==='paragraph') {
    const runs=blocks.filter((part):part is TextBlock=>typeof part.text==='string')
    if (runs.length) return inlinePaste(b,range,runs)
    return
  }
  const {marks,...base}:Block=b
  const parts=blocks.map((block,i)=>{
    // A pasted anchor may already exist elsewhere in this document.
    const {anchor,...item}=block
    if (i) return item
    if (item.type==='separator') delete base.text
    return {...base,...item,id:b.id}
  })
  return {parts}
}

const normalize=(value:string)=>value.normalize('NFC').toLowerCase()
export function matchingLinks(site:Site,query:string) {
  const words=normalize(query.trim()).split(/\s+/)
  const matches=[]
  for (const entry of site.pages) {
    if (!isPublic(entry)) continue
    const url=permalink(site,entry)
    const text=normalize(entry.title+' '+url)
    if (words.every(word=>text.includes(word))) matches.push({title:entry.title,url})
    if (matches.length===6) break
  }
  return matches
}

// Both the floating link editor and the inspector keep focus in the URL
// field while the user navigates existing public entries.
export function linkSearch(input:HTMLInputElement,site:Site,choose:(entry:{title:string;url:string})=>void,position:()=>void=()=>{}) {
  const list=document.createElement('div')
  list.className='link-matches'
  list.id=input.dataset.links || (input.dataset.prop?'inspector-links':'inline-links')
  list.hidden=true
  list.setAttribute('role','listbox')
  list.setAttribute('aria-label',bt('Public pages and posts'))
  input.parentElement!.after(list)
  input.autocomplete='off'
  input.placeholder=bt('Search pages or enter a URL')
  input.setAttribute('role','combobox')
  input.setAttribute('aria-autocomplete','list')
  input.setAttribute('aria-controls',list.id)
  input.setAttribute('aria-expanded','false')
  let active=-1, entries:ReturnType<typeof matchingLinks>=[]
  function hide() {
    active=-1
    list.hidden=true
    input.setAttribute('aria-expanded','false')
    input.removeAttribute('aria-activedescendant')
    position()
  }
  function highlight(index:number) {
    list.children[active]?.setAttribute('aria-selected','false')
    active=(index+entries.length)%entries.length
    const option=list.children[active]
    option.setAttribute('aria-selected','true')
    input.setAttribute('aria-activedescendant',option.id)
    option.scrollIntoView({block:'nearest'})
  }
  function search() {
    hide()
    entries=matchingLinks(site,input.value)
    list.replaceChildren()
    if (!entries.length) return
    for (const [i,entry] of entries.entries()) {
      const row=document.createElement('button')
      row.type='button'
      row.tabIndex=-1
      row.id=list.id+'-'+i
      row.setAttribute('role','option')
      row.setAttribute('aria-selected','false')
      const path=document.createElement('small')
      path.textContent=entry.url
      row.textContent=entry.title
      row.append(path)
      row.onmousedown=e=>e.preventDefault()
      row.onclick=()=>pick(i)
      list.append(row)
    }
    list.hidden=false
    input.setAttribute('aria-expanded','true')
    position()
  }
  function pick(index:number) {
    input.value=entries[index].url
    input.setCustomValidity('')
    choose(entries[index])
    hide()
  }
  input.addEventListener('input',search)
  input.addEventListener('focus',()=>{if (!input.value) search()})
  input.addEventListener('blur',hide)
  input.addEventListener('keydown',e=>{
    if (e.isComposing) return
    if (e.key==='ArrowDown' || e.key==='ArrowUp') {
      if (list.hidden) search()
      if (list.hidden) return
      e.preventDefault()
      highlight(e.key==='ArrowDown'?active+1:active<0?-1:active-1)
    } else if (e.key==='Enter' && !list.hidden && (active>=0 || input.value && !input.value.startsWith('/'))) {
      e.preventDefault()
      pick(Math.max(active,0))
    } else if (e.key==='Escape' && !list.hidden) {
      e.preventDefault()
      e.stopPropagation()
      hide()
    }
  })
}
