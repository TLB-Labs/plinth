import type {Plugin,PluginField} from '../../types/extensions.ts'
import {isPublic} from '../../public/site/content.ts'
import {imageAttrs} from '../../public/site/responsive-image.ts'
import {plan} from './maps/plan.ts'

const stops=[
  {label:'West gate',x:'15',y:'75',description:'Start at the gatehouse. Follow the diagonal path north-east to the studio.'},
  {label:'Print studio',x:'30',y:'35',description:'The studio entrance faces the path. Turn south-east towards the round courtyard.'},
  {label:'Sculpture court',x:'50',y:'52',description:'Cross the courtyard and take the north-east path to the glass roof.'},
  {label:'Glasshouse',x:'72',y:'28',description:'From the south door, walk down the east path towards the water.'},
  {label:'Lakeside café',x:'82',y:'70',description:'Finish on the terrace overlooking the lake, just north of the jetty.'}
].map(stop=>({...stop,url:'',linkLabel:''}))

const fields:PluginField[]=[
  {key:'title',label:'Map heading',type:'text',default:'Garden trail'},
  {key:'image',label:'Plan image',type:'image',default:''},
  {key:'alt',label:'Plan description',type:'text',default:''},
  {key:'stops',label:'Stops in route order',rowLabel:'Stop',type:'rows',min:1,max:40,default:JSON.stringify(stops),
    pointPicker:{image:'image',x:'x',y:'y',fallback:plan},
    columns:[
      {key:'label',label:'Place name',type:'text',default:'New stop'},
      {key:'x',label:'From left (%)',type:'decimal',min:0,max:100,default:'50'},
      {key:'y',label:'From top (%)',type:'decimal',min:0,max:100,default:'50'},
      {key:'description',label:'Directions or details',type:'multiline',default:''},
      {key:'url',label:'Public page URL',type:'url',default:''},
      {key:'linkLabel',label:'Link text',type:'text',default:''}
    ]},
  {key:'route',label:'Show route on arrival',type:'boolean',default:'true'},
  {key:'pin',label:'Pin colour',type:'color',default:'#183f39'},
  {key:'text',label:'Pin text',type:'color',default:'#ffffff'},
  {key:'line',label:'Route colour',type:'color',default:'#a63a18'},
  {key:'radius',label:'Corner radius',type:'number',min:0,max:48,default:'16'}
]
const defaults=Object.fromEntries(fields.map(field=>[field.key,field.default??'']))
const validPoint=(value:unknown)=>typeof value==='string' && /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) && +value<=100
function readStops(raw:string):typeof stops {
  try {
    const rows:unknown=JSON.parse(raw)
    return Array.isArray(rows)?rows.filter(row=>row && typeof row.label==='string' && row.label.trim() &&
      validPoint(row.x) && validPoint(row.y) && typeof row.description==='string' &&
      typeof row.url==='string' && typeof row.linkLabel==='string').slice(0,40):[]
  } catch {return []}
}

const css=`
.site .plinth-map {container:plinth-map / inline-size;text-align:start;--edge:color-mix(in srgb,currentColor 22%,transparent)}
.site .plinth-map h2 {margin:0 0 .65em;font:600 clamp(1.5em,4.2cqw,2.5em)/1.15 var(--display);letter-spacing:-.03em}
.site .plinth-map [data-layout] {display:grid;grid-template-columns:minmax(0,1fr);gap:clamp(16px,3cqw,36px);align-items:start}
@container plinth-map (min-width:760px) {.site .plinth-map [data-layout] {grid-template-columns:minmax(0,1.8fr) minmax(0,1fr)}}
.site .plinth-map [data-viewport] {position:relative;overflow:auto;direction:ltr;max-height:75dvh;border-radius:var(--map-radius);background:color-mix(in srgb,var(--map-pin) 7%,var(--paper));box-shadow:inset 0 0 0 1px var(--edge)}
.site .plinth-map [data-viewport][data-zoomed] {cursor:grab}
.site .plinth-map [data-viewport][data-dragging] {cursor:grabbing}
.site .plinth-map [data-plane] {width:100%;padding:22px;user-select:none}
.site .plinth-map [data-plot] {position:relative}
.site .plinth-map :is([data-plot]>img,[data-plot]>svg:first-child) {width:100%;height:auto;display:block;pointer-events:none}
.site .plinth-map [data-route] {position:absolute;inset:0;width:100%;height:100%;pointer-events:none;color:var(--map-line)}
.site .plinth-map [data-pin] {position:absolute;left:var(--x);top:var(--y);transform:translate(-50%,-50%);display:grid;place-items:center;width:42px;height:42px;border-radius:50%}
.site .plinth-map [data-pin]:is(:hover,:focus-visible,[aria-current]) {z-index:1}
.site .plinth-map :is([data-pin],[data-stop])>span:first-child {background:var(--map-pin);color:var(--map-text);width:32px;height:32px;display:inline-grid;place-items:center;border:2px solid #fff;box-shadow:0 1px 5px #17252340;border-radius:50%;font:650 15px/1 var(--body);flex:none}
.site .plinth-map :is([data-pin],[data-stop]):is([aria-current],:hover)>span:first-child {box-shadow:0 0 0 3px var(--map-pin),0 0 0 5px white}
.site .plinth-map [data-tools] {display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:.8em}
.site .plinth-map [data-tools] button {min-height:44px;min-width:44px;padding:.45em .8em;border:1px solid var(--edge);border-radius:min(12px,var(--map-radius))}
.site .plinth-map [data-tools] button:is(:hover,[aria-pressed=true]):enabled {color:var(--map-text);background:var(--map-pin)}
.site .plinth-map [data-tools] button:disabled {opacity:.5;cursor:default}
.site .plinth-map [data-tools] [data-scale] {min-width:4ch;text-align:center;font-variant-numeric:tabular-nums}
.site .plinth-map :is(button,a,ol,[data-viewport]):focus-visible {outline:3px solid var(--ink);outline-offset:2px;box-shadow:0 0 0 2px white}
.site .plinth-map [data-help] {display:block;margin-top:.65em}
.site .plinth-map [role=status] {margin-top:.7em;font-weight:600}
.site .plinth-map ol {margin:0;padding:0;list-style:none;max-height:clamp(20rem,54cqw,42rem);overflow:auto}
@container plinth-map (width < 760px) {.site .plinth-map ol:not([tabindex]) {max-height:none;overflow:visible}}
.site .plinth-map li {padding:.75em .6em;border-bottom:1px solid var(--edge)}
.site .plinth-map li:has([aria-current]) {background:color-mix(in srgb,var(--map-pin) 8%,transparent)}
.site .plinth-map [data-stop] {display:flex;align-items:center;gap:.8em;text-align:start;min-height:44px;font-weight:650;width:100%}
.site .plinth-map li :is(p,a) {margin:.35em 0;margin-inline-start:calc(32px + .8em)}
.site .plinth-map li p {white-space:pre-line}
.site .plinth-map a {display:inline-block;text-decoration:underline;text-underline-offset:.2em}
.site .plinth-map [hidden] {display:none}
@media print {.site .plinth-map :is(ol,[data-viewport]) {max-height:none;overflow:visible}.site .plinth-map [data-plane] {width:100%!important}.site .plinth-map :is([data-tools],[data-help],[role=status]) {display:none}}
`

export default {
  apiVersion:1,
  title:'Plinth Maps',version:'1.0.0',icon:'map-pinned',
  description:'Place numbered stops on a local plan and connect them into a walkable guide.',
  fields,defaults:{values:defaults,width:100},css,
  render(block,escape,{site,mediaURL,permalink,edit}) {
    const v={...defaults,...block.values}
    const rows=readStops(v.stops)
    if(!rows.length) return edit?'<p>Add a named stop and place it on the plan.</p>':''
    const image=mediaURL(v.image)
    const title=v.title.trim()||'Map'
    const art=/\.(?:png|webp|jpg|avif|gif)$/.test(image)?'<img loading="lazy" draggable="false" src="'+escape(image)+'" alt="'+
      escape(v.alt.trim()||title)+'"'+imageAttrs(site.image?.(image),'auto, 100vw')+'>':
      plan.replace('aria-hidden="true"',()=>'role="img" aria-label="'+escape(v.alt.trim()||'Garden plan with a gate in the west and a lake to the south')+'"')
    const color=(key:string)=>/^#[\da-f]{6}$/i.test(v[key])?v[key]:defaults[key]
    const style='--map-pin:'+color('pin')+';--map-text:'+color('text')+';--map-line:'+color('line')+
      ';--map-radius:'+(/^\d{1,2}$/.test(v.radius)?v.radius:defaults.radius)+'px'
    const points=rows.map(row=>Number(row.x)+','+Number(row.y)).join(' ')
    const route=rows.length<2?'':'<svg data-route aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" stroke-linejoin="round"'+
      (v.route==='true'?'':' hidden')+'><polyline vector-effect="non-scaling-stroke" points="'+points+'" stroke="white" stroke-width="7"/>'+
      '<polyline vector-effect="non-scaling-stroke" points="'+points+'" stroke="currentColor" stroke-width="4" stroke-dasharray="8 5"/></svg>'
    const pins=rows.map((row,i)=>'<button type="button" disabled data-pin style="--x:'+Number(row.x)+'%;--y:'+Number(row.y)+'%" aria-label="'+
      escape('Stop '+(i+1)+', '+row.label)+'"><span>'+(i+1)+'</span></button>').join('')
    const list=rows.map((row,i)=>{
      const url=row.url.trim()
      const path=url.split('#')[0]
      const publicLink=/^\/(?!\/)/.test(path) && !/[\s\\]/.test(url) &&
        site.pages.some(page=>isPublic(page) && permalink(site,page)===path)
      const link=publicLink?'<a href="'+escape(url)+'">'+escape(row.linkLabel.trim()||'More about '+row.label)+'</a>':
        url && edit?'<small>Choose a public page on this site.</small>':''
      return '<li><button type="button" data-stop disabled><span>'+(i+1)+'</span><span>'+escape(row.label)+'</span></button>'+
        (row.description?'<p>'+escape(row.description)+'</p>':'')+link+'</li>'
    }).join('')
    return '<section class="plinth-map" style="'+style+'" aria-label="'+escape(title)+'"><h2>'+escape(title)+'</h2>'+
      '<div data-layout><div><div data-viewport role="group" aria-label="Map view"><div data-plane><div data-plot>'+art+route+pins+
      '</div></div></div><div data-tools hidden><button type="button" data-less aria-label="Zoom out">−</button>'+
      '<span data-scale>100%</span><button type="button" data-more aria-label="Zoom in">+</button><button type="button" data-reset>Reset view</button>'+
      (route?'<button type="button" data-toggle aria-pressed="'+(v.route==='true')+'">Route</button>':'')+'</div>'+
      '<small data-help hidden>Zoom with + or −. Drag or use the arrow keys to move. Press Home to reset.</small><p role="status"></p></div>'+
      '<ol aria-label="Map stops"'+(edit?' tabindex="0"':'')+'>'+list+'</ol></div></section>'
  },
  async mount(element,signal) {
    const {mountMap}=await import('./maps/controls.ts')
    if(!signal.aborted) mountMap(element,signal)
  }
} satisfies Plugin
