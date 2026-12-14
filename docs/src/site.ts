import type {Topic} from './guides.ts'
import {indexTopics,matches,normalize} from './search.ts'

declare global {interface Window {plinthTopics:Topic[]}}

const root=document.documentElement
const theme=document.querySelector<HTMLButtonElement>('.theme')!
function updateTheme() {
  const dark=getComputedStyle(root).colorScheme==='dark'
  theme.setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode')
  theme.title=theme.getAttribute('aria-label')!
}
theme.hidden=false
updateTheme()
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',updateTheme)
theme.onclick=()=>{
  const value=getComputedStyle(root).colorScheme==='dark'?'light':'dark'
  root.dataset.theme=value
  try {localStorage.setItem('plinth-docs-theme',value)} catch {}
  updateTheme()
}

const search=document.querySelector<HTMLDialogElement>('#search')!
const input=search.querySelector('input')!
const status=search.querySelector('[role="status"]')!
const results=search.querySelector<HTMLElement>('#results')!
const searchToggle=document.querySelector<HTMLButtonElement>('.search-toggle')!
if(!/Mac|iPhone|iPad/.test(navigator.platform)) searchToggle.querySelector('kbd')!.textContent='Ctrl K'
let topics:ReturnType<typeof indexTopics>|undefined
let selected=0
function loadTopics() {
  if(topics) return renderResults()
  if(document.querySelector('script[data-search]')) return
  const data=document.createElement('script')
  data.src='assets/search.js'
  data.dataset.search=''
  data.onload=()=>{
    topics=indexTopics(window.plinthTopics)
    renderResults()
  }
  data.onerror=()=>{
    status.textContent='Search could not load. Browse all guides or try again.'
    const link=document.createElement('a')
    link.href='index.html#guides'
    link.textContent='Browse all guides'
    results.replaceChildren(link)
    data.remove()
  }
  document.head.append(data)
}

function select(index:number,scroll:boolean) {
  const items=results.children
  if(!items.length) return
  selected=(index+items.length)%items.length
  for(const item of items) item.setAttribute('aria-selected',String(item===items[selected]))
  input.setAttribute('aria-activedescendant',items[selected].id)
  if(scroll) items[selected].scrollIntoView({block:'nearest'})
}
function renderResults() {
  if(!topics) return
  const query=normalize(input.value.trim()).trim()
  const rows=matches(topics,query)
  status.textContent=!query?'Suggested guides':rows.length?'Top results':'No results. Try “templates”, “roles” or “REST API”.'
  results.replaceChildren()
  input.removeAttribute('aria-activedescendant')
  for(const [i,row] of rows.entries()) {
    const link=document.createElement('a')
    link.href=row.url
    link.id='result-'+i
    link.tabIndex=-1
    link.setAttribute('role','option')
    const title=document.createElement('strong')
    const section=document.createElement('span')
    title.textContent=row.title
    section.textContent=row.group+(row.url.includes('#')?' / '+row.guide:'')
    link.append(section,title)
    if(query && row.body) {
      const start=Math.max(0,row.text.indexOf(query)-48)
      const text=document.createElement('small')
      text.textContent=(start?'…':'')+row.body.slice(start,start+130)+(row.body.length>start+130?'…':'')
      link.append(text)
    }
    link.addEventListener('pointermove',()=>{if(i!==selected) select(i,false)})
    results.append(link)
  }
  results.scrollTop=0
  select(0,false)
}
input.addEventListener('input',renderResults)
input.addEventListener('keydown',event=>{
  if(!results.children.length) return
  if(event.key==='Enter') results.querySelectorAll('a')[selected]?.click()
  else if(event.key==='ArrowDown') select(selected+1,true)
  else if(event.key==='ArrowUp') select(selected-1,true)
  else return
  event.preventDefault()
})
const menu=document.querySelector<HTMLDialogElement>('#menu')!
const directory=document.querySelector('.sidebar,.catalog')!
const mobileLinks=directory.cloneNode(true) as HTMLElement
for(const node of mobileLinks.querySelectorAll('[id]')) node.removeAttribute('id')
menu.append(mobileLinks)
for(const trigger of document.querySelectorAll<HTMLButtonElement>('[data-dialog]')) {
  trigger.hidden=false
  trigger.onclick=()=>{
    const dialog=trigger.dataset.dialog==='search'?search:menu
    dialog.showModal()
    if(dialog===search) {input.value='';loadTopics();input.focus()}
    if(dialog===menu) menu.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'})
  }
}
document.addEventListener('keydown',event=>{
  if((event.metaKey || event.ctrlKey) && event.key.toLowerCase()==='k') {
    event.preventDefault()
    if(search.open) search.close()
    else if(!document.querySelector('dialog[open]')) searchToggle.click()
  }
})
for(const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click',event=>{
    if(event.target===dialog || event.target instanceof Element && event.target.closest('[data-close],a')) dialog.close()
  })
}

const viewer=document.querySelector<HTMLDialogElement>('#viewer')!
for(const shot of document.querySelectorAll<HTMLAnchorElement>('.shot')) {
  shot.onclick=event=>{
    if(event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    const image=viewer.querySelector('img')!
    image.src=shot.href
    image.alt=shot.querySelector('img')!.alt
    viewer.showModal()
  }
}
for(const figure of document.querySelectorAll('.lesson')) {
  const video=figure.querySelector('video')!
  video.onplay=()=>{
    for(const other of document.querySelectorAll('video')) if(other!==video) other.pause()
  }
  for(const button of figure.querySelectorAll<HTMLButtonElement>('button[data-time]')) {
    button.disabled=false
    button.onclick=()=>{
      video.currentTime=Number(button.dataset.time)
      video.scrollIntoView({block:'center'})
      video.focus({preventScroll:true})
      void video.play()
    }
  }
}
const codeSize=new ResizeObserver(entries=>{
  for(const {target} of entries) {
    if(target.scrollWidth>target.clientWidth || target.scrollHeight>target.clientHeight) target.setAttribute('tabindex','0')
    else target.removeAttribute('tabindex')
  }
})
for(const pre of document.querySelectorAll('article pre')) {
  const layout=pre.closest('.layouts details')
  const title=layout?.querySelector('summary')?.textContent
  const prompt=title?(title.includes('CSS')||title==='Tailwind source'?'Copy CSS':'Copy layout'):'Copy'
  const copy=document.createElement('button')
  copy.textContent=prompt
  copy.className='copy'
  const label=title?prompt+' · '+title:'Copy code'
  copy.setAttribute('aria-label',label)
  copy.setAttribute('aria-live','polite')
  copy.onclick=async()=>{
    try {
      await navigator.clipboard.writeText(pre.textContent.trimEnd())
      copy.textContent='Copied'
    } catch {
      const range=document.createRange()
      range.selectNodeContents(pre)
      const selection=getSelection()!
      selection.removeAllRanges()
      selection.addRange(range)
      copy.textContent='Selected'
    }
    copy.removeAttribute('aria-label')
    setTimeout(()=>{copy.textContent=prompt;copy.setAttribute('aria-label',label)},1800)
  }
  const wrapper=document.createElement('div')
  wrapper.className='code'
  pre.replaceWith(wrapper)
  wrapper.append(copy,pre)
  codeSize.observe(pre)
}

const anchors=[...document.querySelectorAll<HTMLAnchorElement>('.outline nav a')]
if(anchors.length) {
  const headings=anchors.map(link=>document.getElementById(decodeURIComponent(link.hash.slice(1)))!)
  let current=-1,pending=false
  function update() {
    pending=false
    let index=headings.findLastIndex(h=>h.getBoundingClientRect().top<=120)
    if(window.innerHeight+scrollY>=root.scrollHeight-2) index=headings.length-1
    if(index===current) return
    anchors[current]?.removeAttribute('aria-current')
    current=index
    anchors[index]?.setAttribute('aria-current','location')
    const item=anchors[index]
    if(!item) return
    const rail=item.closest<HTMLElement>('.outline')!
    if(item.offsetTop<rail.scrollTop || item.offsetTop+item.offsetHeight>rail.scrollTop+rail.clientHeight)
      rail.scrollTop=item.offsetTop-rail.clientHeight/2
  }
  window.addEventListener('scroll',()=>{
    if(!pending) {pending=true;requestAnimationFrame(update)}
  },{passive:true})
  update()
}
