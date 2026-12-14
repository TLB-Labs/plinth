import assert from 'node:assert/strict'
import {cpSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test,{type TestContext} from 'node:test'
import {chromium} from 'playwright'
import sharp from 'sharp'
import {createCMS} from '../../server.ts'
import {block} from '../../public/blocks/model.ts'
import type {Site} from '../../types/content.ts'
import {port} from '../helpers/http.ts'

async function workshop(t:TestContext,extra=0) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-layers-'))
  const project='docs/content/projects/romy-park'
  cpSync(join(project,'uploads'),join(dir,'uploads'),{recursive:true})
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const {site}:{site:Site}=JSON.parse(readFileSync(join(project,'site.json'),'utf8'))
  const about=site.pages.find(p=>p.slug==='about')!
  about.children.splice(1,0,...Array.from({length:extra},(_,i)=>block('paragraph',{text:'Study '+i})))
  const {version}=await (await fetch(origin+'/api/site')).json()
  const draft=await fetch(origin+'/api/draft',{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify({site,version,intent:'edit'})})
  assert.equal(draft.status,200,await draft.text())
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:1440,height:900}})
  page.setDefaultTimeout(5000)
  const errors:string[]=[]
  page.on('pageerror',err=>errors.push(err.message))
  t.after(()=>assert.deepEqual(errors,[]))
  await page.goto(origin+'/admin?page='+about.id)
  await page.getByRole('button',{name:'Publish',exact:true}).waitFor()
  return {page,origin}
}

for(const extra of [0,450]) test('edit, move, undo and publish Romy Park by keyboard with '+extra+' extra layers',async t=>{
  const {page,origin}=await workshop(t,extra)
  const tree=page.getByRole('tree',{name:'Layers'})
  const press=(key:string)=>page.keyboard.press(key)
  if(extra) {
    await page.getByRole('button',{name:'Publish',exact:true}).click()
    await page.getByRole('button',{name:'Publish site'}).click()
    await page.getByRole('status').filter({hasText:'Site published'}).waitFor()
  }
  await press('Shift+Alt+o')
  assert.equal(await tree.count(),1)
  assert.equal(await tree.locator('[tabindex="0"]').count(),1)
  assert.equal(await tree.getByRole('button').count(),0)
  await press('End')
  assert.equal(await page.locator(':focus').getAttribute('aria-label'),'Section')
  await press('Home')
  assert.equal(await page.locator(':focus').getAttribute('aria-label'),'Header')
  await page.keyboard.type('col')
  assert.equal(await page.locator(':focus').getAttribute('aria-label'),'Columns')
  await press('Control+k')
  await page.keyboard.type('bright little room')
  await press('Enter')
  const paragraph=tree.getByRole('treeitem',{name:/^Paragraph.*bright little room/})
  assert.ok(await paragraph.evaluate(el=>el===document.activeElement))
  assert.equal(await paragraph.getAttribute('aria-level'),'3')
  assert.equal(await paragraph.getAttribute('aria-selected'),'true')
  if (!extra) assert.match(await tree.ariaSnapshot(),/treeitem "Column two" \[expanded\] \[level=2\]:\s+- group:.*treeitem "Paragraph, I work.*?" \[level=3\] \[selected\]/s)
  const column=tree.getByRole('treeitem',{name:'Column two'})
  const focused=()=>page.locator(':focus').getAttribute('aria-label')
  await press('ArrowLeft')
  assert.equal(await focused(),'Column two')
  await press('ArrowLeft')
  assert.equal(await column.getAttribute('aria-expanded'),'false')
  assert.equal(await paragraph.count(),0)
  await press('ArrowRight')
  assert.equal(await column.getAttribute('aria-expanded'),'true')
  await press('ArrowRight')
  assert.match(await focused() || '',/^Heading.*Hello/)
  await press('ArrowDown')
  await press('Enter')
  assert.ok(await paragraph.evaluate(el=>el===document.activeElement))
  await press('F2')
  const text=page.locator('#canvas').getByRole('textbox',{name:'Paragraph'})
  assert.ok(await text.evaluate(el=>el===document.activeElement))
  const original=await text.innerText()
  const addition=' Ask about availability.'
  await page.keyboard.type(addition)
  await press('Escape')
  assert.ok(await paragraph.evaluate(el=>el===document.activeElement))
  const biography=page.locator('#canvas').getByText(original+addition,{exact:true})
  await biography.waitFor()
  await press('Alt+ArrowUp')
  assert.ok(await paragraph.evaluate(el=>el===document.activeElement))
  assert.equal(await page.locator('#layer-status').textContent(),'Moved. Paragraph, 1 of 3.')
  const order=()=>column.getByRole('group').locator('.layer .truncate').allTextContents()
  assert.deepEqual(await order(),['Paragraph','Heading','Button'])
  await press('Control+z')
  assert.ok(await paragraph.evaluate(el=>el===document.activeElement))
  assert.equal(await page.locator('#layer-status').textContent(),'Undo. Paragraph, 2 of 3.')
  assert.deepEqual(await order(),['Heading','Paragraph','Button'])
  await press('Control+s')
  await page.getByText('Saved',{exact:true}).waitFor()
  await page.reload()
  await biography.waitFor()
  assert.match(await biography.evaluate(el=>el.closest('[data-id]')!.previousElementSibling!.textContent),/Hello, I’m Romy/)
  const publish=page.getByRole('button',{name:'Publish',exact:true})
  for(let i=0;i<20 && !await publish.evaluate(el=>el===document.activeElement);i++) await press('Tab')
  assert.ok(await publish.evaluate(el=>el===document.activeElement))
  await press('Enter')
  const dialog=page.getByRole('dialog',{name:'Publish'})
  await dialog.getByRole('region',{name:'Site changes'}).waitFor()
  assert.ok(await dialog.getByRole('button',{name:'Close'}).evaluate(el=>el===document.activeElement))
  if(extra) {
    await press('Tab')
    assert.ok(await dialog.getByRole('button',{name:'Publish page'}).evaluate(el=>el===document.activeElement))
  }
  await press('Tab')
  assert.ok(await dialog.getByRole('button',{name:'Publish site'}).evaluate(el=>el===document.activeElement))
  await press('Enter')
  await page.getByRole('status').filter({hasText:'Site published'}).waitFor()
  await page.goto(origin+'/about')
  await page.getByText(original+addition,{exact:true}).waitFor()
})

test('writing keeps AltGr, Option and composition while shortcuts still work from Layers',async t=>{
  const {page}=await workshop(t)
  const text=page.locator('#canvas .copy').filter({hasText:'bright little room'})
  await text.dblclick()
  const original=await text.innerText()
  const altGr={ctrlKey:true,altKey:true}
  const option={shiftKey:true,altKey:true}
  for(const init of [
    {...altGr,key:'@',code:'Digit2'},{...option,key:'€',code:'Digit2'},
    {...altGr,key:'ó',code:'KeyO'},{...option,key:'Ø',code:'KeyO'},
    {...altGr,key:'ƒ',code:'KeyF'},{...altGr,key:'f',code:'KeyF',modifierAltGraph:true},
    {...altGr,key:'µ',code:'KeyM'},{...altGr,key:'M',code:'KeyM',shiftKey:true,isComposing:true},
    {...altGr,key:'f',code:'KeyF',isComposing:true}
  ]) {
    const allowed=await text.evaluate((el,init)=>el.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,...init})),init)
    assert.ok(allowed,init.key+' must reach the browser')
    assert.ok(await text.evaluate(el=>el instanceof HTMLElement && el.isContentEditable && el===document.activeElement))
  }
  assert.equal(await text.innerText(),original)
  await page.keyboard.press('End')
  await page.keyboard.press('Control+Alt+f')
  await page.getByRole('dialog',{name:'Add footnote'}).waitFor()
  await page.keyboard.press('Escape')
  // Chromium can still dispatch keys to the textarea while the dialog closes.
  await page.waitForFunction(()=>!document.activeElement?.closest('dialog'))
  await page.keyboard.press('Shift+Alt+o')
  await page.locator('[role=treeitem][aria-selected=true]:focus').waitFor()
  await page.keyboard.press('Shift+Alt+2')
  await page.locator('#canvas .heading').filter({hasText:original}).waitFor()
  await page.keyboard.press('Control+Alt+0')
  await page.locator('#canvas .paragraph').filter({hasText:original}).waitFor()
})

function contrast(el:Element) {
  const luminance=(value:string)=>{
    const [r,g,b]=value.match(/\d+/g)!.slice(0,3).map(channel=>{
      const x=Number(channel)/255
      return x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4
    })
    return 0.2126*r+0.7152*g+0.0722*b
  }
  const bg=el.closest('.number,.device-note,#sidebar')!
  return (luminance(getComputedStyle(bg).backgroundColor)+0.05)/(luminance(getComputedStyle(el).color)+0.05)
}

test('forced colours retain masked icons, selected controls and keyboard focus',async t=>{
  const {page,origin}=await workshop(t)
  const icons=async(selectors:string[])=>{
    for(const selector of selectors) {
      const image=await page.locator(selector).first().screenshot()
      const pixels=await sharp(image).greyscale().raw().toBuffer()
      assert.ok(Math.max(...pixels)-Math.min(...pixels)>60,selector+' is blank')
    }
  }
  const background=(selector:string)=>page.locator(selector).first().evaluate(el=>getComputedStyle(el).backgroundColor)
  await page.keyboard.press('Shift+Alt+o')
  await page.keyboard.press('ArrowDown')
  for(const colorScheme of ['light','dark'] as const) {
    await page.emulateMedia({forcedColors:'active',colorScheme})
    await icons(['#rail .active .icon','#views .active .icon','#views button:not(.active) .icon','#collaboration i','.layer.active > .icon'])
    assert.notEqual(await background('#views .active'),await background('#views button:not(.active)'))
    assert.notEqual(await background('.layer.active'),await background('.layer:not(.active)'))
    assert.equal(await page.locator('[role=treeitem]:focus-visible > .layer').evaluate(el=>getComputedStyle(el).outlineStyle),'solid')
  }
  const width=page.locator('#canvas-width')
  await width.fill('390')
  await width.press('Enter')
  assert.equal(await page.locator('#views [aria-pressed=true]').getAttribute('data-action'),'device:Mobile')
  await page.goto(origin+'/admin/media')
  await icons(['#sections [aria-current=page] .mi','#sections a:not([aria-current]) .mi','[data-ml=grid] i','[data-ml=list] i'])
  assert.notEqual(await background('[data-ml=grid]'),await background('[data-ml=list]'))
  assert.notEqual(await background('#sections [aria-current=page]'),await background('#sections a:not([aria-current])'))
  await page.emulateMedia({forcedColors:null,colorScheme:null})
  const ratio=await page.locator('.nav-title').first().evaluate(contrast)
  assert.ok(ratio>=4.5,'Dashboard label contrast '+ratio)
})

test('layer actions, multi-selection and pointer drag share the same selection and undo history',async t=>{
  const {page}=await workshop(t)
  const tree=page.getByRole('tree')
  const heading=tree.getByRole('treeitem',{name:/^Heading/})
  const paragraph=tree.getByRole('treeitem',{name:/^Paragraph/})
  const button=tree.getByRole('treeitem',{name:/^Button/})
  const press=(key:string)=>page.keyboard.press(key)
  await press('Control+Alt+o')
  await press('Tab')
  assert.equal(await tree.locator(':focus').count(),0)
  await press('Shift+Tab')
  assert.equal(await tree.locator(':focus').count(),1)
  await press('ArrowRight')
  await press('ArrowDown')
  await press('ArrowDown')
  await press('ArrowRight')
  assert.ok(await heading.evaluate(el=>el===document.activeElement))
  await press('Enter')
  await press('Shift+ArrowDown')
  assert.equal(await tree.getByRole('treeitem',{selected:true}).count(),2)
  assert.ok(await paragraph.evaluate(el=>el===document.activeElement))
  assert.equal(await page.locator('#layer-status').innerText(),'2 layers selected')
  await press('Alt+ArrowDown')
  assert.deepEqual(await tree.getByRole('treeitem',{name:'Column two'}).getByRole('group').locator('.truncate').allTextContents(),['Button','Heading','Paragraph'])
  await press('Control+z')
  await press('Escape')
  assert.equal(await tree.getByRole('treeitem',{selected:true}).count(),1)
  await press('Shift+F10')
  const menu=page.getByRole('menu')
  await menu.waitFor()
  assert.ok(await menu.getByRole('menuitem',{name:'Hide Paragraph'}).isVisible())
  await press('Escape')
  assert.ok(await paragraph.evaluate(el=>el===document.activeElement))
  await button.locator('.layer').dragTo(heading.locator('.layer'),{targetPosition:{x:60,y:4}})
  assert.equal(await page.locator('#layer-status').innerText(),'Moved. Button, 1 of 3.')
  assert.equal(await button.getAttribute('aria-selected'),'true')
  await press('Control+z')
  assert.equal(await page.locator('#layer-status').innerText(),'Undo. Paragraph, 2 of 3.')
  await page.getByText('Saved',{exact:true}).waitFor()
  await page.reload()
  await page.getByRole('tree').waitFor()
  assert.deepEqual(await tree.getByRole('treeitem',{name:'Column two'}).getByRole('group').locator('.truncate').allTextContents(),['Heading','Paragraph','Button'])
})

test('editing preserves the text around a double click and controls have visible, usable targets',async t=>{
  const {page}=await workshop(t)
  const tree=page.getByRole('tree')
  const press=(key:string)=>page.keyboard.press(key)
  const toggle=tree.locator('[title="Collapse Columns"]')
  const visibility=tree.locator('[title="Hide Columns"]')
  for (const control of [toggle,visibility]) {
    const box=await control.boundingBox()
    assert.ok(box && box.height>=24 && box.width>=24)
  }
  await visibility.click()
  assert.ok(await tree.getByRole('treeitem',{name:'Columns, Hidden globally'}).isVisible())
  await tree.locator('[title="Show Columns"]').click()
  await toggle.click()
  assert.equal(await tree.getByRole('treeitem',{name:'Columns'}).getAttribute('aria-expanded'),'false')
  await tree.locator('[title="Expand Columns"]').click()
  await press('Shift+Alt+o')
  const ring=()=>page.locator(':focus').evaluate(el=>getComputedStyle(el).outlineStyle)
  for (const name of ['Resize width','Resize minimum height']) {
    const slider=page.getByRole('slider',{name,exact:true})
    for(let i=0;i<15 && !await slider.evaluate(el=>el===document.activeElement);i++) await press('Tab')
    assert.ok(await slider.evaluate(el=>el===document.activeElement))
    assert.equal(await ring(),'solid')
  }
  for(const selector of ['.number span','.device-note']) {
    const ratio=await page.locator('#right '+selector).first().evaluate(contrast)
    assert.ok(ratio>=4.5,selector+' contrast '+ratio)
  }
  const text=page.locator('#canvas .copy').filter({hasText:'bright little room'})
  const original=await text.innerText()
  await text.dblclick({position:{x:45,y:10}})
  const offset=await text.evaluate(el=>{
    const selection=document.getSelection()!
    return selection.isCollapsed && el.contains(selection.anchorNode)?selection.anchorOffset:-1
  })
  assert.ok(offset>0 && offset<original.length)
  await page.keyboard.type('!')
  assert.equal(await text.innerText(),original.slice(0,offset)+'!'+original.slice(offset))
})

test('nest Romy Park’s paragraph from Layers and Block actions with focus, status and one-step Undo',async t=>{
  const {page}=await workshop(t)
  const press=(key:string)=>page.keyboard.press(key)
  await press('Control+k')
  await page.keyboard.type('bright little room')
  await press('Enter')
  const tree=page.getByRole('tree',{name:'Layers'})
  const paragraph=tree.getByRole('treeitem',{name:/^Paragraph.*bright little room/})
  const column=tree.getByRole('treeitem',{name:'Column two'})
  async function position(level:number,message:string) {
    assert.ok(await paragraph.evaluate(el=>el===document.activeElement))
    assert.equal(await paragraph.getAttribute('aria-selected'),'true')
    assert.equal(await paragraph.getAttribute('aria-level'),String(level))
    assert.equal(await page.locator('#layer-status').textContent(),message)
  }
  await press('Alt+Shift+ArrowLeft')
  await position(2,'Moved out of Column two. Paragraph, 3 of 3.')
  await press('Control+z')
  await position(3,'Undo. Paragraph, 2 of 3.')
  await press('Shift+F10')
  const menu=page.getByRole('menu',{name:'Block actions'})
  assert.ok(await menu.getByRole('menuitem',{name:'Move into previous container'}).isDisabled())
  await menu.getByRole('menuitem',{name:'Move out of container'}).press('Enter')
  await position(2,'Moved out of Column two. Paragraph, 3 of 3.')
  await press('Alt+Shift+ArrowRight')
  await position(3,'Moved into Column two. Paragraph, 3 of 3.')
  await press('Alt+ArrowUp')
  await position(3,'Moved. Paragraph, 2 of 3.')
  assert.deepEqual(await column.getByRole('group').locator('.layer .truncate').allTextContents(),['Heading','Paragraph','Button'])
  await press('Alt+Shift+ArrowLeft')
  await page.getByRole('button',{name:'Layer actions',exact:true}).click()
  await menu.getByRole('menuitem',{name:'Move into previous container'}).click()
  await position(3,'Moved into Column two. Paragraph, 3 of 3.')
  await press('Control+z')
  await position(2,'Undo. Paragraph, 3 of 3.')
  await press('Control+Shift+z')
  await position(3,'Redo. Paragraph, 3 of 3.')
})

test('the 360px toolbar shows unsaved, saving, failed and saved states without moving Publish off screen',async t=>{
  const {page}=await workshop(t)
  await page.setViewportSize({width:360,height:800})
  const region=page.locator('#status')
  const state=async(text:string,icon:string)=>{
    await region.getByText(text,{exact:true}).waitFor()
    assert.equal(await region.getAttribute('data-icon'),icon)
    assert.ok(await region.evaluate(el=>{
      const text=el.querySelector('span')!.getBoundingClientRect()
      const publish=document.querySelector('[data-action=publish]')!.getBoundingClientRect()
      return text.width>20 && text.height>8 && text.x>=0 && text.bottom<=54 && publish.right<=innerWidth
    }))
  }
  await state('Saved','cloud-check')
  const release=Promise.withResolvers<void>()
  await page.route('**/api/draft',async route=>{
    await release.promise
    await route.fulfill({status:500,json:{error:'Could not save this draft.'}})
  },{times:1})
  await page.keyboard.press('Control+k')
  await page.keyboard.type('bright little room')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Alt+Shift+ArrowLeft')
  await state('Unsaved','pencil-line')
  assert.equal(await page.locator(':focus').getAttribute('aria-level'),'2')
  await state('Saving','cloud-upload')
  release.resolve()
  await state('Save failed','cloud-alert')
  await page.keyboard.press('Control+s')
  await state('Saved','cloud-check')
})
