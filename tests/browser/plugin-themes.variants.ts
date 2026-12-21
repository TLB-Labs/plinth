import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium,type Locator} from 'playwright'
import sharp from 'sharp'
import {createCMS} from '../../server.ts'
import {themes} from '../../server/extensions/installed.ts'
import {block,newPage,section} from '../../public/blocks/model.ts'
import {officialPlugins} from '../../public/extensions/extensions.ts'
import type {EditorState} from '../../types/admin.ts'
import {port,publishSite} from '../helpers/http.ts'

const screens={desktop:{width:1440,height:900},mobile:{width:360,height:800}}

async function checkLayout(widget:Locator,mobile:boolean) {
  const fits=await widget.locator('[data-layout]').evaluate((el,stacked)=>{
    const first=el.children[0].getBoundingClientRect(),second=el.children[1].getBoundingClientRect()
    return stacked?second.top>=first.bottom:second.left>=first.right
  },mobile)
  assert.ok(fits,'The two panels should stack on phones and sit side by side on desktop.')
}

for(const theme of ['Forma','Tailwind']) test('all five official plugins under '+theme,async t=>{
  if(theme==='Tailwind') assert.ok(themes.Tailwind,
    'Build the Tailwind starter first with npm --prefix themes/tailwind ci && npm --prefix themes/tailwind run build')
  const dir=mkdtempSync(join(tmpdir(),'plinth-theme-'))
  const server=createCMS(dir,{starter:'blank',initialTheme:theme})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const {site,version}:EditorState=await (await fetch(origin+'/api/site')).json()
  assert.equal(site.theme,theme)
  site.plugins=[...officialPlugins]
  site.styles={...site.styles,paper:'#fffaf0',ink:'#152f32',accent:'#006a61',body:'Arial',heading:'Georgia'}
  const cssClass=theme==='Tailwind'?'tw:rounded-2xl tw:p-4 tw:@md:p-8':''
  const protection=await fetch(origin+'/api/protection',{method:'POST',headers:{origin,'x-plinth':'editor'},
    body:JSON.stringify({password:'private workshop notes'})})
  const {id}:{id:string}=await protection.json()
  site.pages.push({...newPage('Workshop notes','notes',[]),visibility:'password',passwordId:id})
  site.pages[0].children=[section('Try the tools',[
    block('heading',{text:'Field notes'}),
    block('paragraph',{text:'Observations from the coast'}),
    block('math',{formula:'x+1',size:26}),
    block('math',{formula:'x+'.repeat(80)+'x',size:26}),
    block('button',{text:'Read the log',href:'/'}),
    block('plugin-PlinthForms',{width:100,cssClass,values:{title:'Workshop guide',collect:'false',steps:'true'}}),
    block('plugin-PlinthCalculator',{width:100,cssClass,values:{tax:'20',fee:'10'}}),
    block('plugin-PlinthCharts',{width:100,cssClass,values:{title:'Visitor count',comparison:'Previous',field:'unusedmarker'}}),
    block('plugin-PlinthMaps',{width:100,cssClass}),
    block('plugin-PlinthMotion',{width:100,cssClass,values:{shape:'knot',description:'Blue knot',motion:'manual'}})
  ],{cssClass:'field-note'})]
  const release=await publishSite(origin,{site,version})
  assert.equal(release.status,200,await release.text())
  const [head,body]=(await (await fetch(origin)).text()).split('</head>')
  assert.doesNotMatch(body,/<style[ >]/)
  for(const key of officialPlugins) {
    const path=head.match(new RegExp('href="(/_plinth/[\\w-]{22}/plugins/'+key+'\\.css)"'))?.[1]
    assert.ok(path,key)
    const sheet=await fetch(origin+path)
    assert.equal(sheet.status,200)
    assert.match(sheet.headers.get('cache-control')||'',/immutable/)
    assert.match(sheet.headers.get('content-type')||'',/^text\/css/)
    assert.ok((await sheet.text()).includes('.site'))
  }
  const pageText=await (await fetch(origin+'/api/v1/pages/'+site.pages[0].id)).json()
  assert.match(pageText.item.content,/Observations from the coast/)
  assert.doesNotMatch(pageText.item.content,/unusedmarker/)
  const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
  t.after(()=>browser.close())

  await t.test('search, plugin and unlock buttons use contrasting ink and paper on both palettes',async t=>{
    const page=await browser.newPage({viewport:screens.mobile})
    t.after(()=>page.close())
    for(const path of ['/search?q=coast','/missing','/notes']) {
      await page.goto(origin+path)
      const form=page.locator('main .site-search')
      if(path==='/notes') {
        await page.getByLabel('Page password').fill('typing')
        assert.ok(await page.locator('label').filter({hasText:'Page password'}).isVisible())
      }
      for(const dark of [false,true]) {
        const colors=await form.evaluate((el,dark)=>{
          const site=el.closest<HTMLElement>('.site')!
          site.style.setProperty('--accent',dark?'#ceff1c':'#006a61')
          site.style.setProperty('--paper',dark?'black':'white')
          site.style.setProperty('--ink',dark?'white':'black')
          const plugin=document.createElement('button')
          plugin.className='ext-button'
          site.append(plugin)
          const styles=[el.querySelector('button')!,plugin].map(button=>{
            const {color,backgroundColor}=getComputedStyle(button)
            return [color,backgroundColor]
          })
          plugin.remove()
          return styles
        },dark)
        const pair=['rgb(255, 255, 255)','rgb(0, 0, 0)']
        if(dark) pair.reverse()
        assert.deepEqual(colors,[pair,pair],path)
      }
    }
  })

  for(const [name,viewport] of Object.entries(screens)) await t.test(name,async t=>{
    const mobile=name==='mobile'
    const page=await browser.newPage({viewport,hasTouch:mobile,reducedMotion:'reduce'})
    t.after(()=>page.close())
    page.setDefaultTimeout(10000)
    const errors:string[]=[]
    page.on('pageerror',error=>errors.push(error.message))
    page.on('console',message=>{if(message.type()==='error') errors.push(message.text())})
    await page.route('**/*',route=>{
      if(route.request().url().startsWith(origin+'/')) return route.continue()
      errors.push(route.request().url())
      return route.abort()
    })
    await page.goto(origin+'/')
    await page.evaluate(()=>document.fonts.ready)
    const sectionRoot=page.locator('.site .node.section.field-note')
    for(const name of ['heading','paragraph','button','plugin-PlinthCharts']) {
      assert.equal(await sectionRoot.locator('.node.'+name).count(),1,name)
    }
    const tokens=await sectionRoot.evaluate(el=>['paper','ink','accent','body','display'].map(key=>
      getComputedStyle(el).getPropertyValue('--'+key).trim()))
    assert.deepEqual(tokens,['#fffaf0','#152f32','#006a61','Arial','Georgia'])
    const activate=(target:Locator)=>mobile?target.tap():target.click()
    const equations=page.getByRole('region',{name:'Equation'})
    await page.locator('.math[tabindex="-1"]').waitFor()
    assert.equal(await equations.first().getAttribute('tabindex'),'-1')
    const wideEquation=equations.last()
    assert.equal(await wideEquation.getAttribute('tabindex'),'0')
    await wideEquation.press('ArrowRight')
    await page.waitForFunction(()=>document.activeElement?.matches('.math:focus-visible') && document.activeElement.scrollLeft>0)
    assert.equal(await wideEquation.evaluate(el=>getComputedStyle(el).outlineStyle),'solid')
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),viewport.width)
    const form=page.getByRole('form',{name:'Workshop guide'})
    await form.getByLabel('In person').check()
    await activate(form.getByRole('button',{name:'Next'}))
    await form.getByLabel('Morning').waitFor()
    await activate(form.getByRole('button',{name:'Back'}))
    await form.getByLabel('Online').check()
    const submit=form.getByRole('button',{name:'Show result'})
    assert.ok(await submit.evaluate(el=>{
      const style=getComputedStyle(el)
      return style.color!==style.backgroundColor && style.backgroundColor!=='rgba(0, 0, 0, 0)' && el.clientHeight>=32
    }))
    if(!mobile) {
      await form.getByLabel('Online').press('Tab')
      assert.ok(await submit.evaluate(el=>el.matches(':focus-visible')))
      for(const background of ['white','black','forced']) {
        if(background==='forced') {
          await page.emulateMedia({forcedColors:'active'})
          assert.equal(await submit.evaluate(el=>getComputedStyle(el).borderTopStyle),'solid')
        }
        await form.evaluate((el,color)=>{el.style.backgroundColor=color},background==='forced'?'Canvas':background)
        const {x,y,width}=(await submit.boundingBox())!
        // Sample the focus ring just above the straight edge of the button.
        const clip={x:Math.floor(x+width/2),y:Math.floor(y)-8,width:1,height:8}
        const pixels=await sharp(await page.screenshot({clip})).greyscale().raw().toBuffer()
        const contrasting=pixels.filter(value=>pixels[0]>128?value<128:value>160)
        assert.ok(contrasting.length>=2,background+' focus ring: '+pixels.join(','))
      }
      await page.emulateMedia({forcedColors:null})
      await form.evaluate(el=>el.style.removeProperty('background-color'))
    }
    await activate(submit)
    await form.getByText(/Choose a quiet spot/).waitFor()
    await activate(form.getByRole('button',{name:'Start again'}))

    const quote=page.locator('.plinth-calculator')
    await checkLayout(quote,mobile)
    await quote.getByRole('combobox',{name:'Service'}).selectOption({index:1})
    assert.equal(await quote.locator('[data-selected]').innerText(),'On-site workshop · £120.00 per unit')
    assert.ok(await quote.locator('[data-selected]').evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1))
    await quote.getByRole('spinbutton',{name:'Hours'}).fill('3')
    await quote.getByRole('checkbox',{name:/Written report/}).check()
    assert.equal(await quote.locator('[data-total]').innerText(),'£486.00')

    const chart=page.locator('.plinth-chart')
    await chart.locator('[data-point][tabindex="0"]').press('End')
    const last=chart.getByRole('button',{name:/May · Visitors/})
    assert.ok(await last.evaluate(el=>el.matches(':focus')))
    assert.equal(await chart.locator('[data-point][tabindex="0"]').count(),1)
    await page.keyboard.press('Tab')
    assert.ok(await chart.locator('summary').evaluate(el=>el.matches(':focus')))
    await page.keyboard.press('Shift+Tab')
    assert.ok(await last.evaluate(el=>el.matches(':focus')))
    await page.emulateMedia({forcedColors:'active'})
    const swatches=await chart.locator('.pc-legend i').evaluateAll(items=>items.map(item=>{
      const style=getComputedStyle(item)
      return [style.backgroundColor,style.outlineStyle]
    }))
    assert.deepEqual(swatches,[['rgb(18, 106, 104)','solid'],['rgb(194, 92, 42)','dashed']])
    assert.deepEqual(await last.locator('rect[fill]').evaluateAll(items=>items.map(item=>getComputedStyle(item).fill)),swatches.map(([color])=>color))
    assert.notEqual(await last.locator('rect[fill]').last().evaluate(el=>getComputedStyle(el).strokeDasharray),'none')
    assert.notEqual(await last.locator('.pc-target').evaluate(el=>getComputedStyle(el).stroke),'none')
    await page.emulateMedia({forcedColors:null})
    await activate(chart.getByRole('button',{name:/Feb · Visitors/}))
    await chart.locator('output').getByText('Feb · Visitors 58 · Previous 37').waitFor()
    assert.equal(await chart.locator('svg').evaluate(el=>getComputedStyle(el).display),'block')
    const plot=chart.locator('.pc-scroll').first()
    const wide=await plot.evaluate(el=>el.scrollWidth>el.clientWidth+1)
    assert.equal(await chart.getByText('Scroll sideways to see all 5 categories').isVisible(),wide)
    if(mobile) {
      assert.ok(wide)
      await activate(chart.getByRole('button',{name:/May · Visitors/}))
      await chart.locator('output').getByText('May · Visitors 86 · Previous 68').waitFor()
    }
    await activate(chart.getByText('View data table'))
    await chart.getByRole('table',{name:'Visitor count'}).getByRole('cell',{name:'73'}).waitFor()

    const map=page.getByRole('region',{name:'Garden trail'})
    await checkLayout(map,mobile)
    await activate(map.getByRole('button',{name:'Stop 3, Sculpture court'}))
    assert.match(await map.locator('ol [aria-current]').innerText(),/Sculpture court/)
    await activate(map.getByRole('button',{name:'Zoom in'}))
    assert.equal(await map.locator('[data-scale]').innerText(),'150%')
    await activate(map.getByRole('button',{name:'Reset view'}))
    if(mobile) {
      const stops=map.getByRole('list',{name:'Map stops'})
      assert.ok(await stops.evaluate(list=>list.scrollHeight<=list.clientHeight))
      const last=stops.getByRole('button').last()
      await activate(last)
      assert.equal(await last.getAttribute('aria-current'),'location')
    }

    const motion=page.locator('.plinth-motion')
    await motion.scrollIntoViewIfNeeded()
    const model=motion.getByRole('group',{name:'Blue knot'})
    await motion.getByRole('button',{name:'Play motion'}).waitFor()
    const before=await model.screenshot()
    await activate(motion.getByRole('button',{name:'Zoom in'}))
    assert.equal(await motion.locator('output').innerText(),'110%')
    assert.ok(!before.equals(await model.screenshot()),'Zoom must change the rendered model')

    const panels=page.locator('[data-plinth-mount] > :first-child')
    assert.equal(await panels.count(),officialPlugins.length)
    for(const panel of await panels.all()) {
      const bounds=await panel.evaluate(el=>{
        const rect=el.getBoundingClientRect()
        const style=getComputedStyle(el.parentElement!)
        return {left:rect.left,right:rect.right,width:rect.width,height:rect.height,overflow:el.scrollWidth-el.clientWidth,
          padded:parseFloat(style.paddingInlineStart)>0 && parseFloat(style.borderRadius)>0}
      })
      const message=(await panel.getAttribute('class'))+' '+JSON.stringify(bounds)
      assert.ok(bounds.width>180 && bounds.height>80 && bounds.left>=0 && bounds.right<=viewport.width+1,message)
      assert.ok(bounds.overflow<=1,message)
      assert.equal(bounds.padded,theme==='Tailwind',message)
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),viewport.width)
    assert.deepEqual(errors,[])
    const folder=process.env.PLINTH_THEME_SCREENSHOTS
    if(folder) await page.screenshot({path:join(folder,theme+'-'+name+'.png'),fullPage:true})
  })
})
