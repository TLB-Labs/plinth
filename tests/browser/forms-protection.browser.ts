import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {themes} from '../../server/extensions/installed.ts'
import {block,section} from '../../public/blocks/model.ts'
import type {EditorState} from '../../types/admin.ts'
import {port,publishSite} from '../helpers/http.ts'

const scripts={
  turnstile:'https://challenges.cloudflare.com/turnstile/v0/api.js',
  recaptcha:'https://www.google.com/recaptcha/api.js',
  hcaptcha:'https://js.hcaptcha.com/1/api.js'
}

// Exercise the callback contract without a provider account or any external traffic.
function widget(provider:string,screen:string) {
  return `(()=>{
    const url=new URL(document.currentScript.src)
    const provider=`+JSON.stringify(provider)+`
    const widgets=new Map()
    let sequence=0
    window[provider==='recaptcha'?'grecaptcha':provider]={
      render(host,options) {
        if(options.sitekey!=='public-'+provider || provider==='turnstile' && options.action!=='plinth_forms') throw Error('Invalid config')
        const id=widgets.size
        const button=document.createElement('button')
        button.type='button'
        button.style.width=options.size==='compact'?'164px':'304px'
        button.textContent='Test '+options.size
        button.onclick=()=>options.callback('test-`+screen+`-'+provider+'-'+id+'-'+(++sequence))
        host.addEventListener('expire',options['expired-callback'])
        widgets.set(id,button)
        host.append(button)
        return id
      },
      reset(id){widgets.get(id).textContent='Retry check'},
      remove(id){widgets.get(id).remove()}
    }
    window[url.searchParams.get('onload')]()
  })()`
}

for(const theme of themes.Tailwind?['Forma','Tailwind']:['Forma']) test('public Forms protection on '+theme,async t=>{
  for(const provider of Object.keys(scripts)) {
    for(const [suffix,prefix] of [['_SITE_KEY','public-'],['_SECRET','private-']]) {
      const key='PLINTH_'+provider.toUpperCase()+suffix,original=process.env[key]
      t.after(()=>{if(original===undefined) delete process.env[key];else process.env[key]=original})
      process.env[key]=prefix+provider
    }
  }
  const dir=mkdtempSync(join(tmpdir(),'plinth-protection-'))
  const server=createCMS(dir,{starter:'blank',initialTheme:theme})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const local=fetch
  const calls:string[]=[]
  t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
    if(new URL(url).origin===origin) return local(url,init)
    const params=new URLSearchParams(String(init.body))
    const token=params.get('response') || ''
    calls.push(token)
    const success=params.get('secret')==='private-'+token.split('-')[2] && calls.length!==1
    return Response.json({success,hostname:'127.0.0.1',action:'plinth_forms'})
  })
  const {site,version}:EditorState=await (await local(origin+'/api/site')).json()
  site.plugins=['PlinthForms']
  site.pages[0].children=[section('Checks',[
    ...Object.keys(scripts).map(spam=>block('plugin-PlinthForms',{width:100,values:{title:spam,spam,steps:'true'}})),
    block('plugin-PlinthForms',{width:100,values:{title:'Second widget',spam:'turnstile'}}),
    block('plugin-PlinthForms',{width:100,values:{title:'Local'}})
  ])]
  const publish=()=>publishSite(origin,{site,version})
  delete process.env.PLINTH_TURNSTILE_SECRET
  const denied=await publish()
  assert.equal(denied.status,422)
  assert.match(await denied.text(),/configure both keys/)
  process.env.PLINTH_TURNSTILE_SECRET='private-turnstile'
  const release=await publish()
  assert.equal(release.status,200,await release.text())
  assert.doesNotMatch(await (await local(origin+'/')).text(),/private-(turnstile|recaptcha|hcaptcha)/)
  assert.doesNotMatch(await (await local(origin+'/api/site')).text(),/private-|public-turnstile|formSiteKey/)
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  for(const [screen,width] of [['desktop',1440],['mobile',360]] as const) {
    const mobile=screen==='mobile'
    const context=await browser.newContext({viewport:{width,height:800},hasTouch:mobile,serviceWorkers:'block'})
    context.setDefaultTimeout(6000)
    const network:string[]=[],errors:string[]=[]
    context.on('weberror',e=>errors.push(e.error().message))
    await context.route('**/*',route=>{
      const url=new URL(route.request().url())
      if(url.origin===origin) return route.continue()
      const provider=Object.entries(scripts).find(([,src])=>src===url.origin+url.pathname)?.[0]
      network.push(provider || url.href)
      if(!provider || url.searchParams.get('render')!=='explicit' ||
        provider==='hcaptcha' && url.searchParams.get('recaptchacompat')!=='off') return route.abort()
      if(!mobile && network.length===1) return route.abort()
      return route.fulfill({contentType:'application/javascript',body:widget(provider,screen)})
    })
    const page=await context.newPage()
    if(!mobile) {
      await page.goto(origin+'/admin')
      await page.locator('#canvas').getByRole('heading',{name:'turnstile',exact:true}).click()
      await page.getByRole('button',{name:'Content',exact:true}).click()
      assert.equal(await page.getByRole('combobox',{name:'Spam protection'}).inputValue(),'turnstile')
      await page.goto(origin+'/admin/preview?entry='+site.pages[0].id)
      const preview=page.getByRole('form',{name:'turnstile',exact:true})
      await preview.getByLabel('Online').check()
      await preview.getByRole('button',{name:'Send response'}).click()
      await preview.getByText(/Preview · No answers saved/).waitFor()
      assert.equal(await page.locator('[data-challenge],input[name=website]').count(),0)
      assert.deepEqual(calls,[])
    }
    await page.goto(origin+'/')
    const localForm=page.getByRole('form',{name:'Local',exact:true})
    assert.equal(await localForm.locator('[name=website]').getAttribute('tabindex'),'-1')
    assert.equal(await localForm.locator('[data-challenge]').count(),0)
    if(!mobile) {
      await localForm.getByLabel('Online').check()
      const trap=localForm.locator('[name=website]')
      await trap.evaluate(el=>(el as HTMLInputElement).value='filled')
      await localForm.getByRole('button',{name:'Send response'}).click()
      await localForm.getByText(/Verification failed/).waitFor()
      await trap.evaluate(el=>(el as HTMLInputElement).value='')
      await localForm.getByRole('button',{name:'Send response'}).click()
      await localForm.getByText(/Choose a quiet spot/).waitFor()
      assert.deepEqual(calls,[])
    }
    assert.deepEqual(network,[])
    for(const provider of Object.keys(scripts)) {
      const form=page.getByRole('form',{name:provider,exact:true})
      const check=form.locator('[data-challenge-load]')
      assert.ok(await check.isHidden())
      await form.getByLabel('Online').check()
      const send=form.getByRole('button',{name:'Send response'})
      assert.ok(await send.isDisabled())
      assert.ok(await send.evaluate(el=>Number(getComputedStyle(el).opacity)<1))
      if(mobile) await check.tap()
      else await check.click()
      if(!mobile && provider==='turnstile') {
        await form.getByText('Could not load verification. Please try again.').waitFor()
        await check.click()
      }
      const widget=form.locator('[data-challenge-widget]')
      const complete=widget.getByRole('button')
      await complete.waitFor()
      assert.equal(await complete.innerText(),mobile?'Test compact':'Test normal')
      assert.ok(await widget.evaluate(el=>el.scrollWidth<=el.clientWidth+1))
      await complete.click()
      assert.ok(await send.isEnabled())
      assert.equal(await send.evaluate(el=>getComputedStyle(el).opacity),'1')
      if(provider==='turnstile') {
        const other=page.getByRole('form',{name:'Second widget'})
        await other.locator('[data-challenge-load]').click()
        await other.locator('[data-challenge-widget] button').waitFor()
        assert.ok(await other.getByRole('button',{name:'Send response'}).isDisabled())
        await widget.dispatchEvent('expire')
        assert.ok(await send.isDisabled())
        await complete.click()
        if(!mobile) {
          await send.click()
          await form.getByText(/Verification failed/).waitFor()
          assert.ok(await send.isDisabled())
          assert.ok(await form.getByRole('status').evaluate(node=>node===document.activeElement))
          assert.ok(await form.getByLabel('Online').isChecked())
          await complete.click()
        }
      }
      await send.click()
      await form.getByText(/Choose a quiet spot/).waitFor()
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
    assert.deepEqual(network,[...(mobile?[]:['turnstile']),...Object.keys(scripts)])
    assert.deepEqual(errors,[])
    await context.close()
  }
  assert.equal(calls.length,7)
  const responses:unknown[]=await (await local(origin+'/api/form-inbox/PlinthForms')).json()
  assert.equal(responses.length,7)
  assert.doesNotMatch(JSON.stringify(responses),/private-|public-|test-mobile|test-desktop|website|challenge/)
})
