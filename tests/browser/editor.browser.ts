import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium,type Page} from 'playwright'
import {createCMS} from '../../server.ts'
import {port} from '../helpers/http.ts'

const original='Visit our studio this Saturday.'
const revision='Visit our studio this Sunday.'
const quote='Make space for good ideas.'

test('authors can create two Team pages and choose the correct branch for a child',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-page-paths-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const editor=await browser.newPage({viewport:{width:1440,height:900}})
  editor.setDefaultTimeout(6000)
  await editor.goto(origin+'/admin')
  const button=(name:string)=>editor.getByRole('button',{name,exact:true})
  async function create(title:string,parent?:string) {
    await button('Pages').click()
    await button('New page').click()
    await editor.getByRole('textbox',{name:'Title',exact:true}).fill(title)
    if(parent) await editor.getByLabel('Parent page').selectOption({label:parent})
    await button('Save').click()
    await editor.getByText('Saved',{exact:true}).waitFor()
  }
  await create('About')
  await create('Careers')
  await create('Team','About · /about')
  await create('Team','Careers · /careers')
  await create('Openings','Team · /careers/team')
  await button('Pages').click()
  await button('Page settings for Team · /careers/team').click()
  assert.equal(await editor.getByLabel('Parent page').getByRole('option',{name:/Openings/}).count(),0)
  await editor.getByLabel('Parent page').selectOption({label:'About · /about'})
  await button('Save').click()
  await editor.getByRole('alert').filter({hasText:'“Team” already uses /about/team'}).waitFor()
  await editor.getByLabel('URL slug').fill('Bad URL')
  await button('Save').click()
  await editor.getByRole('alert').filter({hasText:'lower-case letters'}).waitFor()
  await editor.getByLabel('URL slug').fill('admin')
  await button('Save').click()
  await editor.getByRole('alert').filter({hasText:'reserved'}).waitFor()
  await button('Cancel').click()
  await editor.goto(origin+'/admin/pages')
  for(const path of ['/about/team','/careers/team','/careers/team/openings'])
    await editor.getByText(path,{exact:true}).waitFor()
  await editor.goto(origin+'/admin/media')
  for(const path of ['/about/team','/careers/team'])
    await editor.getByRole('option',{name:'Team · Page '+path,exact:true}).waitFor({state:'attached'})
})

async function checkPage(page:Page) {
  await page.getByRole('heading',{name:'Open studio'}).waitFor()
  await page.getByText(original,{exact:true}).waitFor()
  await page.getByRole('blockquote').filter({hasText:quote}).waitFor()
  await page.getByRole('tabpanel',{name:'Design'}).waitFor()
  await page.getByRole('tab',{name:'Construction'}).click()
  await page.getByRole('tabpanel',{name:'Construction'}).waitFor()
  assert.equal(await page.getByRole('tabpanel',{name:'Design'}).isVisible(),false)
}

test('build a page, preview it, publish it and keep later edits private until republished',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-browser-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const context=await browser.newContext({viewport:{width:1440,height:960}})
  context.setDefaultTimeout(10000)
  const errors:string[]=[]
  context.on('weberror',event=>errors.push(event.error().message))
  context.on('console',message=>{if(message.type()==='error') errors.push(message.text())})
  context.on('response',response=>{if(response.status()>=400) errors.push(response.status()+' '+response.url())})
  context.on('requestfailed',request=>errors.push(request.failure()?.errorText+' '+request.url()))
  t.after(()=>assert.deepEqual(errors,[]))

  const editor=await context.newPage()
  const button=(name:string)=>editor.getByRole('button',{name,exact:true})
  const canvas=editor.locator('#canvas')
  async function editParagraph(before:string,after:string) {
    await canvas.getByText(before,{exact:true}).dblclick()
    await canvas.locator('[contenteditable]').fill(after)
    await canvas.locator('[contenteditable]').blur()
  }
  async function insert(name:string) {
    await button('Insert').click()
    await editor.getByRole('searchbox',{name:'Search blocks'}).fill(name)
    await button(name).click()
  }

  await editor.goto(origin+'/admin')
  const siteName=editor.locator('#site-name')
  await button('Publish').waitFor()
  for(const opener of [siteName,button('Publish')]) {
    await opener.press('Enter')
    const title=await editor.locator('#dialog .dialog-head strong').innerText()
    assert.equal(title,await opener.innerText())
    const dialog=editor.getByRole('dialog',{name:title,exact:true})
    assert.ok(await dialog.isVisible(),title)
    assert.ok(await dialog.getByRole('button',{name:'Close',exact:true}).evaluate(el=>el===document.activeElement))
    await editor.keyboard.press('Escape')
    assert.ok(await opener.evaluate(el=>el===document.activeElement))
  }
  await button('Pages').click()
  await button('New page').click()
  await editor.getByRole('textbox',{name:'Title',exact:true}).fill('Open studio')
  await button('Save').click()
  await editParagraph('Add your text here.',original)
  await button('Plugins').click()
  await editor.getByRole('checkbox',{name:'Enable Pull quote'}).check()
  await insert('Pull quote')
  await button('Content').click()
  await editor.getByRole('textbox',{name:'Content',exact:true}).fill(quote)
  await insert('Tabs')

  const width=()=>canvas.evaluate(element=>element.clientWidth)
  const desktop=await width()
  assert.ok(desktop>=1000)
  await button('Mobile').click()
  assert.equal(await width(),390)
  await button('Preview').click()
  await checkPage(editor)
  await button('Desktop').click()
  const [preview]=await Promise.all([context.waitForEvent('page'),button('Preview in a new tab').click()])
  await preview.waitForLoadState()
  assert.equal(new URL(preview.url()).pathname,'/admin/preview')
  await checkPage(preview)
  await preview.close()
  await button('Exit preview').click()
  assert.equal(await width(),desktop)

  await button('Publish').click()
  await button('Mark this entry ready').click()
  await button('Publish site').click()
  const [live]=await Promise.all([context.waitForEvent('page'),editor.getByRole('link',{name:/View live site/}).click()])
  await live.waitForLoadState()
  assert.equal(live.url(),origin+'/open-studio')
  await live.setViewportSize({width:390,height:844})
  await checkPage(live)
  assert.equal(await live.evaluate(()=>document.documentElement.scrollWidth),390)

  await editParagraph(original,revision)
  await editor.getByText('Saved',{exact:true}).waitFor()
  await editor.reload()
  await canvas.getByText(revision,{exact:true}).waitFor()
  await live.reload()
  await live.getByText(original,{exact:true}).waitFor()
  assert.equal(await live.getByText(revision,{exact:true}).count(),0)

  await button('Publish').click()
  await button('Publish page').click()
  await editor.getByRole('status').filter({hasText:'Entry published'}).waitFor()
  await live.reload()
  await live.getByText(revision,{exact:true}).waitFor()
  assert.equal(await live.getByText(original,{exact:true}).count(),0)
})
