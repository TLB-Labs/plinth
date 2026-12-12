import type {Block,BlockStyle} from '../../types/blocks.ts'
import {colorFields,gradientKeys} from './design.ts'

type Viewport={device:string,custom:number,preview:boolean}
type ResizeKey='width'|'minHeight'
type ResizeDrag={key:ResizeKey,target:HTMLElement,box:ReturnType<typeof geometry>,id:number,x:number,y:number,factor:number,style:string,value?:number}

export function canvasSize(available:number,device:string,zoom=0,custom=0) {
  const width=custom || (device==='Mobile'?390:device==='Tablet'?768:Math.max(1000,Math.floor(available)))
  return {width,scale:zoom?zoom/100:Math.min(1,Math.max(1,available)/width)}
}

export function viewportSize(value:number) {
  const width=Math.max(280,Math.min(2560,Math.round(value)))
  return {width,device:width>900?'Desktop':width>580?'Tablet':'Mobile'}
}

// The width is a viewing preference. Never write it to the selected block.
export function installViewport({paper,stage,views,handles,current,apply}:{
  paper:HTMLElement,stage:HTMLElement,views:HTMLElement,handles:HTMLElement
  current:()=>Viewport,apply:(size:{device:string,width:number})=>void
}) {
  let drag:(Viewport & {width:number,x:number,id:number,button:HTMLElement,factor:number})|null=null
  const controls=handles.querySelectorAll<HTMLElement>('[data-edge]')
  function position() {
    const {device,custom,preview}=current()
    const box=paper.getBoundingClientRect(),frame=stage.getBoundingClientRect()
    const width=paper.offsetWidth
    const field=views.querySelector<HTMLInputElement>('#canvas-width')
    if(field && document.activeElement!==field) field.value=String(width)
    for(const control of controls) {
      const left=control.dataset.edge==='left'
      const x=left?box.left-12:box.right+12
      control.hidden=!drag && ((!preview && (device==='Desktop' && !custom || frame.width<420)) ||
        x<frame.left-13 || x>frame.right+13)
      control.style.left=Math.max(frame.left+10,Math.min(frame.right-10,x))+'px'
      control.style.top=(frame.top+frame.height/2)+'px'
      control.setAttribute('aria-valuenow',String(width))
      control.setAttribute('aria-valuetext',width+' pixels, '+device)
    }
  }
  stage.addEventListener('scroll',position,{passive:true})
  views.addEventListener('change',e=>{
    if(!(e.target instanceof HTMLInputElement) || e.target.id!=='canvas-width') return
    const field=e.target
    if(field.value) {
      const size=viewportSize(field.valueAsNumber)
      field.value=String(size.width)
      apply(size)
    } else field.value=String(paper.offsetWidth)
  })
  views.addEventListener('keydown',e=>{
    if(!(e.target instanceof HTMLInputElement) || e.target.id!=='canvas-width' || !['Escape','Enter'].includes(e.key)) return
    e.preventDefault()
    if(e.key==='Escape') e.target.value=String(paper.offsetWidth)
    e.target.blur()
  })
  handles.addEventListener('pointerdown',e=>{
    const button=e.target instanceof Element && e.target.closest<HTMLElement>('[data-edge]')
    if(!button || drag || e.button!==0) return
    e.preventDefault()
    const width=paper.offsetWidth
    drag={...current(),width,x:e.clientX,id:e.pointerId,button,
      factor:(button.dataset.edge==='left'?-2:2)*width/paper.getBoundingClientRect().width}
    button.setPointerCapture(e.pointerId)
    button.classList.add('dragging')
  })
  handles.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id) return
    const size=viewportSize(drag.width+(e.clientX-drag.x)*drag.factor)
    if(size.width!==paper.offsetWidth) apply(size)
  })
  function finish(cancel:boolean) {
    if (!drag) return
    const {button,device,custom}=drag
    drag=null
    button.classList.remove('dragging')
    if(cancel) apply({device,width:custom})
    else position()
  }
  handles.addEventListener('pointerup',e=>{if(e.pointerId===drag?.id) finish(false)})
  handles.addEventListener('lostpointercapture',e=>{if(e.pointerId===drag?.id) finish(true)})
  document.addEventListener('keydown',e=>{
    if(drag && e.key==='Escape') {
      e.preventDefault()
      finish(true)
    }
  },true)
  handles.addEventListener('keydown',e=>{
    const step=e.shiftKey?10:1
    const key={ArrowLeft:-step,ArrowDown:-step,ArrowRight:step,ArrowUp:step,Home:-2560,End:2560}[e.key]
    if(!key) return
    e.preventDefault()
    apply(viewportSize(paper.offsetWidth+key))
  })
  return position
}

export const styleKeys=['padding','gap','minHeight','width','align','justify','size','font','leading','weight',
  'textAlign','radius','color','bg','row','grid','outline','overlay','margin','borderWidth','borderStyle',
  'borderColor','shadow','maxWidth','contentWidth','selfAlign','tracking','layoutMode','wrap',
  'gridColumns','gridPattern','gridSpan','gridRowSpan','rowGap','fullHeight','stickToTop','stickyOffset',
  'textShadow','textFill','fillStart','fillEnd','fillAngle','colorRef','bgRef','borderColorRef','fillStartRef','fillEndRef',...gradientKeys] as const

function override<K extends keyof BlockStyle>(target:BlockStyle,layer:BlockStyle,key:K) {
  if (layer[key]!=null) target[key]=layer[key]
}
export function deviceStyle<T extends Partial<Block>>(item:T,device:string):T & BlockStyle {
  if (device==='Desktop') return item
  const result={...item}
  for (const layer of [item.tablet,device==='Mobile' && item.mobile]) {
    if (!layer) continue
    if (layer.gridColumns!=null) result.gridPattern='equal'
    for(const key of colorFields) if(layer[key]!=null) delete result[`${key}Ref`]
    for (const key of styleKeys) override(result,layer,key)
  }
  return result
}

export function deviceHidden(item:Partial<Block>,device:string) {
  return !!(item.hidden || (device==='Desktop'?item.hideDesktop:item[device==='Mobile'?'mobile':'tablet']?.hidden))
}

const limits:Record<ResizeKey,[number,number,string]>={width:[1,100,'%'],minHeight:[0,2000,'px']}
export function resizeValue(key:ResizeKey,raw:number,coarse=false,exact=false) {
  const [min,max]=limits[key]
  const step=key==='width'?(coarse?5:1):(coarse?16:4)
  let value=exact?Math.round(raw):Math.round(raw/step)*step
  if (key==='width' && !coarse && !exact) {
    value=[25,33,50,67,75,100].find(stop=>Math.abs(stop-raw)<=1.25) ?? value
  }
  return Math.max(min,Math.min(max,value))
}

// Width percentages in a grid refer to the occupied tracks, including the
// gaps between them. Match the anchored edge even when tracks are unequal.
export function gridCellWidth(tracks:number[],gap:number,span:number,point:number,edge:number) {
  let x=0, best=Infinity, width=0
  for (let i=0;i+span<=tracks.length;i++) {
    const size=tracks.slice(i,i+span).reduce((sum,n)=>sum+n,gap*(span-1))
    const distance=Math.abs(point-(x+size*edge))
    if (distance<best) { best=distance; width=size }
    x+=tracks[i]+gap
  }
  return width
}

function geometry(target:HTMLElement,paper:HTMLElement,device:string) {
  const parent=target.parentElement!
  const css=getComputedStyle(parent)
  let width=Math.max(1,parent.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight))
  const heightUnit=device==='Desktop'?paper.offsetWidth/1000:1
  const item=getComputedStyle(target)
  const grid=css.display==='grid'
  const self=grid?item.justifySelf:item.alignSelf
  const row=css.display==='flex' && css.flexDirection==='row'
  const alignment=row?css.justifyContent:self==='auto'?(grid?css.justifyItems:css.alignItems):self
  const end=['end','flex-end'].includes(alignment), rtl=css.direction==='rtl'
  const left=end!==rtl
  if (grid) {
    const tracks=css.gridTemplateColumns.split(' ').map(parseFloat)
    const span=Number(item.gridColumnStart.match(/^span (\d+)$/)?.[1]) || 1
    const offset=rtl?parent.clientWidth-target.offsetLeft-target.offsetWidth-parseFloat(css.paddingRight):
      target.offsetLeft-parseFloat(css.paddingLeft)
    const edge=end?1:alignment==='center'?0.5:0
    width=gridCellWidth(tracks,parseFloat(css.columnGap)||0,span,offset+edge*target.offsetWidth,edge) || width
  }
  return {width:100*target.offsetWidth/width,minHeight:target.offsetHeight/heightUnit,
    heightUnit,widthUnit:width/100,left,center:alignment==='center'}
}

export function resizeHandles(target:HTMLElement,paper:HTMLElement,device:string,section:boolean) {
  const box=geometry(target,paper,device)
  function handle(key:ResizeKey,label:string,orientation:string) {
    const [min,max,unit]=limits[key]
    const value=resizeValue(key,box[key],false,true)
    return '<span class="handle'+(key==='width' && box.left?' from-left':'')+'" data-resize="'+key+
      '" role="slider" tabindex="0" title="'+label+'" aria-label="'+label+'" aria-orientation="'+orientation+
      '" aria-valuemin="'+min+'" aria-valuemax="'+max+'" aria-valuenow="'+value+'" aria-valuetext="'+value+unit+'"></span>'
  }
  return handle('width','Resize width','horizontal')+(section?handle('minHeight','Resize minimum height','vertical'):'')
}

// Preview on the element only. The editor records one history entry on release.
export function installResize({selection,paper,current,markSelection,commit}:{
  selection:HTMLElement,paper:HTMLElement,current:()=>{target?:HTMLElement|null,device:string}
  markSelection:()=>void,commit:(key:ResizeKey,value:number,keyboard:boolean)=>void
}) {
  let drag:ResizeDrag|null=null
  selection.addEventListener('pointerdown',e=>{
    if (!(e.target instanceof HTMLElement)) return
    const key=e.target.dataset.resize
    if (key!=='width' && key!=='minHeight') return
    if (drag || e.button!==0) return
    const {target,device}=current()
    if (!target) return
    e.preventDefault()
    const box=geometry(target,paper,device)
    const scale=paper.getBoundingClientRect().width/paper.offsetWidth
    const factor=key==='width'?(box.left?-1:1)*(box.center?2:1)/box.widthUnit:1/box.heightUnit
    drag={key,target,box,id:e.pointerId,x:e.clientX,y:e.clientY,factor:factor/scale,style:target.style.cssText}
    selection.setPointerCapture(e.pointerId)
    selection.dataset.drag=key
  })
  selection.addEventListener('pointermove',e=>{
    if (drag?.id!==e.pointerId) return
    const {key,box,target,x,y,factor}=drag
    const diff=key==='width'?e.clientX-x:e.clientY-y
    if (drag.value===undefined && Math.abs(diff)<2) return
    const value=resizeValue(key,box[key]+diff*factor,e.shiftKey,e.altKey)
    if (drag.value===value) return
    drag.value=value
    if (key==='width') {
      target.style.setProperty('width',value+'%','important')
      target.style.setProperty('--box-width',value+'%','important')
      target.style.setProperty('flex','0 1 auto','important')
    } else target.style.setProperty('min-height',value*box.heightUnit+'px','important')
    selection.dataset.measure=value+limits[key][2]
    markSelection()
  })
  function finish(accept:boolean) {
    if (!drag) return
    const {key,value,target,style}=drag
    drag=null
    delete selection.dataset.drag
    delete selection.dataset.measure
    target.style.cssText=style
    if (accept && value!==undefined && current().target===target) commit(key,value,false)
    else markSelection()
  }
  for (const event of ['pointerup','pointercancel','lostpointercapture'] as const) {
    selection.addEventListener(event,e=>{if (drag?.id===e.pointerId) finish(event==='pointerup')})
  }
  document.addEventListener('keydown',e=>{
    if (!drag || e.key!=='Escape') return
    e.preventDefault()
    e.stopPropagation()
    finish(false)
  },true)
  selection.addEventListener('keydown',e=>{
    if (!(e.target instanceof HTMLElement)) return
    const key=e.target.dataset.resize
    if (key!=='width' && key!=='minHeight') return
    if (drag || !['Home','End','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return
    e.preventDefault()
    const current=Number(e.target.getAttribute('aria-valuenow'))
    const delta=(['ArrowRight','ArrowUp'].includes(e.key)?1:-1)*(e.shiftKey?10:1)
    const value=e.key==='Home'?limits[key][0]:e.key==='End'?limits[key][1]:resizeValue(key,current+delta,false,true)
    if (value!==current) commit(key,value,true)
  })
}
