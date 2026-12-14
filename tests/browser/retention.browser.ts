import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {port} from '../helpers/http.ts'
import type {Site} from '../../types/content.ts'

test('Tools previews without deleting, cancels changed choices and cleans only approved history',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-retention-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const {site}:{site:Site}=await (await fetch(origin+'/api/site')).json()
  async function publish(version:number) {
    site.pages[0].title='Edition '+(version+1)
    const response=await fetch(origin+'/api/publish',{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify({site,version})})
    assert.equal(response.status,200,await response.text())
  }
  await publish(0)
  await publish(1)
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:1280,height:850}})
  page.setDefaultTimeout(6000)
  await page.goto(origin+'/admin/tools#retention')
  const tool=page.getByRole('region',{name:'Storage and retention'})
  const inspect=tool.getByRole('button',{name:'Preview cleanup'})
  const remove=tool.getByRole('button',{name:'Delete listed records'})
  const release=tool.getByLabel('Releases to keep')
  await tool.waitFor()
  await page.waitForFunction(()=>document.querySelector('#retention')!.getBoundingClientRect().top<innerHeight)
  await inspect.click()
  await tool.getByText('No records selected for deletion.').waitFor()
  assert.equal(await remove.count(),0)
  await release.fill('1')
  await inspect.click()
  await tool.getByText(/Review 1 record ·/).waitFor()
  await tool.getByText('Release #1',{exact:true}).waitFor()
  assert.equal(await remove.isDisabled(),true)
  assert.equal(await tool.getByRole('listitem').count(),1)
  await tool.getByRole('checkbox').check()
  await release.fill('2')
  assert.equal(await remove.count(),0)
  await release.fill('1')
  await inspect.click()
  await tool.getByRole('checkbox').check()
  await publish(2)
  await remove.click()
  await tool.getByText(/preview cleanup again/i).waitFor()
  assert.equal(await remove.count(),0)
  await inspect.click()
  await remove.waitFor()
  assert.equal(await tool.getByRole('listitem').count(),2)
  await page.setViewportSize({width:360,height:800})
  assert.ok(await tool.evaluate(element=>element.scrollWidth<=element.clientWidth+1))
  await tool.getByRole('checkbox').check()
  await remove.click()
  await tool.getByText(/Deleted 2 records/).waitFor()
  assert.equal(await release.inputValue(),'')
  assert.match(await (await fetch(origin+'/')).text(),/Edition 3/)
  await release.fill('1')
  await inspect.click()
  await tool.getByText('No records selected for deletion.').waitFor()
})
