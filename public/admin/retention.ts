import {api} from '../content/entry.ts'
import {escape as esc} from '../site/render.ts'
import {adminLanguage} from './admin-i18n.ts'
import {icon,required,errorMessage,input,flag} from './manage-ui.ts'
import {t} from './retention-i18n.ts'
import type {RetentionPolicy,RetentionReport,RetentionItem,StorageArea} from '../../types/retention.ts'

const areas:Record<StorageArea,string>={
  draft:'Current draft',recoveries:'Draft recovery copies',releases:'Releases',revisions:'Entry revisions',styles:'Style history',
  packages:'Package rollbacks',responses:'Form responses',uploads:'Active originals',trash:'Trashed originals'
}
const fields:Record<keyof RetentionPolicy,string>={
  keepReleases:'Releases to keep',keepRecoveries:'Recovery copies to keep',
  keepRevisions:'Revisions to keep per entry',responseDays:'Days of responses to keep'
}
const number=(n:number)=>n.toLocaleString(adminLanguage())
const size=(n:number)=>n<1024?number(n)+' B':n<1048576?number(Math.ceil(n/1024))+' KiB':
  (n/1048576).toLocaleString(adminLanguage(),{maximumFractionDigits:1})+' MiB'

function overview(report:RetentionReport) {
  const entries=Object.entries(report.storage) as [StorageArea,{count:number,bytes:number}][]
  return `<dl class="sh-storage">${entries.map(([key,{count,bytes}])=>`<div><dt>${esc(t(areas[key]))}</dt>
    <dd>${number(count)} · ${size(bytes)}</dd></div>`).join('')}</dl>
    <p>${esc(t('Database {allocated} · {reusable} reusable. Totals show stored content sizes. Cleanup may leave the file size unchanged.',
      {allocated:size(report.allocated),reusable:size(report.reusable)}))}</p>
    ${report.cutoff?`<p>${esc(t('Includes responses from all inboxes before {date} at 00:00 UTC.',{date:report.cutoff.slice(0,10)}))}</p>`:''}`
}

function row(item:RetentionItem) {
  const name=item.kind==='release'?t('Release'):item.kind==='revision'?t('Revision'):t('Response')
  const source=item.kind==='revision'?[item.title,item.pageId].filter(Boolean).join(' · '):item.kind==='response'?item.plugin:''
  const label=item.kind==='recovery'?t('Recovery copy #{id} · draft version {version}',{id:String(item.id),version:String(item.version)}):
    name+' #'+item.id+(source?' · '+source:'')
  return `<li><span>${esc(label)}</span>
    <small>${esc(new Date(item.created).toLocaleString(adminLanguage()))} · ${number(item.bytes)} B</small></li>`
}

export function mountRetention(root:HTMLElement) {
  root.innerHTML=`<section class="m-card sh-tool" aria-labelledby="retention-title">
    <h2 id="retention-title">${icon('database',19)}${esc(t('Storage and retention'))}</h2>
    <p>${esc(t('Leave fields blank to keep everything. Preview a one-time cleanup. The live release, draft and media stay.'))}</p>
    <p>${esc(t('Enter 0 for recovery copies to select them all for deletion.'))}</p>
    <form class="m-form">
      <div class="sh-policy">${Object.entries(fields).map(([key,label])=>
        input(key,t(label),'','type="number" min="'+(key==='keepRecoveries'?0:1)+'" step="1" placeholder="'+esc(t('Keep all'))+'"'+(key==='responseDays'?' max="36500"':''))).join('')}</div>
      <div class="m-row"><button class="mb" type="submit">${esc(t('Preview cleanup'))}</button></div>
    </form>
    <p role="status"></p><div class="sh-retention m-form"></div>
  </section>`
  const form=required<HTMLFormElement>(root,'form')
  const notice=required(root,'[role=status]'),result=required(root,'.sh-retention')
  const controls=form.querySelectorAll<HTMLInputElement|HTMLButtonElement>('input,button')
  form.oninput=()=>{notice.textContent='';result.replaceChildren()}
  form.onsubmit=event=>{
    event.preventDefault()
    const policy:RetentionPolicy={}
    for(const key of Object.keys(fields) as (keyof RetentionPolicy)[]) {
      const field=required<HTMLInputElement>(form,'[name="'+key+'"]')
      if(field.value) policy[key]=field.valueAsNumber
    }
    void review(policy)
  }
  async function review(policy:RetentionPolicy,stamp?:string) {
    for(const control of controls) control.disabled=true
    notice.textContent=t(stamp?'Deleting listed records…':'Checking storage…')
    result.replaceChildren()
    try {
      const report=await api<RetentionReport>('retention',stamp?{policy,stamp,confirm:true}:{policy})
      const {candidates,removed}=report
      result.innerHTML=overview(report)
      if(removed!==undefined) {
        form.reset()
        notice.textContent=removed===1?t('Deleted 1 record. No future cleanup is scheduled.'):
          t('Deleted {count} records. No future cleanup is scheduled.',{count:number(removed)})
        return
      }
      if(!candidates.length) {
        notice.textContent=t('No records selected for deletion.')
        return
      }
      notice.textContent=t(candidates.length===1?'Review 1 record · {size}. Nothing has been deleted.':
        'Review {count} records · {size}. Nothing has been deleted.',{
        count:number(candidates.length),size:size(candidates.reduce((n,item)=>n+item.bytes,0))})
      result.insertAdjacentHTML('beforeend',`<ul tabindex="0" aria-label="${esc(t('Records to delete'))}"></ul>
        <button type="button" class="mb" data-more>${esc(t('Show more'))}</button>
        <p>${esc(t('Check your backup first. Deleting history and responses cannot be undone.'))}</p>
        ${candidates.some(item=>item.kind==='recovery')?`<p>${esc(t('You will lose the option to restore the listed draft copies.'))}</p>`:''}
        ${flag('confirm',t('I have reviewed these records and approve their permanent deletion.'))}
        <button type="button" class="mb danger" disabled>${esc(t('Delete listed records'))}</button>`)
      const list=required(result,'ul'),more=required<HTMLButtonElement>(result,'[data-more]')
      let shown=0
      function show() {
        list.insertAdjacentHTML('beforeend',candidates.slice(shown,shown+100).map(row).join(''))
        shown+=100
        more.hidden=shown>=candidates.length
      }
      more.onclick=show
      show()
      const agree=required<HTMLInputElement>(result,'[name=confirm]'),remove=required<HTMLButtonElement>(result,'.danger')
      agree.onchange=()=>{remove.disabled=!agree.checked}
      remove.onclick=()=>{if(agree.checked && report.stamp) void review(policy,report.stamp)}
    } catch(error) { notice.textContent=t(errorMessage(error)) }
    finally { for(const control of controls) control.disabled=false }
  }
}
