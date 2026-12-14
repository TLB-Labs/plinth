import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium,type Page} from 'playwright'
import {createCMS} from '../../server.ts'
import {block,newPage} from '../../public/blocks/model.ts'
import type {CookieConsent} from '../../types/content.ts'
import type {EditorState} from '../../types/admin.ts'
import {port} from '../helpers/http.ts'

const settings:CookieConsent={
  mode:'basic',title:'Your privacy',notice:'Decide how we measure visits.',container:'GTM-TEST123',
  categories:[
    {key:'necessary',label:'Necessary',description:'Remember your decisions.',services:[]},
    {key:'analytics_storage',label:'Analytics',description:'Measure site usage.',services:[]},
    {key:'session_replay',label:'Replay',description:'Review visits.',services:[{
      name:'Example replay',purpose:'Review clicks in this example.',storage:'example_replay',retention:'One day',
      url:'https://vendor.example/policy'
    }]}
  ]
}
const key='plinth.consent.v1'
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true})
const state=(page:Page)=>page.evaluate(()=>{
  type Row={0?:string;1?:string;2?:Record<string,string>;event?:string;plinth_consent?:Record<string,string>}
  const data=(window as Window & {dataLayer?:Row[]}).dataLayer || []
  return {commands:data.map(row=>row.event || row[1]),defaults:data[0]?.[2],
    update:data.findLast(row=>row[1]==='update')?.[2],choices:data.findLast(row=>row.event==='plinth_consent_update')?.plinth_consent}
})
test('public choices gate GTM, disclose custom services and track consent separately from server counts',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-choices-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  async function publish(consent:CookieConsent) {
    const {site,version}:EditorState=await (await fetch(origin+'/api/site')).json()
    const privacy=newPage('Privacy','privacy',[block('cookie-details')])
    site.pages=[site.pages[0],privacy]
    site.settings={...site.settings,pageCounts:true,consent,privacyPageId:privacy.id}
    const result=await fetch(origin+'/api/publish',{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify({site,version})})
    assert.equal(result.status,200,await result.text())
  }
  await publish(settings)
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const context=await browser.newContext({viewport:{width:360,height:740},serviceWorkers:'block'})
  context.setDefaultTimeout(6000)
  const network:string[]=[],errors:string[]=[]
  context.on('weberror',e=>errors.push(e.error().message))
  // Stand in for an owner-configured container. Never send test data to an external host.
  await context.route('**/*',async route=>{
    const url=new URL(route.request().url())
    if(url.origin===origin) return route.continue()
    network.push(url.href)
    if(url.href!=='https://www.googletagmanager.com/gtm.js?id=GTM-TEST123') return route.abort()
    return route.fulfill({contentType:'application/javascript',body:`
      const layer=window.dataLayer
      function onConsent(row) {
        if(row.event==='plinth_consent_update' && row.plinth_consent.session_replay==='granted') document.body.dataset.replay='active'
      }
      layer.forEach(onConsent)
      const push=layer.push.bind(layer)
      layer.push=(...rows)=>{rows.forEach(onConsent);return push(...rows)}
      document.body.dataset.container='ready'
    `})
  })
  const page=await context.newPage()
  await page.goto(origin+'/')
  const banner=page.locator('.plinth-cookies aside')
  const dialog=page.getByRole('dialog',{name:'Cookie settings'})
  await banner.waitFor()
  assert.equal(await banner.getByRole('link',{name:'Privacy policy'}).getAttribute('href'),'/privacy')
  assert.deepEqual(network,[])
  const defaults=await state(page)
  assert.equal(defaults.commands[0],'default')
  for(const name of ['analytics_storage','ad_storage','ad_user_data','ad_personalization']) assert.equal(defaults.defaults?.[name],'denied')
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),null)
  const reject=button(page,'Reject all'),accept=button(page,'Accept all'),open=button(page,'Cookie settings')
  const first=await reject.boundingBox(),second=await accept.boundingBox()
  assert.ok(first && second && Math.abs(first.width-second.width)<1 && first.height===second.height)
  await button(page,'Services and choices').click()
  assert.equal(await dialog.getByRole('checkbox').count(),2)
  assert.equal(await dialog.locator('input:checked').count(),0)
  await dialog.getByText('Services · Example replay').click()
  await dialog.getByText('One day').waitFor()
  assert.equal(await dialog.getByRole('link',{name:'Privacy policy for Example replay'}).getAttribute('href'),'https://vendor.example/policy')
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth))
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360)
  await dialog.getByRole('checkbox',{name:'Replay'}).check()
  await page.keyboard.press('Escape')
  await reject.click()
  await page.reload()
  await open.waitFor()
  assert.deepEqual(network,[])
  assert.equal((await state(page)).choices?.session_replay,'denied')
  await open.press('Enter')
  assert.equal(await dialog.locator('input:checked').count(),0)
  await dialog.getByRole('checkbox',{name:'Analytics'}).check()
  await button(page,'Save choices').click()
  await page.locator('body[data-container=ready]').waitFor()
  assert.equal(network.length,1)
  const analytics=await state(page)
  assert.equal(analytics.update?.analytics_storage,'granted')
  assert.equal(analytics.update?.ad_user_data,'denied')
  assert.equal(analytics.update?.ad_personalization,'denied')
  assert.equal(analytics.update?.ad_storage,'denied')
  assert.equal(analytics.choices?.session_replay,'denied')
  assert.equal(await page.locator('[data-replay]').count(),0)
  await page.goto(origin+'/privacy')
  await page.locator('body[data-container=ready]').waitFor()
  const remembered=await state(page)
  assert.ok(remembered.commands.indexOf('update')<remembered.commands.indexOf('gtm.js'))
  assert.equal(remembered.choices?.analytics_storage,'granted')
  await page.locator('.cookie-details').getByText('Review clicks in this example.').waitFor()
  await page.locator('.cookie-details').getByRole('button',{name:'Cookie settings'}).click()
  await dialog.getByRole('checkbox',{name:'Replay'}).check()
  await button(page,'Save choices').click()
  await page.locator('body[data-replay=active]').waitFor()
  assert.equal(network.length,2)
  const other=await context.newPage()
  await other.goto(origin+'/')
  await other.locator('body[data-replay=active]').waitFor()
  await page.locator('.plinth-cookies [data-cookie-open]').click()
  await Promise.all([other.waitForEvent('load'),page.waitForEvent('load'),reject.click()])
  for(const tab of [page,other]) {
    assert.equal(await tab.locator('body[data-container],body[data-replay]').count(),0)
    assert.equal((await state(tab)).choices?.session_replay,'denied')
  }
  await other.close()
  assert.equal(network.length,3)
  await page.goto(origin+'/')
  await open.click()
  await accept.click()
  await page.locator('body[data-replay=active]').waitFor()
  assert.equal((await state(page)).update?.ad_storage,'denied')
  await page.evaluate(key=>{
    const saved=JSON.parse(localStorage.getItem(key)!)
    localStorage.setItem(key,JSON.stringify({...saved,expires:Date.now()-1}))
  },key)
  await page.reload()
  await banner.waitFor()
  assert.equal(network.length,4)
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),null)
  await reject.click()
  await publish({...settings,notice:'New purpose for this site.'})
  await page.reload()
  await banner.waitFor()
  assert.equal(network.length,4)
  await publish({...settings,mode:'advanced'})
  await page.goto(origin+'/')
  await page.locator('body[data-container=ready]').waitFor()
  await banner.getByText(/cookieless requests/).waitFor()
  const advanced=await state(page)
  assert.equal(advanced.commands[0],'default')
  assert.ok(advanced.commands.includes('gtm.js'))
  assert.equal(advanced.defaults?.ad_storage,'denied')
  assert.equal(advanced.update,undefined)
  assert.equal(network.length,5)
  await publish({...settings,container:undefined})
  await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new Error('Storage blocked')}}))
  await page.reload()
  await accept.click()
  await open.waitFor()
  await page.reload()
  await banner.waitFor()
  assert.equal(network.length,5)
  await publish({...settings,mode:'off'})
  await page.reload()
  assert.equal(await page.locator('.plinth-cookies,script[src*="cookie-controls"]').count(),0)
  assert.equal((await state(page)).commands.length,0)
  assert.deepEqual(errors,[])
})
