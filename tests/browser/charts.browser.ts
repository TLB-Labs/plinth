import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {block,id} from '../../public/blocks/model.ts'
import type {EditorState} from '../../types/admin.ts'
import {port,publishSite} from '../helpers/http.ts'

test('charts respond to pointer, touch and keyboard while previews and entry data stay scoped to a release',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-charts-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const {site,version}:EditorState=await (await fetch(origin+'/api/site')).json()
  site.plugins=['PlinthCharts']
  site.pages[0].children=[
    block('plugin-PlinthCharts',{values:{title:'Visitor count',comparison:'Previous'}}),
    block('plugin-PlinthCharts',{values:{title:'By venue',source:'entries',kind:'donut',sort:'title',field:'visits'}})
  ]
  for(const [slug,visits] of [['hall','30'],['garden','10'],['draft-venue','70']]) {
    site.pages.push({id:id(),type:'post',slug,title:slug,fields:{visits},draft:slug==='draft-venue',children:[]})
  }
  const response=await publishSite(origin,{site,version})
  assert.equal(response.status,200,await response.text())
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const context=await browser.newContext({hasTouch:true,viewport:{width:1440,height:960}})
  context.setDefaultTimeout(7000)
  const errors:string[]=[]
  context.on('weberror',event=>errors.push(event.error().message))
  const live=await context.newPage()
  live.on('request',req=>{
    if(!req.url().startsWith(origin+'/') || ['fetch','xhr'].includes(req.resourceType())) errors.push(req.url())
  })
  await live.setViewportSize({width:390,height:844})
  await live.goto(origin+'/')
  const chart=live.locator('.plinth-chart').filter({hasText:'Visitor count'})
  const donut=live.locator('.plinth-chart').filter({hasText:'By venue'})
  const output=chart.locator('output')
  await chart.getByRole('button',{name:/Feb · Visitors/}).hover()
  await output.getByText('Feb · Visitors 58 · Previous 37').waitFor()
  await chart.getByRole('button',{name:/Mar · Visitors/}).focus()
  await live.keyboard.press('ArrowRight')
  await output.getByText('Apr · Visitors 73 · Previous 61').waitFor()
  await live.keyboard.press('End')
  await output.getByText('May · Visitors 86 · Previous 68').waitFor()
  await live.keyboard.press('Home')
  await output.getByText('Jan · Visitors 42 · Previous 31').waitFor()
  await chart.getByText('View data table').click()
  await chart.getByRole('table',{name:'Visitor count'}).getByRole('cell',{name:'73'}).waitFor()
  await donut.getByRole('button',{name:/hall · Visitors/}).tap()
  await donut.locator('output').getByText('hall · Visitors 30 · 75%').waitFor()
  await donut.getByRole('button',{name:/hall · Visitors/}).press('ArrowLeft')
  await donut.locator('output').getByText('garden · Visitors 10 · 25%').waitFor()
  await live.keyboard.press('Tab')
  assert.ok(await donut.locator('summary').evaluate(el=>el.matches(':focus')))
  assert.equal(await donut.getByText(/draft-venue/).count(),0)
  assert.equal(await live.evaluate(()=>document.documentElement.scrollWidth),390)

  const editor=await context.newPage()
  await editor.goto(origin+'/admin')
  await editor.locator('#canvas figcaption').getByText('Visitor count').click()
  await editor.getByRole('button',{name:'Content',exact:true}).click()
  await editor.getByRole('combobox',{name:'Chart type'}).selectOption('line')
  const first=editor.locator('[data-ext-rows=points] [data-ext-row="0"]')
  await first.getByRole('spinbutton',{name:'Value',exact:true}).fill('-4.5')
  await editor.getByText('Saved',{exact:true}).waitFor()
  await editor.getByRole('button',{name:'Preview',exact:true}).click()
  const preview=editor.locator('#canvas .plinth-chart').first()
  await preview.getByRole('group',{name:'Line chart'}).waitFor()
  await preview.getByRole('button',{name:/Jan · Visitors -4.5/}).focus()
  await preview.locator('output').getByText(/Jan · Visitors -4.5/).waitFor()
  await live.reload()
  await chart.getByRole('group',{name:'Bar chart'}).waitFor()
  await output.getByText('Jan · Visitors 42 · Previous 31').waitFor()
  assert.deepEqual(errors,[])
})
