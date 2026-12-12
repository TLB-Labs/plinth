// A preview redraw replaces the whole canvas, including any playing videos.
let unmount:(()=>void)|undefined

export function mountCovers(root:ParentNode) {
  unmount?.()
  unmount=undefined
  const videos=root.querySelectorAll<HTMLVideoElement>('.backdrop > video[data-cover-video]')
  if(!videos.length) return

  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  const controller=new AbortController()
  const {signal}=controller
  const update=new Map<Element,(visible:boolean)=>void>()
  const observer=typeof IntersectionObserver==='function' ? new IntersectionObserver(entries=>{
    for(const entry of entries) update.get(entry.target)?.(entry.isIntersecting)
  }) : null
  for(const video of videos) {
    const src=video.dataset.coverVideo
    const button=video.parentElement!.querySelector<HTMLButtonElement>(':scope > [data-cover-toggle]')
    if(!button || !src || !/^\/(uploads|images)\/[\w-]+\.(mp4|webm)$/.test(src)) continue
    let visible=!observer
    let manual:boolean|undefined
    const label=()=>{
      const playing=!video.paused
      button.toggleAttribute('data-playing',playing)
      button.title=playing?button.dataset.pause!:button.dataset.play!
      button.setAttribute('aria-label',button.title)
    }
    const sync=()=>{
      if(signal.aborted) return
      const play=manual ?? (!!observer && !motion.matches)
      if(!play || !visible || document.hidden) {
        if(!video.paused) {
          if(motion.matches && manual) manual=undefined
          video.pause()
        }
      }
      else if(video.paused && !video.error) {
        if(!video.hasAttribute('src')) video.src=src
        video.play().catch((error:unknown)=>{
          if(signal.aborted || (error instanceof Error && error.name==='AbortError')) return
          manual=false
          label()
        })
      }
      label()
    }
    video.muted=true
    button.hidden=false
    button.addEventListener('click',()=>{
      manual=video.paused
      sync()
    },{signal})
    video.addEventListener('playing',()=>video.setAttribute('data-ready',''),{signal})
    video.addEventListener('pause',label,{signal})
    video.addEventListener('error',()=>{
      video.removeAttribute('data-ready')
      button.hidden=true
    },{signal})
    document.addEventListener('visibilitychange',sync,{signal})
    motion.addEventListener('change',()=>{
      if(motion.matches && manual) manual=undefined
      sync()
    },{signal})
    update.set(video,value=>{
      visible=value
      sync()
    })
    observer?.observe(video)
  }
  unmount=()=>{
    controller.abort()
    observer?.disconnect()
    for(const video of videos) if(video.hasAttribute('src')) {
      video.pause()
      video.removeAttribute('src')
      video.load()
    }
  }
}
