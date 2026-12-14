import {DatabaseSync, type SQLInputValue, type SQLOutputValue} from 'node:sqlite'
import {closeSync, openSync, statSync} from 'node:fs'
import {check,record} from './input.ts'
import type {Role,MediaKind} from '../types/admin.ts'

export const createDraftCopies=`CREATE TABLE draft_copies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,version INTEGER NOT NULL,created TEXT NOT NULL,
  actor TEXT NOT NULL,source TEXT NOT NULL CHECK(source IN ('release','import','recovery')),content TEXT NOT NULL)`

// Append migrations in order. The array position plus one is the on-disk version.
const migrations = [
  (db:DatabaseSync)=>{
    // v0.2.0 and v0.2.1 have no version marker. Children have no network registry.
    if (db.prepare('SELECT 1 FROM sqlite_schema LIMIT 1').get()) {
      const table=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?")
      // A hosted startup can stop after account setup, before the site exists.
      check(['accounts','recovery_secret','application_passwords','sessions'].every(name=>table.get(name)),
        'Unrecognized Plinth database. Check PLINTH_DATA or restore a matching backup.',503)
      if (table.get('network_sites') && !db.prepare("SELECT 1 FROM pragma_table_info('network_sites') WHERE name='mediaPolicy'").get()) {
        db.exec('ALTER TABLE network_sites ADD COLUMN mediaPolicy TEXT')
      }
    }
    db.exec('CREATE TABLE IF NOT EXISTS plugin_requirements (plugin TEXT PRIMARY KEY, draft INTEGER NOT NULL, publication INTEGER NOT NULL)')
  },
  (db:DatabaseSync)=>{
    db.exec(createDraftCopies)
  }
]

function databaseVersion(db:DatabaseSync) {
  const version=select(db,'PRAGMA user_version',{user_version:'number'}).one().user_version
  check(version>=0 && version<=migrations.length,
    'Unsupported Plinth database schema '+version+'. Use a compatible Plinth release or restore a matching pre-upgrade backup.',503)
  return version
}

export function migrateDatabase(db:DatabaseSync) {
  if (databaseVersion(db)===migrations.length) return
  db.exec('BEGIN IMMEDIATE')
  try {
    for (let version=databaseVersion(db);version<migrations.length;version++) {
      migrations[version](db)
      db.exec('PRAGMA user_version='+(version+1))
    }
    db.exec('COMMIT')
  } catch (error) { db.exec('ROLLBACK'); throw error }
}

export function openDatabase(path:string,mode:'startup'|'read'|'write'='startup') {
  if (mode==='startup') {
    // SQLite derives journal permissions from the database. Reserve it privately before its first write.
    try { closeSync(openSync(path,'wx',0o600)) }
    catch (error) { if (!record(error) || error.code!=='EEXIST') throw error }
  }
  // After an interrupted shutdown even closing a writable reader can checkpoint the WAL.
  if (mode!=='read' && statSync(path+'-wal',{throwIfNoEntry:false})?.size) {
    const reader=new DatabaseSync(path,{readOnly:true})
    try { databaseVersion(reader) } finally { reader.close() }
  }
  const db=new DatabaseSync(path,{readOnly:mode==='read'})
  try {
    if (mode==='startup') migrateDatabase(db)
    else databaseVersion(db)
    return db
  } catch (error) { db.close(); throw error }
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
