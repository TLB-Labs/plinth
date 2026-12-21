import {mountCovers} from '../site/cover.ts'
import {mountCarousels} from '../site/carousel.ts'
import {mountInteractiveBlocks} from '../site/site.ts'
import {transformBlocks,transformTargets} from './transforms.ts'
import {inheritDefaults,setInspectorValue,styleGroup} from './inspector.ts'
import {setAdminLanguage} from '../admin/admin-i18n.ts'
import {editorImage,thumbnail} from './editor-images.ts'
import {bt,blockName} from './builder-i18n.ts'
import {fontChoices} from '../design/fonts.ts'
import {bindingInspector,installBindings} from '../blocks/bindings.ts'
import {backgroundGradient,backgroundOpacity,colorFields,gradientKeys,paletteFor,validClasses} from '../design/design.ts'
import {embedSource} from '../blocks/embed-block.ts'
import {editorSnapshots} from './changes.ts'
import {gridColumns,isGrid,layoutMode,layoutPicker,presetPicker,presetStyle,trackSelect} from '../blocks/grid.ts'
import {firstSection,installInserter} from './inserter.ts'
import {installPreferences} from './preferences.ts'
import {loopInspector} from '../blocks/loop.ts'
import {commentInspector} from '../blocks/comment-blocks.ts'
import {storyInspector,partNavigation,splitEntry} from '../blocks/story.ts'
import {footnoteDialog,hasFootnotesBlock,notesIn,setFootnote} from '../blocks/footnotes.ts'
import {widgetInspector} from '../blocks/widgets.ts'
import {isTemplate,isSingle,samples,sampleContext,validScope,layoutFor,missingSlot} from '../design/layouts.ts'
import {resolveExtensions,loadPlugins} from '../extensions/extensions.ts'
import {pluginValue,pluginControl,pluginRows,validFieldValue} from '../extensions/plugin-fields.ts'
import {rowControls,rowTitle,moveRow,formConditions} from './plugin-rows.ts'
import {editing,installBuilderTools,isLocked,layerPathHTML} from './builder-tools.ts'
import {arrangeLayers,layerIssue,nestingTarget,pickSiblings,protectedSection,selectionPanel} from './selection.ts'
import {canvasSize,deviceStyle,deviceHidden,resizeHandles,installResize,installViewport,viewportSize} from '../design/responsive.ts'
import {installPatterns,detachUnmatched} from '../design/patterns.ts'
import {startCollaboration} from './collaboration.ts'
import { block, elements } from '../blocks/model.ts'
import { escape as esc, renderPage, renderPostsIndex, coverImage, mediaURL, safeURL, currentMenu, themeCSS } from '../site/render.ts'
import {selectTableCell} from '../blocks/table.ts'
import { applyBlockMedia, blockInspector, installBlocks } from '../blocks/blocks.ts'
import { focalEditor, photoControls } from '../blocks/photo-block.ts'
import { clickCaret, editListRow, editRichText, listContentFields, restoreTextSelection, updateListContent, updateText, writingSelection } from './format.ts'
import { isList, listCaret } from '../blocks/lists.ts'
import { linkSearch } from './writing.ts'
import { pickMedia } from '../media/media.ts'
import { installMediaDrop } from './drop-media.ts'
import { pageLabel, permalink, relink, publishable, postsIndex, postFormats, dateLabel, status as pageStatus } from '../site/content.ts'
import { api as request, authorLabel, entryDialog, revisionDialog, localDate, utcDate } from '../content/entry.ts'
import {entryWarnings,reviewPlaceholder,reviewPublication} from '../content/publication-review.ts'
import {attached,taxonomyFor} from '../content/taxonomies.ts'

import {required,formValues,errorMessage} from '../admin/manage-ui.ts'
import type {Block,BlockStyle,TextRange} from '../../types/blocks.ts'
import type {Entry,Site} from '../../types/content.ts'
import type {MediaKind,PublicationReview} from '../../types/admin.ts'
import type {Plugins} from '../../types/extensions.ts'
import type {BlockParent,Location,Caret} from '../../types/editor.ts'
import type {LayerState,Destination} from './selection.ts'
import type {MediaTarget} from '../blocks/blocks.ts'

type Snapshot={site:Site;page:string;selected?:string;picked:string[];pivot?:string;writing?:TextRange}
type Side='margin'|'padding'|'borderWidth'
type Color=(typeof colorFields)[number]
type Control=HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement
const isControl=(el:EventTarget|null):el is Control=>el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement
const isContainer=(item:Block):item is Block & {children:Block[]}=>Array.isArray(item.children)
const isColor=(field:string):field is Color=>colorFields.some(key=>key===field)
const $ = <T extends HTMLElement=HTMLElement>(selector:string)=>required<T>(document,selector)
const left = $('#left'), right = $('#right'), canvas = $('#canvas'), stage = $('#stage')
const pageStart = $('#page-start')
const dialog = $<HTMLDialogElement>('#dialog'), selection = $('#selection'), paper = $('#paper')
const icon = (name:string, size=17) => `<i aria-hidden="true" class="icon" style="--icon:var(--plinth-${name},url(/icons/${name}.svg));--sz:${size}px"></i>`
const btn = (action:string, name:string, label:string, cls='', size=17, pressed?:boolean) =>
  `<button type="button" data-action="${action}" class="icon-btn ${cls}" ${pressed===undefined?'':'aria-pressed="'+pressed+'" '}aria-label="${esc(bt(label))}" title="${esc(bt(label))}">${icon(name,size)}</button>`
const primary = (action:string, text:string, name='plus') => `<button type="button" class="primary" data-action="${action}">${icon(name,16)}${esc(bt(text))}</button>`
const clone = <T>(value:T) => structuredClone(value)
let toastTimer:ReturnType<typeof setTimeout>|undefined
function toast(html:string) {
  clearTimeout(toastTimer)
  $('#toast').innerHTML = html
  $('#toast').hidden = false
  toastTimer = setTimeout(() => $('#toast').hidden = true, 5000)
}
let {site, version, releases, themes, user, recoveryKey, safeMode, authors, fonts=[], feedSources=[], hasRelease, plugins: pluginNames} = await request('site')
setAdminLanguage(user.adminLanguage)
document.title='Plinth — '+bt('Visual editor')
$('.wordmark').title=bt('Dashboard')
$('#rail').setAttribute('aria-label',bt('Editor tools'))
right.setAttribute('aria-label',bt('Inspector'))
const layerPath=$('#layer-path')
layerPath.setAttribute('aria-label',bt('Layer path'))
for(const grip of document.querySelectorAll<HTMLElement>('[data-edge]')) {
  grip.setAttribute('aria-label',bt(grip.getAttribute('aria-label') || ''))
  grip.title=bt('Drag to resize the canvas')
}
if(safeMode) toast(bt('Safe mode is active. Plugins and publishing are disabled.'))
if (!site.pages.some(p=>!p.trashedAt)) {
  location.replace('/admin/posts')
  await new Promise(()=>{})
}
const installed={themes,plugins:await loadPlugins(pluginNames)}
let plugins:Plugins,packageList:Site['packages']
function syncExtensions() {
  if(plugins && site.packages===packageList) return
  packageList=site.packages
  ;({plugins,themes}=resolveExtensions(site,installed))
  for(const type of Object.keys(elements)) if(type.startsWith('plugin-')) delete elements[type]
  for(const [name,plugin] of Object.entries(plugins)) {
    if(typeof plugin.render!=='function') continue
    elements['plugin-'+name]=[plugin.title || name,plugin.icon||'blocks',()=>block('plugin-'+name,clone(plugin.defaults || {}))]
  }
}
syncExtensions()
const canAdmin=user.role==='administrator'
if(canAdmin && Number.isSafeInteger(history.state?.restoredCopy)) {
  const {restoredCopy:id,version:restored}=history.state
  history.replaceState(null,'')
  if(version===restored) toast(bt('Draft restored. The previous draft is saved as recovery copy {id}. The live site is unchanged.',{id}))
}
const canReview=canAdmin || user.role==='editor'
const canUpload=canReview || user.role==='author'
const params=new URLSearchParams(location.search)
const requestedPage=params.get('template')||params.get('page')
const documentById=(id?:string|null)=>site.pages.find(p=>p.id===id&&!p.trashedAt) || (canAdmin?site.templates?.find(t=>t.id===id):undefined)
let example:string|undefined,previewPart=1
function setLocation() {
  history.replaceState(null,'','/admin?'+(isTemplate(page)?'template':'page')+'='+page.id)
}
function templateNote() {
  if(postsIndex(site,page)) return '<div class="layout-note"><span>'+icon('newspaper',15)+'Posts page</span>'+
    '<small>The post list replaces this content on the live site. Preview shows the list.</small>'+
    (canAdmin?'<button data-action="go:templates">Design the posts page ↗</button>':'')+'</div>'
  if(isTemplate(page)) {
    const choices=isSingle(page.slug)||page.slug==='query-card'?samples(site,page):[]
    const issue=missingSlot(page)
    return '<div class="layout-note"><span>'+icon('layout-template',15)+bt('Site template')+(page.enabled?'':' · '+bt('Inactive'))+'</span>'+
      (choices.length?'<label>'+bt('Preview with')+'<select id="layout-example">'+choices.map(p=>'<option value="'+p.id+'" '+(p.id===example?'selected':'')+'>'+esc(p.title)+'</option>').join('')+'</select></label>':'')+
      (issue?'<small>'+esc(issue)+'</small>':'')+'<button data-action="go:templates">'+bt('Manage templates')+' ↗</button></div>'
  }
  const template=layoutFor(site,page)
  return template?'<div class="layout-note"><span>'+icon('layout-template',15)+esc(template.title)+'</span><small>'+bt('Preview shows the full template.')+'</small>'+
    (canAdmin?'<button data-action="page:'+template.id+'">'+bt('Edit template')+' ↗</button>':'')+'</div>':''
}
let page:Entry = documentById(requestedPage) || site.pages.find(p=>!p.trashedAt) || site.pages[0]
let selected:Block|undefined = page.children.find(b => b.slides) || page.children.find(b=>b.kind!=='header') || page.children[0]
let panel = 'Layers', tab = 'Style', device = viewportSize(window.innerWidth).device, zoom = 0, customWidth = 0, preview = false
let filter = '', search = false, afterSelection = false
let picked=new Set<Block>(), pivot:Block|undefined, choosing=false
const collapsed = new Set<string>(), closedGroups = new Set(['Spacing','Border & shadow']), linked = new Set<string>()
const undo:Snapshot[] = [], redo:Snapshot[] = []
const snapshots=editorSnapshots()
let saveTimer:ReturnType<typeof setTimeout>|undefined, pending = Promise.resolve(), change = 0, saved = 0
let lastField:string|null|undefined, lastTime=0
function status(message:string,name:string) {
  const region=$('#status')
  const text=bt(message)
  if(region.title===text) return
  region.title=text
  region.dataset.icon=name
  region.innerHTML=icon(name,16)+'<span>'+esc(text)+'</span>'
}
status('Saved','cloud-check')

function find(id?:string, parent:BlockParent=page):Location|undefined {
  if (!id) return
  for (const [index, item] of (parent.children || []).entries()) {
    if (item.id === id) return {item, parent, index}
    if (isContainer(item)) {
      const match = find(id, item)
      if (match) return match
    }
  }
}
function parents(item?:Block) {
  const list:Block[] = []
  while (item) {
    const parent=find(item.id)?.parent
    if (!parent || 'slug' in parent) break
    item=parent
    list.push(parent)
  }
  return list
}
const designOwner=(item?:Block)=>protectedSection(item,parents(item))
const designNotice=()=>toast(bt('Choose Edit design on the section to change its layout or styles.'))
function snapshot(stack:Snapshot[],writing=writingSelection(selected)):Snapshot {
  return {site:snapshots.capture(site,stack.at(-1)?.site || collab.base()), page:page.id, selected:selected?.id,
    picked:[...picked].map(item=>item.id),pivot:pivot?.id,writing}
}
function remember(field?:string,writing?:TextRange) {
  if (!field || field !== lastField || Date.now() - lastTime > 900) {
    undo.push(snapshot(undo,writing))
    if (undo.length > 70) undo.shift()
  }
  lastTime = Date.now()
  lastField = field
  redo.length = 0
}
function historyStep(from:Snapshot[],to:Snapshot[]) {
  if (!from.length) return
  to.push(snapshot(to))
  const state = from.pop()!
  site = snapshots.restore(state.site,site)
  page = documentById(state.page) || site.pages[0]
  setLocation()
  selected = find(state.selected)?.item
  clearPicks()
  if (selected && state.picked?.length>1) {
    const {parent}=find(selected.id)!
    picked=new Set(parent.children.filter(item=>state.picked.includes(item.id)))
    pivot=find(state.pivot)?.item || selected
  }
  parents(selected).forEach(item=>collapsed.delete(item.id))
  lastField = null
  changed()
  if (!preview) announceLayer(from===undo?'Undo':'Redo')
  if(state.writing && !preview && selected) {
    const span=selectedElement()?.querySelector<HTMLElement>(state.writing.item===undefined?'.copy':'[data-block-text="item:'+state.writing.item+'"]')
    if(span) beginWriting(span,selected,state.writing)
  }
}
async function waitForSaves() {
  // Another autosave may join the queue while the previous save is in flight.
  let saving:Promise<void>
  do {
    saving=pending
    await saving
  } while(saving!==pending)
}
function save(publish=false,pageId?:string,approval?:PublicationReview) {
  clearTimeout(saveTimer)
  const target=clone(page)
  pending = pending.then(async () => {
    status('Saving','cloud-upload')
    const result = await collab.save(publish,pageId,approval)
    version = result.version
    releases = result.releases
    saved = result.revision
    if (change === saved) status('Saved','cloud-check')
    if (preview) updateHistory()
    if (publish) {
      hasRelease=true
      const scheduled=pageStatus(target)==='Scheduled'
      const url=publishable(target) && !scheduled && !isTemplate(target) ? permalink(result.site,target) : '/'
      toast(bt(!pageId?'Site published':scheduled?'Publication scheduled':'Entry published')+' <a href="'+esc(url)+'" target="_blank">'+bt('View live site')+' ↗</a>')
    }
    if (panel === 'History' || panel === 'Outline' && !left.contains(document.activeElement)) renderLeft()
  }).catch(err => {
    if (err.deferred) {status('Sync pending','cloud-upload');return}
    if (err.retryDraft) {status('Saving','cloud-upload');toast(esc(err.message));return}
    status(publish?'Check publication':'Save failed','cloud-alert')
  })
  return pending
}
function changed(full=true) {
  if (page.footnotesHidden && hasFootnotesBlock(page)) delete page.footnotesHidden
  patterns.sync()
  snapshots.changed(page)
  change++
  collab.checkpoint?.()
  clearTimeout(saveTimer)
  saveTimer = setTimeout(save, 550)
  status('Unsaved','pencil-line')
  if (full) render()
  else updateHistory()
}
window.addEventListener('beforeunload', e => {
  if (saved !== change) { e.preventDefault(); e.returnValue = true }
})
const label = (b:Block) => b.name || blockName(b.type,elements[b.type]?.[0] || 'Block')
const symbol = (b:Block) => b.kind === 'header' ? 'panel-top' : b.name === 'Footer' ? 'panel-bottom' :
  b.type==='section' && b.layoutMode?elements[b.layoutMode]?.[1] || 'square-dashed':
  b.grid ? 'columns-2' : elements[b.type]?.[1] || 'square-dashed'
function updateHistory() {
  if (preview) {
    const open=$<HTMLButtonElement>('[data-action="preview-tab"]')
    open.disabled=change!==saved
    open.title=bt(open.disabled?'Save the draft before opening it in a new tab':'Preview in a new tab')
    return
  }
  $<HTMLButtonElement>('[data-action="undo"]').disabled = !undo.length
  $<HTMLButtonElement>('[data-action="redo"]').disabled = !redo.length
}
const finishText=$('#finish-text')
finishText.textContent=bt('Done')
finishText.onpointerdown=event=>event.preventDefault()
finishText.onclick=()=>stage.focus({preventScroll:true})
function renderTop() {
  collab.refresh()
  $('#site-name').innerHTML = '<span class="truncate">' + esc(site.name) + '</span>' + icon('chevron-down',14)
  $('#views').innerHTML = '<div class="segments">' +
    [['Desktop','monitor'],['Tablet','tablet'],['Mobile','smartphone']].map(([name,ic]) =>
      btn('device:'+name,ic,name,device===name?'active':'',18,device===name)).join('') +
    '</div><i class="divider"></i><label class="viewport-size"><input type="number" min="280" max="2560" id="canvas-width" aria-label="'+bt('Canvas width')+'" inputmode="numeric">px</label>'+
    '<select aria-label="'+bt('Canvas zoom')+'" id="zoom">' +
    [0,50,75,90,100,110,125,150].map(n => `<option ${zoom===n?'selected':''} value="${n}">${n?n+'%':bt('Fit')}</option>`).join('')+'</select>'
  $('#actions').innerHTML = preview ? btn('preview-tab','external-link','Preview in a new tab')+primary('preview','Exit preview','x') :
    btn('commands','search','Command palette') + btn('undo','undo-2','Undo') + btn('redo','redo-2','Redo') + '<i class="divider"></i>' +
    btn('preview','eye','Preview','',19) + '<button class="primary" data-action="publish" title="'+bt(canUpload?'Publish':'Submit')+'">'+bt(canUpload?'Publish':'Submit')+' '+icon('arrow-up-right',16)+'</button>'
  updateHistory()
}
const panels = [['Insert','plus'],['Layers','layers'],['Pages','files'],['Media','image'],['Patterns','layout-template'],['Themes','palette'],['Plugins','blocks'],['History','history']]
function renderRail() {
  $('#rail').innerHTML = panels.filter(([name])=>['Themes','Plugins'].includes(name)?canAdmin:name!=='Media'||canUpload).map(([name,ic],i) =>
    btn('panel:'+name,ic,name,i===0?'primary':panel===name?'active':'',i===0?22:19)).join('') +
    '<div class="spacer"></div>' + btn('inspector','sliders-horizontal','Inspector','mobile-toggle',19) +
    btn('go:dashboard','layout-dashboard','Dashboard','',19)+btn('site','settings','Site settings','',19)+btn('help','circle-help','Help','',19)+
    '<button class="avatar" data-action="go:people#profile" title="'+bt('My profile')+'">' + (mediaURL(user.avatar)?'<img src="'+user.avatar+'" alt="">':esc((user.local?site.name:user.name).split(/\s+/).slice(0,2).map(n=>n[0]).join('').toUpperCase())) + '</button>'
}
function tree(item:Block, depth=0, protectedParent=false):string {
  const children = !currentMenu(site,item) && item.children?.length
  const open = !collapsed.has(item.id) || !!filter
  const nested = children && open && item.children ? item.children.map(child => tree(child,depth+1,protectedParent || item.contentOnly)).join('') : ''
  const title=label(item)
  if (filter && !nested && !(title+' '+(item.text||'')).toLowerCase().includes(filter)) return ''
  const active=item===selected || picked.has(item)
  const name=[title,item.text?.trim().slice(0,72),item.hidden && bt('Hidden globally'),item.locked && bt('Locked'),item.contentOnly && bt('Content only')].filter(Boolean).join(', ')
  const branch=children && (!filter || nested)
  const toggle=bt(open?'Collapse {name}':'Expand {name}',{name:title})
  const visibility=bt(item.hidden?'Show {name}':'Hide {name}',{name:title})
  return `<div role="treeitem" data-node="${item.id}" data-action="select:${item.id}" aria-label="${esc(name)}" aria-level="${depth+1}" aria-selected="${active}" tabindex="-1" ${branch?'aria-expanded="'+open+'"':''}>
    <div class="layer ${active?'active':''} ${item.hidden?'dim':''}" style="--depth:${depth}" ${depth?'data-nested':''} aria-hidden="true"
      draggable="${!protectedParent && !isLocked(item)}" data-layer="${item.id}">
      ${branch && !filter ? '<span class="toggle" data-action="toggle:'+item.id+'" title="'+esc(toggle)+'">'+icon(open?'chevron-down':'chevron-right',13)+'</span>' : '<span class="toggle"></span>'}
      ${icon(symbol(item),15)}<span class="truncate">${esc(title)}</span>
      ${item.contentOnly?'<span title="'+bt('Content only')+'">'+icon('lock-keyhole',13)+'</span>':''}
      ${item.locked?icon('lock',13):''}${choosing?icon(active?'square-check-big':'square',16):protectedParent?'':'<span class="visibility" data-action="visibility:'+item.id+'" title="'+esc(visibility)+'">'+icon(item.hidden?'eye-off':'eye',14)+'</span>'}
    </div>${nested?'<div role="group">'+nested+'</div>':''}</div>`
}
function layerNode(id?:string) {
  return left.querySelector<HTMLElement>('[data-node="'+id+'"]')
}
function setTreeFocus(node?:HTMLElement|null,focus=true) {
  node??=left.querySelector<HTMLElement>('[role=treeitem][aria-selected=true]') || left.querySelector<HTMLElement>('[role=treeitem]')
  if (!node) return
  const previous=left.querySelector<HTMLElement>('[role=treeitem][tabindex="0"]')
  if (previous) previous.tabIndex=-1
  node.tabIndex=0
  if (focus) {
    node.focus({preventScroll:true})
    node.firstElementChild?.scrollIntoView({block:'nearest'})
  }
}
function announceLayer(action:string) {
  const location=find(selected?.id)
  const title=picked.size>1?bt('{count} layers selected',{count:picked.size}):selected && label(selected)
  $('#layer-status').textContent=location && title?bt('{action}. {name}, {position} of {total}.',{
    action:bt(action),name:title,position:location.index+1,total:location.parent.children.length
  }):bt(action)
}
let lastPath=''
function renderPath() {
  const html=!preview && !choosing && picked.size<2 && selected
    ?layerPathHTML(page.title,parents(selected).reverse(),selected,label,icon):''
  if (html===lastPath) return
  lastPath=html
  layerPath.hidden=!html
  layerPath.innerHTML=html
  layerPath.scrollLeft=layerPath.scrollWidth
}
function renderLeft(focusId?:string) {
  const refocus=document.activeElement?.matches('[role=treeitem]')
  renderPath()
  const oldScroll = left.scrollTop
  renderRail()
  const layers = panel === 'Layers'
  const picking=choosing || picked.size>1
  const tray=picking?'<div class="pick-tray"><span role="status">'+(picked.size?bt('{count} selected',{count:picked.size}):bt('Choose layers'))+'</span>'+
    (picked.size>1?btn('options','ellipsis','Selection actions'):'')+btn('end-selection','x','Exit multi-select')+'</div>':''
  $('#pick-hud').innerHTML=tray
  $('#pick-hud').hidden=!picking || preview
  let html = '<div class="panel-head"><strong>' + bt(panel) + '</strong>' +
    (layers ? '<button type="button" class="icon-btn" aria-label="'+bt('Select multiple layers')+'" title="'+bt('Select multiple layers')+' (⌘/Ctrl-click or Shift-click)" data-action="choose-many" aria-pressed="'+choosing+'">'+icon('list-checks',16)+'</button>'+
      btn('panel:Outline','list-tree','Document outline','',16) + btn('search','search','Search layers','',16) + btn('collapse','chevrons-down-up','Collapse or expand all','',16) : btn('back','x','Back to layers')) + '</div>'
  if (layers) {
    html += search ? '<div class="stack"><input id="search" placeholder="'+bt('Search layers')+'" aria-label="'+bt('Search layers')+'" value="'+esc(filter)+'"></div>' :
      '<button class="page-picker" data-action="panel:Pages">'+icon(page.slug?'file':'house',15)+'<span class="truncate">'+esc(page.title)+'</span>'+icon('chevron-down',14)+'</button>'
    html += templateNote()+tray+'<div class="tree" role="tree" aria-label="'+bt('Layers')+'" aria-multiselectable="true" aria-description="'+
      bt('Use arrows to browse, Enter to select, F2 to edit text and Shift + F10 for layer actions.')+'">'+page.children.map(b=>tree(b)).join('')+'</div>'
  } else if (panel === 'Outline') {
    html += tools.outline()
  } else if (panel === 'Pages') {
    html += '<div class="stack">'+(canReview?primary('new:page','New page'):primary('new:post','New post'))
    if(canAdmin) html+='<button class="secondary" data-action="go:templates">'+icon('layout-template',16)+bt('Site templates')+'</button>'
    const types=canReview ? [{slug:'page',name:'Pages'},{slug:'post',name:'Posts'},...(site.types||[])] : [{slug:'post',name:'My posts'}]
    for (const {slug:type,name} of types) {
      html += '<div><div class="line-between sub">'+esc(['post','page'].includes(type)?bt(name):name)+btn('new:'+type,'plus','Add '+type)+'</div>'
      html += site.pages.filter(p=>p.type===type && !p.trashedAt).map(p => `<div class="entry page-row ${p===page?'active':''}">
        <button type="button" data-action="page:${p.id}" ${p===page?'aria-current="page"':''}>
        ${icon(p.slug?type==='post'?'newspaper':'file':'house',15)}<span class="truncate">${esc(pageLabel(site,p))}</span>
        ${pageStatus(p)!=='Ready'?'<span class="sub">'+bt(pageStatus(p))+'</span>':''}</button>
        ${btn('page-options:'+p.id,'ellipsis',bt('Page settings for {title}',{title:pageLabel(site,p)}),'',16)}</div>`).join('')+'</div>'
    }
    html += '</div>'
  } else if (panel === 'Insert') {
    html+=inserter.panel()
  } else if (panel === 'Patterns') {
    html+=patterns.panel()
  } else if (panel === 'Themes') {
    html += '<div class="stack"><button class="secondary" data-action="go:design">'+bt('Themes and global styles')+'</button>'+Object.keys(themes).map(name=>`<div class="card ${site.theme===name?'active':''}">
      <div class="site sample" style="${esc(themes[name].match(/\.site\s*\{([^}]*)\}/)?.[1] || '')};min-height:0;font-family:var(--display)">Aa</div>
      <strong>${esc(name)}</strong><button class="secondary" data-action="theme:${name}" ${site.theme===name?'disabled':''}>${bt(site.theme===name?'Active':'Apply theme')}</button></div>`).join('')+'</div>'
  } else if (panel === 'Plugins') {
    html += '<div class="stack"><button class="secondary" data-action="go:plugins">'+bt('Manage plugins')+'</button>'+Object.entries(plugins).map(([name,p])=>`<div class="card"><div class="line-between"><strong>${esc(p.title)}</strong>
      <input type="checkbox" aria-label="${esc(bt('Enable {name}',{name:p.title || name}))}" data-plugin="${name}" ${site.plugins.includes(name)?'checked':''}></div>
      <div class="sub">${esc(p.description)}</div></div>`).join('')+'</div>'
  } else if (panel === 'History') {
    html += '<div class="stack"><strong class="truncate">'+esc(page.title)+'</strong><button class="secondary" data-action="revisions">'+icon('history',15)+bt(isTemplate(page)?'Template revisions':'Page revisions')+'</button></div>'
    if(canAdmin) html += '<div class="stack"><div class="sub">'+bt('Published versions')+'</div>'+ (releases.slice(0,3).map(r=>
      `<div class="card"><strong>${bt('Version {id}',{id:r.id})}</strong>${esc(dateLabel(site,r.created,true))}<button class="secondary" data-action="restore:${r.id}">${bt('Compare')}</button></div>`).join('') || bt('Publish your site to create the first version.'))+
      (releases.length?'<button class="secondary" data-action="restore">'+bt('Browse all releases')+'</button>':'')+'</div>'+
      '<div class="stack"><button class="secondary" data-action="draft-copies">'+bt('Draft recovery copies')+'</button></div>'
  }
  left.innerHTML = html
  left.setAttribute('aria-label',bt(panel))
  left.scrollTop = oldScroll
  if (layers) {
    $('#layer-status').textContent=''
    setTreeFocus(layerNode(focusId || selected?.id),refocus)
    if (refocus && !left.querySelector('[data-node]')) left.querySelector<HTMLElement>('#search,.page-picker')?.focus()
  }
}
function showPanel(name:string) {
  if (name!=='Layers' && (choosing || picked.size>1)) {
    clearPicks()
    markSelection()
    renderRight()
  }
  const wasOpen = panel === name && document.body.classList.contains('show-left')
  if (name !== 'Insert') afterSelection = false
  panel = name
  document.body.classList.toggle('show-left',!wasOpen)
  document.body.classList.remove('show-right')
  renderLeft()
  left.scrollTop = 0
  left.querySelector<HTMLElement>('#block-filter,[data-pattern-search],.page-row [aria-current]')?.focus()
  if (name==='Layers') setTreeFocus(layerNode(selected?.id))
}
function focusLayers() {
  preferences.reveal()
  search=false
  filter=''
  parents(selected).forEach(b=>collapsed.delete(b.id))
  document.body.classList.remove('show-left')
  showPanel('Layers')
  if (!left.querySelector('[data-node]')) left.querySelector<HTMLElement>('.page-picker')?.focus()
}
let typedLayer='',lastLayerKey=0
left.addEventListener('keydown',e=>{
  const node=e.target
  if (!(node instanceof HTMLElement) || !node.dataset.node || e.defaultPrevented || e.isComposing) return
  const location=find(node.dataset.node)
  if (!location) return
  const {item,parent,index}=location
  const arrow=e.key==='ArrowUp' || e.key==='ArrowDown'
  const nesting=e.shiftKey && (e.key==='ArrowLeft' || e.key==='ArrowRight')
  const cmd=e.metaKey || e.ctrlKey
  if (item!==selected && !picked.has(item) && (['Delete','Backspace'].includes(e.key) ||
    e.altKey && (arrow || nesting || /^Digit[0-6]$/.test(e.code)) || cmd && ['d','g','c','v'].includes(e.key.toLowerCase()))) {
    e.preventDefault()
    return toast(bt('Press Enter to select this layer first.'))
  }
  if (e.key==='Enter' || e.key===' ') {
    e.preventDefault()
    if (e.key===' ' || extendPick(e)) pickLayer(item,e.shiftKey,true)
    else select(item,true,true)
    return
  }
  if (cmd || e.altKey) return
  if (e.key==='F2') {
    e.preventDefault()
    select(item,true,true)
    const span=selectedElement()?.querySelector<HTMLElement>('.copy,[data-block-text^="item:"]')
    if (!span || span.closest('[data-id]')!==selectedElement() || !span.getClientRects().length ||
      item.bindings?.text || ['post-content','posts','query-results'].includes(item.type)) {
      return toast(bt('Use the inspector to edit this layer.'))
    }
    document.body.classList.remove('show-left')
    return beginWriting(span,item,item.text?.length ?? 0)
  }
  if (arrow && e.shiftKey) {
    e.preventDefault()
    const next=parent.children[index+(e.key==='ArrowUp'?-1:1)]
    if (!next || !layerNode(next.id)) return
    if (!selected || !parent.children.includes(selected)) select(item,false,true)
    return pickLayer(next,true,true)
  }
  const right=e.key==='ArrowRight'
  if (right || e.key==='ArrowLeft') {
    e.preventDefault()
    const expanded=node.getAttribute('aria-expanded')
    if (!filter && expanded===String(!right)) return void act('toggle:'+item.id)
    const next=right?node.querySelector<HTMLElement>('[role=treeitem]'):node.parentElement?.closest<HTMLElement>('[role=treeitem]')
    if (next) setTreeFocus(next)
    return
  }
  if (!arrow && e.key!=='Home' && e.key!=='End' && e.key.length!==1) return
  e.preventDefault()
  const rows=[...left.querySelectorAll<HTMLElement>('[role=treeitem]')]
  const at=rows.indexOf(node)
  if (e.key.length===1) {
    typedLayer=(e.timeStamp-lastLayerKey<600?typedLayer:'')+e.key.toLowerCase()
    lastLayerKey=e.timeStamp
    const start=at+Number(typedLayer.length===1)
    const next=[...rows.slice(start),...rows.slice(0,start)].find(row=>row.getAttribute('aria-label')?.toLowerCase().startsWith(typedLayer))
    if (next) setTreeFocus(next)
  } else {
    const next=e.key==='Home'?0:e.key==='End'?rows.length-1:at+(e.key==='ArrowDown'?1:-1)
    if (rows[next]) setTreeFocus(rows[next])
  }
})
const selectedElement=()=>selected && canvas.querySelector<HTMLElement>('[data-id="'+selected.id+'"]')
function markSelection() {
  preferences.focus(selectedElement())
  if (picked.size>1 || choosing || canvas.hasAttribute('data-picking')) {
    const active=(picked.size>1 || choosing) && !preview
    canvas.toggleAttribute('data-picking',active)
    for (const el of canvas.querySelectorAll('[data-picked]')) el.removeAttribute('data-picked')
    if (active) {
      selection.hidden=true
      for (const item of picked) canvas.querySelector('[data-id="'+item.id+'"]')?.setAttribute('data-picked','')
      return
    }
  }
  const target = selectedElement()
  selection.hidden = !target || preview || !target.getClientRects().length
  if (selection.hidden || !target || !selected) return
  selection.classList.toggle('inside', !!target.previousElementSibling?.classList.contains('header'))
  selection.classList.toggle('list-selection',isList(selected))
  const bounds = target.getBoundingClientRect(), parent = paper.getBoundingClientRect()
  const scale = parent.width / paper.offsetWidth
  Object.assign(selection.style, {left:(bounds.left-parent.left)/scale+'px',top:(bounds.top-parent.top)/scale+'px',
    width:bounds.width/scale+'px',height:bounds.height/scale+'px'})
  selection.style.setProperty('--control-scale',String(1/scale))
  if (selection.dataset.drag) return
  const focus=document.activeElement instanceof HTMLElement?document.activeElement.dataset.resize:undefined
  const owner=designOwner(selected)
  selection.innerHTML = '<span class="tag">'+icon(owner?'lock-keyhole':symbol(selected),12)+'<span class="truncate">'+esc(label(selected))+'</span></span>' +
    (owner?'':resizeHandles(target,paper,device,selected.type==='section' && !deviceStyle(selected,device).fullHeight)) +
    (owner && owner!==selected?'':btn('add-after','plus','Insert after selection','',16))
  if (focus) selection.querySelector<HTMLElement>('[data-resize="'+focus+'"]')?.focus({preventScroll:true})
}
installResize({selection,paper,current:()=>({target:selectedElement(),device}),markSelection,
  commit(key,value,keyboard) {
    if (!selected || designOwner(selected)) return
    remember(keyboard?selected.id+device+'resize'+key:undefined)
    deviceTarget(selected)[key]=value
    changed(false)
    renderCanvas()
    renderRight(true)
  }
})
const positionGrips=installViewport({paper,stage,views:$('#views'),handles:$('#frame-grips'),
  current:()=>({device,custom:customWidth,preview}),
  apply(size) {
    customWidth=size.width
    if(device!==size.device) {
      device=size.device
      for(const button of $('#views .segments').querySelectorAll('button')) {
        const active=button.dataset.action==='device:'+device
        button.classList.toggle('active',active)
        button.setAttribute('aria-pressed',String(active))
      }
      if(!preview) renderRight()
    }
    resize()
  }})
function resize() {
  const css = getComputedStyle(stage)
  const available = stage.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight)
  const {width,scale}=canvasSize(available,device,zoom,customWidth)
  paper.style.width = width+'px'
  paper.style.zoom = String(scale)
  paper.style.setProperty('--canvas-scale',String(scale))
  canvas.style.setProperty('--plinth-viewport-height',stage.clientHeight/scale+'px')
  for(const cover of canvas.querySelectorAll<HTMLImageElement>('.cover-image[srcset]')) {
    const ratio=Number(cover.getAttribute('width'))/Number(cover.getAttribute('height'))
    const {width:w,height:h}=cover.getBoundingClientRect()
    if(w && h) cover.sizes=Math.ceil(Math.max(w,h*ratio))+'px'
  }
  $('#zoom').title = width+' px · '+Math.round(scale*100)+'%'
  positionGrips()
  markSelection()
}
new ResizeObserver(()=>{
  resize()
  if (!layerPath.hidden) layerPath.scrollLeft=layerPath.scrollWidth
}).observe(stage)
new ResizeObserver(markSelection).observe(paper)
canvas.addEventListener('load',markSelection,true)
function renderPageStart() {
  const start=inserter.emptyPage()
  pageStart.hidden=!start
  if (!start) return
  pageStart.innerHTML='<div><h2 id="page-start-title">'+esc(bt('Start designing {title}',{title:page.title}))+'</h2>'+
    '<p>'+bt('Changes save as a draft. Choose Publish when you’re ready to share.')+'</p>'+
    (start.heading?primary('start-heading','Start with a heading','type')+'<br>':'')+
    '<button type="button" class="secondary" data-action="panel:Insert">'+icon('plus',16)+bt('Insert a block')+'</button>'+
    '<button type="button" class="secondary" data-action="panel:Patterns">'+icon('layout-template',16)+bt('Browse patterns')+'</button></div>'
}
let unmountPreview:(()=>void)|undefined
function renderCanvas() {
  unmountPreview?.()
  renderPageStart()
  $('#theme').textContent = themeCSS({...site,fonts},themes[site.theme])
  canvas.dir=site.settings?.rtl?'rtl':'ltr'
  if(preview && postsIndex(site,page)) {
    canvas.innerHTML=renderPostsIndex({...site,authors,image:editorImage,feedSources},page,plugins,previewPart,true)
  } else {
    const parts=preview && !isTemplate(page)?splitEntry(page):[page]
    previewPart=Math.min(parts.length,previewPart)
    canvas.innerHTML = renderPage({...site,authors,image:editorImage,feedSources},parts[previewPart-1],plugins,!preview,
      {example,coverSizes:Math.ceil(paper.getBoundingClientRect().width)+'px',thread:partNavigation('',previewPart,parts.length,true,false,site)})
  }
  unmountPreview=preview?mountInteractiveBlocks(canvas,plugins):undefined
  mountCarousels(canvas)
  mountCovers(canvas)
  resize()
}
function select(item?:Block, scroll=false,keepLayers=false) {
  clearPicks()
  selected = item
  parents(item).forEach(b=>collapsed.delete(b.id))
  panel = 'Layers'
  afterSelection=false
  if (!keepLayers) document.body.classList.remove('show-left')
  if (scroll) canvas.querySelector('[data-id="'+item?.id+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'})
  renderLeft()
  renderRight()
  markSelection()
}
function render() {
  if ((picked.size || choosing && selected) && (!selected || !picked.has(selected))) clearPicks()
  syncExtensions()
  renderTop()
  renderLeft()
  renderCanvas()
  renderRight()
}
function group(title:string, html:string) {
  const closed = closedGroups.has(title)
  return `<div class="group"><button class="group-title" aria-expanded="${!closed}" data-action="group:${title}">${esc(bt(title))}${icon(closed?'chevron-down':'chevron-up',15)}</button>${closed?'':html}</div>`
}
const field = (name:string, input:string) => '<div class="field"><span>'+esc(bt(name))+'</span><div class="control">'+input+'</div></div>'
const controlNames:Record<string,string>={
  size:'Size',leading:'Line height',tracking:'Tracking',width:'Width',maxWidth:'Max width',minHeight:'Min height',radius:'Radius',
  gap:'Gap',rowGap:'Row gap',contentWidth:'Content width',fillAngle:'Gradient angle',limit:'Limit',offset:'Skip',perPage:'Per page',
  color:'Text color',bg:'Background',borderColor:'Border color',fillStart:'Gradient start',fillEnd:'Gradient end'
}
const num = (key:string, value:number|null|undefined, unit='px', max=2000,min=0,step=1,title=bt(controlNames[key] || key)) => `<div class="number"><input type="number" min="${min}" max="${max}" step="${step}" aria-label="${esc(title)}" data-prop="${key}" value="${esc(value)}" placeholder="${bt('Auto')}"><span>${unit}</span></div>`
function styleSelect(key:keyof BlockStyle,title:string,value:string,choices:string[]) {
  return field(title,'<select data-prop="'+key+'" aria-label="'+esc(bt(title))+'">'+choices.map(choice=>
    '<option value="'+choice+'" '+(value===choice?'selected':'')+'>'+bt(choice[0].toUpperCase()+choice.slice(1))+'</option>').join('')+'</select>')
}
const textInput = (key:string,title:string,area=false) => `<label>${esc(bt(title))}${area?`<textarea data-prop="${key}">${esc(selected && fieldValue(selected,key))}</textarea>`:`<input data-prop="${key}" value="${esc(selected && fieldValue(selected,key))}">`}</label>`
const deviceKey=()=>device==='Mobile'?'mobile':'tablet'
function fieldValue(block:Block,key:string):unknown {
  return Object.getOwnPropertyDescriptor(block,key)?.value
}
function swatch(key:Color,value:string,title?:string) {
  if (!selected) return ''
  const name=title || bt(controlNames[key] || key)
  const set = device==='Desktop' ? selected[key] : selected[deviceKey()]?.[key]
  const palette=paletteFor(site)
  const ref=displayStyle(selected)[`${key}Ref`]
  const active=palette.find(c=>c.id===ref)
  return '<div class="color-well"><div class="swatch"><input type="color" data-prop="'+key+'" aria-label="'+esc(name)+'" value="'+esc(active?.value||value)+'">'+
    '<span class="truncate">'+(active?esc(active.name):set||title?esc(value):bt('Auto'))+'</span>'+(set?btn('reset:'+key,'x','Reset color','',12):'')+'</div>'+
    (palette.length?'<div class="swatch-list">'+palette.map(c=>'<button type="button" data-action="swatch:'+key+':'+c.id+'" title="'+esc(c.name)+'" aria-label="'+esc(bt('Use {name} for {field}',{name:c.name,field:name}))+'" aria-pressed="'+(active===c)+'" style="background-color:'+c.value+'"></button>').join('')+'</div>':'')+'</div>'
}
function gradientControls(b:Block) {
  const select='<select data-prop="bgFill" aria-label="'+bt('Background gradient')+'">'+
    [['solid','None'],['linear','Linear'],['radial','Radial']].map(([value,name])=>
      '<option value="'+value+'" '+((b.bgFill || 'solid')===value?'selected':'')+'>'+bt(name)+'</option>').join('')+'</select>'
  const mode=field('Gradient','<div class="line">'+select+btn('reset-gradient','rotate-ccw','Reset gradient','',15)+'</div>')
  if(!['linear','radial'].includes(b.bgFill || '')) return mode
  return mode+'<div class="gradient-strip" aria-hidden="true"><i></i></div>'+
    field('From',swatch('bgStart',b.bgStart||'#265cf6',bt('Gradient start')))+
    field('To',swatch('bgEnd',b.bgEnd||'#bf55c9',bt('Gradient end')))+
    (b.bgFill==='linear'?field('Angle',num('bgAngle',b.bgAngle??105,'°',360,0,1,bt('Gradient angle'))):'')+
    field('Opacity','<div class="line gradient-value"><input type="range" min="0" max="100" data-prop="bgOpacity" aria-label="'+bt('Gradient opacity')+
      '" value="'+backgroundOpacity(b)+'"><output></output></div>')
}
function showGradient(b:Block) {
  if(!selected) return
  const reset=right.querySelector<HTMLElement>('[data-action="reset-gradient"]')
  if(!reset) return
  const layer=device==='Desktop'?selected:selected[deviceKey()]
  reset.hidden=!gradientKeys.some(key=>layer?.[key]!=null)
  const sample=right.querySelector<HTMLElement>('.gradient-strip i')
  if(!sample) return
  for(const c of paletteFor(site)) if(c.id===b.bgStartRef || c.id===b.bgEndRef) sample.style.setProperty('--swatch-'+c.id,c.value)
  sample.style.backgroundImage=backgroundGradient(b)
  right.querySelector('.gradient-value output')!.textContent=backgroundOpacity(b)+'%'
}
function segments(key:keyof BlockStyle, active:string, items:string[][]) {
  return '<div class="segments">'+items.map(([value,ic,title]) =>
    btn('set:'+key+':'+value,ic,title,active===value?'active':'',16,active===value)).join('')+'</div>'
}
function sides(b:Block,key:Side,title:string,min=0,max=500) {
  const positions = ['top:3px','right:3px','bottom:3px','left:3px']
  const active=linked.has(key)
  return '<div class="line-between sub">'+bt(title)+'<span>px</span></div><div class="pad">' +
    positions.map((pos,i)=>`<input type="number" aria-label="${bt(title)} ${pos.split(':')[0]}" min="${min}" max="${max}" style="${pos}" data-prop="${key}${i}" value="${esc(b[key]?.[i]||0)}">`).join('') +
    btn('linked:'+key,active?'link':'unlink',(active?'Unlink ':'Link ')+title.toLowerCase()+' sides',active?'active':'',16)+'</div>'
}
function thumb(src:string,index=0) {
  return `<button class="preview-image" data-action="replace:${index}"><img loading="lazy" src="${esc(thumbnail(src))}" alt="${bt('Selected image')}"><span>${bt('Replace')}</span></button>`
}
function coverControls(b:Block,contentOnly:boolean) {
  const source=b.coverSource || 'images', slides=b.slides || []
  let html=contentOnly?'':'<label>'+bt('Background source')+'<select data-prop="coverSource">'+
    [['images','Images'],['featured','Featured image (current entry)'],['video','Video']].map(([value,name])=>
      '<option value="'+value+'" '+(source===value?'selected':'')+'>'+bt(name)+'</option>').join('')+'</select></label>'
  if (source==='images') {
    html+=slides.map((src,i)=>'<div class="line">'+thumb(src,i)+(contentOnly?'':btn('remove-image:'+i,'trash-2','Remove image'))+'</div>').join('')
    if (!contentOnly) html+='<button class="secondary" data-action="replace:'+slides.length+'">'+icon('plus',15)+bt('Add image')+'</button>'
  } else {
    if (source==='video' && (!contentOnly || b.coverVideo)) {
      html+='<div class="line cover-controls"><button class="secondary" data-action="cover-video">'+icon('video',15)+
        bt(b.coverVideo?'Replace video':'Choose video')+'</button>'+
        (b.coverVideo && !contentOnly?btn('remove-cover-video','trash-2','Remove video'):'')+'</div>'+
        '<small class="sub">'+bt(b.coverVideo?'The editor shows the poster. Use Preview for playback.':'Choose a local MP4 or WebM.')+'</small>'
    }
    if (!contentOnly || slides.length) {
      html+='<strong>'+bt(source==='video'?'Poster image':'Fallback image')+'</strong>'+
        (slides.length?thumb(slides[0]):'<button class="secondary" data-action="replace:0">'+icon('plus',15)+bt('Add image')+'</button>')
      if (source==='featured') html+='<small class="sub">'+bt('Shown when the entry has no featured image.')+'</small>'
      if (!contentOnly && slides.length>1) html+='<small class="sub">'+bt('The first slide is shared. Switch to Images to edit all slides.')+'</small>'
    }
  }
  return html?group('Cover media',html):''
}
function displayStyle(item:Block):Block {
  const base=deviceStyle(item,device)
  const el=selectedElement()
  if (!el || !el.getClientRects().length) return base
  const css=getComputedStyle(el)
  const px=(value:string)=>Math.round(parseFloat(value)) || 0
  const edges=(prop:string,suffix='')=>['top','right','bottom','left'].map(side=>px(css.getPropertyValue(prop+'-'+side+suffix)))
  const b={...base,borderWidth:base.borderWidth || edges('border','-width'),borderStyle:base.borderStyle || css.borderTopStyle}
  if (device==='Desktop') return b
  // Preserve authored sides. Computed values can include auto centering or
  // space added to constrain a section's content width.
  function spacing(key:'margin'|'padding') {
    const override=(device==='Mobile'?item.mobile?.[key]:null) ?? item.tablet?.[key]
    if (override) return override
    if (item[key]) return item[key].map(n=>Math.round(n*paper.offsetWidth/1000))
    if ((key==='margin' && b.selfAlign) || (key==='padding' && b.contentWidth)) return [0,0,0,0]
    return edges(key)
  }
  return {...b,size:px(css.fontSize),minHeight:px(css.minHeight),gap:px(css.columnGap),row:css.flexDirection==='row',
    rowGap:b.rowGap!=null?px(css.rowGap):undefined,align:css.alignItems,justify:css.display==='grid'?css.justifyItems:css.justifyContent,
    padding:spacing('padding'),margin:spacing('margin')}
}
function breakpointNote() {
  if (!selected) return ''
  const hidden=deviceHidden(selected,device)
  const key=deviceKey()
  const reset=device!=='Desktop' ? '<button class="reset-device" data-action="reset-device" aria-label="'+bt('Reset '+device+' styles')+'" '+
    (Object.keys(selected[key] || {}).length?'':'hidden')+'>'+bt('Reset')+'</button>' : ''
  const toggle=selected.hidden?btn('visibility:'+selected.id,'eye-off','Show globally','',15):
    btn('device-visibility',hidden?'eye-off':'eye',bt(hidden?'Show on {device}':'Hide on {device}',{device:bt(device)}),'',15)
  const title=selected.hidden?'Hidden globally':hidden?'Hidden on '+device:device+' styles'
  return '<div class="device-note line-between '+(hidden?'dim':'')+'"><span class="line">'+toggle+bt(title)+'</span>'+reset+'</div>'
}
function dynamicInspector(b:Block) {
  const dropdown=(key:string,title:string,values:string[][])=>'<label>'+esc(bt(title))+'<select data-prop="'+key+'">'+values.map(([value,label])=>
    '<option value="'+esc(value)+'" '+(value===fieldValue(b,key)?'selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label>'
  const check=(key:string,label:string)=>field(label,'<input type="checkbox" data-prop="'+key+'" aria-label="'+esc(bt(label))+'" '+(fieldValue(b,key)?'checked':'')+'>')
  const thread=commentInspector(b,{group,dropdown,check,textInput})
  if(thread) return thread
  const story=storyInspector(b,{group,textInput})
  if(story) return story
  const zone=site.settings?.timezone || 'UTC'
  const dateInput=b.type==='date'?'<label>'+esc(bt('Date and time'))+' ('+esc(zone)+')'+
    '<input type="datetime-local" data-prop="customDate" required min="1000-01-01T00:00" max="9999-12-31T23:59" value="'+esc(localDate(b.customDate,zone))+'"></label>':''
  const widget=widgetInspector(b,{group,dropdown,check,textInput,site,feedSources,canAdmin,dateInput})
  if(widget) return widget
  const loop=()=>loopInspector(site,b,{group,dropdown,check,field,num,canAdmin})
  if (b.type==='query-results') return loop()
  if (isTemplate(page) && ['post-title','featured-image'].includes(b.type)) return group('Entry',check('link','Link to entry'))
  if (b.type==='post-excerpt') return group('Excerpt',check('automatic','Use entry text when empty'))
  if (isTemplate(page) && ['post-title','featured-image','post-excerpt','post-content','archive-description','query-pagination'].includes(b.type)) {
    return group('Template','<p class="sub">This block displays content from the current entry or collection.</p>')
  }
  if (b.type==='nav') return group('Menu',dropdown('menuId','Navigation links',[['','Site default'],['local','Local links'],...(site.menus||[]).map(m=>[m.id,m.name])])+
    dropdown('collapse','Collapse menu',[['','Menu default'],['phone','Mobile'],['tablet','Tablet and mobile'],['always','Always'],['never','Never']])+
    (canAdmin?'<button class="secondary" data-action="go:navigation">Manage menus</button>':''))
  if (b.type==='search') return group('Search',textInput('placeholder','Placeholder')+
    dropdown('postType','Content type',[['',bt('All content')],['post',bt('Posts')],['page',bt('Pages')],...(site.types||[]).map(t=>[t.slug,t.name])]))
  if (b.type==='post-terms') return group('Terms',dropdown('taxonomy','Show',[['categories','Categories'],['tags','Tags'],...(site.taxonomies||[]).map(t=>[t.slug,t.name])]))
  if (b.type==='custom-field') return group('Custom field',dropdown('field','Field name',[['','Select field'],...[...new Set((isTemplate(page)?samples(site,page):[page]).flatMap(p=>Object.keys(p.fields||{})))].map(name=>[name,name])])+
    '<button class="secondary" data-action="page-options:'+page.id+'">Edit fields</button>')
  if (b.type==='post-meta') return group('Details',check('author','Author')+check('date','Date')+check('terms','Terms'))
  if (b.type==='post-format') return group('Post format',check('link','Link to format archive'))
  if (b.type==='posts') return group('Query',dropdown('postType','Content type',[['post','Posts'],['page','Pages'],...(site.types||[]).map(t=>[t.slug,t.name])])+
    ((!b.postType || b.postType==='post')?dropdown('postFormat','Format',[['','All formats'],...postFormats]):'')+
    dropdown('category','Category',[['','All categories'],...(site.categories||[]).map(t=>[t.slug,t.name])])+
    dropdown('tag','Tag',[['','All tags'],...(site.tags||[]).map(t=>[t.slug,t.name])])+
    (attached(site,b.postType||'post').length?dropdown('taxonomy','Taxonomy',[['','No filter'],...attached(site,b.postType||'post').map(t=>[t.slug,t.name])]):'')+
    (b.taxonomy?dropdown('term','Term',[['','All terms'],...(taxonomyFor(site,b.taxonomy)?.terms||[]).map(t=>[t.slug,t.name])]):'')+
    dropdown('authorId','Author',[['','All authors'],...authors.map(a=>[a.id,authorLabel(a)])])+
    dropdown('sort','Order',[['recent','Newest first'],['oldest','Oldest first'],['title','Title A–Z']])+field('Limit',num('limit',b.limit,'',100))+
    (b.pager==='tabs' || b.pager==='carousel'?'':dropdown('visitorFilter','Visitor filters',[
      ['',bt('Off')],['search',bt('Search and sort')],['categories',bt('Categories')],['tags',bt('Tags')],
      ...attached(site,b.postType||'post').map(t=>[t.slug,t.name])
    ]))+primary('new:post','New post'))+loop()
  if(['post-title','post-excerpt','featured-image'].includes(b.type)) return group('Page','<button class="secondary" data-action="page-options:'+page.id+'">Edit page details</button>')
  if(b.type.startsWith('site-') && canAdmin) return group('Site identity','<button class="secondary" data-action="go:settings">Site settings</button>')
  return ''
}
function pluginControls(responsive:boolean,contentOnly=false) {
  if(!selected || !selected.type.startsWith('plugin-')) return ''
  const plugin=plugins[selected.type.slice(7)]
  const fields=plugin?.fields?.filter(f=>!!f.responsive===responsive && (!contentOnly || ['text','multiline','url'].includes(f.type)))
  if(!fields?.length) return ''
  const layer=device==='Desktop'?selected:selected[deviceKey()]
  const current=selected
  const controls=fields.map(f=>{
    if(f.visibleWhen) {
      const parent=plugin.fields?.find(p=>p.key===f.visibleWhen!.key)
      if(!parent || pluginValue(current,parent,device)!==f.visibleWhen.value) return ''
    }
    if(f.type==='rows') return rowControls(f,pluginValue(current,f,device),icon,current.values)
    if(f.type==='image' || f.type==='model') {
      const value=pluginValue(current,f,device)
      const name=esc(bt('Choose {item}',{item:f.label}))
      return '<div class="ext-media"><strong>'+esc(f.label)+'</strong><button type="button" class="secondary" data-action="plugin-pick:'+f.key+'" aria-label="'+name+'">'+
        (value && validFieldValue(f,value)?f.type==='image'?'<img alt="" src="'+esc(thumbnail(value))+'">':icon('box',15)+esc(value.slice(9)):
          icon(f.type==='image'?'image':'box',15)+name)+'</button>'+
        (value?'<button type="button" data-action="plugin-clear:'+f.key+'">'+esc(bt('Remove {item}',{item:f.label}))+'</button>':'')+'</div>'
    }
    const control=pluginControl(f,pluginValue(current,f,device),esc)
    if(!responsive) return control
    const reset='<button class="reset-control" data-action="reset-control:'+f.key+'" aria-label="'+esc(bt('Reset {name}',{name:f.label}))+'" '+
      (layer?.values?.[f.key]===undefined?'hidden':'')+'>'+bt('Reset')+'</button>'
    return '<div class="plugin-style">'+control+reset+'</div>'
  }).join('')
  return group(responsive?'Block styles':'Block fields',controls)
}
const classHint='Separate names with spaces. Your theme supplies styles for classes like feature-card or tw:font-bold.'
function renderRight(keep=false) {
  const old = right.scrollTop
  const action=keep && right.querySelector<HTMLElement>('button[data-action]:focus')?.dataset.action
  if (picked.size>1) {
    right.innerHTML=selectionPanel(layerState(),{label,symbol,icon,btn})
    right.scrollTop=keep?old:0
    return
  }
  const owner=designOwner(selected)
  if (owner) tab='Content'
  const b = tab==='Style' && selected ? displayStyle(selected) : selected
  if (!b) {
    right.innerHTML = '<div class="panel-head"><strong>'+bt('Page')+'</strong></div><div class="stack">'+
      (inserter.emptyPage()?'<button class="secondary" data-action="page-options:'+page.id+'">'+icon('settings',16)+bt('Page settings')+'</button>'+
        (canAdmin?'<button class="secondary" data-action="go:design">'+icon('palette',16)+bt('Themes and global styles')+'</button>':''):
        '<p>'+bt('Select an element to edit its style and content.')+'</p>'+primary('panel:Insert','Insert element'))+'</div>'
    return
  }
  const container = b.type === 'section'
  const title=icon(symbol(b),18)+'<span class="truncate">'+esc(label(b))+'</span>'
  const transform=transformTargets(layerState()).length>0
  let html = (owner?'<div class="design-mode"><strong>'+icon('lock-keyhole',14)+bt('Content only')+'</strong>'+
    (owner===b?'<button type="button" data-action="design">'+bt('Edit design')+'</button>':
      '<button type="button" data-action="design-root">'+bt('View section')+'</button>')+'</div>':
    '<div class="tabs">'+['Style','Content','Settings'].map(t=>`<button data-action="tab:${t}" aria-pressed="${tab===t}" class="${tab===t?'active':''}">${bt(t)}</button>`).join('')+'</div>') +
    '<div class="inspector-name">'+(transform?
      '<button data-action="transform" aria-haspopup="menu" aria-label="'+bt('Transform to')+'" title="'+bt('Transform to')+'">'+
      title+icon('chevron-down',14)+'</button>':title)+btn('options','ellipsis','Layer actions','',18)+'</div>'
  html+=patterns.indicator(!!owner)
  if (b.bindings && tab!=='Content') html+='<button class="binding-jump" data-action="bindings">'+icon('link',14)+bt('Edit dynamic content')+'</button>'
  if (tab === 'Style') {
    html+=breakpointNote()+pluginControls(true)
    const parent=find(b.id)?.parent
    const parentStyle=parent?.type==='section' && !('slug' in parent)?deviceStyle(parent,device):undefined
    if (parentStyle?.layoutMode==='grid') {
      html+=group('Grid cell',field('Column span',trackSelect('gridSpan','Column span',b.gridSpan,gridColumns(parentStyle,device)))+
        field('Row span',trackSelect('gridRowSpan','Row span',b.gridRowSpan)))
    }
    if (container) {
      const mode=layoutMode(b),grid=mode==='grid',row=mode==='row'
      const axis = row || grid?'vertical':'horizontal', main = row || grid?'horizontal':'vertical'
      const separateGaps=grid || (row && b.wrap)
      html += group('Layout',
        layoutPicker(b,icon)+
        (grid?field('Columns',trackSelect('gridColumns','Grid columns',gridColumns(b,device)))+presetPicker(b,device):'')+
        (row?field('Wrap', '<input type="checkbox" aria-label="Wrap to next line" data-prop="wrap" '+(b.wrap?'checked':'')+'>'):'')+
        field('Align',segments('align',b.align||'start',[
          ['start','align-'+axis+'-justify-start','Align start'],['center','align-'+axis+'-justify-center','Align center'],
          ['end','align-'+axis+'-justify-end','Align end'],['stretch','stretch-'+axis,'Stretch']])) +
        field('Justify',segments('justify',grid?(['start','center','end'].includes(b.justify || '') && b.justify?b.justify:'stretch'):
          (['center','end','space-between'].includes(b.justify || '') && b.justify?b.justify:'start'),[
          ['start','align-'+main+'-justify-start','Justify start'],['center','align-'+main+'-justify-center','Justify center'],
          ['end','align-'+main+'-justify-end','Justify end'],grid?['stretch','stretch-horizontal','Stretch across cell']:['space-between','align-'+main+'-space-between','Space between']])) +
        (separateGaps?field('Column gap',num('gap',b.gap,'px',2000,0,1,bt('Column gap')))+field('Row gap',num('rowGap',b.rowGap??b.gap,'px',500)):
          field('Gap',!row && b.rowGap!=null?num('rowGap',b.rowGap,'px',500,0,1,bt('Gap')):num('gap',b.gap)))+
        field('Content width',num('contentWidth',b.contentWidth,'px',4000)))
      if (parent===page && !(isTemplate(page) && page.slug==='query-card')) {
        html+=group('Position','<label class="field"><span>'+bt('Stick to top')+'</span>'+
          '<input type="checkbox" data-prop="stickToTop" '+(b.stickToTop?'checked':'')+'></label>'+
          (b.stickToTop?field('Top offset',num('stickyOffset',b.stickyOffset??0,'px',500,0,1,bt('Top offset')))+
            '<span class="sub">'+bt('Scroll in Preview to check the position.')+'</span>':''))
      }
    }
    if (b.text !== undefined || ['footnotes','posts','post-title','post-excerpt','custom-field','site-tagline','site-title','post-meta','tabs','accordion','table','playlist','math','icon','social-icons','custom-html','classic','shortcode','query-results','archive-description','query-count','word-count','date','post-date','post-type-label','post-author','post-link','term-list','entry-terms','reading-time','author-profile','breadcrumbs','feed-link','account-link','latest-comments','post-comments-count','post-comments-link','comments'].includes(b.type)) {
      html += group('Typography',
        field('Font','<select data-prop="font" aria-label="'+bt('Font family')+'"><option value="">'+bt('Theme')+'</option>'+[...['Inter','Georgia','Arial','Verdana','monospace'].map(name=>[name,name]),...fontChoices(fonts)].map(([value,name])=>'<option value="'+esc(value)+'" '+(b.font===value?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select>') +
        field('Size',num('size',b.size,'px',300)) +
        field('Line height',num('leading',b.leading,'%',400)) +
        field('Tracking',num('tracking',b.tracking,'px',30,-10,.1)) +
        field('Weight','<select data-prop="weight" aria-label="'+bt('Font weight')+'">'+[300,400,500,600,700,800].map((v,i)=>`<option value="${v}" ${(b.weight || (b.type==='paragraph'?400:500))===v?'selected':''}>${bt(['Light','Regular','Medium','Semibold','Bold','Extra bold'][i])}</option>`).join('')+'</select>') +
        field('Align',segments('textAlign',b.textAlign||'left',[['left','align-left','Left'],['center','align-center','Center'],['right','align-right','Right']])) +
        field('Color',swatch('color',b.color || '#161714')))
      if(['heading','paragraph','post-title','post-excerpt','site-title','site-tagline'].includes(b.type)) {
        html+=group('Text effects',styleSelect('textFill','Text fill',b.textFill||'solid',['solid','linear','radial'])+
          (['linear','radial'].includes(b.textFill || '')?field('From',swatch('fillStart',b.fillStart||'#265cf6'))+
            field('To',swatch('fillEnd',b.fillEnd||'#bf55c9'))+(b.textFill==='linear'?field('Angle',num('fillAngle',b.fillAngle??105,'°',360)):''):'')+
          styleSelect('textShadow','Text shadow',b.textShadow||'none',['none','light','strong','glow']))
      }
    }
    html += group('Size',field('Width',num('width',b.width??(container||b.src?100:null),'%',100,1)) +
      field('Max width',num('maxWidth',b.maxWidth,'px',4000))+
      (container?field('Full height','<input type="checkbox" data-prop="fullHeight" aria-label="'+bt('Full height')+'" '+(b.fullHeight?'checked':'')+'>')+
        (b.fullHeight?'':field('Min height',num('minHeight',b.minHeight))):'')+
      styleSelect('selfAlign','Align self',b.selfAlign || 'auto',['auto','start','center','end','stretch']))
    html+=group('Spacing',sides(b,'padding','Padding')+sides(b,'margin','Margin',-500))
    html+=group('Border & shadow',
      field('Radius',num('radius',b.radius))+
      styleSelect('borderStyle','Border',b.borderStyle || 'none',['none','solid','dashed','dotted','double'])+
      sides(b,'borderWidth','Border width',0,50)+field('Color',swatch('borderColor',b.borderColor || '#161714'))+
      styleSelect('shadow','Shadow',b.shadow || 'none',['none','soft','medium','deep']))
    if (b.type==='image') html += group(b.bindings?.src?'Fallback image':'Image',focalEditor(b,{mediaURL,escape:esc})+photoControls(b,{field,escape:esc,site})+textInput('alt',b.bindings?.alt?'Fallback alt text':'Alternative text'))
    else if (b.src) html += group('Image',thumb(b.src)+textInput('alt','Alternative text'))
    const alternate=b.coverSource==='featured' || b.coverSource==='video'
    const entry=b.coverSource==='featured' && isTemplate(page)?sampleContext(site,page,example).page:page
    html += group('Background', (b.slides?.length || alternate ?
      focalEditor(b,{mediaURL,escape:esc,cover:coverImage(b,entry)}) + '<div class="line"><span class="sub">'+bt('Overlay')+'</span><input type="range" min="0" max="100" aria-label="'+bt('Overlay opacity')+'" data-prop="overlay" value="'+(b.overlay||0)+'"><span id="opacity">'+(b.overlay||0)+'%</span></div><button class="secondary" data-action="tab:Content">'+bt(alternate?'Edit cover media':'Edit slideshow')+'</button>' :
      (container ? '<button class="secondary" data-action="replace:0">'+icon('image',15)+bt('Add image')+'</button>' : ''))+
      field('Fill',swatch('bg',b.bg||'#ffffff'))+gradientControls(b)+(container?field('Text',swatch('color',b.color||'#161714')):''))
    if (canAdmin && styleGroup(b.type)) html+='<div class="stack"><button class="secondary" data-action="apply-globally">'+icon('globe',15)+bt('Apply globally')+'</button></div>'
  } else if (tab === 'Content') {
    const before=html.length
    if (!owner) html+=bindingInspector(site,page,b,example,{group,escape:esc,icon,mediaURL,safeURL})
    html+=pluginControls(false,!!owner)
    if (owner && isList(b)) html+=group('List',listContentFields(b,esc))
    else if (b.text!==undefined) html += group('Text',textInput('text',b.bindings?.text?'Fallback text':'Content',true))
    if (!owner && ['heading','post-title'].includes(b.type)) html+=group('Structure',field('Heading level','<select data-prop="level" aria-label="'+bt('Heading level')+'">'+
      [1,2,3,4,5,6].map(n=>'<option value="'+n+'" '+((b.level||2)===n?'selected':'')+'>H'+n+'</option>').join('')+'</select>'))
    if ('url' in b && b.type!=='icon') html+=group('Link',textInput('url',b.bindings?.url?'Fallback destination':'Destination')+
      field('New tab','<input type="checkbox" aria-label="'+bt('Open in new tab')+'" data-prop="external" '+(b.external?'checked':'')+'>')+
      (owner?'':field('Show arrow','<input type="checkbox" aria-label="'+bt('Show arrow')+'" data-prop="arrow" '+(b.arrow?'checked':'')+'>')))
    if (b.src) html+=group(b.bindings?.src?'Fallback image':'Image',thumb(b.src)+textInput('alt',b.bindings?.alt?'Fallback alt text':'Alternative text'))
    if (container) html+=coverControls(b,!!owner)
    if (b.children && !currentMenu(site,b)) {
      const rows=b.children.filter(child=>!owner || !['separator','spacer'].includes(child.type)).map(child=>
        '<button class="entry" data-action="select:'+child.id+'">'+icon(symbol(child),15)+'<span class="truncate">'+
        esc(owner && !child.name && child.text?.trim().slice(0,100) || label(child))+'</span>'+icon('chevron-right',14)+'</button>').join('')
      if (!owner || rows) html+=group('Elements',rows+(owner?'':primary('panel:Insert','Insert element')))
    }
    html+=blockInspector(b,{group,field,icon,escape:esc,mediaURL,site,contentOnly:!!owner})
    if (!owner || !isTemplate(page) && ['post-title','post-excerpt','featured-image'].includes(b.type)) html+=dynamicInspector(b)
    if (owner && html.length===before) html+='<p class="stack sub">'+bt('No editable content in this layer.')+'</p>'
  } else {
    html += group('Layer',textInput('name','Layer name')+textInput('anchor','Anchor ID')+
      '<label>'+bt('Additional CSS classes')+'<textarea data-prop="cssClass" rows="3" spellcheck="false" autocapitalize="off" aria-describedby="class-help">'+esc(b.cssClass)+'</textarea></label>'+
      '<small class="sub" id="class-help" aria-live="polite">'+bt(classHint)+'</small>'+
      field('Hidden','<input aria-label="'+bt('Hidden')+'" type="checkbox" data-prop="hidden" '+(b.hidden?'checked':'')+'>'))+
      (container?group('Content only','<p class="sub">'+bt('Keep the layout and styles in place while editing content.')+'</p>'+
        '<button type="button" class="secondary" data-action="design">'+icon('lock-keyhole',15)+bt('Protect design')+'</button>'):'')+
      group('Actions',layerActions())
  }
  right.innerHTML = html
  if(b.type==='plugin-PlinthForms') formConditions(right)
  if(tab==='Style') showGradient(b)
  const url=right.querySelector<HTMLInputElement>('[data-prop="url"]')
  if (url) {
    linkSearch(url,site,()=>updateField(url))
    url.addEventListener('input',e=>{
      if (url.value && url.value!=='#' && safeURL(url.value)==='#') e.stopPropagation()
    })
    url.addEventListener('blur',()=>{url.value=b.url || ''})
  }
  right.scrollTop = keep ? old : 0
  let linkIndex=0
  for(const input of right.querySelectorAll<HTMLInputElement>('.ext-rows .ext-url input')) {
    input.dataset.links='plugin-links-'+linkIndex++
    linkSearch(input,site,()=>input.dispatchEvent(new Event('input',{bubbles:true})))
  }
  if (action) right.querySelector<HTMLElement>('[data-action="'+CSS.escape(action)+'"]')?.focus({preventScroll:true})
}
function layerActions() {
  const unwrap=selected?.type==='section' && !layerIssue('unwrap',layerState())?
    '<button class="secondary" data-action="unwrap">'+icon('ungroup',16)+bt('Ungroup')+'</button>':''
  return '<div class="line-between">'+btn('up','arrow-up','Move up')+btn('down','arrow-down','Move down')+btn('duplicate','copy','Duplicate layer')+btn('remove','trash-2','Delete layer','danger')+'</div>'+unwrap
}
function deviceTarget(item:Block):BlockStyle {
  if (device==='Desktop') return item
  return item[deviceKey()] ??= {}
}
function cleanOverride(target:BlockStyle) {
  if (!selected || target===selected) return
  const empty=!Object.keys(target).length
  if (empty) delete selected[deviceKey()]
  const reset=right.querySelector<HTMLElement>('[data-action="reset-device"]')
  if (reset) reset.hidden=empty
}
function updateField(input:Control) {
  const key = input.dataset.prop
  if(!selected || !key) return
  let value:string|number|boolean|null = input.value
  if(key==='customDate') {
    input.setCustomValidity('')
    if(!value || !input.validity.valid) return
    try { value=utcDate(value,site.settings?.timezone || 'UTC') }
    catch(error) {
      input.setCustomValidity(error instanceof Error?error.message:bt('Choose a date'))
      input.reportValidity()
      return
    }
  }
  if(key==='cssClass') {
    const error=validClasses(value)?'':bt('Classes not applied. Use supported names up to 64 characters each, 255 in total.')
    input.setCustomValidity(error)
    input.setAttribute('aria-invalid',String(!!error))
    const help=required(right,'#class-help')
    const message=error || bt(classHint)
    if(help.textContent!==message) help.textContent=message
    if(error) return
    value=value.trim().replace(/\s+/g,' ')
  }
  if (input instanceof HTMLInputElement && (input.type==='number' || input.type==='range')) {
    if (value==='') value = null
    else value = Math.min(Number(input.max),Math.max(Number(input.min),Number(value)))
  }
  if (input instanceof HTMLInputElement && input.type==='checkbox') value = input.checked
  if (['gridColumns','gridSpan','gridRowSpan'].includes(key)) value=value===''?null:Number(value)
  if (['weight','level'].includes(key)) value=Number(value)
  remember(selected.id+device+key)
  const target=key==='alt' || tab!=='Style'?selected:deviceTarget(selected)
  const side=key.match(/^(padding|margin|borderWidth)([0-3])$/)
  if (side) {
    const prop=side[1]
    if(prop!=='padding' && prop!=='margin' && prop!=='borderWidth') return
    target[prop] ??= [...(displayStyle(selected)[prop] || [0,0,0,0])]
    target[prop][+side[2]] = Number(value || 0)
    if (linked.has(prop)) {
      target[prop].fill(Number(value || 0))
      input.closest('.pad')?.querySelectorAll('input').forEach(el=>el.value=String(value ?? ''))
    }
    const style=right.querySelector<HTMLSelectElement>('[data-prop=borderStyle]')
    if (prop==='borderWidth' && value && style?.value==='none') {
      target.borderStyle='solid'
      style.value='solid'
    }
  } else if (key==='borderStyle') {
    target.borderStyle=input.value
    if (value!=='none' && !displayStyle(selected).borderWidth?.some(Boolean)) target.borderWidth=[1,1,1,1]
  } else if(key==='text') updateText(selected,input.value)
  else setInspectorValue(target,key,value)
  if(selected.type==='posts' && (key==='postType' || key==='taxonomy')) {
    delete selected.term
    if(key==='postType') {
      delete selected.taxonomy
      const filter=selected.visitorFilter
      if(filter && !['categories','tags','search'].includes(filter) && !attached(site,selected.postType||'post').some(t=>t.slug===filter)) selected.visitorFilter='search'
    }
    renderRight(true)
  }
  if (key==='gridColumns') {
    if (value===null) delete target.gridPattern
    else target.gridPattern='equal'
  }
  if (key==='gap' && deviceStyle(selected,device).rowGap==null) {
    const linkedGap=right.querySelector<HTMLInputElement>('[data-prop=rowGap]')
    if (linkedGap) linkedGap.value=input.value
  }
  cleanOverride(target)
  if (input.type==='color' && isColor(key)) {
    delete target[`${key}Ref`]
    if(input.nextElementSibling) input.nextElementSibling.textContent = input.value
  }
  if (key==='textFill') renderRight(true)
  if (key==='bgFill' || key==='stickToTop' || key==='coverSource' || key==='fullHeight') {
    renderRight(true)
    right.querySelector<HTMLElement>('[data-prop='+key+']')?.focus({preventScroll:true})
  } else if(gradientKeys.some(field=>field===key)) showGradient(deviceStyle(selected,device))
  if (key==='overlay') $('#opacity').textContent = value+'%'
  changed(false)
  renderCanvas()
  if (['hidden','name','menuId'].includes(key)) renderLeft()
  if(['menuId','cardId','pager','borderStyle','gridColumns','gridSpan','gridRowSpan','wrap'].includes(key)) renderRight(true)
}
function rowInput(input:Control) {
  const details=input.closest('details[data-ext-row]')
  const key=input.closest<HTMLElement>('[data-ext-rows]')?.dataset.extRows
  if(!key || !selected || !(details instanceof HTMLDetailsElement)) return
  const field=plugins[selected.type.slice(7)]?.fields?.find(f=>f.key===key)
  if(field?.type!=='rows') return
  const column=field.columns.find(c=>c.key===input.dataset.ext)
  if(!column) return
  const index=Number(details.dataset.extRow)
  const rows=pluginRows(field,pluginValue(selected,field,device))
  if(rows?.[index]) return {key,field,column,rows,index,details}
}
function placePoint(event:MouseEvent|KeyboardEvent) {
  if(!selected || !(event.target instanceof Element)) return
  const button=event.target.closest<HTMLButtonElement>('.ext-point')
  const input=button?.closest('details')?.querySelector<HTMLInputElement>('input[data-ext]')
  if(!button || !input) return
  const row=rowInput(input),picker=row?.field.pointPicker
  if(!row || !picker) return
  const item=row.rows[row.index]
  let x=Number(item[picker.x]),y=Number(item[picker.y])
  if(event instanceof KeyboardEvent) {
    if(!['ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].includes(event.key)) return
    event.preventDefault()
    event.stopPropagation()
    x+=Number(event.key==='ArrowRight')-Number(event.key==='ArrowLeft')
    y+=Number(event.key==='ArrowDown')-Number(event.key==='ArrowUp')
  } else {
    if(!event.detail) return
    const rect=button.getBoundingClientRect()
    x=100*(event.clientX-rect.left)/rect.width
    y=100*(event.clientY-rect.top)/rect.height
  }
  const percentage=(n:number)=>String(Math.min(100,Math.max(0,Math.round(n*10)/10)))
  item[picker.x]=percentage(x)
  item[picker.y]=percentage(y)
  const result=JSON.stringify(row.rows)
  if(!validFieldValue(row.field,result)) return toast(bt('Shorten this group of fields. Previous value kept.'))
  remember(selected.id+':point:'+row.key+':'+row.index)
  selected.values??={}
  selected.values[row.key]=result
  for(const key of [picker.x,picker.y]) row.details.querySelector<HTMLInputElement>('[data-ext="'+key+'"]')!.value=item[key]
  const marker=button.querySelector('i')!
  marker.style.left=item[picker.x]+'%'
  marker.style.top=item[picker.y]+'%'
  renderCanvas()
  changed(false)
}
right.addEventListener('click',placePoint)
right.addEventListener('keydown',placePoint)
right.addEventListener('input',e=>{
  if (!selected || !isControl(e.target)) return
  if (e.target.hasAttribute('data-list-row')) {
    const index=Number(e.target.dataset.listRow)
    remember(selected.id+'row'+index)
    updateListContent(selected,index,e.target.value)
    changed(false)
    renderCanvas()
    return
  }
  if(e.target.dataset.prop) updateField(e.target)
  const key=e.target.dataset.ext
  if(key && selected?.type.startsWith('plugin-')) {
    const value=e.target instanceof HTMLInputElement && e.target.type==='checkbox'?String(e.target.checked):e.target.value
    const row=rowInput(e.target)
    if(row) {
      if(!validFieldValue(row.column,value)) return
      const item=row.rows[row.index]
      const previous=item[key]
      item[key]=value
      const clearCondition=selected.type==='plugin-PlinthForms' && row.key==='questions' && key==='when' && !value
      if(clearCondition) item.equals=''
      const encoded=JSON.stringify(row.rows)
      if(encoded.length>30000) {
        e.target.value=previous
        return toast(bt('Shorten this group of fields. Previous value kept.'))
      }
      remember(selected.id+':plugin:'+row.key+':'+row.index+':'+key)
      selected.values??={}
      selected.values[row.key]=encoded
      row.details.querySelector('summary')!.textContent=rowTitle(row.field,item,row.index)
      if(clearCondition) row.details.querySelector<HTMLSelectElement>('[data-ext=equals]')!.value=''
      if(selected.type==='plugin-PlinthForms' && ['label','kind','choices','when','equals'].includes(key)) formConditions(right)
      const marker=row.details.querySelector<HTMLElement>('.ext-point i')
      if(marker && row.field.pointPicker) {
        marker.style.left=item[row.field.pointPicker.x]+'%'
        marker.style.top=item[row.field.pointPicker.y]+'%'
      }
      renderCanvas()
      changed(false)
      return
    }
    const f=plugins[selected.type.slice(7)]?.fields?.find(f=>f.key===key)
    if(!f || !validFieldValue(f,value)) return
    remember(selected.id+':plugin:'+key+(f.responsive?':'+device:''))
    const target=f.responsive?deviceTarget(selected):selected
    target.values??={}
    target.values[key]=value
    if(f.responsive) {
      right.querySelector<HTMLElement>('[data-action="reset-control:'+key+'"]')!.hidden=false
      cleanOverride(target)
    }
    if(plugins[selected.type.slice(7)].fields?.some(field=>field.visibleWhen?.key===key)) {
      renderRight(true)
      right.querySelector<HTMLElement>('[data-ext="'+key+'"]')?.focus({preventScroll:true})
    }
    renderCanvas()
    changed(false)
  }
})
right.addEventListener('change',e=>{
  if(!(e.target instanceof HTMLInputElement) || e.target.dataset.ext) return
  if (e.target.type==='number' && e.target.value) e.target.value=String(Math.min(+e.target.max,Math.max(+e.target.min,+e.target.value)))
  if (e.target.type==='color' && e.target.dataset.prop) renderRight(true)
})
right.addEventListener('focusout',e=>{
  if(e.target instanceof HTMLInputElement && e.target.dataset.prop==='customDate' && !e.target.validity.valid && selected?.type==='date') {
    e.target.value=localDate(selected.customDate,site.settings?.timezone || 'UTC')
    e.target.setCustomValidity('')
    toast(bt('Enter a valid date and time. Previous value kept.'))
    return
  }
  if(!(e.target instanceof HTMLInputElement) || !e.target.dataset.ext || e.target.type!=='number' || !selected) return
  const key=e.target.dataset.ext
  const row=rowInput(e.target)
  const f=row?.column || plugins[selected.type.slice(7)]?.fields?.find(f=>f.key===key)
  if(f && !validFieldValue(f,e.target.value)) {
    e.target.value=row?row.rows[row.index][key]:pluginValue(selected,f,device)
    toast(f.type==='decimal'?'Check the number. Previous value kept.':'Choose a number from '+e.target.min+' to '+e.target.max+' in steps of '+e.target.step+'.')
  }
})
left.addEventListener('input',e=>{
  if(!isControl(e.target)) return
  if(e.target.id==='layout-example') {example=e.target.value;renderCanvas();if(tab==='Content' || selected?.coverSource==='featured') renderRight(true);return}
  if (e.target.id==='search') {
    filter=e.target.value.toLowerCase()
    $('.tree').innerHTML=page.children.map(b=>tree(b)).join('')
    setTreeFocus(layerNode(selected?.id),false)
  }
  if (e.target instanceof HTMLInputElement && e.target.dataset.plugin) {
    const key=e.target.dataset.plugin
    remember()
    if(e.target.checked) site.plugins.push(key)
    else site.plugins=site.plugins.filter(k=>k!==key)
    changed()
  }
})
$('#views').addEventListener('change',e=>{ if(e.target instanceof HTMLSelectElement && e.target.id==='zoom') {zoom=Number(e.target.value);resize()} })

function openDialog(title:string, html:string, submit?:(values:Record<string,string>,form:HTMLFormElement)=>unknown) {
  dialog.setAttribute('aria-labelledby','dialog-title')
  dialog.innerHTML = '<div class="dialog-head"><strong id="dialog-title">'+esc(title)+'</strong>'+btn('close','x','Close')+'</div>'+
    (submit?'<form>'+html+'<button class="primary">'+bt('Save')+'</button></form>':'<div class="dialog-body">'+html+'</div>')
  const form=dialog.querySelector('form')
  if (submit && form) form.onsubmit = event => {
    event.preventDefault()
    if (submit(formValues(form),form)!==false) dialog.close()
  }
  dialog.showModal()
}
async function editPage(type:string,existing?:Entry|null,template?:string) {
  const result=await entryDialog({site,user,authors,template},type,existing || undefined)
  if(!result) return
  remember()
  site=result.site
  page=site.pages.find(p=>p.id===result.id) || site.pages[0]
  selected=page.children[1]||page.children[0]
  tab='Style'
  panel='Layers'
  if(!existing) stage.scrollTop=0
  setLocation()
  changed()
}
function insert(item:Block, target=selected, after=afterSelection) {
  function permitted(block:Block):boolean {return validScope(page,block.type) && (!block.children || block.children.every(permitted))}
  if(!permitted(item)) return toast('This block belongs to another kind of template.')
  const owner=designOwner(target)
  if (owner && owner!==target) return designNotice()
  if (owner) after=true
  remember()
  if (!target) page.children.push(item)
  else if (!after && target.children && !currentMenu(site,target) && (!['section'].includes(item.type) || isGrid(target,device) || target.children.length===0)) {
    target.children.push(item)
    collapsed.delete(target.id)
  } else {
    const {parent,index}=find(target.id)!
    parent.children.splice(index+1,0,item)
  }
  finishInsertion(item)
}
function finishInsertion(item:Block) {
  afterSelection=false
  panel='Layers'
  tab='Style'
  selected=item
  changed()
  select(item,true)
}
async function chooseMedia(kind:MediaKind='image',index?:MediaTarget) {
  if(!canUpload) return toast('Ask an editor to add media.')
  const target=selected
  if (target && designOwner(target) && index===undefined && !['image','media-text'].includes(target.type)) return designNotice()
  const multiple=!!target && index===undefined && ['gallery','playlist'].includes(target.type)
  if(multiple && target) kind=target.type==='playlist'?'audio':'image'
  const item=await pickMedia(kind,{multiple})
  if (!item || selected!==target || !canUpload) return
  if (!applyBlockMedia(selected,item,index,remember)) {
    if (multiple || Array.isArray(item)) return
    if(selected?.type!=='section') return insert(block('image',{src:item.src,alt:item.alt,caption:item.caption}))
    if (kind==='video') {
      if (selected.coverSource!=='video' || item.kind!=='video' || !/^\/uploads\/[\w-]+\.(mp4|webm)$/.test(item.src)) return
      remember()
      selected.coverVideo=item.src
    } else {
      remember()
      selected.slides ??= []
      selected.slides[Math.min(typeof index==='number'?index:0,selected.slides.length)]=item.src
    }
  }
  panel='Layers'
  document.body.classList.remove('show-left')
  changed()
  if(multiple) right.querySelector<HTMLElement>('[data-block-action="addMedia"]')?.focus()
}
installBlocks({right,canvas,selected:()=>selected,getSite:()=>site,remember,changed,renderCanvas,renderRight,markSelection,chooseMedia})
installBindings({right,selected:()=>selected,remember,changed,openDialog})
document.addEventListener('paste',e=>{
  if(!(e.target instanceof HTMLElement) || preview || e.defaultPrevented || document.querySelector('dialog[open]') || e.target.closest('input,textarea,select')) return
  if (!e.target.isContentEditable && e.clipboardData?.files.length) return
  const text=e.clipboardData?.getData('text/plain')?.trim()
  if(!text || text.includes('\n')) return
  const source=embedSource(text,site,location.origin)
  if(!source) return
  const embed=block('embed',{source,title:'',caption:''})
  if(e.target.isContentEditable) {
    const paragraph=e.target.closest<HTMLElement>('.paragraph[data-id]')
    if(!paragraph || !selected || paragraph.dataset.id!==selected.id || isLocked(selected) || designOwner(selected) || e.target.textContent.trim()) return
    e.preventDefault()
    const {parent,index}=find(selected.id)!
    e.target.blur()
    remember()
    embed.id=selected.id
    parent.children[index]=embed
    finishInsertion(embed)
  } else {
    e.preventDefault()
    insert(embed)
  }
})
function clearPicks() {
  picked.clear()
  choosing=false
  pivot=undefined
}
function layerState(item=selected):LayerState {
  const parent=find(item?.id)?.parent || page
  const items=!item?[]:picked.has(item)?parent.children.filter(child=>picked.has(child)):[item]
  return {items,parent,chain:parents(item),page,canAdmin}
}
function commandIssue(action:string) {
  const state=layerState()
  return layerIssue(action,state,nestingTarget(action,state,site))
}
function pickLayer(item?:Block,range=false,fromTree=false) {
  if (!item) return
  const location=find(item.id)
  if(!location) return
  const {parent}=location
  const same=selected && parent.children.includes(selected)
  if (selected && !same && (choosing || picked.size>1)) return toast('Choose layers with the same parent.')
  const current=same && selected?(picked.size?[...picked]:[selected]):[]
  const next=pickSiblings(parent.children,current,item,same && (pivot || selected),range)
  if(!next) return
  picked=new Set(next.items)
  pivot=next.anchor
  selected=next.active
  afterSelection=false
  panel='Layers'
  parents(item).forEach(b=>collapsed.delete(b.id))
  if (fromTree) canvas.querySelector('[data-id="'+item.id+'"]')?.scrollIntoView({block:'nearest',inline:'nearest'})
  else document.body.classList.remove('show-left','show-right')
  renderLeft(fromTree?item.id:undefined)
  renderRight()
  markSelection()
  if (fromTree) {
    setTreeFocus(layerNode(item.id))
    $('#layer-status').textContent=bt('{count} layers selected',{count:picked.size})
  }
}
function mutateLayer(action:string,state?:LayerState,destination?:Destination,confirmed=false) {
  if (!selected && !state) return
  state ??= layerState()
  const nesting=action==='indent' || action==='outdent'
  if(nesting) destination=nestingTarget(action,state,site)
  const issue=layerIssue(action,state,destination)
  if (issue) return toast(esc(issue))
  if (action==='remove' && !confirmed && state.items.some(hasFootnotesBlock)) {
    openDialog('Remove Footnotes?','<p>References in the remaining text will stay in place. Insert Footnotes again to display their notes.</p>',()=>{
      if (state.page===page) mutateLayer(action,state,destination,true)
    })
    dialog.querySelector('.primary')!.textContent=bt('Remove')
    return
  }
  remember()
  const items=arrangeLayers(action,state,destination)
  if (confirmed && !hasFootnotesBlock(page)) page.footnotesHidden=true
  clearPicks()
  selected=nesting && selected && items.includes(selected)?selected:items[0]
  if (items.length>1) {
    picked=new Set(items)
    pivot=selected
  }
  if (selected) parents(selected).forEach(item=>collapsed.delete(item.id))
  if (action==='wrap') tab='Style'
  panel='Layers'
  afterSelection=false
  if(nesting) {
    preferences.reveal()
    search=false
    filter=''
    document.body.classList.remove('show-right')
    document.body.classList.add('show-left')
  }
  changed()
  if(nesting && destination?.target) {
    setTreeFocus(layerNode(selected?.id))
    announceLayer(bt(action==='indent'?'Moved into {name}':'Moved out of {name}',{name:label(destination.target)}))
  }
  if (['up','down','move'].includes(action)) announceLayer('Moved')
  selectedElement()?.scrollIntoView({block:'nearest',inline:'nearest'})
}
function transformSelection(type:string,level?:number) {
  if (preview || !selected) return
  const state=layerState()
  const blocks=transformBlocks(state,type,level)
  if (!blocks) return
  const writing=writingSelection(selected)
  const siblings=state.parent.children!
  remember(undefined,writing)
  siblings.splice(siblings.indexOf(state.items[0]),state.items.length,...blocks)
  clearPicks()
  selected=blocks[0]
  if (blocks.length>1) {
    picked=new Set(blocks)
    pivot=selected
  }
  afterSelection=false
  changed()
  const span=selectedElement()?.querySelector<HTMLElement>('.copy')
  if (writing && span && (type==='paragraph' || type==='heading')) beginWriting(span,selected,writing)
  else selectedElement()?.scrollIntoView({block:'nearest',inline:'nearest'})
}
async function act(command:string) {
  const [action,key,value]=command.split(':')
  if(['panel','inspector','bindings','rename','add-after'].includes(action)) preferences.reveal()
  switch(action) {
    case 'plugin-pick': case 'plugin-clear': {
      const target=selected
      if(!target?.type.startsWith('plugin-') || designOwner(target)) return
      const field=plugins[target.type.slice(7)]?.fields?.find(f=>f.key===key)
      if(field?.type!=='image' && field?.type!=='model') return
      if(!canUpload) return toast('Ask an editor to add media.')
      const src=action==='plugin-clear'?'':(await pickMedia(field.type))?.src
      if(selected!==target || !canUpload || !validFieldValue(field,src)) return
      remember()
      target.values??={}
      target.values[key]=src
      changed(false)
      renderCanvas()
      renderRight(true)
      right.querySelector<HTMLElement>('[data-action="plugin-pick:'+key+'"]')?.focus({preventScroll:true})
      break
    }
    case 'plugin-add': case 'plugin-up': case 'plugin-down': case 'plugin-remove': {
      if(!selected?.type.startsWith('plugin-') || designOwner(selected)) return
      const field=plugins[selected.type.slice(7)]?.fields?.find(f=>f.key===key)
      if(field?.type!=='rows') return
      const rows=pluginRows(field,pluginValue(selected,field,device))
      if(!rows) return
      const index=moveRow(field,rows,action,Number(value))
      const result=JSON.stringify(rows)
      if(index===undefined) return
      if(result.length>30000) return toast(bt('Shorten this group of fields. Previous value kept.'))
      if(!validFieldValue(field,result)) return
      remember()
      selected.values??={}
      selected.values[key]=result
      changed(false)
      renderCanvas()
      renderRight(true)
      const group=right.querySelector<HTMLElement>('[data-ext-rows="'+key+'"]')!
      for(const row of group.querySelectorAll('details')) row.open=Number(row.dataset.extRow)===index || !!row.querySelector('[aria-invalid=true]')
      const focus=index<0?'button:last-child':'[data-ext-row="'+index+'"] '+(action==='plugin-add'?'[data-ext]':'summary')
      group.querySelector<HTMLElement>(focus)?.focus()
      break
    }
    case 'close': dialog.close(); break
    case 'preferences': dialog.close();preferences.open(key);break
    case 'code-editor': {
      dialog.close()
      if (preview || document.querySelector('dialog[open]')) return
      const id=page.id
      if (change!==saved) await save()
      if (change!==saved) return toast(bt('Wait for the draft to save before editing code.'))
      const {codeEditor}=await import('./code-editor.ts')
      if (preview || page.id!==id || change!==saved || document.querySelector('dialog[open]')) return
      const opened=page,revision=version,baseline=change
      codeEditor({page,version,selected,label,icon,apply(blocks) {
        if (page!==opened || version!==revision || baseline!==change) {
          throw Error(bt('The draft changed. Copy your edits and reopen the code editor.'))
        }
        remember()
        const id=selected?.id
        page.children=blocks
        clearPicks()
        selected=find(id)?.item || blocks[0]
        parents(selected).forEach(b=>collapsed.delete(b.id))
        afterSelection=false
        changed()
        selectedElement()?.scrollIntoView({block:'nearest',inline:'nearest'})
      }})
      break
    }
    case 'accessibility':
      dialog.close()
      await tools.review(({id,group,field})=>{
        preferences.reveal()
        if (!id) {
          document.body.classList.remove('show-left')
          showPanel('Insert')
          return
        }
        const item=find(id)?.item
        if (!item) return
        tab=group==='Typography'?'Style':'Content'
        closedGroups.delete(group)
        select(item,true)
        document.body.classList.add('show-right')
        const control=right.querySelector<HTMLElement>(field) || right.querySelector<HTMLElement>('.tabs .active,.design-mode button')
        control?.focus()
      })
      break
    case 'spotlight':case 'distraction-free':preferences.toggle(action);break
    case 'go':
      dialog.close()
      if(change!==saved) await save()
      if(change===saved) location.href='/admin/'+key
      break
    case 'site':
      openDialog(site.name,'<button class="secondary" data-action="go:dashboard">'+icon('layout-dashboard')+bt('Dashboard')+'</button>'+
        (isTemplate(page)?'<button class="secondary" data-action="go:templates">'+bt('Site templates')+'</button>':'<button class="secondary" data-action="page-options:'+page.id+'">'+icon('sliders-horizontal')+bt('Page settings')+'</button>')+
        (canAdmin?'<button class="secondary" data-action="go:settings">'+icon('settings')+bt('Site settings')+'</button>':'')+
        (preview?'':'<button class="secondary" data-action="code-editor">'+icon('code-xml')+bt('Code editor')+'</button>')+
        (preview?'':'<button class="secondary" data-action="accessibility">'+icon('accessibility')+bt('Accessibility review')+'</button>')+
        '<button class="secondary" data-action="preferences">'+icon('sliders-horizontal')+bt('Editor preferences')+'</button>'+
        '<button class="secondary" data-action="go:people">'+icon('user-round')+bt('My account')+'</button>'+
        (hasRelease?'<a href="/" target="_blank">'+bt('View published site')+' ↗</a>':''))
      break
    case 'revisions':
      revisionDialog(site,page,previous=>{
        const next=clone(site)
        if(isTemplate(page)) {
          remember()
          if(!next.templates || !isTemplate(previous)) throw Error('Template no longer available.')
          const index=next.templates.findIndex(t=>t.id===page.id)
          if(index<0) throw Error('Template no longer available.')
          next.templates[index]=previous
          site=next
          page=previous
          selected=page.children[0]
          changed()
          toast('Template restored to draft')
          return
        }
        const index=next.pages.findIndex(p=>p.id===page.id)
        next.pages[index]=previous
        const url=permalink(next,previous)
        if(next.pages.some(p=>p.id!==page.id && permalink(next,p)===url)) throw Error('That URL is already in use.')
        relink(next,site)
        remember()
        site=next
        detachUnmatched(site)
        page=previous
        selected=page.children[0]
        changed()
        toast('Earlier revision restored to draft')
      })
      break
    case 'help':tools.help();break
    case 'apply-globally':tools.defaults(fontChoices(fonts));break
    case 'preview':
      clearPicks()
      previewPart=1
      preview=!preview
      if(!preview && location.hash) setLocation()
      document.body.classList.toggle('preview',preview)
      document.body.classList.remove('show-left','show-right')
      render()
      if(preview && change!==saved) await save()
      break
    case 'preview-tab': {
      if(!preview || change!==saved) break
      const query=new URLSearchParams({entry:page.id,part:String(previewPart)})
      if(isTemplate(page) && example) query.set('example',example)
      window.open('/admin/preview?'+query,'_blank','noopener,noreferrer')
      break
    }
    case 'publish': {
      if(!canUpload) {
        remember()
        page.pending=true
        page.draft=true
        changed()
        await save()
        if(saved===change) toast(bt('Submitted for review'))
        break
      }
      const template=isTemplate(page)?page:undefined
      let body=''
      if(template) {
        const issue=missingSlot(template)
        if(template.enabled&&issue) return toast(esc(issue))
      } else {
        const scheduled=pageStatus(page)==='Scheduled' || (page.publishAt && Date.parse(page.publishAt)>Date.now())
        const verb=scheduled?'Schedule':page.type==='post'?'Publish post':'Publish page'
        body='<strong>'+esc(page.title)+'</strong><p>'+esc(permalink(site,page))+'</p>'
        if(hasRelease) body+=primary('publish-one',verb,'arrow-up-right')
        else body+='<p>'+bt('Publish the site once to make individual publishing available.')+'</p>'
        if(canReview && !hasRelease && page.draft) body+='<button class="secondary" data-action="include">'+bt('Mark this entry ready')+'</button>'
      }
      if(canReview) body+=reviewPlaceholder()+'<button type="button" class="primary" data-publish-site aria-disabled="true">'+icon('globe',16)+esc(bt('Publish site'))+'</button>'
      if(!template) body+='<button class="secondary" data-action="page-options:'+page.id+'">'+bt('Publishing options')+'</button>'
      openDialog(bt(template?'Publish site':'Publish'),body)
      if(!canReview) break
      const confirm=dialog.querySelector<HTMLButtonElement>('[data-publish-site]')!
      await waitForSaves()
      if(!dialog.open || !confirm.isConnected) break
      if(change!==saved) await save()
      if(!dialog.open || !confirm.isConnected) break
      if(change!==saved) {
        dialog.querySelector('.publication-review p')!.textContent=bt('Save the draft before reviewing the site.')
        break
      }
      const approval=await reviewPublication(dialog,version,user.id)
      if(!approval) break
      confirm.removeAttribute('aria-disabled')
      confirm.onclick=()=>{
        if(!dialog.open || !confirm.isConnected) return
        if(change!==saved || approval.version!==version || Date.parse(approval.expiresAt)<=Date.now()) {
          confirm.disabled=true
          dialog.querySelector('.publication-review p')!.textContent=bt('This review is out of date. Close it and review the site again.')
          return
        }
        dialog.close()
        save(true,undefined,approval)
      }
      break
    }
    case 'include': dialog.close();remember();page.draft=false;page.pending=false;changed();return act('publish')
    case 'publish-one': {
      if(canReview) {
        const button=dialog.querySelector<HTMLButtonElement>('[data-action="publish-one"]')
        if(!button || button.disabled) break
        button.disabled=true
        try {
          await waitForSaves()
          if(!dialog.open || !button.isConnected) break
          if(change!==saved) await save()
          if(change!==saved) throw Error(bt('Save the draft before reviewing the site.'))
          const snapshot=version
          const warnings=await entryWarnings(snapshot,user.id,{...page,draft:false,pending:false})
          if(!dialog.open || !button.isConnected) break
          if(snapshot!==version || change!==saved) throw Error(bt('This review is out of date. Close it and review the site again.'))
          if(warnings && button.dataset.review!==String(snapshot)) {
            const body=dialog.querySelector('.dialog-body')!
            body.innerHTML='<div class="publication-review">'+warnings+'</div>'
            button.dataset.review=String(snapshot)
            body.append(button)
            const title=body.querySelector('h3')!
            title.tabIndex=-1
            title.focus()
            break
          }
        } catch(err) {
          if(dialog.open && button.isConnected) {
            const status=dialog.querySelector('.publication-review p') || dialog.querySelector('.dialog-body')!.appendChild(document.createElement('p'))
            status.setAttribute('role','alert')
            status.textContent=errorMessage(err)
          }
          break
        } finally {button.disabled=false}
      }
      dialog.close()
      if(page.draft || page.pending) {
        remember()
        page.draft=false
        page.pending=false
        changed()
      }
      await save(true,page.id)
      break
    }
    case 'undo': historyStep(undo,redo);break
    case 'redo': historyStep(redo,undo);break
    case 'device':
      device=key
      customWidth=0
      renderTop();resize();renderRight()
      $('#views .active').focus({preventScroll:true})
      break
    case 'focus-layers':focusLayers();break
    case 'panel':
      afterSelection=false
      if(key==='Media') return chooseMedia()
      showPanel(key)
      break
    case 'inspector':
      document.body.classList.remove('show-left')
      document.body.classList.toggle('show-right')
      break
    case 'back': {
      const previous=panel
      panel='Layers'
      renderLeft()
      document.body.classList.remove('show-left')
      document.querySelector<HTMLElement>('#rail [data-action="panel:'+previous+'"]')?.focus()
      break
    }
    case 'search': filter='';search=!search;renderLeft();document.querySelector<HTMLInputElement>('#search')?.focus();break
    case 'collapse':
      if (collapsed.size) collapsed.clear()
      else page.children.forEach(child=>collapsed.add(child.id))
      renderLeft()
      break
    case 'toggle':
      if(collapsed.has(key)) collapsed.delete(key)
      else collapsed.add(key)
      renderLeft(key)
      break
    case 'select': {
      const fromPath=layerPath.contains(document.activeElement)
      const contentLink=right.querySelector('.design-mode') && right.contains(document.activeElement)
      select(find(key)?.item,true)
      if (fromPath) layerPath.querySelector<HTMLElement>('[aria-current]')?.focus({preventScroll:true})
      if (contentLink) {
        const input=right.querySelector<HTMLElement>('.group :is(input,textarea,.preview-image,.entry)') || right.querySelector<HTMLElement>('.design-mode button')
        input?.focus()
      }
      break
    }
    case 'choose-many':
      if (!choosing) {
        choosing=true
        if (!picked.size) selected=undefined
      } else clearPicks()
      renderLeft();renderRight();markSelection()
      break
    case 'unpick':pickLayer(find(key)?.item,false,true);break
    case 'end-selection':clearPicks();renderLeft();renderRight();markSelection();break
    case 'visibility': {
      const b=find(key)?.item
      if(!b) return
      if (parents(b).some(item=>item.contentOnly)) return designNotice()
      remember()
      b.hidden=!b.hidden
      changed()
      break
    }
    case 'tab':
      tab=key
      renderRight()
      right.querySelector<HTMLElement>('.tabs .active')?.focus({preventScroll:true})
      break
    case 'design-root': {
      const root=designOwner(selected)
      if (!root) return
      preferences.reveal()
      select(root,true)
      document.body.classList.add('show-right')
      right.querySelector<HTMLElement>('[data-action=design]')?.focus()
      break
    }
    case 'design': {
      if (selected?.type!=='section' || picked.size>1 || parents(selected).some(item=>item.contentOnly)) return
      preferences.reveal()
      remember()
      if (selected.contentOnly) delete selected.contentOnly
      else selected.contentOnly=true
      tab=selected.contentOnly?'Content':'Style'
      changed()
      document.body.classList.remove('show-left')
      document.body.classList.add('show-right')
      right.querySelector<HTMLElement>('.tabs .active,.design-mode button')?.focus()
      break
    }
    case 'bindings':
      tab='Content'
      closedGroups.delete('Dynamic content')
      document.body.classList.add('show-right')
      renderRight()
      right.querySelector<HTMLElement>('[data-binding]')?.focus()
      break
    case 'group':
      if (closedGroups.has(key)) closedGroups.delete(key)
      else closedGroups.add(key)
      renderRight(true)
      break
    case 'linked':
      if (linked.has(key)) linked.delete(key)
      else linked.add(key)
      renderRight(true)
      break
    case 'device-visibility': {
      if(!selected) break
      remember()
      if(device==='Desktop') {
        if(selected.hideDesktop) delete selected.hideDesktop
        else selected.hideDesktop=true
      } else {
        const target=deviceTarget(selected)
        if(target.hidden) delete target.hidden
        else target.hidden=true
        cleanOverride(target)
      }
      changed(false);renderCanvas();renderRight(true)
      break
    }
    case 'reset-control': {
      if(!selected) break
      const layer=device==='Desktop'?selected:selected[deviceKey()]
      if(layer?.values?.[key]===undefined) break
      remember()
      delete layer.values[key]
      if(!Object.keys(layer.values).length) delete layer.values
      cleanOverride(layer)
      changed(false);renderCanvas();renderRight(true)
      right.querySelector<HTMLElement>('[data-ext="'+key+'"]')?.focus({preventScroll:true})
      break
    }
    case 'reset-gradient': {
      if(!selected) break
      remember()
      const layer=deviceTarget(selected)
      for(const key of gradientKeys) delete layer[key]
      cleanOverride(layer)
      changed(false);renderCanvas();renderRight(true)
      right.querySelector<HTMLElement>('[data-prop=bgFill]')?.focus({preventScroll:true})
      break
    }
    case 'reset-device':
      if(!selected || device==='Desktop') break
      remember()
      delete selected[deviceKey()]
      changed(false);renderCanvas();renderRight(true)
      break
    case 'tracks':
      if(!selected) break
      remember()
      Object.assign(deviceTarget(selected),presetStyle(key))
      changed(false);renderCanvas();renderRight(true)
      break
    case 'swatch': {
      const color=paletteFor(site).find(c=>c.id===value)
      if(!color || !selected || !isColor(key)) break
      remember()
      const target=deviceTarget(selected)
      target[key]=color.value
      target[`${key}Ref`]=value
      changed(false);renderCanvas();renderRight(true)
      break
    }
    case 'set':
    case 'reset': {
      if(!selected) break
      remember()
      const target=deviceTarget(selected)
      if(action==='reset' && isColor(key)) {
        delete target[key]
        delete target[`${key}Ref`]
      } else if(action==='set') setInspectorValue(target,key,key==='row'?value==='true':value)
      cleanOverride(target)
      changed(false);renderCanvas();renderRight(true)
      if (key==='layoutMode') renderLeft()
      break
    }
    case 'commands':tools.palette();break
    case 'feed-sources': {
      const target=selected
      if(!canAdmin || target?.type!=='rss-reader') return
      const {manageFeeds}=await import('../content/feed-sources.ts')
      manageFeeds({sources:feedSources,dialog,openDialog,request,safeMode,onChange:(sources,id)=>{
        feedSources=sources
        if(id && find(target.id)?.item===target && target.feedId!==id) {
          remember()
          target.feedId=id
          changed()
        } else {renderCanvas();renderRight(true)}
      }})
      break
    }
    case 'classic': {
      const target=selected
      if (designOwner(target)) return designNotice()
      if(!target || !['classic','custom-html'].includes(target.type)) return
      const {classicEditor}=await import('./classic.ts')
      const html=await classicEditor(target,icon)
      if(html!==null && html!==target.html && find(target.id)?.item===target) {
        remember()
        target.html=html
        changed()
      }
      break
    }
    case 'convert-html': {
      const target=selected
      if (designOwner(target)) return designNotice()
      if(!target || !['classic','custom-html'].includes(target.type) || !tools.allow(target,'remove')) return
      const {blocks}=await request<{blocks:Block[]}>('blocks/convert',{html:target.html})
      if(!blocks.length) return toast('No supported content to convert.')
      if(find(target.id)?.item!==target) return toast('The block changed while converting. Try again.')
      const {parent,index}=find(target.id)!
      remember()
      parent.children.splice(index,1,...blocks)
      selected=blocks[0]
      changed()
      select(selected,true)
      toast('Converted to '+blocks.length+' blocks. Undo to restore the source.')
      break
    }
    case 'transform':
      if (key) transformSelection(key)
      else tools.menu(undefined,undefined,true)
      break
    case 'options':tools.menu();break
    case 'rename': dialog.close();tab='Settings';renderRight();break
    case 'wrap':case 'unwrap':case 'duplicate':case 'remove':case 'up':case 'down':case 'indent':case 'outdent': dialog.close();mutateLayer(action);break
    case 'add-after':afterSelection=true;showPanel('Insert');break
    case 'start-heading': {
      if (!inserter.emptyPage()?.heading) return
      const section=firstSection(site,page)
      remember()
      page.children.push(section)
      const heading=section.children[0]
      finishInsertion(heading)
      const span=selectedElement()?.querySelector<HTMLElement>('.copy')
      if (span) beginWriting(span,heading)
      break
    }
    case 'insert': inserter.insert(key);break
    case 'cover-video':
      if (selected?.type==='section' && selected.coverSource==='video' && (!designOwner(selected) || selected.coverVideo)) return chooseMedia('video',0)
      break
    case 'remove-cover-video':
      if (selected?.type==='section' && selected.coverSource==='video' && selected.coverVideo && !designOwner(selected)) {
        remember()
        delete selected.coverVideo
        changed()
      }
      break
    case 'replace': return chooseMedia('image',Number(key))
    case 'remove-image':
      if(selected?.slides) {remember();selected.slides.splice(Number(key),1);changed()}
      break
    case 'new':return editPage(key)
    case 'page-options': {
      dialog.close()
      const p=site.pages.find(p=>p.id===key)
      if(!p) return act('go:templates')
      return editPage(p.type,p)
    }
    case 'page':
      clearPicks()
      previewPart=1
      page=documentById(key) || page
      setLocation()
      selected=page.children[1]||page.children[0]
      stage.scrollTop=0
      panel='Layers';tab='Style'
      document.body.classList.remove('show-left')
      render()
      break
    case 'theme':remember();site.theme=key;changed();break
    case 'restore':case 'draft-copies': {
      if(!canAdmin) break
      const {openReleases}=await import('../content/revisions.ts')
      await waitForSaves()
      if(change!==saved) await save()
      if(change!==saved) return toast(bt('Save the draft before restoring a version or recovery copy.'))
      if(document.querySelector('dialog[open]')) break
      const reviewed=version,revision=change
      const source=action==='draft-copies'?'draft-copies':'releases'
      openReleases(site,reviewed,key,async(id,review)=>{
        await waitForSaves()
        if(reviewed!==version || revision!==change || change!==saved) throw Error('The draft changed. Reopen History and review it again.')
        const result=await request<{version:number,copyId:number}>(source+'/'+id+'/restore',{version,review})
        if(!Number.isSafeInteger(result?.copyId) || !(result.version>reviewed)) throw Error('Restore not confirmed. Reload and check the saved draft.')
        history.replaceState({restoredCopy:result.copyId,version:result.version},'','/admin')
        location.reload()
      },request,authors,source)
      break
    }
  }
}

const extendPick=(e:MouseEvent|KeyboardEvent)=>choosing || e.metaKey || e.ctrlKey || e.shiftKey
canvas.addEventListener('mousedown',e=>{
  if (!preview && extendPick(e) && e.target instanceof Element && !e.target.closest('input,textarea,select,[contenteditable]')) e.preventDefault()
})
canvas.addEventListener('dblclick',e=>{
  if (!preview && extendPick(e)) e.stopPropagation()
},true)
document.addEventListener('click',e=>{
  if(!(e.target instanceof Element)) return
  const control=e.target.closest<HTMLElement>('[data-action]')
  if (control?.dataset.node && extendPick(e)) {
    pickLayer(find(control.dataset.node)?.item,e.shiftKey,true)
    return
  }
  if (control?.matches('[data-action="options"]') && control.closest('.pick-tray')) {
    const box=control.getBoundingClientRect()
    return tools.menu(box.left,box.bottom)
  }
  if(control?.dataset.action) act(control.dataset.action).catch(err=>toast(esc(err.message)))
  if(e.target===dialog && !e.target.closest('form')) {
    const rect=dialog.getBoundingClientRect()
    if(e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom) dialog.close()
  }
})
function footnote(block:Block,end:number,range?:TextRange) {
  footnoteDialog(block,end,range,{page,find,openDialog,dialog,remember,changed,escape:esc,safeURL})
}
for (const event of ['click','keydown'] as const) canvas.addEventListener(event,e=>{
  if(!(e.target instanceof Element)) return
  const button=e.target.closest<HTMLElement>('[data-footnote]')
  if (preview || !button || e instanceof KeyboardEvent && !['Backspace','Delete'].includes(e.key)) return
  e.preventDefault()
  e.stopPropagation()
  const block=find(button.dataset.footnote)?.item
  const mark=block && notesIn(block)[Number(button.dataset.note)]
  if (!block || !mark) return
  select(block)
  if (event==='click') return footnote(block,mark.end)
  remember()
  setFootnote(block,mark.end)
  changed()
})
function previewAnchor(hash:string,focus:boolean) {
  let id=hash.slice(1) || 'top'
  try {id=decodeURIComponent(id)} catch {}
  const target=canvas.querySelector<HTMLElement>('#'+CSS.escape(id))
  if(!target) {
    if(id==='top') {stage.scrollTop=0;setLocation()}
    return
  }
  // Native fragment navigation also updates :target. Keep it inside the preview
  // and replace the current address so Back still returns to the previous screen.
  if(document.getElementById(id)===target) location.replace('#'+encodeURIComponent(id))
  target.scrollIntoView()
  if(focus) target.focus({preventScroll:true})
}
stage.addEventListener('click',e=>{
  if(!(e.target instanceof Element)) return
  const anchor=e.target.closest('a')
  if(preview) {
    const part=e.target.closest<HTMLElement>('[data-part]')
    if(part) {previewPart=Number(part.dataset.part);renderCanvas();stage.scrollTop=0;return}
    if (!anchor) return
    const url=new URL(anchor.href)
    if(url.origin!==location.origin) {
      e.preventDefault()
      window.open(anchor.href,'_blank','noopener')
      return
    }
    e.preventDefault()
    const focus=anchor.matches('[role=doc-noteref],[role=doc-backlink]')
    if (anchor.getAttribute('href')?.startsWith('#')) return previewAnchor(url.hash,focus)
    let path=url.pathname
    try {path=decodeURI(path).normalize('NFC')} catch {}
    const target=site.pages.find(p=>permalink(site,p)===path && !p.trashedAt)
    if(target) {
      if(target.id!==page.id || !url.hash) void act('page:'+target.id)
      if(url.hash) previewAnchor(url.hash,focus)
    }
    else if(hasRelease) window.open(anchor.href,'_blank','noopener')
    else toast('Page not found')
    return
  }
  if(anchor) e.preventDefault()
  if (e.target.closest('#selection,.slides,.toggle,[contenteditable]')) return
  const id=e.target.closest<HTMLElement>('[data-id]')?.dataset.id
  if (id && extendPick(e)) {
    e.stopPropagation()
    pickLayer(find(id)?.item,e.shiftKey)
    return
  }
  document.body.classList.remove('show-left','show-right')
  if (id) {
    const item=find(id)?.item
    if(item?.type==='table') selectTableCell(item,e.target.closest<HTMLElement>('[data-block-text]')?.dataset.blockText)
    select(item)
  } else if (picked.size>1 || choosing) act('end-selection')
})
canvas.addEventListener('submit',e=>{
  if(e.defaultPrevented)return
  e.preventDefault()
  if(preview && hasRelease && e.target instanceof HTMLFormElement && e.target.matches('.site-search'))
    window.open('/search?'+new URLSearchParams(formValues(e.target)),'_blank','noopener')
})
canvas.addEventListener('dblclick',e=>{
  if(!(e.target instanceof Element)) return
  if(!preview && selected && e.target.closest('.classic,.custom-html') && ['classic','custom-html'].includes(selected.type)) return act('classic')
  if(!preview && !isTemplate(page) && e.target.closest('.post-title,.post-excerpt,.featured-image')) return editPage(page.type,page)
  const span=e.target.closest<HTMLElement>('.copy,[data-block-text^="item:"]')
  if (preview || !span || span.isContentEditable) return
  e.preventDefault()
  const b=find(span.closest<HTMLElement>('[data-id]')?.dataset.id)?.item
  if(!b || ['post-content','posts','query-results'].includes(b.type)) return
  if(b.bindings?.text) return act('bindings')
  beginWriting(span,b,clickCaret(span,e))
})
function replaceWriting(b:Block,parts:Block[],caret?:Caret,remove=1) {
  const target=find(b.id)
  if (target?.item!==b || preview || !parts.every(item=>validScope(page,item.type))) return
  if (designOwner(b) && (remove!==1 || parts.length!==1 || parts[0]!==b)) return
  target.parent.children.splice(target.index,remove,...parts)
  selected=parts.at(-1)
  changed()
  if (caret===undefined || !selected) return
  const node=canvas.querySelector('[data-id="'+selected.id+'"]')
  if (!node) return
  let span=node.querySelector<HTMLElement>('.copy')
  if (isList(selected)) {
    caret=listCaret(selected,typeof caret==='number'?caret:{...caret,item:caret.item ?? 0})
    span=node.querySelector<HTMLElement>('[data-block-text="item:'+caret.item+'"]')
  }
  if (span) beginWriting(span,selected,caret)
}
function beginWriting(span:HTMLElement,b:Block,caret?:Caret) {
  const writing={site,find,parents,footnote,contentOnly:!!designOwner(b),slash:inserter.slash,remember,changed,markSelection,renderRight,icon,escape:esc,safeURL,
    undo:()=>historyStep(undo,redo),redo:()=>historyStep(redo,undo),
    replace:replaceWriting,convert:(html:string)=>request<{blocks:Block[]}>('blocks/convert',{html})}
  if (span.dataset.blockText?.startsWith('item:')) return editListRow(span,b,writing,caret)
  if (editRichText(span,b,writing,caret)) return
  span.contentEditable='plaintext-only'
  span.setAttribute('role','textbox')
  span.setAttribute('aria-label',label(b))
  const offset=caret ?? span.textContent.length
  restoreTextSelection(span,typeof offset==='number'?{start:offset,end:offset}:offset)
  span.oninput=()=>{
    remember(b.id+'text')
    b.text=span.innerText
    changed(false)
    markSelection()
    if (tab==='Content') renderRight(true)
  }
  span.onblur=()=>{
    span.removeAttribute('contenteditable')
    span.removeAttribute('role')
    span.removeAttribute('aria-label')
    span.oninput=span.onblur=null
  }
}
document.addEventListener('keydown',e=>{
  if(!(e.target instanceof HTMLElement) || e.defaultPrevented || e.isComposing || e.getModifierState('AltGraph') || document.querySelector('dialog[open]')) return
  const cmd=e.metaKey||e.ctrlKey
  if(cmd && !e.altKey && e.key.toLowerCase()==='s') {e.preventDefault();save();return}
  if(!preview && cmd && e.shiftKey && e.altKey && (e.metaKey ? e.code==='KeyM' : e.key.toLowerCase()==='m')) {
    e.preventDefault()
    act('code-editor').catch(err=>toast(esc(err.message)))
    return
  }
  if(e.key==='Escape') {
    if(preview) act('preview')
    else if(canvas.contains(e.target) && e.target.matches('.copy,[data-block-text]')) {
      e.target.blur()
      if (!preferences.distractionFree) focusLayers()
    }
    else if(e.target.isContentEditable) e.target.blur()
    else if(choosing || picked.size>1) act('end-selection')
    else if(preferences.distractionFree && !e.target.closest('.copy,[data-block-text]')) preferences.toggle('distraction-free')
    else document.body.classList.remove('show-left','show-right')
    return
  }
  if(preview || editing(e.target)) return
  const access=!e.metaKey && e.altKey && e.shiftKey!==e.ctrlKey
  if(access && !preferences.distractionFree && e.code==='KeyO') {
    e.preventDefault()
    focusLayers()
    return
  }
  if (access && selected && picked.size<2 && ['paragraph','heading'].includes(selected.type) && /^Digit[0-6]$/.test(e.code)) {
    e.preventDefault()
    const level=Number(e.code.slice(-1))
    return transformSelection(level?'heading':'paragraph',level)
  }
  if (cmd && e.key.toLowerCase()==='g' && (e.shiftKey?selected?.type==='section':picked.size>1)) {
    e.preventDefault()
    act(e.shiftKey?'unwrap':'wrap')
    return
  }
  if (e.altKey && !cmd && selected && ['ArrowUp','ArrowDown'].includes(e.key)) {
    e.preventDefault()
    act(e.key==='ArrowUp'?'up':'down')
    return
  }
  if (e.altKey && e.shiftKey && !cmd && selected && ['ArrowLeft','ArrowRight'].includes(e.key)) {
    e.preventDefault()
    act(e.key==='ArrowRight'?'indent':'outdent')
    return
  }
  if (cmd && ['z','d'].includes(e.key.toLowerCase())) {
    e.preventDefault()
    act(e.key.toLowerCase()==='d'?'duplicate':e.shiftKey?'redo':'undo')
  }
  if (e.key==='Backspace'||e.key==='Delete') {e.preventDefault();act('remove')}
})

type Drag={id:string;state:LayerState;type?:never}|{id?:never;state?:never;type:string}
let drag:Drag|null=null, drop:{el:HTMLElement;pos:string;target:Block;destination:Destination}|null=null
document.addEventListener('dragstart',e=>{
  if(!(e.target instanceof Element) || !e.dataTransfer) return
  const target=e.target.closest<HTMLElement>('[data-layer],[data-insert]')
  if(!target) return
  if (target.dataset.layer) {
    const source=find(target.dataset.layer)
    if(!source) return
    const state=layerState(source.item)
    const issue=layerIssue('move',state)
    if (issue) {toast(esc(issue));e.preventDefault();return}
    drag={id:target.dataset.layer,state}
  } else if(target.dataset.insert) drag={type:target.dataset.insert}
  else return
  e.dataTransfer.setData('text/plain',drag.id ?? drag.type)
  e.dataTransfer.effectAllowed=drag.id?'move':'copy'
})
function clearDrop() {
  canvas.classList.remove('drag-in')
  drop?.el.classList.remove('drag-top','drag-bottom','drag-in')
  drop=null
}
document.addEventListener('dragover',e=>{
  if(!drag) return
  clearDrop()
  if(!(e.target instanceof Element)) return
  if (drag.type && !pageStart.hidden && paper.contains(e.target)) {
    e.preventDefault()
    canvas.classList.add('drag-in')
    return
  }
  const el=e.target.closest<HTMLElement>('[data-layer],[data-id]')
  if(!el) return
  const target=find(el.dataset.layer||el.dataset.id)?.item
  if (!target || drag.state?.items.includes(target)) return
  const rect=el.getBoundingClientRect(), ratio=(e.clientY-rect.top)/rect.height
  const pos=target.children && !currentMenu(site,target) && ratio>.24 && ratio<.76?'in':ratio<.5?'top':'bottom'
  const chain=parents(target)
  if (pos==='in') chain.unshift(target)
  const destination={parent:chain[0] || page,chain,pos,target}
  if (chain.some(item=>item.contentOnly)) return
  if (drag.state && layerIssue('move',drag.state,destination)) return
  e.preventDefault()
  el.classList.add('drag-'+pos)
  drop={el,pos,target,destination}
})
document.addEventListener('drop',e=>{
  if (drag?.type && !pageStart.hidden && e.target instanceof Element && paper.contains(e.target)) {
    e.preventDefault()
    const type=drag.type
    drag=null
    clearDrop()
    return inserter.insert(type)
  }
  if(!drag || !drop) return
  e.preventDefault()
  const {target,pos,destination}=drop
  if (destination.chain.some(item=>item.contentOnly)) return clearDrop()
  if (drag.state) {
    const {state}=drag
    clearDrop()
    drag=null
    if (state.page===page && find(target.id)?.item===target) mutateLayer('move',state,destination)
    return
  }
  if (!validScope(page,drag.type) || preferences.hidden.has(drag.type)) return
  remember()
  const item=elements[drag.type][2]()
  inheritDefaults(item,site)
  if(pos==='in' && target.children) target.children.push(item)
  else {
    const {parent,index}=find(target.id)!
    parent.children.splice(index+Number(pos==='bottom'),0,item)
  }
  clearDrop()
  if(drag.type) inserter.recent(drag.type)
  drag=null
  selected=item
  panel='Layers'
  changed()
  select(item,true)
})
document.addEventListener('dragend',()=>{drag=null;clearDrop()})
const preferences=installPreferences({canvas,icon,toast,context:()=>({site,page,user,preview}),refresh:()=>{inserter.refresh();renderPageStart();resize()}})
const inserter=installInserter({left,canvas,icon,label,context:()=>({site,page,selected,preview,user,preferences,afterSelection,device}),find,remember,finish:finishInsertion,toast,designOwner})
installMediaDrop({canvas,stage,find,parents,remember,toast,
  context:()=>({page,selected,picked,choosing,change,preview,canAdmin,canUpload:canUpload && !user.disabled,preferences,drag,afterSelection}),
  finish(item,inserted) {
    if (inserted) inserter.recent(item.type)
    finishInsertion(item)
  }
})
const tools=installBuilderTools({context:()=>({site,page,selected,picked,preview,user,preferences,canAdmin,canReview,canUpload,plugins}),targets:()=>transformTargets(layerState()),issue:commandIssue,pickLayer,act,remember,changed,find,insert,select,label,symbol,icon,toast,left,canvas,designOwner})
const patterns=installPatterns({left,right,invalidate:snapshots.changed,context:()=>({site,page,selected,canAdmin,canUpload,plugins}),remember,changed,insert,select,showPanel,toast,pickMedia,designOwner,
  newPage:template=>editPage(canReview?'page':'post',null,template)})
const collab=startCollaboration({
  site,version,user,recoveryKey,capture:snapshots.capture,read:()=>({site,page,selected,change,saved,undo,redo}),
  recover:(next,id)=>{
    remember()
    site=next
    page=documentById(id) || documentById(page.id) || site.pages.find(p=>!p.trashedAt) || site.pages[0]
    setLocation()
    selected=page.children[0]
    lastField=null
    changed()
  },
  apply:(remote,writing)=>{
    if (!remote.site.pages.some(p=>!p.trashedAt)) {location.replace('/admin/posts');return}
    ;({site,version,releases,hasRelease,authors,fonts=[]}=remote)
    page=documentById(page.id) || site.pages.find(p=>!p.trashedAt) || site.pages[0]
    selected=find(selected?.id)?.item || page.children[0]
    lastField=null
    render()
    if(writing) {
      const span=selectedElement()?.querySelector<HTMLElement>('.copy')
      if(span && selected) beginWriting(span,selected,writing)
    }
  },
  select:id=>select(find(id)?.item,true),retry:()=>save(),notify:text=>toast(esc(text))
})
for (const b of page.children) if(b!==selected) collapsed.add(b.id)
render()
if(page.id===requestedPage && params.has('block')) {
  const item=find(params.get('block') || undefined)?.item
  if(item) select(item,true)
} else if(params.has('pattern')) patterns.open(params.get('pattern') || '')
document.fonts.ready.then(markSelection)
