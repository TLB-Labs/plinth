import type {Block} from './blocks.ts'
import type {Author} from './admin.ts'
import type {Styles,Font} from './design.ts'
import type {Package} from './extensions.ts'

export interface Term {
  name:string
  slug:string
  parent?:string
  description?:string
}

export interface Taxonomy {
  name:string
  slug:string
  singular?:string
  hierarchical:boolean
  types:string[]
  terms:Term[]
}

export interface ContentType {
  name:string
  singular?:string
  slug:string
  fields?:string[]
}

export interface MenuItem {
  id:string
  text:string
  url:string
  depth?:number
  nested?:boolean
  entryId?:string
  external?:boolean
  title?:string
  description?:string
  rel?:string
}

export interface Menu {
  id:string
  name:string
  items:MenuItem[]
  collapse?:string
  showSearch?:boolean
}

export interface DiscussionSettings {
  posts?:boolean
  pages?:boolean
  loginRequired?:boolean
  requireName?:boolean
  requireEmail?:boolean
  threadDepth?:number
  perPage?:number
  order?:string
  closeAfterDays?:number
  moderate?:boolean
  approveReturning?:boolean
  maxLinks?:number
  trackbacks?:boolean
  pingbacks?:boolean
  notifyLinks?:boolean
  moderationKeywords?:string
  blockedKeywords?:string
}

export interface ConsentService {
  name:string
  purpose:string
  storage?:string
  retention?:string
  url?:string
}
export interface ConsentCategory {
  key:string
  label:string
  description:string
  services:ConsentService[]
}
export interface CookieConsent {
  mode:'off'|'basic'|'advanced'
  container?:string
  title:string
  notice:string
  revision?:string
  categories:ConsentCategory[]
}

export interface SiteSettings {
  consent?:CookieConsent
  tagline?:string
  publisherType?:'Organization'|'Person'
  publisherName?:string
  logo?:string
  icon?:string
  url?:string
  timezone?:string
  language?:string
  clock?:Intl.DateTimeFormatOptions['timeStyle']
  dateStyle?:Intl.DateTimeFormatOptions['dateStyle']
  weekStarts?:number
  rtl?:boolean
  registration?:boolean
  notifySignups?:boolean
  notifyModeration?:boolean
  notifyForms?:boolean
  notifyNotes?:boolean
  defaultCategory?:string
  defaultFormat?:string
  xmlRpc?:boolean
  wpRestEditing?:boolean
  wpRestTerms?:boolean
  postByEmail?:boolean
  homeMode?:'static'|'latest'
  postsPageId?:string
  privacyPageId?:string
  pageCounts?:boolean
  postsPerPage?:number
  feedSize?:number
  fullFeed?:boolean
  discourageSearch?:boolean
  allowRandom?:boolean
  randomBase?:string
  permalink?:string
  discussion?:DiscussionSettings
}

export interface Entry {
  id:string
  type:string
  title:string
  slug:string
  children:Block[]
  description?:string
  excerpt?:string
  fields?:Record<string,string>
  authorId?:string
  parentId?:string
  layoutId?:string
  seoTitle?:string
  focusPhrase?:string
  socialTitle?:string
  socialDescription?:string
  canonicalUrl?:string
  featuredImage?:string
  imageAlt?:string
  categories?:string[]
  tags?:string[]
  terms?:Record<string,string[]>
  postFormat?:string
  noIndex?:boolean
  noFollow?:boolean
  comments?:boolean
  sticky?:boolean
  draft?:boolean
  pending?:boolean
  visibility?:'public'|'private'|'password'
  passwordId?:string
  footnotesHidden?:boolean
  createdAt?:string
  updatedAt?:string
  publishAt?:string
  publishedAt?:string
  trashedAt?:string
  wordpressId?:string
}

export interface Template extends Entry {
  type:'template'
  enabled:boolean
}
export interface Pattern {
  id:string
  name:string
  kind:'template'|'pattern'|'synced'
  children:Block[]
  wordpressId?:string
}

export interface FeedEntry {
  title:string
  author:string
  url:string
  date:string
  excerpt:string
}
export interface FeedSource {
  id:string
  title:string
  url:string|null
  checked:number
  automatic:boolean
  failed:boolean
  entries:FeedEntry[]
}
export interface ImageVariant {src:string; width:number; height:number}
export interface ImageInfo extends ImageVariant {variants:ImageVariant[]}

export interface Site {
  name:string
  theme:string
  plugins:string[]
  pages:Entry[]
  settings?:SiteSettings
  styles?:Styles
  categories?:Term[]
  tags?:Term[]
  types?:ContentType[]
  taxonomies?:Taxonomy[]
  menus?:Menu[]
  primaryMenu?:string
  patterns?:Pattern[]
  templates?:Template[]
  packages?:Package[]
  pluginSettings?:Record<string,Record<string,string>>
  // Render inputs are provided by the editor or server, outside the saved draft.
  authors?:Author[]
  fonts?:Font[]
  feedSources?:FeedSource[]
  formSiteKey?:(provider:string)=>string|undefined
  image?:(src:string)=>ImageInfo|null|undefined
  assetRoot?:string
  previewPart?:(part:number)=>string
}
