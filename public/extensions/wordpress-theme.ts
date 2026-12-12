import type {Font,Design,ElementStyle,Swatch,TonePreset} from '../../types/design.ts'
import {fonts,validatePackage} from './extensions.ts'
import {validDesign} from '../design/design.ts'
import {fontChoices} from '../design/fonts.ts'
import {slugify} from '../site/content.ts'

type ThemeNode=Record<string,unknown>
const record=(v:unknown):v is ThemeNode=>!!v && typeof v==='object' && !Array.isArray(v)
const label=(v:unknown,max:number)=>typeof v==='string' && !/[<>\x00-\x1f]/.test(v) && v.trim().slice(0,max)
const validSlug=(v:unknown):v is string=>typeof v==='string' && /^[\w-]{1,64}$/.test(v) && !['__proto__','constructor','prototype'].includes(v)
const blocks={'core/paragraph':'paragraph','core/heading':'heading','core/button':'button','core/navigation':'navigation',
  'core/quote':'quote','core/list':'list','core/code':'code'}
const typography={fontFamily:'font',fontSize:'size',fontWeight:'weight',fontStyle:'italic',lineHeight:'leading',
  letterSpacing:'spacing',textDecoration:'decoration',textTransform:'transform'}

function color(v:unknown) {
  if(typeof v!=='string') return
  if(/^#[a-f\d]{6}$/i.test(v)) return v
  if(/^#[a-f\d]{3}$/i.test(v)) return v.replace(/[^#]/g,c=>c+c)
  if(v==='white' || v==='black') return v==='white'?'#ffffff':'#000000'
  const rgb=/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(v)?.slice(1)
  if(rgb?.every(n=>+n<=255)) return '#'+rgb.map(n=>(+n).toString(16).padStart(2,'0')).join('')
}

// Read only explicit data fields. No stylesheet parsing, schema lookup or font loading.
export function wordpressTheme(source:unknown,{fileName='theme.json',faces=[]}:{fileName?:string,faces?:Font[]}={}) {
  if(!record(source) || (source.version!==2 && source.version!==3) || 'kind' in source)
    throw Error('Choose a WordPress theme.json file with version 2 or 3.')
  const notes=new Set<string>(), skipped=new Set<string>()
  function section(obj:ThemeNode,key:string,path=key):ThemeNode {
    if(!Object.hasOwn(obj,key)) return {}
    if(!record(obj[key])) throw Error('Expected an object at '+path+'.')
    return obj[key]
  }
  function omitted(obj:ThemeNode,known:string[],path='') {
    for(const key of Object.keys(obj)) if(!known.includes(key)) skipped.add(path+key.slice(0,64))
  }
  const settings=section(source,'settings'), root=section(source,'styles')
  const colors=section(settings,'color','settings.color'), type=section(settings,'typography','settings.typography')
  const spaces=section(settings,'spacing','settings.spacing')
  omitted(source,['version','title','$schema','settings','styles'])
  omitted(settings,['color','typography','spacing'],'settings.')
  omitted(colors,['palette','duotone'],'settings.color.')
  omitted(type,['fontFamilies','fontSizes'],'settings.typography.')
  omitted(spaces,['spacingSizes'],'settings.spacing.')
  function presets(group:ThemeNode,key:string,path:string) {
    const map=new Map<string,ThemeNode>()
    if(!Object.hasOwn(group,key)) return map
    if(!Array.isArray(group[key])) throw Error('Expected a list at '+path+'.')
    for(const [index,p] of group[key].entries()) {
      if(!record(p) || !validSlug(p.slug) || map.has(p.slug)) {skipped.add(path+'['+index+'] (invalid or duplicate slug)');continue}
      map.set(p.slug,p)
    }
    return map
  }
  const palette=presets(colors,'palette','settings.color.palette'), tones=presets(colors,'duotone','settings.color.duotone')
  const sizes=presets(type,'fontSizes','settings.typography.fontSizes')
  const families=presets(type,'fontFamilies','settings.typography.fontFamilies')
  const spacing=presets(spaces,'spacingSizes','settings.spacing.spacingSizes')
  const libraries={color:[palette,'color'],'font-family':[families,'fontFamily'],'font-size':[sizes,'size'],spacing:[spacing,'size']} as const
  function resolve(value:unknown,kind:keyof typeof libraries) {
    if(typeof value==='number') return value
    if(typeof value!=='string' || value.length>512) return
    const v=value.trim()
    const ref=/^var:preset\|([a-z-]+)\|([\w-]+)$/.exec(v) ||
      /^var\(\s*--wp--preset--(color|font-family|font-size|spacing)--([\w-]+)\s*\)$/.exec(v)
    if(!ref) return v
    if(ref[1]!==kind) return
    const [map,key]=libraries[kind]
    return map.get(ref[2])?.[key]
  }
  const paint=(v:unknown)=>color(resolve(v,'color'))
  const swatches:Swatch[]=[],duotones:TonePreset[]=[]
  for(const [id,p] of palette) {
    const value=paint(p.color)
    if(value && swatches.length<24) swatches.push({id,name:label(p.name,40)||id.slice(0,40),value})
    else skipped.add('Palette · '+id+(value?' (24 color limit)':' (unsupported color)'))
  }
  for(const [id,p] of tones) {
    const pair=Array.isArray(p.colors) && p.colors.length===2 && p.colors.map(paint)
    if(pair && pair[0] && pair[1] && duotones.length<12)
      duotones.push({id,name:label(p.name,40)||id.slice(0,40),shadows:pair[0],highlights:pair[1]})
    else skipped.add('Duotone · '+id+(duotones.length>=12?' (12 preset limit)':' (two colors required)'))
  }
  if([...families.values()].some(p=>p.fontFace)) skipped.add('Embedded font files and font URLs')
  if([...sizes.values()].some(p=>p.fluid)) skipped.add('Fluid sizes (fixed preset sizes used instead)')
  if(families.size || sizes.size || spacing.size) notes.add('Font and spacing presets are resolved where used. They are not added as separate controls.')
  const available=new Map([...fonts.map(f=>[f,f]),...fontChoices(faces)].map(([key,name])=>[name.toLowerCase(),key]))
  function font(value:unknown,path:string) {
    const stack=resolve(value,'font-family')
    if(typeof stack!=='string' || !/^[\p{L}\p{N}'", ._-]+$/u.test(stack)) return
    for(const [i,part] of stack.split(',').entries()) {
      const name=part.trim().replace(/^(['"])(.*)\1$/,'$2').toLowerCase()
      const generic=name==='serif'?'Georgia':['system-ui','sans-serif','ui-sans-serif'].includes(name)?'Inter':null
      const key=available.get(name) || generic
      if(!key) continue
      if(i || generic) notes.add(path+' uses '+(generic || part.trim())+' from the font stack.')
      if(!fonts.includes(key)) notes.add(path+' uses an installed local font. Its file is not included.')
      return key
    }
  }
  function length(value:unknown,em=16,kind:keyof typeof libraries='spacing') {
    const v=resolve(value,kind)
    if(typeof v==='number') return v
    if(typeof v!=='string') return
    const match=/^(-?(?:\d+\.?\d*|\.\d+))(px|rem|em)?$/.exec(v)
    if(!match) return
    if(match[2]==='em' || match[2]==='rem') notes.add('Relative lengths become pixels using 16 px per rem and the mapped font size or 16 px per em.')
    return Math.round(+match[1]*(match[2]==='rem'?16:match[2]==='em'?em:1)*100)/100
  }
  const elements:Record<string,ElementStyle>={},styles:Design={}
  function apply(node:ThemeNode,target:string,path:string,global=false) {
    const el=elements[target] || {}
    const c=section(node,'color',path+'.color'), t=section(node,'typography',path+'.typography')
    omitted(node,global?['color','typography','elements','blocks']:['color','typography','spacing','border'],path+'.')
    omitted(c,['background','text'],path+'.color.')
    omitted(t,Object.keys(typography),path+'.typography.')
    function assign(key:string,value:unknown,field:string) {
      if(value!==undefined && validDesign({elements:{[target]:{[key]:value}}})) Object.assign(el,{[key]:value})
      else skipped.add(path+'.'+field+' (unsupported value or missing preset)')
    }
    for(const [field,key] of [['background','bg'],['text','color']]) if(Object.hasOwn(c,field)) {
      const value=paint(c[field])
      if(global && value) styles[key==='bg'?'paper':'ink']=value
      else assign(key,value,'color.'+field)
    }
    for(const [field,key] of Object.entries(typography)) if(Object.hasOwn(t,field)) {
      let v=t[field]
      if(key==='font') v=font(v,path+'.typography.fontFamily')
      if(key==='size') v=length(v,16,'font-size')
      if(key==='spacing') v=length(v,el.size)
      if(key==='weight') v=v==='normal'?400:v==='bold'?700:typeof v==='string' && /^\d+$/.test(v)?+v:v
      if(key==='leading') {
        if(typeof v==='number' || typeof v==='string' && /^(?:\d+\.?\d*|\.\d+)%?$/.test(v))
          v=String(v).endsWith('%')?parseFloat(String(v)):Math.round(Number(v)*10000)/100
        else v=undefined
      }
      if(global && key==='font' && typeof v==='string' && v) styles.body=v
      else assign(key,v,'typography.'+field)
    }
    if(!global) {
      const s=section(node,'spacing',path+'.spacing'), b=section(node,'border',path+'.border')
      omitted(s,['padding'],path+'.spacing.')
      omitted(b,['width','radius','color',...(b.style==='solid' && 'width' in b?['style']:[])],path+'.border.')
      if('padding' in s) {
        const padding=s.padding
        const sides=record(padding)?['top','right','bottom','left'].map(k=>length(padding[k],el.size)):[length(s.padding,el.size)]
        assign('padding',sides.every(n=>n===sides[0])?sides[0]:undefined,'spacing.padding')
      }
      if('color' in b) assign('borderColor',paint(b.color),'border.color')
      if('width' in b) {
        if(b.style && b.style!=='solid') skipped.add(path+'.border.width (only solid borders are supported)')
        else assign('borderWidth',length(b.width,el.size),'border.width')
      }
      if('radius' in b) assign('radius',length(b.radius,el.size),'border.radius')
    }
    if(Object.keys(el).length) elements[target]=el
  }
  apply(root,'paragraph','styles',true)
  if(elements.paragraph) notes.add('Global typography other than the body font maps to paragraphs.')
  const elementStyles=section(root,'elements','styles.elements'), blockStyles=section(root,'blocks','styles.blocks')
  const supported=['heading','button','link','caption']
  omitted(elementStyles,supported,'styles.elements.')
  omitted(blockStyles,Object.keys(blocks),'styles.blocks.')
  for(const key of supported) if(Object.hasOwn(elementStyles,key))
    apply(section(elementStyles,key,'styles.elements.'+key),key,'styles.elements.'+key)
  for(const [key,target] of Object.entries(blocks)) if(Object.hasOwn(blockStyles,key))
    apply(section(blockStyles,key,'styles.blocks.'+key),target,'styles.blocks.'+key)
  if(!Object.keys(styles).length && !Object.keys(elements).length && !swatches.length && !duotones.length)
    throw Error('No supported theme styles found. Include a palette, duotone or supported color, font or element style.'+
      (skipped.size?' Skipped: '+[...skipped].slice(0,4).join(', ')+'.':''))
  if(swatches.length) styles.palette=swatches
  if(duotones.length) styles.duotones=duotones
  if(Object.keys(elements).length) styles.elements=elements
  const paletteValue=(id:string)=>swatches.find(p=>p.id===id)?.value
  const defaults={paper:paletteValue('base')||'#ffffff',ink:paletteValue('contrast')||'#161714',
    accent:paletteValue('accent')||paletteValue('primary')||elements.link?.color||elements.button?.bg||'#2665f6',body:'Inter'}
  const inferred=[]
  for(const key of Object.keys(defaults) as (keyof typeof defaults)[]) if(!styles[key]) {styles[key]=defaults[key];inferred.push(key)}
  styles.heading=elements.heading?.font || styles.body
  if(!elements.heading?.font) inferred.push('heading')
  if(inferred.length) notes.add('Inferred theme defaults: '+inferred.join(', ')+'. Review the values before installing.')
  if(elements.heading?.weight) styles.headingWeight=elements.heading.weight
  if(elements.heading?.italic) styles.headingStyle=elements.heading.italic
  if(Number.isInteger(elements.button?.radius)) styles.buttonRadius=elements.button.radius
  const title=label(source.title,75) || (fileName.toLowerCase()!=='theme.json' && label(fileName.replace(/\.json$/i,''),75)) || 'WordPress theme'
  const id='wp-'+(slugify(title).replace(/[^a-z0-9-]/g,'').slice(0,53) || 'theme')
  const pkg=validatePackage({kind:'theme',title,id,version:'1.0.0',description:'Converted from WordPress theme.json v'+source.version+'.',styles})
  return {pkg,notes:[...notes],skipped:[...skipped]}
}
