// Website and theme style records. Element values differ from canvas block
// styles (for instance global spacing is scalar, a block has four sides).
export interface Swatch {
  id:string
  name:string
  value:string
}
export interface Duotone {
  id?:string
  shadows:string
  highlights:string
}
export interface TonePreset extends Duotone {
  id:string
  name:string
}
export interface ElementStyle {
  font?:string
  size?:number
  weight?:number
  spacing?:number
  leading?:number
  padding?:number
  radius?:number
  borderWidth?:number
  borderColor?:string
  bg?:string
  color?:string
  decoration?:string
  transform?:string
  italic?:string
}
export interface Design {
  heading?:string
  body?:string
  paper?:string
  ink?:string
  accent?:string
  buttonRadius?:number
  headingWeight?:number
  headingStyle?:string
  customCSS?:string
  palette?:Swatch[]
  duotones?:TonePreset[]
  elements?:Record<string,ElementStyle>
}
export type Styles=Design
export interface StyleRevision {
  id:number
  created:string|null
  actor:string|null
  theme:string
  styles:Styles
}
export interface StyleHistory {
  version:number
  revisions:StyleRevision[]
}
export interface Font {
  id:string
  key:string
  src:string
  family:string
  style:string
  min:number
  max:number
  size:number
}
