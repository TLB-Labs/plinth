import type {Escape,ListRow} from '../../types/blocks.ts'
import type {Site} from '../../types/content.ts'
import {locale,translate} from '../site/i18n.ts'

export function checklistRow(row:ListRow,body:string,esc:Escape,edit=false) {
  if(!row.text.trim()) return body
  // A link or footnote in the item stays separate from the checkbox label.
  const tag=edit || row.marks?.some(m=>m.type==='link' || m.type==='footnote')?'div':'label'
  const name=edit?' disabled':tag==='div'?' aria-label="'+esc(row.text)+'"':''
  return '<'+tag+' class="checklist-item"><input type="checkbox" autocomplete="off" data-task'+name+'>'+
    (edit?body:'<span>'+body+'</span>')+'</'+tag+'>'
}

export function checklistHTML(id:string|undefined,html:string,esc:Escape,site?:Site,edit=false) {
  const t=(key:string)=>esc(translate(site,key))
  return '<div class="plinth-checklist" data-checklist="'+esc(id)+'" data-locale="'+esc(locale(site))+'">'+html+
    (edit?'':'<div class="checklist-tools" hidden><div><progress aria-label="'+t('Checklist progress')+'"></progress>'+
      '<span role="status"></span></div><div><label hidden><input type="checkbox" autocomplete="off" data-remember>'+
      t('Remember on this device')+'</label><span role="status" hidden>'+t('This browser cannot save progress.')+'</span>'+
      '<button type="button">'+t('Reset checklist')+'</button></div></div>')+'</div>'
}

export const checklistCSS=`
.site .plinth-checklist ul{list-style:none;padding-inline-start:1.25em}
.site .plinth-checklist>ul,.site .plinth-checklist ul>li{padding-inline-start:0}
.site .plinth-checklist .checklist-item,.site .plinth-checklist .checklist-tools :is(div,label:not([hidden])){display:flex;align-items:center;gap:.65em}
.site .plinth-checklist .checklist-item{align-items:baseline;min-height:1.85em;font-size:max(1em,15px)}
.site .plinth-checklist input[type=checkbox]{margin:0;flex:none;width:1.06em;height:1.06em;font:inherit;align-self:flex-start;margin-block-start:.22em;accent-color:var(--accent)}
.site .plinth-checklist :is(input:enabled,label){cursor:pointer}
.site .plinth-checklist input:disabled{pointer-events:none}
.site .plinth-checklist input:checked+span{text-decoration:line-through}
.site .plinth-checklist .checklist-tools{font-size:max(.87em,14px);margin-top:1em;border-top:1px solid color-mix(in srgb,currentColor 16%,transparent);padding-top:.8em}
.site .plinth-checklist .checklist-tools div{flex-wrap:wrap}
.site .plinth-checklist .checklist-tools div+div{margin-top:.7em}
.site .plinth-checklist progress{flex:1;min-width:4em;max-width:100%;height:.7em;accent-color:var(--accent)}
.site .plinth-checklist .checklist-tools :is(label,button){min-height:32px}
.site .plinth-checklist .checklist-tools input{align-self:center;margin:0}
.site .plinth-checklist button{margin-inline-start:auto;text-decoration:underline;text-underline-offset:.18em}
.site .plinth-checklist :focus-visible{outline:2px solid currentColor;outline-offset:3px}
`
