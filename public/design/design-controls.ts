import type {ElementStyle,TonePreset} from '../../types/design.ts'
import type {Themes} from '../../types/extensions.ts'
import type {Site} from '../../types/content.ts'
import type {EditorState} from '../../types/admin.ts'
import {dt} from './design-i18n.ts'
import {themeCSS,escape as esc} from '../site/render.ts'
import {toneFilter,toneDefinitions} from '../site/tones.ts'
import {elementRules,themeStyles} from './design.ts'
import {installStyleBook} from './style-book.ts'
import {action,input,select,option,required} from '../admin/manage-ui.ts'
import {id} from '../blocks/model.ts'

const sizes:Record<string,[string,number,number]>={size:['Font size',8,160],leading:['Line height (%)',70,400],spacing:['Tracking',-5,20],radius:['Corner radius',0,200],padding:['Padding',0,100],borderWidth:['Border width',0,30]}
const colors:Record<string,[string,string]>={color:['Text','#161714'],bg:['Background','#ffffff'],borderColor:['Border','#b5bbc6']}
const choices:Record<string,[string,string[][]]>={
  weight:['Weight',[100,200,300,400,500,600,700,800,900].map(n=>[String(n),String(n)])],
  italic:['Font style',[['normal','Regular'],['italic','Italic']]],
  decoration:['Decoration',[['none','None'],['underline','Underline'],['line-through','Strikethrough']]],
  transform:['Letter case',[['none','As written'],['uppercase','Uppercase'],['lowercase','Lowercase'],['capitalize','Capitalize']]]
}
const samples=():Record<string,string>=>({
  heading:'<h2 class="node heading">'+esc(dt('A sense of place'))+'</h2>',
  paragraph:'<p class="node paragraph">'+esc(dt('A collection of coastal homes, public spaces and city gardens.'))+'</p>',
  link:'<a class="node link" href="#">'+esc(dt('Explore the work'))+' ↗</a>',
  button:'<a class="node button" href="#">'+esc(dt('View project'))+' ↗</a>',
  navigation:'<nav class="node nav"><a href="#">'+esc(dt('Studio'))+'</a> <a href="#">'+esc(dt('Projects'))+'</a></nav>',
  quote:'<div class="node"><blockquote>'+esc(dt('“The light changes everything.”'))+'</blockquote></div>',
  caption:'<figure class="node"><figcaption>'+esc(dt('Courtyard house, evening light'))+'</figcaption></figure>',
  list:'<ul class="node list"><li>'+esc(dt('Architecture'))+'</li><li>'+esc(dt('Landscapes'))+'</li><li>'+esc(dt('Interiors'))+'</li></ul>',
  code:'<div class="node code"><code>let width = 1200</code></div>',
  formField:'<form class="site-search"><input type="text" value="'+esc(dt('Coastal homes'))+'"><button type="submit">'+esc(dt('Search'))+'</button></form>',
  dropdown:'<form><select aria-label="'+esc(dt('Studio'))+'"><option>'+esc(dt('London studio'))+'</option><option>'+esc(dt('New York studio'))+'</option></select></form>',
  submit:'<form class="site-search"><input type="text" value="'+esc(dt('Gardens'))+'"><button type="submit">'+esc(dt('Search'))+'</button></form>'
})

export function designControls(form:HTMLFormElement,site:Site,themes:Themes,fonts:()=>string[][],current:Pick<EditorState,'fonts'>) {
  const examples=samples()
  const styles=site.styles??={}
  const palette=required(form,'[data-palette]')
  const refreshTones=toneControls(form,site,refresh)
  const inherited=document.createElement('div')
  inherited.className='theme-colors'
  palette.before(inherited)
  const controls=required(form,'[data-element-controls]')
  const preview=required(form,'[data-style-sample]').attachShadow({mode:'open'})
  preview.innerHTML='<link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/blocks.css"><style>.site{padding:24px;display:flex;align-items:center;justify-content:center;min-height:144px;text-align:center;overflow:hidden}.site .heading{font-size:36px}.site .button:not([style]){border:1px solid}.site input,.site select{min-width:0;max-width:100%;padding:10px}.site form{max-width:100%}.site .nav{display:flex;gap:12px}.site figure{margin:0}.site .node.link,.site .node.button{font-size:15px}.site .site-search{width:100%;max-width:380px}</style><style id="rules"></style><div class="site" inert></div>'
  let which='heading'
  const updateBook=installStyleBook(form,site,key=>{
    selector.value=which=key
    showElement()
  })
  function refresh() {
    refreshTones()
    const css=themeCSS({...site,fonts:current.fonts},themes[site.theme])
    preview.getElementById('rules')!.textContent=css
    updateBook(css)
    required(preview,'.site').innerHTML=examples[which]
    inherited.innerHTML=(themeStyles(site)?.palette||[]).filter(c=>!styles.palette?.some(s=>s.id===c.id)).map(c=>
      '<button type="button" class="mb" data-swatch="'+c.id+'" title="'+esc(dt('Customize {name}',{name:c.name}))+'"><i style="background:'+c.value+'"></i>'+esc(c.name)+'</button>').join('')
  }
  inherited.onclick=e=>{
    if(!(e.target instanceof Element)) return
    const key=e.target.closest<HTMLElement>('[data-swatch]')?.dataset.swatch
    const color=themeStyles(site)?.palette?.find(c=>c.id===key)
    if(!color || (styles.palette?.length||0)>=24) return
    ;(styles.palette??=[]).push({...color})
    showPalette()
    refresh()
    required<HTMLInputElement>(palette,'.palette-item:last-child input:not([type=color])').focus()
  }
  function showPalette() {
    palette.innerHTML=(styles.palette||[]).map((c,i)=>'<div class="palette-item" data-index="'+i+'">'+
      '<input type="color" aria-label="'+esc(dt('Palette color {n}',{n:i+1}))+'" value="'+c.value+'">'+
      '<input aria-label="'+esc(dt('Color name {n}',{n:i+1}))+'" required maxlength="40" placeholder="'+esc(dt('Color name'))+'" value="'+esc(c.name)+'">'+
      '<code>'+c.value+'</code>'+action('remove-color',dt('Remove {name}',{name:c.name}),'x','flat icon-only')+'</div>').join('')
    required<HTMLButtonElement>(form,'[data-do=add-color]').disabled=(styles.palette?.length||0)>=24
  }
  function showElement() {
    const s=styles.elements?.[which]||{}
    controls.innerHTML='<div class="setting-grid">'+
      select('font',dt('Font'),s.font||'',[['',dt('Inherit')],...fonts()])+
      Object.entries(choices).map(([key,[label,values]])=>select(key,dt(label),String(s[key as keyof ElementStyle]??''),[['',dt('Inherit')],...values.map(([value,name])=>[value,key==='weight'?name:dt(name)])])).join('')+
      Object.entries(sizes).map(([key,[label,min,max]])=>input(key,dt(label),s[key as keyof ElementStyle],'type="number" step="'+(key==='spacing'?'.1':'1')+'" min="'+min+'" max="'+max+'" placeholder="'+esc(dt('Inherit'))+'"')).join('')+
      '</div><div class="setting-colors">'+Object.entries(colors).map(([key,[label,defaultColor]])=>
        '<label class="setting-color"><input type="color" name="'+key+'" value="'+esc(s[key as keyof ElementStyle]||defaultColor)+'"><span>'+esc(dt(label))+'<small>'+esc(s[key as keyof ElementStyle]||dt('Inherit'))+'</small></span>'+
        '<button type="button" class="mb flat" data-unset="'+key+'">'+esc(dt('Reset'))+'</button></label>').join('')+'</div>'
    refresh()
  }
  const selector=required<HTMLSelectElement>(form,'[data-element-select]')
  selector.innerHTML=Object.entries(elementRules).map(([key,[name]])=>option(key,dt(name),which)).join('')
  selector.onchange=()=>{which=selector.value;showElement()}
  required<HTMLButtonElement>(form,'[data-do=reset-element]').onclick=()=>{
    if(styles.elements) delete styles.elements[which]
    showElement()
  }
  required<HTMLButtonElement>(form,'[data-do=add-color]').onclick=()=>{
    const list=styles.palette??=[]
    if(list.length>=24) return
    list.push({id:id(),name:dt('Color {n}',{n:list.length+1}),value:styles.accent||'#2665f6'})
    showPalette()
    refresh()
    required<HTMLInputElement>(palette,'.palette-item:last-child input:not([type=color])').select()
  }
  palette.onclick=e=>{
    if(!(e.target instanceof Element)) return
    const remove=e.target.closest('button')
    if(!remove) return
    styles.palette?.splice(Number(remove.parentElement!.dataset.index),1)
    showPalette()
    refresh()
  }
  palette.oninput=e=>{
    if(!(e.target instanceof HTMLInputElement)) return
    const row=e.target.closest<HTMLElement>('.palette-item')!
    const color=styles.palette![Number(row.dataset.index)]
    if(e.target.type==='color') {
      color.value=e.target.value
      row.querySelector('code')!.textContent=color.value
    } else {
      color.name=e.target.value
      const remove=row.querySelector('button')!
      remove.title=dt('Remove {name}',{name:color.name})
      remove.setAttribute('aria-label',remove.title)
    }
    refresh()
  }
  controls.oninput=e=>{
    if(!(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)) return
    const {name,value,type}=e.target
    const s=(styles.elements??={})[which]??={}
    if(value==='') delete s[name as keyof ElementStyle]
    else Object.assign(s,{[name]:type==='number' || name==='weight'?Number(value):value})
    if(type==='color') e.target.nextElementSibling!.querySelector('small')!.textContent=value
    refresh()
  }
  controls.onclick=e=>{
    if(!(e.target instanceof Element)) return
    const key=e.target.closest<HTMLElement>('[data-unset]')?.dataset.unset
    if(!key) return
    if(styles.elements?.[which]) delete styles.elements[which][key as keyof ElementStyle]
    showElement()
  }
  showPalette()
  showElement()
  return {refresh,resetFonts:showElement}
}

function toneControls(form:HTMLFormElement,site:Site,refresh:()=>void) {
  const styles=site.styles??={}
  const tones=required(form,'[data-tones]'),inherited=required(form,'[data-inherited-tones]')
  const add=required<HTMLButtonElement>(form,'[data-do=add-tone]')
  function toneImages() {
    const defs=new Map<string,string>()
    for(const [i,el] of tones.querySelectorAll('img').entries()) el.style.filter=toneFilter(styles.duotones?.[i],defs)
    required(form,'[data-tone-defs]').innerHTML=toneDefinitions(defs)
  }
  function show() {
    tones.innerHTML=(styles.duotones||[]).map((p,i)=>'<div class="tone-item" data-tone-row="'+i+'">'+
      '<img src="/images/coast.webp" alt="" loading="lazy"><div class="m-row">'+
      '<input aria-label="'+esc(dt('Duotone name {n}',{n:i+1}))+'" data-tone-prop="name" maxlength="40" required value="'+esc(p.name)+'">'+
      action('remove-tone',dt('Remove duotone {n}',{n:i+1}),'x','flat icon-only')+'</div>'+
      '<div class="tone-pair">'+(['shadows','highlights'] as const).map(k=>'<label><input type="color" data-tone-prop="'+k+
        '" value="'+p[k]+'">'+esc(dt(k==='shadows'?'Shadows':'Highlights'))+'</label>').join('')+'</div></div>').join('')
    add.disabled=(styles.duotones?.length||0)>=12
    toneImages()
  }
  function addPreset(tone:TonePreset) {
    const presets=styles.duotones??=[]
    if(presets.length>=12) return
    presets.push({...tone})
    show()
    refresh()
    required<HTMLInputElement>(tones,'.tone-item:last-child [data-tone-prop=name]').select()
  }
  add.onclick=()=>addPreset({id:id(),name:dt('Duotone {n}',{n:(styles.duotones?.length||0)+1}),shadows:'#102850',highlights:'#f8cc99'})
  inherited.onclick=e=>{
    if(!(e.target instanceof Element)) return
    const key=e.target.closest<HTMLElement>('[data-tone]')?.dataset.tone
    const tone=themeStyles(site)?.duotones?.find(t=>t.id===key)
    if(tone) addPreset(tone)
  }
  tones.oninput=e=>{
    if(!(e.target instanceof HTMLInputElement)) return
    const row=e.target.closest<HTMLElement>('[data-tone-row]')!,key=e.target.dataset.toneProp
    if(key!=='shadows' && key!=='highlights' && key!=='name') return
    styles.duotones![Number(row.dataset.toneRow)][key]=e.target.value
    if(e.target.type==='color') toneImages()
    refresh()
  }
  tones.onclick=e=>{
    if(!(e.target instanceof Element) || !e.target.closest('[data-do=remove-tone]')) return
    styles.duotones?.splice(Number(e.target.closest<HTMLElement>('[data-tone-row]')!.dataset.toneRow),1)
    show()
    refresh()
  }
  show()
  return ()=>{
    inherited.innerHTML=(themeStyles(site)?.duotones||[]).filter(t=>!styles.duotones?.some(s=>s.id===t.id)).map(t=>
      '<button type="button" class="mb" data-tone="'+esc(t.id)+'" title="'+esc(dt('Customize {name}',{name:t.name}))+'"><i style="background:linear-gradient(135deg,'+t.shadows+','+t.highlights+')"></i>'+esc(t.name)+'</button>').join('')
  }
}
