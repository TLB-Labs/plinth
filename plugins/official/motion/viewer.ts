import {createScene} from './scene.ts'

const radians=Math.PI/180
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n))
const icon=(path:string)=>'<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="'+path+'"/></svg>'

export async function startViewer(stage:HTMLElement,parent:AbortSignal) {
  const options:Record<string,string>=JSON.parse(stage.dataset.motion!)
  const poster=stage.querySelector<HTMLElement>('.motion-poster')!
  const canvas=document.createElement('canvas')
  const controller=new AbortController()
  const {signal}=controller
  const stop=()=>controller.abort()
  parent.addEventListener('abort',stop,{once:true,signal})
  canvas.addEventListener('webglcontextlost',stop,{signal})
  const scene=await createScene(canvas,options,signal)
  if(signal.aborted) return scene.dispose()

  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const scroll=options.motion==='scroll'
  const direction=options.reverse==='true'?-1:1
  const start=Number(options.angle)
  const scale=Number(options.scale)
  let yaw=start,tilt=0,zoom=scale
  let playing=!reduced.matches && options.motion!=='manual'
  let visible=false,frame=0,previous=0,resize=true

  canvas.tabIndex=0
  canvas.setAttribute('role','group')
  canvas.setAttribute('aria-label',poster.getAttribute('aria-label')!)
  canvas.setAttribute('aria-description','Drag or use the arrow keys to rotate. Plus and minus zoom. Space toggles motion. Home resets the view.')
  const controls=document.createElement('div')
  controls.className='motion-tools'
  controls.hidden=true
  function button(label:string,path:string,action:()=>void) {
    const node=document.createElement('button')
    node.type='button'
    node.setAttribute('aria-label',node.title=label)
    node.innerHTML=icon(path)
    node.addEventListener('click',action,{signal})
    controls.append(node)
    return node
  }
  const toggle=button('','',()=>setPlaying(!playing))
  const hint=document.createElement('span')
  hint.textContent='Drag to rotate'
  controls.append(hint)
  const out=button('Zoom out','M5 12h14',()=>magnify(-10))
  const level=document.createElement('output')
  level.setAttribute('aria-label','Zoom')
  controls.append(level)
  const plus=button('Zoom in','M5 12h14M12 5v14',()=>magnify(10))
  button('Reset view','M3 5v6h6M3 11a9 9 0 1 1 2 7',reset)

  function request() {
    if(!frame && visible && !document.hidden && !signal.aborted) frame=requestAnimationFrame(draw)
  }
  function draw(now:number) {
    frame=0
    if(resize) {
      scene.resize()
      resize=false
    }
    if(playing && scroll) {
      const rect=stage.getBoundingClientRect()
      const progress=clamp((innerHeight-rect.top)/(innerHeight+rect.height),0,1)
      yaw=start+direction*progress*Number(options.travel)
    } else if(playing && previous) {
      yaw+=direction*Math.min(now-previous,100)*.36/Number(options.duration)
    }
    previous=now
    try {
      scene.draw(yaw*radians,tilt*radians,zoom/100)
    } catch {
      return stop()
    }
    if(!poster.hidden) {
      poster.hidden=true
      controls.hidden=false
    }
    if(playing && !scroll) request()
  }
  function setPlaying(on:boolean) {
    playing=on
    previous=0
    toggle.setAttribute('aria-label',toggle.title=playing?'Pause motion':'Play motion')
    toggle.innerHTML=icon(playing?'M8 5v14M16 5v14':'M7 4l12 8-12 8Z')
    request()
  }
  function magnify(by:number) {
    zoom=clamp(zoom+by,40,200)
    out.disabled=zoom===40
    plus.disabled=zoom===200
    level.value=zoom+'%'
    request()
  }
  function reset() {
    yaw=start
    tilt=0
    zoom=scale
    magnify(0)
    setPlaying(false)
  }
  function orbit(dx:number,dy:number) {
    if(playing) setPlaying(false)
    yaw+=dx
    tilt=clamp(tilt+dy,-90,90)
    request()
  }
  canvas.addEventListener('keydown',event=>{
    if(event.altKey || event.ctrlKey || event.metaKey) return
    switch(event.key) {
      case 'ArrowLeft': orbit(-10,0); break
      case 'ArrowRight': orbit(10,0); break
      case 'ArrowUp': orbit(0,-10); break
      case 'ArrowDown': orbit(0,10); break
      case '+': case '=': magnify(10); break
      case '-': magnify(-10); break
      case ' ': setPlaying(!playing); break
      case 'Home': reset(); break
      default: return
    }
    event.preventDefault()
  },{signal})
  let x=0,y=0
  canvas.addEventListener('pointerdown',event=>{
    if(!event.isPrimary || event.button!==0) return
    canvas.setPointerCapture(event.pointerId)
    x=event.clientX
    y=event.clientY
  },{signal})
  canvas.addEventListener('pointermove',event=>{
    if(!event.isPrimary || !canvas.hasPointerCapture(event.pointerId)) return
    orbit((event.clientX-x)*.5,(event.clientY-y)*.5)
    x=event.clientX
    y=event.clientY
  },{signal})

  function visibility() {
    cancelAnimationFrame(frame)
    previous=frame=0
    request()
  }
  const intersection=new IntersectionObserver(entries=>{
    visible=entries[entries.length-1].isIntersecting
    visibility()
  })
  const size=new ResizeObserver(()=>{resize=true;request()})
  signal.addEventListener('abort',()=>{
    cancelAnimationFrame(frame)
    intersection.disconnect()
    size.disconnect()
    canvas.remove()
    controls.remove()
    poster.hidden=false
    scene.dispose()
  },{once:true})
  reduced.addEventListener('change',()=>{if(reduced.matches) setPlaying(false)},{signal})
  document.addEventListener('visibilitychange',visibility,{signal})
  if(scroll) {
    window.addEventListener('scroll',()=>{if(playing) request()},{signal,capture:true,passive:true})
    window.addEventListener('resize',request,{signal})
  }
  setPlaying(playing)
  magnify(0)
  stage.append(canvas,controls)
  size.observe(canvas)
  intersection.observe(stage)
}
