import type {Site} from './content.ts'

export type ReplacementImpact={
  removed:number,overwritten:number,unpublished:number,bytes:number,
  shared:string[],templates:string[],
  downgrades:{kind:'theme'|'plugin',id:string,from:string,to:string}[]
}
export interface DraftCopy {
  id:number
  created:string
  version:number
  source:'release'|'import'|'recovery'
  bytes:number
}
export type ReplacementReview={site:Site,version:number,impact:ReplacementImpact,review:string}

export type ImportReport={
  impact?:ReplacementImpact,copyId?:number
  error?:string,format:'Plinth JSON',mode:string,token?:string,version?:number,added:number,skipped:number,protected:number,
  reassigned:number,replaced:number,terms:number,conflicts?:string[],homeReassigned?:boolean,skippedTaxonomies?:number,
  entries:{title:string,type:string,url:string,slug:string,authorId?:string}[]
}
