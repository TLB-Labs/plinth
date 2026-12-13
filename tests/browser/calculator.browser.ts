import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {block} from '../../public/blocks/model.ts'
import type {EditorState} from '../../types/admin.ts'
import {port} from '../helpers/http.ts'

test('calculator controls switch in the inspector and both estimates work independently on a phone',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-calculator-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const {site,version}:EditorState=await (await fetch(origin+'/api/site')).json()
  site.plugins=['PlinthCalculator']
  site.pages[0].children=[block('plugin-PlinthCalculator',{values:{tax:'20',fee:'10'}}),
    block('plugin-PlinthCalculator',{values:{mode:'materials'}})]
  const release=await fetch(origin+'/api/publish',{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify({site,version})})
  assert.equal(release.status,200,await release.text())

  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const context=await browser.newContext({viewport:{width:1440,height:960}})
  context.setDefaultTimeout(8000)
  const errors:string[]=[]
  context.on('weberror',event=>errors.push(event.error().message))
  const editor=await context.newPage()
  await editor.goto(origin+'/admin')
  await editor.locator('#canvas').getByText('Estimate your project',{exact:true}).click()
  await editor.getByRole('button',{name:'Content',exact:true}).click()
  const mode=editor.getByRole('combobox',{name:'Calculator',exact:true})
  await mode.selectOption('materials')
  await editor.getByRole('spinbutton',{name:'Starting area'}).fill('10')
  assert.equal(await editor.getByRole('spinbutton',{name:'Starting quantity'}).count(),0)
  await editor.getByRole('button',{name:'Add material',exact:true}).click()
  await editor.getByRole('textbox',{name:'Material name'}).last().fill('Travertine')
  await editor.getByRole('button',{name:'Preview',exact:true}).click()
  const preview=editor.locator('#canvas .plinth-calculator').first()
  await preview.getByRole('button',{name:'Reset estimate'}).waitFor()
  await preview.getByRole('combobox').selectOption({index:2})
  assert.equal(await preview.locator('[data-total]').textContent(),'£342.00')

  const page=await context.newPage()
  await page.setViewportSize({width:360,height:800})
  await page.goto(origin)
  const [quote,material]=[page.locator('.plinth-calculator').first(),page.locator('.plinth-calculator').last()]
  await quote.getByRole('button',{name:'Reset estimate'}).waitFor()
  const total=quote.locator('[data-total]')
  assert.equal(await total.textContent(),'£192.00')
  await quote.getByRole('combobox',{name:'Service'}).selectOption({index:1})
  assert.equal(await quote.locator('[data-selected]').innerText(),'On-site workshop · £120.00 per unit')
  await quote.getByRole('spinbutton',{name:'Hours'}).fill('3')
  await quote.getByRole('checkbox',{name:/Written report/}).press('Space')
  assert.equal(await total.textContent(),'£486.00')
  await quote.getByRole('spinbutton',{name:'Hours'}).fill('1.5')
  await quote.getByRole('status').getByText(/whole quantity/).waitFor()
  await quote.getByRole('button',{name:'Reset estimate'}).press('Enter')
  assert.equal(await quote.locator('[data-selected]').innerText(),'Design consultation · £75.00 per unit')
  assert.equal(await total.textContent(),'£192.00')

  const area=material.getByRole('spinbutton',{name:/Area/})
  const waste=material.getByRole('spinbutton',{name:/Waste/})
  const packs=material.locator('dl div').filter({hasText:'Packs needed'}).locator('dd')
  assert.equal(await packs.textContent(),'10')
  await area.fill('20.01')
  assert.equal(await packs.textContent(),'11')
  await waste.fill('0')
  assert.equal(await packs.textContent(),'10')
  await waste.fill('101')
  await material.getByRole('status').getByText(/waste allowance from/).waitFor()
  await material.getByRole('button',{name:'Reset estimate'}).click()
  assert.equal(await material.locator('[data-total]').textContent(),'£480.00')
  assert.equal(await total.textContent(),'£192.00')
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360)
  assert.deepEqual(errors,[])
})
