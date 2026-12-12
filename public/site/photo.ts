import {translate} from './i18n.ts'

export function swipeStep(dx:number,dy:number,elapsed:number,width:number) {
  const distance=Math.abs(dx)
  const threshold=Math.min(112,Math.max(48,width*.18))
  const flick=distance>=32 && distance>=elapsed*.6
  if (distance<1.5*Math.abs(dy) || (distance<threshold && !flick)) return 0
  return dx<0?1:-1
}

export function expandPhoto(trigger:HTMLElement) {
  if (!trigger.isConnected || document.querySelector('dialog.photo-viewer[open]')) return
  const gallery=trigger.closest('.gallery-grid')
  const buttons=gallery?[...gallery.querySelectorAll<HTMLElement>('[data-expand-photo]')]:[trigger]
  let index=buttons.indexOf(trigger)
  const viewer=document.createElement('dialog')
  const t=(key:string,values?:Record<string,string|number>)=>translate(document.documentElement.lang,key,values)
  viewer.className='photo-viewer'
  viewer.setAttribute('aria-label',t('Image viewer'))
  viewer.innerHTML='<button type="button" class="photo-close" autofocus aria-label="'+t('Close image')+'">×</button>'+
    '<figure><div class="photo-stage"><div class="photo-track"></div></div><figcaption role="status" aria-atomic="true"></figcaption></figure>'+
    (buttons.length>1?'<button type="button" class="photo-prev" aria-label="'+t('Previous photo')+'">‹</button>'+
      '<button type="button" class="photo-next" aria-label="'+t('Next photo')+'">›</button>':'')
  const stage=viewer.querySelector<HTMLElement>('.photo-stage')!,track=stage.querySelector<HTMLElement>('.photo-track')!,caption=viewer.querySelector('figcaption')!
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const sourceAt=(step:number)=>buttons[(index+step+buttons.length)%buttons.length].querySelector('img')!
  const translateX=(x:number)=>'translateX('+x+'px)'
  let current:HTMLDivElement|undefined
  let preview:(HTMLDivElement & {step:number})|null=null
  let animation:Animation|null=null
  let drag:{id:number,x:number,y:number,time:number,width:number,offset:number}|null=null
  function reset() {
    drag=null
    animation?.cancel()
    animation=null
    track.style.transform=''
    for (const slide of [...track.children]) if (slide!==current) slide.remove()
    preview=null
  }
  function slideFrom(x:number) {
    track.style.transform=''
    if (!x || reduced.matches || !track.animate) return reset()
    const job=track.animate([{transform:translateX(x)},{transform:translateX(0)}],
      {duration:240,easing:'cubic-bezier(.22,.75,.24,1)'})
    animation=job
    job.onfinish=()=>{if (animation===job) reset()}
  }
  // Draw only decoded thumbnails while dragging. Request an original only after committing.
  function peek(step:number) {
    if (preview?.step===step) return
    preview?.remove()
    const source=sourceAt(step)
    preview=Object.assign(document.createElement('div'),{step})
    preview.className='photo-slide'
    preview.setAttribute('aria-hidden','true')
    preview.style.transform='translateX('+step*100+'%)'
    track.append(preview)
    if (!source.complete || !source.naturalWidth) return
    const canvas=document.createElement('canvas')
    const scale=Math.min(1,1024/Math.max(source.naturalWidth,source.naturalHeight))
    canvas.width=Math.max(1,Math.round(source.naturalWidth*scale))
    canvas.height=Math.max(1,Math.round(source.naturalHeight*scale))
    canvas.setAttribute('aria-hidden','true')
    canvas.style.filter=source.style.filter
    canvas.getContext('2d')?.drawImage(source,0,0,canvas.width,canvas.height)
    preview.append(canvas)
  }
  function show(step:number,offset=0) {
    const source=sourceAt(step)
    if (step && !reduced.matches) peek(step)
    const incoming=preview?.step===step?preview:document.createElement('div')
    reset()
    if (current) {
      current.setAttribute('aria-hidden','true')
      current.style.transform='translateX('+(-step*100)+'%)'
    }
    current=incoming
    current.className='photo-slide'
    current.removeAttribute('aria-hidden')
    current.style.transform=''
    track.append(current)
    index=(index+step+buttons.length)%buttons.length
    const text=source.closest('figure')?.querySelector('figcaption')?.textContent
    const count=buttons.length>1?t('{current} of {total}',{current:index+1,total:buttons.length}):''
    caption.textContent=[count,text].filter(Boolean).join(' · ')
    const picture=new Image()
    picture.alt=source.alt
    picture.style.filter=source.style.filter
    picture.onload=()=>incoming.querySelector('canvas')?.remove()
    picture.onerror=()=>{
      if (current!==incoming) return
      incoming.textContent=source.alt
      caption.textContent=[count,t('Image unavailable'),text].filter(Boolean).join(' · ')
    }
    incoming.append(picture)
    picture.src=source.src
    slideFrom(offset+step*stage.clientWidth)
  }
  viewer.onclick=e=>{
    if(!(e.target instanceof Element)) return
    if (e.target===viewer || e.target.closest('.photo-close')) viewer.close()
    else if (e.target.closest('.photo-prev')) show(-1)
    else if (e.target.closest('.photo-next')) show(1)
  }
  viewer.onkeydown=e=>{
    if (buttons.length<2 || !['ArrowLeft','ArrowRight'].includes(e.key)) return
    e.preventDefault()
    show(e.key==='ArrowLeft'?-1:1)
  }
  if (buttons.length>1) {
    function cancel() {
      if (!drag) return
      const {offset}=drag
      drag=null
      slideFrom(offset)
    }
    viewer.onpointerdown=e=>{
      if (e.pointerType!=='touch') return
      if (!e.isPrimary) return cancel()
      if (!(e.target instanceof Node) || !stage.contains(e.target) || !stage.classList.contains('swipe')) return
      reset()
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp,width:stage.clientWidth,offset:0}
      stage.setPointerCapture(e.pointerId)
    }
    stage.onpointermove=e=>{
      if (drag?.id!==e.pointerId) return
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y
      if (!drag.offset && Math.abs(dx)<8 && Math.abs(dy)<8) return
      if (Math.abs(dx)<1.5*Math.abs(dy)) return cancel()
      if (reduced.matches) return
      drag.offset=Math.min(drag.width,Math.max(-drag.width,dx))
      peek(dx<0?1:-1)
      track.style.transform=translateX(drag.offset)
    }
    stage.onpointerup=e=>{
      if (drag?.id!==e.pointerId) return
      const step=swipeStep(e.clientX-drag.x,e.clientY-drag.y,e.timeStamp-drag.time,drag.width)
      if (step) show(step,drag.offset)
      else cancel()
    }
    stage.onpointercancel=stage.onlostpointercapture=e=>{if (drag?.id===e.pointerId) cancel()}
  }
  function syncZoom() {
    reset()
    stage.classList.toggle('swipe',buttons.length>1 && (window.visualViewport?.scale??1)<=1.01)
  }
  syncZoom()
  window.visualViewport?.addEventListener('resize',syncZoom)
  reduced.addEventListener('change',reset)
  viewer.onclose=()=>{
    window.visualViewport?.removeEventListener('resize',syncZoom)
    reduced.removeEventListener('change',reset)
    reset()
    viewer.remove()
    trigger.focus({preventScroll:true})
  }
  document.body.append(viewer)
  show(0)
  viewer.showModal()
}
