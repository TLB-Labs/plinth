import type {Input} from '../../server/types.ts'
import {object,rows,text} from '../helpers/values.ts'

export type Reply=Input & {status:number;error?:string}
export function reply(status:number,data:unknown):Reply {
  const fields=object(data)
  if(fields.error!==undefined) text(fields.error)
  return {...fields,status}
}

export const item=(result:Reply)=>object(result.item)
export const items=(result:Reply)=>rows(result.items)
