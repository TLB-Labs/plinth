import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {port} from '../helpers/http.ts'

test('Privacy shows live counts, an accessible daily table, a narrow report and a confirmed reset',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-page-counts-'))
  const server=createCMS(dir)
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage()
  page.setDefaultTimeout(6500)
  const errors:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  const privacy=origin+'/admin/settings#privacy'
  await page.goto(privacy)
  const enabled=page.getByRole('checkbox',{name:'Count views of public pages'})
  assert.equal(await enabled.isChecked(),false)
  await enabled.check()
  await button('Save changes').click()
  await page.getByText('Settings saved to draft').waitFor()
  await page.getByText('Counting off',{exact:true}).waitFor()
  assert.ok(await enabled.isChecked())
  await page.getByRole('link',{name:'Dashboard',exact:true}).click()
  await button('Publish site').click()
  const dialog=page.getByRole('dialog')
  await dialog.getByRole('button',{name:'Publish site'}).click()
  await page.getByText('Site published',{exact:true}).waitFor()
  await page.goto(privacy)
  await page.getByText('Counting on',{exact:true}).waitFor()
  const visitor=await browser.newPage()
  await visitor.goto(origin+'/')
  await visitor.goto(origin+'/projects?campaign=ignored')
  await button('Refresh counts').click()
  const paths=page.getByRole('table',{name:'Top public paths · Last 30 days'})
  await paths.getByText('/projects',{exact:true}).waitFor()
  assert.equal(await paths.getByRole('row').count(),3)
  const report=page.locator('[data-page-counts]')
  assert.doesNotMatch(await report.innerText(),/campaign|ignored/)
  await page.setViewportSize({width:375,height:812})
  await report.scrollIntoViewIfNeeded()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375)
  const dates=page.getByText('Daily views (UTC)')
  await dates.press('Enter')
  const daily=report.locator('details table')
  assert.equal(await daily.getByRole('row').count(),31)
  assert.equal(await daily.getByRole('cell').first().innerText(),'2')
  await dates.press('Enter')
  await button('Clear counts').click()
  await dialog.getByRole('button',{name:'Cancel'}).click()
  assert.ok(await paths.isVisible())
  await button('Clear counts').click()
  await dialog.getByRole('button',{name:'Clear counts'}).click()
  await page.getByText('Page counts cleared',{exact:true}).waitFor()
  await page.getByText('No views recorded in the last 30 days.').waitFor()
  assert.ok(await enabled.isChecked())
  assert.deepEqual(errors,[])
})
