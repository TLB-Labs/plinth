import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import type {EditorState} from '../../types/admin.ts'
import {createCMS} from '../../server.ts'
import {port} from '../helpers/http.ts'

test('Privacy keeps consent optional, validates categories and services and saves only the edited draft',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-consent-editor-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage()
  page.setDefaultTimeout(6000)
  const errors:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.route('**/*',route=>{
    if(route.request().url().startsWith(origin+'/')) return route.continue()
    errors.push('Unexpected external request')
    return route.abort()
  })
  const state=async():Promise<EditorState>=>(await fetch(origin+'/api/site')).json()
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  const save=async()=>{
    const response=page.waitForResponse(origin+'/api/draft')
    const reload=page.waitForResponse(origin+'/api/site')
    await button('Save changes').click()
    assert.ok((await response).ok())
    await reload
    await page.getByText('Settings saved to draft').waitFor()
  }
  await page.goto(origin+'/admin/settings#privacy')
  const mode=page.getByRole('combobox',{name:'Consent mode'})
  assert.equal(await mode.inputValue(),'off')
  await page.getByLabel('Count views of public pages').check()
  await save()
  assert.equal((await state()).site.settings?.consent,undefined)
  await mode.selectOption('advanced')
  await page.getByText(/Requests can reach Google/).waitFor()
  const container=page.getByLabel('GTM container ID')
  assert.ok(await container.evaluate(el=>el.matches(':required:invalid')))
  await container.fill('<script>')
  assert.ok(await container.evaluate(el=>el.matches(':invalid')))
  await container.fill('')
  await mode.selectOption('basic')
  assert.ok(await container.evaluate(el=>el.matches(':valid')))
  const categories=page.locator('[data-consent-category]')
  assert.equal(await categories.count(),2)
  await categories.first().locator('summary').press('Enter')
  assert.ok(await categories.first().getByLabel('Consent key').evaluate(el=>el.matches(':read-only')))
  assert.equal(await categories.first().getByText('Remove category').count(),0)
  const template=page.getByLabel('Category template')
  await template.selectOption('ad_user_data')
  await button('Add category').click()
  assert.equal(await categories.last().getByLabel('Consent key').inputValue(),'ad_user_data')
  await categories.last().getByText('Remove category').click()
  await button('Add category').press('Enter')
  const custom=categories.nth(2)
  const name=custom.getByLabel('Category name')
  assert.ok(await name.evaluate(el=>el===document.activeElement))
  await name.fill('Product tours')
  const key=custom.getByLabel('Consent key')
  assert.equal(await key.inputValue(),'product_tours')
  for(const invalid of ['analytics_storage','necessary','constructor','prototype','Not-valid']) {
    await key.fill(invalid)
    assert.ok(await key.evaluate(el=>el.matches(':invalid')))
  }
  await custom.locator('summary').first().press('Enter')
  await button('Save changes').click()
  assert.ok(await key.isVisible())
  assert.equal((await state()).site.settings?.consent,undefined)
  await key.fill('tour_settings')
  await custom.getByLabel('Category description').fill('Show a tour of the editor.')
  await custom.getByRole('button',{name:'Add service'}).click()
  const service=custom.locator('[data-consent-service]')
  await service.getByLabel('Service name').fill('<strong>Sample tour</strong>')
  await service.getByLabel('Purpose, provider and data used').fill('Example provider uses the last step to resume the tour.')
  await service.getByLabel('Cookies or other storage').fill('tour_step')
  await service.getByLabel('Retention period').fill('One week')
  const policy=service.getByLabel('Privacy URL')
  for(const invalid of ['http://example.test','https://user:secret@example.test','https://example.test/invalid path','https://@example.test','javascript:alert(1)']) {
    await policy.fill(invalid)
    assert.ok(await policy.evaluate(el=>el.matches(':invalid')))
  }
  await policy.fill('https://example.test/privacy')
  await mode.selectOption('advanced')
  await container.fill('GTM-ABCDE12')
  await page.getByLabel('Ask everyone again on the next publication').check()
  await page.setViewportSize({width:375,height:812})
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375)
  await save()
  const snapshot=await state()
  assert.equal(snapshot.hasRelease,false)
  assert.equal(snapshot.site.settings?.pageCounts,true)
  const result=snapshot.site.settings?.consent
  assert.equal(result?.mode,'advanced')
  assert.equal(result?.container,'GTM-ABCDE12')
  assert.match(result?.revision||'',/^[a-f0-9-]{36}$/)
  assert.deepEqual(result?.categories[2],{label:'Product tours',key:'tour_settings',description:'Show a tour of the editor.',
    services:[{name:'<strong>Sample tour</strong>',purpose:'Example provider uses the last step to resume the tour.',
      storage:'tour_step',retention:'One week',url:'https://example.test/privacy'}]})
  await custom.locator('summary').first().click()
  assert.equal(await service.locator('summary strong').textContent(),'<strong>Sample tour</strong>')
  assert.equal(await service.locator('summary strong strong').count(),0)
  await custom.getByRole('button',{name:'Remove category'}).click()
  await page.getByRole('dialog').getByRole('button',{name:'Cancel'}).click()
  await service.locator('summary').press('Enter')
  await service.getByRole('button',{name:'Remove service'}).click()
  await mode.selectOption('off')
  await save()
  const off=(await state()).site.settings?.consent
  assert.equal(off?.mode,'off')
  assert.deepEqual(off?.categories[2].services,[])
  assert.equal(off?.revision,result?.revision)
  assert.deepEqual(errors,[])
})
