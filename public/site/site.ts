import {installNavigation} from './navigation.ts'
import type {Plugin,Plugins} from '../../types/extensions.ts'
installNavigation()
export function mountInteractiveBlocks(root:ParentNode,installed?:Plugins) {
  const blocks=root.querySelectorAll<HTMLElement>('.site .node[data-plinth-mount]')
  const checklist=root.querySelector('.site [data-checklist]')
  const reading=root.querySelector('.site [data-reading-controls]')
  const collections=root.querySelector('.site [data-collection]')
  const equations=root.querySelectorAll('.site .node.math[tabindex]')
  if(!blocks.length && !checklist && !reading && !collections && !equations.length) return
  const controller=new AbortController()
  const {signal}=controller
  if(equations.length) {
    // Keep the no-script fallback, but skip equations that fit when tabbing.
    const resize=new ResizeObserver(entries=>{
      for(const {target} of entries) target.setAttribute('tabindex',target.scrollWidth>target.clientWidth?'0':'-1')
    })
    for(const equation of equations) resize.observe(equation)
    signal.addEventListener('abort',()=>resize.disconnect(),{once:true})
  }
  const preview=!!installed || location.pathname==='/admin/preview' || !!root.querySelector('.site[data-preview]')
  async function enhance() {
    if(checklist) {
      const {mountChecklists}=await import('./checklist-controls.ts')
      if(!signal.aborted) signal.addEventListener('abort',mountChecklists(root,preview),{once:true})
    }
    if(collections) {
      const {mountCollections}=await import('./collection-controls.ts')
      if(!signal.aborted) mountCollections(root,signal)
    }
    if(reading) {
      const {mountReadingControls}=await import('./reading-controls.ts')
      if(!signal.aborted) signal.addEventListener('abort',mountReadingControls(root,preview),{once:true})
    }
  }
  if(checklist || reading || collections) void enhance().catch(error=>{if(!signal.aborted) console.error('Could not start interactive blocks',error)})
  for(const element of blocks) {
    const path=element.dataset.plinthMount!
    const name=path.match(/^(?:\/_plinth\/[\w-]+|\.)?\/plugins\/([\w-]+)\.js$/)?.[1]
    if(!name)continue
    const module:Promise<Plugin>=installed?Promise.resolve(installed[name]):import(path).then(m=>m.default)
    void module.then(plugin=>element.isConnected&&!signal.aborted?plugin?.mount?.(element,signal):undefined)
      .catch(error=>{if(!signal.aborted)console.error('Could not start plugin block',path,error)})
  }
  return ()=>controller.abort()
}
const cleanup=mountInteractiveBlocks(document)
if(cleanup)window.addEventListener('pagehide',event=>{if(!event.persisted)cleanup()})
if(document.querySelector('body > .site .entry-carousel > .carousel-controls')) {
  void import('./carousel.ts').then(({mountCarousels})=>mountCarousels(document))
}
if(document.querySelector('body > .site video[data-cover-video]')) {
  void import('./cover.ts').then(({mountCovers})=>mountCovers(document))
}

function activateTab(tab:HTMLElement) {
  const list=tab.parentElement!
  for (const item of list.querySelectorAll<HTMLElement>(':scope > [role=tab]')) {
    item.setAttribute('aria-selected',String(item===tab))
    item.tabIndex=item===tab?0:-1
  }
  for (const panel of list.parentElement!.querySelectorAll<HTMLElement>(':scope > [role="tabpanel"]')) {
    panel.hidden=panel.id!==tab.getAttribute('aria-controls')
  }
  tab.focus()
}

const tabSelector='.site :is(.node.tabs,.entry-tabs) > [role="tablist"] > [role="tab"]'
document.addEventListener('keydown',e=>{
  if (!(e.target instanceof HTMLElement) || !e.target.matches(tabSelector) || e.altKey || e.ctrlKey || e.metaKey) return
  if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return
  e.preventDefault()
  const list=e.target.parentElement!
  const tabs=[...list.querySelectorAll<HTMLElement>(':scope > [role=tab]')]
  const next=(e.key==='ArrowRight')!==(getComputedStyle(list).direction==='rtl')
  const index=e.key==='Home'?0:e.key==='End'?tabs.length-1:tabs.indexOf(e.target)+(next?1:-1)
  activateTab(tabs[(index+tabs.length)%tabs.length])
})

async function copyCode(button:HTMLButtonElement) {
  const code=button.previousElementSibling?.querySelector('code')
  const status=button.nextElementSibling
  if(!code || !status) return
  try {
    await navigator.clipboard.writeText(code.textContent)
    status.textContent=button.dataset.copied||''
  } catch {
    window.getSelection()?.selectAllChildren(code)
    status.textContent=button.dataset.manual||''
  }
}

function playTrack(button:HTMLElement) {
  const player=button.closest('.playlist')!
  const audio=player.querySelector('audio')!
  const current=player.querySelector('[aria-current]')!
  const status=player.querySelector<HTMLElement>('[role="status"]')!
  if (button===current && !audio.paused) return audio.pause()
  status.textContent=''
  if (button!==current) {
    current.removeAttribute('aria-current')
    button.setAttribute('aria-current','true')
    audio.src=button.dataset.track!
    audio.setAttribute('aria-label',button.querySelector('strong')!.textContent)
  }
  audio.play().catch((error:unknown)=>{
    if (!(error instanceof Error && error.name==='AbortError')) status.textContent=status.dataset.playbackError||''
  })
}

document.addEventListener('ended',e=>{
  if (!(e.target instanceof HTMLAudioElement) || !e.target.matches('.site .node.playlist audio')) return
  const next=e.target.parentElement!.querySelector<HTMLElement>('li:has([aria-current]) + li [data-track]')
  if (next) playTrack(next)
},true)

document.addEventListener('click', e => {
  if (!(e.target instanceof Element)) return
  const embed=e.target.closest<HTMLElement>('.site [data-embed-load]')
  if(embed) return import('./embeds.ts').then(({loadEmbed})=>loadEmbed(embed))
  const photo=e.target.closest<HTMLElement>('.site [data-expand-photo]')
  if (photo) return import('./photo.ts').then(({expandPhoto})=>expandPhoto(photo))
  const tab=e.target.closest<HTMLElement>(tabSelector)
  if (tab) return activateTab(tab)
  const copy=e.target.closest<HTMLButtonElement>('.site .node.code > button[data-copy-code]')
  if(copy) return void copyCode(copy)
  const track=e.target.closest<HTMLElement>('.site .node.playlist [data-track]')
  if (track) return playTrack(track)
  const button = e.target.closest<HTMLElement>('.site [data-slide]')
  if (!button) return
  const slides = button.parentElement!
  const images = slides.dataset.images!.split(',')
  const counter = slides.querySelector('span')!
  const index = (Number(counter.textContent) - 1 + Number(button.dataset.slide) + images.length) % images.length
  counter.textContent = String(index + 1).padStart(2, '0')
  const cover=slides.parentElement!.querySelector<HTMLImageElement>(':scope > .cover-image')
  if(cover) {
    const sources:unknown=JSON.parse(slides.dataset.sources!)
    if(!Array.isArray(sources) || typeof sources[index]!=='string') return
    if(slides.dataset.sizes) {
      const sizes:unknown=JSON.parse(slides.dataset.sizes)
      if(Array.isArray(sizes) && typeof sizes[index]==='string') cover.sizes=sizes[index]
    }
    cover.srcset=sources[index]
    cover.src=images[index]
  } else slides.parentElement!.style.backgroundImage = 'url(' + images[index] + ')'
})

document.addEventListener('click',e=>{
  if (!(e.target instanceof Element)) return
  const button=e.target.closest<HTMLElement>('.entry-loop [data-loop]')
  if(!button) return
  const nav=button.parentElement!
  const groups=nav.parentElement!.querySelectorAll<HTMLElement>(':scope > .loop-set')
  const more=button.dataset.loop==='more'
  const value=Number(nav.dataset.page)+(button.dataset.loop==='previous'?-1:1)
  if(value<1 || value>groups.length) return
  nav.dataset.page=String(value)
  groups.forEach((group,i)=>{group.hidden=more?i>=value:i!==value-1})
  nav.querySelector('span')!.textContent=groups[value-1].dataset.pageLabel||''
  if(!more) nav.querySelector<HTMLButtonElement>('[data-loop="previous"]')!.disabled=value===1
  nav.querySelector<HTMLButtonElement>('[data-loop="next"],[data-loop="more"]')!.disabled=value===groups.length
  const active=groups[value-1]
  active.focus({preventScroll:true})
  active.scrollIntoView({block:'nearest'})
})
