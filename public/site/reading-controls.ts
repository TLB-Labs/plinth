const storageKey='plinth.reading'

// Include the native block and the elements that actually carry its text. They
// can have different sizes, including relative sizes set inside the block.
function readingText(site:HTMLElement) {
  const targets=new Set<HTMLElement>()
  const add=(el:HTMLElement)=>{
    if(!el.closest('[data-reading-controls],style,script,noscript,svg,math')) targets.add(el)
  }
  for(const el of site.querySelectorAll<HTMLElement>('.node[style*="font-size"]:not(.section,.icon,.social-icons,.reading-preferences),'+
    'h1,h2,h3,h4,h5,h6,p,blockquote,li,td,th,pre,input:not([type=hidden]),select,textarea')) add(el)
  const walker=document.createTreeWalker(site,NodeFilter.SHOW_TEXT)
  for(let node=walker.nextNode();node;node=walker.nextNode()) {
    if(node.parentElement instanceof HTMLElement && node.textContent?.trim()) add(node.parentElement)
  }
  return [...targets]
}

export function mountReadingControls(root:ParentNode,preview=false):()=>void {
  const panels=[...root.querySelectorAll<HTMLElement>('[data-reading-controls]')]
  const owner=panels[0]?.closest<HTMLElement>('.site')
  if(!owner) return ()=>{}
  const site=owner
  const controller=new AbortController()
  const {signal}=controller
  const buttons=panels.flatMap(panel=>[...panel.querySelectorAll<HTMLButtonElement>('[data-reading-size]')])
  preview=preview || /^\/admin(?:\/|$)/.test(location.pathname)
  let size=100,high=false,remember=false,available=!preview
  if(!preview) {
    try {
      const saved:unknown=JSON.parse(localStorage.getItem(storageKey)??'null')
      if(saved && typeof saved==='object' && 'size' in saved && 'high' in saved &&
        typeof saved.size==='number' && buttons.some(button=>Number(button.dataset.readingSize)===saved.size) &&
        typeof saved.high==='boolean') {
        size=saved.size
        high=saved.high
        remember=true
      }
    } catch {available=false}
  }
  let text:HTMLElement[]=[]
  let width=0
  function restore() {
    site.removeAttribute('data-reading-large')
    site.removeAttribute('data-reading-contrast')
    for(const el of text) {
      el.removeAttribute('data-reading-text')
      el.style.removeProperty('--plinth-reading-size')
    }
    text=[]
  }
  function apply() {
    restore()
    if(size===100 && !high) return
    text=readingText(site)
    // Read all unscaled sizes first so nested text grows exactly once.
    const sizes=size===100?[]:text.map(el=>parseFloat(getComputedStyle(el).fontSize)*size/100)
    text.forEach((el,i)=>{
      el.setAttribute('data-reading-text','')
      if(sizes[i]) el.style.setProperty('--plinth-reading-size',sizes[i]+'px')
    })
    site.toggleAttribute('data-reading-large',size!==100)
    site.toggleAttribute('data-reading-contrast',high)
    width=site.clientWidth
  }
  function sync() {
    for(const button of buttons) button.setAttribute('aria-pressed',String(Number(button.dataset.readingSize)===size))
    for(const panel of panels) {
      panel.querySelector<HTMLInputElement>('[data-reading-high]')!.checked=high
      const choice=panel.querySelector<HTMLInputElement>('[data-reading-remember]')!
      choice.checked=remember
      choice.disabled=!available
      panel.querySelector<HTMLElement>('[role=status]')!.hidden=available || preview
    }
  }
  for(const panel of panels) {
    panel.hidden=false
    panel.addEventListener('click',event=>{
      const target=event.target
      if(!(target instanceof HTMLButtonElement || target instanceof HTMLInputElement)) return
      const saved=remember
      if(target instanceof HTMLInputElement) {
        if(target.hasAttribute('data-reading-high')) high=target.checked
        else remember=target.checked
      } else if(target.hasAttribute('data-reading-reset')) {
        size=100
        high=remember=false
      } else size=Number(target.dataset.readingSize)
      if(available && (remember || saved)) {
        try {
          if(remember) localStorage.setItem(storageKey,JSON.stringify({size,high}))
          else localStorage.removeItem(storageKey)
        } catch {
          remember=available=false
        }
      }
      sync()
      if(!target.hasAttribute('data-reading-remember')) {
        apply()
        target.scrollIntoView({block:'nearest',inline:'nearest'})
      }
    },{signal})
  }
  sync()
  apply()
  const resize=new ResizeObserver(()=>{
    if(size!==100 && width!==site.clientWidth) apply()
  })
  resize.observe(site)
  return ()=>{
    controller.abort()
    resize.disconnect()
    restore()
    for(const panel of panels) panel.hidden=true
  }
}
