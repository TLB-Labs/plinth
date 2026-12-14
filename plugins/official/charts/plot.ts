import type {Escape} from 'plinth-cms'

export interface Point {label:string;values:number[]}
export interface Series {name:string;color:string}
export interface Chart {
  points:Point[]
  series:Series[]
  kind:string
  unit:string
  colors:string[]
}
const number=new Intl.NumberFormat('en',{maximumSignificantDigits:16})
const percentage=new Intl.NumberFormat('en',{style:'percent',maximumFractionDigits:1})
const compact=new Intl.NumberFormat('en',{notation:'compact',maximumSignificantDigits:3})
export function amount(n:number,unit:string) {
  return number.format(n)+(unit?(unit==='%'?'':' ')+unit:'')
}
export function description(chart:Chart,point:Point) {
  return [point.label,...point.values.map((v,i)=>chart.series[i].name+' '+amount(v,chart.unit))].join(' · ')
}

function axis(values:number[]) {
  const low=Math.min(0,...values),high=Math.max(0,...values)
  const gap=(high-low || 1)/4
  const power=10**Math.floor(Math.log10(gap))
  const step=([1,2,2.5,5,10].find(m=>m*power>=gap)??10)*power
  const start=Math.floor(low/step),end=Math.ceil((high || (low?0:1))/step)
  return {ticks:Array.from({length:end-start+1},(_,i)=>(start+i)*step),
    y:(n:number)=>214-194*(n/step-start)/(end-start)}
}
const marker=(i:number,label:string,esc:Escape)=>' data-point="'+i+'" tabindex="'+(i?'-1':'0')+'" aria-pressed="'+(i===0)+'" aria-label="'+esc(label)+'"'

export function cartesian(chart:Chart,esc:Escape) {
  const {points,series,kind}=chart
  const {ticks,y}=axis(points.flatMap(p=>p.values))
  const width=Math.max(390,points.length*68+74)
  const cell=(width-74)/points.length
  const x=(i:number)=>60+(i+.5)*cell
  const zero=y(0)
  const grid=ticks.map(n=>{
    const label=n && (Math.abs(n)<.001 || Math.abs(n)>=1e12)?n.toExponential(1):compact.format(n)
    return '<text x="49" y="'+(y(n)+4)+'" text-anchor="end">'+esc(label)+'</text>'+
      '<path d="M60 '+y(n)+'H'+(width-14)+'" stroke="currentColor" opacity="'+(n===0?'.6':'.14')+'"/>'
  }).join('')
  const lines=kind==='line'?series.map((s,j)=>'<polyline fill="none" stroke="'+s.color+'" stroke-width="3" stroke-linejoin="round"'+
    (j?' stroke-dasharray="6 4"':'')+' points="'+points.map((p,i)=>x(i)+','+y(p.values[j])).join(' ')+'"/>').join(''):''
  const groups=points.map((p,i)=>{
    const bar=Math.min(58,cell*.64)/series.length
    const left=x(i)-bar*series.length/2
    const marks=p.values.map((v,j)=>{
      const color=series[j].color,top=y(v)
      if(kind==='line') return '<circle cx="'+x(i)+'" cy="'+top+'" r="5" fill="'+color+'" stroke="var(--paper)" stroke-width="2"/>'
      return '<rect x="'+(left+j*bar+1)+'" width="'+(bar-2)+'" y="'+Math.min(zero,top)+'" height="'+
        Math.max(1,Math.abs(zero-top))+'" rx="2" fill="'+color+'"/>'
    }).join('')
    const chars=Array.from(p.label),limit=Math.floor(cell/9)
    const label=chars.length>limit?chars.slice(0,limit-1).join('')+'…':p.label
    return '<g role="button"'+marker(i,description(chart,p),esc)+'>'+
      '<rect class="pc-target" x="'+(60+i*cell+1)+'" y="5" width="'+(cell-2)+'" height="240" rx="6"/>'+
      marks+'<text x="'+x(i)+'" y="237" text-anchor="middle">'+esc(label)+'</text></g>'
  }).join('')
  return '<div class="pc-scroll"><svg role="group" aria-label="'+(kind==='line'?'Line':'Bar')+' chart" viewBox="0 0 '+width+' 252" '+
    'style="min-width:'+Math.round(width*.82)+'px;max-width:'+Math.round(width*1.65)+'px">'+grid+lines+groups+'</svg></div>'
}

export function circular(chart:Chart,esc:Escape) {
  const {points,colors,kind,unit}=chart
  const total=points.reduce((sum,p)=>sum+p.values[0],0)
  if(total<=0 || points.some(p=>p.values[0]<0)) return '<p>Use non-negative values with at least one value above zero for this chart.</p>'
  const donut=kind==='donut',radius=donut?39:25
  let offset=0,segments='',legend=''
  for(const [i,p] of points.entries()) {
    const value=p.values[0],share=value/total,color=colors[i]||'hsl('+(i*137%360)+' 52% 45%)'
    if(value) segments+='<circle data-slice="'+i+'" cx="52" cy="52" r="'+radius+'" stroke-width="'+(donut?22:50)+
      '" stroke="'+color+'" pathLength="100" stroke-dasharray="'+(100*share)+' 100" stroke-dashoffset="'+(-100*offset)+'"/>'
    offset+=share
    const ratio=percentage.format(share)
    legend+='<button type="button"'+marker(i,description(chart,p)+' · '+ratio,esc)+'><i style="background:'+color+'"></i>'+
      '<span>'+esc(p.label)+'</span><b>'+esc(ratio)+'</b></button>'
  }
  const center=donut?'<text x="52" y="51" text-anchor="middle" font-size="9" font-weight="600">'+esc(compact.format(total))+
    '</text><text x="52" y="60" text-anchor="middle" font-size="5">Total</text>':''
  return '<div class="pc-round"><svg viewBox="0 0 104 104" role="img" aria-label="'+(donut?'Donut':'Pie')+' chart, total '+
    esc(amount(total,unit))+'"><g transform="rotate(-90 52 52)" fill="none">'+segments+'</g>'+center+
    '</svg><div class="pc-key">'+legend+'</div></div>'
}
