import {bt,blockName} from './builder-i18n.ts'
import {elements,id,section} from '../blocks/model.ts'
import {inheritDefaults} from './inspector.ts'
import {escape as esc,currentMenu} from '../site/render.ts'
import {isTemplate,validScope} from '../design/layouts.ts'
import {isGrid} from '../blocks/grid.ts'
import {placeFootnotes} from '../blocks/footnotes.ts'
import {postsIndex} from '../site/content.ts'

import type {Block,TextBlock,TextRange,Icon} from '../../types/blocks.ts'
import type {Site,Entry} from '../../types/content.ts'
import type {User} from '../../types/admin.ts'
import type {FindBlock,Remember,SlashRequest} from '../../types/editor.ts'

type Choice={key:string;category:string;title:string;symbol:string;name:string;terms:string}
type Catalog={
  site:Pick<Site,'plugins'>
  page:Pick<Entry,'type'|'slug'>
  preview?:boolean
  user:Pick<User,'role'|'disabled'>
  preferences?:{hidden:Set<string>}
}
type InserterState=Catalog & {
  site:Site
  page:Entry
  user:User
  selected?:Block
  afterSelection:boolean
  device:string
}
interface InserterOptions {
  left:HTMLElement
  canvas:HTMLElement
  icon:Icon
  label:(block:Block)=>string
  context:()=>InserterState
  find:FindBlock
  remember:Remember
  finish:(item:Block)=>void
  toast:(message:string)=>void
  designOwner:(block?:Block)=>Block|undefined
}

const groups={
  Essentials:'paragraph heading image button section columns',
  Layout:'group row stack grid',
  Text:'list ordered-list pullquote table verse math code preformatted details date footnotes classic',
  Media:'gallery media-text video audio playlist file embed',
  Design:'hero link icon social-icons tabs accordion separator spacer more page-break',
  Site:'header footer nav brand site-title site-tagline site-logo breadcrumbs search page-list account-link feed-link reading-preferences cookie-details',
  Posts:'posts post-title featured-image post-excerpt post-meta post-format post-type-label post-date post-author author-profile avatar post-link post-navigation reading-time word-count custom-field',
  Collections:'archive-list calendar tag-cloud term-list entry-terms post-terms rss-reader',
  Discussion:'comments latest-comments post-comments-count post-comments-link',
  Templates:'post-content query-results query-count query-pagination archive-description',
  Advanced:'custom-html shortcode'
}
const keywords:Record<string,string>={
  paragraph:'text body copy prose',heading:'title subtitle headline h1 h2 h3 h4 h5 h6',image:'photo picture img',
  button:'cta call to action',section:'container wrapper',columns:'column grid side by side',
  group:'wrapper blank container',row:'horizontal flex wrap inline',stack:'vertical flex column',grid:'cards rows columns tracks',
  'cookie-details':'cookies privacy policy consent categories services storage retention',
  'reading-preferences':'accessibility reader text size contrast',
  list:'bullets unordered ul checklist tasks', 'ordered-list':'numbered numbers ol',pullquote:'quotation citation blockquote',
  verse:'poem stanza',math:'equation formula latex mathml',details:'disclosure toggle summary',
  footnotes:'notes references sources citations endnotes',
  gallery:'photos images pictures grid','media-text':'photo image picture side by side',file:'download document',
  embed:'youtube vimeo iframe video',playlist:'audio music tracks',hero:'banner cover slideshow background video featured image couverture portada titelbild',
  link:'url anchor hyperlink',icon:'symbol glyph','social-icons':'social links networks share',
  accordion:'faq questions answers toggle',separator:'divider rule line hr',spacer:'gap space blank',
  more:'read more excerpt',nav:'menu navigation links',brand:'logo identity',posts:'query loop latest articles blog',
  'post-title':'entry headline','featured-image':'post thumbnail','post-excerpt':'summary description',
  date:'custom date time event', 'post-date':'published publication modified last updated',
  'post-type-label':'post type label content type page',
  'author-profile':'bio byline','archive-list':'dates','post-terms':'tags taxonomy','term-list':'categories tags',
  'account-link':'login logout register','feed-link':'subscribe rss','rss-reader':'rss atom external feed news','custom-html':'markup raw html'
}
const categories=new Map(Object.entries(groups).flatMap(([group,keys])=>keys.split(' ').map(key=>[key,group] as const)))
const normalize=(text:string)=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[-_&/]+/g,' ').trim().replace(/\s+/g,' ')

export function blockChoices({site,page,preview,user,preferences}:Catalog,manage=false) {
  if (preview || user.disabled || user.role==='subscriber' || (isTemplate(page) && user.role!=='administrator')) return []
  const choices:Choice[]=[]
  function add(key:string,category:string) {
    if (!Object.hasOwn(elements,key) || !validScope(page,key) && !(manage && user.role==='administrator')) return
    if (!manage && preferences?.hidden.has(key)) return
    if (key.startsWith('plugin-') && !site.plugins.includes(key.slice(7))) return
    const [original,symbol]=elements[key]
    const title=blockName(key,original)
    const name=normalize(title)
    const terms=normalize([key,keywords[key] || '',category,bt(category),title===original?'':original].join(' '))
    choices.push({key,category,title,symbol,name,terms})
  }
  for (const [key,category] of categories) add(key,category)
  for (const key of Object.keys(elements)) if (!categories.has(key)) add(key,key.startsWith('plugin-')?'Plugins':'Other')
  return choices
}

export function searchBlocks(choices:Choice[],query:string) {
  const phrase=normalize(query)
  if (!phrase) return choices
  const words=phrase.split(' ')
  const rank=(item:Choice)=>item.name===phrase?0:item.name.startsWith(phrase)?1:item.terms.split(' ').includes(phrase)?2:
    item.name.includes(phrase)?3:4
  return choices.filter(item=>words.every(word=>item.name.includes(word) || item.terms.includes(word)))
    .sort((a,b)=>rank(a)-rank(b))
}

export function emptyPage(state:Catalog & {site:Site;page:Entry}) {
  const {site,page,preview,user,preferences}=state
  if (preview || page.type!=='page' || page.children.length || postsIndex(site,page) || user.disabled || user.role==='subscriber') return
  const heading=!preferences?.hidden.has('heading') && !preferences?.hidden.has('section')
  return {heading}
}

export function firstSection(site:Site,page:Entry) {
  const heading=elements.heading[2]()
  heading.text=page.title
  heading.level=1
  inheritDefaults(heading,site)
  return section('Section',[heading])
}

// A slash command consumes exactly one empty line. Keep the first surviving
// paragraph's identity and clip each rich-text range to its surviving text.
export function slashLine(b:TextBlock,offset:number) {
  if (b?.type!=='paragraph' || b.locked || offset<0 || offset>b.text.length) return
  const start=b.text.slice(0,offset).lastIndexOf('\n')+1
  const next=b.text.indexOf('\n',offset), end=next<0?b.text.length:next
  if (b.text.slice(start,end).trim()) return
  return {start,end}
}

export function splitParagraph(b:TextBlock,line:TextRange,item:Block):Block[] {
  function fragment(start:number,end:number,second:boolean) {
    const part=structuredClone(b)
    if (second) {
      part.id=id()
      delete part.anchor
      delete part.syncId
      delete part.syncKey
    }
    part.text=b.text.slice(start,end)
    if (b.marks) {
      part.marks=b.marks.filter(mark=>mark.end>start && mark.start<end && start<end)
        .map(mark=>({...mark,start:Math.max(0,mark.start-start),end:Math.min(end,mark.end)-start}))
      if (!part.marks.length) delete part.marks
    }
    return part
  }
  const before=line.start>0, after=line.end<b.text.length
  if (!before && !after) {
    for (const key of ['id','anchor','syncId','syncKey'] as const) if (b[key]) item[key]=b[key]
  }
  return [...(before?[fragment(0,line.start-1,false)]:[]),item,...(after?[fragment(line.end+1,b.text.length,before)]:[])]
}

export function installInserter({left,canvas,icon,label,context,find,remember,finish,toast,designOwner}:InserterOptions) {
  const {site,user}=context()
  const storageKey='plinth.inserter.'+site.pages[0].id+'.'+user.id
  let favorites:string[]=[],recents:string[]=[]
  try {
    const saved:unknown=JSON.parse(localStorage.getItem(storageKey) || 'null')
    if (saved && typeof saved==='object') {
      if ('favorites' in saved && Array.isArray(saved.favorites)) favorites=saved.favorites.filter(key=>typeof key==='string')
      if ('recents' in saved && Array.isArray(saved.recents)) recents=saved.recents.filter(key=>typeof key==='string')
    }
  } catch {}
  function save() {
    try { localStorage.setItem(storageKey,JSON.stringify({favorites,recents})) } catch {}
  }
  function recent(key:string) {
    recents=[key,...recents.filter(k=>k!==key)].slice(0,8)
    save()
  }
  function insert(key:string,slash?:Pick<SlashRequest,'b'|'offset'>) {
    const state=context()
    if (!blockChoices(state).some(item=>item.key===key)) return toast('Choose a block available for this page.')
    const {site,page,afterSelection}=state
    const owner=designOwner(state.selected)
    const selected=owner || state.selected
    const item=elements[key][2]()
    inheritDefaults(item,site)
    if (slash) {
      const {b,offset}=slash, line=slashLine(b,offset)
      const target=find(b.id)
      if (!line || target?.item!==b || designOwner(b)) return
      const parts=splitParagraph(b,line,item)
      remember()
      target.parent.children.splice(target.index,1,...parts)
    } else {
      const inside=!owner && selected?.children && !currentMenu(site,selected)
      const placement=left.querySelector<HTMLSelectElement>('#block-placement')?.value || (afterSelection?'after':'auto')
      if (owner && owner!==state.selected && placement==='auto') return toast(bt('Choose Edit design on the section to change its layout or styles.'))
      const nest=inside && (item.type!=='section' || isGrid(selected,state.device) || !selected.children?.length)
      const where=placement==='auto'?(nest?'inside':'after'):placement
      const target=selected && find(selected.id)
      remember()
      if (placement==='auto' && key==='footnotes') placeFootnotes(page,item)
      else if (where==='inside' && inside && selected.children) selected.children.push(item)
      else if (where==='start') page.children.unshift(item)
      else if (where==='end' || !target) page.children.push(item)
      else target.parent.children.splice(target.index+Number(where!=='before'),0,item)
    }
    recent(key)
    finish(item)
  }
  function row({key,title,symbol}:Choice) {
    const star=favorites.includes(key), action=esc(bt(star?'Unfavorite {name}':'Favorite {name}',{name:title}))
    return '<div class="insert-row"><button type="button" draggable="true" data-insert="'+esc(key)+'" data-action="insert:'+esc(key)+
      '" title="'+esc(title)+'">'+icon(symbol,16)+'<span class="truncate">'+esc(title)+'</span></button>'+
      '<button type="button" aria-label="'+action+'" title="'+action+'" aria-pressed="'+star+
      '" data-favorite="'+esc(key)+'">'+icon('star',14)+'</button></div>'
  }
  const ordered=(all:Choice[],keys:string[])=>keys.map(key=>all.find(item=>item.key===key)).filter(item=>item!==undefined)
  function results(choices:Choice[],query:string,view:string) {
    const items=searchBlocks(view==='all'?choices:ordered(choices,view==='favorites'?favorites:recents),query)
    if (!items.length) return '<p role="status" class="insert-empty">'+bt(!choices.length?'No visible blocks. Check your block preferences.':query?'No blocks found. Try a different search.':
      view==='favorites'?'Star a block in All to keep it here.':'Blocks you insert will appear here.')+'</p>'
    if (query || view!=='all') return items.map(row).join('')
    const groups=new Map<string,Choice[]>()
    for (const item of items) {
      const list=groups.get(item.category) || []
      list.push(item)
      groups.set(item.category,list)
    }
    return [...groups].map(([name,group])=>'<details open><summary>'+icon('chevron-right',13)+bt(name)+
      '<span>'+group.length+'</span></summary>'+group.map(row).join('')+'</details>').join('')
  }
  function panel() {
    const state=context(),{site,afterSelection}=state
    const selected=designOwner(state.selected) || state.selected
    const options=[]
    if (selected) {
      const name=label(selected)
      if (!selected.contentOnly && selected.children && !currentMenu(site,selected)) {
        if (selected.children.length && !isGrid(selected,state.device)) options.push(['auto','Auto · '+name])
        options.push(['inside',bt('Inside {name}',{name})])
      }
      options.push(['after',bt('After {name}',{name})],['before',bt('Before {name}',{name})])
    }
    const documentName=isTemplate(state.page)?'template':'page'
    options.push(['start',bt('Start of '+documentName)],['end',bt('End of '+documentName)])
    const placement=selected?(afterSelection?'after':options[0][0]):'end'
    return '<div class="inserter"><div class="insert-controls">'+
      '<div class="insert-tools"><div class="insert-search">'+icon('search',15)+'<input type="search" id="block-filter" autocomplete="off" aria-label="'+bt('Search blocks')+'" placeholder="'+bt('Search blocks')+'…"></div>'+
      '<button type="button" data-action="preferences:blocks" aria-label="'+bt('Block preferences')+'" title="'+bt('Block preferences')+'">'+icon('sliders-horizontal',16)+'</button></div>'+
      '<label class="insert-position">'+icon('between-horizontal-start',15)+'<select id="block-placement" aria-label="'+bt('Block placement')+'"'+
      (options[0][0]==='auto'?' title="'+bt('Auto puts new sections after the selection and other blocks inside.')+'"':'')+'>'+
      options.map(([value,title])=>'<option value="'+value+'" '+(value===placement?'selected':'')+'>'+esc(title)+'</option>').join('')+
      '</select></label><div class="insert-filters" role="group" aria-label="'+bt('Browse blocks')+'">'+
      [['all','All'],['favorites','Favorites'],['recent','Recent']].map(([value,title])=>'<button type="button" data-browse="'+value+
        '" aria-pressed="'+(value==='all')+'">'+bt(title)+'</button>').join('')+
      '</div></div><div class="insert-results">'+results(blockChoices(state),'','all')+'</div></div>'
  }
  function refresh() {
    const input=left.querySelector<HTMLInputElement>('#block-filter')
    if (!input) return
    const query=input.value.trim()
    const view=left.querySelector<HTMLElement>('[data-browse][aria-pressed=true]')?.dataset.browse || 'all'
    left.querySelector('.insert-results')!.innerHTML=results(blockChoices(context()),query,view)
    left.scrollTop=0
  }
  left.addEventListener('input',e=>{if (e.target instanceof Element && e.target.id==='block-filter') refresh()})
  left.addEventListener('click',e=>{
    if (!(e.target instanceof Element)) return
    const filter=e.target.closest('[data-browse]')
    if (filter) {
      for (const el of left.querySelectorAll('[data-browse]')) el.setAttribute('aria-pressed',String(el===filter))
      refresh()
    }
    const star=e.target.closest<HTMLElement>('[data-favorite]')
    const key=star?.dataset.favorite
    if (!star || !key || !elements[key]) return
    const saved=favorites.includes(key)
    favorites=saved?favorites.filter(k=>k!==key):[key,...favorites]
    save()
    if (left.querySelector('[data-browse=favorites][aria-pressed=true]')) {
      star.parentElement?.remove()
      if (!left.querySelector('[data-favorite]')) refresh()
      left.querySelector<HTMLElement>('[data-browse=favorites]')?.focus()
    } else {
      star.setAttribute('aria-pressed',String(!saved))
      star.title=bt(saved?'Favorite {name}':'Unfavorite {name}',{name:blockName(key,elements[key][0])})
      star.setAttribute('aria-label',star.title)
    }
  })
  left.addEventListener('keydown',e=>{
    if (!(e.target instanceof HTMLElement) || !e.target.closest('.inserter') || e.isComposing) return
    const search=left.querySelector<HTMLInputElement>('#block-filter')!

    if (e.key==='Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (search.value) { search.value='';refresh();search.focus() }
      else left.querySelector<HTMLElement>('[data-action=back]')?.click()
      return
    }
    if (e.target!==search && !e.target.matches('[data-insert]')) return
    if (!['ArrowDown','ArrowUp','Enter'].includes(e.key)) return
    const rows=[...left.querySelectorAll<HTMLElement>('[data-insert]')].filter(btn=>!btn.closest('details:not([open])'))
    if (e.key==='Enter') {
      if (e.target===search) {e.preventDefault();rows[0]?.click()}
      return
    }
    e.preventDefault()
    const down=e.key==='ArrowDown'
    const next=e.target===search?(down?0:rows.length-1):rows.indexOf(e.target)+(down?1:-1)
    const target=rows[next] || search
    target.focus()
  })
  function slash({span,b,offset,resume}:SlashRequest) {
    if (!slashLine(b,offset) || find(b.id)?.item!==b || designOwner(b)) return
    const choices=blockChoices(context())
    if (!choices.length) return
    const pinned=ordered(choices,[...new Set([...favorites,...recents])])
    const all=[...pinned,...choices.filter(item=>!pinned.includes(item))]
    const el=document.createElement('div')
    el.className='slash-menu'
    el.innerHTML='<div class="slash-search"><span aria-hidden="true">/</span>'+
      '<input role="combobox" aria-label="'+bt('Insert a block')+'" aria-expanded="true" aria-autocomplete="list" aria-controls="slash-list" '+
      'autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="'+bt('Search blocks')+'…"></div>'+
      '<div id="slash-list" role="listbox" aria-label="'+bt('Blocks')+'"></div>'+
      '<div class="slash-hint"><span>'+bt('Esc to cancel')+'</span><span>'+bt('Type // for a slash')+'</span></div>'
    document.body.append(el)
    const input=el.querySelector('input')!, list=el.querySelector<HTMLElement>('[role=listbox]')!
    const rect=span.getBoundingClientRect()
    const selection=document.getSelection()
    const caret=selection?.rangeCount?selection.getRangeAt(0).getBoundingClientRect():rect
    const dx=caret.height?caret.left-rect.left:0, dy=caret.height?caret.top-rect.top:rect.height
    function position() {
      const host=span.getBoundingClientRect(), stage=(canvas.closest('#stage') || canvas).getBoundingClientRect()
      const x=host.left+dx, y=host.top+dy, below=y+caret.height+7
      const space=stage.bottom-below-8, above=y-stage.top-15
      const flip=space<285 && above>space
      const left=Math.min(stage.right-el.offsetWidth-6,Math.max(stage.left+6,x))
      el.style.left=Math.max(6,left)+'px'
      el.style.top=(flip?y-7:below)+'px'
      el.style.transform=flip?'translateY(-100%)':''
      el.style.maxHeight=Math.max(130,flip?above:space)+'px'
    }
    let items:Choice[]=[],index=0
    function highlight(next:number) {
      const rows=list.children
      rows[index]?.setAttribute('aria-selected','false')
      index=(next+rows.length)%rows.length
      const row=rows[index]
      row.setAttribute('aria-selected','true')
      input.setAttribute('aria-activedescendant',row.id)
      row.scrollIntoView({block:'nearest'})
    }
    function refresh() {
      items=searchBlocks(all,input.value)
      list.innerHTML=items.map(({title,symbol,category},i)=>'<button type="button" role="option" tabindex="-1" id="slash-'+i+
        '" data-choice="'+i+'" aria-selected="false">'+icon(symbol,16)+'<span class="truncate">'+esc(title)+'</span><small>'+bt(category)+'</small></button>').join('') ||
        '<button type="button" role="option" tabindex="-1" id="slash-0" data-choice="0">'+icon('text',16)+
        '<span class="truncate">'+esc(bt('Keep /{query} as text',{query:input.value}))+'</span></button>'
      highlight(0)
    }
    function done(literal?:string) {
      el.remove()
      resume(literal)
    }
    function choose(i:number) {
      if (!items[i]) return done('/'+input.value)
      el.remove()
      insert(items[i].key,{b,offset})
    }
    input.oninput=()=>{
      if (input.value==='/') return done('/')
      refresh()
    }
    input.onkeydown=e=>{
      if (e.isComposing) return
      if (['Escape','Tab'].includes(e.key) || (e.key==='Backspace' && !input.value)) {
        e.preventDefault()
        e.stopPropagation()
        return done()
      }
      if (e.key==='ArrowDown' || e.key==='ArrowUp') {
        e.preventDefault()
        highlight(index+(e.key==='ArrowDown'?1:-1))
      } else if (e.key==='Enter') {
        e.preventDefault()
        choose(index)
      }
    }
    list.onmousedown=e=>e.preventDefault()
    list.onclick=e=>{
      const row=e.target instanceof Element && e.target.closest<HTMLElement>('[data-choice]')
      if (row) choose(Number(row.dataset.choice))
    }
    position()
    refresh()
    queueMicrotask(()=>input.focus({preventScroll:true}))
    return {el,position}
  }
  return {panel,insert,recent,slash,refresh,emptyPage:()=>emptyPage(context())}
}
