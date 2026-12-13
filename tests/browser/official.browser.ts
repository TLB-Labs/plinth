import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {officialPlugins} from '../../public/extensions/extensions.ts'
import type {EditorState} from '../../types/admin.ts'
import {port} from '../helpers/http.ts'

test('activate an included plugin from the offline gallery without adding visitor downloads to a plain page',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-gallery-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const state=async():Promise<EditorState>=>(await fetch(origin+'/api/site')).json()
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage()
  page.setDefaultTimeout(7000)
  const errors:string[]=[],external:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.on('request',req=>{if(!req.url().startsWith(origin+'/')) external.push(req.url())})
  await page.goto(origin+'/admin/plugins')
  await page.getByRole('button',{name:'Install plugin',exact:true}).click()
  const dialog=page.getByRole('dialog')
  for(const name of officialPlugins) await dialog.locator('[data-choice="'+name+'"]').waitFor()
  await dialog.locator('[data-choice="PlinthForms"]').click()
  await dialog.getByRole('button',{name:'Activate in this draft'}).click()
  await dialog.waitFor({state:'detached'})
  const {site,version}=await state()
  assert.ok(site.plugins.includes('PlinthForms'))
  assert.ok(!site.packages?.some(p=>p.id==='PlinthForms'))
  assert.deepEqual(external,[])
  const published=await fetch(origin+'/api/publish',{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify({site,version})})
  assert.ok(published.ok,await published.text())
  const visitor=await browser.newPage()
  const scripts:string[]=[]
  visitor.on('request',req=>{if(req.url().includes('/plugins/')) scripts.push(req.url())})
  visitor.on('pageerror',error=>errors.push(error.message))
  await visitor.goto(origin+'/')
  await visitor.locator('main.site').waitFor({state:'attached'})
  assert.deepEqual(scripts,[])
  assert.doesNotMatch(await visitor.content(),/plinth-form|data-plinth-mount/)
  assert.deepEqual(errors,[])
})
