import type {Duotone,TonePreset} from '../../types/design.ts'
import type {ThemePackage} from '../../types/extensions.ts'
import type {Site} from '../../types/content.ts'
const colors=/^#[0-9a-f]{6}$/i
const validID=(id:unknown)=>typeof id==='string' && /^[\w-]{1,64}$/.test(id)
const builtins:TonePreset[]=[
  {id:'midnight',name:'Midnight',shadows:'#171344',highlights:'#ffcc8e'},
  {id:'tide',name:'Tide',shadows:'#062c48',highlights:'#77f0df'},
  {id:'copper',name:'Copper',shadows:'#48102f',highlights:'#fa9360'}
]

export function validTone(tone:unknown):tone is Duotone {
  return !!tone && typeof tone==='object' && !Array.isArray(tone) && (!('id' in tone) || tone.id===undefined || validID(tone.id)) &&
    'shadows' in tone && typeof tone.shadows==='string' && colors.test(tone.shadows) &&
    'highlights' in tone && typeof tone.highlights==='string' && colors.test(tone.highlights)
}

export function validPresets(presets:unknown) {
  return presets==null || Array.isArray(presets) && presets.length<=12 &&
    presets.every(p=>validTone(p) && validID(p.id) && 'name' in p && typeof p.name==='string' && p.name.trim() && p.name.length<=40) &&
    new Set(presets.map(p=>p.id)).size===presets.length
}

export function tonesFor(site?:Partial<Site>,defaults=true) {
  const theme=site?.packages?.find((p):p is ThemePackage=>p.kind==='theme' && p.id===site.theme)
  const result=new Map<string,TonePreset>()
  for(const list of [defaults?builtins:[],theme?.styles?.duotones,site?.styles?.duotones]) {
    for(const p of list||[]) result.set(p.id,p)
  }
  return [...result.values()]
}

export function resolveTone(tone:unknown,site?:Partial<Site>):Duotone {
  if(!validTone(tone)) return builtins[0]
  return tone.id && tonesFor(site).find(p=>p.id===tone.id) || tone
}

// Scale sRGB luminance into each channel's shadow-to-highlight range.
// One inline filter serves every image using that pair in the render tree.
export function toneFilter(tone:unknown,defs?:Map<string,string>) {
  if(!validTone(tone) || !defs) return 'none'
  const id='plinth-tone-'+tone.shadows.slice(1)+tone.highlights.slice(1)
  if(!defs.has(id)) {
    const matrix=[1,3,5].flatMap(i=>{
      const dark=parseInt(tone.shadows.slice(i,i+2),16)/255
      const light=parseInt(tone.highlights.slice(i,i+2),16)/255
      return [...[.2126,.7152,.0722].map(n=>(light-dark)*n),0,dark].map(n=>+n.toFixed(6))
    })
    defs.set(id,'<filter id="'+id+'" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="'+
      matrix.join(' ')+' 0 0 0 1 0"/></filter>')
  }
  return 'url(#'+id+')'
}

export function toneDefinitions(defs?:Map<string,string>) {
  return defs?.size?'<svg width="0" height="0" style="position:absolute;overflow:hidden" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><defs>'+
    [...defs.values()].join('')+'</defs></svg>':''
}
