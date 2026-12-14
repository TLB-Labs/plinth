import {bt} from './builder-i18n.ts'
import {reviewDefaults,styleGroup} from './inspector.ts'
import { blockChoices } from './inserter.ts'
import { copy,elements } from '../blocks/model.ts'
import { escape as esc } from '../site/render.ts'
import { cleanHTML } from '../site/html.ts'
import { permalink, walkBlocks } from '../site/content.ts'
import { styleKeys } from '../design/responsive.ts'

import type {Block,BlockStyle,Icon} from '../../types/blocks.ts'
import type {Entry,Site} from '../../types/content.ts'
import type {User} from '../../types/admin.ts'
import type {Plugins,PluginField} from '../../types/extensions.ts'
import type {Remember,FindBlock} from '../../types/editor.ts'
import type {Finding} from './accessibility-review.ts'

type Describe=(block:Block)=>string
type OutlinePage=Partial<Pick<Entry,'title'|'excerpt'|'description'|'fields'>> & Pick<Entry,'children'>
type Command={group:string;title:string;icon:string;action:string;detail:string}
interface CommandContext {
  page:Entry
  site:Pick<Site,'pages'|'plugins'>
  user?:User
  canAdmin?:boolean
  canUpload?:boolean
  canReview?:boolean
  preview?:boolean
  preferences?:{hidden:Set<string>;spotlight?:boolean;distractionFree?:boolean}
  plugins?:Plugins
}
type ToolState=CommandContext & {site:Site;selected?:Block;picked:Set<Block>;plugins:Plugins}
interface BuilderTools {
  context:()=>ToolState
  act:(action:string)=>Promise<unknown>
  remember:Remember
  changed:()=>void
  find:FindBlock
  insert:(item:Block)=>void
  select:(item:Block)=>void
  label:Describe
  symbol:Describe
  icon:Icon
  toast:(message:string)=>void
  left:HTMLElement
  canvas:HTMLElement
  targets:()=>string[]
  issue:(action:string)=>string|undefined
  pickLayer:(item:Block,range:boolean,scroll?:boolean)=>void
  designOwner:(block:Block)=>Block|undefined
}

export const isLocked = (b?:Block):boolean=>!!(b?.locked || b?.children?.some(isLocked))

// The editor clipboard only holds objects from this tab. A pasted snapshot
// must never push its old content back into a linked pattern.
export function pasteCopy<T extends Block>(source:T) {
  const fresh=copy(source)
  function unlink(b:Block) { delete b.syncId; delete b.syncKey; delete b.syncFields }
  unlink(fresh)
  walkBlocks(fresh,unlink)
  return fresh
}

const blockStyles:Record<string,(keyof Block)[]>={separator:['lineStyle','thickness'],spacer:['height'],table:['striped','fixedLayout'],
  gallery:['columns','gutter','crop','galleryMode','minTileWidth','tabletColumns','mobileColumns'],'media-text':['mediaRight']}

export function copyStyles(block:Block,fields?:Pick<PluginField,'key'|'responsive'>[]) {
  function values<T extends object>(source:T,keys:readonly (keyof T)[]) {
    const picked:Partial<T>={}
    for(const key of keys) if(Object.hasOwn(source,key)) picked[key]=structuredClone(source[key])
    return picked
  }
  const responsive=fields?.filter(f=>f.responsive).map(f=>f.key)
  const controls=responsive?.length && [block,block.tablet,block.mobile].map(b=>values(b?.values || {},responsive))
  return {type:block.type,base:values<BlockStyle>(block,styleKeys),tablet:values<BlockStyle>(block.tablet || {},styleKeys),mobile:values<BlockStyle>(block.mobile || {},styleKeys),
    specific:values(block,blockStyles[block.type] || []),controls}
}
export function pasteStyles(block:Block,styles:ReturnType<typeof copyStyles>) {
  Object.assign(block,structuredClone(styles.base))
  if (styles.type===block.type) Object.assign(block,structuredClone(styles.specific))
  for (const key of ['tablet','mobile'] as const) {
    if (Object.keys(styles[key]).length) Object.assign(block[key] ??= {},structuredClone(styles[key]))
  }
  if(styles.controls && styles.type===block.type) {
    for(const [index,values] of styles.controls.entries()) {
      if(!Object.keys(values).length) continue
      const target=index===0?block:(block[index===1?'tablet':'mobile']??={})
      Object.assign(target.values??={},values)
    }
  }
}

export function documentSummary(page:OutlinePage) {
  const headings:{id:string;level:number;text:string}[]=[],text:(string|undefined)[]=[]
  let paragraphs=0,blocks=0
  function visit(b:Block) {
    if (b.hidden || b.kind==='header' || b.kind==='footer' || b.name==='Footer' || b.type==='nav') return
    blocks++
    if (b.type==='paragraph') paragraphs++
    const value=b.type==='post-title'?page.title:b.type==='post-excerpt'?page.excerpt || page.description:
      b.type==='custom-field'?page.fields?.[b.field || '']:b.text
    if (b.type==='heading' || b.type==='post-title') {
      headings.push({id:b.id,level:b.level && [1,2,3,4,5,6].includes(b.level)?b.level:2,text:value || 'Untitled heading'})
    }
    text.push(value,b.caption,b.summary,b.citation,b.fileLabel,b.transcript)
    if (b.type==='classic' || b.type==='custom-html') text.push(cleanHTML(b.html).trim())
    if (b.type==='gallery') for (const item of b.items || []) text.push(item.caption)
    if (b.type==='tabs' || b.type==='accordion') for (const item of b.items || []) text.push(item.title,item.text)
    if (b.type==='table') for (const row of b.rows || []) text.push(...row)
    b.children?.forEach(visit)
  }
  page.children.forEach(visit)
  const word=new Intl.Segmenter(undefined,{granularity:'word'})
  const grapheme=new Intl.Segmenter(undefined,{granularity:'grapheme'})
  let words=0,characters=0
  for (const part of text) {
    if (!part) continue
    for (const token of word.segment(part)) if (token.isWordLike) words++
    for (const _ of grapheme.segment(part)) characters++
  }
  return {headings,words,characters,paragraphs,blocks,minutes:Math.ceil(words/200)}
}

export function outlineHTML(page:OutlinePage,selected?:Block) {
  const {headings,words,characters,paragraphs,blocks,minutes}=documentSummary(page)
  const stats={Words:words,Characters:characters,Paragraphs:paragraphs,Blocks:blocks}
  return '<div class="stack document-outline"><strong class="truncate">'+esc(page.title)+'</strong>'+
    '<div class="sub">'+bt('{count} min read',{count:minutes})+'</div>'+
    '<dl>'+Object.entries(stats).map(([name,count])=>'<div><dt>'+bt(name)+'</dt><dd>'+count+'</dd></div>').join('')+'</dl>'+
    '<button type="button" class="secondary" data-action="accessibility">'+bt('Accessibility review')+'</button>'+
    '<div class="outline-items">'+(headings.map(h=>'<button type="button" class="entry '+(selected?.id===h.id?'active':'')+
      '" style="--depth:'+(h.level-1)+'" data-action="select:'+esc(h.id)+'"><span>H'+h.level+'</span><span>'+esc(h.text)+'</span></button>').join('') ||
      '<p class="sub">'+bt('Add a heading or post title to see it in the outline.')+'</p>')+'</div></div>'
}

export function layerPathHTML(title:string,ancestors:Block[],selected:Block,label:Describe,icon:Icon) {
  const next=icon('chevron-right',13)
  const name=(value:string)=>'<span class="truncate" dir="auto">'+esc(value)+'</span>'
  return '<button type="button" data-action="focus-layers" aria-label="'+esc(bt('Layers for {title}',{title}))+'" title="'+esc(bt('Layers on this page'))+'">'+
    icon('layers',14)+name(title)+'</button>'+next+
    ancestors.map(item=>'<button type="button" data-action="select:'+esc(item.id)+'" title="'+esc(label(item))+'">'+
      name(label(item))+'</button>'+next).join('')+
    '<span aria-current="location" tabindex="-1" title="'+esc(label(selected))+'">'+name(label(selected))+'</span>'
}

export function commandItems(context:CommandContext,label:Describe,symbol:Describe) {
  const {site,page,canAdmin,canReview,canUpload,preferences,user={role:canAdmin?'administrator':'author'}}=context
  const items:Command[]=[]
  const add=(group:string,title:string,icon:string,action:string,detail='')=>items.push({group:bt(group),title,icon,action,detail})
  const nav=(title:string,icon:string,action:string)=>add('Commands',bt(title),icon,action)
  nav('Document outline','list-tree','panel:Outline')
  if (!context.preview) nav('Code editor','code-xml','code-editor')
  nav('Accessibility review','accessibility','accessibility')
  nav('Insert blocks','plus','panel:Insert')
  nav('Patterns and templates','layout-template','panel:Patterns')
  nav('Layers','layers','panel:Layers')
  nav('Pages and posts','files','panel:Pages')
  if(page.type!=='template') nav('Page settings','sliders-horizontal','page-options:'+page.id)
  nav('Preview','eye','preview')
  nav('History and revisions','history','panel:History')
  nav('New post','newspaper','new:post')
  if (canReview) nav('New page','file','new:page')
  if (canUpload) nav('Media library','image','panel:Media')
  if (canAdmin) {
    nav('Site templates','layout-template','go:templates')
    nav('Themes','palette','panel:Themes')
    nav('Plugins','blocks','panel:Plugins')
    nav('Site settings','settings','go:settings')
  }
  nav('Dashboard','layout-dashboard','go:dashboard')
  nav('Editor preferences','sliders-horizontal','preferences')
  nav('Block preferences','list-checks','preferences:blocks')
  nav((preferences?.spotlight?'Disable':'Enable')+' Spotlight mode','focus','spotlight')
  nav((preferences?.distractionFree?'Exit':'Enter')+' distraction-free mode','scan','distraction-free')
  add('Commands',bt('Editor help'),'circle-help','help',bt('Keyboard shortcuts'))
  for (const p of site.pages) {
    if (!p.trashedAt) add('Pages and posts',p.title,p.type==='post'?'newspaper':'file','page:'+p.id,permalink(site,p))
  }
  walkBlocks(page,b=>{
    const detail=String(b.type==='post-title'?page.title:b.text || b.summary || b.caption || '').replace(/\s+/g,' ').trim()
    add('Layers on this page',label(b),symbol(b),'select:'+b.id,detail)
  })
  for (const {key,title,symbol} of blockChoices({...context,user})) add('Insert blocks',bt('Insert {title}',{title}),symbol,'insert:'+key)
  return items
}

export function shortcutHTML(mac:boolean,query='') {
  const cmd=mac?'⌘':'Ctrl',alt=mac?'Option':'Alt',access=mac?'Control Option':'Shift Alt'
  const groups:[string,string,[string,string][]][]=[
    ['Editor tools','Drafts save automatically. Use Publish to release your changes and History to restore a draft.',[
      ['Command palette',cmd+' K'],['Keyboard shortcuts',access+' H'],['Layers',access+' O'],
      ['Save draft',cmd+' S'],['Undo',cmd+' Z'],['Redo',cmd+' Shift Z'],
      ['Editorial notes',cmd+' '+alt+' M'],['Code editor',cmd+' Shift '+alt+' M'],['Distraction-free mode',cmd+' Shift \\']
    ]],
    ['Layers','Select a block to style it. Shift-click to select a range, or choose Select multiple layers on a touch screen.',[
      ['Browse layers','↑ ↓'],['Collapse or expand','← →'],['Select layer','Enter'],['Toggle selection','Space'],
      ['Heading',access+' 1–6'],['Paragraph',access+' 0'],
      ['Edit text on canvas','F2'],['Extend selection','Shift ↑ ↓'],
      ['Layer actions','Shift F10'],['Move up',alt+' ↑'],['Move down',alt+' ↓'],
      ['Move into previous container',alt+' Shift →'],['Move out of container',alt+' Shift ←'],
      ['Group layers',cmd+' G'],['Ungroup',cmd+' Shift G'],['Duplicate',cmd+' D'],
      ['Copy block',cmd+' C'],['Paste block',cmd+' V'],['Copy styles',cmd+' '+alt+' C'],
      ['Paste styles',cmd+' '+alt+' V'],['Delete layers','Delete']
    ]],
    ['Writing','Double-click text to write. Press Escape to finish. Type / in an empty paragraph to insert a block.',[
      ['Bold',cmd+' B'],['Italic',cmd+' I'],
      ['Underline',cmd+' U'],['Link',cmd+' K'],['Remove link',cmd+' Shift K'],['Link to a page','[['],
      ['Footnote',cmd+' '+alt+' F'],['Line break','Shift Enter']
    ]]
  ]
  const chord=query.includes('+') || /^⌘\S/.test(query.trim())
  const terms=query.toLowerCase().replaceAll('⌘',' ⌘ ').split(/[\s+]+/).filter(Boolean)
  return groups.map(([title,hint,rows])=>{
    const section=bt(title)
    const items=rows.map(([action,keys])=>{
      const label=bt(action)
      if (chord) {
        const parts=keys.toLowerCase().split(' ')
        if (terms.length!==parts.length || !parts.every(key=>terms.includes(key))) return ''
      } else {
        const text=(section+' '+label+' '+keys).toLowerCase()
        if (!terms.every(term=>text.includes(term))) return ''
      }
      return '<div><dt>'+esc(label)+'</dt><dd>'+keys.split(' ').map(key=>'<kbd>'+esc(key)+'</kbd>').join(' ')+'</dd></div>'
    }).join('')
    return items?'<section><h3>'+esc(section)+'</h3>'+(terms.length?'':'<p>'+esc(bt(hint))+'</p>')+'<dl>'+items+'</dl></section>':''
  }).join('') || '<p role="status">'+bt('No matching shortcuts.')+'</p>'
}

export function filterCommands(items:Command[],query:string) {
  const words=query.trim().toLowerCase().split(/\s+/)
  return items.filter(item=>{
    const text=(item.title+' '+item.detail+' '+item.group).toLowerCase()
    return words.every(word=>text.includes(word))
  })
}

export const editing = (target:EventTarget|null)=>target instanceof Element && target.closest('input,textarea,select,[contenteditable],[role="textbox"]')
function popup(name:string,cls:string,html:string) {
  const el=document.createElement('dialog')
  el.setAttribute('aria-label',name)
  el.className=cls
  el.innerHTML=html
  document.body.append(el)
  el.onclose=()=>el.remove()
  el.addEventListener('click',e=>{
    if (e.target!==el) return
    const box=el.getBoundingClientRect()
    if (e.clientX<box.left || e.clientX>box.right || e.clientY<box.top || e.clientY>box.bottom) el.close()
  })
  el.showModal()
  return el
}

export function installBuilderTools({context,act,remember,changed,find,insert,select,label,symbol,icon,toast,left,canvas,targets,issue,pickLayer,designOwner}:BuilderTools) {
  let clipboard:Block|undefined, styles:ReturnType<typeof copyStyles>|undefined, freshCopy=false
  let pendingPaste:Pick<ToolState,'page'|'selected'>|undefined
  const outline=()=>outlineHTML(context().page,context().selected)
  const inactive=()=>context().preview || document.querySelector('dialog[open]')
  async function review(jump:(finding:Finding)=>void) {
    if (inactive()) return
    const {page}=context()
    const {reviewCanvas}=await import('./accessibility-review.ts')
    if (inactive() || context().page!==page) return
    const {html,findings}=reviewCanvas(page,canvas,label,icon)
    const el=popup(bt('Accessibility review'),'accessibility-review',html)
    el.querySelector<HTMLElement>('[data-review-close]')!.onclick=()=>el.close()
    el.addEventListener('click',e=>{
      const button=e.target instanceof Element && e.target.closest<HTMLElement>('[data-finding]')
      if (!button) return
      el.close()
      jump(findings[Number(button.dataset.finding)])
    })
  }
  function allow(item:Block,action:string) {
    if (!['up','down','move','remove'].includes(action) || !isLocked(item)) return true
    toast(item.locked?'Unlock this block first.':'Unlock the blocks inside this layer first.')
    return false
  }
  function run(command:string) {
    const {selected,picked}=context()
    if (picked?.size>1 && ['copy','paste','copy-style','paste-style'].includes(command)) return toast('Group these layers to copy them together.')
    if (command==='paste' && clipboard) return insert(pasteCopy(clipboard))
    if (!selected) return
    if (['paste-style','copy-style'].includes(command) && designOwner(selected)) return toast(bt('Choose Edit design on the section to change its layout or styles.'))
    if (command==='rename') {
      document.body.classList.remove('show-left')
      document.body.classList.add('show-right')
    }
    switch (command) {
      case 'copy':
        clipboard=structuredClone(selected)
        freshCopy=true
        toast(bt('Block copied'))
        break
      case 'copy-style':
        styles=copyStyles(selected,selected.type.startsWith('plugin-')?context().plugins[selected.type.slice(7)]?.fields:undefined)
        toast(bt('Styles copied'))
        break
      case 'paste-style':
        if (!styles) return
        remember()
        pasteStyles(selected,styles)
        changed()
        break
      case 'lock':
        remember()
        if (selected.locked) delete selected.locked
        else selected.locked=true
        changed()
        break
      default: act(command).catch(error=>toast(esc(error.message)))
    }
  }
  function defaults(fonts:string[][]) {
    const {site,selected,canAdmin,picked}=context()
    if (inactive() || !canAdmin || !selected || picked.size>1 || designOwner(selected)) return
    const review=reviewDefaults(site,selected)
    if (!review) return
    const title=bt('Apply globally')+' · '+bt(review.name)
    const value=(key:string,raw:string|number|undefined,unit:string)=>{
      if (raw==null) return '<span class="inherited">'+bt('Theme')+'</span>'
      const display=key==='font'?fonts.find(([id])=>id===raw)?.[1]||raw:raw
      const color=typeof raw==='string' && /^#[0-9a-f]{6}$/i.test(raw)?'<i style="background:'+raw+'"></i>':''
      return '<span>'+color+esc(display)+unit+'</span>'
    }
    const rows=review.changes.map(({key,label,unit,before,value:next})=>
      '<label><span><input type="checkbox" name="'+key+'" checked>'+bt(label)+'</span>'+
      value(key,before,unit)+value(key,next,unit)+'</label>').join('')
    const el=popup(title,'site-defaults',
      '<div class="dialog-head"><strong>'+title+'</strong><button type="button" class="icon-btn" aria-label="'+bt('Close')+'">'+icon('x',17)+'</button></div>'+
      (rows?'<form><p>'+bt('Choose desktop styles to use as site defaults. Your selection will inherit them. Other local styles and device overrides stay in place.')+'</p>'+
        '<div class="style-values"><div><span>'+bt('Style')+'</span><span>'+bt('Current default')+'</span><span>'+bt('New default')+'</span></div>'+rows+'</div>'+
        '<p>'+bt('Sizes and padding use fixed pixels. Choose Publish site to release these changes.')+'</p>'+
        '<footer><button type="button" class="secondary">'+bt('Cancel')+'</button>'+
        '<button class="primary" type="submit">'+bt('Apply globally')+'</button></footer></form>':
        '<p>'+bt('This block has no new styles to share. Change a desktop font, size or solid color first.')+'</p>'))
    for (const button of el.querySelectorAll<HTMLButtonElement>('button[type=button]')) button.onclick=()=>el.close()
    const form=el.querySelector('form')
    if (!form) return
    const submit=form.querySelector<HTMLButtonElement>('button[type=submit]')!
    form.onchange=()=>{submit.disabled=!form.querySelector('input:checked')}
    form.onsubmit=e=>{
      e.preventDefault()
      const chosen=new Set(new FormData(form).keys())
      if (!chosen.size) return
      el.close()
      const state=context()
      if (state.site!==site || state.selected!==selected || !state.canAdmin || designOwner(selected)) return
      remember()
      review.apply(chosen)
      changed()
      toast(bt('Site defaults updated in the draft.'))
    }
  }
  function help() {
    if (inactive()) return
    const mac=/Mac|iPhone|iPad/.test(navigator.platform)
    const title=bt('Keyboard shortcuts'), search=bt('Search shortcuts')
    const el=popup(title,'shortcut-help',
      '<div class="dialog-head"><strong>'+title+'</strong><button type="button" class="icon-btn" aria-label="'+bt('Close')+'">'+icon('x',17)+'</button></div>'+
      '<label class="command-search">'+icon('search',17)+'<input type="search" autofocus aria-label="'+search+'" placeholder="'+search+'…" autocomplete="off"></label>'+
      '<div class="shortcut-list" tabindex="0">'+shortcutHTML(mac)+'</div>')
    const input=el.querySelector('input')!,list=el.querySelector<HTMLElement>('.shortcut-list')!
    el.querySelector('button')!.onclick=()=>el.close()
    input.oninput=()=>{
      list.innerHTML=shortcutHTML(mac,input.value)
      list.scrollTop=0
    }
    input.onkeydown=e=>{
      if (e.key==='Escape') {e.preventDefault();el.close()}
    }
  }
  function palette() {
    if (inactive()) return
    const items=commandItems(context(),label,symbol)
    const el=popup(bt('Command palette'),'command-palette',
      '<div class="command-search">'+icon('search',18)+
      '<input autofocus type="search" aria-label="'+bt('Search pages, blocks and commands')+'" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="command-results" placeholder="'+bt('Search pages, blocks and commands')+'…" autocomplete="off">'+
      '<button type="button" aria-label="'+bt('Close command palette')+'">Esc</button></div>'+
      '<div id="command-results" role="listbox" aria-label="'+bt('Commands')+'"></div>')
    const input=el.querySelector('input')!, list=el.querySelector<HTMLElement>('#command-results')!
    let visible:Command[]=[], active=0
    function highlight(index:number) {
      if (!visible.length) return
      list.querySelector('[aria-selected=true]')?.setAttribute('aria-selected','false')
      active=(index+visible.length)%visible.length
      const option=list.querySelector('[data-option="'+active+'"]')!
      option.setAttribute('aria-selected','true')
      input.setAttribute('aria-activedescendant',option.id)
      option.scrollIntoView({block:'nearest'})
    }
    function render() {
      visible=filterCommands(items,input.value)
      let last:string|undefined
      list.innerHTML=visible.map((item,index)=>{
        const group=item.group!==last?'<div class="command-group" role="presentation">'+item.group+'</div>':''
        last=item.group
        return group+'<div id="command-'+index+'" role="option" aria-selected="false" data-option="'+index+'">'+
          icon(item.icon,16)+'<span class="truncate">'+esc(item.title)+'</span>'+
          (item.detail?'<span class="truncate sub">'+esc(item.detail.slice(0,140))+'</span>':'')+'</div>'
      }).join('') || '<p role="status">'+bt('No matches. Try a page title or block name.')+'</p>'
      list.scrollTop=0
      input.removeAttribute('aria-activedescendant')
      highlight(0)
    }
    function choose(index:number) {
      const item=visible[index]
      if (!item) return
      el.close()
      act(item.action).then(()=>{
        if (item.action.startsWith('select:')) return act('focus-layers')
      }).catch(error=>toast(esc(error.message)))
    }
    input.oninput=render
    input.onkeydown=e=>{
      if (e.isComposing) return
      if (e.key==='ArrowDown' || e.key==='ArrowUp') {
        e.preventDefault()
        highlight(active+(e.key==='ArrowDown'?1:-1))
      }
      if (e.key==='Enter') { e.preventDefault(); choose(active) }
      if (e.key==='Escape') { e.preventDefault(); e.stopPropagation(); el.close() }
    }
    list.onclick=e=>{
      const option=e.target instanceof Element && e.target.closest<HTMLElement>('[data-option]')
      if (option) choose(Number(option.dataset.option))
    }
    el.querySelector('button')!.onclick=()=>el.close()
    render()
  }
  function menu(x?:number,y?:number,transforming=false) {
    const {selected,picked,canAdmin}=context()
    if (inactive() || !selected) return
    const multiple=picked.size>1
    const choices=targets()
    if (transforming && !choices.length) return
    const owner=designOwner(selected), nested=owner && owner!==selected
    const row=(action:string,title:string,ic:string,disabled:boolean|string=false)=>'<button type="button" role="menuitem" data-tool="'+action+'" '+
      (disabled?'disabled ':'')+'class="'+(action==='remove'?'danger':'')+'">'+icon(ic,15)+'<span class="truncate">'+esc(bt(title,{name:label(selected)}))+'</span></button>'
    const actions=multiple?row('wrap','Group layers','group',issue('wrap')):
      row('copy','Copy block','copy')+(nested?'':row('paste','Paste block','clipboard-paste',!clipboard))+
      (owner?'':row('copy-style','Copy styles','paintbrush')+row('paste-style','Paste styles','clipboard',!styles))+
      (canAdmin && !owner && styleGroup(selected.type)?row('apply-globally','Apply globally','globe'):'')+
      (selected.type==='section' && !owner && selected.children?.length?row('unwrap','Ungroup','ungroup',issue('unwrap')):'')
    const title=multiple?bt('{count} layers selected',{count:picked.size}):label(selected)
    const name=bt(transforming?'Transform to':'Block actions')
    const items=transforming?choices.map(type=>{
      const [label,symbol]=elements[type]
      const split=type==='image' && selected.type==='gallery' && (selected.items?.length || 0)>1
      return row('transform:'+type,split?'Individual images':label,symbol)
    }).join(''):(choices.length?row('transform','Transform to','arrow-right-left')+'<hr>':'')+actions+
      (nested && !multiple?row('design-root','View section','lock-keyhole'):
      '<hr>'+row('duplicate','Duplicate','copy-plus',issue('duplicate'))+(multiple?'':row('add-after','Insert after','plus'))+
      row('up','Move up','arrow-up',issue('up'))+row('down','Move down','arrow-down',issue('down'))+
      row('indent','Move into previous container','arrow-right',issue('indent'))+
      row('outdent','Move out of container','arrow-left',issue('outdent'))+
      '<hr>'+(multiple?row('end-selection','Clear multi-selection','x'):row('visibility:'+selected.id,selected.hidden?'Show {name}':'Hide {name}',selected.hidden?'eye-off':'eye')+
      (owner?'':row('rename','Layer settings','sliders-horizontal'))+
      (selected.type==='section'?row('design',owner?'Edit design':'Protect design',owner?'lock-open':'lock-keyhole'):'')+
      row('lock',selected.locked?'Unlock block':'Lock block',selected.locked?'lock-open':'lock'))+
      row('remove',multiple?'Delete layers':'Delete block','trash-2',issue('remove')))
    const el=popup(name,'block-menu','<strong class="truncate">'+(transforming?name:esc(title))+'</strong>'+
      '<div role="menu" aria-label="'+name+'">'+items+'</div>')
    const anchor=document.querySelector(transforming?'#right [data-action=transform]':'#right [data-action=options]')?.getBoundingClientRect()
    const box=el.getBoundingClientRect()
    el.style.left=Math.max(6,Math.min(x ?? anchor?.left ?? 6,innerWidth-box.width-6))+'px'
    el.style.top=Math.max(6,Math.min(y ?? anchor?.bottom ?? 6,innerHeight-box.height-6))+'px'
    el.addEventListener('click',e=>{
      const item=e.target instanceof Element && e.target.closest<HTMLElement>('[data-tool]')
      if (!item) return
      el.close()
      if(item.dataset.tool?.startsWith('transform')) {
        if (context().selected!==selected || context().picked!==picked) return
        if (item.dataset.tool==='transform') return menu(x,y,true)
      }
      if(item.dataset.tool) run(item.dataset.tool)
    })
    el.onkeydown=e=>{
      if (!['ArrowUp','ArrowDown','Home','End'].includes(e.key)) return
      e.preventDefault()
      const buttons=[...el.querySelectorAll<HTMLButtonElement>('button:enabled')]
      const index=buttons.findIndex(button=>button===document.activeElement)
      const to=e.key==='Home'?0:e.key==='End'?buttons.length-1:index+(e.key==='ArrowDown'?1:-1)
      buttons[(to+buttons.length)%buttons.length].focus()
    }
  }
  for (const surface of [left,canvas]) surface.addEventListener('contextmenu',e=>{
    if (inactive() || editing(e.target)) return
    const row=e.target instanceof Element && e.target.closest<HTMLElement>('[data-layer],[data-id]')
    const block=row && find(row.dataset.layer || row.dataset.id)?.item
    if (!block) return
    e.preventDefault()
    // macOS translates Ctrl+primary click into a contextmenu event.
    if (e.ctrlKey && e.button===0) return pickLayer(block,e.shiftKey,surface===left)
    if (context().selected!==block && !context().picked.has(block)) select(block)
    menu(e.clientX,e.clientY)
  })
  // A fresh block copy takes priority over old files on the system clipboard.
  // After switching apps or copying text, allow native paste to deliver an
  // image first. Some browsers skip paste entirely on an empty clipboard.
  function pasteBlock(e:Event) {
    const pending=pendingPaste
    pendingPaste=undefined
    if (!pending || e.defaultPrevented || inactive() || editing(e.target)) return
    const {page,selected}=context()
    if (page!==pending.page || selected!==pending.selected) return
    e.preventDefault()
    run('paste')
  }
  document.addEventListener('paste',pasteBlock)
  document.addEventListener('keyup',e=>{if (e.key.toLowerCase()==='v') pasteBlock(e)})
  for (const event of ['blur','copy','cut']) window.addEventListener(event,()=>{
    freshCopy=false
    pendingPaste=undefined
  })
  document.addEventListener('keydown',e=>{
    if (e.defaultPrevented || e.isComposing || e.getModifierState('AltGraph') || inactive() || editing(e.target)) return
    if (!e.metaKey && e.altKey && e.shiftKey!==e.ctrlKey && e.code==='KeyH') {
      e.preventDefault()
      return help()
    }
    if (e.key==='ContextMenu' || (e.shiftKey && e.key==='F10')) {
      const row=e.target instanceof Element && e.target.querySelector<HTMLElement>(':scope > [data-layer]')
      const block=row ? find(row.dataset.layer)?.item : context().selected
      if (!block) return
      e.preventDefault()
      const rect=row?row.getBoundingClientRect():undefined
      if (block!==context().selected && !context().picked.has(block)) select(block)
      menu(rect?.right,rect?.top)
      return
    }
    if (!(e.metaKey || e.ctrlKey) || e.shiftKey) return
    const key=e.altKey ? e.code.slice(3).toLowerCase() : e.key.toLowerCase()
    if (key==='k' && !e.altKey) {
      e.preventDefault()
      palette()
      return
    }
    if (!['c','v'].includes(key)) return
    if (key==='c' && (!context().selected || !document.getSelection()?.isCollapsed)) return
    if (key==='v' && (e.altKey ? !styles || !context().selected : !clipboard)) return
    if (key==='v' && !e.altKey && !freshCopy) {
      const {page,selected}=context()
      pendingPaste={page,selected}
      return
    }
    e.preventDefault()
    run((key==='c'?'copy':'paste')+(e.altKey?'-style':''))
  })
  return {outline,defaults,help,palette,menu,allow,review}
}
