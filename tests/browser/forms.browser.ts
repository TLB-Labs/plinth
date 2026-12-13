import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium,type Page} from 'playwright'
import {createCMS} from '../../server.ts'
import {block} from '../../public/blocks/model.ts'
import type {EditorState} from '../../types/admin.ts'
import {port} from '../helpers/http.ts'

test('edit and preview a conditional form, explore a local guide and review a live response',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-forms-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const {site,version}:EditorState=await (await fetch(origin+'/api/site')).json()
  site.plugins=['PlinthForms']
  const questions=JSON.stringify([
    {label:'Need a reply?',kind:'choice',choices:'Yes\nNo',required:'true',when:'',equals:''},
    {label:'Email',kind:'email',choices:'',required:'true',when:'Need a reply?',equals:'Yes'},
    {label:'Message',kind:'message',choices:'',required:'true',when:'',equals:''}
  ])
  const results=JSON.stringify([{when:'Need a reply?',equals:'Yes',message:'We will be in touch.'}])
  site.pages[0].children=[
    block('plugin-PlinthForms',{values:{title:'Contact us',questions,results,fallback:'Message received.'}}),
    block('plugin-PlinthForms',{values:{title:'Workshop guide',collect:'false',steps:'true'}})
  ]
  const response=await fetch(origin+'/api/publish',{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify({site,version})})
  assert.equal(response.status,200,await response.text())
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const context=await browser.newContext({viewport:{width:1440,height:960}})
  context.setDefaultTimeout(7000)
  const errors:string[]=[],requests:string[]=[]
  context.on('weberror',event=>errors.push(event.error().message))
  context.on('request',req=>{if(req.url().includes('/api/forms/')) requests.push(req.url())})
  const editor=await context.newPage()
  await editor.goto(origin+'/admin')
  await editor.locator('#canvas').getByRole('heading',{name:'Contact us'}).click()
  await editor.getByRole('button',{name:'Content',exact:true}).click()
  await editor.getByRole('textbox',{name:'Form title',exact:true}).fill('Draft contact')
  await editor.getByRole('button',{name:'Add question'}).click()
  const questionsPanel=editor.locator('[data-ext-rows=questions]')
  const added=questionsPanel.locator('[data-ext-row="3"]')
  await added.getByRole('textbox',{name:'Question',exact:true}).fill('Draft name')
  await added.getByRole('combobox',{name:'Answer type'}).selectOption('text')
  await added.getByRole('button',{name:'Move question 4 up'}).click()
  await questionsPanel.getByText('3. Draft name',{exact:true}).waitFor()
  await editor.getByRole('button',{name:'Add question'}).click()
  await questionsPanel.getByRole('button',{name:'Remove question 5'}).click()
  await editor.getByText('Saved',{exact:true}).waitFor()
  await editor.getByRole('button',{name:'Preview',exact:true}).click()
  async function rehearse(page:Page) {
    const form=page.getByRole('form',{name:'Draft contact'})
    await form.getByLabel('No',{exact:true}).check()
    await form.getByLabel('Draft name').fill('Jordan')
    await form.getByLabel('Message').fill('A rehearsal')
    await form.getByRole('button',{name:'Send response'}).click()
    await form.getByText('Preview · No answers saved. Message received.').waitFor()
  }
  await rehearse(editor)
  const [preview]=await Promise.all([context.waitForEvent('page'),editor.getByRole('button',{name:'Preview in a new tab'}).click()])
  await rehearse(preview)
  const live=await context.newPage()
  await live.setViewportSize({width:390,height:844})
  await live.goto(origin+'/')
  const guide=live.getByRole('form',{name:'Workshop guide'})
  await guide.getByLabel('In person').check()
  await guide.getByRole('button',{name:'Next'}).click()
  await guide.getByLabel('Morning').check()
  await guide.getByRole('button',{name:'Back'}).click()
  await guide.getByLabel('Online').check()
  await guide.getByRole('button',{name:'Show result'}).click()
  await guide.getByText(/Choose a quiet spot/).waitFor()
  assert.deepEqual(requests,[])
  assert.equal(await live.evaluate(()=>document.documentElement.scrollWidth),390)
  const contact=live.getByRole('form',{name:'Contact us'})
  const email=contact.getByLabel('Email')
  assert.equal(await email.isVisible(),false)
  await contact.getByLabel('Yes').check()
  await email.fill('invalid')
  await contact.getByRole('button',{name:'Send response'}).click()
  await contact.getByText('Enter a valid email address.').waitFor()
  await contact.getByLabel('No',{exact:true}).check()
  assert.equal(await email.isVisible(),false)
  await contact.getByLabel('Yes').check()
  assert.equal(await email.inputValue(),'')
  await email.fill('visitor@example.test')
  const message='A message with <strong>markup</strong>'
  await contact.getByLabel('Message').fill(message)
  await contact.getByRole('button',{name:'Send response'}).click()
  await contact.getByText('We will be in touch.').waitFor()
  assert.deepEqual(requests,[origin+'/api/forms/PlinthForms'])
  await editor.goto(origin+'/admin/plugins')
  await editor.getByRole('button',{name:'Responses · Plinth Forms'}).click()
  const dialog=editor.getByRole('dialog')
  await dialog.getByText('Email · visitor@example.test').waitFor()
  await dialog.getByText('Message · '+message).waitFor()
  await dialog.getByText('Form · Contact us').waitFor()
  assert.equal(await dialog.getByRole('checkbox').count(),1)
  await editor.goto(origin+'/admin/plugins?responses=PlinthForms')
  await dialog.getByText('Message · '+message).waitFor()
  assert.deepEqual(errors,[])
})
