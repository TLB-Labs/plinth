import type {User} from '../../types/admin.ts'
import type {Entry,Site} from '../../types/content.ts'
import {escape as esc} from '../site/render.ts'
import {t} from './admin-i18n.ts'
import {status} from '../site/content.ts'
import {selectableEntry} from '../content/entry-list.ts'
import {icon,modal,notify,required} from './manage-ui.ts'

type Context={site:Pick<Site,'pages'|'settings'>,user:Pick<User,'id'|'role'|'disabled'>}
const labels:Record<string,string>={site:'Site overview',counts:'At a glance',recent:'Recently edited',publishing:'Publishing',quick:'Quick draft',activity:'Activity'}
const defaults=Object.keys(labels)

export function dashboardPreferences(user:Pick<User,'id'>,host:{localStorage:Pick<Storage,'getItem'|'setItem'>}=globalThis) {
  const key='plinth:dashboard:'+user.id
  let saved:{order?:unknown,hidden?:unknown}|undefined
  try {saved=JSON.parse(host.localStorage.getItem(key) || '{}')} catch {}
  const valid=(items:unknown):string[]=>Array.isArray(items)?items.filter(id=>defaults.includes(id)):[]
  const preferences={
    order:[...new Set([...valid(saved?.order),...defaults])],
    hidden:new Set(valid(saved?.hidden)),
    save() {
      try {
        host.localStorage.setItem(key,JSON.stringify({order:preferences.order,hidden:[...preferences.hidden]}))
        return true
      } catch {return false}
    }
  }
  return preferences
}

export function dashboardActivity({site,user}:Context,now=Date.now()) {
  const scheduled=[], drafts=[]
  for (const entry of site.pages) {
    if (!selectableEntry(site,user,entry)) continue
    const state=status(entry,now)
    if (state==='Scheduled') scheduled.push(entry)
    if (state==='Draft') drafts.push(entry)
  }
  scheduled.sort((a,b)=>Date.parse(a.publishAt!)-Date.parse(b.publishAt!))
  drafts.sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''))
  return {scheduled:scheduled.slice(0,3),drafts:drafts.slice(0,3)}
}

export function activityPanel(current:Context,displayDate:(date:string|undefined,time:boolean)=>string) {
  const {scheduled,drafts}=dashboardActivity(current)
  const group=(title:string,symbol:string,items:Entry[],date:'publishAt'|'updatedAt',empty:string)=>`<div>
    <h3>${icon(symbol,15)}${esc(t(title))}</h3>
    ${items.map(p=>`<a href="/admin?page=${encodeURIComponent(p.id)}">
      <strong>${esc(p.title)}</strong><small>${esc(displayDate(p[date],true))}</small></a>`).join('') ||
      '<small>'+esc(t(empty))+'</small>'}</div>`
  return `<section class="m-card" data-panel="activity">
    <div class="m-panel-header"><h2>${esc(t('Activity'))}</h2></div>
    <div class="dashboard-activity">
      ${current.user.role==='contributor'?'':group('Upcoming','calendar-days',scheduled,'publishAt','Nothing scheduled.')}
      ${group('Recent drafts','file-pen-line',drafts,'updatedAt','No recent drafts.')}
    </div></section>`
}

// Keep the original two-column layout when the three compact panels are together.
// A wide panel always starts a new row, including after reordering on a phone.
export function dashboardRows(order:string[]) {
  const compact=['recent','publishing','quick']
  const rows=[]
  for (let i=0;i<order.length;i++) {
    const row=[order[i]]
    if (compact.includes(order[i]) && compact.includes(order[i+1])) {
      row.push(order[++i])
      if (row[0]==='recent' && compact.includes(order[i+1])) row.push(order[++i])
    }
    rows.push(row)
  }
  return rows
}

export function mountDashboard(root:HTMLElement,user:Pick<User,'id'>) {
  const container=required(root,'.dashboard-panels')
  const panels=new Map([...container.querySelectorAll<HTMLElement>('[data-panel]')].map(node=>[node.dataset.panel!,node]))
  const prefs=dashboardPreferences(user)
  // Preferences never create panels. Only offer the ones this account received.
  const available=(order:string[])=>order.filter(id=>panels.has(id))
  function arrange() {
    const visible=available(prefs.order).filter(id=>!prefs.hidden.has(id))
    // Keep the form controls themselves, even when Quick draft is hidden.
    container.replaceChildren()
    for (const [id,node] of panels) node.hidden=prefs.hidden.has(id)
    for (const [a,b,c] of dashboardRows(visible)) {
      if (!b) {container.append(panels.get(a)!);continue}
      const row=document.createElement('div')
      row.className='m-columns'
      row.append(panels.get(a)!)
      if (c) {
        const stack=document.createElement('div')
        stack.className='m-stack'
        stack.append(panels.get(b)!,panels.get(c)!)
        row.append(stack)
      } else row.append(panels.get(b)!)
      container.append(row)
    }
    for (const node of panels.values()) if (node.hidden) container.append(node)
    if (!visible.length) {
      const message=document.createElement('p')
      message.className='m-card m-empty'
      message.textContent=t('All panels are hidden. Use Screen options to show them again.')
      container.append(message)
    }
  }
  arrange()
  required(root,'[data-do="dashboard-options"]').onclick=()=>{
    const dialog=modal(t('Screen options'),`
      <p>${esc(t('Choose panels to show. Use the arrows or Alt + ↑ / ↓ to change their order.'))}</p>
      <div class="dashboard-options"></div>
      <div class="m-row"><button type="button" class="mb flat" data-reset>${icon('rotate-ccw')}${esc(t('Reset layout'))}</button>
        <small role="status"></small></div>
      <small>${esc(t('Saved for this account in this browser.'))}</small>`,t('Apply'),()=>{
      const boxes=[...list.querySelectorAll('input')]
      prefs.order=boxes.map(box=>box.name)
      prefs.hidden=new Set(boxes.filter(box=>!box.checked).map(box=>box.name))
      arrange()
      if (!prefs.save()) notify(t('Storage unavailable. This layout applies to the current view only.'))
    })
    const list=required(dialog,'.dashboard-options')
    const feedback=required(dialog,'[role=status]')
    function boundaries() {
      for (const row of list.children) {
        required(row,'[data-move="-1"]').setAttribute('aria-disabled',String(row===list.firstElementChild))
        required(row,'[data-move="1"]').setAttribute('aria-disabled',String(row===list.lastElementChild))
      }
    }
    function draw(order:string[],hidden:Set<string>) {
      list.innerHTML=available(order).map(id=>{
        const panel=t(labels[id])
        const move=(step:number,key:string,symbol:string)=>`<button class="mb flat icon-only" type="button" data-move="${step}"
          aria-label="${esc(t(key,{panel}))}" title="${esc(t(key,{panel}))}">${icon(symbol)}</button>`
        return `<div data-option="${id}">
          <label class="m-flag"><input type="checkbox" name="${id}" ${hidden.has(id)?'':'checked'}>${esc(panel)}</label>
          ${move(-1,'Move {panel} up','arrow-up')}${move(1,'Move {panel} down','arrow-down')}</div>`
      }).join('')
      boundaries()
    }
    function move(control:HTMLElement,step:number) {
      const row=control.closest<HTMLElement>('[data-option]')!
      const sibling=step<0?row.previousElementSibling:row.nextElementSibling
      if (!sibling) return
      if (step<0) sibling.before(row)
      else sibling.after(row)
      boundaries()
      control.focus()
      feedback.textContent=t('{panel} is now {position} of {total}.',{panel:t(labels[row.dataset.option!]),
        position:[...list.children].indexOf(row)+1,total:list.children.length})
    }
    list.onclick=event=>{
      const control=event.target instanceof Element && event.target.closest<HTMLElement>('[data-move]')
      if (control) move(control,Number(control.dataset.move))
    }
    list.onkeydown=event=>{
      if (!event.altKey || !['ArrowUp','ArrowDown'].includes(event.key)) return
      event.preventDefault()
      if(event.target instanceof HTMLElement) move(event.target,event.key==='ArrowUp'?-1:1)
    }
    required(dialog,'[data-reset]').onclick=()=>{
      draw(defaults,new Set())
      feedback.textContent=t('Default layout selected.')
    }
    draw(prefs.order,prefs.hidden)
    list.querySelector('input')?.focus()
  }
}
