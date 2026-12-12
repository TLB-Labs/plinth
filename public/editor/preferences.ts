import type {User} from '../../types/admin.ts'
import type {Site,Entry} from '../../types/content.ts'
import type {Icon} from '../../types/blocks.ts'
import {bt} from './builder-i18n.ts'
import {blockChoices,searchBlocks} from './inserter.ts'

type Choice=ReturnType<typeof blockChoices>[number]
import {escape as esc} from '../site/render.ts'

// Storage is already origin-scoped. Keep disabled plugin keys so a block
// stays hidden if that plugin is later re-enabled for this account.
export function preferenceState(user:Pick<User,'id'>,host:{localStorage:Pick<Storage,'getItem'|'setItem'>}=globalThis) {
  const key='plinth.preferences.'+user.id
  let stored:{spotlight?:unknown,distractionFree?:unknown,hidden?:unknown}|null=null
  try {stored=JSON.parse(host.localStorage.getItem(key)??'null')} catch {}
  const state={
    spotlight:stored?.spotlight===true,
    distractionFree:stored?.distractionFree===true,
    hidden:new Set<string>(Array.isArray(stored?.hidden)?stored.hidden.filter((item:unknown)=>typeof item==='string'):[]),
    save() {
      try {
        host.localStorage.setItem(key,JSON.stringify({spotlight:state.spotlight,distractionFree:state.distractionFree,hidden:[...state.hidden]}))
        return true
      } catch {return false}
    }
  }
  return state
}

export function blockPreferences(choices:Choice[],hidden:Set<string>,query:string,filter:string,icon:Icon) {
  const rows=searchBlocks(choices,query).filter(({key})=>filter==='all' || hidden.has(key)===(filter==='hidden'))
  const groups=new Map<string,Choice[]>()
  for(const row of rows) {
    if(!groups.has(row.category)) groups.set(row.category,[])
    groups.get(row.category)!.push(row)
  }
  return [...groups].map(([name,items])=>'<fieldset><legend>'+esc(bt(name))+'</legend>'+
    items.map(({key,title,symbol})=>'<label><input type="checkbox" data-block-key="'+esc(key)+'" '+
      (hidden.has(key)?'':'checked')+'>'+icon(symbol,15)+'<span>'+esc(title)+'</span></label>').join('')+
    '</fieldset>').join('') || '<p class="prefs-empty" role="status">'+bt('No blocks match these filters.')+'</p>'
}

export function installPreferences({canvas,context,icon,toast,refresh}:{canvas:HTMLElement,context:()=>{site:Site,page:Entry,user:User,preview:boolean},icon:Icon,toast:(message:string)=>void,refresh:()=>void}) {
  const state=preferenceState(context().user)
  const exit=document.createElement('button')
  exit.id='exit-writing'
  exit.type='button'
  exit.dataset.action='distraction-free'
  exit.innerHTML=icon('panel-left-open',16)+bt('Exit distraction-free')+' <kbd aria-hidden="true">Esc</kbd>'
  document.querySelector('#top .wordmark')!.before(exit)
  document.body.classList.toggle('plinth-writing',state.distractionFree)

  let lit:Element|null|undefined,current:Element|null|undefined
  function focus(target?:Element|null) {
    current=target
    if(!state.spotlight && !lit) return
    const next=state.spotlight && !context().preview && target?.getClientRects().length?target:null
    if(lit===next) return
    lit?.removeAttribute('data-lit')
    next?.setAttribute('data-lit','')
    canvas.toggleAttribute('data-spotlight',!!next)
    lit=next
  }
  function apply(next:Partial<ReturnType<typeof preferenceState>>) {
    const switching=next.distractionFree!==state.distractionFree
    Object.assign(state,next)
    if(switching) {
      document.body.classList.toggle('plinth-writing',state.distractionFree)
      document.body.classList.remove('show-left','show-right')
    }
    refresh()
    if(switching) {
      current?.scrollIntoView({block:'nearest',inline:'nearest'})
      const control=state.distractionFree?exit:document.querySelector<HTMLElement>('[data-action=commands]')
      control?.focus()
    }
    if(!state.save()) toast(bt('Browser storage is unavailable. Preferences apply to this tab only.'))
  }
  function toggle(mode:string) {
    if(context().preview) return
    if(mode==='spotlight') apply({spotlight:!state.spotlight})
    if(mode==='distraction-free') apply({distractionFree:!state.distractionFree})
  }
  function reveal() {
    if(state.distractionFree) toggle('distraction-free')
  }
  function open(initial?:string) {
    if(context().preview || document.querySelector('dialog[open]')) return
    const hidden=new Set(state.hidden)
    const choices=blockChoices(context(),true)
    const dialog=document.createElement('dialog')
    dialog.className='editor-prefs'
    dialog.setAttribute('aria-label',bt('Editor preferences'))
    const option=(key:'spotlight'|'distractionFree',title:string,note:string)=>'<label class="prefs-mode"><span><strong>'+bt(title)+'</strong><small>'+bt(note)+'</small></span>'+
      '<input type="checkbox" role="switch" aria-label="'+bt(title)+'" name="'+key+'" '+(state[key]?'checked':'')+'></label>'
    dialog.innerHTML='<header><strong>'+bt('Editor preferences')+'</strong><button type="button" class="icon-btn" data-cancel aria-label="'+bt('Close preferences')+'">'+icon('x',18)+'</button></header>'+
      '<div class="prefs-tabs" role="group" aria-label="'+bt('Preferences section')+'"><button type="button" data-tab="view">'+bt('View')+'</button><button type="button" data-tab="blocks">'+bt('Blocks')+'</button></div>'+
      '<div class="prefs-view">'+option('spotlight','Spotlight mode','Dim other blocks while you work on a selection.')+
      option('distractionFree','Distraction-free mode','Hide the sidebars and selection tools. Choose Exit or press Esc to return.')+
      '<p>'+bt('These settings apply to your account in this browser. They don’t change your pages or published site.')+'</p></div>'+
      '<div class="prefs-blocks"><p>'+bt('Choose the blocks shown in Insert, slash search and the command palette. Existing blocks stay editable.')+'</p>'+
      '<div class="prefs-search"><input type="search" autocomplete="off" aria-label="'+bt('Search block preferences')+'" placeholder="'+bt('Search blocks')+'…">'+
      '<select aria-label="'+bt('Filter blocks')+'"><option value="all">'+bt('All blocks')+'</option><option value="visible">'+bt('Visible')+'</option><option value="hidden">'+bt('Hidden')+'</option></select></div>'+
      '<div class="prefs-count"><span role="status"></span><button type="button" data-restore>'+bt('Show all blocks')+'</button></div>'+
      '<div class="prefs-list"></div></div>'+
      '<footer><button type="button" class="secondary" data-cancel>'+bt('Cancel')+'</button><button type="button" class="primary" data-apply>'+bt('Apply changes')+'</button></footer>'
    const find=<T extends HTMLElement=HTMLElement>(query:string)=>dialog.querySelector<T>(query)!
    const list=find('.prefs-list'),search=find<HTMLInputElement>('[type=search]'),filter=find<HTMLSelectElement>('select')
    function count() {
      const total=choices.filter(item=>hidden.has(item.key)).length
      find('.prefs-count span').textContent=bt('{total} of {count} hidden',{total,count:choices.length})
      find<HTMLButtonElement>('[data-restore]').disabled=!hidden.size
    }
    function draw() {
      list.innerHTML=blockPreferences(choices,hidden,search.value,filter.value,icon)
      list.scrollTop=0
      count()
    }
    function view(name:string) {
      for(const tab of dialog.querySelectorAll<HTMLButtonElement>('[data-tab]')) tab.setAttribute('aria-pressed',String(tab.dataset.tab===name))
      find('.prefs-view').hidden=name!=='view'
      find('.prefs-blocks').hidden=name!=='blocks'
      if(name==='blocks') {
        draw()
        search.focus()
      }
    }
    search.oninput=filter.onchange=draw
    list.onchange=e=>{
      if(!(e.target instanceof HTMLInputElement)) return
      const key=e.target.dataset.blockKey
      if(!key) return
      if(e.target.checked) hidden.delete(key)
      else hidden.add(key)
      if(filter.value==='all') return count()
      const index=[...list.querySelectorAll('input')].indexOf(e.target),scroll=list.scrollTop
      draw()
      list.scrollTop=scroll
      const inputs=list.querySelectorAll('input')
      const next=inputs[Math.min(index,inputs.length-1)] || filter
      next.focus()
    }
    dialog.onclick=e=>{
      const button=e.target instanceof Element && e.target.closest('button')
      if(!button) return
      if(button.dataset.tab) view(button.dataset.tab)
      if(button.hasAttribute('data-cancel')) dialog.close()
      if(button.hasAttribute('data-restore')) {
        hidden.clear()
        filter.value='all'
        draw()
        search.focus()
      }
      if(button.hasAttribute('data-apply')) {
        dialog.close()
        apply({hidden,spotlight:find<HTMLInputElement>('[name=spotlight]').checked,distractionFree:find<HTMLInputElement>('[name=distractionFree]').checked})
      }
    }
    dialog.onclose=()=>dialog.remove()
    document.body.append(dialog)
    dialog.showModal()
    view(initial==='blocks'?'blocks':'view')
  }
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented || e.isComposing || context().preview || document.querySelector('dialog[open]') ||
      e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable],[role=textbox]')) return
    if((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && e.code==='Backslash') {
      e.preventDefault()
      toggle('distraction-free')
    }
  })
  return Object.assign(state,{open,toggle,focus,reveal})
}
