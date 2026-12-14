import type {PageCounts} from '../../types/admin.ts'
import {api} from '../content/entry.ts'
import {numberLabel} from '../site/i18n.ts'
import {escape as esc} from '../site/render.ts'
import {adminLanguage} from './admin-i18n.ts'
import {tr} from './settings-i18n.ts'
import {icon,modal,notify,required} from './manage-ui.ts'

const label=(key:string)=>esc(tr(key))

function report({days,paths}:PageCounts) {
  const language=adminLanguage()
  const date=new Intl.DateTimeFormat(language,{day:'numeric',month:'short',timeZone:'UTC'})
  const format=(day:string)=>esc(date.format(new Date(day)))
  const number=(value:number)=>numberLabel(language,value)
  const sum=(n:number)=>days.slice(-n).reduce((total,row)=>total+row.views,0)
  const peak=Math.max(...days.map(row=>row.views))
  if(!peak) return '<small>'+label('No views recorded in the last 30 days.')+'</small>'
  const metric=(key:string,n:number)=>'<div><dt>'+label(key)+'</dt><dd>'+number(sum(n))+'</dd></div>'
  const row=(name:string,views:number)=>'<tr><th scope="row">'+esc(name)+'</th><td>'+number(views)+'</td></tr>'
  const headings=(key:string)=>'<thead><tr><th scope="col">'+label(key)+'</th><th scope="col">'+label('Views')+'</th></tr></thead>'
  return `<dl class="pc-metrics">${metric('Today',1)}${metric('Last 7 days',7)}${metric('Last 30 days',30)}</dl>
    <div aria-hidden="true">
      <div class="pc-bars">${days.map(({day,views})=>
        `<i title="${format(day)} · ${number(views)}" style="height:${views?Math.max(3,100*views/peak):0}%"></i>`).join('')}</div>
      <div class="pc-range"><small>${format(days[0].day)}</small><small>${format(days.at(-1)!.day)}</small></div>
    </div>
    <details><summary>${label('Daily views (UTC)')}</summary>
      <table>${headings('Day')}<tbody>${days.slice().reverse().map(item=>row(date.format(new Date(item.day)),item.views)).join('')}</tbody></table>
    </details>
    ${paths.length?`<table><caption>${label('Top public paths · Last 30 days')}</caption>
      ${headings('Path')}<tbody>${paths.map(item=>row(item.path,item.views)).join('')}</tbody></table>`:''}`
}

export async function bindPageCounts(form:HTMLFormElement) {
  const panel=required(form,'[data-page-counts]')
  panel.innerHTML=`<div class="m-row">
    <span role="status"></span>
    <button type="button" class="mb flat" data-refresh>${icon('refresh-cw')}${label('Refresh counts')}</button>
    <button type="button" class="mb flat red" data-clear hidden>${label('Clear counts')}</button>
  </div><div class="pc-results"></div>`
  const refresh=required<HTMLButtonElement>(panel,'[data-refresh]')
  const clear=required<HTMLButtonElement>(panel,'[data-clear]')
  const status=required(panel,'[role=status]')
  async function load(reset=false) {
    refresh.disabled=clear.disabled=true
    try {
      const data=await api<PageCounts>('page-counts',reset?{clear:true}:undefined)
      status.textContent=tr(data.enabled?'Counting on':'Counting off')
      status.classList.toggle('pc-on',data.enabled)
      clear.hidden=!data.days.some(item=>item.views)
      required(panel,'.pc-results').innerHTML=report(data)
    } finally {refresh.disabled=clear.disabled=false}
  }
  const update=()=>load().catch(error=>notify(error,true))
  refresh.onclick=update
  clear.onclick=()=>modal(tr('Clear all page counts?'),'<p>'+label('This permanently removes the recorded totals. Your counting setting stays the same.')+'</p>',
    tr('Clear counts'),async()=>{await load(true);notify(tr('Page counts cleared'))},{danger:true})
  await update()
}
