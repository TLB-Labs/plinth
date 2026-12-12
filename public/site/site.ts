import {installNavigation} from './navigation.ts'
installNavigation()
if(document.querySelector('main.site video[data-cover-video]')) {
  void import('./cover.ts').then(({mountCovers})=>mountCovers(document))
}

function activateTab(tab:HTMLElement) {
  const list=tab.parentElement!
  for (const item of list.querySelectorAll<HTMLElement>(':scope > [role=tab]')) {
    item.setAttribute('aria-selected',String(item===tab))
    item.tabIndex=item===tab?0:-1
  }
  for (const panel of list.parentElement!.querySelectorAll<HTMLElement>('[role="tabpanel"]')) {
    panel.hidden=panel.id!==tab.getAttribute('aria-controls')
  }
  tab.focus()
}

const tabSelector='.site .node.tabs > [role="tablist"] > [role="tab"]'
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
