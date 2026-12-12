import type {Block,BlockItem,BlockOptions,BlockEditor,Photo,RenderOptions,InspectorOptions,Escape} from '../../types/blocks.ts'
import type {Duotone} from '../../types/design.ts'
import type {Site} from '../../types/content.ts'
import {bt} from '../editor/builder-i18n.ts'
import {thumbnail} from '../editor/editor-images.ts'
import {isPublic,permalink} from '../site/content.ts'
import {translate} from '../site/i18n.ts'
import {validTone,tonesFor,resolveTone,toneFilter} from '../site/tones.ts'

const ratios=['1:1','4:3','3:2','16:9','2:1','4:5','3:4','2:3','9:16']
export const photoRatio=(value:unknown)=>typeof value==='string' && ratios.includes(value)?value:'1:1'
const filters:Record<string,string>={
  none:'none',mono:'grayscale(1)',warm:'sepia(.35) saturate(1.2)',cool:'saturate(.85) hue-rotate(16deg)',
  vivid:'contrast(1.1) saturate(1.4)',faded:'contrast(.8) brightness(1.12) saturate(.72)',duotone:'none'
}
const validFocus=(point:unknown):point is number[]=>Array.isArray(point) && point.length===2 && point.every(n=>Number.isInteger(n) && n>=0 && n<=100)
const validRadius=(n:unknown)=>typeof n==='number' && Number.isInteger(n) && n>=0 && n<=500
const string=(value:unknown,max:number):value is string=>typeof value==='string' && value.length<=max
export function validPhoto(photo:unknown):photo is Photo|undefined {
  if (photo===undefined) return true
  if (!photo || Array.isArray(photo) || typeof photo!=='object') return false
  const valid:Record<string,(value:unknown)=>boolean>={
    focus:validFocus,fit:value=>typeof value==='string' && ['cover','contain','native'].includes(value),ratio:value=>typeof value==='string' && ratios.includes(value),
    radius:validRadius,look:value=>string(value,10) && Object.hasOwn(filters,value),duotone:validTone,
    action:value=>typeof value==='string' && ['none','expand','file','page','url'].includes(value),external:value=>typeof value==='boolean',
    url:value=>string(value,4096),pageId:value=>string(value,100) && /^[\w-]*$/.test(value),label:value=>string(value,250)
  }
  return Object.entries(photo).every(([key,value])=>Object.hasOwn(valid,key) && valid[key](value))
}

const pointText=(point:number[])=>point[0]+'% '+point[1]+'%'
export function coverPosition(photo:unknown) {
  if (!photo || typeof photo!=='object' || !('focus' in photo) || !validFocus(photo.focus)) return []
  const value=pointText(photo.focus)
  return ['background-position:'+value,'object-position:'+value]
}

const isPhotoRecord=(value:unknown):value is Partial<Record<keyof Photo,unknown>>=>!!value && typeof value==='object' && !Array.isArray(value)
export function photoStyle(photo:unknown,site?:Site,toneDefs?:Map<string,string>) {
  if (!isPhotoRecord(photo)) return ''
  const rules=[]
  if (photo.fit==='cover' || photo.fit==='contain') {
    const ratio=photoRatio(photo.ratio)
    rules.push('aspect-ratio:'+ratio.replace(':','/'),'object-fit:'+photo.fit)
  }
  if (validFocus(photo.focus)) rules.push('object-position:'+pointText(photo.focus))
  if (validRadius(photo.radius)) rules.push('border-radius:'+photo.radius+'px')
  if (photo.look==='duotone') rules.push('filter:'+toneFilter(resolveTone(photo.duotone,site),toneDefs))
  else if (typeof photo.look==='string' && Object.hasOwn(filters,photo.look)) rules.push('filter:'+filters[photo.look])
  return rules.length?' style="'+rules.join(';')+'"':''
}

export function photoLink(img:string,photo:Photo|undefined,src:string,description:string|undefined,{site,safeURL,escape:esc,edit}:Omit<RenderOptions,'mediaURL'>) {
  if (!photo?.action || photo.action==='none') return img
  if (photo.action==='expand') {
    if (edit) return img
    const label=translate(site,'Expand image')+(description?', '+description:'')
    return '<button type="button" data-expand-photo aria-label="'+esc(label)+'">'+img+'</button>'
  }
  let url,title
  if (photo.action==='file') {url=src;title=translate(site,'View original image')}
  if (photo.action==='url') url=photo.url
  if (photo.action==='page') {
    const target=site?.pages?.find(p=>p.id===photo.pageId && isPublic(p))
    if (target && site) {url=permalink(site,target);title=target.title}
  }
  const href=safeURL(url)
  if (!href || href==='#') return img
  const label=(photo.action!=='file' && photo.label) || description || title || url
  return '<a class="photo-link" href="'+href+'" aria-label="'+esc(label)+'"'+
    (photo.external?' target="_blank" rel="noopener noreferrer"':'')+'>'+img+'</a>'
}

function choices(key:string,label:string,value:string|undefined,items:string[][],esc:Escape) {
  return '<select aria-label="'+esc(bt(label))+'" data-photo-field="'+key+'">'+items.map(([id,title])=>
    '<option value="'+esc(id)+'" '+(id===value?'selected':'')+'>'+esc(id && (key==='pageId' || key==='tone')?title:bt(title))+'</option>').join('')+'</select>'
}

export function photoControls(b:BlockOptions,{field,escape:esc,site}:Pick<InspectorOptions,'field'|'escape'|'site'>) {
  const p=b.photo || {}, fit=p.fit || (b.crop?'cover':'native')
  const select=(key:string,label:string,value:string|undefined,items:string[][])=>field(label,choices(key,label,value,items,esc))
  let extra=''
  if(p.look==='duotone') {
    const selected=resolveTone(p.duotone,site)
    const presets=tonesFor(site)
    const linked=presets.some(t=>t.id===selected.id)
    extra=select('tone','Preset',linked?selected.id:'',[['','Custom'],...presets.map(t=>[t.id,t.name])])+
      '<div class="tone-pair">'+(['shadows','highlights'] as const).map(key=>'<label><input type="color" data-tone-color="'+key+
        '" value="'+selected[key]+'">'+bt(key==='shadows'?'Shadows':'Highlights')+'</label>').join('')+'</div>'+
      '<small class="sub">'+bt('Manage shared presets in Appearance → Color palette.')+'</small>'
  }
  return select('fit','Fit',fit,[['native','Original ratio'],['cover','Cover'],['contain','Contain']])+
    (fit==='native'?'':select('ratio','Aspect ratio',p.ratio || '1:1',ratios.map(r=>[r,r])))+
    field('Image radius','<div class="number"><input aria-label="'+bt('Image radius')+'" data-photo-field="radius" type="number" min="0" max="500" placeholder="Auto" value="'+
      esc(p.radius)+'"><span>px</span></div>')+
    select('look','Look',p.look || 'none',[['none','Original'],['duotone','Duotone'],['mono','Black & white'],['warm','Warm'],['cool','Cool'],['vivid','Vivid'],['faded','Faded']])+extra
}

export function photoLinkControls(b:BlockOptions,{field,escape:esc,site}:Pick<InspectorOptions,'field'|'escape'|'site'>,index?:number) {
  const p=b.photo || {}, gallery=b.type==='gallery', item=index!==undefined
  const actions=[['none','No action'],['expand','Expand image'],['file','Original file']]
  if (!gallery) actions.push(['page','Page or post'],['url','Custom URL'])
  if (item) actions.unshift(['','Gallery default'])
  const action=p.action || (item?'':'none')
  const label=gallery?'Image click':'On click'
  const input=(key:'url'|'label',title:string,limit:number)=>'<label>'+bt(title)+'<input data-photo-field="'+key+'" maxlength="'+limit+'" value="'+esc(p[key])+'"></label>'
  let html=field(label,choices('action',label,action,actions,esc))
  if (action==='url') html+=input('url','Destination',4096)+
    '<span class="sub">Use https://, /page, #anchor, mailto: or tel:. Unsupported links remain inactive.</span>'
  if (action==='page') {
    const pages=(site?.pages || []).filter(p=>isPublic(p)).map(p=>[p.id,p.title])
    html+='<label>'+bt('Destination')+choices('pageId','Destination',p.pageId,[['','Choose an entry'],...pages],esc)+'</label>'
  }
  if (action==='url' || action==='page') html+=input('label','Link label (optional)',250)
  if (['url','page','file'].includes(action)) html+=field('New tab','<input type="checkbox" aria-label="'+bt('Open in new tab')+'" data-photo-field="external" '+(p.external?'checked':'')+'>')
  return html
}

export function focalEditor(b:BlockOptions,{mediaURL,escape:esc,cover}:Pick<InspectorOptions,'mediaURL'|'escape'> & {cover?:string},index?:number) {
  const hero=b.type==='section'
  const src=mediaURL(hero?cover ?? b.slides?.[0]:b.src)
  const alternate=hero && (b.coverSource==='featured'||b.coverSource==='video')
  if (!src && !(alternate && b.coverSource==='video' && b.coverVideo)) return ''
  const point=validFocus(b.photo?.focus)?b.photo.focus:[50,50]
  const replace=hero?'data-action="replace:0"':'data-block-action="pick:'+(index ?? 0)+'"'
  const axis=(key:string,i:number)=>'<label>'+key+'<input type="number" min="0" max="100" aria-label="'+bt('Focal point')+' '+key+'" data-photo-axis="'+i+'" value="'+point[i]+'">%</label>'
  const help=esc(bt('Click or drag to choose a focal point. Arrow keys move it, Shift moves faster. Enter centers it.'))
  return '<div class="photo-focus"><div class="line-between"><span class="sub">'+bt('Focal point')+'</span>'+
    (alternate?'':'<button type="button" '+replace+'>'+bt('Replace image')+'</button>')+'</div>'+
    '<button type="button" class="photo-map" data-photo-map aria-label="'+bt('Focal point')+'" aria-description="'+help+'" title="'+help+'">'+
    (src?'<img loading="lazy" draggable="false" alt="" src="'+esc(thumbnail(src))+'">':'<span class="cover-focus-grid"></span>')+'<i style="left:'+point[0]+'%;top:'+point[1]+'%"></i></button>'+
    '<div class="photo-coords">'+axis('X',0)+axis('Y',1)+'<button type="button" data-photo-center aria-label="'+bt('Reset focal point')+'">'+bt('Reset')+'</button></div>'+
    (hero && !alternate && (b.slides?.length||0)>1?'<span class="sub">'+bt('Shared by all slides.')+'</span>':'')+'</div>'
}

const percent=(n:number)=>Math.max(0,Math.min(100,Math.round(n)))
function paintPoint(frame:Element,point:number[],editing?:Element) {
  const marker=frame.querySelector('i')!
  marker.style.left=point[0]+'%'
  marker.style.top=point[1]+'%'
  frame.closest('.photo-focus')!.querySelectorAll<HTMLInputElement>('[data-photo-axis]').forEach((el,i)=>{
    if (el!==editing) el.value=String(point[i])
  })
}

interface PhotoTarget {
  b:Block
  index?:number
  item:BlockItem
  point:number[]
}
export function installPhoto({right,canvas,selected,getSite,remember,changed,renderCanvas,renderRight}:BlockEditor) {
  let drag:(PhotoTarget & {id:number,frame:HTMLElement,layer?:HTMLElement|null,style?:string,value?:number[]})|null=null
  function target(el:Element):PhotoTarget {
    const b=selected()!, row=el.closest<HTMLElement>('[data-photo-index]')
    const index=row?Number(row.dataset.photoIndex):undefined
    const item=index===undefined?b:b.items![index]
    return {b,index,item,point:item.photo?.focus || [50,50]}
  }
  function set<K extends keyof Photo>({b,index,item}:PhotoTarget,key:K,value:Photo[K]|'',oneStep=false) {
    remember(oneStep?undefined:b.id+':photo:'+(index ?? '')+':'+key)
    if (value==='') {
      if (item.photo) delete item.photo[key]
      if (item.photo && !Object.keys(item.photo).length) delete item.photo
    } else {
      item.photo ??= {}
      item.photo[key]=value
    }
    changed(false)
    renderCanvas()
    if (key==='action' || key==='fit' || key==='look' || key==='duotone' && oneStep) {
      renderRight(true)
      const root=index===undefined?right:right.querySelector('[data-photo-index="'+index+'"]')
      root?.querySelector<HTMLElement>('[data-photo-field="'+(key==='duotone'?'tone':key)+'"]')?.focus({preventScroll:true})
    }
  }
  right.addEventListener('input',e=>{
    const el=e.target
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement)) return
    const key=el.dataset.photoField, axis=el.dataset.photoAxis
    if (axis!==undefined && el.value!=='') {
      const t=target(el), point=[...t.point]
      point[Number(axis)]=percent(+el.value)
      paintPoint(el.closest('.photo-focus')!.querySelector('.photo-map')!,point,el)
      set(t,'focus',point)
    } else if(key==='tone' || el.dataset.toneColor) {
      const t=target(el),site=getSite()
      const choice=key==='tone' && tonesFor(site).find(p=>p.id===el.value)
      const {shadows,highlights}=choice || resolveTone(t.item.photo?.duotone,site)
      const value:Duotone={shadows,highlights}
      if(choice) value.id=choice.id
      if(el.dataset.toneColor==='shadows'||el.dataset.toneColor==='highlights') {
        value[el.dataset.toneColor]=el.value
        right.querySelector<HTMLSelectElement>('[data-photo-field="tone"]')!.value=''
      }
      set(t,'duotone',value,key==='tone')
    } else if (key) {
      if (key==='external' && el instanceof HTMLInputElement) set(target(el),key,el.checked)
      else if (key==='radius' && el instanceof HTMLInputElement) set(target(el),key,el.value===''?'':Math.max(+el.min,Math.min(+el.max,Math.round(+el.value))))
      else if (key==='fit'||key==='look'||key==='ratio'||key==='action'||key==='label'||key==='url'||key==='pageId') set(target(el),key,el.value)
    }
  })
  right.addEventListener('change',e=>{
    const el=e.target
    if (!(el instanceof HTMLInputElement)) return
    if (el.dataset.photoAxis!==undefined) el.value=String(target(el).point[Number(el.dataset.photoAxis)])
    if (el.dataset.photoField==='radius') el.value=String(target(el).item.photo?.radius ?? '')
  })
  right.addEventListener('keydown',e=>{
    if (!(e.target instanceof Element)) return
    const frame=e.target.closest<HTMLElement>('[data-photo-map]')
    if (!frame || drag || !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) return
    e.preventDefault()
    const t=target(frame), point=[...t.point], axis=Number(['ArrowUp','ArrowDown'].includes(e.key))
    const step=e.shiftKey?10:1
    point[axis]=percent(point[axis]+(['ArrowUp','ArrowLeft'].includes(e.key)?-step:step))
    paintPoint(frame,point)
    set(t,'focus',point)
  })
  right.addEventListener('click',e=>{
    if (!(e.target instanceof Element)) return
    const reset=e.target.closest('[data-photo-center]')
    const frame=reset?reset.closest('.photo-focus')!.querySelector('.photo-map'):e.target.closest('[data-photo-map]')
    if (!frame || (!reset && e.detail!==0)) return
    paintPoint(frame,[50,50])
    set(target(frame),'focus',reset?'':[50,50],true)
  })
  // Preview on the current canvas element. Only commit the final point to the draft.
  function move(e:PointerEvent) {
    if (drag?.id!==e.pointerId) return
    const {frame,layer,b}=drag, rect=frame.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    drag.value=[percent((e.clientX-rect.left)*100/rect.width),percent((e.clientY-rect.top)*100/rect.height)]
    paintPoint(frame,drag.value)
    if (layer) {
      layer.style.objectPosition=pointText(drag.value)
      if (b.type==='section') layer.style.backgroundPosition=pointText(drag.value)
    }
  }
  function cancel() {
    if (!drag) return
    const {layer,style,frame,point}=drag
    drag=null
    if (layer) layer.style.cssText=style||''
    paintPoint(frame,point)
  }
  right.addEventListener('pointerdown',e=>{
    if (!(e.target instanceof Element)) return
    const frame=e.target.closest<HTMLElement>('[data-photo-map]')
    if (!frame || e.button!==0 || drag) return
    e.preventDefault()
    frame.focus({preventScroll:true})
    frame.setPointerCapture(e.pointerId)
    const t=target(frame), node=canvas.querySelector<HTMLElement>('[data-id="'+t.b.id+'"]')
    const layer=t.b.type==='section'?node:node?.querySelectorAll('img')[t.index ?? 0]
    drag={...t,id:e.pointerId,frame,layer,style:layer?.style.cssText}
    move(e)
  })
  right.addEventListener('pointermove',move)
  right.addEventListener('pointerup',e=>{
    if (drag?.id!==e.pointerId) return
    move(e)
    if (!drag.value || selected()!==drag.b) return cancel()
    const t=drag
    drag=null
    set(t,'focus',t.value!,true)
  })
  document.addEventListener('lostpointercapture',e=>{
    if (drag?.id===e.pointerId) cancel()
  })
  document.addEventListener('keydown',e=>{
    if (!drag || e.key!=='Escape') return
    e.preventDefault()
    e.stopPropagation()
    cancel()
  },true)
}
