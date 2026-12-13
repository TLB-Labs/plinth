import type {BlockOptions,RenderOptions} from '../../types/blocks.ts'
import {translate} from '../site/i18n.ts'

export const readingCSS=`
.site .reading-preferences:has(>[data-reading-controls][hidden]) {display:none!important}
.site [data-reading-controls] {container-type:inline-size;display:flex;align-items:center;flex-wrap:wrap;gap:12px 20px;padding:14px 18px;border:1px solid color-mix(in srgb,currentColor 26%,transparent);border-radius:14px;background:var(--paper,#fff);color:var(--ink,#18191b);font:500 14px/1.4 var(--body,Arial),sans-serif;text-align:start}
.site [data-reading-controls][hidden] {display:none}
.site [data-reading-controls] strong {font-weight:650;font-size:16px}
.site [data-reading-controls] :where(label,div) {display:flex;align-items:center;gap:8px;min-width:0}
.site [data-reading-controls] label {cursor:pointer;min-height:40px}
.site [data-reading-controls] label:has(:disabled) {cursor:default;opacity:.65}
.site [data-reading-controls] input {margin:0;width:18px;height:18px;flex:none;accent-color:var(--ink,#18191b)}
.site [data-reading-controls] div {flex-wrap:wrap}
.site [data-reading-controls] div>div {gap:4px;padding:4px;background:color-mix(in srgb,currentColor 8%,transparent);border-radius:10px}
.site [data-reading-controls] button {min-height:38px;padding:6px 10px;border-radius:7px;font-variant-numeric:tabular-nums}
.site [data-reading-controls] button[aria-pressed=true] {background:var(--ink,#18191b);color:var(--paper,#fff);font-weight:700}
.site [data-reading-controls] button:hover {box-shadow:inset 0 0 0 1px currentColor}
.site [data-reading-controls] :focus-visible {outline:3px solid var(--ink,#18191b);outline-offset:2px}
.site [data-reading-reset] {text-decoration:underline;text-underline-offset:3px}
.site[data-reading-large] [data-reading-text][style] {font-size:var(--plinth-reading-size)!important;overflow-wrap:anywhere}
.site[data-reading-large] :is(.site-search,.nav>div,.row) {flex-wrap:wrap}
.site[data-reading-contrast] {--paper:#fff;--ink:#101010;--accent:#003b89;background:white!important;color:#101010!important}
.site[data-reading-contrast] [data-reading-text],.site[data-reading-contrast] .node[data-reading-text] {color:#101010!important;background:#fff!important;-webkit-text-fill-color:currentColor!important;opacity:1!important;text-shadow:none!important}
.site[data-reading-contrast] :is(a[data-reading-text],a [data-reading-text]) {color:#003b89!important;text-decoration:underline!important;text-underline-offset:.15em}
.site[data-reading-contrast] :is(button,input,select,textarea)[data-reading-text] {border:2px solid currentColor!important}
@container (width < 270px) {.site [data-reading-controls] button {padding-inline:4px}}
@media (forced-colors:active) {.site [data-reading-controls] button[aria-pressed=true] {outline:2px solid Highlight;outline-offset:-3px}}
@media print {.site .reading-preferences {display:none!important}}
`

export function readingPreferences(b:BlockOptions,{site,escape,edit}:RenderOptions) {
  const t=(key:string)=>escape(translate(site,key))
  const label=b.label?.trim()?escape(b.label):t('Reading preferences')
  const sizes=[100,115,130,150].map(size=>'<button type="button" data-reading-size="'+size+
    '" aria-pressed="'+(size===100)+'">'+size+'%</button>').join('')
  return '<div data-reading-controls role="group" aria-label="'+label+'" '+(edit?'inert':'hidden')+'>'+
    '<strong aria-hidden="true">'+label+'</strong>'+
    '<div role="group" aria-label="'+t('Text size')+'"><span aria-hidden="true">'+t('Text size')+'</span><div>'+sizes+'</div></div>'+
    '<label><input type="checkbox" autocomplete="off" data-reading-high>'+t('Higher contrast')+'</label>'+
    '<label><input type="checkbox" autocomplete="off" data-reading-remember>'+t('Remember on this device')+'</label>'+
    '<span role="status" hidden>'+t('This browser cannot save reading preferences.')+'</span>'+
    '<button type="button" data-reading-reset>'+t('Reset')+'</button></div>'
}
