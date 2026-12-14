import type {IncomingMessage,ServerResponse} from 'node:http'
import type {Extensions as Registry} from '../types/extensions.ts'
import type {Block} from '../types/blocks.ts'
import type {Site,Entry} from '../types/content.ts'
import type {Font} from '../types/design.ts'
import type {PluginIssue} from '../types/admin.ts'
import type {createAccounts} from './admin/accounts.ts'
import type {createContentStore} from './content/content-store.ts'
import type {createDiscussion} from './content/discussion.ts'
import type {createMedia} from './media/media.ts'
import type {createServerExtensions} from './extensions/server-extensions.ts'
import type {createPluginRecovery} from './extensions/plugin-recovery.ts'
import type {createPingbacks} from './connections/pingbacks.ts'
import type {createPackageUpdates} from './extensions/package-updates.ts'

export type {DatabaseSync as DB} from 'node:sqlite'
export type {User,Author,Role,MediaItem,MediaKind} from '../types/admin.ts'
export type {Site,Entry,SiteSettings,Term,Taxonomy,Template,Pattern,Menu,MenuItem} from '../types/content.ts'
export type {Block,Mark} from '../types/blocks.ts'
export type Request=IncomingMessage & {url:string;method:string;plinthOrigin?:string;plinthProxy?:'loopback'}
export type Response=ServerResponse
export type Send<T=void>=(status:number,data:unknown,mime?:string,cache?:string)=>T
export type Body=(req:Request,max:number)=>Promise<Buffer>
export type Input=Record<string,unknown>
export type Accounts=ReturnType<typeof createAccounts>
export type Store=ReturnType<typeof createContentStore<Publication>>
export type Discussion=ReturnType<typeof createDiscussion>
export type Media=ReturnType<typeof createMedia>
export type SiteSetup={initialSiteName?:string;starter?:'studio'|'blank';initialTheme?:string}
export type MediaPolicy={quotaMiB:number;allowed:string[]|null}
export type Extensions=Registry & {
  fonts?:()=>Font[]
  validateBlock?:(block:Block,mediaURL:(path:unknown)=>string)=>boolean
  hooks?:ReturnType<typeof createServerExtensions>
  recovery?:ReturnType<typeof createPluginRecovery>
  pingbacks?:ReturnType<typeof createPingbacks>
  catalog?:ReturnType<typeof createPackageUpdates>['catalog']
}
export interface PreparedFile {
  type:string
  content:Buffer
  etag:string
  gzip?:Buffer|null
  br?:Buffer|null
  cache?:string
  immutable?:boolean
}
export interface Publication {
  renderFailure?:PluginIssue
  site:Site
  files:Map<string,PreparedFile>
  guarded:Map<string,{page:Entry;html:PreparedFile}>
  paths:Map<string,string>
  next:number|null
  search:(params:URLSearchParams)=>string
  matches:(query:string)=>Entry[]
  notFound:PreparedFile
  prompt:(page:Entry,failed:boolean,returnPath?:string)=>string
  resolve:(path:string,query:string,occupied?:boolean)=>{file?:PreparedFile;location?:string;status?:number}|undefined
  apiLink:string
}
