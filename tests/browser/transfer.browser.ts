import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {port} from '../helpers/http.ts'

test('Tools downloads a native draft and requires a fresh, confirmed preview for replacement',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-transfer-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage()
  page.setDefaultTimeout(6000)
  await page.goto('http://127.0.0.1:'+port(server)+'/admin/tools')
  const tool=page.locator('#transfer')
  const link=tool.getByRole('link',{name:'Download JSON'})
  const [download]=await Promise.all([page.waitForEvent('download'),link.click()])
  assert.equal(download.suggestedFilename(),'plinth-draft.json')
  assert.doesNotMatch(await tool.innerText(),/WordPress|WXR|Download XML/)
  const mode=tool.getByRole('combobox')
  await tool.locator('input[type=file]').setInputFiles(await download.path())
  const replace=tool.getByRole('button',{name:'Replace draft'})
  const preview=tool.getByRole('button',{name:'Preview import'})
  await mode.selectOption('replace')
  await preview.click()
  await replace.waitFor()
  assert.equal(await replace.isDisabled(),true)
  await mode.selectOption('merge')
  assert.equal(await replace.count(),0)
  await preview.click()
  await tool.getByText('No changes to import.').waitFor()
  await mode.selectOption('replace')
  await preview.click()
  await tool.getByRole('checkbox').check()
  await replace.click()
  await tool.getByText(/Saved the draft .*published site is unchanged/).waitFor()
  assert.equal(await replace.count(),0)
})
