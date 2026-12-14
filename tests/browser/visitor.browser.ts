import assert from 'node:assert/strict'
import {cpSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import type {Site} from '../../types/content.ts'
import {port} from '../helpers/http.ts'

test('published journal cards use their own widths and keyboard focus clears the consent controls',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-journal-'))
  const project=join(import.meta.dirname,'../../docs/content/projects/tide-table')
  cpSync(join(project,'uploads'),join(dir,'uploads'),{recursive:true})
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const {site}:{site:Site}=JSON.parse(readFileSync(join(project,'with-plugins.json'),'utf8'))
  site.settings={...site.settings,consent:{mode:'basic',title:'Your privacy',notice:'Choose whether we can measure your visits.',
    categories:[{key:'necessary',label:'Necessary',description:'Save your choice.',services:[]}]}}
  const release=await fetch(origin+'/api/publish',{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify({site,version:0})})
  assert.ok(release.ok,await release.text())
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  for(const deviceScaleFactor of [1,2]) {
    const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor})
    page.setDefaultTimeout(6000)
    const requested:string[]=[]
    page.on('request',request=>requested.push(new URL(request.url()).pathname))
    await page.goto(origin+'/')
    const images=page.locator('main .featured-image img')
    await images.last().scrollIntoViewIfNeeded()
    const photos=await images.evaluateAll(async nodes=>Promise.all(nodes.map(async node=>{
      const img=node as HTMLImageElement
      await img.decode()
      return {width:Math.round(img.getBoundingClientRect().width),src:new URL(img.src).pathname,current:new URL(img.currentSrc).pathname}
    })))
    assert.deepEqual(photos.map(img=>img.width),[709,240,240])
    assert.equal(photos[0].current,deviceScaleFactor===1?'/uploads/sizes/768'+photos[0].src+'.webp':photos[0].src)
    for(const card of photos.slice(1)) {
      assert.equal(card.current,'/uploads/sizes/'+240*deviceScaleFactor+card.src+'.webp')
      assert.ok(!requested.includes(card.src),'Cold load must not fetch the original '+card.src)
    }
    await page.close()
  }
  const phone=await browser.newPage({viewport:{width:360,height:800}})
  phone.setDefaultTimeout(6000)
  await phone.goto(origin+'/')
  const banner=phone.locator('.plinth-cookies aside')
  await banner.waitFor()
  for(const role of ['banner','navigation','main','contentinfo'] as const) assert.equal(await phone.getByRole(role).count(),1)
  await phone.keyboard.press('Tab')
  assert.equal(await phone.locator(':focus').innerText(),'Skip to content')
  await phone.keyboard.press('Enter')
  assert.ok(await phone.getByRole('main').evaluate(el=>el.matches(':focus')))
  await phone.keyboard.press('Tab')
  assert.ok(await phone.locator('main :focus').count())
  await phone.goto(origin+'/about')
  await banner.waitFor()
  await phone.keyboard.press('Tab')
  await phone.keyboard.press('Tab')
  assert.ok(await banner.locator(':focus').count())
  for(let i=0;i<30;i++) {
    await phone.keyboard.press('Tab')
    const focus=await phone.evaluate(()=>{
      const el=document.activeElement!
      const rect=el.getBoundingClientRect()
      const hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)
      return {name:el.outerHTML.slice(0,100),visible:el.matches(':focus-visible') && el.contains(hit),footer:el.matches('footer a:last-child.link')}
    })
    assert.ok(focus.visible,focus.name)
    if(focus.footer) return
  }
  assert.fail('Expected to reach the last footer link with the banner still open')
})
