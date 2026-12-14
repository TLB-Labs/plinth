type Choice={version:string;expires:number;granted:string[]}
type Signals=Record<string,'granted'|'denied'>
const storageKey='plinth.consent.v1'
const day=86400000, lifetime=180*day
const googleKeys=['analytics_storage','ad_storage','ad_user_data','ad_personalization',
  'functionality_storage','personalization_storage','security_storage']

function start(root:HTMLElement) {
  const version=root.dataset.version!
  const container=root.dataset.container || ''
  const advanced=root.dataset.mode==='advanced'
  const banner=root.querySelector('aside')!
  const dialog=root.querySelector('dialog')!
  const launcher=root.querySelector<HTMLButtonElement>('[data-cookie-open]')!
  const inputs=Array.from(dialog.querySelectorAll<HTMLInputElement>('input[type=checkbox]'))
  const keys=inputs.map(input=>input.value)
  const layer=(window as Window & {dataLayer?:unknown[]}).dataLayer??=[]
  let loaded=false,choice:Choice|null=null,expiry=0,local=true

  function read():Choice|null {
    if(!local) return choice && choice.expires>Date.now()?choice:null
    try {
      const raw=localStorage.getItem(storageKey)
      if(!raw) return null
      const saved:unknown=JSON.parse(raw)
      if(!saved || typeof saved!=='object' || !('expires' in saved) || typeof saved.expires!=='number') return null
      if(saved.expires<=Date.now()) {
        localStorage.removeItem(storageKey)
        return null
      }
      if(!('version' in saved) || saved.version!==version || !Number.isSafeInteger(saved.expires) ||
        saved.expires>Date.now()+lifetime ||
        !('granted' in saved) || !Array.isArray(saved.granted) ||
        saved.granted.length>keys.length || !saved.granted.every(k=>typeof k==='string' && keys.includes(k)) ||
        new Set(saved.granted).size!==saved.granted.length) return null
      return {version,expires:saved.expires,granted:saved.granted}
    } catch {return null}
  }

  // gtag uses the arguments object as a command. Place defaults before any container event.
  function gtag(..._args:['consent','default'|'update',Signals]|['set','ads_data_redaction',boolean]) {
    layer.push(arguments)
  }
  function flags(names:string[],grants:string[]):Signals {
    return Object.fromEntries(names.map(name=>[name,grants.includes(name)?'granted':'denied']))
  }
  function loadContainer() {
    if(loaded || !/^GTM-[A-Z0-9]{4,20}$/.test(container)) return
    loaded=true
    layer.push({'gtm.start':Date.now(),event:'gtm.js'})
    const script=document.createElement('script')
    script.async=true
    script.src='https://www.googletagmanager.com/gtm.js?id='+container
    document.head.append(script)
  }
  function apply(next:Choice|null,initial=false) {
    const grants=next?.granted || []
    const reduced=choice?.granted.some(key=>!grants.includes(key))
    choice=next
    clearTimeout(expiry)
    if(choice) expiry=window.setTimeout(refresh,Math.min(day,Math.max(1,choice.expires-Date.now())))
    banner.hidden=!!choice
    launcher.hidden=!choice
    for(const input of inputs) input.checked=grants.includes(input.value)
    const values:Signals={necessary:'granted',...flags(keys,grants)}
    if(!initial || next) gtag('consent','update',flags(googleKeys,grants))
    layer.push({plinth_consent:values})
    if(advanced || grants.length) loadContainer()
    if(!initial || next) layer.push({event:'plinth_consent_update',plinth_consent:values})
    window.dispatchEvent(new CustomEvent('plinth:consent',{detail:{...values}}))
    // Scripts already running in the document cannot be unloaded by removing their script tag.
    if(reduced && loaded) location.reload()
  }
  function refresh() {
    clearTimeout(expiry)
    const next=read()
    if(next?.expires===choice?.expires && next?.granted.join()===choice?.granted.join()) {
      if(choice) expiry=window.setTimeout(refresh,Math.min(day,Math.max(1,choice.expires-Date.now())))
      return
    }
    if(dialog.open) dialog.close()
    apply(next)
  }
  function save(granted:string[]) {
    const next={version,expires:Date.now()+lifetime,granted}
    try {localStorage.setItem(storageKey,JSON.stringify(next));local=true}
    catch {
      local=false
      // A failed overwrite must not leave an earlier grant in place when removal is possible.
      try {localStorage.removeItem(storageKey)} catch {}
    }
    if(dialog.open) dialog.close()
    apply(next)
    launcher.focus({preventScroll:true})
  }
  function customise() {
    for(const input of inputs) input.checked=choice?.granted.includes(input.value) || false
    dialog.showModal()
    dialog.querySelector('.pc-body')!.scrollTop=0
  }
  for(const open of document.querySelectorAll<HTMLButtonElement>('.cookie-details [data-cookie-open],.plinth-cookies [data-cookie-open]')) {
    open.onclick=customise
    if(open!==launcher) open.hidden=false
  }
  root.querySelector<HTMLButtonElement>('[data-customise]')!.onclick=customise
  root.querySelector<HTMLButtonElement>('[data-close]')!.onclick=()=>dialog.close()
  root.querySelector<HTMLButtonElement>('[data-save]')!.onclick=()=>save(inputs.filter(i=>i.checked).map(i=>i.value))
  for(const button of root.querySelectorAll<HTMLButtonElement>('[data-accept]')) button.onclick=()=>save(keys)
  for(const button of root.querySelectorAll<HTMLButtonElement>('[data-reject]')) button.onclick=()=>save([])
  gtag('consent','default',flags(googleKeys,[]))
  gtag('set','ads_data_redaction',true)
  apply(read(),true)
  root.hidden=false
  // Reserve room to scroll even the last footer link above the floating controls.
  const resize=new ResizeObserver(()=>{
    const control=banner.hidden?launcher:banner
    const clearance=control.offsetHeight+parseFloat(getComputedStyle(control).bottom)+8
    document.documentElement.style.setProperty('--cookie-clearance',clearance+'px')
  })
  resize.observe(banner)
  resize.observe(launcher)
  window.addEventListener('storage',event=>{if(!event.key || event.key===storageKey) refresh()})
  window.addEventListener('pageshow',event=>{if(event.persisted) refresh()})
}

const root=document.querySelector<HTMLElement>('body > .plinth-cookies[data-version]')
if(root) start(root)
