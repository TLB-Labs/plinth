import type {Block,TextBlock,TextRange} from './blocks.ts'

import type {Entry} from './content.ts'

export type BlockParent=Entry | (Block & {children:Block[]})
export type Location={item:Block;parent:BlockParent;index:number}
export type FindBlock=(id?:string)=>Location|undefined
export type Remember=(field?:string,writing?:TextRange)=>void
export type Caret=number|TextRange
export type SlashRequest={span:HTMLElement;b:TextBlock;offset:number;resume:(literal?:string)=>void}
export type SlashMenu={el:HTMLElement;position:()=>void}
