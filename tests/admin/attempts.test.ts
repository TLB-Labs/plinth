import assert from 'node:assert/strict'
import test from 'node:test'
import {attemptWindow} from '../../server/admin/attempts.ts'

test('account and address limits stay independent across actions and expire on a rolling minute',t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.now()})
  const passwords=attemptWindow(),codes=attemptWindow()
  const first=passwords('owner','first')
  assert.ok(first)
  t.mock.timers.setTime(Date.now()+1)
  for(let i=1;i<6;i++) assert.ok(passwords('owner','first'))
  assert.equal(passwords('owner','other'),undefined)
  assert.ok(codes('owner','first'))
  first()
  assert.ok(passwords('owner','other'))
  for(let i=0;i<25;i++) assert.ok(passwords('reader-'+i,'first'))
  assert.equal(passwords('editor','first'),undefined)
  assert.ok(passwords('editor','other'))
  t.mock.timers.setTime(Date.now()+59999)
  assert.equal(passwords('editor','first'),undefined)
  t.mock.timers.setTime(Date.now()+1)
  assert.ok(passwords('editor','first'))
  assert.ok(passwords('owner','first'))
})

test('pressure from distinct visitors does not close the whole window',()=>{
  const attempts=attemptWindow()
  for(let i=0;i<4100;i++) assert.ok(attempts('fixture-'+i,'visitor-'+i))
  assert.ok(attempts('owner','other'))
})
