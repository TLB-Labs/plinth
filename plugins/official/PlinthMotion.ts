import type {Plugin,PluginField} from '../../types/extensions.ts'
import {validFieldValue} from '../../public/extensions/plugin-fields.ts'

const builtIn={key:'model',value:''}
const shapes=[
  {value:'orbit',label:'Orbital rings'},{value:'coil',label:'Twisted coil'},{value:'knot',label:'Trefoil knot'}
]
const fields:PluginField[]=[
  {key:'model',type:'model',label:'3D model (.glb)',default:''},
  {key:'poster',type:'image',label:'Poster image',default:''},
  {key:'description',type:'text',label:'Model description',default:''},
  {key:'shape',type:'select',label:'Built-in shape',default:'orbit',options:shapes,visibleWhen:builtIn},
  {key:'color',type:'color',label:'Shape color',default:'#4755dc',visibleWhen:builtIn},
  {key:'finish',type:'select',label:'Shape finish',default:'satin',visibleWhen:builtIn,options:[
    {value:'satin',label:'Satin'},{value:'clay',label:'Matte clay'},{value:'metal',label:'Polished metal'}
  ]},
  {key:'motion',type:'select',label:'Motion',default:'scroll',options:[
    {value:'scroll',label:'Follow scroll'},{value:'spin',label:'Continuous turntable'},{value:'manual',label:'Start paused'}
  ]},
  {key:'angle',type:'number',label:'Starting angle (°)',min:0,max:360,default:'0'},
  {key:'travel',type:'number',label:'Rotation on scroll (°)',min:15,max:1080,default:'270',visibleWhen:{key:'motion',value:'scroll'}},
  {key:'duration',type:'number',label:'Seconds per turn',min:4,max:120,default:'24'},
  {key:'reverse',type:'boolean',label:'Reverse rotation',default:'false'},
  {key:'scale',type:'number',label:'Initial zoom (%)',min:50,max:150,default:'100'},
  {key:'background',type:'color',label:'Backdrop',default:'#edf0f9',responsive:true},
  {key:'height',type:'number',label:'Viewer height (px)',min:240,max:1000,default:'460',responsive:true},
  {key:'corners',type:'number',label:'Viewer corners (px)',min:0,max:100,default:'24',responsive:true}
]
const defaults:Record<string,string>=Object.fromEntries(fields.map(f=>[f.key,f.default!]))

// A small static illustration also works on the editable canvas, without WebGL.
function illustration(shape:string) {
  const rings=shape==='coil'?Array.from({length:11},(_,i)=>
    '<ellipse cx="100" cy="'+(40+12*i)+'" rx="'+(62-20*Math.sin(i*.52)).toFixed(1)+'" ry="22" transform="rotate(-15 100 100)"/>').join(''):
    shape==='knot'?'<path stroke-width="20" d="M100 127C-30 200 58 14 100 23S230 200 100 127 34 69 100 69 230 54 100 127Z"/>':
    '<circle cx="100" cy="100" r="37" fill="currentColor"/><ellipse cx="100" cy="100" rx="87" ry="56" transform="rotate(-35 100 100)"/><ellipse cx="100" cy="100" rx="72" ry="49" transform="rotate(52 100 100)"/>'
  return '<svg aria-hidden="true" viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width="7">'+rings+'</svg>'
}

export default {
  apiVersion:1,
  title:'Plinth Motion',
  description:'Turn a 3D model or sculptural shape with a scroll, a drag or an automatic turntable.',
  version:'1.0.0',
  icon:'box',
  fields,
  defaults:{values:defaults,width:100},
  css:`
.site .plinth-motion {position:relative;isolation:isolate;overflow:hidden;background:radial-gradient(ellipse at 40% 22%,#ffffff52,transparent 70%),var(--plinth-field-background,var(--motion-bg));height:var(--plinth-field-height,var(--motion-height));border-radius:var(--plinth-field-corners,var(--motion-corners));width:100%;container-type:inline-size}
.site .plinth-motion [hidden] {display:none!important}
.site .plinth-motion .motion-poster {position:absolute;inset:0;display:grid;place-items:center;align-content:center;gap:16px}
.site .plinth-motion .motion-poster img {position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.site .plinth-motion .motion-poster svg {position:absolute;inset:0;margin:auto;width:80%;height:75%;filter:drop-shadow(0 14px 10px #25234326)}
.site .plinth-motion .motion-poster span {max-width:80%;padding:10px 16px;border-radius:12px;background:#fff;color:#161826;text-align:center}
.site .plinth-motion canvas {position:absolute;inset:0;width:100%;height:calc(100% - 56px);cursor:grab;touch-action:pan-y pinch-zoom}
.site .plinth-motion canvas:active {cursor:grabbing}
.site .plinth-motion .motion-tools {position:absolute;bottom:12px;left:50%;transform:translateX(-50%);display:flex;align-items:center;justify-content:center;flex-wrap:wrap;width:max-content;max-width:96%;padding:4px;border-radius:26px;box-shadow:0 2px 12px #17193117;background:#fff;color:#202333;font:500 13px/1.25 var(--body,Arial),sans-serif}
.site .plinth-motion .motion-tools span {padding:0 12px}
.site .plinth-motion button {display:grid;place-items:center;width:40px;height:40px;border-radius:50%}
.site .plinth-motion button:first-child {background:#202333;color:white}
.site .plinth-motion button:hover {background:#e8ecfa;color:#14182d}
.site .plinth-motion button:disabled {opacity:.4;cursor:default}
.site .plinth-motion :focus-visible {outline:3px solid #175bd7;outline-offset:-3px;box-shadow:inset 0 0 0 5px white}
.site .plinth-motion output {width:42px;text-align:center;font-variant-numeric:tabular-nums}
@container (width < 360px) {.site .plinth-motion .motion-tools span {display:none}}
`,
  render(block,escape,{mediaURL}) {
    const values={...defaults}
    for(const field of fields) {
      const value=block.values?.[field.key]
      if(validFieldValue(field,value)) values[field.key]=value
    }
    const {poster,model,description,shape,color,background,height,corners,...options}=values
    const source=/^\/uploads\/[\w-]+\.glb$/.test(model)?model:''
    const image=/\.(jpg|webp|avif|png|gif)$/.test(poster)?mediaURL(poster):''
    const name=description.trim() || (source?'3D model':shapes.find(o=>o.value===shape)!.label)
    const art=image?'<img loading="lazy" src="'+escape(image)+'" alt="">':source?'<span>'+escape(name)+'</span>':illustration(shape)
    const style='--motion-bg:'+background+';--motion-height:'+height+'px;--motion-corners:'+corners+'px;color:'+color
    return '<div class="plinth-motion" style="'+style+'" data-motion="'+escape(JSON.stringify({...options,shape,color,model:source}))+'">'+
      '<div class="motion-poster" role="img" aria-label="'+escape(name)+'">'+art+'</div></div>'
  },
  mount(element,signal) {
    const stage=element.querySelector<HTMLElement>('.plinth-motion')!
    const observer=new IntersectionObserver(entries=>{
      if(!entries.some(entry=>entry.isIntersecting) || signal.aborted) return
      observer.disconnect()
      void import('./motion/viewer.ts').then(({startViewer})=>{
        if(!signal.aborted) return startViewer(stage,signal)
      }).catch(()=>{/* A failed load leaves the accessible poster in place. */})
    },{rootMargin:'200px'})
    observer.observe(stage)
    signal.addEventListener('abort',()=>observer.disconnect(),{once:true})
  }
} satisfies Plugin
