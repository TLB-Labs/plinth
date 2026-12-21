import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test,{type TestContext} from 'node:test'
import {chromium,type Locator} from 'playwright'
import {createCMS} from '../../server.ts'
import {newLayout} from '../../public/design/layouts.ts'
import type {EditorState} from '../../types/admin.ts'
import {port,publishSite} from '../helpers/http.ts'

const focused=(item:Locator)=>item.evaluate(el=>el===document.activeElement)

async function dashboard(t:TestContext) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-dashboard-edits-'))
  const server=createCMS(dir)
  const browser=await chromium.launch()
  t.after(async()=>{
    await browser.close()
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const context=await browser.newContext({viewport:{width:1440,height:960}})
  const page=await context.newPage()
  page.setDefaultTimeout(6000)
  const errors:string[]=[]
  page.on('pageerror',err=>errors.push(err.message))
  const prompts:string[]=[]
  let discard=false
  page.on('dialog',dialog=>{
    prompts.push(dialog.type())
    if(dialog.type()==='confirm') assert.equal(dialog.message(),'Discard unsaved changes?')
    return discard?dialog.accept():dialog.dismiss()
  })
  t.after(()=>{assert.deepEqual(errors,[]);assert.deepEqual(prompts,[])})
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  const pages=page.locator('#sections').getByRole('link',{name:'Pages',exact:true})
  async function leave(accept=false) {
    discard=accept
    await pages.click()
    discard=false
    assert.deepEqual(prompts.splice(0),['beforeunload'])
    if(accept) await page.waitForURL('**/admin/pages')
  }
  async function confirm(action:()=>Promise<void>,accept=false) {
    discard=accept
    await action()
    discard=false
    assert.deepEqual(prompts.splice(0),['confirm'])
  }
  async function owner() {
    await page.goto(origin+'/admin/people#profile')
    await page.getByLabel('Display name').fill('Practice owner')
    await page.getByLabel('Email address').fill('owner@example.test')
    await page.getByLabel('New password').fill('Local dashboard test passphrase')
    await button('Create owner account').click()
    await button('Save profile').waitFor()
  }
  return {origin,page,button,pages,leave,confirm,owner}
}

test('reviewers can find and retain a deactivated byline without assigning it to another post',async t=>{
  const {origin,page,button,owner}=await dashboard(t)
  await owner()
  const post=(path:string,data:object)=>page.request.post(origin+'/api/'+path,{headers:{origin,'x-plinth':'editor'},data})
  const {user}=await (await post('account/users',{name:'Field writer',role:'author',email:'writer@example.test',password:'Long practice password'})).json()
  const {site,version}:EditorState=await (await page.request.get(origin+'/api/site')).json()
  const article=site.pages.find(p=>p.type==='post')!
  article.authorId=user.id
  assert.equal((await post('draft',{site,version,intent:'edit'})).status(),200)
  assert.equal((await post('account/users/'+user.id,{...user,disabled:true,password:''})).status(),200)
  await page.goto(origin+'/admin/posts')
  const filter=page.locator('#by-author')
  await filter.selectOption({label:'Field writer (deactivated)'})
  assert.equal(await filter.inputValue(),user.id)
  assert.equal(await page.locator('#results tbody tr').count(),1)
  assert.equal(await page.locator('#results td[data-label="Author"]').textContent(),'Field writer (deactivated)')
  await button('Quick edit '+article.title).click()
  await button('Publishing').click()
  const select=page.locator('dialog select[name=authorId]')
  assert.equal(await select.inputValue(),user.id)
  assert.equal(await select.locator('option:checked').textContent(),'Field writer (deactivated)')
  await button('General').click()
  await page.locator('dialog input[name=title]').fill('Edited field note')
  await button('Save').click()
  await button('Quick edit Edited field note').waitFor()
  await button('New post').click()
  await button('Publishing').click()
  await select.waitFor()
  assert.equal(await select.locator('option[value="'+user.id+'"]').count(),0)
  const current:EditorState=await (await page.request.get(origin+'/api/site')).json()
  assert.equal(current.site.pages.find(p=>p.id===article.id)!.authorId,user.id)
  current.site.pages.find(p=>p.id!==article.id)!.authorId=user.id
  const result=await post('draft',{site:current.site,version:current.version,intent:'edit'})
  assert.equal(result.status(),400)
  assert.match((await result.json()).error,/active author/)
})

test('Settings protects tab switches, preserves failed saves and retires the warning after saving or reverting',async t=>{
  const {page,origin,button,leave,pages,confirm}=await dashboard(t)
  await page.goto(origin+'/admin/settings')
  const name=page.getByLabel('Site name',{exact:true})
  await name.fill('Work in progress')
  await button('General').click()
  await confirm(()=>button('Discussion').click())
  assert.equal(await name.inputValue(),'Work in progress')
  await leave()
  assert.equal(await name.inputValue(),'Work in progress')
  await page.route('**/api/draft',route=>route.fulfill({status:422,json:{error:'Please check the draft.'}}),{times:1})
  await button('Save changes').click()
  await page.getByText('Please check the draft.').waitFor()
  await leave()
  await button('Save changes').click()
  await page.getByText('Settings saved to draft').waitFor()
  await button('Discussion').click()
  assert.ok(await focused(button('Discussion')))
  const flags=page.locator('#site-settings input[type=checkbox]')
  await flags.first().click()
  await confirm(()=>button('General').click(),true)
  assert.equal(await name.inputValue(),'Work in progress')
  await name.fill('Another name')
  await name.fill('Work in progress')
  await pages.click()
  await page.waitForURL('**/admin/pages')
})

test('Navigation keeps edits across menu redraws, protects dialogs and unload, and resets after Save menus',async t=>{
  const {page,origin,button,leave,confirm,pages}=await dashboard(t)
  await page.goto(origin+'/admin/navigation')
  await button('Custom link').click()
  const dialog=page.getByRole('dialog')
  await dialog.getByLabel('Link label').fill('Studio hours')
  await dialog.getByLabel('Destination').fill('/hours')
  await confirm(()=>page.keyboard.press('Escape'))
  await confirm(()=>button('Cancel').click())
  await button('Save link').click()
  await button('Edit link · Studio hours').waitFor()
  await leave()
  await button('New menu').click()
  await dialog.getByLabel('Menu name').fill('Second menu')
  await button('Save').click()
  await page.locator('.menu-tabs button').first().click()
  await button('Edit link · Studio hours').waitFor()
  await leave()
  await button('Save menus').click()
  await page.getByText('Menus saved to draft').waitFor()
  await pages.click()
  await page.waitForURL('**/admin/pages')
  await page.goto(origin+'/admin/navigation')
  await button('Edit link · Studio hours').waitFor()
  await page.getByLabel('Include a search form').click()
  await leave(true)
})

test('Appearance guards preview changes and invalid CSS without treating element browsing as an edit',async t=>{
  const {page,origin,button,pages,leave}=await dashboard(t)
  await page.goto(origin+'/admin/design')
  await page.locator('[data-element-select]').selectOption({index:1})
  await pages.click()
  await page.waitForURL('**/admin/pages')
  await page.goto(origin+'/admin/design')
  await page.locator('[data-theme][aria-pressed=false]').first().click()
  await leave()
  const css=page.getByLabel('Additional CSS')
  await css.fill('.node.heading { color:')
  await button('Save changes').click()
  await page.locator('[data-css][aria-invalid=true]').waitFor()
  await leave()
  await css.fill('.node.heading { color: #113355 }')
  await button('Save changes').click()
  await page.getByText('Design saved to draft').waitFor()
  await pages.click()
  await page.waitForURL('**/admin/pages')
})

test('People guards profile changes and dialog cancellation but leaves search and filters alone',async t=>{
  const {page,owner,button,pages,leave,confirm}=await dashboard(t)
  await owner()
  const bio=page.getByLabel('Biography')
  await bio.fill('New introduction')
  await leave()
  await confirm(()=>button('All people').click())
  assert.equal(await bio.inputValue(),'New introduction')
  await button('Save profile').click()
  await page.getByText('Changes saved.').waitFor()
  await button('All people').click()
  await page.getByLabel('Search people').fill('Practice')
  await page.getByLabel('Filter by role').selectOption('administrator')
  await button('Add person').click()
  const name=page.getByRole('dialog').getByLabel('Display name')
  await name.fill('Guest author')
  await confirm(()=>page.keyboard.press('Escape'))
  assert.equal(await name.inputValue(),'Guest author')
  await confirm(()=>button('Cancel').click(),true)
  await pages.click()
  await page.waitForURL('**/admin/pages')
})

test('comments, template deletion and privacy erasure keep focus after redraw',async t=>{
  const {origin,page,button,owner}=await dashboard(t)
  const {site,version}:EditorState=await (await fetch(origin+'/api/site')).json()
  const post=site.pages.find(p=>p.type==='post')!
  post.comments=true
  site.templates=[newLayout(site,'custom','Morning'),newLayout(site,'custom','Afternoon')]
  const published=await publishSite(origin,{site,version})
  assert.equal(published.status,200,await published.text())
  await owner()
  const comment=await page.request.post(origin+'/api/comments',{headers:{origin,'x-plinth':'editor'},data:{pageId:post.id,text:'Is the shop open?'}})
  assert.ok(comment.ok(),await comment.text())
  await page.goto(origin+'/admin/comments')
  await button('Reply').click()
  await page.getByLabel('Public reply').fill('We open at eight.')
  await button('Publish reply').click()
  await page.getByText('Reply published.').waitFor()
  assert.ok(await focused(page.getByText('Reply published.')))
  await page.goto(origin+'/admin/templates')
  await button('Delete Morning').click()
  await page.getByRole('dialog').getByRole('button',{name:'Delete',exact:true}).click()
  await page.locator('.layout-open:focus').waitFor()
  assert.ok(await focused(page.getByRole('link',{name:'Edit design for Afternoon'})))
  await page.goto(origin+'/admin/tools#privacy')
  const privacy=page.locator('#privacy')
  await privacy.getByLabel('Email address').fill('sample@example.test')
  await privacy.getByRole('combobox',{name:'Request'}).selectOption('erase')
  await privacy.getByRole('button',{name:'Create link'}).click()
  await privacy.getByLabel('Confirmation link').waitFor()
  const href=await privacy.getByLabel('Confirmation link').inputValue()
  const verify=await page.context().newPage()
  verify.setDefaultTimeout(6000)
  await verify.goto(href)
  await verify.getByRole('button',{name:'Confirm request'}).click()
  await verify.getByText(/Request confirmed/).waitFor()
  await verify.close()
  await button('Refresh requests').click()
  await privacy.getByRole('button',{name:'Review'}).click()
  await page.getByRole('dialog').getByRole('checkbox').check()
  await button('Erase personal data').click()
  await privacy.locator('[role=status]:focus').waitFor()
  assert.match(await privacy.getByRole('status').innerText(),/Erasure complete/)
})
