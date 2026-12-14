import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {newLayout} from '../../public/design/layouts.ts'
import {port,publishSite} from '../helpers/http.ts'
import type {EditorState} from '../../types/admin.ts'

test('release comparisons show the impact on the saved draft and stop after another edit',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-compare-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const state=async():Promise<EditorState>=>(await fetch(origin+'/api/site')).json()
  async function change(action:string,title:string,extra=false) {
    const {site,version}=await state()
    site.pages[0].title=title
    if(extra) site.pages.push({type:'post',id:'notes',title:'Working copy',slug:'notes',children:[],draft:true})
    const response=action==='publish'?await publishSite(origin,{site,version}):
      await fetch(origin+'/api/'+action,{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify({site,version,intent:'edit'})})
    assert.equal(response.status,200,await response.text())
  }
  await change('publish','First')
  await change('publish','Second')
  await change('draft','Latest edits',true)
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.setDefaultTimeout(6000)
  await page.goto(origin+'/admin')
  await page.getByRole('button',{name:'History',exact:true}).click()
  await page.getByRole('button',{name:'Browse all releases'}).click()
  const dialog=page.getByRole('dialog',{name:'Site release history'})
  await dialog.getByText(/removed: 1 · overwritten: 1 · affected entries with unpublished work: 2/).waitFor()
  await dialog.getByLabel('Compare with').selectOption('1')
  await dialog.getByText(/Version 2 → Version 1/).waitFor()
  assert.match(await dialog.innerText(),/removed: 1 · overwritten: 1 · affected entries with unpublished work: 2/)
  await change('draft','Another editor')
  await dialog.getByLabel('Compare with').selectOption('')
  await dialog.getByText(/draft changed/).waitFor()
  assert.ok(await dialog.getByRole('button',{name:'Restore version 2'}).isDisabled())
  assert.equal((await state()).site.pages[0].title,'Another editor')
})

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
  const origin='http://127.0.0.1:'+port(server)
  async function change(packageVersion:string) {
    const {site,version}:EditorState=await (await fetch(origin+'/api/site')).json()
    site.settings={...site.settings,tagline:'Draft '+packageVersion}
    site.packages=[{kind:'theme',id:'Archive',title:'Archive',version:packageVersion,styles:{paper:'#ffffff',ink:'#111111',accent:'#255698',heading:'Georgia',body:'Inter',buttonRadius:2}}]
    if(!site.templates?.length) site.templates=[newLayout(site,'not-found','Lost <img src=x>')]
    else site.templates[0].title='New title'
    const result=await fetch(origin+'/api/draft',{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify({site,version,intent:'edit'})})
    assert.equal(result.status,200,await result.text())
  }
  await change('1.0.0')
  await page.goto(origin+'/admin/tools')
  const tool=page.locator('#transfer')
  const link=tool.getByRole('link',{name:'Download JSON'})
  const [download]=await Promise.all([page.waitForEvent('download'),link.click()])
  assert.equal(download.suggestedFilename(),'plinth-draft.json')
  await change('2.0.0')
  assert.doesNotMatch(await tool.innerText(),/WordPress|WXR|Download XML/)
  const mode=tool.getByRole('combobox')
  await tool.locator('input[type=file]').setInputFiles(await download.path())
  const replace=tool.getByRole('button',{name:'Replace draft'})
  const preview=tool.getByRole('button',{name:'Preview import'})
  await mode.selectOption('replace')
  await preview.click()
  await replace.waitFor()
  assert.match(await tool.innerText(),/Current draft entries removed: 0 · overwritten: 0 · affected entries with unpublished work: 0/)
  assert.match(await tool.innerText(),/Shared changes.*Settings.*Packages.*Site templates.*Lost <img src=x>.*Package downgrades.*theme Archive 2.0.0 → 1.0.0.*recovery copy.*bytes.*Unsaved edits/s)
  assert.equal(await tool.locator('img').count(),0)
  assert.equal(await replace.isDisabled(),true)
  await mode.selectOption('merge')
  assert.equal(await replace.count(),0)
  await preview.click()
  await tool.getByText('No changes to import.').waitFor()
  await mode.selectOption('replace')
  await preview.click()
  await tool.getByRole('checkbox').check()
  await change('3.0.0')
  await replace.click()
  await tool.getByText(/Preview again/).waitFor()
  await preview.click()
  await tool.getByText(/theme Archive 3.0.0 → 1.0.0/).waitFor()
  assert.ok(await replace.isDisabled())
  await tool.getByRole('checkbox').check()
  await replace.click()
  await tool.getByText(/Saved the draft .*published site is unchanged.*History → Draft recovery copies → Copy 1/).waitFor()
  assert.equal(await replace.count(),0)
  await page.goto(origin+'/admin')
  await page.getByRole('button',{name:'History',exact:true}).click()
  assert.equal(await page.getByRole('button',{name:'Browse all releases'}).count(),0)
  await page.getByRole('button',{name:'Draft recovery copies'}).click()
  const copies=page.getByRole('dialog',{name:'Draft recovery copies'})
  await copies.getByText(/Before a JSON replacement/).waitFor()
  await copies.getByText(/Shared changes.*Settings.*Packages/).waitFor()
  assert.ok(await copies.getByRole('button',{name:'Restore copy 1'}).isEnabled())
})
