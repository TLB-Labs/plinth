import {translate} from './i18n.ts'

// This is a content version, not a security token. Keep list text and URLs
// out of browser storage, including when a checklist appears on a private page.
function checksum(value:string) {
  let hash=2166136261
  for(let i=0;i<value.length;i++) hash=Math.imul(hash^value.charCodeAt(i),16777619)
  return (hash>>>0).toString(36)
}

export function mountChecklists(root:ParentNode,preview=false) {
  const controller=new AbortController()
  const {signal}=controller
  const occurrences=new Map<string,number>()
  for(const list of root.querySelectorAll<HTMLElement>('[data-checklist]')) {
    const tools=list.querySelector<HTMLElement>('.checklist-tools')
    const boxes=[...list.querySelectorAll<HTMLInputElement>('input[data-task]')]
    if(!tools || !boxes.length) continue
    const meter=tools.querySelector('progress')!
    const status=tools.querySelector<HTMLElement>('[role=status]')!
    const reset=tools.querySelector('button')!
    const remember=tools.querySelector<HTMLInputElement>('[data-remember]')!
    const choice=tools.querySelector('label')!
    const warning=tools.querySelector<HTMLElement>('label + span')!
    const id=list.dataset.checklist!
    const index=occurrences.get(id)??0
    occurrences.set(id,index+1)
    const key='plinth:checklist:'+checksum(JSON.stringify([location.pathname,id,index]))
    const version=checksum(list.querySelector('ul,ol')!.outerHTML)+':'
    function unavailable() {
      remember.checked=false
      choice.hidden=true
      warning.hidden=false
    }
    if(id && !preview && !/^\/admin(?:\/|$)/.test(location.pathname)) {
      try {
        const saved=localStorage.getItem(key)
        if(saved?.startsWith(version)) {
          const flags=saved.slice(version.length)
          if(flags.length===boxes.length && /^[01]+$/.test(flags)) {
            boxes.forEach((box,i)=>box.checked=flags[i]==='1')
            remember.checked=true
          }
        }
        choice.hidden=false
      } catch {unavailable()}
    }
    meter.max=boxes.length
    function update() {
      const done=boxes.filter(box=>box.checked).length
      meter.value=done
      status.textContent=translate(list.dataset.locale,'{done} of {total} complete',{done,total:boxes.length})
      reset.disabled=done===0
    }
    function save() {
      if(choice.hidden) return
      try {
        if(remember.checked) localStorage.setItem(key,version+boxes.map(box=>box.checked?'1':'0').join(''))
        else localStorage.removeItem(key)
      } catch {unavailable()}
    }
    list.addEventListener('change',event=>{
      if(event.target===remember) save()
      else if(event.target instanceof HTMLInputElement && event.target.hasAttribute('data-task')) {
        update()
        if(remember.checked) save()
      }
    },{signal})
    reset.addEventListener('click',()=>{
      for(const box of boxes) box.checked=false
      update()
      if(remember.checked) save()
    },{signal})
    update()
    tools.hidden=false
  }
  return ()=>controller.abort()
}
