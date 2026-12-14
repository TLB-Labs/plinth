import {publicEntries,pluginRows,validFieldValue,type Site,type Plugin,type PluginField} from 'plinth-cms'
import {cartesian,circular,amount,description,type Chart,type Point} from './charts/plot.ts'

const manual={key:'source',value:'manual'},entries={key:'source',value:'entries'}
const points:PluginField={key:'points',label:'Data points',type:'rows',rowLabel:'Point',min:0,max:24,visibleWhen:manual,columns:[
  {key:'label',label:'Category',type:'text',default:'New category'},
  {key:'value',label:'Value',type:'decimal',default:'0'},
  {key:'second',label:'Second value',type:'decimal',default:'0'}
],default:JSON.stringify([
  {label:'Jan',value:'42',second:'31'},{label:'Feb',value:'58',second:'37'},
  {label:'Mar',value:'51',second:'48'},{label:'Apr',value:'73',second:'61'},{label:'May',value:'86',second:'68'}
])}
const fields:PluginField[]=[
  {key:'title',label:'Chart title',type:'text',default:'Workshop attendance'},
  {key:'kind',label:'Chart type',type:'select',default:'bar',options:[
    {value:'bar',label:'Bar'},{value:'line',label:'Line'},{value:'donut',label:'Donut'},{value:'pie',label:'Pie'}
  ]},
  {key:'unit',label:'Unit',type:'text',default:''},
  {key:'series',label:'Series name',type:'text',default:'Visitors'},
  {key:'comparison',label:'Second series name (bar and line only)',type:'text',default:''},
  {key:'source',label:'Data source',type:'select',default:'manual',options:[
    {value:'manual',label:'Manual values'},{value:'entries',label:'Public entries'}
  ]},
  points,
  {key:'collection',label:'Content type slug',type:'text',default:'post',visibleWhen:entries},
  {key:'category',label:'Category slug (optional)',type:'text',default:'',visibleWhen:entries},
  {key:'field',label:'Numeric field key',type:'text',default:'value',visibleWhen:entries},
  {key:'secondField',label:'Second field key',type:'text',default:'previous',visibleWhen:entries},
  {key:'sort',label:'Entry order',type:'select',default:'newest',visibleWhen:entries,options:[
    {value:'newest',label:'Newest first'},{value:'oldest',label:'Oldest first'},{value:'title',label:'Title'}
  ]},
  {key:'limit',label:'Maximum entries',type:'number',min:1,max:24,default:'8',visibleWhen:entries},
  {key:'color',label:'First color',type:'color',default:'#126a68'},
  {key:'secondColor',label:'Second color',type:'color',default:'#c25c2a'}
]
const defaults=Object.fromEntries(fields.map(field=>[field.key,field.default??'']))

function chartData(site:Site,config:Record<string,string>,compare:boolean) {
  if(config.source==='manual') return (pluginRows(points,config.points)||[]).filter(row=>row.label.trim()).map(row=>({
    label:row.label.trim(),values:compare?[+row.value,+row.second]:[+row.value]
  }))
  const keys=compare?[config.field.trim(),config.secondField.trim()]:[config.field.trim()]
  const data:Point[]=[]
  if(config.source!=='entries' || !validFieldValue({type:'number',min:1,max:24},config.limit)) return data
  const sort=config.sort==='oldest'||config.sort==='title'?config.sort:'newest'
  const rows=publicEntries(site,{type:config.collection.trim(),category:config.category.trim(),sort,fields:keys})
  for(const row of rows) {
    const values=row.fields
    if(!keys.every(key=>Object.hasOwn(values,key) && validFieldValue({type:'decimal'},values[key]?.trim()))) continue
    data.push({label:row.title,values:keys.map(key=>Number(values[key]))})
    if(data.length===+config.limit) break
  }
  return data
}

function mount(element:HTMLElement,signal:AbortSignal) {
  const targets=[...element.querySelectorAll<HTMLElement|SVGElement>('[data-point]')]
  const output=element.querySelector('output')
  if(!output || !targets.length) return
  const plot=element.querySelector<HTMLElement>('.pc-scroll:has(>svg)')
  if(plot) {
    const hint=document.createElement('small')
    hint.className='pc-hint'
    hint.textContent='Scroll sideways to see all '+targets.length+' categories'
    plot.after(hint)
    const measure=()=>{hint.hidden=plot.scrollWidth<=plot.clientWidth+1}
    measure()
    const size=new ResizeObserver(measure)
    size.observe(plot)
    signal.addEventListener('abort',()=>{size.disconnect();hint.remove()},{once:true})
  }
  function select(index:number,hover=false) {
    for(const [i,item] of targets.entries()) {
      item.setAttribute('aria-pressed',String(i===index))
      if(!hover) item.tabIndex=i===index?0:-1
    }
    for(const slice of element.querySelectorAll<SVGElement>('[data-slice]')) slice.classList.toggle('pc-active',Number(slice.dataset.slice)===index)
    output!.textContent=targets[index].getAttribute('aria-label')
  }
  function activate(event:Event) {
    if(!(event.target instanceof Element)) return
    const item=event.target.closest<HTMLElement|SVGElement>('[data-point],[data-slice]')
    if(item) select(Number(item.dataset.point??item.dataset.slice),event.type==='pointerover')
  }
  for(const type of ['click','focusin','pointerover']) element.addEventListener(type,activate,{signal})
  element.addEventListener('keydown',event=>{
    if(!(event.target instanceof Element)) return
    const index=targets.findIndex(item=>item===event.target)
    if(index<0 || event.metaKey || event.altKey || event.ctrlKey) return
    const last=targets.length-1
    const next:Record<string,number>={ArrowRight:Math.min(index+1,last),ArrowDown:Math.min(index+1,last),
      ArrowLeft:Math.max(index-1,0),ArrowUp:Math.max(index-1,0),Home:0,End:last,Enter:index,' ':index}
    if(!Object.hasOwn(next,event.key)) return
    event.preventDefault()
    if(index===next[event.key]) select(index)
    else targets[next[event.key]].focus()
  },{signal})
  select(0)
}

export default {
  apiVersion:1,title:'Plinth Charts',
  description:'Plot manual data or public entry fields as interactive bar, line, donut and pie charts.',
  version:'1.0.0',icon:'chart-column',defaults:{width:100},fields,
  render(block,esc,{site,edit}) {
    const config={...defaults,...block.values}
    const title=config.title.trim()||'Chart',kind=config.kind
    const round=kind==='donut' || kind==='pie'
    const compare=!round && !!config.comparison.trim()
    const colors=['color','secondColor'].map(key=>validFieldValue({type:'color'},config[key])?config[key]:defaults[key])
    const series=[{name:config.series.trim()||'Value',color:colors[0]}]
    if(compare) series.push({name:config.comparison.trim(),color:colors[1]})
    const chart:Chart={points:chartData(site,config,compare),series,kind,unit:config.unit.trim(),colors}
    const start='<figure class="plinth-chart"><figcaption>'+esc(title)+'</figcaption>'
    if(!chart.points.length) return start+'<p>'+(edit && config.source==='entries'?
      'Check the content type and numeric field keys on public entries.':'No chart data available.')+'</p></figure>'
    const key=series.map(s=>'<span><i style="background:'+s.color+'"></i>'+esc(s.name)+'</span>').join('')
    const table='<details><summary>View data table</summary><div class="pc-scroll"><table aria-label="'+esc(title)+'">'+
      '<thead><tr><th scope="col">Category</th>'+series.map(s=>'<th scope="col">'+esc(s.name)+'</th>').join('')+
      '</tr></thead><tbody>'+chart.points.map(p=>'<tr><th scope="row">'+esc(p.label)+'</th>'+
        p.values.map(value=>'<td>'+esc(amount(value,chart.unit))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></details>'
    return start+'<div class="pc-legend">'+key+'</div>'+(round?circular(chart,esc):cartesian(chart,esc))+
      '<output aria-live="polite">'+esc(description(chart,chart.points[0]))+'</output>'+table+'</figure>'
  },
  mount,
  css:`
.site .plinth-chart{container:plinth-chart / inline-size;margin:0;padding:clamp(14px,3cqw,32px);border:1px solid color-mix(in srgb,currentColor 20%,transparent);border-radius:15px;text-align:start;font-variant-numeric:tabular-nums}
.site .plinth-chart figcaption{font:600 clamp(1.2em,4cqw,1.85em)/1.18 var(--display);letter-spacing:-.025em}
.site .plinth-chart .pc-legend{display:flex;gap:.55em 1.3em;flex-wrap:wrap;font-size:.9em;margin:1em 0}
.site .plinth-chart .pc-legend span,.site .plinth-chart .pc-key button{display:flex;align-items:center;gap:.55em}
.site .plinth-chart i{flex:none;width:.8em;height:.8em;border-radius:3px}
.site .plinth-chart .pc-scroll{overflow-x:auto;overscroll-behavior-inline:contain}
.site .plinth-chart .pc-hint:not([hidden]){display:block;margin:.4em 0 .8em;text-align:center;font-size:.85em}
.site .plinth-chart .pc-hint::before{content:"↔";margin-inline-end:.45em}
.site .plinth-chart svg{display:block;width:100%;height:auto;margin:auto;fill:currentColor;font-size:13px}
.site .plinth-chart :is([data-point],[data-slice]),.site .plinth-chart summary{cursor:pointer}
.site .plinth-chart .pc-target{fill:currentColor;fill-opacity:0}
.site .plinth-chart [aria-pressed=true] .pc-target{fill-opacity:.065}
.site .plinth-chart g:focus-visible{outline:none}
.site .plinth-chart g:focus-visible .pc-target{stroke:currentColor;stroke-width:2}
.site .plinth-chart .pc-round{display:grid;gap:1.4em;align-items:center;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
.site .plinth-chart .pc-round svg{max-width:300px}
.site .plinth-chart .pc-key{display:grid;gap:.15em;max-height:20em;overflow:auto}
.site .plinth-chart .pc-key button{padding:.6em;border-radius:.45em;text-align:start;min-height:42px}
.site .plinth-chart .pc-key b{margin-inline-start:auto;font-weight:550}
.site .plinth-chart .pc-key button[aria-pressed=true]{background:color-mix(in srgb,currentColor 8%,transparent)}
.site .plinth-chart .pc-key button:focus-visible{outline:2px solid;outline-offset:-2px}
.site .plinth-chart .pc-active{filter:brightness(.82)}
.site .plinth-chart output{display:block;margin:1.1em 0;padding:.8em 1em;border-radius:.6em;font-weight:550;background:color-mix(in srgb,currentColor 6%,transparent)}
.site .plinth-chart summary{padding:.45em 0;text-decoration:underline;text-underline-offset:.2em;font-size:.9em}
.site .plinth-chart table{width:100%;border-collapse:collapse;font-size:.92em}
.site .plinth-chart :is(th,td){padding:.65em .45em;border-bottom:1px solid color-mix(in srgb,currentColor 18%,transparent);text-align:end}
.site .plinth-chart th:first-child{text-align:start}
@media (forced-colors:active){
  .site .plinth-chart :is(i,polyline,[data-slice],[data-point] [fill]){forced-color-adjust:none}
  .site .plinth-chart i{outline:2px solid CanvasText}
  .site .plinth-chart .pc-legend span+span i{outline-style:dashed}
  .site .plinth-chart [data-point] rect[fill]{stroke:CanvasText;stroke-width:2}
  .site .plinth-chart [data-point] rect[fill]+rect[fill]{stroke-dasharray:5 3}
}
@container plinth-chart (max-width:440px){.site .plinth-chart .pc-round{grid-template-columns:minmax(0,1fr)}.site .plinth-chart .pc-round svg{max-width:215px}}
`
} satisfies Plugin
