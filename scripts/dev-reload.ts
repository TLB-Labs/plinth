// Injected only into HTML served by the local development watcher.
const build=document.querySelector<HTMLScriptElement>('script[data-plinth-dev]')?.dataset.plinthDev
let edited=false
document.addEventListener('input',()=>{edited=true},true)

async function checkBuild() {
  if(!document.hidden) {
    try {
      const result=await fetch('/_plinth/dev',{cache:'no-store'})
      if(result.ok && await result.text()!==build) {
        if(edited || document.querySelector('dialog[open], [contenteditable]:not([contenteditable="false"]), input:focus, textarea:focus, select:focus')) {
          const button=document.createElement('button')
          button.type='button'
          button.textContent='Files changed · Reload when ready'
          button.style.cssText='position:fixed;bottom:16px;right:16px;z-index:2147483647;background:#172547;color:white;padding:12px 16px;border:0;border-radius:8px;cursor:pointer;font:500 14px system-ui'
          button.onclick=()=>location.reload()
          document.body.append(button)
        } else location.reload()
        return
      }
    } catch {
      // A restart briefly closes the listener.
    }
  }
  setTimeout(checkBuild,1000)
}
if(build) setTimeout(checkBuild,1000)
