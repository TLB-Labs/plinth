import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import test from 'node:test'
import {createRetention} from '../../server/admin/retention.ts'
import {createDraftCopies} from '../../server/sqlite.ts'
import type {User} from '../../server/types.ts'

test('draft recovery cleanup keeps all by default and removes only copies from an approved current preview',t=>{
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec(`CREATE TABLE site(id INTEGER PRIMARY KEY,version INTEGER,draft TEXT);
    INSERT INTO site VALUES(1,9,'{"title":"Current draft"}');
    CREATE TABLE releases(id INTEGER PRIMARY KEY,created TEXT,content TEXT);
    INSERT INTO releases VALUES(1,'2026-05-05','{"title":"Live"}');
    CREATE TABLE revisions(id INTEGER PRIMARY KEY,pageId TEXT,created TEXT,content TEXT);
    CREATE TABLE package_history(content TEXT);
    CREATE TABLE media(starter INTEGER,trashed INTEGER,size INTEGER)`)
  const retention=createRetention(db)
  const admin:User={id:'admin',name:'Site owner',role:'administrator'}
  const all={keepRecoveries:0}
  assert.deepEqual(retention(admin,{policy:all}).storage.recoveries,{count:0,bytes:0})
  db.exec(createDraftCopies)
  const add=db.prepare('INSERT INTO draft_copies(version,created,actor,source,content) VALUES(?,?,?,?,?)')
  const content='{"title":"Private café"}',bytes=Buffer.byteLength(content)
  const created='2026-05-06T12:00:00.000Z'
  add.run(2,created,'private-actor','release',content)
  add.run(5,created,'private-actor','import',content)
  const empty=retention(admin,{policy:{}})
  assert.deepEqual({...empty.storage.recoveries},{count:2,bytes:2*bytes})
  assert.deepEqual(empty.candidates,[])
  for(const keepRecoveries of [-1,1.5,'0',null,false,Number.MAX_SAFE_INTEGER+1]) {
    assert.throws(()=>retention(admin,{policy:{keepRecoveries}}),{status:400})
  }
  const policy={keepRecoveries:1}
  const first=retention(admin,{policy})
  assert.deepEqual(first.candidates,[{kind:'recovery',id:1,version:2,created,bytes}])
  assert.doesNotMatch(JSON.stringify(first),/private|café|import/i)
  const approval={policy,stamp:first.stamp,confirm:true}
  assert.throws(()=>retention(admin,{policy,stamp:first.stamp}),{status:409})
  assert.throws(()=>retention(admin,{...approval,policy:all}),{status:409})
  assert.throws(()=>retention({...admin,id:'someone-else'},approval),{status:409})
  add.run(7,created,'private-actor','recovery',content)
  assert.throws(()=>retention(admin,approval),{status:409})
  const next=retention(admin,{policy})
  assert.deepEqual(next.candidates.map(item=>item.id),[2,1])
  assert.equal(retention(admin,{policy,stamp:next.stamp,confirm:true}).removed,2)
  const last=retention(admin,{policy:all})
  assert.deepEqual(last.candidates,[{kind:'recovery',id:3,version:7,created,bytes}])
  assert.throws(()=>retention(admin,{policy:all,confirm:true}),{status:409})
  const result=retention(admin,{policy:all,stamp:last.stamp,confirm:true})
  assert.equal(result.removed,1)
  assert.deepEqual({...result.storage.recoveries},{count:0,bytes:0})
  assert.equal(db.prepare('SELECT draft FROM site').get()?.draft,'{"title":"Current draft"}')
  assert.equal(db.prepare('SELECT content FROM releases').get()?.content,'{"title":"Live"}')
})
