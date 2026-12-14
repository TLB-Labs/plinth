import type {DB,Publication} from '../types.ts'
import type {PageCounts} from '../../types/admin.ts'
import {select} from '../sqlite.ts'

const dayMs=86400000
const dayNumber=()=>Math.floor(Date.now()/dayMs)
const iso=(day:number)=>new Date(day*dayMs).toISOString().slice(0,10)

// Only published HTML paths reach this buffer. No request or visitor data is retained.
export function createPageCounts(db:DB) {
  let stored=!!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='page_counts'").get()
  let day=dayNumber()
  const pending=new Map<string,number>()
  let batch:NodeJS.Timeout|undefined,expiry:NodeJS.Timeout|undefined

  function expire() {
    clearTimeout(expiry)
    if(!stored) return
    const today=dayNumber()
    const cutoff=iso(today-29)
    if(db.prepare('SELECT 1 FROM page_counts WHERE day<? LIMIT 1').get(cutoff)) {
      db.prepare('DELETE FROM page_counts WHERE day<?').run(cutoff)
    }
    if(db.prepare('SELECT 1 FROM page_counts LIMIT 1').get()) {
      expiry=setTimeout(maintain,Math.max(1,(today+1)*dayMs-Date.now())).unref()
    }
  }
  function flush() {
    clearTimeout(batch)
    batch=undefined
    if(!pending.size) return
    if(!stored) {
      db.exec('CREATE TABLE page_counts(day TEXT NOT NULL,path TEXT NOT NULL,views INTEGER NOT NULL,PRIMARY KEY(day,path)) WITHOUT ROWID')
      stored=true
    }
    const save=db.prepare('INSERT INTO page_counts VALUES(?,?,?) ON CONFLICT(day,path) DO UPDATE SET views=views+excluded.views')
    const date=iso(day)
    db.exec('BEGIN')
    try {
      for(const [path,views] of pending) save.run(date,path,views)
      db.exec('COMMIT')
    } catch(error) {db.exec('ROLLBACK');throw error}
    pending.clear()
  }
  function maintain() {
    try {
      flush()
      expire()
    } catch {
      // Statistics failures must never interrupt a visitor response or grow the buffer.
      console.error('Could not save or expire page counts.')
      clearTimeout(expiry)
      expiry=setTimeout(maintain,60000).unref()
    }
  }
  function add(path:string) {
    const today=dayNumber()
    if(day!==today || pending.size>=512 && !pending.has(path)) {
      maintain()
      if(pending.size) return
      day=today
    }
    pending.set(path,(pending.get(path)??0)+1)
    batch??=setTimeout(maintain,15000).unref()
  }
  function report(live:Publication|null,clear=false):PageCounts {
    if(clear) {
      if(stored) db.exec('DELETE FROM page_counts')
      clearTimeout(batch)
      batch=undefined
      pending.clear()
    }
    flush()
    expire()
    const today=dayNumber()
    const totals=new Map<string,number>()
    const paths:PageCounts['paths']=[]
    if(stored) {
      const daily=select(db,'SELECT day,sum(views) AS views FROM page_counts GROUP BY day',{day:'text',views:'number'})
      for(const row of daily.iterate()) totals.set(row.day,row.views)
      const top=select(db,'SELECT path,sum(views) AS views FROM page_counts GROUP BY path ORDER BY views DESC,path',{path:'text',views:'number'})
      for(const row of top.iterate()) {
        if(live?.files.get(row.path)?.type.startsWith('text/html')) paths.push(row)
        if(paths.length===10) break
      }
    }
    const days=Array.from({length:30},(_,i)=>{
      const day=iso(today-29+i)
      return {day,views:totals.get(day)??0}
    })
    return {enabled:live?.site.settings?.pageCounts===true,days,paths}
  }
  expire()
  return {add,report,close(){if(pending.size) maintain();clearTimeout(batch);clearTimeout(expiry)}}
}
