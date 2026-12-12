// The editor replaces its preview on each redraw, including any running timers.
let current:AbortController|undefined

export function mountCarousels(root:ParentNode) {
  current?.abort()
  const lists=root.querySelectorAll<HTMLElement>('.entry-carousel:has(> .carousel-controls > [data-carousel=play])')
  if(!lists.length) return
  current=new AbortController()
  const {signal}=current
  for(const list of lists) {
    const slides=list.querySelectorAll<HTMLElement>(':scope > .loop-set')
    const controls=list.querySelector<HTMLElement>(':scope > .carousel-controls')!
    const dots=controls.querySelectorAll<HTMLButtonElement>('[data-carousel="select"]')
    const play=controls.querySelector<HTMLButtonElement>('[data-carousel="play"]')!
    const status=controls.querySelector<HTMLElement>('.carousel-status')!
    let index=0
    let timer:number|undefined
    function show(next:number) {
      slides[index].hidden=true
      dots[index]?.removeAttribute('aria-current')
      index=(next+slides.length)%slides.length
      slides[index].hidden=false
      dots[index]?.setAttribute('aria-current','true')
      status.textContent=slides[index].getAttribute('aria-label')
    }
    function rotate(on=false) {
      if(timer!==undefined) window.clearInterval(timer)
      timer=on?window.setInterval(()=>show(index+1),7000):undefined
      status.setAttribute('aria-live',on?'off':'polite')
      play.toggleAttribute('data-playing',on)
      play.setAttribute('aria-label',on?play.dataset.pause!:play.dataset.play!)
    }
    const stop=()=>rotate(false)
    signal.addEventListener('abort',stop,{once:true})
    document.addEventListener('visibilitychange',stop,{signal})
    list.addEventListener('focusin',event=>{
      if(event.target!==play) stop()
    },{signal})
    list.addEventListener('pointerenter',event=>{
      if(event.pointerType==='mouse') stop()
    },{signal})
    controls.addEventListener('click',event=>{
      if(!(event.target instanceof Element)) return
      const button=event.target.closest<HTMLButtonElement>('[data-carousel]')
      if(!button) return
      if(button===play) return rotate(timer===undefined)
      stop()
      if(button.dataset.carousel==='select') show([...dots].indexOf(button))
      else show(index+(button.dataset.carousel==='previous'?-1:1))
    },{signal})
    controls.addEventListener('keydown',event=>{
      if(event.altKey || event.ctrlKey || event.metaKey || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return
      event.preventDefault()
      stop()
      const forward=(event.key==='ArrowRight')!==(getComputedStyle(list).direction==='rtl')
      show(event.key==='Home'?0:event.key==='End'?slides.length-1:index+(forward?1:-1))
      if(event.target instanceof HTMLElement && event.target.dataset.carousel==='select') dots[index]?.focus()
    },{signal})
    let start:Touch|undefined
    list.addEventListener('touchstart',event=>{
      start=event.touches.length===1?event.touches[0]:undefined
    },{signal,passive:true})
    list.addEventListener('touchend',event=>{
      if(!start) return
      const end=event.changedTouches[0]
      const dx=end.clientX-start.clientX,dy=end.clientY-start.clientY
      start=undefined
      if(Math.abs(dx)<Math.max(40,Math.abs(dy)*1.5)) return
      stop()
      show(index+((dx<0)!==(getComputedStyle(list).direction==='rtl')?1:-1))
    },{signal,passive:true})
  }
}
