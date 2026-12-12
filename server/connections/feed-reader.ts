import type {DB,Site,Input,User} from '../types.ts'
import type {FeedSource} from '../../types/content.ts'
import {select,type Row} from '../sqlite.ts'
import {message} from '../input.ts'
import {randomUUID} from 'node:crypto'
import {can,requirePermission} from '../admin/accounts.ts'
import {check} from '../content/content-store.ts'
import {walkBlocks} from '../../public/site/content.ts'
import {readFeed,fetchFeed,sourceURL} from './remote-feed.ts'

const columns={id:'text',url:'text?',data:'text',checked:'number',actor:'text?',failed:'number'} as const
const period=12*60*60*1000
export function createFeedReader(db:DB,accounts:{byId:(id:string)=>User|null|undefined},
  currentStore:()=>{published:()=>{site:Site}|null|undefined;refresh:()=>void},safeMode=false) {
  db.exec(`CREATE TABLE IF NOT EXISTS feed_sources(
    id TEXT PRIMARY KEY, url TEXT UNIQUE, data TEXT NOT NULL, checked INTEGER NOT NULL,
    actor TEXT, failed INTEGER NOT NULL DEFAULT 0)`)
  const all=select(db,'SELECT * FROM feed_sources ORDER BY checked DESC, id',columns)
  const byId=select(db,'SELECT * FROM feed_sources WHERE id=?',columns)
  const change=db.prepare('UPDATE feed_sources SET data=?,checked=?,failed=? WHERE id=?')
  const toggle=db.prepare('UPDATE feed_sources SET actor=? WHERE id=?')
  const due=select(db,'SELECT id,checked FROM feed_sources WHERE actor IS NOT NULL ORDER BY checked LIMIT 1',{id:'text',checked:'number'})
  // The feed cache is needed during the initial site compilation. Query the
  // content tables only once the store has finished creating them.
  function onSite(id:string) {
    const site=currentStore().published()?.site
    if(!site) return false
    return [...site.pages,...(site.templates||[]).filter(t=>t.enabled)].some(tree=>{
      let found=false
      walkBlocks(tree,b=>{if(b.type==='rss-reader' && !b.hidden && b.feedId===id) found=true})
      return found
    })
  }
  const stored=(id:string)=>select(db,'SELECT instr(content,?) AS used FROM releases ORDER BY id DESC LIMIT 1',{used:'number'}).get(id)?.used
  const inUse=(id:string)=>stored(id) || select(db,'SELECT instr(draft,?) AS used FROM site WHERE id=1',{used:'number'}).one(id).used
  let list:FeedSource[]|null=null,timer:NodeJS.Timeout|undefined,closed=false
  function sources() {
    list??=all.all().map(r=>({id:r.id,url:r.url,checked:r.checked,automatic:!!r.actor,failed:!!r.failed,...(JSON.parse(r.data) as ReturnType<typeof readFeed>)}))
    return list
  }
  function schedule() {
    clearTimeout(timer)
    if(safeMode || closed) return
    const row=due.get()
    if(row) timer=setTimeout(()=>poll(row.id),Math.max(1,Math.min(period,row.checked+period-Date.now()))).unref()
  }
  function save(row:Row<typeof columns>,result:ReturnType<typeof readFeed>|null) {
    const data=result?JSON.stringify(result):row.data
    change.run(data,Date.now(),Number(!result),row.id)
    list=null
    if(data!==row.data && stored(row.id)) currentStore().refresh()
  }
  function authorized(id:string) {
    const actor=accounts.byId(id)
    return actor?.id===id && can(actor,'admin')
  }
  async function poll(id:string) {
    try {
      const row=byId.get(id)
      if(!row?.actor || row.checked+period>Date.now()) return
      if(!authorized(row.actor)) {
        toggle.run(null,id)
        list=null
        return
      }
      // Draft-only feeds never send background requests.
      if(!onSite(id)) {
        change.run(row.data,Date.now(),row.failed,id)
        list=null
        return
      }
      const result=await fetchFeed(row.url).catch(()=>null)
      if(closed) return
      const current=byId.get(id)
      if(current?.actor===row.actor && current.checked===row.checked && authorized(row.actor) && onSite(id)) save(row,result)
    } catch(error) {
      if(!closed) console.error('Feed refresh failed',message(error))
    } finally {schedule()}
  }
  async function handle(input:Input,who:()=>User|null|undefined) {
    const user=who()
    requirePermission(user,'admin')
    const confirm=()=>{
      const active=who()
      check(!closed && active?.id===user.id && can(active,'admin'),'Sign in again to manage feeds.',403)
    }
    const {id,action}=input
    if(action==='add') {
      check((typeof input.xml==='string') !== (typeof input.url==='string'),'Choose a URL or an XML file.')
      const url=input.url===undefined?null:sourceURL(input.url)
      if(url) {
        check(!safeMode,'Remote feeds are paused in safe mode.',409)
        check(!db.prepare('SELECT 1 FROM feed_sources WHERE url=?').get(url),'This feed is already available.',409)
      }
      const result=url?await fetchFeed(url):readFeed(input.xml)
      confirm()
      check(sources().length<24,'Remove an unused feed first. The library holds 24 feeds.',409)
      const key=randomUUID()
      const {changes}=db.prepare('INSERT OR IGNORE INTO feed_sources(id,url,data,checked,actor) VALUES(?,?,?,?,?)')
        .run(key,url,JSON.stringify(result),Date.now(),url && input.automatic===true?user.id:null)
      check(changes,'This feed is already available.',409)
      list=null
      schedule()
      return {id:key,sources:sources()}
    }
    const row=typeof id==='string' && byId.get(id)
    check(typeof id==='string' && row,'Choose an existing feed.',404)
    if(action==='remove') {
      check(!inUse(id),'Remove this feed from the draft and published site first.',409)
      db.prepare('DELETE FROM feed_sources WHERE id=?').run(id)
    } else if(action==='automatic') {
      check(row.url && typeof input.enabled==='boolean' && (!safeMode || !input.enabled),'Choose a remote feed outside safe mode.')
      toggle.run(input.enabled?user.id:null,id)
    } else {
      check(action==='refresh' && row.url && !safeMode,'Choose a remote feed outside safe mode.')
      let result
      try {result=await fetchFeed(row.url)}
      catch(error) {
        confirm()
        if(byId.get(id)?.checked===row.checked) save(row,null)
        throw error
      }
      confirm()
      check(byId.get(id)?.checked===row.checked,'The feed changed. Open it again.',409)
      save(row,result)
    }
    list=null
    schedule()
    return {sources:sources()}
  }
  schedule()
  return {sources,handle,close(){closed=true;clearTimeout(timer)}}
}
