import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,renameSync,rmSync,symlinkSync,truncateSync,unlinkSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import test,{type TestContext} from 'node:test'
import {checkRelease,manifestName,releaseManifest} from '../../server/admin/integrity.ts'

async function fixture(t:TestContext) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-integrity-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const root=join(dir,'runtime')
  const plugin='plugins/official/Example.js'
  mkdirSync(join(root,'plugins/official'),{recursive:true})
  writeFileSync(join(root,plugin),'export default 1')
  writeFileSync(join(root,'server.js'),'void 0')
  writeFileSync(join(root,'package.json'),'{}')
  const manifest=join(root,manifestName)
  const baseline=await releaseManifest(root,'1.0.0')
  writeFileSync(manifest,baseline)
  return {dir,root,plugin,manifest,baseline,check:()=>checkRelease(root,'1.0.0')}
}

test('the release inventory covers bundled plugins, ignores installed dependencies and reports bounded discrepancies',async t=>{
  const {root,plugin,baseline,check}=await fixture(t)
  assert.equal(await releaseManifest(root,'1.0.0'),baseline)
  mkdirSync(join(root,'node_modules','example'),{recursive:true})
  writeFileSync(join(root,'node_modules','example','index.js'),'third party')
  assert.equal((await check()).level,'ok')
  writeFileSync(join(root,plugin),'export default 2')
  unlinkSync(join(root,'server.js'))
  writeFileSync(join(root,'unrelated-note.txt'),'note')
  for(let n=0;n<20;n++) writeFileSync(join(root,'private-name-'+n+'.mjs'),'')
  const {level,detail}=await check()
  assert.equal(level,'issue')
  assert.match(detail,/Missing: 1\. Changed or unreadable: 1\. Unexpected executable files: 20\./)
  assert.ok(detail.length<300 && !detail.includes('private-name') && !detail.includes(root))
  if(process.platform!=='win32') {
    writeFileSync(join(root,'unknown-command'),'command',{mode:0o700})
    assert.match((await check()).detail,/Unexpected executable files: 21\./)
  }
})

test('the release check refuses links, including a linked manifest and directories with matching contents',async t=>{
  const {dir,root,manifest,check}=await fixture(t)
  renameSync(join(root,'plugins'),join(dir,'outside'))
  symlinkSync(join(dir,'outside'),join(root,'plugins'),'dir')
  symlinkSync(join(dir,'outside','official','Example.js'),join(root,'linked.js'))
  const result=await check()
  assert.equal(result.level,'issue')
  assert.match(result.detail,/Missing: 1\./)
  assert.match(result.detail,/Links or special files: 2\./)
  const saved=join(dir,'manifest-copy')
  renameSync(manifest,saved)
  symlinkSync(saved,manifest)
  assert.match((await check()).detail,/inventory is missing, unreadable or invalid/)
  symlinkSync(root,join(dir,'linked-root'),'dir')
  assert.equal((await checkRelease(join(dir,'linked-root')+'/','1.0.0')).level,'issue')
})

test('invalid or oversized inventories fail closed and changed files are size-checked before hashing',async t=>{
  const {root,manifest,check,baseline}=await fixture(t)
  truncateSync(join(root,'server.js'),128*1024*1024)
  assert.match((await check()).detail,/Changed or unreadable: 1\./)
  assert.equal((await checkRelease(root,'2.0.0')).level,'issue')
  for(const data of ['{',baseline.replace('package.json','../outside'),baseline.replace('server.js','package.json')]) {
    writeFileSync(manifest,data)
    assert.match((await check()).detail,/inventory is missing, unreadable or invalid/)
  }
  truncateSync(manifest,1024*1024)
  assert.equal((await check()).level,'issue')
  unlinkSync(manifest)
  assert.equal((await check()).level,'issue')
})
