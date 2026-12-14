import type {Author,EditorState,PublicationReview,User} from '../../types/admin.ts'
import type {Block,Mark,TextRange} from '../../types/blocks.ts'
import type {Entry,Site} from '../../types/content.ts'
import type {PublicNote} from '../../server/content/collaboration.ts'
import type {Peer} from './presence.ts'

type Tree=Entry|Block
type Shared={pages:Set<Tree>,ids:Map<string,string|null>}
export type Conflict={key:string,label:string,base:unknown,local:unknown,remote:unknown}
export type Choices=Record<string,'local'|'remote'>
type Remote=Pick<EditorState,'site'|'version'|'user'>
type Saved=Pick<EditorState,'version'|'releases'> & {time:string}
type WorkingDraft={site:Site,change:number,saved:number,undo:{site:Site}[],redo:{site:Site}[]}
type Session<R extends Remote>={
  site:Site;version:number;user:User;read:()=>WorkingDraft
  apply:(remote:R,range?:TextRange)=>void;busy:(review?:boolean)=>boolean
  resumeWriting?:(site:Site)=>TextRange|false|undefined
  resolve?:(conflicts:Conflict[],local:Site,remote:Site)=>Choices|null|undefined|Promise<Choices|null|undefined>
  request:(path:'site'|'publish'|'draft',data?:ReturnType<typeof draftPayload> & {version:number,pageId?:string,actorId:string,review?:string})=>Promise<R|Saved>
  capture?:(site:Site,previous?:Site)=>Site
}
type Collaboration=Pick<Session<EditorState>,'site'|'version'|'user'|'capture'|'apply'> & {
  read:()=>WorkingDraft & {page:Entry,selected?:Block|null};recoveryKey?:string
  recover?:(site:Site,id:string)=>void;select:(id:string)=>void;retry:()=>void;notify:(text:string)=>void
}
type Update={pageId:string,version:number,people:Peer[],open:number,unread:number,mentions:number,notes?:PublicNote[],candidates:Author[]}
const isBlock=(value:unknown):value is Block=>object(value) && typeof value.id==='string' && typeof value.type==='string'
const isTrees=(value:unknown):value is Tree[]=>Array.isArray(value) && value.every(isBlock)
const mergedSite=(value:unknown):value is Site=>object(value) && Array.isArray(value.pages)
const isMark=(value:unknown):value is Mark=>object(value) && typeof value.type==='string' && typeof value.start==='number' && typeof value.end==='number'
function requestError(error:unknown) {
  const fields=object(error)?error:{}
  return {message:error instanceof Error?error.message:String(error),status:typeof fields.status==='number'?fields.status:0,
    paused:!!fields.paused,deferred:!!fields.deferred,retryDraft:!!fields.retryDraft}
}
import {captureSite,draftPayload} from './changes.ts'
import { createRecovery } from './recovery.ts'
import { api } from '../content/entry.ts'
import {publicationPayload} from '../content/publication-review.ts'
import {appendErrorDetails} from './error-details.ts'
import { escape as esc } from '../site/render.ts'
import { walkBlocks } from '../site/content.ts'
import { renderInline,updateText,writingSelection } from './format.ts'
import {mergeInline,mapWritingRange} from './inline-change.ts'
import {presenceLayer} from './presence.ts'
import {bt} from './builder-i18n.ts'

const clone = <T>(value:T)=>structuredClone(value)
const object = (value:unknown):value is Record<string,unknown>=>!!value && typeof value==='object' && !Array.isArray(value)
const get = (obj:object,key:string):unknown=>Object.hasOwn(obj,key) ? Reflect.get(obj,key) : undefined
function same(a:unknown,b:unknown):boolean {
  if (a===b) return true
  if (!a || !b || typeof a!=='object' || typeof b!=='object' || Array.isArray(a)!==Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length===Object.keys(b).length && keys.every(key=>Object.hasOwn(b,key) && same(get(a,key),get(b,key)))
}
function locations(site:Pick<Site,'pages'>,shared?:Shared) {
  const seen = new Map<string,string|null>()
  function valid(items:(Entry|Block)[],parent:string|null):boolean {
    return Array.isArray(items) && items.every(item=>{
      if (!object(item) || typeof item.id!=='string' || !item.id || seen.has(item.id)) return false
      seen.set(item.id,parent)
      if(parent===null && shared?.pages.has(item)) return true
      if(shared?.ids.has(item.id)) return false
      return item.children===undefined || valid(item.children,item.id)
    })
  }
  return valid(site?.pages,null) && seen
}
const blockLabel = (block:Block|Entry)=>block.title || ('name' in block && block.name) || ('text' in block && block.text?.slice(0,48)) || block.type || block.id

// Match pages and nested blocks by ID. Positional arrays (padding, slides, etc.)
// stay atomic. Leave overlapping inline edits for manual review.
export function mergeDraft(base:Site,local:Site,remote:Site,choices:Choices|'remote'={},shared?:Shared) {
  const [before,mine,theirs] = [base,local,remote].map(site=>locations(site,shared))
  if (!before || !mine || !theirs) throw Error('Draft contains missing or duplicate page or block IDs.')
  const conflicts:Conflict[] = []
  function conflict<T>(path:string[],label:string,b:unknown,l:T,r:T):T {
    const key = JSON.stringify(path)
    const choice = choices==='remote' ? 'remote' : choices[key]
    if (choice!=='local' && choice!=='remote') conflicts.push({key,label,base:b,local:l,remote:r})
    return choice==='remote' ? r : l
  }
  function atomic<T>(path:string[],label:string,b:unknown,l:T,r:T):T {
    if (same(l,r) || same(b,r)) return l
    if (same(b,l)) return r
    return conflict(path,label,b,l,r)
  }
  function collection(path:string[],label:string,b:Tree[],l:Tree[],r:Tree[]) {
    const maps = [b,l,r].map(items=>new Map(items.map(item=>[item.id,item])))
    const result = new Map<string,unknown>()
    for (const id of new Set(maps.flatMap(map=>[...map.keys()]))) {
      const [before,mine,theirs] = maps.map(map=>map.get(id))
      const description = [label,blockLabel((before || mine || theirs)!)].filter(Boolean).join(' › ')
      const value = merge([...path,id],description,before,mine,theirs)
      if (value!==undefined) result.set(id,value)
    }
    const [original,mine,theirs] = maps.map(map=>[...map.keys()].filter(id=>result.has(id)))
    const shared = (id:string)=>maps[1].has(id) && maps[2].has(id)
    const order = atomic([...path,'#order'],(label || 'Pages')+' › Order',
      original.filter(shared),mine.filter(shared),theirs.filter(shared))
    const localFirst = same(order,mine.filter(shared))
    const first = localFirst ? mine : theirs, second = localFirst ? theirs : mine
    // Insert each other-side addition before its next surviving neighbour.
    const pending = new Map<string|null,string[]>()
    let next:string|null = null
    for (let i=second.length-1;i>=0;i--) {
      const id = second[i]
      if (shared(id)) next=id
      else {
        if (!pending.has(next)) pending.set(next,[])
        pending.get(next)!.push(id)
      }
    }
    const merged = []
    for (const id of [...first,null]) {
      if (pending.has(id)) merged.push(...pending.get(id)!.reverse().map(key=>result.get(key)))
      if (id!==null) merged.push(result.get(id))
    }
    return merged
  }
  function merge(path:string[],label:string,b:unknown,l:unknown,r:unknown):unknown {
    if (same(l,r) || same(b,r)) return l
    if (same(b,l)) return r
    if (['pages','templates','children'].includes(path.at(-1)??'') && isTrees(b) && isTrees(l) && isTrees(r)) return collection(path,label,b,l,r)
    if (!object(l) || !object(r) || !(object(b) || (b===undefined && !l.id && !r.id))) return conflict(path,label,b,l,r)
    const originalFields=object(b)?b:{}
    if (originalFields.id && (l.type!==originalFields.type || r.type!==originalFields.type)) return conflict(path,label,b,l,r)
    const keys = new Set([...Object.keys(originalFields),...Object.keys(l),...Object.keys(r)])
    const fields:[string,unknown][] = []
    if (originalFields.id && (keys.has('marks') || keys.has('text'))) {
      const inline = (item:Record<string,unknown>)=>({text:item.text,marks:item.marks})
      const original=inline(originalFields),local=inline(l),remote=inline(r)
      const value = same(local,remote) || same(original,remote) ? local : same(original,local) ? remote :
        (isBlock(b) && isBlock(l) && isBlock(r)?mergeInline(b,l,r):undefined) ?? conflict([...path,'text'],label+' › Text and formatting',original,local,remote)
      fields.push(...Object.entries(value))
      keys.delete('text')
      keys.delete('marks')
    }
    for (const key of keys) {
      const title = ['pages','templates','children'].includes(key) ? label : [label,key].filter(Boolean).join(' › ')
      const value = originalFields.id && ['updatedAt','publishedAt','createdAt'].includes(key) ? r[key] :
        merge([...path,key],title,get(originalFields,key),get(l,key),get(r,key))
      fields.push([key,value])
    }
    return Object.fromEntries(fields.filter(([,value])=>value!==undefined))
  }
  const moved = [...before].some(([id,parent])=>mine.get(id)!==parent && theirs.get(id)!==parent && mine.get(id)!==theirs.get(id))
  const merged = moved ? null : merge([],'',base,local,remote)
  let site:Site
  // Incompatible moves or a simultaneous deletion can't leave two copies of one ID.
  if (mergedSite(merged) && locations(merged,shared)) site=merged
  else {
    conflicts.length = 0
    site = conflict(['#tree'],'Incompatible block moves — choose a complete draft',base,local,remote)
  }
  // Only the immutable undo stack may retain references to input snapshots.
  return {site:shared?site:clone(site),conflicts}
}

export function draftSession<R extends Remote>({site,version,user,read,apply,busy,resumeWriting,resolve,request,capture=captureSite}:Session<R>) {
  let base = capture(site), writing = false
  function verify(remote:R) {
    if (remote.user.id!==user.id || remote.user.role!==user.role || !remote.site.pages.length) {
      throw Object.assign(Error('Your editing access changed. Save a local copy before signing in again.'),{status:403})
    }
  }
  function replace(remote:R,next:Site) {
    const state = read()
    const writingRange=resumeWriting?.(next)
    if(writingRange===false) return false
    const nextBase=capture(remote.site,base)
    // Validate common immutable subtrees once. Keep their IDs reserved so
    // an incompatible block move cannot silently create duplicate IDs.
    const history=[...state.undo,...state.redo]
    let shared:Shared|undefined
    if(history.length && base.pages.length>=10) {
      let pages=new Set(base.pages)
      for(const snapshot of [nextBase,...history.map(entry=>entry.site)]) {
        pages=new Set(snapshot.pages.filter(page=>pages.has(page)))
        if(!pages.size) break
      }
      const ids=locations({pages:[...pages]})
      if(ids) shared={pages,ids}
    }
    // Undo must never restore a stale copy of another editor’s work.
    const rebased=history.map(entry=>mergeDraft(base,entry.site,nextBase,'remote',shared).site)
    history.forEach((entry,index)=>{entry.site=rebased[index]})
    version = remote.version
    base = nextBase
    apply({...remote,site:next},writingRange)
    return true
  }
  async function pull(latest:number) {
    const state = read()
    if (latest<=version || writing || busy() || state.saved!==state.change) return false
    const remote = await request('site')
    if (!('site' in remote)) throw Error('Missing draft response.')
    const current = read()
    if (remote.version<=version || writing || busy() || current.saved!==current.change || current.change!==state.change) return false
    verify(remote)
    return replace(remote,remote.site)
  }
  async function save(publish=false,pageId?:string,approval?:PublicationReview) {
    writing = true
    try {
      for (let attempt=0;attempt<3;attempt++) {
        const state = read()
        const submitted = capture(state.site,base), revision = state.change
        try {
          if(approval && state.saved!==revision) throw Error(bt('This review is out of date. Close it and review the site again.'))
          const result = await request(publish?'publish':'draft',approval?publicationPayload(version,user.id,approval):
            {...draftPayload(base,submitted),version,pageId,actorId:user.id})
          if('site' in result) throw Error('Missing save confirmation.')
          version = result.version
          base = submitted
          return {...result,site:submitted,revision}
        } catch (error) {
          if (!object(error) || error.status!==409) throw error
          const remote = await request('site')
          if (!('site' in remote)) throw Error('Missing draft response.')
          if (remote.version<=version) throw error
          verify(remote)
          const latest = read()
          if (approval && latest.saved===latest.change) {
            if(!busy()) replace(remote,remote.site)
            throw error
          }
          const defer=()=>{throw Object.assign(Error('Finish editing this field to sync the latest draft.'),{deferred:true})}
          if (busy()) defer()
          let result = mergeDraft(base,latest.site,remote.site)
          const choices:Choices = {}
          while (result.conflicts.length) {
            if(busy(true)) defer()
            const selection = await resolve?.(result.conflicts,latest.site,remote.site)
            if (!selection) throw Object.assign(Error('Draft kept in this tab. Review the conflict before saving.'),{paused:true,status:409})
            if (read().change!==latest.change) throw Object.assign(Error('Your draft changed. Review the latest edits.'),{deferred:true})
            Object.assign(choices,selection)
            result = mergeDraft(base,latest.site,remote.site,choices)
          }
          if(!replace(remote,result.site)) defer()
          if (publish) throw Object.assign(Error('Draft updated. Review the merged changes before publishing again.'),{retryDraft:true})
        }
      }
      throw Object.assign(Error('The draft is still changing. Save again to sync your edits.'),{status:409})
    } finally { writing=false }
  }
  function hasPage(page:Entry) {
    return !!(page.type==='template'?base.templates:base.pages)?.some(entry=>entry.id===page.id)
  }
  return {save,pull,hasPage,base:()=>base,version:()=>version}
}

function download(site:Site) {
  const link = document.createElement('a')
  link.download = 'plinth-local-draft.json'
  link.href = URL.createObjectURL(new Blob([JSON.stringify(site,null,2)],{type:'application/json'}))
  link.click()
  URL.revokeObjectURL(link.href)
}
function preview(value:unknown) {
  if (value===undefined) return '<em>Deleted</em>'
  if (object(value) && typeof value.text==='string' && Object.keys(value).every(key=>key==='text' || key==='marks')) {
    const marks=Array.isArray(value.marks)?value.marks.filter(isMark):undefined
    const inline = renderInline({text:value.text,marks,type:'paragraph'},esc,()=> '#')
    const links = marks?.filter(mark=>mark.type==='link').map(mark=>esc(mark.href)).join(', ')
    return '<pre>'+inline+'</pre>'+(links?'<small>'+links+'</small>':'')
  }
  const text = typeof value==='string' ? value : JSON.stringify(value,null,2)
  return '<pre>'+esc(text.length>6000?text.slice(0,6000)+'…':text)+'</pre>'
}
function review(conflicts:Conflict[],local:Site) {
  const dialog = document.createElement('dialog')
  dialog.className = 'pc-dialog pc-review'
  dialog.setAttribute('aria-labelledby','pc-review-title')
  dialog.innerHTML = `<form>
    <header><h2 id="pc-review-title">Review overlapping edits</h2><button type="button" data-copy>Download my draft</button></header>
    <p>Choose which version to keep for each change. Your work stays in this tab until you save.</p>
    <div class="pc-scroll">
      ${conflicts.map((item,i)=>`<fieldset>
        <legend>${esc(item.label)}</legend>
        <div class="pc-compare">${(['local','remote'] as const).map(side=>`<label><span>
          <input type="radio" required name="choice${i}" value="${side}">${side==='local'?'My edit':'Current server edit'}
          </span>${preview(item[side])}</label>`).join('')}</div>
        <details><summary>Original value</summary>${preview(item.base)}</details>
      </fieldset>`).join('')}
    </div>
    <footer><button type="button" data-later>Review later</button><button class="primary">Merge and save draft</button></footer>
  </form>`
  return new Promise<Choices|undefined>(done=>{
    let choices:Choices|undefined
    dialog.querySelector<HTMLButtonElement>('[data-copy]')!.onclick = ()=>download(local)
    dialog.querySelector<HTMLButtonElement>('[data-later]')!.onclick = ()=>dialog.close()
    dialog.querySelector('form')!.onsubmit = e=>{
      e.preventDefault()
      const form = new FormData(dialog.querySelector('form')!)
      choices = Object.fromEntries(conflicts.map((item,i)=>[item.key,form.get('choice'+i)==='remote'?'remote':'local']))
      dialog.close()
    }
    dialog.onclose = ()=>{dialog.remove();done(choices)}
    document.body.append(dialog)
    dialog.showModal()
  })
}

const control = (key:string,label:string,extra='')=>`<button type="button" data-note="${key}" ${extra}>${label}</button>`
const noteDate = (iso:string)=>new Date(iso).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})
function findBlock(page:Entry,id:string) {
  let found:Block|undefined
  walkBlocks(page,item=>{if(item.id===id) found=item})
  return found
}
function selectedText() {
  const selection=document.getSelection()
  if (!selection?.rangeCount || selection.isCollapsed) return
  const range=selection.getRangeAt(0)
  const span=range.startContainer.parentElement?.closest('#canvas .copy')
  const blockId=span?.closest<HTMLElement>('[data-id]')?.dataset.id
  if (!blockId || !span?.contains(range.endContainer)) return
  const quote=range.toString()
  if (!quote.trim() || quote.length>280) return
  const before=document.createRange()
  before.selectNodeContents(span)
  before.setEnd(range.startContainer,range.startOffset)
  return {blockId,start:before.toString().length,quote}
}
function highlight(note:PublicNote) {
  const span=document.querySelector('#canvas [data-id="'+note.blockId+'"] .copy')
  if (!span) return false
  const {quote,start}=note
  if(!quote || start===null) return false
  const text=span.textContent
  let offset=start
  if (text.slice(offset,offset+quote.length)!==quote) {
    offset=text.indexOf(quote)
    if (offset<0 || offset!==text.lastIndexOf(quote)) return false
  }
  const walker=document.createTreeWalker(span,NodeFilter.SHOW_TEXT)
  const range=document.createRange()
  let node,position=0
  while ((node=walker.nextNode())) {
    if(!(node instanceof Text)) continue
    const end=position+node.length
    if (position<=offset && offset<end) range.setStart(node,offset-position)
    if (end>=offset+quote.length) {
      range.setEnd(node,offset+quote.length-position)
      if (CSS.highlights) {
        const mark=new Highlight(range)
        CSS.highlights.set('plinth-note',mark)
        setTimeout(()=>{if(CSS.highlights.get('plinth-note')===mark) CSS.highlights.delete('plinth-note')},8000)
      } else {
        document.getSelection()?.removeAllRanges()
        document.getSelection()?.addRange(range)
      }
      span.scrollIntoView({block:'nearest'})
      return true
    }
    position=end
  }
  return false
}

function mentionPicker(form:HTMLFormElement,candidates:()=>Author[],existing:PublicNote['mentions']=[]) {
  const area=form.querySelector('textarea')!
  const menu=form.querySelector<HTMLElement>('[role=listbox]')!
  const model={type:'paragraph',text:area.value,marks:existing.map(({start,length,userId})=>({
    type:'mention',start,end:start+length,userId,label:area.value.slice(start,start+length)
  }))}
  let choices:Author[]=[],index=0,start:number
  function close() {
    menu.hidden=true
    area.removeAttribute('aria-activedescendant')
  }
  function focus() {
    for (const [i,option] of [...menu.children].entries()) option.setAttribute('aria-selected',String(i===index))
    area.setAttribute('aria-activedescendant',menu.children[index].id)
    menu.children[index].scrollIntoView({block:'nearest'})
  }
  function sync() {
    updateText(model,area.value)
    model.marks=model.marks?.filter(mark=>area.value.slice(mark.start,mark.end)===mark.label) || []
  }
  function suggest() {
    sync()
    const match=area.value.slice(0,area.selectionStart).match(/(?:^|\s)@([^\s@]*)$/)
    if (!match || area.selectionStart!==area.selectionEnd) return close()
    start=area.selectionStart-match[1].length-1
    choices=candidates().filter(person=>person.name.toLowerCase().includes(match[1].toLowerCase()) &&
      !model.marks.some(m=>m.userId===person.id)).slice(0,20)
    if (!choices.length) return close()
    index=0
    menu.innerHTML=choices.map((person,i)=>'<div id="pc-option-'+i+'" role="option">'+esc(person.name)+
      (choices.some(p=>p!==person && p.name===person.name)?' · '+esc(person.id.slice(0,8)):'')+'</div>').join('')
    menu.hidden=false
    focus()
  }
  function choose(i:number) {
    const person=choices[i]
    const label='@'+person.name
    area.setRangeText(label+' ',start,area.selectionEnd,'end')
    sync()
    model.marks.push({type:'mention',start,end:start+label.length,label,userId:person.id})
    area.focus()
    close()
  }
  area.oninput=area.onclick=suggest
  area.onblur=close
  area.onkeydown=event=>{
    if (menu.hidden || event.isComposing) return
    if (!['ArrowDown','ArrowUp','Enter','Escape'].includes(event.key)) return close()
    event.preventDefault()
    if (event.key==='Escape') return close()
    if (event.key==='Enter') return choose(index)
    index=(index+(event.key==='ArrowUp'?-1:1)+choices.length)%choices.length
    focus()
  }
  menu.onpointerdown=e=>e.preventDefault()
  menu.onclick=e=>{if (e.target instanceof Element && e.target.role==='option') choose([...menu.children].indexOf(e.target))}
  return {
    refresh:()=>{if (document.activeElement===area && menu.hidden) suggest()},
    tags:()=>{
      sync()
      return model.marks.filter(mark=>!mark.start || /\s/.test(area.value[mark.start-1])).map(({userId,start})=>({userId,start}))
    }
  }
}
function noteText(note:PublicNote) {
  let start=0,result=''
  for (const tag of note.mentions) {
    result+=esc(note.text.slice(start,tag.start))+'<mark class="pc-mention">'+esc(note.text.slice(tag.start,tag.start+tag.length))+'</mark>'
    start=tag.start+tag.length
  }
  return result+esc(note.text.slice(start))
}
function noteHTML(note:PublicNote,page:Entry,replies?:PublicNote[]):string {
  const {id,parentId,blockId,resolved} = note
  const block = blockId && findBlock(page,blockId)
  const anchor = block ? control('jump:'+id,esc(note.quote?'“'+note.quote+'”':blockLabel(block))) : blockId ? 'Removed block' : 'Page'
  return `<article data-message="${id}" class="${parentId?'pc-child':'pc-note'}">
    ${parentId?'':'<div class="pc-anchor">'+anchor+'</div>'}
    <div class="pc-row"><strong>${esc(note.name)}</strong><time>${noteDate(note.created)}${note.edited?' · edited':''}</time>
      ${note.unread?'<span class="pc-unread">Unread</span>':''}
      ${note.mentions.some(tag=>tag.mine)?'<small>Mentioned you</small>':''}
      ${resolved?'<small>Resolved</small>':''}</div>
    <p class="pc-text">${noteText(note)}</p>
    <div class="pc-row pc-controls">
      ${['👍','❤️','👀'].map(emoji=>{
        const reaction = note.reactions.find(item=>item.emoji===emoji)
        return control('react:'+id+':'+emoji,emoji+(reaction?' '+reaction.count:''),`aria-pressed="${!!reaction?.mine}" aria-label="React ${emoji}, ${reaction?.count||0}"`)
      }).join('')}
      ${!parentId && !resolved ? control('reply:'+id,'Reply') : ''}
      ${note.mine ? control('edit:'+id,'Edit') : ''}
      ${note.canDelete && !replies?.length ? control('delete:'+id,'Delete') : ''}
      ${!parentId ? control((resolved?'reopen:':'resolve:')+id,resolved?'Reopen':'Resolve') : ''}
    </div>
    ${replies?.map(reply=>noteHTML(reply,page)).join('') || ''}
  </article>`
}

export function startCollaboration({site,version,user,recoveryKey,recover,read,apply,select,retry,notify,capture}:Collaboration) {
  const clientId = crypto.randomUUID()
  const dialog = document.createElement('dialog')
  dialog.className = 'pc-dialog pc-notes'
  dialog.setAttribute('aria-labelledby','pc-title')
  const warning = document.createElement('div')
  warning.className = 'pc-warning'
  warning.hidden = true
  warning.setAttribute('role','alert')
  document.body.append(dialog,warning)
  const $ = <T extends HTMLElement=HTMLElement>(selector:string)=>dialog.querySelector<T>(selector)!
  let pageId:string, notes:PublicNote[]=[], people:Peer[]=[], open=0, mode='add', active:PublicNote|undefined, filter='open', sequence=0
  let candidates:Author[]=[], unread=0, mentions=0, picker:ReturnType<typeof mentionPicker>, shown:PublicNote[]=[]
  let anchor:ReturnType<typeof selectedText>|null, pendingAnchor:typeof anchor, linkedNote:string|null
  let pointer=false, deferred=false, paused=false, disconnected=false, composing=false, awaitingPage=false
  function currentRange() {
    const {selected}=read()
    if(!selected || !['paragraph','heading'].includes(selected.type) || document.activeElement?.textContent!==selected.text) return
    return writingSelection(selected)
  }
  const busy = (review=false)=>document.hidden || pointer || composing || !!document.querySelector('dialog[open],.slash-menu') ||
    document.activeElement?.matches('input,select,textarea') ||
    (!!document.querySelector('[contenteditable]:not([contenteditable=false])') && (review || !currentRange()))
  function resumeWriting(next:Site):TextRange|false|undefined {
    const range=currentRange()
    if(!range) return
    const {page,selected}=read()
    if(!selected || typeof selected.text!=='string') return false
    const entry=(page.type==='template'?next.templates:next.pages)?.find(p=>p.id===page.id && !p.trashedAt)
    const target=entry && findBlock(entry,selected.id)
    if(!target || target.type!==selected.type || target.bindings?.text || target.hidden || target.locked ||
      typeof target.text!=='string') return false
    return mapWritingRange(selected.text,target.text,range) || false
  }
  const session = draftSession<EditorState>({site,version,user,read,apply,busy,resumeWriting,resolve:review,capture,
    request:(path,data)=>path==='site'?api('site'):api<Saved>(path,data)})
  const displayPeers=presenceLayer(read,session.version)
  let pulse:ReturnType<typeof setTimeout>
  const recovery = recoveryKey && recover ? createRecovery({
    recoveryKey,user,read,base:session.base,recover,capture,merge:mergeDraft,resolve:review,notify
  }):undefined
  function refresh() {
    const page = read().page
    if (pageId!==page.id || awaitingPage && session.hasPage(page)) {
      pageId = page.id
      awaitingPage=!session.hasPage(page)
      notes=[]
      people=[]
      displayPeers(people)
      open=unread=mentions=0
      candidates=[]
      ping()
    }
    const button = document.getElementById('collaboration')
    if (!button) return
    button.toggleAttribute('disabled',awaitingPage)
    const title = awaitingPage?bt('Notes are available after the first draft save.'):'Editorial notes · '+open+' open · '+unread+' unread · '+mentions+(mentions===1?' new mention':' new mentions')+
      (people.length?' · Also editing: '+people.map(person=>person.name).join(', '):'')
    button.title = title
    button.setAttribute('aria-label',title)
    button.innerHTML = '<i aria-hidden="true"></i>'+(mentions?'<b>@'+mentions+'</b>':unread?'<b>'+unread+'</b>':open?'<b class="pc-count">'+open+'</b>':'')+
      (people.length?'<span>'+esc(bt('{count} online',{count:people.length}))+'</span>':'')
  }
  function list() {
    const {page,selected}=read()
    const search=$<HTMLInputElement>('.pc-search').value.trim().toLowerCase()
    const scope=$<HTMLSelectElement>('.pc-scope').value
    const replies=new Map<string,PublicNote[]>()
    for (const note of notes) if (note.parentId) {
      if (!replies.has(note.parentId)) replies.set(note.parentId,[])
      replies.get(note.parentId)!.push(note)
    }
    const threads=notes.filter(note=>{
      if (note.parentId || (filter!=='all' && !!note.resolved!==(filter==='resolved'))) return false
      if (scope==='block' && (!selected || note.blockId!==selected.id)) return false
      const group=[note,...(replies.get(note.id)||[])]
      if (scope==='unread' && !group.some(n=>n.unread)) return false
      if (scope==='mentions' && !group.some(n=>n.mentions.some(tag=>tag.mine))) return false
      return !search || group.some(n=>[n.name,n.text,n.quote].some(value=>value?.toLowerCase().includes(search)))
    }).reverse()
    shown=threads.flatMap(note=>[note,...(replies.get(note.id)||[])]).filter(note=>note.unread)
    $('[data-note=read]').hidden=!shown.length
    $('.pc-scope [value=unread]').textContent='Unread ('+unread+')'
    $('.pc-scope [value=mentions]').textContent='Mentions'+(mentions?' ('+mentions+')':'')
    $('.pc-scroll').innerHTML = threads.length ? threads.map(note=>noteHTML(note,page,replies.get(note.id))).join('') :
      '<div class="pc-empty"><strong>'+(search || scope?'No matching conversations':filter==='resolved'?'No resolved notes':filter==='open'?'No open notes':'No notes yet')+
      '</strong><p>'+(search || scope?'Change your search or filter.':filter==='resolved'?'Resolved conversations appear here.':'Leave a note on the page or selected block.')+'</p></div>'
    for (const tab of dialog.querySelectorAll<HTMLButtonElement>('[data-tab]')) tab.setAttribute('aria-pressed',String(tab.dataset.tab===filter))
    if (linkedNote) {
      const item=$('[data-message="'+linkedNote+'"]')
      if (item) {item.classList.add('pc-linked');item.scrollIntoView({block:'nearest'})}
      else $('[role=alert]').textContent='This note is no longer available.'
      linkedNote=null
    }
  }
  function composer(action='add',note?:PublicNote) {
    if(action!=='add' && !note) return
    mode = action
    active = note
    const {selected} = read()
    const heading = action==='edit'?'Edit your note':action==='reply'?'Reply to '+note?.name:''
    $('form').innerHTML = `${action==='add'?`<label>Attach to<select name="target">
      <option value="">This page</option>${selected?`<option selected value="${esc(selected.id)}">Selected block · ${esc(blockLabel(selected))}</option>`:''}
      ${anchor?'<option selected value="@text">Selected text · “'+esc(anchor.quote)+'”</option>':''}
      </select></label>`:`<div class="pc-row"><strong>${esc(heading)}</strong>${control('cancel','Cancel')}</div>`}
      <div class="pc-writing"><textarea name="text" aria-label="Note text" aria-autocomplete="list" aria-controls="pc-choices" maxlength="2000" required rows="3"
        placeholder="Write a note… Type @ to mention someone.">${action==='edit'?esc(note?.text):''}</textarea>
        <div class="pc-choices" id="pc-choices" role="listbox" aria-label="Mention a collaborator" hidden></div></div>
      <footer><small>Visible to people who can edit this page.</small><button class="primary">${action==='edit'?'Save edit':action==='reply'?'Reply':'Add note'}</button></footer>`
    picker=mentionPicker($<HTMLFormElement>('form'),()=>candidates,action==='edit'?note?.mentions:[])
    if (action!=='add') $('textarea').focus()
  }
  async function send(action='ping',data={}) {
    const state = read()
    const ticket = ++sequence
    clearTimeout(pulse)
    const range=state.saved===state.change && !composing && currentRange()
    const cursor=range?{...range,version:session.version()}:undefined
    const result = await api<Update>('collaboration',{clientId,pageId:state.page.id,actorId:user.id,
      selected:state.selected?.id,cursor,action,notes:dialog.open,...data})
    if (ticket!==sequence || result.pageId!==read().page.id) return
    if(action!=='presence') {
      open=result.open
      unread=result.unread
      mentions=result.mentions
    }
    people=result.people
    displayPeers(people)
    if(people.length) pulse=setTimeout(()=>{if(!dialog.open) ping('presence')},900)
    refresh()
    if (dialog.open && result.notes) {
      const changed = !same(notes,result.notes)
      if (!same(candidates,result.candidates)) {
        candidates=result.candidates
        picker.refresh()
      }
      notes=result.notes
      $('.pc-people').textContent = people.length ? 'Also editing · '+people.map(person=>{
        const block = person.blockId && findBlock(state.page,person.blockId)
        return (person.ownTab?bt('Your other tab'):person.name)+(block?' — '+blockLabel(block):'')
      }).join(', ') : 'Only you are editing this page.'
      if (changed || !$('.pc-scroll').children.length) list()
    }
    return result.version
  }
  async function ping(action='ping') {
    if (document.hidden || awaitingPage) return
    try {
      const latest = await send(action)
      if (latest!==undefined && await session.pull(latest) && action!=='presence') notify(bt('Loaded the latest draft.'))
    } catch (cause) {
      const error=requestError(cause)
      if(action==='presence' || [401,403,404].includes(error.status)) {
        people=[]
        displayPeers(people)
        refresh()
      }
      if (error.status===401) recovery?.stop()
      if (dialog.open) $('[role=alert]').textContent = error.message
      if (error.status===404 || error.status===403) {
        try { await session.pull(Infinity) } catch { /* The draft may no longer be accessible. */ }
      }
      if ([401,403,404].includes(error.status) && dialog.open) {
        notes=[]
        candidates=[]
        $('.pc-scroll').replaceChildren()
        $('.pc-choices').hidden=true
        $('.pc-people').textContent=''
      }
    }
  }
  function showNotes() {
    if (dialog.open || awaitingPage) return
    filter=linkedNote?'all':'open'
    anchor=pendingAnchor || selectedText()
    pendingAnchor=null
    notes=[]
    dialog.innerHTML = `<header><h2 id="pc-title">Editorial notes</h2>${control('close','Close')}</header>
      <p class="pc-people">Checking who’s here…</p>
      <div class="pc-filters"><input type="search" class="pc-search" placeholder="Search notes" aria-label="Search notes">
        <select class="pc-scope" aria-label="Filter conversations"><option value="">All notes</option>
          <option value="unread">Unread</option><option value="mentions">Mentions</option><option value="block">Selected block</option></select></div>
      <div class="pc-row pc-tabs"><button data-tab="open" aria-pressed="true">Open</button><button data-tab="resolved">Resolved</button>
        <button data-tab="all">All</button>${control('read','Mark as read','hidden title="Mark the displayed conversations as read"')}</div>
      <div class="pc-scroll"></div><p role="alert"></p><form method="post"></form>`
    $<HTMLInputElement>('.pc-search').oninput=list
    $<HTMLSelectElement>('.pc-scope').onchange=()=>{filter='all';list()}
    composer()
    dialog.showModal()
    ping()
  }
  function discardComposer() {
    const previous = mode==='edit' ? active?.text : ''
    return $<HTMLTextAreaElement>('textarea').value===previous || confirm('Discard the unfinished note?')
  }
  dialog.oncancel = e=>{if (!discardComposer()) e.preventDefault()}
  dialog.onclick = async event=>{
    const button = event.target instanceof Element && event.target.closest('button')
    if (!button) return
    if (button.dataset.tab) {filter=button.dataset.tab;list();return}
    if (!button.dataset.note) return
    const [action,id,emoji] = button.dataset.note.split(':')
    const note = notes.find(item=>item.id===id)
    $('[role=alert]').textContent = ''
    try {
      if (action==='close' || action==='jump') {
        if (!discardComposer()) return
        dialog.close()
        if (action==='jump' && note?.blockId) {
          select(note.blockId)
          if (note.quote && !highlight(note)) notify('The quoted text changed. Showing the original block.')
        }
      } else if (['cancel','reply','edit'].includes(action)) {
        if (discardComposer()) composer(action==='cancel'?'add':action,note)
      } else if (action==='read') {
        button.disabled=true
        const items=shown.map(({id,edited})=>({id,edited}))
        while (items.length) await send('read',{items:items.splice(0,200)})
      } else {
        if (action==='delete' && !confirm('Delete this note?')) return
        button.disabled=true
        await send(action,{id,emoji})
      }
    } catch (error) { $('[role=alert]').textContent=requestError(error).message }
    finally {button.disabled=false}
  }
  dialog.onsubmit = async event=>{
    event.preventDefault()
    const form = event.target
    if(!(form instanceof HTMLFormElement)) return
    const button = form.querySelector<HTMLButtonElement>('.primary')!
    const data = Object.fromEntries(new FormData(form))
    button.disabled=true
    $('[role=alert]').textContent = ''
    try {
      const quote=data.target==='@text'?anchor:undefined
      await send(mode,{text:data.text,blockId:quote?.blockId || data.target || null,anchor:quote,
        id:active?.id,previous:active?.text,previousEdit:active?.edited,mentions:picker.tags()})
      if (mode==='add') {
        filter='open'
        $<HTMLInputElement>('.pc-search').value=$<HTMLSelectElement>('.pc-scope').value=''
        anchor=null
      }
      composer()
      list()
    } catch (error) { $('[role=alert]').textContent=requestError(error).message }
    finally {button.disabled=false}
  }
  function resume() {
    if (deferred && !busy(true) && !paused) {
      deferred=false
      retry()
    }
  }
  function wake() { setTimeout(resume,0) }
  document.addEventListener('compositionstart',()=>composing=true)
  document.addEventListener('compositionend',()=>{composing=false;wake()})
  document.addEventListener('pointerdown',()=>pointer=true,true)
  for (const type of ['pointerup','pointercancel','dragend','drop']) document.addEventListener(type,()=>{pointer=false;wake()},true)
  window.addEventListener('blur',()=>pointer=false)
  document.addEventListener('focusout',wake)
  document.addEventListener('close',wake,true)
  document.addEventListener('visibilitychange',()=>{if (!document.hidden) {wake();ping()}})
  window.addEventListener('pagehide',()=>{
    clearTimeout(pulse)
    fetch('/api/collaboration',{method:'POST',keepalive:true,headers:{'X-Plinth':'editor','Content-Type':'application/json'},
      body:JSON.stringify({clientId,pageId,actorId:user.id,action:'leave'})}).catch(()=>{})
  })
  dialog.addEventListener('close',()=>{if(people.length) ping('presence')})
  const notesButton=document.getElementById('collaboration')!
  document.addEventListener('pointerdown',e=>{pendingAnchor=e.target instanceof Node && notesButton.contains(e.target)?selectedText():null},true)
  notesButton.onclick=showNotes
  document.addEventListener('keydown',e=>{
    if (!e.defaultPrevented && !e.isComposing && !e.getModifierState('AltGraph') && !e.shiftKey && e.altKey &&
        (e.metaKey ? e.code==='KeyM' : e.ctrlKey && e.key.toLowerCase()==='m') && !document.querySelector('dialog[open]') &&
        !document.body.classList.contains('preview')) {
      e.preventDefault()
      showNotes()
    }
  })
  warning.onclick = event=>{
    if(!(event.target instanceof HTMLElement)) return
    if (event.target.dataset.note==='copy') download(read().site)
    if (event.target.dataset.note==='retry') {paused=false;warning.hidden=true;retry()}
    if (event.target.dataset.note==='dismiss') warning.hidden=true
  }
  window.addEventListener('online',()=>{
    const {saved,change}=read()
    if(disconnected && !paused && saved!==change) retry()
  })
  refresh()
  const link=new URLSearchParams(location.search)
  if ((link.get('page') || link.get('template'))===read().page.id && /^[\w-]{36}$/.test(link.get('note')||'')) {
    linkedNote=link.get('note')
    showNotes()
  }
  setInterval(()=>{resume();ping()},12000)
  async function save(publish=false,pageId?:string,approval?:PublicationReview) {
    if (paused) throw Error('Resolve the draft conflict before saving.')
    if (deferred && busy()) throw Error('Finish editing this field to sync the latest draft.')
    deferred=false
    try {
      const result=await session.save(publish,pageId,approval)
      if (awaitingPage) refresh()
      recovery?.saved(result.revision)
      disconnected=false
      warning.hidden=true
      return result
    } catch (cause) {
      const error=requestError(cause)
      if (error.status===401) recovery?.stop()
      if (error.deferred || error.retryDraft) {deferred=true;wake()}
      else {
        paused=!!error.paused || [401,403].includes(error.status)
        disconnected=!error.status && cause instanceof TypeError
        const heading=error.paused?'Draft conflict':paused?'Editing access changed':
          publish?object(cause) && cause.publication?'Publication failed':'Publication not confirmed':disconnected?'Connection lost':'Draft not saved'
        const message=disconnected?
          (publish?error.message+' ':'')+bt('Keep this tab open. You can save the draft when you reconnect.'):
          error.message
        warning.innerHTML='<strong>'+bt(heading)+'</strong><p>'+esc(message)+'</p>'+
          (error.status===401?'<a href="/admin/login" target="_blank" rel="noopener">'+bt('Sign in again')+' ↗</a>':'')+
          control('retry',bt(error.paused?'Review edits':publish?'Save draft':'Retry save'))+control('copy',bt('Download my draft'))+
          (paused?'':control('dismiss',bt('Dismiss')))
        appendErrorDetails(warning,cause,publish?(pageId?'publishEntry':'publish'):'draft')
        warning.hidden=false
      }
      throw cause
    }
  }
  return {refresh,save,base:session.base,checkpoint:()=>recovery?.checkpoint()}
}
