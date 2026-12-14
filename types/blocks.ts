import type {Site} from './content.ts'
import type {Duotone} from './design.ts'

export interface Mark {
  type:string
  start:number
  end:number
  href?:string
  external?:boolean
  note?:string
  url?:string
}
export interface Photo {
  focus?:number[]
  fit?:string
  ratio?:string
  radius?:number
  look?:string
  duotone?:Duotone
  action?:string
  url?:string
  pageId?:string
  label?:string
  external?:boolean
}
export interface BlockItem {
  src?:string
  alt?:string
  caption?:string
  photo?:Photo
  gridSpan?:number
  gridRowSpan?:number
  text?:string
  title?:string
  artist?:string
  network?:string
  label?:string
  url?:string
}
export interface TextTrack {
  src:string
  kind:string
  label:string
  language:string
  default?:boolean
}
export interface BlockStyle {
  hidden?:boolean
  fullHeight?:boolean
  stickToTop?:boolean
  stickyOffset?:number
  size?:number
  leading?:number
  tracking?:number
  weight?:number
  textAlign?:string
  font?:string
  width?:number
  maxWidth?:number
  minHeight?:number
  contentWidth?:number
  padding?:number[]
  margin?:number[]
  borderWidth?:number[]
  borderStyle?:string
  radius?:number
  shadow?:string
  align?:string
  selfAlign?:string
  justify?:string
  gap?:number
  rowGap?:number
  row?:boolean
  grid?:boolean
  wrap?:boolean
  layoutMode?:string
  gridColumns?:number
  gridPattern?:string
  gridSpan?:number
  gridRowSpan?:number
  color?:string
  colorRef?:string
  borderColor?:string
  borderColorRef?:string
  bg?:string
  bgRef?:string
  bgStart?:string
  bgStartRef?:string
  bgEnd?:string
  bgEndRef?:string
  bgFill?:string
  bgAngle?:number
  bgOpacity?:number
  fillStart?:string
  fillStartRef?:string
  fillEnd?:string
  fillEndRef?:string
  fillAngle?:number
  textFill?:string
  textShadow?:string
  overlay?:number
  outline?:boolean
  values?:Record<string,string>
}
// Stored blocks may be built-in or dynamically registered plugin types.
// Only the named values bag and dynamic bindings are extensible maps.
export interface Block extends BlockStyle {
  id:string
  type:string
  name?:string
  kind?:string
  anchor?:string
  cssClass?:string
  children?:Block[]
  locked?:boolean
  contentOnly?:boolean
  hideDesktop?:boolean
  tablet?:BlockStyle
  mobile?:BlockStyle
  syncId?:string
  syncKey?:string
  syncFields?:string[]
  bindings?:Record<string,string>
  text?:string
  marks?:Mark[]
  level?:number
  title?:string
  caption?:string
  label?:string
  placeholder?:string
  summary?:string
  citation?:string
  formula?:string
  html?:string
  shortcode?:string
  open?:boolean
  copyCode?:boolean
  checklist?:boolean
  multiple?:boolean
  active?:number
  start?:number
  headerRow?:boolean
  footerRow?:boolean
  fixedLayout?:boolean
  columnAlignments?:(''|'left'|'center'|'right')[]
  striped?:boolean
  rows?:string[][]
  lineStyle?:string
  thickness?:number
  height?:number
  url?:string
  external?:boolean
  arrow?:boolean
  glyph?:string
  showLabels?:boolean
  src?:string
  source?:string
  alt?:string
  ratio?:string
  photo?:Photo
  slides?:string[]
  coverSource?:'images'|'featured'|'video'
  coverVideo?:string
  items?:BlockItem[]
  galleryMode?:string
  minTileWidth?:number
  columns?:number|string
  mobileColumns?:string
  tabletColumns?:string
  gutter?:number
  crop?:boolean
  mediaRight?:boolean
  fileLabel?:string
  mediaLabel?:string
  poster?:string
  preload?:string
  tracks?:TextTrack[]
  transcript?:string
  download?:boolean
  playsInline?:boolean
  loop?:boolean
  muted?:boolean
  menuId?:string
  collapse?:string
  cardId?:string
  pager?:string
  visitorFilter?:string
  offset?:number
  perPage?:number
  limit?:number
  sort?:string
  sticky?:string
  postType?:string
  postFormat?:string
  category?:string
  tag?:string
  authorId?:string
  taxonomy?:string
  term?:string
  field?:string
  exclude?:string
  excludeCurrent?:boolean
  showImage?:boolean
  showDate?:boolean
  showExcerpt?:boolean
  automatic?:boolean
  link?:boolean
  author?:boolean
  date?:boolean
  terms?:boolean
  showAvatar?:boolean
  archiveLink?:boolean
  avatarSize?:string
  showWebsite?:boolean
  showCurrent?:boolean
  showCounts?:boolean
  showEmpty?:boolean
  monthSource?:string
  weekStarts?:string
  showMonths?:boolean
  speed?:string
  dateKind?:string
  customDate?:string
  dateFormat?:string
  showTime?:boolean
  direction?:string
  destination?:string
  linkLabel?:string
  separator?:string
  feedId?:string
  feedCount?:string
  feedColumns?:string
  feedAuthor?:boolean
  feedDate?:boolean
  feedExcerpt?:boolean
  feedWords?:string
  commentLimit?:string
  showFeed?:boolean
  showLabel?:boolean
  linkToComments?:boolean
  showCount?:boolean
  commentsTitle?:string
  formLabel?:string
  formPosition?:string
}
export interface Section extends Block {
  type:'section'
  children:Block[]
}
export interface TextBlock extends Block {text:string}
export type BlockOptions=Partial<Block>
export interface BlockFactory {
  <T extends string,O extends BlockOptions>(type:T,options:O):Block & {type:T} & O
  <T extends string>(type:T):Block & {type:T}
}
export type Elements<T extends BlockOptions=Block>=Record<string,[title:string,icon:string,make:()=>T]>

export type Escape=(value:unknown)=>string
export type Icon=(name:string,size?:number)=>string
export type Field=(name:string,control:string)=>string
export interface RenderOptions {
  escape:Escape
  safeURL:Escape
  mediaURL:Escape
  arrow?:string
  edit?:boolean
  site?:Site
  image?:Site['image']
  imageHints?:{priority:'high'|'eager'|'lazy';sizes:string}
  toneDefs?:Map<string,string>
  reference?:(mark:Mark,offset?:number)=>string
}
export interface ContentControls {
  group:Field
  field:Field
  check:Field
  textInput:(key:string,label:string,area?:boolean)=>string
  dropdown:(key:string,label:string,options:string[][])=>string
  num:(key:string,value:number,unit?:string,max?:number,min?:number,step?:number,title?:string)=>string
  canAdmin?:boolean
}
export interface BlockEditor {
  right:HTMLElement
  canvas:HTMLElement
  selected:()=>Block|undefined
  getSite:()=>Site
  remember:(field?:string)=>void
  changed:(redraw?:boolean)=>void
  renderCanvas:()=>void
  renderRight:(keepScroll?:boolean)=>void
}
export interface InspectorOptions {
  escape:Escape
  mediaURL:Escape
  group:Field
  field:Field
  icon:Icon
  site?:Site
  contentOnly?:boolean
}

export type TextRun=Pick<TextBlock,'type'|'text'|'marks'>
export interface ListRow extends TextRun {
  depth:number
  start:number
}
export interface TextRange {start:number,end:number,item?:number}
export interface ListCaret extends TextRange {item:number}
