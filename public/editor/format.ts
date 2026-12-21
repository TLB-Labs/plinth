import type {Block,TextBlock,Mark,TextRange,TextRun,ListRow,Icon,Escape} from '../../types/blocks.ts'
import type {Caret,FindBlock,Remember,SlashMenu,SlashRequest} from '../../types/editor.ts'
import type {Site} from '../../types/content.ts'
import {inlinePaste,joinTextBlocks,linkSearch,pasteParts,setMarks,splitTextBlock,writingShortcut} from './writing.ts'
import {canIndent,isList,listChange,listPaste,listRows,writeList} from '../blocks/lists.ts'
import {notesIn,validNote} from '../blocks/footnotes.ts'
import {bt} from './builder-i18n.ts'

type Inline=Pick<Block,'type'|'text'|'marks'>
const tags:Record<string,string> = {link:'a', bold:'strong', italic:'em', underline:'u', strike:'s', highlight:'mark', code:'code', subscript:'sub', superscript:'sup'}
const richTypes = ['heading','paragraph','details','pullquote','media-text','verse','list','ordered-list']

type InlineInput={type:string;text?:unknown;marks?:unknown}
function validMark(mark:unknown, text:string):mark is Mark {
  if (!mark || typeof mark!=='object' || !('type' in mark) || !('start' in mark) || !('end' in mark)) return false
  const {type,start,end}=mark
  if (typeof type!=='string' || typeof start!=='number' || typeof end!=='number' ||
    !Number.isInteger(start) || !Number.isInteger(end) || start<0 || start>=end || end>text.length) return false
  if (type==='footnote') {
    const note='note' in mark?mark.note:undefined, url='url' in mark?mark.url:undefined
    return typeof note==='string' && (url===undefined || typeof url==='string') && validNote({type,start,end,note,url},text)
  }
  return Object.hasOwn(tags,type) && (type!=='link' || 'href' in mark && typeof mark.href==='string' &&
    (!('external' in mark) || mark.external===undefined || typeof mark.external==='boolean'))
}

export function validMarks(b:InlineInput) {
  if (b.marks===undefined) return true
  if (!richTypes.includes(b.type) || !Array.isArray(b.marks) || typeof b.text!=='string') return false
  const notes=new Set<number>()
  for (const mark of b.marks) {
    if (!validMark(mark,b.text)) return false
    if (mark.type==='footnote') {
      if (notes.has(mark.end)) return false
      notes.add(mark.end)
    }
  }
  return true
}

// Inline data is plain text plus half-open UTF-16 ranges. Close and reopen crossing
// tags as needed, keeping a link outermost even when its label has several styles.
export function renderInline(b:InlineInput, escape:Escape, safeURL:Escape, reference?:(mark:Mark)=>string) {
  if (!richTypes.includes(b.type) || !Array.isArray(b.marks) || !b.marks.length) return escape(b.text)
  const text = String(b.text ?? '')
  const events:{at:number;mark:Mark;open:boolean}[] = []
  for (const mark of b.marks) {
    if (!validMark(mark,text)) continue
    if (mark.type==='footnote') {
      if (reference) events.push({at:mark.end,mark,open:false})
      continue
    }
    events.push({at:mark.start,mark,open:true},{at:mark.end,mark,open:false})
  }
  events.sort((a,b)=>a.at-b.at || Number(a.open)-Number(b.open))
  const active = new Map<string,Mark>()
  let stack:Mark[] = [], html = '', offset = 0
  for (let i=0;i<events.length;) {
    const at = events[i].at
    html += escape(text.slice(offset,at))
    offset = at
    let note=''
    while (events[i]?.at===at) {
      const {mark,open} = events[i++]
      if (mark.type==='footnote') note=reference?.(mark) || ''
      else if (open) active.set(mark.type,mark)
      else if (active.get(mark.type)===mark) active.delete(mark.type)
    }
    const next = Object.keys(tags).map(type=>active.get(type)).filter(mark=>mark!==undefined)
    let shared = 0
    while (!note && shared<stack.length && stack[shared]===next[shared]) shared++
    for (let n=stack.length-1;n>=shared;n--) html += '</'+tags[stack[n].type]+'>'
    html+=note
    for (let n=shared;n<next.length;n++) {
      const mark = next[n]
      html += mark.type==='link' ? '<a href="'+safeURL(mark.href)+'"'+
        (mark.external?' target="_blank" rel="noopener noreferrer"':'')+'>' : '<'+tags[mark.type]+'>'
    }
    stack = next
  }
  return html+escape(text.slice(offset))
}

function covering(b:Inline,start:number,end:number,type:string) {
  return b.marks?.find(mark=>mark.type===type && mark.start<=start && mark.end>=end)
}

export function formatRange(b:Inline,start:number,end:number,type:string,href?:string,external=false) {
  if (!richTypes.includes(b.type) || !b.text || start<0 || start>=end || end>b.text.length) return
  const add = type==='link' ? !!href : type!=='clear' && !covering(b,start,end,type)
  const other=type==='superscript'?'subscript':type==='subscript'?'superscript':undefined
  const marks = []
  for (const mark of b.marks || []) {
    if (mark.type==='footnote' || (type!=='clear' && mark.type!==type && mark.type!==other) || start>=mark.end || end<=mark.start) marks.push(mark)
    else {
      if (mark.start<start) marks.push({...mark,end:start})
      if (mark.end>end) marks.push({...mark,start:end})
    }
  }
  if (add) marks.push(type==='link' ? {type,start,end,href,...(external?{external:true}:{})} : {type,start,end})
  setMarks(b,marks)
}

// The inspector and canvas share this splice, so edits before or within a
// formatted word move its boundaries without applying styles to unrelated text.
export function updateText(b:Inline,value:string,selection?:TextRange) {
  // In the inspector, indenting several lines at once is a series of small
  // edits. A single splice would discard the formatting between those edits.
  if (!selection && isList(b) && b.marks?.length && b.text!==value) {
    const rows=listRows(b), next=listRows({type:b.type,text:value})
    if (rows.length===next.length) {
      for (const [i,row] of rows.entries()) {
        row.depth=next[i].depth
        updateRun(row,next[i].text)
      }
      writeList(b,rows)
      return
    }
  }
  updateRun(b,value,selection)
}

function updateRun(b:Pick<Inline,'text'|'marks'>,value:string,selection?:TextRange) {
  const old = b.text || ''
  b.text = value
  if (!b.marks?.length || old===value) return
  let from = 0, to = old.length, next = value.length
  const limit = Math.min(selection?.start ?? old.length,old.length)
  while (from<limit && old[from]===value[from]) from++
  while (to>(selection?.end ?? from) && next>from && old[to-1]===value[next-1]) { to--; next-- }
  const delta = next-to
  b.marks = b.marks.flatMap(mark=>{
    if (mark.type==='footnote') {
      if (mark.end<=from) return [mark]
      return mark.start>=to?[{...mark,start:mark.start+delta,end:mark.end+delta}]:[]
    }
    if (mark.type!=='link' && selection?.start===from && to===from && mark.end===from) return [{...mark,end:next}]
    if (mark.end<=from) return [mark]
    if (mark.start>=to) return [{...mark,start:mark.start+delta,end:mark.end+delta}]
    const start = mark.start<=from ? mark.start : next
    const end = mark.end>=to ? mark.end+delta : from
    return start<end ? [{...mark,start,end}] : []
  })
  if (!b.marks.length) delete b.marks
}

export function linkShortcut(b:TextRun,offset:number) {
  if (offset<2 || b.text.slice(offset-2,offset)!=='[[' || b.text[offset-3]==='[') return
  if (b.marks?.some(m=>(m.type==='code' || m.type==='link') && m.start<offset && m.end>offset-2)) return
  return {start:offset-2,end:offset}
}

export function insertInlineLink(b:TextRun,range:TextRange,label:string,href:string,external=false) {
  const text=label.trim().replace(/[\r\n\u2028\u2029]+/g,' ') || href
  const end=range.start+text.length
  updateRun(b,b.text.slice(0,range.start)+text+b.text.slice(range.end),range)
  formatRange(b,range.start,end,'link',href,external)
  return {start:end,end}
}

function offsets(span:HTMLElement):TextRange|undefined {
  const selection = document.getSelection()
  if (!selection?.rangeCount || !span.contains(selection.anchorNode) || !span.contains(selection.focusNode)) return
  const range = selection.getRangeAt(0)
  const before = document.createRange()
  before.selectNodeContents(span)
  before.setEnd(range.startContainer,range.startOffset)
  const start = before.toString().length
  return {start,end:start+range.toString().length}
}

export function writingSelection(block?:Block) {
  if (!block || !['paragraph','heading'].includes(block?.type) && !isList(block) || block.bindings?.text) return
  const span=document.activeElement
  if (!(span instanceof HTMLElement) || !span.isContentEditable || span.closest<HTMLElement>('[data-id]')?.dataset.id!==block.id) return
  const range=offsets(span)
  if (range && isList(block)) range.item=Number(span.dataset.blockText!.slice(5))
  return range
}

export function clickCaret(span:HTMLElement,event:MouseEvent) {
  const {clientX:x,clientY:y}=event
  const point=document.caretPositionFromPoint?.(x,y)
  const range=point?undefined:document.caretRangeFromPoint?.(x,y)
  const node=point?.offsetNode ?? range?.startContainer
  if (!node || !span.contains(node)) return span.textContent.length
  const before=document.createRange()
  before.selectNodeContents(span)
  before.setEnd(node,point?.offset ?? range!.startOffset)
  const content=before.cloneContents()
  for (const reference of content.querySelectorAll('.note-ref')) reference.remove()
  return content.textContent.length
}

export function restoreTextSelection(span:HTMLElement,{start,end}:TextRange) {
  function point(offset:number):[Node,number] {
    const walker = document.createTreeWalker(span,NodeFilter.SHOW_TEXT)
    let node
    while ((node=walker.nextNode())) {
      if (!(node instanceof Text)) continue
      if (offset<=node.length) return [node,offset]
      offset -= node.length
    }
    return [span,span.childNodes.length]
  }
  span.focus({preventScroll:true})
  document.getSelection()?.setBaseAndExtent(...point(start),...point(end))
}

const actions = [
  ['bold','Bold','bold','B'],['italic','Italic','italic','I'],['underline','Underline','underline','U'],
  ['strike','Strikethrough','strikethrough'],['highlight','Highlight','highlighter'],
  ['code','Inline code','code'],['subscript','Subscript','subscript'],['superscript','Superscript','superscript'],
  ['link','Link','link-2','K'],['footnote','Footnote','notebook-pen','Alt + F'],
  ['clear','Clear formatting','remove-formatting']
]

interface WritingOptions {
  remember:Remember
  changed:(redraw?:boolean)=>void
  markSelection:()=>void
  renderRight:(keepScroll?:boolean)=>void
  icon:Icon
  undo:()=>void
  redo:()=>void
  escape:Escape
  safeURL:Escape
  slash:(request:SlashRequest)=>SlashMenu|undefined
  site:Site
  replace:(block:Block,parts:Block[],caret?:Caret,remove?:number)=>void
  convert:(html:string)=>Promise<{blocks:Block[]}>
  find:FindBlock
  parents:(block:Block)=>Block[]
  footnote:(block:Block,end:number,range:TextRange)=>void
  contentOnly:boolean
}
type ListEdit={rows:ListRow[];item:number}
const hasText=(b:Block):b is TextBlock=>typeof b.text==='string'

export function editListRow(span:HTMLElement,block:Block,options:WritingOptions,caret?:Caret) {
  if(!isList(block)) return false
  const item=Number(span.dataset.blockText!.slice(5)), rows=listRows(block)
  rows[item].text=rows[item].text.replaceAll('\u2028','\n')
  return editRun(span,block,options,caret,{rows,item})
}

// Keep list structure out of the editable string in protected inspectors
// and linked pattern overrides. Line breaks stay within the same item.
export function listContentFields(b:Block,escape:Escape) {
  if (!isList(b)) return ''
  return listRows(b).map((row,i)=>'<label>'+bt('List item {number}',{number:i+1})+
    '<textarea data-list-row="'+i+'">'+escape(row.text.replaceAll('\u2028','\n'))+'</textarea></label>').join('')
}
export function updateListContent(b:Block,index:number,text:string) {
  if (!isList(b)) return
  const rows=listRows(b)
  updateRun(rows[index],text.replaceAll('\n','\u2028'))
  writeList(b,rows)
}

export function editRichText(span:HTMLElement,b:Block,options:WritingOptions,caret?:Caret) {
  if (!richTypes.includes(b.type) || !hasText(b)) return false
  return editRun(span,b,options,caret)
}

function editRun(span:HTMLElement,block:TextBlock,options:WritingOptions,caret?:Caret,list?:ListEdit) {
  const {remember,changed,markSelection,renderRight,icon,undo,redo,escape,safeURL,slash,site,replace,convert,find,parents,footnote,contentOnly}=options
  const b:TextRun=list?list.rows[list.item]:block
  // Generated reference numbers never enter the author's plain text or caret
  // offsets. Restore their buttons in source order when leaving the passage.
  const references=Array.from(span.querySelectorAll('.note-ref'),node=>node.outerHTML)
  const bar = document.createElement('div')
  bar.className = list?'format-bar list-format':'format-bar'
  bar.setAttribute('role','toolbar')
  bar.setAttribute('aria-label',bt('Text formatting'))
  const formats=contentOnly?actions.filter(([type])=>type==='link' || type==='footnote'):
    list?[...actions,['outdent','Outdent item (Shift + Tab)','list-indent-decrease'],['indent','Indent item (Tab)','list-indent-increase']]:actions
  bar.innerHTML = '<div class="format-actions">'+formats.map(([type,label,symbol,key])=>
    '<button type="button" data-format="'+type+'" aria-label="'+escape(bt(label))+'" title="'+escape(bt(label))+(key?' (⌘ / Ctrl + '+key+')':'')+'">'+icon(symbol,16)+'</button>').join('')+
    '</div><form hidden><div class="format-row"><input aria-label="'+escape(bt('Link destination'))+'" maxlength="4096" required>'+
    '<button type="submit" aria-label="'+escape(bt('Apply link'))+'" title="'+escape(bt('Apply link'))+'">'+icon('check',16)+'</button>'+
    '<button type="button" data-format="unlink" aria-label="'+escape(bt('Remove link'))+'" title="'+escape(bt('Remove link'))+' (⌘ / Ctrl + Shift + K)">'+icon('unlink',16)+'</button>'+
    '<button type="button" data-format="cancel" aria-label="'+escape(bt('Cancel link'))+'" title="'+escape(bt('Cancel link'))+'">'+icon('x',16)+'</button></div>'+
    '<label><input type="checkbox"> '+escape(bt('Open in new tab'))+'</label></form>'
  document.body.append(bar)
  const tools = bar.querySelector<HTMLElement>('.format-actions')!, form = bar.querySelector('form')!, url = form.querySelector('input')!
  const controls=tools.querySelectorAll('button')
  const stage = document.getElementById('stage')!
  const host = span.closest<HTMLElement>('[data-id]')!
  const session = new AbortController()
  const on = <K extends keyof GlobalEventHandlersEventMap>(target:HTMLElement|Document|Window,event:K,fn:(e:GlobalEventHandlersEventMap[K])=>void,capture=false)=>{
    const options={signal:session.signal,capture}
    if (target instanceof HTMLElement) target.addEventListener(event,fn,options)
    else if (target instanceof Document) target.addEventListener(event,fn,options)
    else target.addEventListener(event,fn,options)
  }
  const external=form.querySelector<HTMLInputElement>('[type=checkbox]')!
  let selection:TextRange = typeof caret==='object'?caret:{start:caret ?? 0,end:caret ?? b.text.length}
  let before:TextRange|undefined, menu:SlashMenu|undefined, revision=0, composing=false
  let insertion:TextRange|undefined
  function position() {
    if (!span.isConnected) return close()
    if (menu) return menu.position()
    const area = stage.getBoundingClientRect(), rect = (list?span:host).getBoundingClientRect()
    const bounds = bar.getBoundingClientRect()
    const left = Math.max(area.left+4, Math.min(area.right-bounds.width-4,rect.left+(rect.width-bounds.width)/2))
    let top = rect.top-bounds.height-31
    if (top<area.top+4) top = Math.min(rect.bottom+20,area.bottom-bounds.height-4)
    bar.style.left = left+'px'
    bar.style.top = Math.max(area.top+4,top)+'px'
    bar.style.visibility = rect.bottom<area.top || rect.top>area.bottom ? 'hidden' : ''
  }
  function sync() {
    if (!span.isConnected) return close()
    if (bar.contains(document.activeElement)) return
    const current = offsets(span)
    if (!current) return
    selection = current
    const collapsed=selection.start===selection.end
    bar.hidden = !list && collapsed
    if (bar.hidden) return
    for (const button of controls) {
      const type = button.dataset.format!
      if (type==='indent' || type==='outdent') {
        button.disabled=!list || !canIndent(list.rows,list.item,type==='indent'?1:-1)
        continue
      }
      if (list) button.hidden=collapsed
      if (type==='footnote') {
        button.disabled=!footnote || !b.text.slice(selection.start,selection.end).trim()
        continue
      }
      if (type!=='clear') button.setAttribute('aria-pressed',String(!!covering(b,selection.start,selection.end,type)))
    }
    if (list && collapsed && ![...controls].some(button=>!button.hidden && !button.disabled)) bar.hidden=true
    else position()
  }
  function redraw() {
    span.innerHTML = renderInline(b,escape,safeURL)
    // The trailing line needs a caret position even when it has no text yet.
    if (!b.text || b.text.endsWith('\n')) span.append(document.createElement('br'))
    restoreTextSelection(span,selection)
    sync()
  }
  function commit() {
    revision++
    if (list) writeList(block,list.rows)
    if (references.length && notesIn(b).length!==references.length) {
      close()
      replace(block,[block],list?{...selection,item:list.item}:selection)
      return
    }
    changed(false)
    markSelection()
    renderRight(true)
  }
  function close() {
    session.abort()
    observer.disconnect()
    menu?.el.remove()
    bar.remove()
    span.removeAttribute('contenteditable')
    span.removeAttribute('role')
    span.removeAttribute('aria-label')
    span.removeAttribute('aria-multiline')
    if (span.isConnected) {
      let index=0
      span.innerHTML=renderInline(b,escape,safeURL,()=>references[index++] || '')
    }
  }
  function run(type:string,href?:string,title?:string) {
    if (contentOnly && !['link','unlink','footnote','cancel'].includes(type)) return
    if (type==='indent' || type==='outdent') return changeItem(type,selection)
    if (type==='footnote') {
      const end=b.text.slice(0,selection.end).trimEnd().length
      if (!footnote || !end || selection.start!==selection.end && end<=selection.start) return
      close()
      return footnote(block,end+(list?list.rows[list.item].start:0),list?{...selection,item:list.item}:selection)
    }
    const unlinkedCaret=type==='unlink' && selection.start===selection.end?selection:undefined
    if (selection.start===selection.end && !insertion && (type==='link' || type==='unlink')) {
      const pos=selection.start
      const existing=covering(b,pos,pos+1,'link') || covering(b,pos,pos,'link')
      if (existing) selection={start:existing.start,end:existing.end}
      else if (type==='link') insertion=selection
    }
    if (selection.start===selection.end && !insertion) return
    if (type==='link' && href===undefined) {
      const link = insertion?undefined:covering(b,selection.start,selection.end,'link')
      bar.hidden = false
      url.value = link?.href || ''
      external.checked=!!link?.external
      url.setCustomValidity('')
      tools.hidden = true
      form.hidden = false
      form.querySelector<HTMLButtonElement>('[data-format="unlink"]')!.disabled = !link
      position()
      url.focus()
      url.select()
      return
    }
    tools.hidden = false
    form.hidden = true
    if (type==='unlink' && !b.marks?.some(m=>m.type==='link' && m.start<selection.end && m.end>selection.start)) return
    if (type!=='cancel') {
      const original=unlinkedCaret || selection
      remember(undefined,list?{...original,item:list.item}:original)
      if (insertion && href) selection=insertInlineLink(b,insertion,title || href,href,external.checked)
      else formatRange(b,selection.start,selection.end,type==='unlink'?'link':type,href,external.checked)
      if (unlinkedCaret) selection=unlinkedCaret
      commit()
    }
    insertion=undefined
    redraw()
  }
  function input(value:string,caret:number,separate=false) {
    const field=list?block.id+':item:'+list.item:block.id+'text'
    remember(separate?undefined:field,list && before?{...before,item:list.item}:before)
    updateRun(b,value,before)
    before = undefined
    selection = {start:caret,end:caret}
    redraw()
    commit()
  }
  function changeItem(action:string,range:TextRange) {
    if(!list) return
    const {rows,item}=list
    const exit=action==='Enter' && !b.text && !rows[item].depth && item===rows.length-1 &&
      !block.locked && !block.syncId && !block.syncKey && !parents(block).some(p=>p.locked || p.syncId)
    const change=exit?null:listChange(rows,item,range,action)
    if (!exit && !change) return
    remember(undefined,{...range,item})
    close()
    if (exit) {
      const paragraph={type:'paragraph',text:'',size:block.size || 18,id:crypto.randomUUID()}
      const parts=item?[writeList({...block},rows.slice(0,-1)),paragraph]:[{...block,...paragraph,id:block.id}]
      return replace(block,parts,0)
    }
    if(change) replace(block,[writeList({...block},change.rows)],change.caret)
  }
  function listKey(e:KeyboardEvent) {
    if(!list) return
    if (!['Tab','Enter','[',']'].includes(e.key) && !e.key.startsWith('Arrow')) return
    const range=offsets(span)
    if (!range) return
    const {rows,item}=list
    const cmd=e.metaKey || e.ctrlKey
    if (cmd && e.key==='Enter') { e.preventDefault();close();span.blur();return true }
    if (e.key==='Tab' || cmd && ['[',']'].includes(e.key)) {
      const out=e.key==='Tab'?e.shiftKey:e.key==='['
      if (cmd) e.preventDefault()
      if (contentOnly) return
      if (!canIndent(rows,item,out?-1:1)) return
      e.preventDefault()
      changeItem(out?'outdent':'indent',range)
      return true
    }
    if (cmd || e.altKey || e.shiftKey || range.start!==range.end || !e.key.startsWith('Arrow')) return
    const back=e.key==='ArrowLeft' || e.key==='ArrowUp'
    const vertical=e.key==='ArrowUp' || e.key==='ArrowDown'
    if (range.start!==(back?0:b.text.length) && (!vertical || span.getClientRects().length>1)) return
    const i=item+(back?-1:1)
    const next=host.querySelector<HTMLElement>('[data-block-text="item:'+i+'"]')
    if (!next) return
    const offset=vertical?Math.min(range.start,rows[i].text.length):back?rows[i].text.length:0
    e.preventDefault()
    close()
    editListRow(next,block,options,offset)
    return true
  }
  function flow(e:Event,key:string,soft=false) {
    const range=offsets(span)
    if (!range) return
    const back=key==='Backspace'
    if (key!=='Enter' && (range.start!==range.end || range.start!==(back?0:b.text.length))) return
    e.preventDefault()
    e.stopPropagation()
    if (contentOnly) {
      if (key!=='Enter') return
      before=range
      return input(b.text.slice(0,range.start)+'\n'+b.text.slice(range.end),range.start+1,true)
    }
    if (list) {
      if (key!=='Enter' || !soft) return changeItem(key,range)
      before=range
      return input(b.text.slice(0,range.start)+'\n'+b.text.slice(range.end),range.start+1,true)
    }
    const target=find(block.id)
    const editable=target?.item===block && !parents(block).some(item=>item.locked || item.syncId)
    if (key==='Enter') {
      const parts=!soft && editable && splitTextBlock(block,range)
      if (!parts) {
        before=range
        return input(b.text.slice(0,range.start)+'\n'+b.text.slice(range.end),range.start+1,true)
      }
      remember()
      close()
      return replace(block,parts,0)
    }
    if (!editable) return
    const other=target.parent.children[target.index+(back?-1:1)]
    const node=back?host.previousElementSibling:host.nextElementSibling
    if (!other || !(node instanceof HTMLElement) || node.dataset.id!==other.id || !node.getClientRects().length) return
    const [first,second]=back?[other,block]:[block,other]
    const joined=joinTextBlocks(first,second)
    if (!joined) return
    remember()
    close()
    replace(first,[joined],first.text?.length,2)
  }
  const observer = new MutationObserver(()=>{if (!span.isConnected) close()})
  observer.observe(document.getElementById('canvas')!,{childList:true,subtree:true})
  on(document,'selectionchange',sync)
  on(window,'resize',position)
  on(window,'scroll',position,true)
  function outside(e:Event) {
    if(!(e.target instanceof Node)) return
    if (menu?.el.contains(e.target) || e.target===document.getElementById('finish-text')) return
    if (!bar.contains(e.target) && !span.contains(e.target)) close()
    else if (menu) {menu.el.remove();menu=undefined}
    else if (!form.hidden && span.contains(e.target)) {
      insertion=undefined
      form.hidden=true
      tools.hidden=false
    }
  }
  on(document,'focusin',outside)
  on(document,'pointerdown',outside,true)
  on(bar,'mousedown',e=>{if (e.target instanceof Element && e.target.closest('button,label')) e.preventDefault()})
  on(bar,'click',e=>{
    const action = e.target instanceof Element && e.target.closest<HTMLElement>('[data-format]')
    if (action && action.dataset.format) run(action.dataset.format)
  })
  on(url,'input',()=>url.setCustomValidity(''))
  linkSearch(url,site,entry=>{
    if (insertion) run('link',entry.url,entry.title)
  },position)
  on(form,'submit',e=>{
    e.preventDefault()
    const href = url.value.trim()
    if (!href || (safeURL(href)==='#' && href!=='#') || /[\u0000-\u001f]/.test(href)) {
      url.setCustomValidity(bt('Include https:// for a website, or use a page path, anchor, http://, mailto: or tel: link.'))
      url.reportValidity()
    } else run('link',href)
  })
  on(bar,'keydown',e=>{
    if (e.key==='Escape' && insertion && !e.isComposing) {
      e.preventDefault()
      e.stopPropagation()
      run('cancel')
    }
  },true)
  on(bar,'keydown',e=>{
    if (e.key==='Backspace' || e.key==='Delete') e.stopPropagation()
    if (e.key==='Escape') { e.preventDefault(); e.stopPropagation(); if (form.hidden) redraw(); else run('cancel') }
    if (form.hidden && ['ArrowLeft','ArrowRight'].includes(e.key)) {
      e.preventDefault()
      const buttons = [...controls].filter(button=>!button.disabled && !button.hidden)
      const next = buttons.findIndex(button=>button===document.activeElement)+(e.key==='ArrowLeft'?-1:1)
      buttons[(next+buttons.length)%buttons.length].focus()
    }
  })
  on(span,'keydown',e=>{
    if (e.isComposing || composing || e.getModifierState('AltGraph')) return
    if (e.key==='Escape') { close(); span.blur(); return }
    if (list && listKey(e)) return
    if (!bar.hidden && (e.key==='Tab' && !e.shiftKey || e.key==='F10' && e.altKey)) {
      e.preventDefault()
      tools.querySelector<HTMLButtonElement>('button:not([hidden]):not(:disabled)')?.focus()
      return
    }
    if (!e.altKey && !e.ctrlKey && !e.metaKey && ['Enter','Backspace','Delete'].includes(e.key)) return flow(e,e.key,e.shiftKey)
    if (!e.metaKey && !e.ctrlKey) return
    if (e.altKey) {
      if (e.shiftKey || !(e.metaKey ? e.code==='KeyF' : e.key.toLowerCase()==='f')) return
      e.preventDefault()
      sync()
      return run('footnote')
    }
    const key = e.key.toUpperCase()
    if (key==='Z') {
      e.preventDefault()
      e.stopPropagation()
      if (e.shiftKey) redo()
      else undo()
      return
    }
    if (key==='K' && e.shiftKey) {
      e.preventDefault()
      sync()
      return run('unlink')
    }
    const action = actions.find(item=>item[3]===key)
    if (action) { e.preventDefault(); sync(); run(action[0]) }
  })
  on(span,'beforeinput',e=>{
    if (e.isComposing || composing || !e.cancelable) return
    // Virtual keyboards can send editing intentions without a keydown.
    if (e.inputType==='insertParagraph' || e.inputType==='insertLineBreak') return flow(e,'Enter',e.inputType==='insertLineBreak')
    if (e.inputType==='deleteContentBackward') flow(e,'Backspace')
    if (e.inputType==='deleteContentForward') flow(e,'Delete')
    if (e.defaultPrevented) return
    before = offsets(span)
    if (!contentOnly && !list && before && before.start===before.end && e.inputType==='insertText' && e.data===' ') {
      const next=writingShortcut(block,before.start)
      if (next) {
        e.preventDefault()
        remember()
        close()
        replace(block,[next],0)
        return
      }
    }
    if (!contentOnly && !list && before && before.start===before.end && e.inputType==='insertText' && e.data==='/') {
      const offset=before.start
      menu=slash({span,b:block,offset,resume(literal='') {
        menu=undefined
        selection={start:offset,end:offset}
        if (!literal) return redraw()
        before=selection
        input(b.text.slice(0,offset)+literal+b.text.slice(offset),offset+literal.length)
      }})
      if (menu) { e.preventDefault();before=undefined;return }
    }
  })
  // Registered after the editor's embed handler. A standalone embed URL wins
  // even if a browser also provided the same address as HTML.
  on(document,'paste',async e=>{
    if (e.defaultPrevented || !(e.target instanceof Node) || !span.contains(e.target) || !e.clipboardData) return
    const range=offsets(span)
    if (!range) return
    const plain=e.clipboardData.getData('text/plain').replace(/\r\n?/g,'\n')
    const html=e.clipboardData.getData('text/html')
    if (!plain && !html) return
    e.preventDefault()
    const prior={...block,...b}
    if (list) prior.text=prior.text.replaceAll('\n','\u2028')
    const multi=list && plain.includes('\n')
    if (plain) {
      before=range
      input(b.text.slice(0,range.start)+plain+b.text.slice(range.end),range.start+plain.length,true)
      if (contentOnly) return
    }
    const supported=html && html.length<=1024*1024
    if (!supported && !multi) return
    // Keep typing responsive. A late conversion must never overwrite a newer
    // edit or revive a selection after the user has switched blocks.
    const version=revision
    let result
    if (supported) try { result=await convert(html) } catch { if (!multi) return }
    if (version!==revision || session.signal.aborted || !span.isConnected || menu || document.activeElement!==span) return
    if (contentOnly) {
      const text=result?.blocks.map(part=>part.text).filter(Boolean).join('\n')
      if (!text) return
      before=range
      return input(b.text.slice(0,range.start)+text+b.text.slice(range.end),range.start+text.length,true)
    }
    const pasted=pasteParts(prior,range,result?.blocks || []) || (multi?inlinePaste(prior,range,[{text:plain}]):null)
    if (!pasted) return
    if (!plain) remember()
    if (list && 'text' in pasted && pasted.text.includes('\n')) {
      const change=listPaste(list.rows,list.item,pasted)
      close()
      replace(block,[writeList({...block},change.rows)],change.caret)
      return
    }
    if ('parts' in pasted) {
      close()
      const last=pasted.parts.at(-1)
      replace(block,pasted.parts,last?.text?.length)
      return
    }
    b.text=list?pasted.text.replaceAll('\u2028','\n'):pasted.text
    if (pasted.marks.length) b.marks=pasted.marks
    else delete b.marks
    before=undefined
    selection={start:pasted.caret,end:pasted.caret}
    redraw()
    commit()
  })
  function readInput() {
    const value = span.textContent
    const caret = offsets(span)?.start ?? value.length
    if (value!==b.text) input(value,caret)
  }
  on(span,'compositionstart',()=>{
    composing=true
    before=offsets(span)
  })
  on(span,'compositionend',()=>{
    composing=false
    readInput()
  })
  on(span,'input',e=>{
    if (e.isComposing || composing) return
    readInput()
    if (e.inputType==='insertText' && e.data==='[' && span.isConnected && !session.signal.aborted) {
      insertion=linkShortcut(b,selection.start)
      if (insertion) run('link')
    }
  })
  span.contentEditable = 'plaintext-only'
  span.setAttribute('role','textbox')
  span.setAttribute('aria-multiline','true')
  span.setAttribute('aria-label',list?'List item '+(list.item+1)+', level '+(list.rows[list.item].depth+1):
    bt(block.type==='heading'?'Heading':block.type==='paragraph'?'Paragraph':'Text'))
  redraw()
  if (caret!==undefined) span.scrollIntoView({block:'nearest',inline:'nearest'})
  return true
}
