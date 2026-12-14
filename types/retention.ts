export interface RetentionPolicy {
  keepReleases?:number
  keepRecoveries?:number
  keepRevisions?:number
  responseDays?:number
}

export type StorageArea='draft'|'recoveries'|'releases'|'revisions'|'styles'|'packages'|'responses'|'uploads'|'trash'
export type RetentionItem={id:number,created:string,bytes:number} & (
  {kind:'release'} | {kind:'recovery',version:number} | {kind:'revision',pageId:string,title:string|null} | {kind:'response',plugin:string}
)

export interface RetentionReport {
  storage:Record<StorageArea,{count:number,bytes:number}>
  allocated:number
  reusable:number
  candidates:RetentionItem[]
  cutoff?:string
  stamp?:string
  removed?:number
}
