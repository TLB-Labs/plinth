import type {Design} from '../../types/design.ts'
import type {ThemePackage,Themes} from '../../types/extensions.ts'
import type {Site,Template,Pattern} from '../../types/content.ts'
import {themeCSS} from '../site/render.ts'
import {tonesFor} from '../site/tones.ts'
import {paletteFor,themeStyles} from '../design/design.ts'
import {walkBlocks} from '../site/content.ts'
import {id} from '../blocks/model.ts'
import {detachPattern} from '../design/patterns.ts'
import {validatePackage} from './extensions.ts'

// A portable design can link to another included design, never to a destination site's IDs.
function copyDesigns(templates:Template[],patterns:Pattern[]) {
  const designs=structuredClone({templates,patterns})
  const refs=new Map<string,string>()
  const roots=[...designs.templates,...designs.patterns]
  for(const root of roots) {
    refs.set(root.id,id())
    root.id=refs.get(root.id)!
  }
  for(const root of roots) walkBlocks(root,b=>{
    b.id=id()
    if(b.menuId!=='local') delete b.menuId
    for(const key of ['syncId','cardId'] as const) if(b[key]) {
      if(refs.has(b[key])) b[key]=refs.get(b[key])
      else if(key==='syncId') detachPattern(b)
      else delete b[key]
    }
  })
  return designs
}

const fullHex=(value:string)=>value?.replace(/^#(\w)(\w)(\w)$/,'#$1$1$2$2$3$3')
export function variation(site:Site,themes:Themes,{title,templates,patterns}:{title:string,templates?:boolean|string,patterns?:boolean|string}) {
  const key=title.replace(/[^A-Za-z0-9_-]/g,'')
  if(!/^[A-Za-z]/.test(key) || Object.hasOwn(themes,key)) throw Error('Choose a unique name beginning with a letter.')
  const css=themeCSS({...site,styles:{...site.styles,customCSS:undefined}},themes[site.theme])
  const values=Object.fromEntries([...css.matchAll(/--(paper|ink|display|body|accent)\s*:\s*([^;}]+)/g)].map(([,name,v])=>[name,v.split(',')[0].trim()]))
  const styles:Design={paper:fullHex(values.paper||'#ffffff'),ink:fullHex(values.ink||'#161714'),accent:fullHex(values.accent||'#2665f6'),
    heading:values.display||'Inter',body:values.body||'Inter'}
  const base=themeStyles(site)
  const heading=css.match(/\.site\s+\.heading\s*\{([^}]*)\}/)?.[1]||''
  const weight=heading.match(/font-weight:\s*(\d+)/)?.[1]
  const italic=heading.match(/font-style:\s*(italic|normal)/)?.[1]
  const radius=css.match(/\.site\s+\.button\s*\{[^}]*border-radius:\s*(\d+)px/)?.[1]
  if(weight) styles.headingWeight=Number(weight)
  if(italic) styles.headingStyle=italic
  if(radius) styles.buttonRadius=Number(radius)
  const colors=paletteFor(site)
  if(colors.length>24) throw Error('A theme can include up to 24 colors. Remove a custom color before saving.')
  if(colors.length) styles.palette=structuredClone(colors)
  const duotones=tonesFor(site,false)
  if(duotones.length>12) throw Error('A theme can include up to 12 duotone presets.')
  if(duotones.length) styles.duotones=structuredClone(duotones)
  if(base?.elements || site.styles?.elements) {
    styles.elements=structuredClone(base?.elements||{})
    for(const [name,element] of Object.entries(site.styles?.elements||{})) styles.elements[name]={...styles.elements[name],...element}
  }
  const result:ThemePackage={kind:'theme',id:key,title:title.trim(),version:'1.0.0',description:'Saved from '+site.theme,styles}
  const designs=copyDesigns(templates?site.templates||[]:[],patterns?site.patterns||[]:[])
  if(designs.templates.length) result.templates=designs.templates
  if(designs.patterns.length) result.patterns=designs.patterns
  validatePackage(result)
  if(new Blob([JSON.stringify(result,null,2)]).size>512*1024) throw Error('The theme exceeds 512 KB. Save fewer designs or export the full site in Tools.')
  return result
}

export function designChoices(site:Site,pkg:ThemePackage) {
  const choices=[]
  for(const t of pkg.templates||[]) {
    const repeatable=['custom','query-card'].includes(t.slug)
    const exists=site.templates?.some(other=>other.slug===t.slug && (!repeatable || other.title===t.title))
    choices.push({item:t,group:'templates' as const,name:t.title,exists})
  }
  for(const p of pkg.patterns||[]) {
    const exists=site.patterns?.some(other=>other.kind===p.kind && other.name===p.name)
    choices.push({item:p,group:'patterns' as const,name:p.name,exists})
  }
  return choices
}

export function addDesigns(site:Site,pkg:ThemePackage,ids:Set<string>) {
  const selected=designChoices(site,pkg).filter(choice=>!choice.exists && ids.has(choice.item.id))
  if(!selected.length) throw Error('Select at least one new design.')
  const {templates,patterns}=copyDesigns(
    selected.filter(choice=>choice.group==='templates').map(choice=>choice.item),
    selected.filter(choice=>choice.group==='patterns').map(choice=>choice.item))
  const next=structuredClone(site)
  if(templates.length) (next.templates??=[]).push(...templates)
  if(patterns.length) (next.patterns??=[]).push(...patterns)
  return next
}
