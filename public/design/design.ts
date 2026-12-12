import type {Block,BlockStyle} from '../../types/blocks.ts'
import type {Design,ElementStyle,Swatch} from '../../types/design.ts'
import type {ThemePackage} from '../../types/extensions.ts'
import type {Site} from '../../types/content.ts'
import {fontKey} from './fonts.ts'
import {validPresets} from '../site/tones.ts'

export const elementRules:Record<string,[label:string,selector:string]>={
  heading:['Headings','.site .node.heading'],
  paragraph:['Paragraphs','.site .node.paragraph'],
  link:['Links','.site .node.link,.site .node:is(.paragraph,.heading,.post-excerpt) a'],
  button:['Buttons','.site .node.button'],
  navigation:['Navigation','.site .node.nav a'],
  quote:['Quotes','.site .node :is(blockquote,q)'],
  caption:['Captions','.site .node figcaption'],
  list:['Lists','.site .node:is(.list,.ordered-list)'],
  code:['Code','.site .node:is(.code,.preformatted)'],
  formField:['Text fields','.site form :is(input:not([type=checkbox],[type=radio],[type=submit]),textarea)'],
  dropdown:['Drop-down lists','.site form select'],
  submit:['Form buttons','.site form button[type=submit],.site form.site-search button,.site form input[type=submit]']
}

const hex=(value:unknown):value is string=>typeof value==='string' && /^#[0-9a-f]{6}$/i.test(value)
const key=(value:unknown):value is string=>typeof value==='string' && /^[\w-]{1,64}$/.test(value)
const number=(v:unknown,min:number,max:number):v is number=>typeof v==='number' && Number.isFinite(v) && v>=min && v<=max
const object=(v:unknown):v is Record<string,unknown>=>!!v && typeof v==='object' && !Array.isArray(v)
const shadow:Record<string,string>={none:'none',light:'0 2px 6px rgb(0 0 0 / .28)',strong:'0 3px 10px rgb(0 0 0 / .64)',glow:'0 0 .4em currentColor'}

export function validClasses(value:unknown) {
  if(typeof value!=='string' || value.length>255) return false
  const state=/^(?:(?:group-|peer-)?(?:hover|focus|focus-visible|focus-within|active|disabled|checked|open|visited)|first|last|odd|even|dark|motion-safe|motion-reduce|rtl|ltr|print)$/
  const screen=/^(?:(?:max-)?(?:sm|md|lg|xl|2xl)|@(?:max-)?(?:3xs|2xs|xs|sm|md|lg|xl|[2-7]xl))$/
  return value.split(/\s+/).every(name=>{
    if(!name) return true
    if(name.length>64) return false
    if(/^[a-zA-Z_][\w-]*$/.test(name)) return true
    const parts=name.split(':')
    const utility=parts.pop()!.replace(/!$/,'').replace(/\/\d+(?:\.\d+)?$/,'')
    if(parts[0]==='tw') parts.shift()
    if(!parts.every(part=>state.test(part) || screen.test(part))) return false
    if(utility==='@container' || /^-?[a-zA-Z_][\w-]*(?:-\d+\.\d+)?$/.test(utility)) return true
    // Accept literal colors and measurements only. Never accept arbitrary CSS or selectors.
    const literal=utility.match(/^-?[a-zA-Z_][\w-]*-\[(.+)\]$/)?.[1]
    return !!literal && (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(literal) ||
      /^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px|em|rem|%|vh|vw|svh|dvh|ch|deg|ms|s)?$/.test(literal))
  })
}

// CSS is parsed and checked on the server before saving or previewing it.
export function scopedCSS(source:unknown) {
  return typeof source==='string' && source && source.length<=16384 && !/[<\\\x00]/.test(source)?
    '\n@scope (.site) {\n'+source+'\n}':''
}
const font=(value:unknown)=>typeof value==='string' && ['Inter','Georgia','Arial','Verdana','monospace'].includes(value) || fontKey(value)

export function themeStyles(site:Partial<Site>) {
  return site.packages?.find((p):p is ThemePackage=>p.kind==='theme' && p.id===site.theme)?.styles
}
export function paletteFor(site:Partial<Site>) {
  const colors=new Map<string,Swatch>()
  for(const c of themeStyles(site)?.palette || []) colors.set(c.id,c)
  for(const c of site.styles?.palette || []) colors.set(c.id,c)
  return [...colors.values()]
}

export function validDesign(s:unknown):s is Design|undefined|null {
  if(s==null) return true
  if(!object(s) || !validPresets(s.duotones)) return false
  for(const name of ['paper','ink','accent']) if(s[name]!=null && !hex(s[name])) return false
  for(const name of ['heading','body']) if(s[name] && !font(s[name])) return false
  if(s.palette!=null && (!Array.isArray(s.palette) || s.palette.length>24 ||
    !s.palette.every(c=>key(c?.id) && typeof c.name==='string' && c.name.trim() && c.name.length<=40 && hex(c.value)) ||
    new Set(s.palette.map(c=>c.id)).size!==s.palette.length)) return false
  if(s.elements==null) return true
  if(!object(s.elements)) return false
  const valid:Record<string,(value:unknown)=>boolean>={
    size:v=>number(v,8,160),weight:v=>typeof v==='number' && [100,200,300,400,500,600,700,800,900].includes(v),
    radius:v=>number(v,0,200),spacing:v=>number(v,-5,20),leading:v=>number(v,70,400),
    padding:v=>number(v,0,100),borderWidth:v=>number(v,0,30),color:hex,bg:hex,borderColor:hex,font,
    decoration:v=>typeof v==='string' && ['none','underline','line-through'].includes(v),
    transform:v=>typeof v==='string' && ['none','uppercase','lowercase','capitalize'].includes(v),
    italic:v=>typeof v==='string' && ['normal','italic'].includes(v)
  }
  return Object.entries(s.elements).every(([name,element])=>Object.hasOwn(elementRules,name) && object(element) &&
    Object.entries(element).every(([prop,value])=>Object.hasOwn(valid,prop) && valid[prop](value)))
}

export function designCSS(styles?:unknown) {
  if(!styles || !validDesign(styles)) return ''
  let css=''
  if(styles.palette?.length) css+='.site{'+styles.palette.map(c=>'--swatch-'+c.id+':'+c.value).join(';')+'}'
  const cssProperties:Record<keyof ElementStyle,[string,string?]>={
    size:['font-size','px'],weight:['font-weight'],radius:['border-radius','px'],spacing:['letter-spacing','px'],
    leading:['line-height','%'],padding:['padding','px'],borderWidth:['border-width','px'],borderColor:['border-color'],
    color:['color'],bg:['background-color'],font:['font-family'],decoration:['text-decoration-line'],
    transform:['text-transform'],italic:['font-style']
  }
  for(const [name,element] of Object.entries(styles.elements||{})) {
    const rules=Object.entries(element).map(([prop,value])=>{
      const [key,suffix='']=cssProperties[prop as keyof ElementStyle]
      return key+':'+value+suffix
    })
    if(element.borderWidth!=null) rules.push('border-style:solid')
    if(rules.length) css+=elementRules[name][1]+'{'+rules.join(';')+'}'
  }
  return css
}

export const colorFields=['color','bg','borderColor','fillStart','fillEnd','bgStart','bgEnd'] as const
export const gradientKeys=['bgFill','bgStart','bgEnd','bgStartRef','bgEndRef','bgAngle','bgOpacity'] as const
type ColorField=typeof colorFields[number]
export function paint(b:BlockStyle,field:ColorField,fallback='') {
  const value=hex(b[field])?b[field]:fallback
  const id=b[`${field}Ref`]
  return value && key(id)?'var(--swatch-'+id+','+value+')':value
}
export function validEffects(b:BlockStyle) {
  if(b.textShadow!=null && (typeof b.textShadow!=='string' || !Object.hasOwn(shadow,b.textShadow))) return false
  for(const mode of [b.textFill,b.bgFill]) if(mode!=null && !['solid','linear','radial'].includes(mode)) return false
  for(const angle of [b.fillAngle,b.bgAngle]) if(angle!=null && !number(angle,0,360)) return false
  if(b.bgOpacity!=null && !number(b.bgOpacity,0,100)) return false
  return colorFields.every(k=>(b[k]==null || hex(b[k])) && (b[`${k}Ref`]==null || key(b[`${k}Ref`])))
}
function gradient(mode:string|undefined,start:string,end:string,angle:number|undefined,opacity=100) {
  if(mode!=='linear' && mode!=='radial') return ''
  const stop=(color:string)=>opacity===100?color:'color-mix(in srgb,'+color+' '+opacity+'%,transparent)'
  const colors=stop(start)+','+stop(end)
  return mode==='radial'?'radial-gradient(ellipse,'+colors+')':
    'linear-gradient('+(number(angle,0,360)?angle:105)+'deg,'+colors+')'
}
const backdrop=(b:Partial<Block>)=>b.slides?.length || b.coverSource==='featured' || b.coverSource==='video'
export const backgroundOpacity=(b:Partial<Block>)=>number(b.bgOpacity,0,100)?b.bgOpacity:backdrop(b)?45:100
export function backgroundGradient(b:Partial<Block>) {
  return gradient(b.bgFill,paint(b,'bgStart','#265cf6'),paint(b,'bgEnd','#bf55c9'),b.bgAngle,backgroundOpacity(b))
}
export function backgroundEffects(b:Partial<Block>,inherited=b) {
  if(!gradientKeys.some(key=>b[key]!=null)) return []
  const image=backgroundGradient(inherited)
  if(!image && b.bgFill!=='solid') return []
  return [(backdrop(inherited)?'--cover-gradient:':'background-image:')+(image || 'none')]
}
export function textEffects(b:Partial<Block>,inherited=b) {
  const result=[]
  if(typeof b.textShadow==='string' && Object.hasOwn(shadow,b.textShadow)) result.push('text-shadow:'+shadow[b.textShadow])
  if(b.textFill==='solid') result.push('background-image:'+(backgroundGradient(inherited)||'none'),'background-clip:border-box','-webkit-text-fill-color:currentColor')
  else if(['linear','radial'].includes(inherited.textFill || '')) {
    // Text and block fills share background-image. Rebuild both layers when
    // either changes at a narrower breakpoint, clipping only the first to text.
    if(([...gradientKeys,'bg','textFill','fillStart','fillEnd','fillAngle'] as const).some(k=>b[k]!=null)) {
      const text=gradient(inherited.textFill,paint(inherited,'fillStart','#265cf6'),paint(inherited,'fillEnd','#bf55c9'),inherited.fillAngle)
      const bg=backgroundGradient(inherited) || (inherited.bg?'none':'')
      const clip=bg?'text,border-box':'text'
      result.push('background-image:'+text+(bg?','+bg:''),'-webkit-background-clip:'+clip,'background-clip:'+clip,'-webkit-text-fill-color:transparent')
    }
  } else result.push(...backgroundEffects(b,inherited))
  return result
}
