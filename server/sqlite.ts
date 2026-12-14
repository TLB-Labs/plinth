import {DatabaseSync, type SQLInputValue, type SQLOutputValue} from 'node:sqlite'
import {closeSync, openSync} from 'node:fs'
import {record} from './input.ts'
import type {Role,MediaKind} from '../types/admin.ts'

export function openDatabase(path:string) {
  // SQLite derives journal permissions from the database. Reserve it privately before its first write.
  try { closeSync(openSync(path,'wx',0o600)) }
  catch (error) { if (!record(error) || error.code!=='EEXIST') throw error }
  return new DatabaseSync(path)
}

type Column = 'text'|'number'|'blob'|'role'|'mediaKind'
export type Schema = Record<string,Column|`${Column}?`>
type Values = {text:string;number:number;blob:Uint8Array;role:Role;mediaKind:MediaKind}
export type Row<S extends Schema> = {
  -readonly [K in keyof S]: S[K] extends `${infer T extends Column}?` ? Values[T]|null : Values[S[K] & Column]
}
export function isRole(value:unknown):value is Role {
  return value==='administrator' || value==='editor' || value==='author' || value==='contributor' || value==='subscriber'
}
function isMediaKind(value:unknown):value is MediaKind {
  return value==='image'||value==='audio'||value==='video'||value==='document'||value==='track'||value==='model'
}
function valid<S extends Schema>(value:Record<string,SQLOutputValue>,shape:S):value is Record<string,SQLOutputValue> & Row<S> {
  for(const key in shape) {
    const type=shape[key],field=value[key]
    if(field===null && type.endsWith('?')) continue
    if(type.startsWith('number') ? typeof field!=='number' : type.startsWith('text') ? typeof field!=='string' :
      type.startsWith('mediaKind') ? !isMediaKind(field) : type.startsWith('role') ? !isRole(field) : !(field instanceof Uint8Array)) return false
  }
  return true
}

// The SQLite driver returns a union of all possible column types. Check the
// columns consumed by the caller before exposing their narrower types.
export function select<const S extends Schema>(db:DatabaseSync,sql:string,shape:S) {
  const statement=db.prepare(sql)
  function decode(value:Record<string,SQLOutputValue>):Row<S> {
    if(!valid(value,shape)) throw Error('Unexpected database row.')
    return value
  }
  return {
    get(...params:SQLInputValue[]) {
      const value=statement.get(...params)
      return value && decode(value)
    },
    one(...params:SQLInputValue[]) {
      const value=statement.get(...params)
      if(!value) throw Error('Missing database row.')
      return decode(value)
    },
    *iterate(...params:SQLInputValue[]) {for(const row of statement.iterate(...params)) yield decode(row)},
    all(...params:SQLInputValue[]) {return statement.all(...params).map(decode)}
  }
}
