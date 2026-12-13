import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {port} from '../helpers/http.ts'
import {block} from '../../public/blocks/model.ts'
import {files} from '../../server/assets/browser.ts'
import type {EditorState,MediaItem} from '../../types/admin.ts'

function triangle() {
  // Include unused buffer space so the server must validate beyond its usual media header.
  const vertices=Buffer.concat([Buffer.from(new Float32Array([-1,-1,0,1,-1,0,0,1,0]).buffer),Buffer.alloc(300000)])
  const json=JSON.stringify({
    asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[-1,-1,0],max:[1,1,0]}],
    bufferViews:[{buffer:0,byteLength:vertices.length}],buffers:[{byteLength:vertices.length}]
  })
  const chunk=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4))
  const header=Buffer.from(new Uint32Array([0x46546c67,2,28+chunk.length+vertices.length,chunk.length,0x4e4f534a]).buffer)
  return Buffer.concat([header,chunk,Buffer.from(new Uint32Array([vertices.length,0x004e4942]).buffer),vertices])
}

test('Motion loads nearby models, respects reduced motion and releases the viewer with its preview',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-motion-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const {site,version}:EditorState=await (await fetch(origin+'/api/site')).json()
  const upload=(body:Buffer<ArrayBuffer>)=>fetch(origin+'/api/uploads?name=triangle.glb',{method:'POST',headers:{origin,'x-plinth':'editor'},body})
  const bits=triangle()
  const truncated=await upload(bits.subarray(0,bits.length-4))
  assert.equal(truncated.status,400)
  const valid=await upload(bits)
  assert.equal(valid.status,201)
  const asset:MediaItem=await valid.json()
  assert.equal(asset.kind,'model')
  assert.equal(asset.mime,'model/gltf-binary')
  assert.match(asset.src,/^\/uploads\/[\w-]+\.glb$/)
  const original=await fetch(origin+asset.src)
  assert.equal(original.headers.get('Content-Type'),asset.mime)
  assert.deepEqual(Buffer.from(await original.arrayBuffer()),bits)
  const listing:{items:MediaItem[]}=await (await fetch(origin+'/api/media?kind=model')).json()
  assert.deepEqual(listing.items.map(item=>item.src),[asset.src])
  site.plugins=['PlinthMotion']
  site.pages[0].children=[
    block('section',{fullHeight:true,children:[]}),block('section',{fullHeight:true,children:[]}),
    block('plugin-PlinthMotion',{values:{model:asset.src,description:'Triangle',travel:'90',poster:'/images/coast.webp'}}),
    block('section',{fullHeight:true,children:[]}),
    block('plugin-PlinthMotion',{values:{shape:'knot',motion:'spin',description:'Blue knot'}})
  ]
  const response=await fetch(origin+'/api/publish',{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify({site,version})})
  assert.equal(response.status,200,await response.text())
  const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
  t.after(()=>browser.close())
  const context=await browser.newContext({viewport:{width:390,height:760},reducedMotion:'reduce',hasTouch:true})
  context.setDefaultTimeout(10000)
  const errors:string[]=[],downloads:string[]=[]
  context.on('weberror',event=>errors.push(event.error().message))
  context.on('request',request=>{
    const path=new URL(request.url()).pathname
    if(path.endsWith('.glb') || (path.includes('/plugins/chunks/') && (files.get(path)?.content.length??0)>200000)) downloads.push(path)
  })
  const page=await context.newPage()
  await page.goto(origin+'/')
  const model=page.locator('.plinth-motion').first()
  await model.getByRole('img',{name:'Triangle'}).waitFor()
  assert.equal(downloads.length,0)
  await model.scrollIntoViewIfNeeded()
  const play=model.getByRole('button',{name:'Play motion'})
  await play.waitFor()
  assert.equal(await model.locator('.motion-poster').isVisible(),false)
  assert.ok(downloads.some(path=>path===asset.src))
  assert.ok(downloads.some(path=>path.includes('/plugins/chunks/')))
  const canvas=model.getByRole('group',{name:'Triangle'})
  await play.tap()
  await model.getByRole('button',{name:'Pause motion'}).waitFor()
  const before=await canvas.screenshot()
  await page.evaluate(()=>window.scrollBy(0,90))
  assert.equal(before.equals(await canvas.screenshot()),false)
  await canvas.press('ArrowRight')
  await play.waitFor()
  await canvas.press('+')
  assert.equal(await model.locator('output').textContent(),'110%')
  await model.getByRole('button',{name:'Zoom out'}).tap()
  assert.equal(await model.locator('output').textContent(),'100%')
  await model.getByRole('button',{name:'Zoom in'}).tap()
  await canvas.press('Home')
  assert.equal(await model.locator('output').textContent(),'100%')
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390)

  await page.emulateMedia({reducedMotion:'no-preference'})
  const knot=page.locator('.plinth-motion').last()
  await knot.scrollIntoViewIfNeeded()
  await knot.getByRole('button',{name:'Pause motion'}).waitFor()
  const area=await knot.locator('canvas').boundingBox()
  assert.ok(area)
  await page.mouse.move(area.x+100,area.y+100)
  await page.mouse.down()
  await page.mouse.move(area.x+160,area.y+120)
  await page.mouse.up()
  await knot.getByRole('button',{name:'Play motion'}).waitFor()
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')))
  assert.equal(await page.locator('.plinth-motion canvas').count(),0)
  await model.getByRole('img',{name:'Triangle'}).waitFor()

  const fallback=await context.newPage()
  await fallback.addInitScript(()=>{
    HTMLCanvasElement.prototype.getContext=()=>{
      document.documentElement.dataset.webgl='unavailable'
      return null
    }
  })
  await fallback.goto(origin+'/')
  await fallback.locator('.plinth-motion').first().scrollIntoViewIfNeeded()
  await fallback.locator('html[data-webgl=unavailable]').waitFor()
  await fallback.getByRole('img',{name:'Triangle'}).waitFor()
  assert.equal(await fallback.locator('.plinth-motion canvas').count(),0)
  assert.equal(downloads.filter(path=>path.endsWith('.glb')).length,1)

  const editor=await context.newPage()
  await editor.setViewportSize({width:1440,height:960})
  await editor.goto(origin+'/admin')
  const button=(name:string)=>editor.getByRole('button',{name,exact:true})
  const stage=editor.locator('#canvas .plinth-motion').last()
  await stage.click()
  await button('Content').click()
  await button('Choose 3D model (.glb)').click()
  await editor.locator('.ml-picker .ml-tile').first().click()
  await button('Remove 3D model (.glb)').waitFor()
  assert.equal(await editor.getByRole('combobox',{name:'Built-in shape'}).count(),0)
  await button('Remove 3D model (.glb)').click()
  await editor.getByRole('combobox',{name:'Built-in shape'}).selectOption('coil')
  await editor.getByRole('combobox',{name:'Motion',exact:true}).selectOption('manual')
  assert.equal(await stage.locator('canvas').count(),0)
  await button('Preview').click()
  await stage.scrollIntoViewIfNeeded()
  await stage.getByRole('button',{name:'Play motion'}).waitFor()
  const preview=await stage.elementHandle()
  await button('Exit preview').click()
  assert.equal(await preview.evaluate(el=>el.querySelector('canvas')===null),true)
  assert.deepEqual(errors,[])
})
