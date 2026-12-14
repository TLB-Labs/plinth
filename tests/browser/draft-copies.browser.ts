import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {block} from '../../public/blocks/model.ts'
import type {EditorState} from '../../types/admin.ts'
import type {DraftCopy} from '../../types/transfer.ts'
import {port,publishSite} from '../helpers/http.ts'

test('History waits for autosave, protects both replacements and rejects a stale recovery',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-draft-copies-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const state=async():Promise<EditorState>=>(await fetch(origin+'/api/site')).json()
  const copies=async():Promise<DraftCopy[]>=>(await (await fetch(origin+'/api/draft-copies')).json()).copies
  const {site,version}=await state()
  site.pages[0].children=[block('paragraph',{text:'Live welcome'})]
  const published=await publishSite(origin,{site,version})
  assert.equal(published.status,200,await published.text())
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const context=await browser.newContext()
  const page=await context.newPage()
  page.setDefaultTimeout(6000)
  const errors:string[]=[]
  page.on('pageerror',err=>errors.push(err.message))
  const release=Promise.withResolvers<void>()
  const writes:string[]=[]
  page.on('request',req=>{if(req.method()==='POST') writes.push(new URL(req.url()).pathname)})
  await page.route('**/api/draft',async route=>{await release.promise;await route.continue()})
  await page.goto(origin+'/admin')
  const history=page.getByRole('button',{name:'History',exact:true})
  const openCopies=page.getByRole('button',{name:'Draft recovery copies'})
  const dialog=page.getByRole('dialog')
  const canvas=page.locator('#canvas')
  const saving=page.waitForRequest('**/api/draft')
  await canvas.getByText('Live welcome').dblclick()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Keep this edit')
  await saving
  await history.click()
  await page.getByRole('button',{name:'Browse all releases'}).click()
  assert.equal(await dialog.count(),0)
  release.resolve()
  await dialog.getByText(/overwritten: 1 · affected entries with unpublished work: 1/).waitFor()
  const restore=dialog.getByRole('button',{name:'Restore version 1'})
  let warning=''
  page.once('dialog',async prompt=>{warning=prompt.message();await prompt.dismiss()})
  await restore.click()
  assert.match(warning,/entire draft.*recovery copy.*bytes.*Unsaved edits.*live site stays unchanged/)
  assert.deepEqual(await copies(),[])
  const saved=await state()
  assert.equal(saved.site.pages[0].children[0].text,'Keep this edit')
  // Leave a browser-only edit behind in a separate tab just before the restore.
  const other=await context.newPage()
  other.setDefaultTimeout(6000)
  await other.route('**/api/draft',route=>route.abort())
  await other.goto(origin+'/admin')
  await other.locator('#canvas').getByText('Keep this edit').dblclick()
  await other.keyboard.press('ControlOrMeta+a')
  await other.keyboard.type('Abandoned tab')
  await other.waitForFunction(()=>Object.keys(localStorage).some(key=>key.startsWith('plinth:recovery:')))
  await other.close()
  page.once('dialog',prompt=>prompt.accept())
  await Promise.all([page.waitForEvent('load'),restore.click()])
  await canvas.getByText('Live welcome').waitFor()
  await page.getByRole('status').filter({hasText:'saved as recovery copy 1'}).waitFor()
  const unsaved=page.getByRole('dialog',{name:'Recover unsaved changes?'})
  await unsaved.waitFor()
  page.once('dialog',prompt=>prompt.accept())
  await unsaved.getByRole('button',{name:'Discard copy'}).click()
  assert.ok(await page.locator('[data-action=undo]').isDisabled())
  assert.equal((await state()).version,saved.version+1)
  await page.setViewportSize({width:360,height:740})
  await history.click()
  await openCopies.click()
  await dialog.getByText(/Copy 1 → Current draft/).waitFor()
  assert.match(await dialog.innerText(),new RegExp('Before a release restore · Draft version '+saved.version+' · [0-9,]+ bytes · .*UTC'))
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth))
  await dialog.getByLabel('Draft copy to restore').focus()
  await page.keyboard.press('Tab')
  assert.ok(await dialog.locator('.rv-body').evaluate(el=>el===document.activeElement))
  await dialog.getByRole('searchbox').fill('Home')
  await dialog.getByRole('button',{name:/Home/}).click()
  assert.match(await dialog.innerText(),/Keep this edit/)
  page.once('dialog',prompt=>prompt.accept())
  await Promise.all([page.waitForEvent('load'),dialog.getByRole('button',{name:'Restore copy 1'}).press('Enter')])
  await canvas.getByText('Keep this edit').waitFor()
  await page.getByRole('status').filter({hasText:'saved as recovery copy 2'}).waitFor()
  assert.equal((await state()).version,saved.version+2)
  assert.deepEqual((await copies()).map(copy=>copy.source),['recovery','release'])
  assert.match(await (await fetch(origin+'/')).text(),/Live welcome/)
  await history.click()
  await openCopies.click()
  await dialog.getByText(/Copy 2 → Current draft/).waitFor()
  const remote=await state()
  remote.site.name='Another editor'
  const result=await fetch(origin+'/api/draft',{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify({site:remote.site,version:remote.version,intent:'edit'})})
  assert.equal(result.status,200,await result.text())
  const stale=dialog.getByRole('button',{name:'Restore copy 2'})
  page.once('dialog',prompt=>prompt.accept())
  await stale.press('Enter')
  await dialog.getByRole('alert').filter({hasText:/Review the current draft/}).waitFor()
  assert.ok(await stale.isDisabled())
  assert.equal((await state()).site.name,'Another editor')
  assert.equal((await copies()).length,2)
  assert.deepEqual(writes.filter(path=>path==='/api/draft' || path.endsWith('/restore')),
    ['/api/draft','/api/releases/1/restore','/api/draft-copies/1/restore','/api/draft-copies/2/restore'])
  assert.deepEqual(errors,[])
})
