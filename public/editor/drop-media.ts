import {adminLanguage,translateAdmin} from '../admin/admin-i18n.ts'
import {bt} from './builder-i18n.ts'
import {mediaError,mt} from '../media/media-i18n.ts'
import {inspectPhoto} from '../media/media.ts'
import {rememberImages} from './editor-images.ts'
import {applyBlockMedia,validBlock} from '../blocks/blocks.ts'
import {isTemplate,validScope} from '../design/layouts.ts'
import {elements} from '../blocks/model.ts'
import {escape as esc,mediaURL} from '../site/render.ts'

import type {Block} from '../../types/blocks.ts'
import type {MediaItem} from '../../types/admin.ts'
import type {Entry} from '../../types/content.ts'
import type {FindBlock,Remember} from '../../types/editor.ts'

type TransferData={files?:Iterable<File> & {length:number};items?:Iterable<{kind:string;getAsFile?:()=>File|null}>}
type MediaState={
  page:Pick<Entry,'type'|'slug'|'children'>
  selected?:Block
  change?:number
  picked?:{size:number}
  choosing?:boolean
  preview?:boolean
  canAdmin?:boolean
  canUpload:boolean
  preferences?:{hidden:Set<string>}
  afterSelection?:boolean
  drag?:unknown
}
type MediaPlan={type:'image'|'gallery'} & (
  {action:'append'|'replace';target:Block;parent?:never;index?:never} |
  {action:'in'|'top'|'bottom';parent:Pick<Block,'children'>;index:number;target?:never}
)
type DroppedImage=Pick<MediaItem,'kind'|'src'> & Partial<Pick<MediaItem,'alt'|'caption'>>
interface DropOptions {
  canvas:HTMLElement
  stage:HTMLElement
  context:()=>MediaState
  find:FindBlock
  parents:(item:Block)=>Block[]
  remember:Remember
  finish:(item:Block,inserted:boolean)=>void
  toast:(message:string)=>void
}

const messages={
  'Insert before':['Insérer avant','Insertar antes','Davor einfügen'],
  'Insert inside':['Insérer à l’intérieur','Insertar dentro','Darin einfügen'],
  'Checking images…':['Vérification des images…','Comprobando imágenes…','Bilder werden geprüft…'],
  'Choose an editable layer for these images.':['Choisissez un calque modifiable pour ces images.','Elige una capa editable para estas imágenes.','Wähle für diese Bilder eine bearbeitbare Ebene.'],
  'Ask an editor to add media.':['Demandez à un éditeur d’ajouter les médias.','Pide a un editor que añada los archivos.','Bitte die Redaktion, die Medien hinzuzufügen.'],
  'Choose up to 500 JPEG, PNG, GIF, WebP or still AVIF images.':['Choisissez jusqu’à 500 images JPEG, PNG, GIF, WebP ou AVIF fixes.','Elige hasta 500 imágenes JPEG, PNG, GIF, WebP o AVIF fijas.','Wähle bis zu 500 JPEG-, PNG-, GIF-, WebP- oder unbewegte AVIF-Bilder.'],
  'For images over 8 MiB, use Prepare photos in Media.':['Au-delà de 8 Mio, utilisez Préparer des photos dans Médias.','Para imágenes de más de 8 MiB, usa Preparar fotos en Medios.','Nutze für Bilder über 8 MiB „Fotos vorbereiten“ in der Mediathek.'],
  'Upload cancelled.':['Importation annulée.','Subida cancelada.','Upload abgebrochen.'],
  'Completed uploads remain in Media.':['Les fichiers déjà importés restent dans la médiathèque.','Los archivos ya subidos permanecen en Medios.','Bereits hochgeladene Dateien bleiben in der Mediathek.']
}
const t=(key:string)=>translateAdmin(adminLanguage(),key,undefined,messages)
const unavailable=()=>t('Choose an editable layer for these images.')
const formats=()=>t('Choose up to 500 JPEG, PNG, GIF, WebP or still AVIF images.')
const editing=(el:EventTarget|null)=>el instanceof Element && el.closest('input,textarea,select,[contenteditable],[role="textbox"]')

export function mediaFiles(data:TransferData|null):File[] {
  if (data?.files?.length) return [...data.files]
  return Array.from(data?.items || []).filter(item=>item.kind==='file').map(item=>item.getAsFile?.()).filter(file=>file!=null)
}

export async function checkImage(file:File|null) {
  if (!file?.size || file.type && !/^image\/(jpeg|png|gif|webp|avif)$/.test(file.type)) throw Error(formats())
  if (file.size>8*1024*1024) throw Error(t('For images over 8 MiB, use Prepare photos in Media.'))
  // Prepare photos cannot decode AVIF. Only send a branded original to the
  // native upload endpoint, which checks for a still AV1 image and decodes it.
  if (file.type==='image/avif' || !file.type && /\.avif$/i.test(file.name)) {
    const bytes=new Uint8Array(await file.slice(0,512).arrayBuffer())
    const at=(i:number)=>String.fromCharCode(...bytes.subarray(i,i+4))
    if (at(4)==='ftyp' && bytes.length>=20) {
      const end=new DataView(bytes.buffer).getUint32(0)
      if (end<16 || end>bytes.length || end%4) throw Error(formats())
      let still=false
      for (let i=8;i<end;i+=4) {
        if (i===12) continue
        if (at(i)==='avis') throw Error(formats())
        if (at(i)==='avif') still=true
      }
      if (still) return
    }
    throw Error(formats())
  }
  await inspectPhoto(file)
}

// A paste always inserts. Only an explicit drop in the middle of an image or
// gallery can update that block, and never a bound or shared design field.
export function mediaPlan(state:MediaState,target:Block|null|undefined,chain:Block[],count:number,ratio?:number):MediaPlan|undefined {
  const {page,preview,canUpload,canAdmin,preferences,picked,choosing}=state
  if (!canUpload || preview || choosing || (picked?.size || 0)>1 || isTemplate(page) && !canAdmin) return
  if (target?.locked || target?.bindings || chain.some(b=>b.locked || b.type==='nav')) return
  const center=ratio!==undefined && ratio>.24 && ratio<.76
  const modify=center && (target?.type==='gallery' || target?.type==='image' && count===1)
  const type=modify?(target.type==='image'?'image':'gallery'):count===1?'image':'gallery'
  if (!validScope(page,type) || !modify && preferences?.hidden.has(type)) return
  const inside=!target || target.type==='section' && (center || ratio===undefined && !state.afterSelection)
  if ((inside && target?.contentOnly || chain.some(b=>b.contentOnly)) && !(modify && type==='image')) return
  const shared=chain.some(b=>b.syncId) || target?.syncId || target?.syncKey
  if (shared && (!modify || !target?.syncFields?.includes(type))) return
  if (modify) return {type,action:type==='image'?'replace':'append',target}
  if (inside && chain.length>=30) return
  const parent=inside?target || page:chain[0] || page
  if (!parent.children) return
  const action=inside?'in':ratio!==undefined && ratio<.5?'top':'bottom'
  let index=inside || !target?parent.children.length:parent.children.indexOf(target)+Number(action==='bottom')
  if (!target && (parent.children.at(-1)?.kind==='footer' || parent.children.at(-1)?.name==='Footer')) index--
  return {type,action,parent,index}
}

function uploadedImage(item:unknown):item is DroppedImage {
  if(!item || typeof item!=='object' || !('kind' in item) || item.kind!=='image' || ('trashed' in item && item.trashed) ||
    !('src' in item) || typeof item.src!=='string' || !mediaURL(item.src).startsWith('/uploads/')) return false
  const alt='alt' in item?item.alt:undefined, caption='caption' in item?item.caption:undefined
  return (alt===undefined || typeof alt==='string') && (caption===undefined || typeof caption==='string') &&
    validBlock({type:'image',src:item.src,alt,caption},mediaURL)
}

export function applyImages(plan:MediaPlan,items:unknown[],remember:Remember) {
  if (!items.length || !items.every(uploadedImage)) return
  const block=plan.target || elements[plan.type][2]()
  if (block.type==='gallery' && !plan.target) {
    block.items=[]
    block.columns=Math.min(items.length,Number(block.columns))
  }
  if (block.type==='image' && items.length!==1) return
  if (!applyBlockMedia(block,block.type==='gallery'?items:items[0],undefined,remember)) return
  if (plan.parent?.children) plan.parent.children.splice(plan.index,0,block)
  return block
}

async function uploadImage(file:File,signal:AbortSignal) {
  const response=await fetch('/api/uploads?name='+encodeURIComponent(file.name),{
    method:'POST',headers:{'X-Plinth':'editor'},body:file,signal
  })
  if (!response.ok) {
    const failure:{error:string}=await response.json()
    throw Error(mediaError(failure.error))
  }
  const item:MediaItem=await response.json()
  rememberImages([item])
  return item
}

function hint(plan?:MediaPlan) {
  if (!plan) return unavailable()
  if (plan.action==='replace') return bt('Replace image')
  if (plan.action==='append') return mt('Add to gallery')
  const where=plan.action==='in'?t('Insert inside'):plan.action==='top'?t('Insert before'):bt('Insert after')
  return where+' · '+bt(plan.type==='image'?'Image':'Gallery')
}

export function installMediaDrop({canvas,stage,context,find,parents,remember,finish,toast}:DropOptions) {
  const badge=document.createElement('div')
  badge.className='media-drop'
  badge.hidden=true
  const status=document.createElement('span'), cancel=document.createElement('button')
  status.setAttribute('role','status')
  cancel.type='button'
  cancel.textContent=t('Cancel')
  badge.append(status,cancel)
  document.body.append(badge)
  let hover:Element|undefined, active:AbortController|undefined
  function clear() {
    hover?.classList.remove('drag-top','drag-bottom','drag-in')
    hover=undefined
    if (!active) badge.hidden=true
  }
  function show(text:string,uploading=false) {
    status.textContent=text
    cancel.hidden=!uploading
    badge.hidden=false
  }
  function available(state:MediaState) {
    return !state.preview && !document.querySelector('dialog[open]') && !editing(document.activeElement)
  }
  async function receive(files:File[],target?:Block,ratio?:number) {
    const initial=context()
    if (active || !files.length || !available(initial)) return
    if (!initial.canUpload) return toast(esc(t('Ask an editor to add media.')))
    if (files.length>500) return toast(esc(formats()))
    const planFor=(state:MediaState)=>mediaPlan(state,target,target?parents(target):[],files.length,ratio)
    const plan=planFor(initial)
    if (!plan) return toast(esc(unavailable()))
    const controller=new AbortController(), {signal}=controller
    active=controller
    cancel.onclick=()=>controller.abort()
    const check=()=>{
      const state=context()
      if (initial.page!==state.page || initial.selected!==state.selected || initial.change!==state.change ||
        initial.afterSelection!==state.afterSelection ||
        !available(state) || target && find(target.id)?.item!==target || !planFor(state)) controller.abort()
      return !signal.aborted
    }
    const observer=new MutationObserver(check)
    observer.observe(stage,{childList:true,subtree:true})
    document.addEventListener('focusin',check,{signal})
    const items=[]
    let sent=false
    try {
      show(t('Checking images…'),true)
      for (const file of files) {
        if (!check()) return
        await checkImage(file)
      }
      for (const [index,file] of files.entries()) {
        if (!check()) return
        show(mt('Uploading {current} of {total}…',{current:index+1,total:files.length}),true)
        sent=true
        items.push(await uploadImage(file,signal))
      }
      if (!check()) return
      const block=applyImages(plan,items,remember)
      if (!block) throw Error(formats())
      finish(block,!plan.target)
    } catch (error) {
      if (!signal.aborted) toast(esc((error instanceof Error?error.message:String(error))+(sent?' '+t('Completed uploads remain in Media.'):'')))
    } finally {
      observer.disconnect()
      if (signal.aborted) toast(esc(t('Upload cancelled.')+(sent?' '+t('Completed uploads remain in Media.'):'')))
      controller.abort()
      active=undefined
      clear()
    }
  }
  document.addEventListener('keydown',e=>{
    if (!active || e.key!=='Escape' || !available(context())) return
    e.preventDefault()
    e.stopPropagation()
    active.abort()
  },true)
  document.addEventListener('paste',e=>{
    if (e.defaultPrevented || editing(e.target)) return
    const files=mediaFiles(e.clipboardData)
    if (!files.length || !available(context())) return
    e.preventDefault()
    receive(files,context().selected)
  })
  for (const event of ['dragover','drop'] as const) document.addEventListener(event,e=>{
    const state=context(), data=e.dataTransfer
    if (!(e.target instanceof Element) || state.drag || !data?.types.includes('Files') || e.target.closest('input[type=file]')) return
    e.preventDefault()
    clear()
    if (active || !canvas.contains(e.target) || editing(e.target) || !available(state)) {
      data.dropEffect='none'
      return
    }
    const el=e.target.closest<HTMLElement>('[data-id]')
    const target=el?find(el.dataset.id)?.item:undefined
    if (el && !target) return
    const rect=el?.getBoundingClientRect()
    const ratio=rect?(e.clientY-rect.top)/rect.height:undefined
    if (event==='drop') return receive(mediaFiles(data),target,ratio)
    const count=Array.from(data.items).filter(item=>item.kind==='file').length || 1
    const plan=mediaPlan(state,target,target?parents(target):[],count,ratio)
    data.dropEffect=plan?'copy':'none'
    if (plan) {
      hover=el || canvas
      hover.classList.add('drag-'+(plan.target?'in':plan.action))
    }
    show(state.canUpload?hint(plan):t('Ask an editor to add media.'))
  })
  stage.addEventListener('dragleave',e=>{if (!(e.relatedTarget instanceof Node) || !stage.contains(e.relatedTarget)) clear()})
  document.addEventListener('dragend',clear)
}
