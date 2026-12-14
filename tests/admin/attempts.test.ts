import assert from 'node:assert/strict'
import test from 'node:test'
import {sourceGroup} from '../../server/api/request-origin.ts'
import {attemptWindow,passwordSlot} from '../../server/admin/attempts.ts'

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

test('IPv6 source budgets group a /64 without grouping independent prefixes or IPv4 addresses',()=>{
  assert.equal(sourceGroup('2001:db8:1:2:abcd::12'),sourceGroup('2001:0db8:0001:0002::34'))
  assert.notEqual(sourceGroup('2001:db8:1:3::1'),sourceGroup('2001:db8:1:2::2'))
  assert.equal(sourceGroup('::ffff:192.0.2.1'),sourceGroup('192.0.2.1'))
  assert.notEqual(sourceGroup('192.0.2.1'),sourceGroup('192.0.2.2'))
})

test('protected targets keep some capacity for new sources while enforcing a hard target limit',()=>{
  const admit=attemptWindow(20,10,4)
  for(let n=0;n<16;n++) assert.ok(admit('page','page:'+n%2))
  assert.equal(admit('page','page:0'),undefined)
  for(let n=2;n<=5;n++) assert.ok(admit('page','page:'+n))
  assert.equal(admit('page','page:6'),undefined)
  assert.ok(admit('other','other:0'))
})

test('password checks keep four active, two per network, and give queued networks a turn',async()=>{
  const slots=await Promise.all(['2001:db8::1','2001:db8::2','192.0.2.1','192.0.2.2'].map(s=>passwordSlot(s)))
  const near=passwordSlot('2001:db8::3')
  await assert.rejects(passwordSlot('2001:db8::4'),{status:429})
  const far=passwordSlot('2001:db8:1::1')
  slots[2]()
  const next=await far
  slots[0]()
  const borrowed=await near
  next()
  borrowed()
  slots[1]()
  slots[3]()
})

test('waiting work expires, has a firm bound and leaves room for signed-in checks',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const slots=await Promise.all(['a','b','c','d'].map(s=>passwordSlot(s)))
  const waiting=Array.from({length:6},(_,i)=>passwordSlot('queue-'+i))
  await assert.rejects(passwordSlot('other'),{status:429})
  const account=passwordSlot('queue-0',true)
  waiting.push(passwordSlot('owner',true))
  await assert.rejects(passwordSlot('third',true),{status:429})
  const expired=Promise.all(waiting.map(task=>assert.rejects(task,{status:429})))
  t.mock.timers.tick(1000)
  await expired
  await assert.rejects(account,{status:429})
  const admitted=passwordSlot('other')
  for(const release of slots) release()
  const release=await admitted
  release()
})
