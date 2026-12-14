import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {themes} from '../../server/extensions/installed.ts'
import {block} from '../../public/blocks/model.ts'
import type {EditorState} from '../../types/admin.ts'
import {port,publishSite} from '../helpers/http.ts'
import {officePaste} from '../helpers/office-paste.ts'

for(const theme of themes.Tailwind?['Forma','Tailwind']:['Forma']) test('paste Docs and Word lists and undo each paste on '+theme,async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-paste-'))
  const server=createCMS(dir,{starter:'blank',initialTheme:theme})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const {site,version}:EditorState=await (await fetch(origin+'/api/site')).json()
  site.pages[0].children=[block('paragraph',{text:'Original paragraph'})]
  const response=await publishSite(origin,{site,version})
  assert.equal(response.status,200,await response.text())
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage()
  page.setDefaultTimeout(6000)
  const canvas=page.locator('#canvas')
  const original=canvas.getByText('Original paragraph',{exact:true})
  for(const [source,html] of Object.entries(officePaste)) {
    await page.goto(origin+'/admin')
    await original.dblclick()
    await page.keyboard.press('ControlOrMeta+a')
    const handled=await original.evaluate((span,html)=>{
      const clipboardData=new DataTransfer()
      clipboardData.setData('text/plain','Plain bold italic\nOne\nTwo')
      clipboardData.setData('text/html',html)
      return !span.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}))
    },html)
    assert.ok(handled,source)
    await canvas.locator('ul li em').filter({hasText:'Two'}).waitFor()
    assert.deepEqual(await canvas.locator('strong').allTextContents(),['bold','One'],source)
    assert.deepEqual(await canvas.locator('em').allTextContents(),['italic','Two'],source)
    assert.deepEqual(await canvas.locator('ul li').allTextContents(),['One','Two'],source)
    await page.keyboard.press('ControlOrMeta+z')
    await original.waitFor()
    assert.equal(await canvas.locator('ul li').count(),0,source)
    await page.getByText('Saved',{exact:true}).waitFor()
  }
})
