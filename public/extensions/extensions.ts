import type {BlockOptions} from '../../types/blocks.ts'
import type {ElementStyle,Swatch,TonePreset} from '../../types/design.ts'
import type {PluginField,PluginView,PluginContext,Plugin,PluginPackage,ThemePackage,Package,Placement,Themes,Plugins,Extensions} from '../../types/extensions.ts'
import type {Site,Template,Pattern} from '../../types/content.ts'
import {fontKey} from '../design/fonts.ts'
import {validDesign,designCSS} from '../design/design.ts'
import {validControl,validFieldValue,viewField,supportsStyle,viewStyle} from './plugin-fields.ts'
// JSON packages are portable data. Only operator-installed ES modules can execute code.
export const officialPlugins=['PlinthForms','PlinthCalculator','PlinthCharts','PlinthMaps','PlinthMotion']
export const reservedPluginId=(id:string)=>/^plinth/i.test(id)
export class PackageCompatibilityError extends Error {
  readonly status=400
}
export const fonts=['Inter','Georgia','Arial','Verdana','monospace']
const icons=['blocks','type','align-left','quote','message-square','badge-info','sparkles','circle-alert','heart','clock','heading','link','flag','star','megaphone']
export const viewTags=['div','aside','section','article','header','footer','figure','figcaption','blockquote','cite','p','h2','h3','h4','h5','h6','strong','em','span','small','code','ul','ol','li','a','time','mark','details','summary'] as const
const variants=['card','accent','subtle','button','row','stack','kicker','display']
const name=(value:unknown):value is string=>typeof value==='string' && /^[A-Za-z][A-Za-z0-9_-]{0,55}$/.test(value) && !['prototype','constructor','toString'].includes(value)
const text=(v:unknown,max=250):v is string=>typeof v==='string' && v.length<=max
const record=(v:unknown):v is Record<string,unknown>=>!!v && typeof v==='object' && !Array.isArray(v)
function expect(ok:unknown,message:string):asserts ok {
  if(!ok) throw Object.assign(new Error(message),{status:400})
}
function shape(item:unknown,keys:string[]):asserts item is Record<string,unknown> {
  expect(record(item) && Object.keys(item).every(key=>keys.includes(key)),'This package has an unsupported property or structure.')
}
export function validateFields(fields:unknown,{block=false,trusted=false}={}):asserts fields is PluginField[]|undefined {
  if(fields===undefined) return
  expect(Array.isArray(fields) && (trusted || fields.length<=24),'Use up to 24 fields.')
  const keys=['key','label','type','default','min','max','step','options','responsive']
  if(trusted && block) keys.push('visibleWhen')
  const used=new Set<string>()
  for(const field of fields) {
    const rows=trusted && block && field?.type==='rows'
    shape(field,rows?[...keys,'columns','rowLabel','pointPicker']:keys)
    expect(name(field.key) && !used.has(field.key) && typeof field.label==='string' && field.label.trim() &&
      (trusted || field.label.length<=80),'Choose unique field keys and labels.')
    used.add(field.key)
    if(field.visibleWhen!==undefined) {
      shape(field.visibleWhen,['key','value'])
      expect(name(field.visibleWhen.key) && typeof field.visibleWhen.value==='string','Check the visibility condition.')
    }
    if(rows) {
      expect(Array.isArray(field.columns) && field.columns.length && (field.rowLabel===undefined || typeof field.rowLabel==='string'),'Give each group its columns.')
      validateFields(field.columns,{trusted:true})
      if(field.pointPicker!==undefined) {
        const picker=field.pointPicker
        shape(picker,['image','x','y','fallback'])
        expect(name(picker.image) && name(picker.x) && name(picker.y) && typeof picker.fallback==='string','Check the point picker.')
      }
    }
    expect(validControl(field,block,trusted),'Check the type, options, limits and default for '+field.label+'.')
  }
}
function assertPackage(pkg:unknown):asserts pkg is Package {
  expect(record(pkg) && (pkg.kind==='theme'||pkg.kind==='plugin'),'Choose a Plinth theme or plugin JSON file.')
  const common=['kind','id','title','description','version','apiVersion']
  expect(name(pkg.id) && text(pkg.title,75) && pkg.title.trim() && text(pkg.description||'',500),'Choose a package ID, title and short description.')
  if(pkg.apiVersion!==undefined && pkg.apiVersion!==1) throw new PackageCompatibilityError(pkg.id+' requires an unsupported apiVersion. Choose a package for API 1.')
  expect(text(pkg.version,30) && /^\d+\.\d+\.\d+$/.test(pkg.version),'Specify a version such as 1.0.0.')
  if(pkg.kind==='theme') {
    shape(pkg,[...common,'styles','templates','patterns'])
    const s=pkg.styles
    shape(s,['heading','body','paper','ink','accent','buttonRadius','headingWeight','headingStyle','palette','elements','duotones'])
    expect(validDesign(s),'Check the theme palette and element styles.')
    for(const key of ['templates','patterns'] as const) if(pkg[key]!==undefined) {
      expect(Array.isArray(pkg[key]) && pkg[key].length<=100,'Include up to 100 site templates and 100 patterns.')
      for(const item of pkg[key]) {
        shape(item,key==='templates'?['id','type','slug','title','enabled','children']:['id','kind','name','children'])
        expect(typeof item.id==='string' && Array.isArray(item.children),'Choose a valid theme design.')
      }
    }
    for(const key of ['paper','ink','accent'] as const) expect(typeof s[key]==='string' && /^#[a-f\d]{6}$/i.test(s[key]),'Provide a six-digit hex value for '+key+'.')
    expect(typeof s.heading==='string' && typeof s.body==='string' && (fonts.includes(s.heading)||fontKey(s.heading)) && (fonts.includes(s.body)||fontKey(s.body)),'Choose supported heading and body fonts.')
    if(s.buttonRadius!=null) expect(typeof s.buttonRadius==='number' && Number.isInteger(s.buttonRadius) && s.buttonRadius>=0 && s.buttonRadius<=200,'Invalid button corner radius.')
    if(s.headingWeight!=null) expect(typeof s.headingWeight==='number' && Number.isInteger(s.headingWeight) && s.headingWeight>=100 && s.headingWeight<=900,'Invalid heading weight.')
    if(s.headingStyle!=null) expect(s.headingStyle==='italic' || s.headingStyle==='normal','Choose a regular or italic heading style.')
  } else {
    shape(pkg,[...common,'icon','block','settings','placement'])
    expect(pkg.block || pkg.placement,'A plugin needs a block or a placement.')
    if(pkg.icon) expect(typeof pkg.icon==='string' && icons.includes(pkg.icon),'Use a supported icon or leave it out.')
    validateFields(pkg.settings)
    let count=0
    const responsive=new Set<string>()
    const settings=pkg.settings
    function view(item:unknown,fields?:PluginField[],depth=0) {
      shape(item,['tag','variant','text','href','children','style','showIf'])
      expect(++count<=100 && depth<10 && viewTags.some(tag=>tag===item.tag),'Use supported tags and keep views under 100 elements and 10 levels.')
      if(item.showIf!==undefined) expect(viewField(item.showIf,fields,settings)?.type==='boolean','Choose a boolean field for showIf.')
      if(item.style!==undefined) {
        expect(record(item.style),'Bind style properties to named controls.')
        for(const [property,key] of Object.entries(item.style)) {
          const f=viewField(key,fields,settings)
          expect(supportsStyle(property,f),'Choose a supported property and matching field for '+property+'.')
          if(f.responsive && typeof key==='string') responsive.add(key)
        }
      }
      if(item.variant) expect(typeof item.variant==='string' && variants.includes(item.variant),'Unsupported view style.')
      if(item.tag==='a') expect(text(item.href,4096),'Add a link destination.')
      else expect(!item.href,'Only a link can have a destination.')
      if(item.children!=null) {
        expect(Array.isArray(item.children) && item.text==null,'Choose children or text for each element.')
        for(const child of item.children) view(child,fields,depth+1)
      } else expect(text(item.text,8000),'Add text to each leaf element.')
    }
    if(pkg.block) {
      shape(pkg.block,['fields','view'])
      validateFields(pkg.block.fields,{block:true})
      view(pkg.block.view,pkg.block.fields)
      for(const f of pkg.block.fields||[]) if(f.responsive) expect(responsive.has(f.key),'Bind the responsive field '+f.label+' to a style.')
    }
    if(pkg.placement) {
      shape(pkg.placement,['slot','types','view'])
      expect(pkg.placement.slot==='beforeContent' || pkg.placement.slot==='afterContent','Use beforeContent or afterContent.')
      expect(Array.isArray(pkg.placement.types) && pkg.placement.types.length && pkg.placement.types.every(name),'Choose the content types for this plugin.')
      view(pkg.placement.view)
    }
  }
}

export function validatePackage<T extends {kind:'theme'}>(pkg:T):ThemePackage
export function validatePackage<T extends {kind:'plugin'}>(pkg:T):PluginPackage
export function validatePackage(pkg:unknown,site?:Pick<Site,'packages'>):Package
export function validatePackage(pkg:unknown,site?:Pick<Site,'packages'>):Package {
  assertPackage(pkg)
  if(pkg.kind==='plugin' && reservedPluginId(pkg.id) && !site?.packages?.some(p=>p.kind==='plugin' && p.id===pkg.id)) {
    throw new PackageCompatibilityError(pkg.id+' is reserved. Choose a plugin ID that does not start with Plinth.')
  }
  return pkg
}

// Versions are validated as three decimal components, up to 30 characters.
export function comparePackageVersions(a:string,b:string) {
  const left=a.split('.'),right=b.split('.')
  for(let i=0;i<3;i++) {
    const n=BigInt(left[i]),m=BigInt(right[i])
    if(n!==m) return n>m?1:-1
  }
  return 0
}

// Review the manifest, never the site's stored values or the uploaded markup.
type ChangeValue=string|number|undefined
export function packageChanges(previous:Package|null|undefined,pkg:Package) {
  const rows:{name:string,before:ChangeValue,after:ChangeValue,note:string}[]=[]
  const changed=(a:unknown,b:unknown)=>JSON.stringify(a)!==JSON.stringify(b)
  function row(name:string,before:ChangeValue,after:ChangeValue,note='') {
    if(before!==after || note) rows.push({name,before,after,note})
  }
  function keyed<T>(before:T[]|undefined,after:T[]|undefined,key:keyof T,show:(before:T|undefined,after:T|undefined)=>void) {
    const a=new Map((before||[]).map(item=>[item[key],item]))
    const b=new Map((after||[]).map(item=>[item[key],item]))
    for(const id of new Set([...a.keys(),...b.keys()])) {
      if(changed(a.get(id),b.get(id))) show(a.get(id),b.get(id))
    }
  }
  if(previous) {
    row('Name',previous.title,pkg.title)
    row('Description',previous.description,pkg.description)
  }
  if(pkg.kind==='plugin') {
    if(previous?.kind!=='plugin') previous=undefined
    const placement=(p?:Placement)=>p && (p.slot==='beforeContent'?'Before':'After')+' content · '+p.types.join(', ')
    const view=(a?:{view:PluginView},b?:{view:PluginView})=>a && b && changed(a.view,b.view)?'Layout or content changed':''
    row('Placement',placement(previous?.placement),placement(pkg.placement),view(previous?.placement,pkg.placement))
    row('Editor block',previous?.block?'Available':undefined,pkg.block?'Available':undefined,view(previous?.block,pkg.block))
    const describe=(f?:PluginField)=>f && f.label+' · '+f.type+(f.responsive?' · responsive':'')
    const controls=(f:PluginField)=>f.type==='select'?f.options:f.type==='number'?[f.min,f.max,f.step]:undefined
    function fields(group:string,a?:PluginField[],b?:PluginField[]) {
      keyed(a,b,'key',(from,to)=>row(group+' · '+(to||from)!.key,describe(from),describe(to),
        from && to && [((from.default??'')!==(to.default??'')) && 'Default changed',
          changed(controls(from),controls(to)) && 'Options or limits changed'].filter(Boolean).join(', ') || ''))
    }
    fields('Setting',previous?.settings,pkg.settings)
    fields('Block field',previous?.block?.fields,pkg.block?.fields)
  } else {
    if(previous?.kind!=='theme') previous=undefined
    const a=previous?.styles||{},b=pkg.styles
    for(const [field,name] of Object.entries({heading:'Heading font',body:'Body font',paper:'Background',ink:'Text color',accent:'Accent',
      buttonRadius:'Button radius',headingWeight:'Heading weight',headingStyle:'Heading style'})) {
      const key=field as 'heading'|'body'|'paper'|'ink'|'accent'|'buttonRadius'|'headingWeight'|'headingStyle'
      const display=(v:ChangeValue)=>typeof v==='string' && fontKey(v)?'Local font':v
      row(name,display(a[key]),display(b[key]),fontKey(a[key]) && fontKey(b[key]) && a[key]!==b[key]?'Font changed':'')
    }
    const color=(c?:Swatch)=>c && c.name+' · '+c.value
    keyed(a.palette,b.palette,'id',(from,to)=>row('Palette',color(from),color(to)))
    const tone=(t?:TonePreset)=>t && t.name+' · '+t.shadows+' → '+t.highlights
    keyed(a.duotones,b.duotones,'id',(from,to)=>row('Duotone',tone(from),tone(to)))
    for(const key of new Set([...Object.keys(a.elements||{}),...Object.keys(b.elements||{})])) {
      const from=a.elements?.[key],to=b.elements?.[key]
      const properties=[...new Set([...Object.keys(from||{}),...Object.keys(to||{})])].filter(k=>from?.[k as keyof ElementStyle]!==to?.[k as keyof ElementStyle])
      if(properties.length) row('Element · '+key,from?'Styled':undefined,to?'Styled':undefined,properties.join(', '))
    }
    for(const group of ['templates','patterns'] as const) {
      const name=group==='templates'?'Template':'Pattern'
      const title=(item?:Template|Pattern)=>item && ('title' in item?item.title:item.name)
      keyed<Template|Pattern>(previous?.[group],pkg[group],'id',(from,to)=>row(name,title(from),title(to),from && to?'Design changed':''))
    }
  }
  return rows
}

export function packageCSS({styles:s}:Pick<ThemePackage,'styles'>) {
  let css='.site { --paper:'+s.paper+'; --ink:'+s.ink+'; --display:'+s.heading+'; --body:'+s.body+'; --accent:'+s.accent+'; }'
  if(s.buttonRadius!=null) css+=' .site .button{border-radius:'+s.buttonRadius+'px!important}'
  if(s.headingWeight) css+=' .site .heading{font-weight:'+s.headingWeight+'}'
  if(s.headingStyle) css+=' .site .heading{font-style:'+s.headingStyle+'}'
  return css+designCSS(s)
}

export function fieldValues(fields?:PluginField[],values?:Record<string,string>):Record<string,string> {
  return Object.fromEntries((fields||[]).map(f=>[f.key,values?.[f.key]??f.default??'']))
}
export function validateValues(fields:PluginField[]|undefined,values:unknown,override=false) {
  if(values==null) return
  expect(record(values) && Object.entries(values).every(([key,v])=>name(key) && text(v,30000)),'Plugin field values must be plain text.')
  if(fields) for(const field of fields) {
    if(!Object.hasOwn(values,field.key)) continue
    if(override) expect(field.responsive,'Only responsive controls can vary by device.')
    expect(validFieldValue(field,values[field.key]),field.type==='url'?'Choose a shorter URL.':'Check the value for '+field.label+'.')
  }
}
export function validatePluginBlock(fields:PluginField[]|undefined,block:BlockOptions) {
  validateValues(fields,block.values)
  for(const screen of ['tablet','mobile'] as const) validateValues(fields,block[screen]?.values,true)
}
function fromPackage(pkg:PluginPackage):Plugin {
  const plugin:Plugin={title:pkg.title,description:pkg.description||'',version:pkg.version,icon:pkg.icon||'blocks',settings:pkg.settings}
  function view(node:PluginView,{escape,safeURL,page,site,settings}:PluginContext,values:Record<string,string>) {
    const tokens:Record<string,string>={'site.name':site.name,'page.title':page.title,...values}
    for(const [key,v] of Object.entries(settings)) tokens['setting.'+key]=v
    const interpolate=(str:string)=>str.replace(/\{\{\s*([\w.-]+)\s*\}\}/g,(_,key:string)=>Object.hasOwn(tokens,key)?tokens[key]:'')
    function render(item:PluginView):string {
      if(item.showIf && tokens[item.showIf]!=='true') return ''
      let attrs=item.variant?' class="ext-'+item.variant+'"':''
      if(item.style) attrs+=' style="'+escape(viewStyle(item.style,pkg.block?.fields,pkg.settings,tokens))+'"'
      if(item.tag==='a') attrs+=' href="'+safeURL(interpolate(item.href!))+'"'
      const inner=item.children ? item.children.map(render).join('') : escape(interpolate(item.text!))
      return '<'+item.tag+attrs+'>'+inner+'</'+item.tag+'>'
    }
    return render(node)
  }
  if(pkg.block) {
    plugin.fields=pkg.block.fields||[]
    plugin.defaults={values:fieldValues(plugin.fields)}
    plugin.render=(b,escape,context)=>view(pkg.block!.view,context,fieldValues(plugin.fields,b.values))
  }
  if(pkg.placement) {
    const {slot,types}=pkg.placement
    plugin[slot]=context=>types.includes(context.page.type)?view(pkg.placement!.view,context,{}):''
  }
  return plugin
}

export function resolveExtensions(site:Pick<Site,'packages'|'pluginSettings'>,builtins:Extensions):Extensions {
  const themes:Themes=Object.assign(Object.create(null),builtins.themes)
  const plugins:Plugins=Object.assign(Object.create(null),builtins.plugins)
  expect(site.packages===undefined || Array.isArray(site.packages),'Invalid package list.')
  for(const pkg of site.packages||[]) {
    // Existing packages can predate the reservation of first-party plugin IDs.
    assertPackage(pkg)
    const catalog=pkg.kind==='plugin'?plugins:themes
    expect(!Object.hasOwn(catalog,pkg.id),'A '+pkg.kind+' with this ID is already installed.')
    if(pkg.kind==='theme') themes[pkg.id]=packageCSS(pkg)
    else plugins[pkg.id]=fromPackage(pkg)
  }
  if(site.pluginSettings!==undefined) {
    expect(record(site.pluginSettings),'Invalid plugin settings.')
    for(const [key,values] of Object.entries(site.pluginSettings)) {
      // Older drafts can retain an empty settings bag after the files are removed.
      if(!Object.hasOwn(plugins,key) && record(values) && !Object.keys(values).length) continue
      expect(Object.hasOwn(plugins,key),'Choose an installed plugin.')
      validateValues(plugins[key].settings,values)
    }
  }
  return {themes,plugins}
}

export async function loadPlugins(names:string[]):Promise<Plugins> {
  return Object.fromEntries(await Promise.all(names.map(async name=>[name,(await import(new URL('./plugins/'+name+'.js',import.meta.url).href)).default])))
}
