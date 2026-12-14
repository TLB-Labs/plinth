import {createHmac,randomBytes} from 'node:crypto'
import {check,record} from '../input.ts'
import {select} from '../sqlite.ts'
import type {DB,Input,User} from '../types.ts'
import type {RetentionPolicy,RetentionReport,RetentionItem} from '../../types/retention.ts'

function parsePolicy(value:unknown):RetentionPolicy {
  check(record(value) && Object.keys(value).every(key=>['keepReleases','keepRecoveries','keepRevisions','responseDays'].includes(key)),
    'Invalid retention policy.')
  const read=(key:keyof RetentionPolicy)=>{
    const count=value[key]
    if(count===undefined) return
    check(typeof count==='number' && Number.isSafeInteger(count) && count>=(key==='keepRecoveries'?0:1) && (key!=='responseDays'||count<=36500),
      key==='keepRecoveries'?'Choose a whole number of recovery copies, zero or more.':'Choose positive whole numbers and at most 36,500 days.')
    return count
  }
  return {keepReleases:read('keepReleases'),keepRecoveries:read('keepRecoveries'),keepRevisions:read('keepRevisions'),responseDays:read('responseDays')}
}

const item={id:'number',created:'text',bytes:'number'} as const

function inspect(db:DB,policy:RetentionPolicy):RetentionReport {
  const table=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?")
  const forms=table.get('form_responses'),copies=table.get('draft_copies')
  const totals=(table:string,column:string)=>select(db,`SELECT count(*) AS count, coalesce(sum(${column}),0) AS bytes FROM ${table}`,
    {count:'number',bytes:'number'}).one()
  const storage={
    draft:totals('site','octet_length(draft)'),
    recoveries:copies?totals('draft_copies','octet_length(content)'):{count:0,bytes:0},
    releases:totals('releases','octet_length(content)'),
    revisions:totals("revisions WHERE pageId<>'@styles'",'octet_length(content)'),
    styles:totals("revisions WHERE pageId='@styles'",'octet_length(content)'),
    packages:totals('package_history','octet_length(content)'),
    responses:forms?totals('form_responses','octet_length(answers)'):{count:0,bytes:0},
    uploads:totals('media WHERE starter=0 AND trashed=0','size'),
    trash:totals('media WHERE starter=0 AND trashed=1','size')
  }
  const {allocated,reusable}=select(db,`SELECT page_size*page_count AS allocated, page_size*freelist_count AS reusable
    FROM pragma_page_size,pragma_page_count,pragma_freelist_count`,{allocated:'number',reusable:'number'}).one()
  const candidates:RetentionItem[]=[]
  if(policy.keepReleases) {
    const rows=select(db,'SELECT id,created,octet_length(content) AS bytes FROM releases ORDER BY id DESC LIMIT -1 OFFSET ?',item)
    for(const row of rows.iterate(policy.keepReleases)) candidates.push({kind:'release',...row})
  }
  if(copies && policy.keepRecoveries!==undefined) {
    const rows=select(db,'SELECT id,version,created,octet_length(content) AS bytes FROM draft_copies ORDER BY id DESC LIMIT -1 OFFSET ?',
      {...item,version:'number'})
    for(const row of rows.iterate(policy.keepRecoveries)) candidates.push({kind:'recovery',...row})
  }
  if(policy.keepRevisions) {
    const rows=select(db,`SELECT id,created,pageId,octet_length(content) AS bytes,
      CASE WHEN json_valid(content) THEN coalesce(nullif(trim(content->>'$.title'),''),content->>'$.slug') END AS title
      FROM revisions WHERE id IN (
        SELECT id FROM (SELECT id,row_number() OVER (PARTITION BY pageId ORDER BY id DESC) AS position
          FROM revisions WHERE pageId<>'@styles') WHERE position>?
      ) ORDER BY pageId,id DESC`,{...item,pageId:'text',title:'text?'})
    for(const row of rows.iterate(policy.keepRevisions)) candidates.push({kind:'revision',...row})
  }
  let cutoff:string|undefined
  if(policy.responseDays) {
    const date=new Date()
    date.setUTCHours(0,0,0,0)
    date.setUTCDate(date.getUTCDate()-policy.responseDays)
    cutoff=date.toISOString()
    if(forms) {
      const rows=select(db,'SELECT id,plugin,created,octet_length(answers) AS bytes FROM form_responses WHERE created<? ORDER BY id',
        {...item,plugin:'text'})
      for(const row of rows.iterate(cutoff)) candidates.push({kind:'response',...row})
    }
  }
  return {storage,allocated,reusable,candidates,cutoff}
}

export function createRetention(db:DB) {
  const secret=randomBytes(32)
  return (user:User,input:Input):RetentionReport=>{
    const policy=parsePolicy(input.policy)
    const apply=input.confirm!==undefined || input.stamp!==undefined
    if(apply) check(input.confirm===true && typeof input.stamp==='string','Confirm a preview before deleting records.',409)
    db.exec(apply?'BEGIN IMMEDIATE':'BEGIN')
    try {
      const report=inspect(db,policy)
      // Rebuild the reviewed list under the write lock. Never take deletion IDs from a client.
      const version=select(db,'SELECT version FROM site WHERE id=1',{version:'number'}).one().version
      const stamp=createHmac('sha256',secret)
        .update(JSON.stringify([user.id,version,policy,report.cutoff,report.storage,report.candidates])).digest('hex')
      if(!apply) {
        db.exec('COMMIT')
        return {...report,stamp}
      }
      check(input.stamp===stamp && report.candidates.length,'Storage or policy changed. Preview cleanup again.',409)
      for(const [kind,table] of [['release','releases'],['recovery','draft_copies'],['revision','revisions'],['response','form_responses']] as const) {
        const ids=report.candidates.filter(row=>row.kind===kind).map(row=>row.id)
        if(!ids.length) continue
        const {changes}=db.prepare(`DELETE FROM ${table} WHERE id IN (SELECT value FROM json_each(?))`).run(JSON.stringify(ids))
        check(changes===ids.length,'Storage changed. Preview cleanup again.',409)
      }
      const updated=inspect(db,{})
      db.exec('COMMIT')
      return {...updated,removed:report.candidates.length}
    } catch(error) {db.exec('ROLLBACK');throw error}
  }
}
