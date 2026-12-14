import type {FormDefinition} from './schema.ts'

type Provider=Exclude<FormDefinition['spam'],'local'>
type WidgetId=string|number
type API={
  render:(host:HTMLElement,options:Record<string,unknown>)=>WidgetId
  reset:(id:WidgetId)=>void
  remove?:(id:WidgetId)=>void
}
const sources={
  turnstile:'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
  recaptcha:'https://www.google.com/recaptcha/api.js?render=explicit',
  hcaptcha:'https://js.hcaptcha.com/1/api.js?render=explicit&recaptchacompat=off'
}
const scripts=new Map<Provider,Promise<API>>()
let sequence=0

// Share the provider's ready callback across forms, but give each widget its own ID.
function load(provider:Provider) {
  const existing=scripts.get(provider)
  if(existing) return existing
  const ready=new Promise<API>((resolve,reject)=>{
    const script=document.createElement('script')
    const callback='plinthFormsReady'+(++sequence)
    const timer=window.setTimeout(fail,15000)
    function cleanup() {
      clearTimeout(timer)
      Reflect.deleteProperty(window,callback)
      script.onerror=null
    }
    function fail() {
      cleanup()
      script.remove()
      reject(new Error('Verification unavailable'))
    }
    Reflect.set(window,callback,()=>{
      const globals=window as Window & Partial<Record<'turnstile'|'grecaptcha'|'hcaptcha',API>>
      const api=globals[provider==='recaptcha'?'grecaptcha':provider]
      if(typeof api?.render!=='function' || typeof api.reset!=='function') return fail()
      cleanup()
      resolve(api)
    })
    script.onerror=fail
    script.async=true
    script.src=sources[provider]+'&onload='+callback
    document.head.append(script)
  })
  scripts.set(provider,ready)
  ready.catch(()=>scripts.delete(provider))
  return ready
}

export function startChallenge(provider:Provider,root:HTMLElement,update:()=>void) {
  const host=root.querySelector<HTMLElement>('[data-challenge-widget]')!
  const button=root.querySelector<HTMLButtonElement>('[data-challenge-load]')!
  const status=root.querySelector<HTMLElement>('[data-challenge-status]')!
  let api:API|undefined,id:WidgetId|undefined
  let token='',removed=false
  function remove() {
    if(removed) return
    removed=true
    token=''
    if(api && id!==undefined) {
      try {
        if(api.remove) api.remove(id)
        else api.reset(id)
      } catch { /* The provider may have already removed the frame. */ }
    }
    host.replaceChildren()
    button.hidden=false
    status.textContent=''
  }
  function failed() {
    if(removed) return
    remove()
    status.textContent='Could not load verification. Please try again.'
    update()
  }
  function reset() {
    if(removed) return
    token=''
    status.textContent='Please verify again.'
    update()
    try {
      if(api && id!==undefined) api.reset(id)
    } catch { failed() }
  }
  button.hidden=true
  void load(provider).then(sdk=>{
    if(removed) return
    api=sdk
    status.textContent=''
    id=sdk.render(host,{
      sitekey:root.dataset.sitekey,
      size:root.clientWidth<310?'compact':'normal',
      callback:(value:string)=>{
        if(removed) return
        token=value
        status.textContent='Verification complete.'
        update()
      },
      'expired-callback':reset,
      'error-callback':failed,
      ...provider==='turnstile'?{action:'plinth_forms','response-field':false,retry:'never','refresh-expired':'manual','timeout-callback':reset}:{},
      ...provider==='hcaptcha'?{'chalexpired-callback':reset}:{}
    })
    if(id===undefined) failed()
  }).catch(failed)
  return {get token(){return token},reset,remove}
}
