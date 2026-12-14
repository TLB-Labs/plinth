import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {newPage} from '../../public/blocks/model.ts'
import type {EditorState} from '../../types/admin.ts'
import {port,publishSite} from '../helpers/http.ts'

test('revision restore checks current addresses, previews public descendants and can keep a new parent and slug',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-revision-address-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const state=async():Promise<EditorState>=>(await fetch(origin+'/api/site')).json()
  const {site,version}=await state()
  const gone=newPage('Former parent','former',[]),about=newPage('About','about',[])
  const team=newPage('Original','group',[]),bio=newPage('Bio','bio',[])
  team.parentId=gone.id
  bio.parentId=team.id
  site.pages.push(gone,about,team,bio,{...newPage('Credits','credits',[]),parentId:bio.id},
    {...newPage('Unfinished','unfinished',[]),parentId:team.id,draft:true})
  async function save(version:number,removed:string[]=[]) {
    const response=await fetch(origin+'/api/draft',{method:'POST',headers:{origin,'x-plinth':'editor'},
      body:JSON.stringify({site,version,intent:'edit',removed})})
    assert.equal(response.status,200,await response.text())
  }
  await save(version)
  site.pages=site.pages.filter(row=>row!==gone)
  delete team.parentId
  Object.assign(team,{slug:'studio',title:'Studio'})
  await save(version+1,[gone.id])
  Object.assign(team,{slug:'old',title:'Earlier draft',draft:true})
  await save(version+2)
  Object.assign(team,{slug:'team',title:'Old team',draft:false})
  const post=newPage('Earlier biography','first-bio',[],'post')
  site.pages.push(post)
  await save(version+3)
  Object.assign(team,{slug:'people',parentId:about.id,title:'Current team',visibility:'public',noIndex:true,
    pending:false,noFollow:false,fields:{},excerpt:'',comments:false})
  site.settings={...site.settings,permalink:'/studio/:slug'}
  Object.assign(post,{title:'Biography',slug:'bio'})
  site.pages.push(newPage('Team <archive>','team',[]),newPage('Another biography','first-bio',[],'post'))
  const response=await publishSite(origin,{site,version:version+4})
  assert.equal(response.status,200,await response.text())

  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:360,height:800}})
  page.setDefaultTimeout(5000)
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  const dialog=page.getByRole('dialog',{name:'Revision history'})
  const keep=dialog.getByRole('checkbox',{name:/Keep current slug and parent · \/about\/people/})
  const restore=button('Restore to draft')
  await page.goto(origin+'/admin/pages')
  await button('More actions for Current team').click()
  await button('Revisions').click()
  await dialog.getByRole('alert').getByText(/“Team <archive>” already uses \/team/).waitFor()
  assert.ok(await restore.isDisabled())
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth))
  const changes=await dialog.getByRole('heading',{level:3}).allTextContents()
  assert.ok(changes.some(name=>name.includes('No Index')))
  assert.ok(changes.some(name=>name.includes('Comments')))
  assert.doesNotMatch(changes.join(','),/Pending|Visibility|Fields|No Follow|Excerpt/)
  await keep.press('Space')
  assert.ok(await restore.isEnabled())
  await button('Older').click()
  await dialog.getByText(/\/about\/people\/bio → \/old\/bio/).waitFor()
  assert.match(await dialog.innerText(),/\/about\/people\/bio\/credits → \/old\/bio\/credits/)
  assert.doesNotMatch(await dialog.innerText(),/unfinished/)
  assert.ok(!await keep.isChecked())
  await keep.check()
  await dialog.getByText(/These child pages stay public.*\/about\/people\/bio/).waitFor()
  assert.doesNotMatch(await dialog.innerText(),/\/old\/bio/)
  await button('Older').click()
  await dialog.getByRole('alert').getByText(/Biography.*\/studio\/bio/).waitFor()
  assert.ok(await restore.isDisabled())
  await keep.check()
  assert.ok(await restore.isEnabled())
  await button('Older').click()
  await dialog.getByRole('alert').getByText(/parent page for “group” is no longer available/).waitFor()
  await dialog.getByLabel('Compare with').selectOption('2')
  await dialog.getByRole('status').getByText(/Selected revision → revision/).waitFor()
  assert.ok(await restore.isDisabled())
  await keep.check()
  await button('Close').click()
  assert.equal((await state()).version,version+5)

  await page.setViewportSize({width:1440,height:900})
  await page.goto(origin+'/admin?page='+team.id)
  await button('History').click()
  await button('Page revisions').click()
  await keep.check()
  await restore.click()
  await page.locator('#status').getByText('Saved',{exact:true}).waitFor()
  const saved=(await state()).site.pages.find(row=>row.id===team.id)!
  assert.deepEqual([saved.title,saved.slug,saved.parentId],['Old team','people',about.id])
  assert.equal(saved.visibility,undefined)
  await page.keyboard.press('Control+z')
  await page.locator('#status').getByText('Saved',{exact:true}).waitFor()
  assert.equal((await state()).site.pages.find(row=>row.id===team.id)?.title,'Current team')

  await page.goto(origin+'/admin/pages')
  await button('More actions for Current team').click()
  await button('Revisions').click()
  await dialog.getByLabel('Revision to restore').selectOption('0')
  await dialog.getByRole('alert').getByText(/parent page for “group” is no longer available/).waitFor()
  await keep.check()
  await restore.click()
  await dialog.waitFor({state:'hidden'})
  const restored=(await state()).site.pages.find(row=>row.id===team.id)!
  assert.deepEqual([restored.title,restored.slug,restored.parentId],['Original','people',about.id])
  assert.match(await (await fetch(origin+'/about/people')).text(),/Current team/)

  await page.goto(origin+'/admin/posts')
  await button('More actions for Biography').click()
  await button('Revisions').click()
  await dialog.getByRole('alert').getByText(/Another biography.*\/studio\/first-bio/).waitFor()
  assert.ok(await restore.isDisabled())
  await dialog.getByRole('checkbox',{name:'Keep current slug · bio'}).check()
  await restore.click()
  await dialog.waitFor({state:'hidden'})
  const article=(await state()).site.pages.find(row=>row.id===post.id)!
  assert.deepEqual([article.title,article.slug,article.parentId],['Earlier biography','bio',undefined])
})
