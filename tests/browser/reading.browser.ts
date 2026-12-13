import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium,type Locator} from 'playwright'
import {createCMS} from '../../server.ts'
import {port} from '../helpers/http.ts'
import {block,id,section} from '../../public/blocks/model.ts'
import type {EditorState} from '../../types/admin.ts'

const fontSize=(el:Locator)=>el.evaluate(element=>parseFloat(getComputedStyle(element).fontSize))

test('reading controls scale nested text once, remember only by choice and keep previews separate',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-reading-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const {site,version}:EditorState=await (await fetch(origin+'/api/site')).json()
  const text='Explore the garden and its collection of rare ferns.'
  site.pages[0].children=[
    block('reading-preferences',{width:100}),
    section('Story',[
      block('heading',{text:'In the glasshouse',level:1,size:40}),
      section('Body',[block('paragraph',{text,size:20,mobile:{size:18},color:'#787878',
        marks:[{type:'bold',start:0,end:7},{type:'link',start:12,end:18,href:'/plain'}]})],{padding:[0,0,0,0]})
    ]),
    block('reading-preferences',{label:'Adjust this page',width:100})
  ]
  site.pages.push({...site.pages[0],id:id(),slug:'plain',title:'Plain',children:[block('paragraph',{text,size:20})]})
  const response=await fetch(origin+'/api/publish',{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify({site,version})})
  assert.ok(response.ok,await response.text())
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const context=await browser.newContext({viewport:{width:1000,height:800}})
  context.setDefaultTimeout(7000)
  const errors:string[]=[]
  context.on('weberror',event=>errors.push(event.error().message))
  const page=await context.newPage()
  const saved=()=>page.evaluate(()=>localStorage.getItem('plinth.reading'))
  const top=page.getByRole('group',{name:'Reading preferences'})
  const bottom=page.getByRole('group',{name:'Adjust this page'})
  const paragraph=page.locator('.paragraph')
  const size=(panel:Locator,value:number)=>panel.getByRole('button',{name:value+'%'})
  await page.goto(origin+'/')
  await top.waitFor()
  assert.equal(await saved(),null)
  assert.equal(await fontSize(paragraph),20)
  await size(top,150).press('Enter')
  assert.equal(await fontSize(page.locator('h1')),60)
  assert.equal(await fontSize(paragraph),30)
  assert.equal(await fontSize(paragraph.locator('strong')),30)
  assert.equal(await fontSize(paragraph.locator('a')),30)
  assert.equal(await size(bottom,150).getAttribute('aria-pressed'),'true')
  await bottom.getByLabel('Higher contrast').press('Space')
  assert.ok(await top.getByLabel('Higher contrast').isChecked())
  assert.equal(await paragraph.evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 255, 255)')
  assert.equal(await paragraph.locator('a').evaluate(el=>getComputedStyle(el).color),'rgb(0, 59, 137)')
  assert.equal(await saved(),null)
  await top.getByLabel('Remember on this device').check()
  assert.ok(await saved())
  await page.reload()
  await top.waitFor()
  assert.ok(await bottom.getByLabel('Remember on this device').isChecked())
  assert.ok(await bottom.getByLabel('Higher contrast').isChecked())
  assert.equal(await fontSize(paragraph),30)
  await bottom.getByLabel('Remember on this device').uncheck()
  assert.equal(await saved(),null)
  assert.equal(await fontSize(paragraph),30)
  assert.equal(await top.getByLabel('Remember on this device').isChecked(),false)
  await top.getByLabel('Remember on this device').check()
  await page.setViewportSize({width:280,height:720})
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.paragraph')!).fontSize==='27px')
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),280)
  const sizeRows=await top.locator('[data-reading-size]').evaluateAll(buttons=>buttons.map(b=>b.getBoundingClientRect().top))
  assert.equal(new Set(sizeRows).size,1)

  const editor=await context.newPage()
  await editor.setViewportSize({width:1440,height:960})
  await editor.goto(origin+'/admin')
  const button=(name:string)=>editor.getByRole('button',{name,exact:true})
  const canvas=editor.locator('#canvas')
  await button('Preview').click()
  const preview=canvas.getByRole('group',{name:'Reading preferences'})
  await preview.waitFor()
  assert.ok(await preview.getByLabel('Remember on this device').isDisabled())
  assert.equal(await size(preview,100).getAttribute('aria-pressed'),'true')
  await size(preview,130).click()
  assert.ok(await canvas.evaluate(el=>el.hasAttribute('data-reading-large')))
  assert.equal(await editor.locator('#actions [data-reading-text]').count(),0)
  const [tab]=await Promise.all([context.waitForEvent('page'),button('Preview in a new tab').click()])
  await tab.getByRole('group',{name:'Reading preferences'}).waitFor()
  assert.equal(await size(tab.getByRole('group',{name:'Reading preferences'}),100).getAttribute('aria-pressed'),'true')
  await tab.close()
  await button('Exit preview').click()
  assert.equal(await canvas.evaluate(el=>el.hasAttribute('data-reading-large')),false)
  await editor.close()
  await page.reload()
  await top.waitFor()
  assert.equal(await size(top,150).getAttribute('aria-pressed'),'true')

  const requests:string[]=[]
  page.on('request',request=>requests.push(request.url()))
  await page.goto(origin+'/plain')
  assert.equal(await page.locator('[data-reading-text]').count(),0)
  assert.equal(requests.some(url=>url.endsWith('/reading-controls.js')),false)
  await page.goto(origin+'/')
  await bottom.getByRole('button',{name:'Reset'}).click()
  assert.equal(await saved(),null)
  assert.equal(await fontSize(paragraph),18)
  assert.equal(await top.getByLabel('Higher contrast').isChecked(),false)
  assert.equal(await page.locator('[data-reading-text]').count(),0)

  const blocked=await context.newPage()
  await blocked.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('Blocked')}}))
  await blocked.goto(origin+'/')
  const controls=blocked.getByRole('group',{name:'Reading preferences'})
  await controls.getByRole('status').waitFor()
  await size(controls,115).click()
  assert.equal(await fontSize(blocked.locator('.paragraph')),23)
  const plain=await browser.newPage({javaScriptEnabled:false})
  await plain.goto(origin+'/')
  assert.equal(await plain.locator('.reading-preferences').first().isVisible(),false)
  assert.ok(await plain.locator('.paragraph').isVisible())
  assert.deepEqual(errors,[])
})
