let instance=0
export function mountMap(element:HTMLElement,signal:AbortSignal) {
  const root=element.querySelector<HTMLElement>('.plinth-map')!
  const viewport=root.querySelector<HTMLElement>('[data-viewport]')!
  const plane=root.querySelector<HTMLElement>('[data-plane]')!
  const pins=[...root.querySelectorAll<HTMLButtonElement>('[data-pin]')]
  const list=root.querySelector('ol')!
  const stops=[...list.querySelectorAll<HTMLButtonElement>('[data-stop]')]
  const status=root.querySelector<HTMLElement>('[role=status]')!
  const less=root.querySelector<HTMLButtonElement>('[data-less]')!
  const more=root.querySelector<HTMLButtonElement>('[data-more]')!
  const scale=root.querySelector<HTMLElement>('[data-scale]')!
  const reset=root.querySelector<HTMLButtonElement>('[data-reset]')!
  const route=root.querySelector<SVGSVGElement>('[data-route]')
  const toggle=root.querySelector<HTMLButtonElement>('[data-toggle]')
  const help=root.querySelector<HTMLElement>('[data-help]')!
  const prefix='plinth-map-'+(++instance)+'-'
  let zoom=1,current=-1
  function centre(pin:HTMLElement) {
    const point=pin.getBoundingClientRect(),frame=viewport.getBoundingClientRect()
    viewport.scrollLeft+=point.left+point.width/2-frame.left-frame.width/2
    viewport.scrollTop+=point.top+point.height/2-frame.top-frame.height/2
  }
  function select(index:number) {
    current=index
    for(let i=0;i<pins.length;i++) {
      for(const button of [pins[i],stops[i]]) {
        if(i===current) button.setAttribute('aria-current','location')
        else button.removeAttribute('aria-current')
      }
    }
    centre(pins[index])
    const row=stops[index].parentElement!.getBoundingClientRect(),box=list.getBoundingClientRect()
    if(row.top<box.top || row.bottom>box.bottom) list.scrollTop+=row.top-box.top
    status.textContent='Stop '+(current+1)+' of '+stops.length+' · '+stops[current].lastElementChild!.textContent
  }
  function magnify(value:number) {
    const next=Math.max(1,Math.min(4,value))
    const x=(viewport.scrollLeft+viewport.clientWidth/2)/plane.offsetWidth
    const y=(viewport.scrollTop+viewport.clientHeight/2)/plane.offsetHeight
    if(next>1 && zoom===1) viewport.style.aspectRatio=viewport.clientWidth+' / '+viewport.clientHeight
    if(next===1) viewport.style.removeProperty('aspect-ratio')
    zoom=next
    plane.style.width=zoom*100+'%'
    viewport.toggleAttribute('data-zoomed',zoom>1)
    less.disabled=zoom===1
    more.disabled=zoom===4
    scale.textContent=zoom*100+'%'
    if(zoom===1) viewport.scrollTo(0,0)
    else if(current>=0) centre(pins[current])
    else viewport.scrollTo(x*plane.offsetWidth-viewport.clientWidth/2,y*plane.offsetHeight-viewport.clientHeight/2)
  }
  function resetView() {
    magnify(1)
    current=-1
    for(const button of [...pins,...stops]) button.removeAttribute('aria-current')
    status.textContent='Map view reset.'
  }
  for(const [index,pin] of pins.entries()) {
    const stop=stops[index]
    pin.disabled=stop.disabled=false
    pin.id=prefix+'pin-'+index
    stop.parentElement!.id=prefix+'stop-'+index
    pin.setAttribute('aria-controls',stop.parentElement!.id)
    stop.setAttribute('aria-controls',pin.id)
    const description=stop.parentElement!.querySelector('p')
    if(description) {
      description.id=prefix+'directions-'+index
      pin.setAttribute('aria-describedby',description.id)
    }
    for(const button of [pin,stop]) button.addEventListener('click',()=>select(index),{signal})
  }
  if(route && toggle) toggle.addEventListener('click',()=>{
    const hidden=route.toggleAttribute('hidden')
    toggle.setAttribute('aria-pressed',String(!hidden))
  },{signal})
  less.disabled=true
  less.addEventListener('click',()=>magnify(zoom-.5),{signal})
  more.addEventListener('click',()=>magnify(zoom+.5),{signal})
  reset.addEventListener('click',resetView,{signal})
  viewport.tabIndex=0
  help.id=prefix+'help'
  viewport.setAttribute('aria-describedby',help.id)
  viewport.addEventListener('keydown',event=>{
    if(event.ctrlKey || event.metaKey || event.altKey) return
    switch(event.key) {
      case '+':case '=': magnify(zoom+.5);break
      case '-': magnify(zoom-.5);break
      case 'Home': resetView();break
      case 'ArrowLeft':viewport.scrollLeft-=60;break
      case 'ArrowRight':viewport.scrollLeft+=60;break
      case 'ArrowUp':viewport.scrollTop-=60;break
      case 'ArrowDown':viewport.scrollTop+=60;break
      default:return
    }
    event.preventDefault()
  },{signal})

  // Touch and trackpad users can scroll the zoomed plan natively.
  let drag:{left:number;top:number}|undefined
  viewport.addEventListener('pointerdown',event=>{
    if(event.pointerType!=='mouse' || event.button!==0 || zoom===1 ||
      !(event.target instanceof Element) || event.target.closest('button')) return
    viewport.setPointerCapture(event.pointerId)
    drag={left:viewport.scrollLeft+event.clientX,top:viewport.scrollTop+event.clientY}
    viewport.setAttribute('data-dragging','')
  },{signal})
  viewport.addEventListener('pointermove',event=>{
    if(drag && viewport.hasPointerCapture(event.pointerId)) viewport.scrollTo(drag.left-event.clientX,drag.top-event.clientY)
  },{signal})
  viewport.addEventListener('lostpointercapture',()=>{
    drag=undefined
    viewport.removeAttribute('data-dragging')
  },{signal})
  root.querySelector<HTMLElement>('[data-tools]')!.hidden=false
  help.hidden=false
}
