import type {Entry} from '../../types/content.ts'
import type {MediaItem,MediaKind,MediaBlocker} from '../../types/admin.ts'
import type {Labels} from '../admin/admin-i18n.ts'
import type {Crop} from './media-crop.ts'
import {required,errorMessage} from '../admin/manage-ui.ts'
import { escape as esc } from '../site/render.ts'
import { imageAttrs, imageInfo } from '../site/responsive-image.ts'
import {rememberImages} from '../editor/editor-images.ts'
import { mt, mediaLocale, mediaCount, mediaSize as size, mediaError, mediaCategories } from './media-i18n.ts'
import { centeredCrop, cropSelection } from './media-crop.ts'

type Allowance={quotaMiB:number,remaining:number|null,allowed:MediaKind[]|null}
type MediaPage={parents?:Pick<Entry,"id"|"title"|"slug"|"type">[],items:MediaItem[],total:number,page:number,pages:number,months?:string[],allowance?:Allowance}
export type Usage={sources:string[],blockers?:MediaBlocker[],entries:{id:string,title:string,kind:string,href:string,scope:'draft'|'release'|'both',trashed:string|null,template:boolean,roles:string[],releaseRoles?:string[]}[]}
type Prepared={file:File,select:HTMLSelectElement,copy?:File}
type PhotoHeader=Awaited<ReturnType<typeof inspectPhoto>>
const formats:Record<MediaKind,string> = {
  image:'image/jpeg,image/png,image/gif,image/webp,image/avif', audio:'audio/mpeg,audio/wav,audio/ogg,audio/mp4',
  video:'video/mp4,video/webm', document:'application/pdf', track:'text/vtt,.vtt', model:'model/gltf-binary,.glb'
}
const icons = {image:'image',audio:'music',video:'video',document:'file-text',track:'file-text',model:'box'}
const icon = (name:string) => `<i aria-hidden="true" style="--ml-icon:url(/icons/${name}.svg)"></i>`
const h = (key:string,values?:Labels) => esc(mt(key,values))
function button(action:string,key:string,symbol?:string|null,style='',values?:Labels) {
  const label=h(key,values)
  return `<button type="button" data-ml="${action}" class="${style}" aria-label="${label}" title="${label}">${symbol ? icon(symbol) : ''}${style === 'ml-icon' ? '' : label}</button>`
}
const date = (value:string) => new Date(value).toLocaleDateString(mediaLocale(),{day:'numeric',month:'short',year:'numeric'})
function blockerList(blockers:MediaBlocker[]) {
  if (!blockers.length) return ''
  const title=h('References blocking deletion ({count})',{count:blockers.length})
  const list=blockers.map(row=>{
    const label=row.kind==='draft'?h('Saved draft · version {version}',{version:row.version}):
      row.kind==='recovery'?h('Recovery copy #{id} · draft version {version}',{id:String(row.id),version:String(row.version)}):
      row.kind==='release'?h(row.latest?'Latest release':'Release')+' #'+row.id:
      row.kind==='revision'?h('Revision')+' #'+row.id+' · '+esc(row.pageId):
      row.kind==='package'?h('Previous package')+' · '+esc(row.packageKind+'/'+row.id+' · '+row.version):
      h('Profile')+' · '+esc(row.id)
    const when='created' in row && row.created?' · '+esc(new Date(row.created).toLocaleString(mediaLocale())):''
    return `<li>${label}${when}<small>${row.locations.map(path=>esc(path)).join('<br>')}</small></li>`
  }).join('')
  return `<details><summary>${title}</summary><ul tabindex="0" aria-label="${title}">${list}</ul>
    <a href="/admin/tools#retention">${h('Storage and retention')}</a></details>`
}
const dimensions = (item:Pick<MediaItem,'width'|'height'>) => item.width ? item.width + ' × ' + item.height : ''
const format = (item:MediaItem) => item.src.split('.').pop()!.toUpperCase()
const upload = (file:File) => request<MediaItem>('uploads?name=' + encodeURIComponent(file.name),'POST',file)

async function request<T=unknown>(path:string,method='GET',body?:BodyInit):Promise<T> {
  const response = await fetch('/api/' + path,{method,headers:{'X-Plinth':'editor'},body})
  const result = await response.json()
  if (!response.ok) throw Error(mediaError(result.error))
  return result
}

function modal(key:string,content:string) {
  const title=mt(key)
  const dialog = document.createElement('dialog')
  dialog.className = 'ml ml-modal'
  dialog.setAttribute('aria-label',title)
  dialog.innerHTML = `<div class="ml-row ml-head"><h2>${esc(title)}</h2>${button('close','Close','x','ml-icon')}</div>${content}`
  required(dialog,'[data-ml=close]').onclick = () => dialog.close()
  dialog.onclose = () => dialog.remove()
  document.body.append(dialog)
  dialog.showModal()
  return dialog
}

const selectionLimit=500

// Preserve the order of first selection, even across result pages and uploads.
export function addMediaSelection<T extends {id:number,kind:string,trashed?:number}>(selected:T[],files:T[],kind:string) {
  const next=new Map(selected.map(file=>[file.id,file]))
  for(const file of files) {
    if(next.size>=selectionLimit) break
    if(file.kind===kind && !file.trashed && !next.has(file.id)) next.set(file.id,file)
  }
  return [...next.values()]
}

function orderedPicker(library:HTMLElement,kind:string,onSelect:(files:MediaItem[])=>void) {
  const label=kind==='image'?'gallery':'playlist'
  library.insertAdjacentHTML('beforeend',`<div class="ml-order">
    <div class="ml-row"><strong role="status"></strong>${button('page','Select page')}${button('clear','Clear')}
      ${button('add','Add to '+label,null,'ml-primary')}</div>
    <ol aria-label="${h('Selection order')}" hidden></ol>
  </div>`)
  const bar=required(library,'.ml-order'), list=required(bar,'ol')
  const action=(key:string)=>required<HTMLButtonElement>(bar,'[data-ml="'+key+'"]')
  let chosen:MediaItem[]=[], visible:MediaItem[]=[], uploading=false, dragged:HTMLLIElement|null=null
  function refresh() {
    const order=new Map(chosen.map((item,i)=>[item.id,i+1]))
    library.querySelectorAll<HTMLButtonElement>('.ml-tile').forEach((node,i)=>{
      const position=order.get(visible[i].id)
      node.setAttribute('aria-pressed',String(!!position))
      node.disabled=!position && chosen.length>=selectionLimit
      if(position) {
        node.dataset.order=String(position)
        node.setAttribute('aria-description',mt('Position {current} of {total}',{current:position,total:chosen.length}))
      } else {
        delete node.dataset.order
        node.removeAttribute('aria-description')
      }
    })
    action('page').disabled=chosen.length>=selectionLimit || visible.every(item=>order.has(item.id))
    action('clear').disabled=!chosen.length
    action('add').disabled=!chosen.length || uploading
  }
  function draw(message='') {
    refresh()
    bar.querySelector('strong')!.textContent=message || mt('{count} selected',{count:chosen.length})+(chosen.length===selectionLimit?' · '+mt('Limit reached'):'')
    list.hidden=!chosen.length
    list.innerHTML=chosen.map((item,i)=>{
      const name=item.title || item.name
      const preview=kind==='image'?'<img loading="lazy" draggable="false" alt="" src="'+esc(item.variants?.[0]?.src || item.src)+'">':icon('music')
      return `<li draggable="true" data-index="${i}">
        <div class="ml-thumb">${preview}</div><span title="${esc(name)}">${i+1}. ${esc(name)}</span>
        <div>${button('earlier','Move {name} earlier','chevron-left','ml-icon',{name})}
          ${button('later','Move {name} later','chevron-right','ml-icon',{name})}
          ${button('remove','Remove {name}','x','ml-icon',{name})}</div></li>`
    }).join('')
    if(chosen.length) {
      required<HTMLButtonElement>(list.firstElementChild!,'[data-ml=earlier]').disabled=true
      required<HTMLButtonElement>(list.lastElementChild!,'[data-ml=later]').disabled=true
    }
  }
  function add(files:MediaItem[]) {
    chosen=addMediaSelection(chosen,files,kind)
    draw()
    list.scrollLeft=list.scrollWidth
  }
  function edit(from:number,to:number,key:string) {
    const [item]=chosen.splice(from,1)
    if(key==='remove') draw()
    else {
      chosen.splice(to,0,item)
      draw(mt('Moved to {current} of {total}',{current:to+1,total:chosen.length}))
    }
    const row=list.children[Math.min(to,chosen.length-1)]
    const focus=row?.querySelector<HTMLElement>('[data-ml='+key+']:enabled') || row?.querySelector<HTMLElement>('[data-ml=remove]')
    if(focus) focus.focus()
    else required(library,'[type=search]').focus()
  }
  list.onclick=e=>{
    const control=e.target instanceof Element && e.target.closest('button')
    if(!control) return
    const index=Number(control.closest('li')!.dataset.index), key=control.dataset.ml!
    edit(index,index+(key==='earlier'?-1:key==='later'?1:0),key)
  }
  list.ondragstart=e=>{
    if(!(e.target instanceof Element) || !e.dataTransfer) return
    dragged=e.target.closest('li')
    if(!dragged) return
    e.dataTransfer.effectAllowed='move'
    e.dataTransfer.setData('text/plain',dragged.dataset.index!)
  }
  list.ondragover=e=>{
    const target=e.target instanceof Element && e.target.closest('li')
    if(!dragged || !target || target===dragged) return
    e.preventDefault()
    target.classList.add('ml-drop')
  }
  list.ondragleave=e=>{if(e.target instanceof Element) e.target.closest('li')?.classList.remove('ml-drop')}
  list.ondragend=()=>{dragged=null;list.querySelector('.ml-drop')?.classList.remove('ml-drop')}
  list.ondrop=e=>{
    const target=e.target instanceof Element && e.target.closest('li')
    if(!dragged || !target || !dragged.isConnected) return
    e.preventDefault()
    edit(Number(dragged.dataset.index),Number(target.dataset.index),'move')
    dragged=null
  }
  action('page').onclick=()=>add(visible)
  action('clear').onclick=()=>{chosen=[];draw();required(library,'[type=search]').focus()}
  action('add').onclick=()=>{if(chosen.length && !uploading) onSelect(chosen)}
  draw()
  return {
    add,
    update(rows:MediaItem[],busy:boolean) {visible=rows;uploading=busy;refresh()},
    toggle(item:MediaItem) {
      const index=chosen.findIndex(file=>file.id===item.id)
      if(index<0) add([item])
      else {chosen.splice(index,1);draw()}
    }
  }
}

type Filter=MediaKind|''
export function pickMedia(kind?:Filter,options?:{multiple?:false}):Promise<MediaItem|null>
export function pickMedia(kind:Filter,options:{multiple:true}):Promise<MediaItem[]|null>
export function pickMedia(kind:Filter,options:{multiple:boolean}):Promise<MediaItem|MediaItem[]|null>
export function pickMedia(kind:Filter = 'image',{multiple=false}={}) {
  return new Promise<MediaItem|MediaItem[]|null>(resolve => {
    const title=multiple?(kind==='image'?'Add images to gallery':'Add tracks to playlist'):
      'Choose ' + (kind === 'image' ? 'an image' : kind==='track' ? 'a WebVTT text track' : kind==='model' ? 'a 3D model' : kind || 'media')
    const dialog = modal(title,'<div class="ml-picker"></div>')
    dialog.addEventListener('close', () => resolve(null))
    mountMedia(required(dialog,'.ml-picker'),{kind,multiple,onSelect:item => {
      rememberImages(Array.isArray(item)?item:[item])
      resolve(item)
      dialog.close()
    }})
  })
}

export function mountMedia(root:HTMLElement,{kind='',onSelect,multiple=false,readOnlyMetadata=false}:{kind?:Filter,onSelect?:(item:MediaItem|MediaItem[])=>void,multiple?:boolean,readOnlyMetadata?:boolean} = {}) {
  const manage = !onSelect && !readOnlyMetadata
  const library = document.createElement('section')
  library.className = 'ml ml-library'
  library.setAttribute('aria-label',mt('Media library'))
  library.innerHTML = `<div class="ml-row ml-top">
    ${onSelect ? '' : `<h1>${h('Media library')}</h1>`}
    <span class="ml-count" aria-live="polite"></span>
    <input type="file" aria-label="${h('Upload files')}" accept="${kind?formats[kind]:Object.values(formats).join(',')}" hidden multiple>
    ${manage ? button('select','Bulk select') : ''}
    ${!kind || kind==='image' ? button('prepare','Prepare photos') : ''}
    ${button('upload','Upload files','upload','ml-primary')}
    </div>
    <p class="ml-allowance" role="status" hidden></p>
    ${multiple ? `<p class="ml-hint">${h('Choose files in order across searches and pages. New uploads join the selection. Drag or use the arrows to reorder.')}</p>` : ''}
    <div class="ml-row ml-tools">
      <label class="ml-search">${icon('search')}<input type="search" aria-label="${h('Search media')}" placeholder="${h('Search media…')}"></label>
      ${kind ? '' : `<select class="ml-kind" aria-label="${h('File type')}"><option value="">${h('All types')}</option><option value="image">${h('Images')}</option><option value="video">${h('Video')}</option><option value="audio">${h('Audio')}</option><option value="document">${h('Documents')}</option><option value="model">${h('3D models')}</option><option value="track">${h('Text tracks')}</option></select>`}
      ${onSelect ? '' : `<select class="ml-month" aria-label="${h('Upload month (UTC)')}"><option value="">${h('All dates')}</option></select>`}
      ${manage ? `<select class="ml-attachment" aria-label="${h('Filter by attachment')}"><option value="">${h('All attachments')}</option><option value="#">${h('Unattached')}</option></select>` : ''}
      ${manage ? button('unused','Unused') + button('trash','Trash','trash-2') : ''}
      <div class="ml-switch">${button('grid','Grid view','grid-2x2','ml-icon')}${button('list','List view','list','ml-icon')}</div>
    </div>
    ${manage ? `<p class="ml-unused" hidden>${h('No links in the saved draft, latest release or profiles. Earlier versions may still use these files.')}</p>
      <div class="ml-row ml-bulk" hidden><strong aria-live="polite"></strong>${button('all','Select page')}${button('cancel','Cancel')}
      ${button('move','Move to Trash','trash-2','ml-danger')}${button('restore','Restore','archive-restore','ml-primary')}</div>` : ''}
    <div class="ml-notice" role="status"></div>
    <div hidden class="ml-stop">${button('stop','Stop after this file')}</div>
    <div class="ml-items"></div>
    <div class="ml-row ml-pages" hidden>${button('prev','Previous page','chevron-left','ml-icon')}<span></span>${button('next','Next page','chevron-right','ml-icon')}</div>`
  root.replaceChildren(library)
  const $ = <T extends HTMLElement=HTMLElement>(selector:string) => required<T>(library,selector)
  const action = (key:string) => $<HTMLButtonElement>(`[data-ml="${key}"]`)
  const files = $<HTMLInputElement>('input[type=file]'), search = $<HTMLInputElement>('input[type=search]'), filter = library.querySelector<HTMLSelectElement>('.ml-kind'), month = library.querySelector<HTMLSelectElement>('.ml-month')
  const attachment = library.querySelector<HTMLSelectElement>('.ml-attachment')
  const parents = new Map<string,string>()
  const items = $('.ml-items'), notice = $('.ml-notice')
  const picker=multiple && onSelect && orderedPicker(library,kind,onSelect)
  const prepare=library.querySelector<HTMLButtonElement>('[data-ml=prepare]')
  const trashButton=library.querySelector<HTMLButtonElement>('[data-ml=trash]')
  let allowance:Allowance|undefined
  function disableUploads(disabled:boolean) {
    const allowed=allowance?.allowed
    const blocked=disabled || allowance?.remaining===0
    action('upload').disabled=blocked || !!(kind && allowed && !allowed.includes(kind))
    if(prepare) prepare.disabled=blocked || !!(allowed && !allowed.includes('image'))
  }
  const selected = new Set<number>()
  let selecting = false, unused = false, rows:MediaItem[] = [], moving = false, uploading = false
  let page = 1, trash = false, sequence = 0, timer:ReturnType<typeof setTimeout>|undefined
  function selection(active:boolean) {
    if (!manage) return
    selecting = active
    if (!active) selected.clear()
    action('select').hidden = active
    disableUploads(active || trash || uploading)
    $('.ml-bulk').hidden = !active
    $('.ml-bulk strong').textContent = mt('{count} selected',{count:selected.size})
    action('move').hidden = trash
    action('restore').hidden = !trash
    action('move').disabled = action('restore').disabled = moving || !selected.size
    action('all').disabled = moving || rows.every(item=>item.starter || selected.has(item.id))
    action('cancel').disabled = moving
    items.querySelectorAll<HTMLButtonElement>('.ml-tile').forEach((node,index)=>{
      const item = rows[index]
      node.disabled = active && (moving || !!item.starter)
      if (active && !item.starter) node.setAttribute('aria-pressed',String(selected.has(item.id)))
      else node.removeAttribute('aria-pressed')
    })
  }
  function choose(item:MediaItem) {
    if (selected.has(item.id)) selected.delete(item.id)
    else if (selected.size<500) selected.add(item.id)
    else notice.textContent = mt('Move or restore up to 500 uploads at a time.')
  }
  async function move() {
    const operation = trash ? 'restore' : 'trash'
    moving = true
    $('.ml-tools').inert = true
    selection(true)
    try {
      const {changes} = await request<{changes:number}>('media/bulk','POST',JSON.stringify({ids:[...selected],action:operation}))
      notice.textContent = operation==='trash' ?
        mediaCount(changes,'{count} file moved to Trash. Public URLs still work.','{count} files moved to Trash. Public URLs still work.') :
        mediaCount(changes,'{count} file restored.','{count} files restored.')
      selection(false)
      await load(page)
    } catch (error) {
      notice.textContent = errorMessage(error)
    } finally {
      moving = false
      $('.ml-tools').inert = false
      selection(selecting)
      if (!selecting) action('select').focus()
    }
  }
  if (manage) {
    action('select').onclick = () => { notice.textContent = ''; selection(true); action('cancel').focus() }
    action('cancel').onclick = () => { selection(false); action('select').focus() }
    action('all').onclick = () => {
      for (const item of rows) if (!item.starter && !selected.has(item.id)) choose(item)
      selection(true)
    }
    action('move').onclick = action('restore').onclick = move
    action('unused').setAttribute('aria-pressed',String(false))
    action('unused').onclick = () => {
      unused = !unused
      action('unused').setAttribute('aria-pressed',String(unused))
      $('.ml-unused').hidden = !unused
      reset()
    }
  }
  function layout(view:string) {
    items.className = 'ml-items ml-' + view
    for (const key of ['list','grid']) action(key).setAttribute('aria-pressed',String(key === view))
  }
  layout('grid')
  function tile(item:MediaItem) {
    const preview = item.kind === 'image' ? `<img loading="lazy" decoding="async" src="${item.variants?.[0]?.src || item.src}"${imageAttrs(imageInfo(item),'auto, 240px')} alt="">` : icon(icons[item.kind])
    const parent = item.attachedTo ? h('Attached to {entry}',{entry:parents.get(item.attachedTo) || mt('Unavailable entry')}) : ''
    return `<button type="button" class="ml-tile" title="${esc(item.name)}">
      <span class="ml-thumb">${preview}</span><span class="ml-name">${esc(item.title)}${parent ? `<small title="${parent}">${parent}</small>` : ''}</span>
      <span class="ml-info">${[format(item),size(item.size)].join(' · ')}</span>
      <span class="ml-date">${item.starter ? h('Starter image') : date(item.created)}</span></button>`
  }
  async function load(next = 1) {
    const token = ++sequence
    items.setAttribute('aria-busy','true')
    try {
      const params = new URLSearchParams({q:search.value,kind:kind || filter?.value || '',page:String(next),trash:String(Number(trash))})
      if (attachment) {
        params.set('attachments','1')
        if (!attachment.dataset.loaded) params.set('parents','1')
        if (attachment.value) params.set('attachedTo',attachment.value==='#' ? '' : attachment.value)
      }
      if (unused) params.set('unused','1')
      if (month?.value) params.set('month',month.value)
      if (month && !month.dataset.loaded) params.set('months','1')
      const result = await request<MediaPage>('media?' + params)
      if (sequence !== token) return
      allowance=result.allowance
      const limits=[]
      if(allowance?.quotaMiB) limits.push(mt('{space} remaining of {limit}',{space:size(allowance.remaining ?? 0),limit:size(allowance.quotaMiB*1048576)}))
      if(allowance?.allowed) limits.push(mt('Allowed uploads · {types}',{types:allowance.allowed.map(k=>mt(mediaCategories[k])).join(', ')}))
      $('.ml-allowance').textContent=limits.join(' · ')
      $('.ml-allowance').hidden=!limits.length
      files.accept=kind?formats[kind]:(allowance?.allowed?.map(k=>formats[k]) ?? Object.values(formats)).join(',')
      disableUploads(selecting || trash || uploading)
      if (month && result.months) {
        const formatter = new Intl.DateTimeFormat(mediaLocale(),{year:'numeric',month:'long',timeZone:'UTC'})
        month.length = 1
        for (const value of result.months) month.add(new Option(formatter.format(new Date(value + '-01T00:00:00Z')),value))
        month.dataset.loaded = '1'
      }
      if (attachment && result.parents) {
        for (const {id,title,slug,type} of result.parents) {
          const label = (title || mt('Untitled')) + ' · ' + (type==='page'?mt('Page'):type==='post'?mt('Post'):type) + (slug?' /'+slug:'')
          parents.set(id,label)
          attachment.add(new Option(label,id))
        }
        attachment.dataset.loaded = '1'
      }
      page = result.page
      rows = result.items
      $('.ml-count').textContent = mediaCount(result.total,'{count} file','{count} files')
      items.innerHTML = rows.map(tile).join('') || `<div class="ml-empty">${icon(trash ? 'trash-2' : 'image')}${h(search.value || filter?.value || month?.value || attachment?.value || unused ? 'No matching files' : trash ? 'Trash is empty' : 'Upload a file to get started')}</div>`
      items.querySelectorAll('button').forEach((node,index) => {
        const item = rows[index]
        node.onclick = () => {
          if (selecting) { choose(item); selection(true) }
          else if (picker) picker.toggle(item)
          else if (onSelect) onSelect(item)
          else details(item,readOnlyMetadata,parents,() => load(page))
        }
      })
      selection(selecting)
      if(picker) picker.update(rows,uploading)
      $('.ml-pages').hidden = result.pages < 2
      $('.ml-pages span').textContent = mt('{current} of {total}',{current:page,total:result.pages})
      action('prev').disabled = page === 1
      action('next').disabled = page === result.pages
    } catch (error) {
      if (sequence === token) notice.textContent = errorMessage(error)
    } finally {
      if (sequence === token) items.removeAttribute('aria-busy')
    }
  }
  function reset() {
    clearTimeout(timer)
    selection(false)
    notice.textContent = ''
    load()
  }
  search.oninput = () => {
    clearTimeout(timer)
    timer = setTimeout(reset,180)
  }
  if (filter) filter.onchange = reset
  if (month) month.onchange = reset
  if (attachment) attachment.onchange = reset
  for (const key of ['list','grid']) action(key).onclick = () => layout(key)
  action('prev').onclick = () => load(page-1)
  action('next').onclick = () => load(page+1)
  function showTrash(value:boolean) {
    trash = value
    trashButton?.setAttribute('aria-pressed',String(trash))
    disableUploads(trash)
  }
  showTrash(false)
  if (trashButton) trashButton.onclick = () => {
    showTrash(!trash)
    reset()
  }
  action('upload').onclick = () => files.click()
  if(prepare) prepare.onclick=()=>preparePhotos(uploadBatch)
  files.onchange = () => {
    const batch = [...files.files || []]
    files.value = ''
    uploadBatch(batch)
  }
  async function uploadBatch(batch:File[],prepared=false) {
    if (!batch.length || uploading) return
    uploading = true
    if(picker) picker.update(rows,true)
    disableUploads(true)
    let stopped=false, sent=0
    $('.ml-stop').hidden=!prepared || batch.length<2
    action('stop').onclick=()=>{stopped=true;$('.ml-stop').hidden=true}
    if (manage) action('select').disabled = true
    if (trashButton) trashButton.disabled = true
    const errors = [], uploaded=[]
    for (const [index,file] of batch.entries()) {
      if(stopped || ((prepared || picker) && !library.isConnected)) break
      notice.textContent = mt('Uploading {current} of {total}…',{current:index+1,total:batch.length})
      try {
        const item = await upload(file)
        sent++
        if (kind && item.kind !== kind) errors.push(mt('{name} was added to the library but does not match this file type.',{name:file.name}))
        else if(picker) uploaded.push(item)
      } catch (error) { errors.push(file.name + ' — ' + errorMessage(error)) }
    }
    $('.ml-stop').hidden=true
    notice.textContent = (stopped?mt('Stopped. {current} of {total} uploaded.',{current:sent,total:batch.length})+' ':'')+
      (errors.join(' · ') || (stopped?'':batch.length === 1 ? mt('File uploaded.') : mt('{count} files uploaded.',{count:batch.length})))
    uploading = false
    disableUploads(false)
    if(!library.isConnected) return
    if(picker) {picker.update(rows,false);picker.add(uploaded)}
    if (manage) action('select').disabled = false
    if (trashButton) trashButton.disabled = false
    search.value = ''
    if (filter) filter.value = ''
    if (attachment) attachment.value = ''
    if (month) { month.value = ''; delete month.dataset.loaded }
    load()
  }
  return load()
}

const MiB=1024*1024

// Do not hand the browser a potentially huge decode until we know the dimensions.
// A PNG animation control chunk must precede the first IDAT. Fail closed if
// metadata pushes the information we need past the header budget.
export async function inspectPhoto(file:Pick<Blob,'size'|'slice'>) {
  if(file.size>32*MiB) throw Error(mt('Over the 32 MiB preparation limit.'))
  const bytes=new Uint8Array(await file.slice(0,512*1024).arrayBuffer())
  const view=new DataView(bytes.buffer)
  const at=(i:number,s:string)=>s===String.fromCharCode(...bytes.subarray(i,i+s.length))
  const le=(i:number)=>view.getUint16(i,true)
  const le24=(i:number)=>le(i)+bytes[i+2]*65536
  function photo(type:string,width:number,height:number,reason='') {
    if(!width || !height || width*height>64000000) throw Error(mt('Invalid dimensions or more than 64 megapixels.'))
    if(width*height>32000000 || Math.max(width,height)>12000) reason=mt('Prepare up to 32 megapixels and 12,000 px per side.')
    return {type,width,height,reason,original:file.size<=8*MiB}
  }
  if(bytes.length>=33 && at(0,'\x89PNG\r\n\x1a\n') && at(12,'IHDR') && view.getUint32(8)===13) {
    for(let i=33;i+8<=bytes.length;i+=12+view.getUint32(i)) {
      if(at(i+4,'acTL') || at(i+4,'IDAT'))
        return photo('PNG',view.getUint32(16),view.getUint32(20),at(i+4,'acTL')?mt('Animated {format}. Keep the original for animation.',{format:'PNG'}):'')
    }
  }
  if(bytes.length>=10 && (at(0,'GIF87a') || at(0,'GIF89a')))
    return photo('GIF',le(6),le(8),mt('GIF may be animated. Keep the original.'))
  if(bytes.length>=30 && at(0,'RIFF') && at(8,'WEBP') && view.getUint32(4,true)+8<=file.size) {
    if(at(12,'VP8X')) return photo('WebP',1+le24(24),1+le24(27),bytes[20]&2?mt('Animated {format}. Keep the original for animation.',{format:'WebP'}):'')
    if(at(12,'VP8L') && bytes[20]===47) return photo('WebP',1+(le(21)&16383),1+((view.getUint32(21,true)>>14)&16383))
    if(at(12,'VP8 ') && at(23,'\x9d\x01\x2a')) return photo('WebP',le(26)&16383,le(28)&16383)
  }
  if(at(0,'\xff\xd8')) {
    for(let i=2;i+9<bytes.length && bytes[i]===255;) {
      const marker=bytes[i+1]
      if(marker===255) {i++;continue}
      const length=view.getUint16(i+2)
      if(length<2 || marker===218) break
      if([192,193,194].includes(marker)) return photo('JPEG',view.getUint16(i+7),view.getUint16(i+5))
      i+=length+2
    }
  }
  if(at(4,'ftyp')) throw Error(mt('Use Upload files for a still AVIF. Sequences and HEIC are unsupported.'))
  throw Error(mt('Unrecognized or incomplete header. Choose a still JPEG, PNG or WebP.'))
}

export function photoDimensions(width:number,height:number,limit:number) {
  const w=Math.min(width,limit), h=Math.max(1,Math.round(height*w/width))
  if(!Number.isInteger(w) || w<1 || w>4096 || h>8192 || w*h>12000000)
    throw Error(mt('Reduce the width to fit 12 megapixels and 8,192 px in height.'))
  return {width:w,height:h}
}

async function preparePhoto(file:File,info:PhotoHeader,limit:number,type:string,quality:number,preview:HTMLCanvasElement,dialog:HTMLDialogElement) {
  if(!window.createImageBitmap || !HTMLCanvasElement.prototype.toBlob)
    throw Error(mt('This browser cannot prepare photos. Use Upload files for originals.'))
  const canvas=document.createElement('canvas')
  let image
  try {
    image=await createImageBitmap(file)
    if(!dialog.open) return
    if(image.width*image.height!==info.width*info.height) throw Error(mt('The decoded dimensions differ from the file header.'))
    info.width=image.width
    info.height=image.height
    const {width,height}=photoDimensions(image.width,image.height,limit)
    canvas.width=width
    canvas.height=height
    const checkAlpha=type==='image/jpeg' && info.type!=='JPEG'
    const context=canvas.getContext('2d',{willReadFrequently:checkAlpha})
    if(!context) throw Error(mt('This browser could not create a canvas. Try a smaller width.'))
    context.imageSmoothingQuality='high'
    context.drawImage(image,0,0,width,height)
    image.close()
    image=null
    const scale=Math.min(1,112/Math.max(width,height))
    preview.width=Math.max(1,Math.round(width*scale))
    preview.height=Math.max(1,Math.round(height*scale))
    preview.getContext('2d')?.drawImage(canvas,0,0,preview.width,preview.height)
    preview.hidden=false
    if(checkAlpha) for(let y=0;y<height;y+=64) {
      const {data}=context.getImageData(0,y,width,Math.min(64,height-y))
      for(let i=3;i<data.length;i+=4) if(data[i]!==255) throw Error(mt('JPEG would lose transparency. Choose WebP or PNG.'))
    }
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,type,quality/100))
    if(!dialog.open) return
    if(!blob || blob.type!==type) throw Error(mt('This browser cannot write the chosen format. Try another format.'))
    if(blob.size>8*MiB) throw Error(mt('Copy is {size}. Reduce width or quality to fit 8 MiB.',{size:size(blob.size)}))
    const ext=type==='image/jpeg'?'jpg':type.slice(6)
    const name=file.name.replace(/\.[^.]+$/,'')+'-prepared.'+ext
    return {width,height,file:new File([blob],name,{type})}
  } finally {
    image?.close()
    canvas.width=canvas.height=0
  }
}

function preparePhotos(send:(files:File[],prepared:boolean)=>Promise<void>) {
  const dialog=modal('Prepare photos',`<div class="ml-prepare">
    <p>${h('Resize and convert up to 8 still JPEG, PNG or WebP files on this device. Allow 32 MiB and 32 megapixels per photo, 96 MiB per batch. Originals stay untouched.')}</p>
    <form><fieldset>
      <label>${h('Choose photos')}<input type="file" multiple required accept="${formats.image}"></label>
      <div class="ml-options">
        <label>${h('Maximum width (px)')}<input type="number" name="width" min="1" max="4096" value="2048" required></label>
        <label>${h('Format')}<select name="format"><option value="image/webp">WebP</option><option value="image/jpeg">JPEG</option><option value="image/png">PNG</option></select></label>
        <label>${h('Quality (%)')}<input type="number" name="quality" min="1" max="100" value="82" required></label>
        <button class="ml-primary" type="submit">${h('Prepare copies')}</button>
      </div>
    </fieldset></form>
    <p>${h('Copies keep proportions and never enlarge a photo. The browser re-encodes pixels and may change colors or remove metadata. PNG is lossless. Use PNG or WebP for transparency.')}</p>
    <div class="ml-results"></div>
    <div class="ml-ready"><div role="status">${h('Nothing uploads until you choose Upload selection.')}</div>
    <div class="ml-row ml-actions">${button('cancel','Cancel')}${button('send','Upload selection','upload','ml-primary')}</div></div>
  </div>`)
  const $=<T extends HTMLElement=HTMLElement>(selector:string)=>required<T>(dialog,selector)
  const form=$<HTMLFormElement>('form'), files=$<HTMLInputElement>('[type=file]'), controls=$<HTMLFieldSetElement>('fieldset'), format=$<HTMLSelectElement>('[name=format]'), quality=$<HTMLInputElement>('[name=quality]')
  const results=$('.ml-results'), notice=$('[role=status]'), submit=$<HTMLButtonElement>('[data-ml=send]')
  let rows:Prepared[]=[]
  submit.disabled=true
  $('[data-ml=cancel]').onclick=()=>dialog.close()
  function selection() {
    return rows.map(({select,copy,file})=>select.value==='copy'?copy:select.value==='original'?file:null).filter(file=>file!=null)
  }
  function summary() {
    const chosen=selection()
    submit.disabled=!chosen.length
    const originals=rows.filter(r=>r.select.value==='original').length
    notice.textContent=chosen.length ? mt('{count} selected',{count:chosen.length})+' · '+size(chosen.reduce((n,file)=>n+file.size,0))+
      ' · '+mediaCount(originals,'{count} original','{count} originals')+'. '+mt('Uploads will have public URLs.') : mt('No files selected for upload.')
  }
  results.onchange=summary
  form.oninput=()=>{
    quality.disabled=format.value==='image/png'
    rows=[]
    results.replaceChildren()
    submit.disabled=true
    notice.textContent=mt('Prepare copies to compare sizes and choose what to upload.')
  }
  form.onsubmit=async event=>{
    event.preventDefault()
    if(controls.disabled) return
    const batch=files.files
    if(!batch) return
    if(batch.length>8 || [...batch].reduce((n,file)=>n+file.size,0)>96*MiB) {
      notice.textContent=mt('Choose up to 8 photos totalling no more than 96 MiB.')
      return
    }
    results.inert=controls.disabled=submit.disabled=true
    rows=[]
    results.replaceChildren()
    for(const [i,file] of [...batch].entries()) {
      if(!dialog.open) return
      notice.textContent=mt('Preparing {current} of {total}… Close to cancel.',{current:i+1,total:batch.length})
      const row=document.createElement('div')
      row.className='ml-compare'
      row.innerHTML=`<canvas hidden aria-hidden="true"></canvas><div><strong>${esc(file.name)}</strong>
        <p></p><div class="ml-result"></div></div><select disabled aria-label="${h('Upload choice for {name}',{name:file.name})}"><option value="">${h('Skip')}</option></select>`
      results.append(row)
      const select=row.querySelector('select')!, result=required(row,'.ml-result')
      const entry:Prepared={file,select}
      let info
      try {
        info=await inspectPhoto(file)
        if(!dialog.open) return
        if(info.original) select.add(new Option(mt('Original'),'original'))
        if(info.reason) throw Error(info.reason)
        const copy=await preparePhoto(file,info,$<HTMLInputElement>('[name=width]').valueAsNumber,format.value,quality.valueAsNumber,row.querySelector('canvas')!,dialog)
        if(!copy) return
        entry.copy=copy.file
        result.textContent=mt('Copy')+' · '+format.selectedOptions[0].text+' · '+dimensions(copy)+' px · '+size(copy.file.size)+
          (copy.file.size>=file.size?' '+mt('(no size saving)'):'')
        select.add(new Option(mt('Prepared copy'),'copy'))
        select.value='copy'
      } catch(error) {
        result.classList.add('ml-warning')
        result.textContent=error instanceof Error && error.name==='Error'?errorMessage(error):mt('Could not process this photo in your browser.')
      }
      row.querySelector('p')!.textContent=mt('Original')+' · '+(info?info.type+' · '+dimensions(info)+' px · ':'')+size(file.size)+
        (file.size>8*MiB?' '+mt('(over 8 MiB)'):'')
      select.disabled=select.options.length===1
      rows.push(entry)
    }
    results.inert=controls.disabled=false
    summary()
  }
  submit.onclick=()=>{
    const chosen=selection()
    if(!chosen.length || submit.disabled) return
    dialog.close()
    send(chosen,true)
  }
}

function details(item:MediaItem,readOnly:boolean,parents:Map<string,string>,refresh:()=>unknown) {
  const {kind,src,starter,trashed} = item
  const preview = kind === 'image' ? `<img src="${src}"${imageAttrs(imageInfo(item),'(max-width: 700px) 90vw, 460px')} alt="${esc(item.alt)}">` :
    kind === 'model' ? `<a href="${esc(src)}" download>${icon('box')}${h('Download GLB')}</a>` :
    kind === 'track' ? `<a href="${esc(src)}" download>${icon('file-text')}${h('Download WebVTT')}</a>` :
    kind === 'document' ? `<a href="${src}" target="_blank" rel="noopener">${icon('file-text')}${h('Open PDF')}</a>` :
    `<${kind} controls preload="metadata" src="${src}"></${kind}>`
  const field = (key:'caption'|'description'|'alt',label:string,max:number) => `<label>${h(label)}<textarea name="${key}" rows="2" maxlength="${max}">${esc(item[key])}</textarea></label>`
  const dialog = modal('File details',`<div class="ml-detail">
    <div class="ml-preview"><div class="ml-stage">${preview}</div>
      <strong>${esc(item.name)}</strong>
      <span>${[format(item),size(item.size),dimensions(item),starter ? h('Starter image') : date(item.created)].filter(Boolean).join(' · ')}</span>
      <div class="ml-row">${button('copy','Copy URL','copy')}${kind === 'image' && !trashed ? button('edit','Edit image','image') : ''}</div>
      <input readonly aria-label="${h('File URL')}" value="${esc(location.origin + src)}">
      ${readOnly ? '' : `<div class="ml-usage" aria-live="polite">${h('Checking usage…')}</div>`}
      ${item.variants?.length?`<details class="ml-sizes"><summary>${h('Responsive sizes ({count})',{count:item.variants.length})}</summary>
        <p>${h('Browsers choose a size for each screen. Copy URL always uses the original.')}</p>
        <div class="ml-row">${item.variants.map(v=>`<a href="${esc(v.src)}" target="_blank" rel="noopener">${dimensions(v)} WebP${icon('arrow-up-right')}</a>`).join('')}</div>
      </details>`:''}
    </div>
    <form><fieldset ${readOnly || trashed ? 'disabled' : ''}>
      <label>${h('Title')}<input name="title" maxlength="255" required value="${esc(item.title)}"></label>
      ${kind === 'image' ? field('alt','Alternative text',1000) : ''}
      ${field('caption','Caption',2000)}${field('description','Description',4000)}
      ${readOnly || item.attachedTo===undefined ? '' : `<label>${h('Attached to')}<select class="ml-parent" aria-describedby="ml-parent-help"><option value="">${h('Unattached')}</option></select></label>
        <small id="ml-parent-help">${h('For organization only. This does not insert or remove the file from content.')}</small>`}
    </fieldset>
    ${readOnly ? '' : `<div class="ml-row ml-actions">${trashed ?
      button('delete','Delete permanently','','ml-danger') + button('restore','Restore','','ml-primary') :
      (starter ? '' : button('trash','Move to Trash','','ml-danger')) + `<button class="ml-primary">${h('Save changes')}</button>`}</div>`}
    ${trashed ? `<p>${h('Files in Trash keep their public URLs. Only unused files can be permanently deleted.')}</p>` : ''}
    <div class="ml-notice" role="status"></div></form></div>`)
  const $ = <T extends HTMLElement=HTMLElement>(selector:string) => required<T>(dialog,selector)
  const form = $<HTMLFormElement>('form'), notice = $('.ml-notice'), fieldset = $<HTMLFieldSetElement>('fieldset')
  $('[data-ml=copy]').onclick = async () => {
    try {
      await navigator.clipboard.writeText(location.origin + src)
      notice.textContent = mt('URL copied.')
    } catch {
      $<HTMLInputElement>('input[readonly]').select()
      notice.textContent = mt('Select Copy to copy the highlighted URL.')
    }
  }
  const edit = dialog.querySelector<HTMLButtonElement>('[data-ml=edit]')
  if (edit) edit.onclick = () => editImage(item,() => {dialog.close();refresh()})
  if (readOnly) return
  const parent = dialog.querySelector<HTMLSelectElement>('.ml-parent')
  if (parent) {
    for (const [id,label] of parents) parent.add(new Option(label,id))
    if (item.attachedTo && !parents.has(item.attachedTo)) parent.add(new Option(mt('Unavailable entry'),item.attachedTo))
    parent.value = item.attachedTo || ''
  }
  const usage = $('.ml-usage'), purge = dialog.querySelector<HTMLButtonElement>('[data-ml=delete]')
  let protectedFile = true
  if (purge) purge.disabled = true
  request<Usage>('media/' + item.id + '/usage').then(({sources,entries,blockers=[]})=>{
    protectedFile = sources.length > 0
    if (purge) purge.disabled = protectedFile
    const links = entries.map(entry=>{
      const title=entry.id?esc(entry.title || mt('Untitled')):h(entry.kind)
      const name=entry.href?`<a href="${esc(entry.href)}">${title}</a>`:`<span>${title}</span>`
      const scope=entry.scope==='release'?'Latest release only':entry.scope==='both' && !entry.releaseRoles?'Draft and latest release':'Saved draft'
      const labels=[entry.id && entry.kind,entry.trashed && 'Trash',scope,...entry.roles].filter((value):value is string=>typeof value==='string' && !!value)
      const line=(items:string[])=>'<small>'+items.map(label=>h(label)).join(' · ')+'</small>'
      return `<li>${name}${line(labels)}${entry.releaseRoles?line(['Latest release',...entry.releaseRoles]):''}</li>`
    }).join('')
    usage.innerHTML = `<strong>${h('File usage')}</strong><p>` + (protectedFile ?
      h('Referenced by {sources}.',{sources:new Intl.ListFormat(mediaLocale()).format(sources.map(source=>mt(source)))}) + (purge ? ' '+h('Permanent deletion is blocked.') : '') :
      h(purge ? 'No references in the saved draft, recovery copies, profiles, releases, revisions or previous packages.' : 'No references in the saved draft, latest release or profiles.')) +
      '</p>' + (links ? `<ul tabindex="0" aria-label="${h('File usage')}">${links}</ul>` : '') +
      (entries.some(entry=>entry.scope==='release')?`<p>${h('Latest release only means this reference is absent or different in the saved draft. Publishing updates the release.')}</p>`:'') +
      blockerList(blockers)
  }).catch(error=>{usage.textContent = mt('Could not check usage.') + ' ' + errorMessage(error)})
  async function update(action?:string) {
    if (action === 'delete' && !confirm(mt('Delete this file permanently? Links outside Plinth may stop working.'))) return
    const path = 'media/' + item.id
    const change = parent && parent.value!==item.attachedTo ? {attachedTo:parent.value,previousAttachment:item.attachedTo} : {}
    const values = {alt:item.alt,...Object.fromEntries(new FormData(form)),...change}
    fieldset.disabled = true
    for (const btn of form.querySelectorAll('button')) btn.disabled = true
    try {
      if (action === 'delete') await request(path,'DELETE')
      else if (action) await request(path + '/' + action,'POST')
      else await request(path,'POST',JSON.stringify(values))
      dialog.close()
      refresh()
    } catch (error) {
      notice.textContent = errorMessage(error)
      fieldset.disabled = !!trashed
      for (const btn of form.querySelectorAll('button')) btn.disabled = false
      if (purge) purge.disabled = protectedFile
    }
  }
  form.onsubmit = event => {event.preventDefault();update()}
  for (const btn of form.querySelectorAll<HTMLButtonElement>('[data-ml]')) btn.onclick = () => update(btn.dataset.ml)
}

async function editImage(item:MediaItem,done:()=>void) {
  const dialog = modal('Edit image',`<div class="ml-detail">
    <div class="ml-preview ml-crop-editor" inert>
      <div class="ml-row ml-crop-bar"><label>${h('Aspect ratio')}<select>
        <option value="">${h('Free')}</option><option value="original">${h('Original')}</option>
        ${['1:1','4:3','3:2','16:9','4:5','3:4','2:3','9:16'].map(r=>`<option>${r}</option>`).join('')}
      </select></label>${button('reset','Reset')}</div>
      <div class="ml-cut"><div class="ml-crop-source"><img alt="" draggable="false">
        <div class="ml-selection" tabindex="0" role="group" aria-label="${h('Crop selection')}" aria-describedby="ml-crop-help ml-crop-position">
          ${['n','s','e','w','nw','sw','ne','se'].map(edge=>`<span data-edge="${edge}" aria-hidden="true"></span>`).join('')}
        </div></div></div>
      <p id="ml-crop-help">${h('Drag the frame to move it or its handles to resize. Use arrow keys to move and Shift + arrows to resize.')}</p>
      <div class="ml-row ml-transform">
        <div class="ml-stage"><canvas aria-label="${h('Edited image preview')}"></canvas></div>
        <div class="ml-row">${button('rotate','Rotate clockwise','rotate-cw','ml-icon')}${button('flipX','Flip horizontally','flip-horizontal','ml-icon')}${button('flipY','Flip vertically','flip-vertical','ml-icon')}</div>
      </div>
    </div>
    <form><fieldset disabled>
    <legend>${h('Crop from original (px)')}</legend>
    <span id="ml-crop-position" aria-live="polite"></span>
    <div class="ml-crop">${['Left','Top','Width','Height'].map((label,i) =>
      `<label>${h(label)}<input type="number" name="${label}" required min="${i < 2 ? 0 : 1}"></label>`).join('')}</div>
    <label>${h('Output width (px)')}<input name="output" type="number" required min="1" max="8192"></label>
    <output aria-live="off"></output>
    <p>${h('Save a new image and keep the original. Animated files are saved as a still image.')}</p>
    <button type="submit" class="ml-primary">${h('Save a copy')}</button></fieldset>
    <div class="ml-notice" role="status"></div></form></div>`)
  const $ = <T extends HTMLElement=HTMLElement>(selector:string) => required<T>(dialog,selector)
  const form = $<HTMLFormElement>('form'), notice = $('.ml-notice'), canvas = $<HTMLCanvasElement>('canvas'), fieldset = $<HTMLFieldSetElement>('fieldset')
  const image = $<HTMLImageElement>('.ml-crop-source img'), editor = $('.ml-crop-editor'), aspect = $<HTMLSelectElement>('.ml-crop-bar select')
  image.src = item.src
  try { await image.decode() } catch { notice.textContent = mt('This image could not be decoded.'); return }
  if (!dialog.open) return
  const W = image.naturalWidth, H = image.naturalHeight
  $('.ml-crop-source').style.setProperty('--ratio',String(W/H))
  const [left,top,width,height,output] = form.querySelectorAll('input')
  let angle:number, flipX:number, flipY:number
  function ratio() {
    if (aspect.value === 'original') return W/H
    const [a,b] = aspect.value.split(':').map(Number)
    return a ? a/b : 0
  }
  function autoWidth() {
    const value = (angle % 2 ? height : width).valueAsNumber
    output.value = String(Number.isFinite(value) ? Math.min(8192,value) : '')
  }
  const updateSelection = cropSelection($('.ml-selection'),W,H,ratio,applyCrop)
  function applyCrop({x,y,w,h}:Crop) {
    const resize = w !== width.valueAsNumber || h !== height.valueAsNumber
    left.value = String(x)
    top.value = String(y)
    width.value = String(w)
    height.value = String(h)
    if (resize) autoWidth()
    render()
  }
  function render(exporting=false) {
    const [x,y,w,h,outW] = [left,top,width,height,output].map(input => input.valueAsNumber)
    width.max = String(W - (x || 0))
    height.max = String(H - (y || 0))
    if ([left,top,width,height].every(input=>input.validity.valid)) {
      updateSelection({x,y,w,h})
      $('#ml-crop-position').textContent = mt('Left {x}, top {y}, {w} × {h} px',{x,y,w,h})
    }
    const outH = Math.max(1,Math.round(outW * (angle % 2 ? w/h : h/w)))
    const invalid = !form.checkValidity() || outH > 8192 || outH * outW > 32000000
    canvas.hidden = $<HTMLButtonElement>('button[type=submit]').disabled = invalid
    if (invalid) {
      notice.textContent = mt('Keep the crop inside the image and output within 8192 × 8192 and 32 megapixels.')
      $('output').textContent = ''
      return
    }
    notice.textContent = ''
    $('output').textContent = mt('Output: {width} × {height} px',{width:outW,height:outH})
    const scale = exporting ? 1 : Math.min(1,400 / Math.max(outW,outH))
    const target = exporting ? document.createElement('canvas') : canvas
    target.width = Math.max(1,Math.round(outW*scale))
    target.height = Math.max(1,Math.round(outH*scale))
    const context = target.getContext('2d')!
    context.translate(target.width/2,target.height/2)
    context.scale(flipX,flipY)
    context.rotate(angle*Math.PI/2)
    const dw = angle % 2 ? target.height : target.width, dh = angle % 2 ? target.width : target.height
    context.drawImage(image,x,y,w,h,-dw/2,-dh/2,dw,dh)
    return target
  }
  function reset() {
    aspect.value = ''
    angle = 0
    flipX = flipY = 1
    left.value = top.value = '0'
    left.max = String(W-1)
    top.max = String(H-1)
    width.value = String(W)
    height.value = String(H)
    output.value = String(Math.min(W,8192))
    render()
  }
  editor.inert = false
  fieldset.disabled = false
  reset()
  aspect.onchange = () => {
    if (ratio()) applyCrop(centeredCrop(W,H,ratio()))
  }
  form.oninput = event => {
    if (event.target === width || event.target === height) {
      const r = ratio()
      if (r && event.target instanceof HTMLInputElement && event.target.valueAsNumber > 0) {
        if (event.target === width) height.value = String(Math.max(1,Math.round(width.valueAsNumber/r)))
        else width.value = String(Math.max(1,Math.round(height.valueAsNumber*r)))
      }
      autoWidth()
    }
    render()
  }
  $('[data-ml=reset]').onclick = reset
  $('[data-ml=rotate]').onclick = () => {
    angle = (angle+1)%4
    const previous = flipX
    flipX = flipY
    flipY = previous
    autoWidth()
    render()
  }
  $('[data-ml=flipX]').onclick = () => {flipX *= -1;render()}
  $('[data-ml=flipY]').onclick = () => {flipY *= -1;render()}
  form.onsubmit = async event => {
    event.preventDefault()
    const result = render(true)
    if (!result) return
    editor.inert = fieldset.disabled = true
    notice.textContent = mt('Saving…')
    try {
      const blob = await new Promise<Blob|null>(resolve => result.toBlob(resolve,'image/webp',.91))
      if (!blob) throw Error(mt('Could not create image.'))
      const ext = blob.type === 'image/webp' ? 'webp' : 'png'
      await upload(new File([blob],item.title + ' edit.' + ext,{type:blob.type}))
      dialog.close()
      done()
    } catch (error) {
      editor.inert = fieldset.disabled = false
      notice.textContent = errorMessage(error)
    }
  }
}
