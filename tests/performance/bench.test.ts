import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

test('a failed benchmark client leaves no temporary site behind',t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-bench-failure-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const script=fileURLToPath(new URL('../../scripts/bench.ts',import.meta.url))
  // Fail the forked client after the parent has created and opened its temporary site.
  const fail='if(process.send) process.once("message",()=>process.exit(9))'
  const {status,stderr}=spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(fail),script,'2'],{
    encoding:'utf8',env:{...process.env,TMPDIR:dir,TEMP:dir,TMP:dir}
  })
  assert.equal(status,1,stderr)
  assert.match(stderr,/Benchmark client failed with 9/)
  assert.deepEqual(readdirSync(dir),[])
})

test('the benchmark verifies compressed, conditional and concurrent reads on a disposable site',t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-bench-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const script=fileURLToPath(new URL('../../scripts/bench.ts',import.meta.url))
  const {status,stdout,stderr}=spawnSync(process.execPath,[script,'12'],{
    encoding:'utf8',env:{...process.env,TMPDIR:dir,TEMP:dir,TMP:dir,PLINTH_DATA:join(dir,'unused'),PLINTH_PASSWORD:'benchmark'}
  })
  assert.equal(status,0,stdout+stderr)
  assert.deepEqual(readdirSync(dir),[])
  assert.match(stdout,/one-entry draft in .* with 12 posts/)
  assert.match(stdout,/Home HTML on 10 connections, 5000 requests/)
  assert.match(stdout,/Mixed reads on 10 connections, 1000 requests/)
  const mixed=stdout.match(/(\d+) KiB bodies, 200 HTTP 304/)
  assert.ok(mixed,stdout)
  // The fixture normally transfers about 2.5 MiB. Allow for content and codec changes.
  assert.ok(Number(mixed[1])<6*1024,'Mixed response bodies reached 6 MiB. Check the HTML, assets and response compression.')
  assert.match(stdout,/Reads started during one-entry publish on 10 connections, [1-9]\d* requests/)
  assert.match(stdout,/Server memory after full publish .*peak RSS \d+\.\d+/)
  assert.match(stdout,/Server memory after reads .*peak RSS \d+\.\d+/)
})
