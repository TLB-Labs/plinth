import type {BlockOptions} from './blocks.ts'
import type {Entry,Pattern,Site,Template} from './content.ts'
import type {Design} from './design.ts'
import type {viewTags} from '../public/extensions/extensions.ts'

interface Field {
  key:string
  label:string
  default?:string
}
type TextControl={type:'text'|'multiline'|'url';responsive?:never}
type Control=TextControl
  | {type:'boolean';responsive?:never}
  | {type:'color';responsive?:boolean}
  | {type:'number';min?:number;max?:number;step?:number;responsive?:boolean}
  | {type:'select';options:{label:string,value:string}[];responsive?:boolean}
type Decimal={type:'decimal';min?:number;max?:number;responsive?:never}
type ScalarField=Field & (Control | Decimal) & {responsive?:never}
type PortableField=Field & (TextControl | Control & {default:string})
export type PluginField=Field & {
  visibleWhen?:{key:string,value:string}
} & (Control | Decimal
  | {type:'image'|'model';responsive?:never}
  | {type:'rows';columns:ScalarField[];min?:number;max?:number;rowLabel?:string;responsive?:never
    pointPicker?:{image:string,x:string,y:string,fallback:string}})
export interface PluginView {
  tag:typeof viewTags[number]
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
  apiVersion?:1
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
  settings?:(PortableField & {responsive?:never})[]
  block?:{fields?:PortableField[],view:PluginView}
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
  apiVersion?:1
  /** Trusted, scoped styles included once on pages rendering this block. */
  css?:string
  title?:string
  description?:string
  version?:string
  icon?:string
  settings?:ScalarField[]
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
  issue?:string
  automatic:PackageUpdate[]
  history:Pick<Package,'kind'|'id'|'version'>[]
}
