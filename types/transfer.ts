export type ReplacementImpact={removed:number,overwritten:number,unpublished:number}

export type ImportReport={
  impact?:ReplacementImpact
  error?:string,format:'Plinth JSON',mode:string,token?:string,version?:number,added:number,skipped:number,protected:number,
  reassigned:number,replaced:number,terms:number,conflicts?:string[],homeReassigned?:boolean,skippedTaxonomies?:number,
  entries:{title:string,type:string,url:string,slug:string,authorId?:string}[]
}
