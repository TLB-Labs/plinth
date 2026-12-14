import type {Plugin,PluginField} from '../../types/extensions.ts'
import {estimate,hundredths,type Price} from './calculator/estimate.ts'

const quote={key:'mode',value:'quote'},materials={key:'mode',value:'materials'}
const currencies=['GBP','USD','EUR','CAD','AUD','NZD','CHF','SEK','DKK','NOK','INR','BRL','MXN','HKD','SGD','ZAR']
const fields:PluginField[]=[
  {key:'mode',label:'Calculator',type:'select',default:'quote',options:[
    {value:'quote',label:'Service quote'},{value:'materials',label:'Materials by area'}]},
  {key:'title',label:'Heading',type:'text',default:''},
  {key:'currency',label:'Currency',type:'select',default:'GBP',options:currencies.map(value=>({value,label:value}))},
  {key:'services',type:'rows',label:'Services',rowLabel:'Service',visibleWhen:quote,min:1,max:24,columns:[
    {key:'name',type:'text',label:'Service name',default:'New service'},
    {key:'price',type:'decimal',min:0,max:999999.99,label:'Price per unit',default:'50'}
  ],default:JSON.stringify([{name:'Design consultation',price:'75'},{name:'On-site workshop',price:'120'}])},
  {key:'quantityLabel',label:'Quantity label',type:'text',default:'Hours',visibleWhen:quote},
  {key:'quantity',label:'Starting quantity',type:'number',default:'2',min:1,max:9999,visibleWhen:quote},
  {key:'extras',type:'rows',label:'Optional extras',rowLabel:'Extra',visibleWhen:quote,min:0,max:24,columns:[
    {key:'name',type:'text',label:'Extra name',default:'New extra'},
    {key:'price',type:'decimal',min:0,max:999999.99,label:'One-off price',default:'10'},
    {key:'selected',type:'boolean',label:'Selected by default',default:'false'}
  ],default:JSON.stringify([{name:'Written report',price:'35',selected:'false'},{name:'Follow-up call',price:'25',selected:'false'}])},
  {key:'unit',label:'Area unit',type:'select',default:'m2',visibleWhen:materials,options:[
    {value:'m2',label:'Square metres (m²)'},{value:'ft2',label:'Square feet (ft²)'}]},
  {key:'materials',type:'rows',label:'Materials',rowLabel:'Material',visibleWhen:materials,min:1,max:24,columns:[
    {key:'name',type:'text',label:'Material name',default:'New material'},
    {key:'coverage',type:'decimal',min:0.01,max:999999.99,label:'Area per pack',default:'1'},
    {key:'price',type:'decimal',min:0,max:999999.99,label:'Price per pack',default:'25'}
  ],default:JSON.stringify([{name:'Oak boards',coverage:'2.2',price:'48'},{name:'Cork tiles',coverage:'1.5',price:'32'}])},
  {key:'area',label:'Starting area',type:'decimal',min:0.01,max:999999.99,default:'20',visibleWhen:materials},
  {key:'waste',label:'Starting waste allowance (%)',type:'decimal',min:0,max:100,default:'10',visibleWhen:materials},
  {key:'fee',label:'Fixed fee',type:'decimal',min:0,max:999999.99,default:'0'},
  {key:'tax',label:'Tax rate (%)',type:'decimal',min:0,max:100,default:'0'},
  {key:'note',label:'Note below estimate',type:'multiline',default:'An estimate only. Contact us for a confirmed price.'},
  {key:'panel',label:'Result background',type:'color',default:'#183d39'},
  {key:'ink',label:'Result text',type:'color',default:'#ffffff'},
  {key:'radius',label:'Corner radius',type:'number',default:'16',min:0,max:48}
]
const defaults=Object.fromEntries(fields.map(field=>[field.key,field.default??'']))
interface Option extends Price {coverage:number;selected:boolean}

function options(raw:string,material=false):Option[]|undefined {
  try {
    const rows:unknown=JSON.parse(raw)
    if(!Array.isArray(rows) || rows.length>24) return
    const result:Option[]=[]
    for(const row of rows) {
      if(!row || typeof row.name!=='string' || !row.name.trim() || typeof row.price!=='string') return
      const cost=hundredths(row.price)
      const coverage=material && typeof row.coverage==='string'?hundredths(row.coverage):0
      if(!Number.isFinite(cost) || material && !(coverage>0)) return
      result.push({name:row.name.trim(),cost,coverage,selected:row.selected==='true'})
    }
    return result
  } catch {return}
}

function formatter(currency:string) {
  const format=new Intl.NumberFormat('en',{style:'currency',currency})
  return (value:number)=>format.format(value/100)
}

const css=`
.site .plinth-calculator {container:plinth-calculator / inline-size;text-align:start;color:var(--ink);background:var(--paper);border-radius:var(--calc-radius);box-shadow:inset 0 0 0 1px color-mix(in srgb,currentColor 20%,transparent)}
.site .plinth-calculator [data-layout] {display:grid;grid-template-columns:minmax(0,1fr);align-items:start;padding:clamp(14px,4cqw,40px);gap:clamp(22px,5cqw,48px)}
@container plinth-calculator (min-width:660px) {.site .plinth-calculator [data-layout] {grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
.site .plinth-calculator h2 {font-family:var(--display);font-size:clamp(1.35em,4cqw,2em);line-height:1.15;letter-spacing:-.025em;margin:0 0 .9em}
.site .plinth-calculator fieldset {border:0;padding:0;margin:0;min-width:0}
.site .plinth-calculator :is(label,legend) {display:grid;gap:.4em;font-weight:550;padding:0;margin-bottom:1em}
.site .plinth-calculator :is([data-selected],input[type=number]) {display:block;min-height:44px;width:100%;min-width:0;padding:.6em .7em;border:1px solid color-mix(in srgb,currentColor 45%,transparent);border-radius:min(9px,var(--calc-radius));font:inherit;font-weight:400;color:inherit;background:var(--paper)}
.site .plinth-calculator fieldset:disabled input {opacity:1}
.site .plinth-calculator [data-picker] {display:grid;grid-template-columns:minmax(0,1fr)}
.site .plinth-calculator [data-selected] {grid-area:1/1;position:relative;padding-inline-end:2em;overflow-wrap:anywhere;pointer-events:none}
.site .plinth-calculator [data-selected]::after {content:"";position:absolute;inset-inline-end:.85em;top:calc(50% - .35em);width:.48em;height:.48em;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
.site .plinth-calculator select {grid-area:1/1;position:relative;min-width:0;width:100%;height:100%;opacity:0;cursor:pointer;font:inherit}
.site .plinth-calculator select:focus-visible+[data-selected] {outline:3px solid currentColor;outline-offset:3px}
.site .plinth-calculator label[data-extra] {grid-template-columns:auto 1fr auto;align-items:center;gap:.7em;margin:0;padding:.55em 0;min-height:44px;border-top:1px solid color-mix(in srgb,currentColor 20%,transparent);font-weight:400;cursor:pointer}
.site .plinth-calculator input[type=checkbox] {width:1.2em;height:1.2em;margin:0;accent-color:var(--calc-panel)}
.site .plinth-calculator button {display:inline-block;text-decoration:underline;text-underline-offset:.2em;min-height:44px}
.site .plinth-calculator :is(button,input):focus-visible {outline:3px solid currentColor;outline-offset:3px}
.site .plinth-calculator [data-result] {color:var(--calc-ink);background:var(--calc-panel);border-radius:var(--calc-radius);padding:clamp(16px,3.5cqw,32px);font-variant-numeric:tabular-nums}
.site .plinth-calculator [data-total] {display:block;font-size:clamp(1.8em,5cqw,3em);line-height:1.2;letter-spacing:-.04em;margin-top:.12em}
.site .plinth-calculator dl {margin:1.25em 0 0}
.site .plinth-calculator dl>div {display:flex;justify-content:space-between;flex-wrap:wrap;gap:.35em 1.2em;padding:.7em 0;border-top:1px solid color-mix(in srgb,currentColor 25%,transparent)}
.site .plinth-calculator dd {font-weight:600;margin:0;margin-inline-start:auto}
.site .plinth-calculator small {display:block;margin-top:.9em;white-space:pre-line;line-height:1.5}
.site .plinth-calculator [hidden] {display:none}
`

export default {
  apiVersion:1,
  title:'Plinth Calculator',
  description:'Build a service quote or work out the packs and budget needed for a project.',
  version:'1.0.0',icon:'calculator',fields,defaults:{values:defaults,width:100},css,
  render(block,escape,{edit}) {
    const v={...defaults,...block.values}
    const material=v.mode==='materials'
    const unit=v.unit==='ft2'?'ft²':'m²'
    const title=v.title.trim() || (material?'Plan your materials':'Estimate your project')
    const choices=options(material?v.materials:v.services,material)
    const extras=material?[]:options(v.extras)
    const currency=currencies.includes(v.currency)?v.currency:'GBP'
    const money=formatter(currency)
    const fee=hundredths(v.fee),tax=hundredths(v.tax)
    const amount=material?hundredths(v.area):Number(v.quantity)
    function invalid(message:string) {
      return '<p>'+escape(edit?message:'An estimate is currently unavailable.')+'</p>'
    }
    if(!choices?.length || !extras) return invalid(material?
      'Give each material a name, a positive area per pack and a non-negative price. Use up to two decimal places.':
      'Add a service and give each service and extra a name and a non-negative price with up to two decimal places.')
    if(!Number.isFinite(fee) || !(tax>=0 && tax<=10000)) return invalid('Check the fixed fee and tax rate. Use a positive fee or zero, and a tax rate from 0 to 100%.')
    const first=choices[0]
    const result=estimate({choice:first,extras:extras.filter(extra=>extra.selected),amount,fee,tax,
      material:material?{coverage:first.coverage,waste:hundredths(v.waste),unit}:undefined},money)
    if(!result) return invalid(material?'Use a positive area and a waste allowance from 0 to 100%. Check the total is within range.':
      'Use a whole quantity from 1 to 9,999. Check the total is within range.')
    const color=(key:string)=>/^#[\da-f]{6}$/i.test(v[key])?v[key]:defaults[key]
    const style='--calc-panel:'+color('panel')+';--calc-ink:'+color('ink')+';--calc-radius:'+(/^\d{1,2}$/.test(v.radius)?v.radius:defaults.radius)+'px'
    // The native picker stays interactive. Its visible label can wrap onto another line.
    const label=(choice:Option)=>escape(choice.name)+' · '+escape(money(choice.cost))+
      (material?' per pack ('+choice.coverage/100+' '+unit+')':' per unit')
    const items=choices.map(choice=>'<option data-cost="'+choice.cost+'" data-coverage="'+choice.coverage+'" data-name="'+escape(choice.name)+'">'+
      label(choice)+'</option>').join('')
    const input=material?'<label>Area ('+unit+')<input type="number" min="0.01" max="999999.99" step="0.01" value="'+amount/100+'" required></label>'+
      '<label>Waste allowance (%)<input type="number" data-waste min="0" max="100" step="0.01" value="'+hundredths(v.waste)/100+'" required></label>':
      '<label>'+escape(v.quantityLabel.trim()||'Quantity')+'<input type="number" min="1" max="9999" step="1" value="'+amount+'" required></label>'
    const checks=extras.map(extra=>'<label data-extra><input type="checkbox" value="'+extra.cost+'"'+(extra.selected?' checked':'')+'><span>'+
      escape(extra.name)+'</span><span>+'+escape(money(extra.cost))+'</span></label>').join('')
    return '<div class="plinth-calculator" style="'+style+'" data-currency="'+currency+'" data-unit="'+unit+'" data-fee="'+fee+'" data-tax="'+tax+'">'+
      '<div data-layout><div><h2>'+escape(title)+'</h2><fieldset disabled><label>'+(material?'Material':'Service')+'<span data-picker><select>'+items+
      '</select><span data-selected aria-hidden="true">'+label(first)+'</span></span></label>'+
      input+(checks?'<fieldset><legend>Optional extras</legend>'+checks+'</fieldset>':'')+
      '<button type="button" hidden>Reset estimate</button></fieldset><small data-example>Example using the starting values.</small></div>'+
      '<div data-result><div role="status" aria-atomic="true"><span>Estimated total</span><strong data-total>'+escape(result.total)+'</strong>'+
      '<dl>'+result.lines.map(([name,value])=>'<div><dt>'+escape(name)+'</dt><dd>'+escape(value)+'</dd></div>').join('')+'</dl><p data-error hidden></p></div>'+
      (v.note?'<small>'+escape(v.note)+'</small>':'')+'</div></div></div>'
  },
  mount(element,signal) {
    const root=element.querySelector<HTMLElement>('.plinth-calculator')
    if(!root) return
    const {currency,fee,tax,unit}=root.dataset
    const money=formatter(currency!)
    const select=root.querySelector('select')!
    const label=root.querySelector('[data-selected]')!
    const quantity=root.querySelector<HTMLInputElement>('input[type=number]')!
    const waste=root.querySelector<HTMLInputElement>('[data-waste]')
    const extras=[...root.querySelectorAll<HTMLInputElement>('input[type=checkbox]')]
    const reset=root.querySelector('button')!
    const total=root.querySelector<HTMLElement>('[data-total]')!
    const lines=root.querySelector('dl')!
    const error=root.querySelector<HTMLElement>('[data-error]')!
    function update() {
      const {name,cost,coverage}=select.selectedOptions[0].dataset
      label.textContent=select.selectedOptions[0].textContent
      const choice={name:name!,cost:Number(cost)}
      const selected=extras.filter(input=>input.checked).map(input=>({name:input.nextElementSibling!.textContent!,cost:Number(input.value)}))
      const result=estimate({choice,extras:selected,amount:waste?hundredths(quantity.value):quantity.valueAsNumber,fee:Number(fee),tax:Number(tax),
        material:waste?{coverage:Number(coverage),waste:hundredths(waste.value),unit:unit!}:undefined},money)
      total.textContent=result?.total || '—'
      error.hidden=!!result
      lines.hidden=!result
      if(!result) {
        error.textContent=!quantity.validity.valid?(waste?'Enter an area from 0.01 to 999,999.99.':'Enter a whole quantity from 1 to 9,999.'):
          waste && !waste.validity.valid?'Enter a waste allowance from 0 to 100%.':'Check the amounts and use up to two decimal places.'
        return
      }
      const rows=result.lines.map(([name,value])=>{
        const row=document.createElement('div'),term=document.createElement('dt'),detail=document.createElement('dd')
        term.textContent=name
        detail.textContent=value
        row.append(term,detail)
        return row
      })
      lines.replaceChildren(...rows)
    }
    root.querySelector('fieldset')!.disabled=false
    root.querySelector('[data-example]')!.remove()
    reset.hidden=false
    root.addEventListener('input',update,{signal})
    reset.addEventListener('click',()=>{
      select.selectedIndex=0
      quantity.value=quantity.defaultValue
      if(waste) waste.value=waste.defaultValue
      for(const extra of extras) extra.checked=extra.defaultChecked
      update()
    },{signal})
    update()
  }
} satisfies Plugin
