import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test from 'node:test'
import {chromium} from 'playwright'
import {createCMS} from '../../server.ts'
import {block,newPage} from '../../public/blocks/model.ts'
import {newLayout} from '../../public/design/layouts.ts'
import type {EditorState} from '../../types/admin.ts'
import {port} from '../helpers/http.ts'

test('visitor search, sorting, facets and pagination work together without fetching or losing cards',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-collection-'))
  const server=createCMS(dir,{starter:'blank'})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    rmSync(dir,{recursive:true,force:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const origin='http://127.0.0.1:'+port(server)
  const {site,version}:EditorState=await (await fetch(origin+'/api/site')).json()
  site.categories=[{slug:'coast',name:'Coast'},{slug:'dunes',name:'Dunes',parent:'coast'},{slug:'urban',name:'City'}]
  for(const [i,[title,category]] of [['Été in town','urban'],['Harbour','coast'],['Dune walk','dunes']].entries()) {
    site.pages.push({...newPage(title,'story-'+i,[],'post'),publishAt:'2025-01-0'+(i+1)+'T12:00:00.000Z',categories:[category]})
  }
  const card=newLayout(site,'query-card','Field note')
  site.templates=[card]
  site.pages[0].children=[block('posts',{visitorFilter:'categories',pager:'number',perPage:1}),
    block('posts',{visitorFilter:'search',pager:'more',perPage:2,cardId:card.id,columns:'2'})]
  const response=await fetch(origin+'/api/publish',{method:'POST',headers:{origin,'x-plinth':'editor'},body:JSON.stringify({site,version})})
  assert.equal(response.status,200,await response.text())
  const browser=await chromium.launch()
  t.after(()=>browser.close())
  const live=await browser.newPage({viewport:{width:360,height:800}})
  live.setDefaultTimeout(5000)
  const errors:string[]=[]
  live.on('pageerror',e=>errors.push(e.message))
  await live.goto(origin+'/')
  const list=live.locator('[data-collection]').first()
  const cards=live.locator('[data-collection]').last()
  const titles=()=>list.locator('.loop-set > a:visible > span').allTextContents()
  const search=list.getByRole('searchbox')
  await search.waitFor()
  const requests:string[]=[]
  live.on('request',request=>requests.push(request.url()))
  assert.deepEqual(await titles(),['Dune walk'])
  await list.getByRole('button',{name:/Next/}).click()
  assert.deepEqual(await titles(),['Harbour'])
  await list.getByLabel('Categories').selectOption('coast')
  assert.equal(await list.getByRole('status').innerText(),'2 results')
  assert.deepEqual(await titles(),['Dune walk'])
  await list.getByLabel('Sort by').selectOption('old')
  assert.deepEqual(await titles(),['Harbour'])
  await search.fill('ete')
  await list.getByText('No matches found.').waitFor()
  assert.equal(await list.getByRole('navigation').count(),0)
  await list.getByLabel('Categories').selectOption('')
  assert.deepEqual(await titles(),['Été in town'])
  await list.getByRole('button',{name:'Reset'}).click()
  assert.deepEqual(await titles(),['Dune walk'])
  assert.equal(await search.inputValue(),'')
  const shown=cards.locator('article:visible')
  assert.equal(await shown.count(),2)
  await cards.getByRole('button',{name:'Load more'}).click()
  assert.equal(await shown.count(),3)
  await cards.getByLabel('Sort by').selectOption('az')
  assert.equal(await shown.count(),2)
  await cards.getByRole('searchbox').fill('harbour')
  assert.equal(await shown.count(),1)
  assert.match(await shown.innerText(),/Harbour/)
  assert.deepEqual(await titles(),['Dune walk'])
  assert.equal(await live.evaluate(()=>document.documentElement.scrollWidth),360)
  assert.deepEqual(requests,[])
  assert.deepEqual(errors,[])
  const plain=await browser.newPage({javaScriptEnabled:false})
  await plain.goto(origin+'/')
  assert.equal(await plain.locator('.loop-set > a:visible').count(),3)
  assert.equal(await plain.locator('article:visible').count(),3)
  assert.equal(await plain.locator('.collection-tools:visible').count(),0)

  const editor=await browser.newPage({viewport:{width:1440,height:960}})
  editor.setDefaultTimeout(6000)
  await editor.goto(origin+'/admin')
  const canvas=editor.locator('#canvas')
  await canvas.locator('.posts').first().click()
  await editor.getByRole('button',{name:'Content',exact:true}).click()
  await editor.getByLabel('Visitor filters').selectOption('search')
  await editor.getByRole('button',{name:'Preview',exact:true}).click()
  await canvas.getByRole('searchbox').first().fill('ete')
  await canvas.getByText('1 result',{exact:true}).waitFor()
  assert.equal(await canvas.locator('[data-facet]').count(),0)
})
