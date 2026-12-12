const switcher='.plinth-nav :is(.nav-switch,.nav-branch)'
const expanded='.plinth-nav button[aria-expanded="true"]'

function closeOther(target:Node|null) {
  for(const button of document.querySelectorAll(expanded)) {
    if(button.contains(target) || button.nextElementSibling?.contains(target)) continue
    button.setAttribute('aria-expanded','false')
  }
}

let nextId=0
function connect(button:Element) {
  const panel=button.nextElementSibling
  if(!(panel instanceof HTMLElement)) return
  if(!panel.id) {
    let id
    do {id='plinth-menu-'+(++nextId)} while(document.getElementById(id))
    panel.id=id
    button.setAttribute('aria-controls',id)
  }
}

function open(button:Element,focus:boolean) {
  connect(button)
  closeOther(button)
  button.setAttribute('aria-expanded','true')
  const panel=button.nextElementSibling
  if(!(panel instanceof HTMLElement)) return
  if(getComputedStyle(panel).position==='absolute') {
    // Fit the first dropdown inside the site, including a scaled editor canvas.
    panel.style.removeProperty('--nav-shift')
    const bounds=panel.closest('.site')!.getBoundingClientRect()
    const rect=panel.getBoundingClientRect()
    const shift=Math.min(0,bounds.right-rect.right-8) || Math.max(0,bounds.left-rect.left+8)
    if(shift) panel.style.setProperty('--nav-shift',shift*panel.offsetWidth/rect.width+'px')
  }
  if(focus) panel.querySelector<HTMLElement>('a,input,button')?.focus()
}

export function installNavigation() {
  document.querySelectorAll(switcher).forEach(connect)
  for(const root of document.querySelectorAll('.site')) {
    let width:number|undefined
    new ResizeObserver(([{contentRect}])=>{
      if(width!==undefined && width!==contentRect.width) {
        const active=document.activeElement, nav=active?.closest('.plinth-nav')
        for(const button of root.querySelectorAll(expanded)) button.setAttribute('aria-expanded','false')
        if(active && nav && root.contains(nav) && !active.getClientRects().length) {
          const toggle=nav.querySelector<HTMLButtonElement>('.nav-switch')!
          ;(toggle.getClientRects().length?toggle:nav.querySelector<HTMLElement>('a,input'))?.focus()
        }
      }
      width=contentRect.width
    }).observe(root)
  }
  document.addEventListener('click',event=>{
    if(!(event.target instanceof Element)) return
    const button=event.target.closest(switcher)
    if(!button) return closeOther(event.target.closest('a')?null:event.target)
    if(button.getAttribute('aria-expanded')==='false') open(button,event.detail===0)
    else {
      closeOther(button)
      button.setAttribute('aria-expanded','false')
    }
  })
  document.addEventListener('focusin',event=>closeOther(event.target instanceof Node?event.target:null))
  document.addEventListener('keydown',event=>{
    const el=event.target
    if(!(el instanceof HTMLElement) || !el.closest('.plinth-nav') || el.isContentEditable || event.ctrlKey || event.metaKey || event.altKey) return
    if(event.key==='Escape') {
      const button=el.matches(expanded)?el:el.closest('.nav-panel')?.previousElementSibling
      if(!(button instanceof HTMLElement) || button.getAttribute('aria-expanded')!=='true') return
      event.preventDefault()
      button.setAttribute('aria-expanded','false')
      button.focus()
      return
    }
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return
    const button=el.matches(switcher)?el:el.nextElementSibling
    if(event.key==='ArrowDown' && button?.matches(switcher)) {
      event.preventDefault()
      open(button,true)
      return
    }
    const panel=el.closest('.nav-panel')
    if(!panel) return
    const links=[...panel.querySelectorAll<HTMLElement>(':scope > li > :is(a,button),:scope > a')]
    const index=links.indexOf(el)
    if(index===-1) return
    event.preventDefault()
    const forward=event.key==='ArrowDown' || (event.key==='ArrowRight' && !el.matches(':dir(rtl)')) ||
      (event.key==='ArrowLeft' && el.matches(':dir(rtl)'))
    const next=event.key==='Home'?0:event.key==='End'?links.length-1:(index+(forward?1:-1)+links.length)%links.length
    links[next].focus()
  })
}
