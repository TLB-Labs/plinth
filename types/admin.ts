import type {Site,Entry,FeedSource,ImageVariant} from './content.ts'
import type {Themes,PackageCatalog} from './extensions.ts'
import type {Font} from './design.ts'

export type DraftPatch={entries:Entry[];metadata?:Omit<Site,'pages'>;order?:string[]}
export type Role='administrator'|'editor'|'author'|'contributor'|'subscriber'
export interface Author {
  id:string
  name:string
  disabled?:boolean
  local?:boolean
  role?:Role
  bio?:string
  url?:string
  avatar?:string
}
export interface User extends Author {
  role:Role
  email?:string
  adminLanguage?:string
  owner?:boolean
  application?:boolean
}
export type MediaKind='image'|'audio'|'video'|'document'|'track'|'model'
export type MediaBlocker={locations:string[]} & (
  {kind:'draft';version:number} |
  {kind:'recovery';id:number;version:number;created:string} |
  {kind:'release';id:number;created:string;latest:boolean} |
  {kind:'revision';id:number;pageId:string;created:string|null} |
  {kind:'package';packageKind:string;id:string;version:string} |
  {kind:'profile';id:string}
)
export interface ImageSize {
  src:string
  size:number
  width:number|null
  height:number|null
  animated:number
}
export interface MediaItem extends ImageSize {
  attachedTo?:string
  id:number
  name:string
  kind:MediaKind
  mime:string
  created:string
  starter:number
  trashed:number
  title:string
  alt:string
  caption:string
  description:string
  variants?:ImageVariant[]
}
export interface PageCounts {
  enabled:boolean
  days:{day:string;views:number}[]
  paths:{path:string;views:number}[]
}

export interface PublishedPage extends Pick<Entry,'id'|'updatedAt'|'publishAt'|'visibility'> {url:string}
export type AddressNotice={path:string;title:string} & (
  {kind:'inherited'|'moved'} | {kind:'reuse';links:string[]}
)
export interface PublicationReview {
  version:number
  review:string
  expiresAt:string
  timezone:string
  addresses?:AddressNotice[]
  total:number
  entries:{
    id:string
    title:string
    path:string
    previousPath?:string
    previous:'Absent'|'Draft'|'In review'|'Trash'|'Private'|'Protected'|'Scheduled'|'Public'
    kind:'public'|'scheduled'|'updated'|'withdrawn'|'restricted'
    visibility:'public'|'private'|'password'
    publishAt?:string
  }[]
  shared:string[]
  templates:string[]
}
export type CommentCounts=Record<'all'|'pending'|'approved'|'spam'|'trash',number>
export type Commit=(site:Site,options?:{message?:string,stay?:boolean,publish?:boolean,pageId?:string})=>Promise<void>
export type PluginUse={active:boolean;settings:number;locations:string[]}
export interface PluginRetirement {
  draft:PluginUse
  live?:PluginUse
  releases:number
  copies:number
  responses:number
  options:number
  review:string
}
export interface PluginIssue {
  id:string
  phase:string
  live?:boolean
  draft?:PluginUse
}
export interface PluginRecovery {
  status:'ready'|'maintenance'|'retained'
  issues:PluginIssue[]
}
export interface EditorState {
  recovery?:PluginRecovery
  catalog?:PackageCatalog
  site:Site
  version:number
  user:User
  authors:Author[]
  themes:Themes
  plugins:string[]
  formPlugins?:string[]
  formCount?:number
  fonts:Font[]
  releases:{id:number,created:string}[]
  publishedPages:PublishedPage[]
  hasRelease:boolean
  canNetwork:boolean
  canPrivacy:boolean
  canTrackback?:boolean
  safeMode:boolean
  mailEnabled:boolean
  imageSizes?:ImageSize[]
  recoveryKey?:string
  comments?:CommentCounts
  feedSources?:FeedSource[]
  pingbacks?:{peers:string[],queued:number,accepted:number,failed:number,skipped:number}
}

export interface TrackbackSources {
  peers:string[]
  entries:{id:string;title:string;path:string}[]
}
export interface TrackbackPreview {
  endpoint:string
  fields:{url:string;title:string;blog_name:string;excerpt:string}
  token:string
}
