import type {Author,MediaKind} from './admin.ts'
import type {ContentType,Taxonomy} from './content.ts'

export type Original={id:string,path:string,kind:Exclude<MediaKind,'track'|'model'>,unique:boolean,title:string,alt:string,caption:string,description:string}
export type Mapping={
  authors:string[],users:Author[],types:string[],destinations:Pick<ContentType,'name'|'slug'>[],
  taxonomies:string[],native:Pick<Taxonomy,'name'|'slug'|'types'>[],fields:string[],menuCount:number,blockMenus:number,commentCount:number
}
export type MappingKey='authors'|'types'|'taxonomies'
export type Options=Partial<Record<MappingKey|'originals',Record<string,string>>> & {menus?:boolean,comments?:boolean,filenames?:boolean,fields?:string[]}
export type ImportReport={
  blocked?:{conflicts:{reason:string,sources:string[]}[],children:string[],links:string[],menus:string[]}
  error?:string,format:string,mode:string,token?:string,version?:number,added:number,skipped:number,unsupported:number,protected:number,reassigned:number,replaced:number,terms:number,
  entries:{title:string,type:string,url:string,slug:string,authorId?:string}[],originals?:Original[],mapping?:Mapping,files?:{name:string,src:string}[],
  menus?:string[],createdTypes?:string[],createdTaxonomies?:string[],conflicts?:string[],homeReassigned?:boolean,
  blockMenus?:number,blockMenuItems?:number,attachments?:number,skippedBlockMenus?:number,promotedSubmenus?:number,missingMenuReferences?:number,skippedPatterns?:number,
  missingPatterns?:number,detachedPatterns?:number,existingMenus?:number,skippedLinks?:number,held?:number,skippedFields?:number,
  skippedTaxonomies?:number,removed?:number,malformedBlocks?:number,unsupportedBlocks?:number,unmatched?:number,comments?:number,
  flattened?:number,rewritten?:number,customFields?:number,matched?:number,menuLinks?:number,menuReferences?:number,patterns?:number,
  keptPatterns?:number,linkedPatterns?:number,localPatterns?:number,layouts?:number
}
export type ExportReport={error?:string,entries:number,attachments:number,terms:number,fields:number,comments:number,menus:string[],menuLinks:number,
  skippedLinks:number,missing:number,protected:number,options:{types:string[][],categories:string[][],authors:string[][],fields:string[]}}
