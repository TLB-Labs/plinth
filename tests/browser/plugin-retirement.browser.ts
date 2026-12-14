import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {serverPlugins} from '../../server/extensions/installed.ts'
import {block} from '../../public/blocks/model.ts'
import type {EditorState} from '../../types/admin.ts'
import {port,publishSite} from '../helpers/http.ts'

test('an administrator can review and cancel project retirement, migrate content and retain the live plugin and inbox',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-retirement-'))
  serverPlugins.Quote={formChoices:{Style:['PRIVATE_ANSWER']}}
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    delete serverPlugins.Quote
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const state=async():Promise<EditorState>=>(await fetch(origin+'/api/site')).json()
  async function save({site,version}:EditorState) {
    const result=await fetch(origin+'/api/draft',{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify({site,version,intent:'edit'})})
    assert.equal(result.status,200,await result.text())
  }
  const {site,version}=await state()
  site.plugins=['Quote']
  site.pluginSettings={Quote:{caption:'PRIVATE_SETTING'}}
  site.pages[0].children=[block('plugin-Quote',{text:'Original quotation'})]
  site.patterns=[{id:'studio',kind:'pattern',name:'Banner <img src=x>',children:[block('shortcode',{shortcode:'[quote text="PRIVATE_ATTRIBUTE"]'})]}]
  const publication=await publishSite(origin,{site,version})
  assert.equal(publication.status,200,await publication.text())
  const response=await fetch(origin+'/api/forms/Quote',{method:'POST',headers:{origin,'content-type':'application/json','x-plinth':'form'},
    body:JSON.stringify({Style:'PRIVATE_ANSWER'})})
  assert.equal(response.status,201,await response.text())
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:360,height:740}})
  page.setDefaultTimeout(5000)
  const errors:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.goto(origin+'/admin/plugins')
  const opener=page.getByRole('button',{name:'Review retirement of Quote'})
  const dialog=page.getByRole('dialog',{name:'Review retirement of Quote'})
  const confirm=dialog.getByLabel('Type Quote to confirm removal')
  const retire=dialog.getByRole('button',{name:'Retire from draft'})
  await opener.press('Enter')
  assert.equal(await page.getByRole('button',{name:/Review retirement of Plinth/}).count(),0)
  const details=await dialog.innerText()
  assert.match(details,/Replace the listed.*Draft · Active.*Saved settings · 1.*Home.*plugin-Quote.*Banner <img src=x>.*\[quote\].*Published site · Active.*1 inbox responses/s)
  assert.doesNotMatch(details,/PRIVATE_/)
  assert.equal(await dialog.locator('img').count(),0)
  assert.equal(await retire.count(),0)
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.keyboard.press('Escape')
  assert.ok(await opener.evaluate(el=>el===document.activeElement))
  const edit=await state()
  edit.site.pages[0].children=[block('paragraph',{text:'Original quotation in a paragraph'})]
  edit.site.patterns![0].children=[block('paragraph',{text:'Kept pattern'})]
  await save(edit)
  await page.reload()
  await opener.click()
  await confirm.fill('Quote')
  await dialog.getByRole('button',{name:'Cancel'}).click()
  assert.equal((await state()).version,edit.version+1)
  await opener.click()
  await confirm.fill('Quote')
  const concurrent=await state()
  concurrent.site.name='New change'
  await save(concurrent)
  await retire.click()
  await dialog.getByRole('alert').filter({hasText:/draft changed/}).waitFor()
  assert.deepEqual((await state()).site.plugins,['Quote'])
  await page.reload()
  await opener.click()
  await confirm.fill('Quote')
  await Promise.all([page.waitForEvent('load'),retire.press('Enter')])
  const retired=await state()
  assert.equal(retired.version,concurrent.version+2)
  assert.deepEqual(retired.site.plugins,[])
  assert.equal(retired.site.pluginSettings?.Quote,undefined)
  assert.equal(retired.site.name,'New change')
  assert.equal(retired.site.pages[0].children[0].text,'Original quotation in a paragraph')
  assert.equal(retired.site.patterns?.[0].children[0].text,'Kept pattern')
  assert.match(await (await fetch(origin+'/')).text(),/Original quotation/)
  assert.doesNotMatch(await (await fetch(origin+'/')).text(),/in a paragraph/)
  assert.match(await (await fetch(origin+'/api/form-inbox/Quote')).text(),/PRIVATE_ANSWER/)
  await opener.click()
  await dialog.getByText('The draft no longer uses this plugin.').waitFor()
  assert.equal(await retire.count(),0)
  assert.deepEqual(errors,[])
})
