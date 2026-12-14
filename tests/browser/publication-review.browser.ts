import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test,{type TestContext} from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {block,newPage} from '../../public/blocks/model.ts'
import {newLayout} from '../../public/design/layouts.ts'
import type {EditorState} from '../../types/admin.ts'
import {port,publishSite} from '../helpers/http.ts'

async function workshop(t:TestContext) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-publication-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const state=async():Promise<EditorState>=>(await fetch(origin+'/api/site')).json()
  const save=async({site,version}:EditorState)=>{
    const response=await fetch(origin+'/api/draft',{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify({site,version,intent:'edit'})})
    assert.equal(response.status,200,await response.text())
  }
  const {site,version}=await state()
  site.pages[0].children=[block('paragraph',{text:'Original preview'})]
  site.pages.push({...newPage('Internal notes','notes',[]),visibility:'private'},newPage('Reports','reports',[]))
  const release=await publishSite(origin,{site,version})
  assert.equal(release.status,200,await release.text())
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage()
  page.setDefaultTimeout(5000)
  const errors:string[]=[]
  page.on('pageerror',err=>errors.push(err.message))
  t.after(()=>assert.deepEqual(errors,[]))
  return {page,origin,state,save}
}

test('dashboard shows the actual audience, paths, site time and shared changes before releasing',async t=>{
  const {page,origin,state,save}=await workshop(t)
  const draft=await state()
  const {site}=draft
  site.settings={...site.settings,timezone:'Europe/Paris'}
  site.pages[1].visibility='public'
  site.pages[1].slug='open-notes'
  site.pages[2].draft=true
  site.pages.push({...newPage('Summer <img src=x>','summer',[]),publishAt:'2040-06-01T12:30:00.000Z'})
  site.pages.push(...Array.from({length:12},(_,i)=>newPage('Project '+i,'project-'+i,[])))
  site.templates=[newLayout(site,'not-found','Missing <strong>page</strong>')]
  await save(draft)
  await page.setViewportSize({width:360,height:800})
  await page.goto(origin+'/admin/dashboard')
  const opener=page.getByRole('button',{name:'Publish site',exact:true})
  await opener.click()
  const dialog=page.getByRole('dialog')
  const review=dialog.getByRole('region',{name:'Site changes'})
  const text=await review.innerText()
  assert.match(text,/Becoming public now.*Internal notes.*\/notes.*\/open-notes.*Previously Private/s)
  assert.match(text,/Becoming public later.*Summer <img src=x>.*\/summer.*2040.*2:30 PM Europe\/Paris/s)
  assert.match(text,/Going offline.*Reports.*\/reports/s)
  assert.match(text,/Shared changes.*Settings.*Site templates.*Missing <strong>page<\/strong>/s)
  assert.equal(await review.locator('img').count(),0)
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.keyboard.press('Tab')
  assert.ok(await review.evaluate(el=>el===document.activeElement))
  await page.keyboard.press('End')
  await page.waitForFunction(()=>document.activeElement!.scrollTop>0)
  await page.keyboard.press('Escape')
  assert.ok(await opener.evaluate(el=>el===document.activeElement))
  assert.equal((await state()).version,draft.version+1)
  assert.equal((await fetch(origin+'/open-notes')).status,404)
  await opener.click()
  await dialog.getByRole('button',{name:'Publish site'}).click()
  await page.getByText('Site published',{exact:true}).waitFor()
  assert.equal((await fetch(origin+'/open-notes')).status,200)
  assert.equal((await fetch(origin+'/reports')).status,404)
  assert.equal((await fetch(origin+'/summer')).status,404)
})

test('a withdrawal shows inherited addresses and deletion waits for an explicit, conflict-free move',async t=>{
  const {page,origin,state}=await workshop(t)
  const {site,version}=await state()
  const reports=site.pages[2],careers=newPage('Careers','careers',[])
  const team={...newPage('Report team','team',[]),parentId:reports.id}
  site.pages.push(careers,team,newPage('Public directory','team',[]),
    {...newPage('Openings','openings',[]),parentId:team.id},
    {...newPage('Winter','winter',[]),publishAt:'2040-01-02T15:33:00.000Z'})
  site.settings={timezone:'America/New_York'}
  const result=await publishSite(origin,{site,version})
  assert.equal(result.status,200,await result.text())
  const press=(name:string)=>page.getByRole('button',{name,exact:true}).click()
  const dialog=page.getByRole('dialog')
  await page.goto(origin+'/admin/pages')
  await page.getByRole('columnheader',{name:'Actions'}).waitFor()
  const winter=page.getByRole('row').filter({hasText:'Winter'})
  assert.match(await winter.innerText(),/10:33.*America\/New_York/)
  await press('Quick edit Reports')
  assert.equal(await dialog.getByLabel('Parent page').getByRole('option',{name:/Openings|Report team/}).count(),0)
  await press('Publishing')
  await dialog.getByLabel('Status').selectOption('draft')
  await dialog.getByRole('status').filter({hasText:'/reports/team/openings'}).waitFor()
  await press('Cancel')
  await press('More actions for Reports')
  await press('Unpublish')
  await dialog.getByText('/reports/team/openings',{exact:true}).or(dialog.locator('strong').filter({hasText:'/reports/team/openings'})).first().waitFor()
  assert.match(await dialog.innerText(),/parent that is not public/)
  await press('Cancel')
  await press('More actions for Reports')
  await press('Move to Trash')
  assert.match(await dialog.innerText(),/stay public.*\/reports\/team\/openings/s)
  await press('Move to Trash')
  await page.getByRole('button',{name:'Trash 1'}).click()
  await page.getByLabel('Select Reports').check()
  await press('Delete permanently')
  const move=dialog.getByLabel('Report team · /reports/team')
  assert.equal(await move.getByRole('option',{name:/Openings/}).count(),0)
  await move.selectOption({label:'Top level'})
  await press('Move child pages')
  await dialog.getByRole('alert').filter({hasText:'“Public directory” already uses /team'}).waitFor()
  const unchanged=await state()
  assert.equal(unchanged.site.pages.find(p=>p.id===team.id)?.parentId,reports.id)
  await move.selectOption({label:'Careers · /careers'})
  await dialog.getByRole('status').filter({hasText:'/careers/team/openings'}).waitFor()
  await press('Move child pages')
  await page.getByText('Child pages moved. The parent is still in Trash.').waitFor()
  const moved=await state()
  assert.equal(moved.site.pages.find(p=>p.id===team.id)?.parentId,careers.id)
  assert.ok(moved.site.pages.some(p=>p.id===reports.id && p.trashedAt))
  await page.getByLabel('Select Reports').check()
  await press('Delete permanently')
  await dialog.getByRole('button',{name:'Delete permanently'}).click()
  await page.getByText('Removed from draft').waitFor()
  assert.ok(!(await state()).site.pages.some(p=>p.id===reports.id))
  assert.equal((await fetch(origin+'/reports/team')).status,200)
  assert.equal((await fetch(origin+'/careers/team')).status,404)
})

test('an editor can cancel single-page path reuse and find links before approving the new destination',async t=>{
  const {page,origin,state,save}=await workshop(t)
  const {site,version}=await state()
  const incoming=newPage('New reports','incoming',[])
  site.pages[2].slug='insights'
  site.pages.push(incoming,newPage('Directory','directory',[block('link',{text:'Reports',url:'/reports#news'})]))
  const result=await publishSite(origin,{site,version})
  assert.equal(result.status,200,await result.text())
  const draft=await state()
  draft.site.pages.find(p=>p.id===incoming.id)!.slug='reports'
  await save(draft)
  const redirect=()=>fetch(origin+'/reports',{redirect:'manual'})
  assert.equal((await redirect()).status,301)
  await page.setViewportSize({width:360,height:800})
  await page.goto(origin+'/admin?page='+incoming.id)
  const publish=page.getByRole('button',{name:'Publish',exact:true})
  const single=page.getByRole('button',{name:'Publish page'})
  const review=page.getByRole('dialog')
  await publish.click()
  await review.getByRole('region',{name:'Site changes'}).getByText('/directory',{exact:true}).waitFor()
  await single.click()
  await page.waitForFunction(()=>document.activeElement?.textContent==='Review these addresses')
  assert.match(await review.innerText(),/New reports.*\/reports.*replaces any redirect.*Links to check.*\/directory/s)
  await page.keyboard.press('Escape')
  assert.equal((await redirect()).status,301)
  await publish.click()
  await single.click()
  await page.waitForFunction(()=>document.activeElement?.textContent==='Review these addresses')
  await single.click()
  await page.getByRole('status').filter({hasText:'Entry published'}).waitFor()
  assert.match(await (await redirect()).text(),/New reports/)
})

test('the builder waits for the current save and never republishes after a concurrent edit',async t=>{
  const {page,origin,state,save}=await workshop(t)
  const release=Promise.withResolvers<void>()
  const requests:string[]=[]
  page.on('request',request=>{
    const path=new URL(request.url()).pathname
    if(['/api/draft','/api/publish/review','/api/publish'].includes(path)) requests.push(path)
  })
  await page.route('**/api/draft',async route=>{await release.promise;await route.continue()})
  await page.goto(origin+'/admin')
  await page.locator('#canvas').getByText('Original preview').dblclick()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('New preview')
  const saving=page.waitForRequest('**/api/draft')
  const publish=page.getByRole('button',{name:'Publish',exact:true})
  await publish.click()
  await saving
  const confirm=page.getByRole('button',{name:'Publish site',exact:true})
  assert.ok(await confirm.isDisabled())
  assert.deepEqual(requests,['/api/draft'])
  release.resolve()
  const review=page.getByRole('region',{name:'Site changes'})
  assert.match(await review.innerText(),/Updates to published entries.*Home/s)
  const remote=await state()
  remote.site.name='Another author’s draft'
  await save(remote)
  await confirm.click()
  await page.locator('.pc-warning').getByText(/Review the current site changes again/).waitFor()
  assert.deepEqual(requests,['/api/draft','/api/publish/review','/api/publish'])
  assert.doesNotMatch(await (await fetch(origin+'/')).text(),/New preview/)
  await publish.click()
  assert.match(await review.innerText(),/Shared changes.*Site details/s)
  await confirm.click()
  await page.getByRole('status').filter({hasText:'Site published'}).waitFor()
  assert.match(await (await fetch(origin+'/')).text(),/New preview/)
})

test('a failed site review leaves single-entry publishing available',async t=>{
  const {page,origin,state,save}=await workshop(t)
  const draft=await state()
  draft.site.pages[0].children[0].text='Updated preview'
  draft.site.pages[1].visibility='public'
  await save(draft)
  await page.route('**/api/publish/review',route=>route.fulfill({status:503,json:{error:'Review unavailable'}}))
  await page.goto(origin+'/admin')
  await page.getByRole('button',{name:'Publish',exact:true}).click()
  await page.getByRole('alert').filter({hasText:'Review unavailable'}).waitFor()
  assert.ok(await page.getByRole('button',{name:'Publish site'}).isDisabled())
  await page.getByRole('button',{name:'Publish page'}).click()
  await page.getByRole('status').filter({hasText:'Entry published'}).waitFor()
  assert.match(await (await fetch(origin+'/')).text(),/Updated preview/)
  assert.equal((await fetch(origin+'/notes')).status,404)
})

test('template publishing localises the review and refuses an expired confirmation',async t=>{
  const {page,origin,state,save}=await workshop(t)
  const draft=await state()
  const template=newLayout(draft.site,'not-found','Custom 404')
  draft.site.templates=[template]
  draft.site.pages[2].visibility='private'
  await save(draft)
  await page.addInitScript(()=>localStorage.setItem('plinth:local-admin-language','fr'))
  await page.goto(origin+'/admin?template='+template.id)
  await page.getByRole('button',{name:'Publier',exact:true}).click()
  const dialog=page.getByRole('dialog',{name:'Publier le site'})
  const review=dialog.getByRole('region',{name:'Modifications du site'})
  assert.match(await review.innerText(),/Accès restreint.*Reports.*Public.*Privé.*Modèles du site.*Custom 404/s)
  await page.evaluate(()=>{
    const expired=Date.now()+20*60*1000
    Date.now=()=>expired
  })
  const confirm=dialog.getByRole('button',{name:'Publier le site'})
  await confirm.click()
  assert.ok(await confirm.isDisabled())
  assert.match(await dialog.innerText(),/Cette vérification a expiré/)
  assert.equal((await state()).version,draft.version+1)
  assert.equal((await fetch(origin+'/reports')).status,200)
})

test('a size refusal preserves the editable text and offers a download and retry',async t=>{
  const {page,origin,state}=await workshop(t)
  const warning=page.locator('.pc-warning')
  const error='The resulting site draft must be smaller than 32 MiB (33,554,432 bytes). Reduce the draft and save again.'
  await page.route('**/api/draft',route=>route.fulfill({status:413,json:{error}}))
  await page.goto(origin+'/admin')
  const canvas=page.locator('#canvas')
  await canvas.getByText('Original preview').dblclick()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Keep my work')
  await page.keyboard.press('Escape')
  await warning.getByText(error).waitFor()
  assert.ok(await canvas.getByText('Keep my work').isVisible())
  assert.ok(await warning.getByRole('button',{name:'Download my draft'}).isVisible())
  assert.equal((await state()).site.pages[0].children[0].text,'Original preview')
  await page.unroute('**/api/draft')
  const saved=page.waitForResponse('**/api/draft')
  await warning.getByRole('button',{name:'Retry save'}).click()
  assert.equal((await saved).status(),200)
  assert.equal((await state()).site.pages[0].children[0].text,'Keep my work')
})
