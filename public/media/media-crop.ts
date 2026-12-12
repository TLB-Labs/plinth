export type Crop={x:number,y:number,w:number,h:number}
// All geometry stays in original image pixels. Round only after applying a drag
// to its starting rectangle so small pointer movements aren't lost to scaling.
const clamp=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,Math.round(value)))

function fit(width:number,height:number,ratio:number,wanted:number) {
  const w=clamp(wanted,1,Math.min(width,Math.max(1,Math.round(height*ratio))))
  return {w,h:clamp(w/ratio,1,height)}
}

export function centeredCrop(width:number,height:number,ratio:number) {
  const {w,h}=fit(width,height,ratio,width)
  return {x:Math.floor((width-w)/2),y:Math.floor((height-h)/2),w,h}
}

export function dragCrop(rect:Crop,edge:string|undefined,dx:number,dy:number,width:number,height:number,ratio:number) {
  const {x,y,w,h}=rect
  if(!edge) return {x:clamp(x+dx,0,width-w),y:clamp(y+dy,0,height-h),w,h}
  const west=edge.includes('w'), north=edge.includes('n')
  const horizontal=west || edge.includes('e'), vertical=north || edge.includes('s')
  const maxW=west?x+w:horizontal?width-x:width
  const maxH=north?y+h:vertical?height-y:height
  const dw=west?-dx:dx, dh=north?-dy:dy
  let nextW=horizontal?clamp(w+dw,1,maxW):w
  let nextH=vertical?clamp(h+dh,1,maxH):h
  if(ratio && !horizontal) {
    const size=fit(maxH,maxW,1/ratio,h+dh)
    nextW=size.h
    nextH=size.w
  } else if(ratio) {
    // A corner follows the pointer projected onto the locked diagonal.
    const change=vertical?(dw*ratio+dh)*ratio/(ratio*ratio+1):dw
    const size=fit(maxW,maxH,ratio,w+change)
    nextW=size.w
    nextH=size.h
  }
  return {
    x:west?x+w-nextW:horizontal?x:clamp(x+(w-nextW)/2,0,width-nextW),
    y:north?y+h-nextH:vertical?y:clamp(y+(h-nextH)/2,0,height-nextH),
    w:nextW,h:nextH
  }
}

export function cropSelection(box:HTMLElement,width:number,height:number,ratio:()=>number,change:(rect:Crop)=>void) {
  let rect:Crop,drag:{id:number,x:number,y:number,edge?:string,rect:Crop,bounds:DOMRect}|null=null
  function update(next:Crop) {
    rect=next
    const {x,y,w,h}=next
    Object.assign(box.style,{left:x/width*100+'%',top:y/height*100+'%',width:w/width*100+'%',height:h/height*100+'%'})
  }
  box.onpointerdown=e=>{
    if(drag || !e.isPrimary || e.button!==0) return
    e.preventDefault()
    box.focus({preventScroll:true})
    box.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,edge:e.target instanceof HTMLElement?e.target.dataset.edge:undefined,rect,bounds:box.parentElement!.getBoundingClientRect()}
  }
  box.onpointermove=e=>{
    if(e.pointerId!==drag?.id) return
    const dx=(e.clientX-drag.x)*width/drag.bounds.width
    const dy=(e.clientY-drag.y)*height/drag.bounds.height
    change(dragCrop(drag.rect,drag.edge,dx,dy,width,height,ratio()))
  }
  box.onlostpointercapture=box.onpointerup=box.onpointercancel=e=>{
    if(e.pointerId===drag?.id) drag=null
  }
  box.onkeydown=e=>{
    if(drag || e.metaKey || e.ctrlKey || e.altKey) return
    const dx=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft')
    const dy=Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp')
    if(!dx && !dy) return
    e.preventDefault()
    change(dragCrop(rect,e.shiftKey?(dx?'e':'s'):'',dx,dy,width,height,ratio()))
  }
  return update
}
