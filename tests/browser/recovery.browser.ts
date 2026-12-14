import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {block} from '../../public/blocks/model.ts'
import type {EditorState} from '../../types/admin.ts'
import {port,publishSite} from '../helpers/http.ts'

test('an owner can sign in, download the intact draft and review a dependency before removing it in safe mode',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-recovery-'))
  const server=createCMS(dir,{starter:'blank'})
  const owner={email:'recovery@example.test',name:'Site owner',password:'local recovery test password'}
  try {
    await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
    const origin='http://127.0.0.1:'+port(server)
    const write=(action:string,body:object)=>fetch(origin+'/api/'+action,{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify(body)})
    const {site,version}:EditorState=await (await fetch(origin+'/api/site')).json()
    site.plugins=['Quote']
    site.pluginSettings={Quote:{caption:'Private setting'}}
    site.pages[0].children=[block('paragraph',{text:'Keep me'}),block('plugin-Quote',{text:'Original quotation'})]
    assert.equal((await publishSite(origin,{site,version})).status,200)
    assert.equal((await write('account/setup',owner)).status,201)
  } finally {
    await new Promise<void>(done=>server.close(()=>done()))
  }
  const child=spawn(process.execPath,['server.ts'],{env:{...process.env,PLINTH_DATA:dir,PLINTH_SAFE_MODE:'1',PORT:'0'}})
  const done=once(child,'exit')
  t.after(async()=>{child.kill();await done;rmSync(dir,{recursive:true,force:true})})
  const [line]=await Promise.race([once(child.stdout,'data'),done])
  const origin=String(line).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
  assert.ok(origin)
  assert.equal((await fetch(origin+'/api/live')).status,200)
  assert.equal((await fetch(origin+'/api/ready')).status,503)
  assert.equal((await fetch(origin+'/api/site')).status,401)
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:390,height:844}})
  const errors:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  page.setDefaultTimeout(7000)
  await page.goto(origin+'/admin/plugins')
  await page.getByLabel('Email address').fill(owner.email)
  await page.getByLabel('Password',{exact:true}).fill(owner.password)
  await page.getByRole('button',{name:'Sign in',exact:true}).click()
  const panel=page.getByRole('region',{name:'Plugin recovery'})
  await panel.getByText('Visitors see a maintenance message').waitFor()
  assert.match(await panel.innerText(),/safe mode/i)
  assert.equal(await panel.getByRole('button',{name:'Retry live release'}).count(),0)
  assert.equal((await page.request.post(origin+'/api/retry-release',{headers:{origin,'x-plinth':'editor'}})).status(),409)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
  const [file]=await Promise.all([page.waitForEvent('download'),panel.getByRole('link',{name:'Download draft'}).click()])
  const saved:Pick<EditorState,'site'>=JSON.parse(readFileSync(await file.path(),'utf8'))
  assert.equal(saved.site.pluginSettings?.Quote.caption,'Private setting')
  assert.equal(saved.site.pages[0].children[1].text,'Original quotation')
  await panel.getByRole('button',{name:'Review removal of Quote'}).click()
  const dialog=page.getByRole('dialog',{name:'Remove Quote from the draft?'})
  assert.match(await dialog.innerText(),/Home.*1/)
  await dialog.getByLabel('Type Quote to confirm removal').fill('Wrong')
  await dialog.getByRole('button',{name:'Remove from draft'}).click()
  await dialog.getByRole('alert').getByText(/Type the plugin ID/).waitFor()
  await dialog.getByLabel('Type Quote to confirm removal').fill('Quote')
  await Promise.all([page.waitForEvent('load'),dialog.getByRole('button',{name:'Remove from draft'}).click()])
  await panel.getByText(/safe mode · Published site$/i).waitFor()
  const state:EditorState=await (await page.request.get(origin+'/api/site')).json()
  assert.equal(state.version,2)
  assert.deepEqual(state.site.plugins,[])
  assert.equal(state.site.pages[0].children[0].text,'Keep me')
  assert.equal(state.site.pages[0].children.length,1)
  assert.equal((await fetch(origin)).status,503)
  assert.deepEqual(errors,[])
})

test('the translated editor distinguishes a rejected publication from a lost confirmation and explains retained pages',async t=>{
  const {serverPlugins}=await import('../../server/extensions/installed.ts')
  let reject=false
  serverPlugins.Quote={
    validatePublication(){if(reject) throw Error('PRIVATE_SENTINEL')},
    filterHTML(html,{path}) {if(reject && path==='/search') throw Error('PRIVATE_SENTINEL');return html}
  }
  const dir=mkdtempSync(join(tmpdir(),'plinth-translation-'))
  const server=createCMS(dir)
  t.after(async()=>{
    await new Promise<void>(done=>server.close(()=>done()))
    delete serverPlugins.Quote
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const {site,version}:EditorState=await (await fetch(origin+'/api/site')).json()
  const result=await publishSite(origin,{site,version})
  assert.equal(result.status,200)
  reject=true
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage()
  page.setDefaultTimeout(7000)
  await page.addInitScript(()=>localStorage.setItem('plinth:local-admin-language','fr'))
  await page.goto(origin+'/admin')
  async function publish() {
    await page.locator('[data-action="publish"]').click()
    await page.locator('[data-action="publish-one"]').click()
  }
  await publish()
  const warning=page.locator('.pc-warning')
  await warning.getByText('Échec de la publication',{exact:true}).waitFor()
  assert.match(await warning.innerText(),/Quote.*validation de la publication.*page précédente peut encore être publique/)
  assert.doesNotMatch(await warning.innerText(),/PRIVATE_SENTINEL/)
  await warning.getByRole('button',{name:'Fermer'}).click()
  await page.route('**/api/publish',route=>route.abort())
  await publish()
  await warning.getByText('Publication non confirmée',{exact:true}).waitFor()
  assert.match(await warning.innerText(),/page précédente peut encore être publique/)
  assert.doesNotMatch(await warning.innerText(),/dernières pages valides/)
  assert.equal((await fetch(origin+'/search?q=test')).status,503)
  await page.goto(origin+'/admin/plugins')
  const panel=page.getByRole('region',{name:'Récupération des extensions'})
  await panel.getByText('Les dernières pages valides restent en ligne').waitFor()
  assert.match(await panel.innerText(),/redémarrez Plinth/)
  assert.match(await panel.innerText(),/filtrage HTML · Site publié/)
  assert.doesNotMatch(await panel.innerText(),/PRIVATE_SENTINEL/)
  assert.match(await panel.innerText(),/Fichier du projet/)
  reject=false
  await panel.getByRole('button',{name:'Réessayer la version en ligne'}).click()
  await panel.getByRole('status').filter({hasText:'Pages publiées régénérées'}).waitFor()
  assert.equal((await fetch(origin+'/search?q=test')).status,200)
  await panel.getByRole('link',{name:'Recharger les extensions'}).click()
  await page.getByRole('heading',{name:'Extensions',exact:true}).waitFor()
  assert.equal(await panel.count(),0)
})

test('after the final schedule failure an administrator can retry by keyboard and verify the live pages',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.UTC(2027,0,1)})
  const {serverPlugins}=await import('../../server/extensions/installed.ts')
  let broken=false
  serverPlugins.Quote={filterHTML(html){if(broken) throw Error('PRIVATE_SENTINEL');return html}}
  const dir=mkdtempSync(join(tmpdir(),'plinth-retry-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    await new Promise<void>(done=>server.close(()=>done()))
    delete serverPlugins.Quote
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const {site,version}:EditorState=await (await fetch(origin+'/api/site')).json()
  site.name='Unser Studio'
  site.plugins=['Quote']
  site.settings={language:'de'}
  site.pages.push({id:'event',title:'Opening day',type:'post',slug:'event',children:[],publishAt:new Date(Date.now()+60000).toISOString()})
  assert.equal((await publishSite(origin,{site,version})).status,200)
  broken=true
  t.mock.timers.tick(60000)
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:360,height:800}})
  page.setDefaultTimeout(5000)
  assert.equal((await page.goto(origin+'/event'))?.status(),503)
  assert.equal(await page.locator('html').getAttribute('lang'),'de')
  const main=page.getByRole('main')
  await main.getByRole('heading',{level:1,name:'Diese Seite ist vorübergehend nicht verfügbar'}).waitFor()
  assert.match(await main.innerText(),/Unser Studio/)
  assert.doesNotMatch(await main.innerText(),/Quote|PRIVATE_SENTINEL/)
  await page.goto(origin+'/admin/plugins')
  const panel=page.getByRole('region',{name:'Plugin recovery'})
  await panel.getByText('Visitors see a maintenance message').waitFor()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
  const retry=panel.getByRole('button',{name:'Retry live release'})
  await panel.getByRole('link',{name:'Download draft'}).focus()
  await page.keyboard.press('Tab')
  assert.ok(await retry.evaluate(button=>button===document.activeElement))
  await page.keyboard.press('Enter')
  await panel.getByRole('status').filter({hasText:'The rebuild failed. Visitors still see a maintenance message.'}).waitFor()
  assert.ok(await retry.evaluate(button=>button===document.activeElement))
  broken=false
  await page.keyboard.press('Enter')
  const success=panel.getByRole('status').filter({hasText:'Published pages rebuilt.'})
  await success.waitFor()
  assert.ok(await success.evaluate(node=>node===document.activeElement))
  assert.equal((await page.goto(origin+'/event'))?.status(),200)
})
