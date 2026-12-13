import type {BlockOptions} from './blocks.ts'
import type {Entry,Pattern,Site,Template} from './content.ts'
import type {Design} from './design.ts'

export interface PluginField {
  key:string
  type:string
  label:string
  default?:string
  min?:number
  max?:number
  step?:number
  options?:{label:string,value:string}[]
  columns?:PluginField[]
  rowLabel?:string
  visibleWhen?:{key:string,value:string}
  pointPicker?:{image:string,x:string,y:string,fallback:string}
  responsive?:boolean
}
export interface PluginView {
  tag:string
  variant?:string
  showIf?:string
  href?:string
  text?:string
  children?:PluginView[]
  style?:Record<string,string>
}
export interface Placement {
  slot:'beforeContent'|'afterContent'
  types:string[]
  view:PluginView
}
interface Manifest {
  id:string
  title:string
  description?:string
  version:string
}
export interface ThemePackage extends Manifest {
  kind:'theme'
  styles:Design
  patterns?:Pattern[]
  templates?:Template[]
}
export interface PluginPackage extends Manifest {
  kind:'plugin'
  icon?:string
  settings?:PluginField[]
  block?:{fields?:PluginField[],view:PluginView}
  placement?:Placement
}
export type Package=ThemePackage | PluginPackage
export interface PluginContext {
  site:Site
  page:Entry
  edit:boolean
  escape:(value:unknown)=>string
  safeURL:(value:unknown)=>string
  mediaURL:(value:unknown)=>string
  permalink:(site:Site,page:Entry)=>string
  textContent:(page:Entry)=>string
  settings:Record<string,string>
}
export interface Plugin {
  /** Trusted, scoped styles included once on pages rendering this block. */
  css?:string
  title?:string
  description?:string
  version?:string
  icon?:string
  settings?:PluginField[]
  fields?:PluginField[]
  defaults?:BlockOptions
  beforeContent?:(context:PluginContext)=>string
  afterContent?:(context:PluginContext)=>string
  shortcode?:(attrs:Record<string,string>,context:PluginContext)=>string
  render?:(block:BlockOptions,escape:PluginContext['escape'],context:PluginContext)=>string
  mount?:(element:HTMLElement,signal:AbortSignal)=>void|Promise<void>
}
export type Theme=string
export type Themes=Record<string,Theme>
export type Plugins=Record<string,Plugin>
export interface Extensions {
  themes:Themes
  plugins:Plugins
}
export interface PackageUpdate {
  id:string
  kind:Package['kind']
  status:'waiting'|'updated'|'blocked'|'unavailable'|'current'
  previous:string|null
  next:number
}
export interface PackageCatalog {
  packages:Package[]
  local:string[]
  warning?:boolean
  automatic:PackageUpdate[]
  history:Pick<Package,'kind'|'id'|'version'>[]
}
