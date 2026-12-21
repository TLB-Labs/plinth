import type {TestContext} from 'node:test'
import type {IncomingHttpHeaders} from 'node:http'
import type {User,MediaItem,EditorState} from '../../types/admin.ts'
import type {Entry} from '../../types/content.ts'
import type {PackageCatalog} from '../../types/extensions.ts'
import {required} from '../helpers/values.ts'
import {port,publishSite} from '../helpers/http.ts'
import test from 'node:test'
import {spawn,spawnSync} from 'node:child_process'
import {DatabaseSync} from 'node:sqlite'
import {once} from 'node:events'
import {Agent,createServer,request} from 'node:http'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCMS, type CMSOptions } from '../../server.ts'
import { block,id } from '../../public/blocks/model.ts'
import {themes} from '../../server/extensions/installed.ts'
import {checkDraftSize,draftLimit} from '../../server/input.ts'
import { newLayout } from '../../public/design/layouts.ts'
import { rememberImages,editorImage,thumbnail } from '../../public/editor/editor-images.ts'

async function start(t:TestContext, dir = mkdtempSync(join(tmpdir(),'plinth-test-')), options:CMSOptions={}) {
  const server=createCMS(dir,options)
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  const origin='http://127.0.0.1:'+port(server)
  const auth:Record<string,string> = process.env.PLINTH_PASSWORD ? { Authorization:'Basic '+Buffer.from('admin:'+process.env.PLINTH_PASSWORD).toString('base64') } : {}
  const get=(path:string)=>fetch(origin+path,{headers:auth,redirect:'manual'})
  const post=(path:string,data:unknown)=>{
    if(path==='publish' && data && typeof data==='object' && !('pageId' in data)) return publishSite(origin,data,auth)
    return fetch(origin+'/api/'+path,{method:'POST',headers:{...auth,origin,'x-plinth':'editor'},
      body:Buffer.isBuffer(data)?new Uint8Array(data):JSON.stringify(data)})
  }
  const close=()=>new Promise<void>(resolve=>server.close(()=>resolve()))
  t.after(async()=>{
    if (server.listening) await close()
    rmSync(dir,{recursive:true,force:true})
  })
  return {dir,get,post,close,origin,auth}
}

test('the editor distinguishes an oversized request from the total saved draft, counting UTF-8 bytes',async t=>{
  const {origin,auth,get}=await start(t,undefined,{starter:'blank'})
  const before=await (await get('/api/site')).json()
  const oversized=request(origin+'/api/draft',{method:'POST',headers:{...auth,origin,
    'content-length':draftLimit+1,'x-plinth':'editor',connection:'close'}})
  const reply=once(oversized,'response')
  oversized.flushHeaders()
  const [response]=await reply
  assert.equal(response.statusCode,413)
  let data=''
  for await(const chunk of response) data+=chunk
  oversized.destroy()
  assert.match(JSON.parse(data).error,/request exceeds 32 MiB .*33,554,432 bytes/)
  const text='é'.repeat(draftLimit/2-1)
  assert.doesNotThrow(()=>checkDraftSize(text+'!'))
  assert.throws(()=>checkDraftSize(text+'é'),{status:413,message:/site draft.*smaller than 32 MiB .*33,554,432 bytes/})
  const after=await (await get('/api/site')).json()
  assert.equal(after.version,before.version)
  assert.deepEqual(after.site,before.site)
})

test('transfers accept Plinth drafts only and retired theme and pattern converters cannot change the site',async t=>{
  const {get,post}=await start(t,undefined,{starter:'blank'})
  const draft=await (await get('/api/transfer/json')).text()
  const preview=await post('transfer/preview',Buffer.from(draft))
  assert.equal(preview.status,200)
  const {token}=await preview.json()
  assert.ok(token)
  for(const route of ['theme-preview','transfer/pattern-preview']) {
    assert.equal((await post(route,{__file:'wp_block',title:'Sample',content:'<p>Text</p>'})).status,404,route)
  }
  const xml='<rss><channel><wp:wxr_version>1.2</wp:wxr_version><item><title>Unexpected</title><wp:post_type>post</wp:post_type></item></channel></rss>'
  for(const route of ['transfer/preview','transfer/import']) {
    const result=await post(route,Buffer.from(xml))
    assert.equal(result.status,400)
    assert.match((await result.json()).error,/Plinth|JSON/)
  }
  assert.equal(await (await get('/api/transfer/json')).text(),draft)
})

test('choice forms accept only published options and keep responses in the administrator inbox',async t=>{
  const {serverPlugins}=await import('../../server/extensions/installed.ts')
  serverPlugins.Quote={formChoices:{Theme:['A','B'],Size:['Small','Large']}}
  t.after(()=>{delete serverPlugins.Quote})
  const {origin,get,post}=await start(t,undefined,{starter:'blank'})
  const {site,version}:EditorState=await (await get('/api/site')).json()
  site.pages[0].children=[block('paragraph',{text:'Available soon'})]
  site.plugins=['Quote']
  const valid={Theme:'A',Size:'Large'}
  const send=(data:unknown,headers:Record<string,string>={})=>fetch(origin+'/api/forms/Quote',{
    method:'POST',headers:{origin,'content-type':'application/json','x-plinth':'form',...headers},body:JSON.stringify(data)})
  assert.equal((await send(valid)).status,404)
  assert.equal((await post('publish',{site,version})).status,200)
  assert.equal((await get('/api/forms/Quote')).status,405)
  assert.equal((await send(valid,{origin:'https://example.org'})).status,403)
  assert.equal((await send(valid,{'x-plinth':'editor'})).status,403)
  assert.equal((await send(valid,{'content-type':'text/plain'})).status,415)
  assert.equal((await send({...valid,Size:'C'})).status,400)
  assert.equal((await send({...valid,extra:'free text'})).status,400)
  assert.equal((await send({Theme:'A'})).status,400)
  assert.equal((await send({...valid,extra:'a'.repeat(18000)})).status,413)
  assert.deepEqual(await (await send(valid)).json(),{received:true})
  const password='an isolated choice form test account'
  const login=async (route:string,info:object)=>required((await post('account/'+route,{password,...info})).headers.get('set-cookie')).split(';')[0]
  const call=(cookie:string,path:string,data?:object)=>fetch(origin+'/api/'+path,{method:data?'POST':'GET',headers:{origin,cookie,'x-plinth':'editor'},body:JSON.stringify(data)})
  const owner=await login('setup',{name:'Owner',email:'owner@example.test'})
  const email='reviewer@example.test'
  assert.ok((await call(owner,'account/users',{name:'Editor',email,password,role:'editor'})).ok)
  const editor=await login('login',{email})
  const path='form-inbox/Quote'
  assert.equal((await call('',path)).status,401)
  assert.equal((await call(editor,path)).status,403)
  assert.equal((await call(editor,path,{remove:[1]})).status,403)
  const inbox=await (await call(owner,path)).json()
  assert.equal(inbox.length,1)
  assert.deepEqual(inbox[0].answers,[['Theme','A'],['Size','Large']])
  assert.deepEqual(Object.keys(inbox[0]).sort(),['answers','created','id'])
  const fresh:EditorState=await (await call(owner,'site')).json()
  assert.ok(fresh.formPlugins?.includes('Quote'))
  fresh.site.plugins=[]
  assert.ok((await publishSite(origin,{site:fresh.site,version:fresh.version},{cookie:owner})).ok)
  assert.equal((await send(valid)).status,404)
  assert.deepEqual(await (await call(owner,path,{remove:[inbox[0].id]})).json(),[])
})

test('the starter, theme and name only initialize a new site, including its media library',async t=>{
  const {dir,get,post,close}=await start(t,undefined,{starter:'blank',initialTheme:'Folio',initialSiteName:'Studio North'})
  const {site,version,hasRelease}:EditorState=await (await get('/api/site')).json()
  assert.equal(site.name,'Studio North')
  assert.equal(site.theme,'Folio')
  assert.equal(hasRelease,false)
  assert.deepEqual(site.plugins,[])
  assert.deepEqual(site.pages.map(p=>[p.title,p.slug,p.children]),[['Home','',[]]])
  assert.equal((await (await get('/api/media')).json()).total,0)
  const home=site.pages[0]
  home.children.push(block('paragraph',{text:'Open on Saturdays.'}))
  assert.equal((await post('publish',{site,version})).status,200)
  assert.doesNotMatch(await (await get('/admin')).text(),/dev-reload|data-plinth-dev/)
  assert.equal((await get('/_plinth/dev')).status,404)
  assert.equal((await get('/dev-reload.js')).status,404)
  await close()
  const second=await start(t,dir,{starter:'studio',initialSiteName:'Example',initialTheme:'Forma'})
  const next:EditorState=await (await second.get('/api/site')).json()
  assert.equal(next.site.name,site.name)
  assert.equal(next.site.theme,site.theme)
  assert.deepEqual(next.site.pages.map(p=>p.id),[home.id])
  assert.match(await (await second.get('/')).text(),/Open on Saturdays/)
  assert.equal((await (await second.get('/api/media')).json()).total,0)
})

test('draft persistence, optimistic saves, publishing, history and restart',async t=>{
  const {dir,get,post,close}=await start(t)
  assert.equal((await get('/')).status,302)
  const {site,version}:EditorState=await (await get('/api/site')).json()
  site.pages[0].title='First release'
  assert.equal((await post('draft',{intent:'edit',site,version})).status,200)
  assert.equal((await post('publish',{site,version})).status,409)
  assert.equal((await get('/projects')).status,404)
  const first:Pick<EditorState,'releases'>=await (await post('publish',{site,version:1})).json()
  assert.equal(first.releases.length,1)
  assert.match(await (await get('/journal')).text(),/href="\/designing-for-light"/)
  site.pages[0].title='Unpublished changes'
  assert.equal((await post('draft',{intent:'edit',site,version:2})).status,200)
  assert.match(await (await get('/')).text(),/First release/)
  await close()
  const second=await start(t,dir)
  assert.match(await (await second.get('/')).text(),/First release/)
  assert.equal((await (await second.get('/api/site')).json()).site.pages[0].title,'Unpublished changes')
  const [deleted]=site.pages.splice(1,1)
  assert.equal((await second.post('publish',{site,version:3,removed:[deleted.id]})).status,200)
  assert.equal((await second.get('/projects')).status,404)
  assert.equal((await (await second.get('/api/releases/1')).json()).pages[0].title,'First release')
})

test('themes and plugins render escaped content and respect visibility',async t=>{
  const {get,post}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  site.theme='Folio'
  site.pages[0].children.push(block('plugin-Quote',{text:'<script>alert("quote")</script>'}),
    block('link',{url:'javascript:bad()',text:'Link'}),block('paragraph',{text:'secret',hidden:true}))
  assert.equal((await post('publish',{site,version:0})).status,200)
  const html=await (await get('/')).text()
  assert.match(html,/Georgia, serif/)
  assert.match(html,/<blockquote>“&lt;script&gt;/)
  assert.doesNotMatch(html,/javascript:bad|secret|admin\.js|data-id=/)
  site.plugins=[]
  await post('publish',{site,version:1})
  assert.doesNotMatch(await (await get('/')).text(),/<blockquote>/)
})

test('refuses cross-origin writes, duplicate slugs and unsupported media',async t=>{
  const {origin,get,post,auth}=await start(t)
  assert.equal((await fetch(origin+'/api/draft',{headers:auth,method:'POST'})).status,403)
  const {site}:EditorState=await (await get('/api/site')).json()
  site.pages[1].slug='studio'
  assert.equal((await post('publish',{site,version:0})).status,400)
  assert.equal((await post('uploads',Buffer.from('<svg/>'))).status,400)
  const file=readFileSync(new URL('../../public/images/interior.webp',import.meta.url))
  const {src}:MediaItem=await (await post('uploads',file)).json()
  assert.deepEqual(Buffer.from(await (await get(src)).arrayBuffer()),file)
})

test('mobile overrides, compressed HTML and cache revalidation',async t=>{
  const {get,origin,post}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  required(site.pages[0].children[1].children)[0].mobile={size:35,font:'Georgia'}
  await post('publish',{site,version:0})
  const response=await get('/')
  assert.equal(response.headers.get('content-encoding'),'gzip')
  const etag=required(response.headers.get('etag'))
  const html=await response.text()
  assert.match(html,/@container \(max-width:580px\).*font-size:35px!important;font-family:Georgia!important/)
  assert.equal((await fetch(origin,{headers:{'If-None-Match':etag}})).status,304)
  site.pages[0].title='Updated'
  await post('publish',{site,version:1})
  const updated=await fetch(origin,{headers:{'If-None-Match':etag,'Accept-Encoding':'identity'}})
  assert.equal(updated.status,200)
  assert.equal(updated.headers.get('content-encoding'),null)
  assert.notEqual(updated.headers.get('etag'),etag)
  assert.match(await updated.text(),/Updated/)
})

test('draft-only content stays out of public pages and post lists',async t=>{
  const {get,post}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  const article=required(site.pages.find(p=>p.type==='post'))
  article.draft=true
  site.pages[1].draft=true
  assert.equal((await post('publish',{site,version:0})).status,200)
  assert.equal((await get('/'+article.slug)).status,404)
  assert.equal((await get('/projects')).status,404)
  assert.doesNotMatch(await (await get('/journal')).text(),/Designing for light/)
  const draft:EditorState=await (await get('/api/site')).json()
  assert.ok(draft.site.pages.find(p=>p.id===article.id)?.draft)
  site.pages[0].draft=true
  assert.equal((await post('publish',{site,version:1})).status,400)
})

test('individual publication isolates drafts, tracks revisions and survives restart',async t=>{
  const {get,post,close,dir}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  assert.equal((await post('publish',{site,version:0})).status,200)
  const [home,projects]=site.pages
  home.title='Future front page'
  projects.title='Published individually'
  assert.equal((await post('publish',{site,version:1,pageId:projects.id})).status,200)
  assert.match(await (await get('/projects')).text(),/Published individually/)
  assert.doesNotMatch(await (await get('/')).text(),/Future front page/)
  const revisions:{id:number}[]=await (await get('/api/revisions/'+projects.id)).json()
  assert.equal(revisions.length,1)
  const original:Entry=await (await get('/api/revisions/'+projects.id+'/'+revisions[0].id)).json()
  assert.equal(original.title,'Projects')
  await close()
  const second=await start(t,dir)
  assert.match(await (await second.get('/projects')).text(),/Published individually/)
  assert.doesNotMatch(await (await second.get('/')).text(),/Future front page/)
  assert.equal((await (await second.get('/api/site')).json()).site.pages[0].title,'Future front page')
})

test('scheduled pages enter search, feed, archive, sitemap and journal together, from the released snapshot',async t=>{
  const date=Date.parse('2026-01-01T00:00:00.000Z')
  t.mock.timers.enable({apis:['Date'],now:date})
  const {get,post}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  const article=required(site.pages.find(p=>p.type==='post'))
  article.title='Sunlit atrium'
  article.publishAt=new Date(date+60000).toISOString()
  article.tags=['light']
  article.categories=['residential']
  site.tags=[{name:'Light',slug:'light'}]
  site.categories=[{name:'Buildings',slug:'buildings'},{name:'Residential',slug:'residential',parent:'buildings'}]
  site.settings={permalink:'/:year/:month/:slug',url:'https://studio.example'}
  assert.equal((await post('publish',{site,version:0})).status,200)
  const path='/2026/01/designing-for-light'
  assert.equal((await get(path)).status,404)
  const paths=['/journal','/archive','/feed.xml','/search?q=atrium','/category/buildings','/tag/light']
  for(const url of paths) assert.doesNotMatch(await (await get(url)).text(),/Sunlit atrium/)
  assert.doesNotMatch(await (await get('/sitemap.xml')).text(),/designing-for-light/)
  article.title='Still in progress'
  assert.equal((await post('draft',{intent:'edit',site,version:1})).status,200)
  t.mock.timers.setTime(date+60001)
  for(const url of [...paths,path,'/archive/2026/01']) {
    const html=await (await get(url)).text()
    assert.match(html,/Sunlit atrium/)
    assert.doesNotMatch(html,/Still in progress/)
  }
  assert.ok((await (await get('/sitemap.xml')).text()).includes('https://studio.example'+path))
})

test('password protection guards pages and keeps their titles, content and passwords out of public collections',async t=>{
  const {get,post,origin}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  const p=required(site.pages.find(p=>p.type==='post'))
  const password='memorable local preview'
  const {id}:{id:string}=await (await post('protection',{password})).json()
  Object.assign(p,{title:'Unreleased concept',visibility:'password',passwordId:id})
  assert.equal((await post('publish',{site,version:0})).status,200)
  const url='/'+p.slug
  const prompt=await get(url)
  assert.equal(prompt.status,401)
  assert.doesNotMatch(await prompt.text(),/Unreleased concept|memorable local preview/)
  for(const list of ['/journal','/search?q=concept','/feed.xml','/sitemap.xml','/archive']) {
    assert.doesNotMatch(await (await get(list)).text(),/Unreleased concept|designing-for-light/)
  }
  const unlock=(value:string)=>fetch(origin+'/api/unlock',{method:'POST',redirect:'manual',headers:{origin},body:new URLSearchParams({id:p.id,password:value})})
  assert.equal((await unlock('wrong')).status,403)
  const result=await unlock(password)
  assert.equal(result.status,303)
  assert.equal(result.headers.get('location'),url)
  const page=await fetch(origin+url,{headers:{cookie:required(result.headers.get('set-cookie')).split(';')[0]}})
  assert.equal(page.headers.get('cache-control'),'no-store')
  assert.match(await page.text(),/Unreleased concept/)
  assert.equal((await get(url)).status,401)
  assert.doesNotMatch(await (await get('/api/releases/1')).text(),/memorable local preview/)
})

test('accounts gate dashboard data, protect private posts, isolate authors and enforce contributor review',async t=>{
  const {origin,get,post}=await start(t)
  const password='a sufficiently long local passphrase'
  const owner=await post('account/setup',{name:'Site owner',email:'owner@example.org',password})
  const cookie=(res:Response)=>required(res.headers.get('set-cookie')).split(';')[0]
  function client(identity:Response) {
    const headers={origin,'x-plinth':'editor',cookie:cookie(identity)}
    return (path:string,body?:object)=>fetch(origin+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined,redirect:'manual'})
  }
  const admin=client(owner)
  assert.equal((await get('/api/site')).status,401)
  assert.equal((await get('/admin')).status,302)
  assert.equal((await get('/api/package-catalog')).status,401)
  assert.equal((await admin('/admin/updates')).status,200)
  const {site}:EditorState=await (await admin('/api/site')).json()
  const article=required(site.pages.find(p=>p.type==='post'))
  article.visibility='private'
  assert.equal((await publishSite(origin,{site,version:0},{cookie:cookie(owner)})).status,200)
  assert.equal((await get('/'+article.slug)).status,404)
  assert.equal((await admin('/'+article.slug)).status,200)
  const preview='/admin/preview?entry='+article.id
  assert.equal((await get(preview)).status,302)
  assert.equal((await admin(preview)).status,200)
  for(const role of ['author','contributor','subscriber','editor']) {
    const email=role+'@example.org'
    const person=await admin('/api/account/users',{name:role,email,password,role})
    const {user}:{user:User}=await person.json()
    const member=client(await post('account/login',{email,password}))
    if(role==='subscriber') assert.equal((await member('/api/account/profile',{name:role,email,adminLanguage:'fr'})).status,200)
    const data=await member('/api/site')
    const denied=await member('/api/package-catalog')
    assert.equal(denied.status,403)
    assert.match(denied.headers.get('content-type')!,/application\/json/)
    assert.equal((await member('/api/package-catalog',{action:'run',version:1})).status,403)
    const screen=await member('/admin/updates?next=external')
    assert.equal(screen.status,403)
    assert.match(screen.headers.get('content-type')!,/text\/html/)
    assert.match(screen.headers.get('cache-control')!,/no-store/)
    const html=await screen.text()
    assert.match(html,role==='subscriber'?/<html lang="fr">.*<title>Accès refusé<\/title>.*<main><h1>Accès refusé<\/h1>/s:
      /<html lang="en">.*<title>Access denied<\/title>.*<main><h1>Access denied<\/h1>/s)
    const back=role==='subscriber'?'/admin/people#profile':'/admin/dashboard'
    assert.ok(html.includes('href="'+back+'"'))
    assert.doesNotMatch(html,/external/)
    assert.equal((await member(back)).status,200)
    if(role==='subscriber') {
      assert.equal(data.status,403)
      assert.equal((await member(preview)).status,403)
      assert.equal((await member('/api/media')).status,403)
      assert.equal((await member('/api/blocks/check',{pageId:article.id,version:1,blocks:[]})).status,403)
      continue
    }
    const {site:content,version}:EditorState=await data.json()
    const review=await member('/api/blocks/check',{pageId:article.id,version,blocks:[{type:'paragraph',text:'Test'}]})
    assert.equal(review.status,role==='editor'?200:403)
    if(role==='editor') {
      assert.ok(content.pages.length>3)
      assert.equal((await member(preview)).status,200)
      content.theme='Midnight'
      assert.equal((await member('/api/draft',{intent:'edit',site:content,version})).status,403)
      continue
    }
    assert.equal(content.pages.length,0)
    assert.equal((await member('/'+article.slug)).status,404)
    assert.equal((await member(preview)).status,404)
    assert.equal((await member('/api/releases/1')).status,403)
    assert.equal((await member('/api/revisions/'+article.id)).status,403)
    const entry:Entry={id:crypto.randomUUID(),title:'My '+role+' post',type:'post',slug:role+'-post',authorId:user.id,children:[],draft:false}
    content.pages.push(entry)
    assert.equal((await member('/api/publish',{site:content,version})).status,403)
    if(role==='contributor') {
      assert.equal((await member('/api/publish',{site:content,version,pageId:entry.id})).status,403)
      entry.draft=true
      entry.pending=true
      assert.equal((await member('/api/draft',{intent:'edit',site:content,version})).status,200)
      assert.equal((await get('/contributor-post')).status,404)
      assert.match(await (await member('/admin/preview?entry='+entry.id)).text(),/My contributor post/)
    } else {
      const published=await member('/api/publish',{site:content,version,pageId:entry.id})
      assert.equal(published.status,200)
      assert.equal((await get('/author-post')).status,200)
    }
    const mine=await member('/api/blocks/check',{pageId:entry.id,version:version+1,blocks:[{type:'paragraph',text:'Mine'}]})
    assert.equal(mine.status,200,await mine.text())
  }
})

test('editors can update a page URL in shared links without gaining control of menus or saved designs',async t=>{
  const {origin,post,get}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  const project=site.pages[1]
  site.menus=[{id:'primary',name:'Main',items:[{id:'a',text:'Projects',url:'/projects?from=menu#work'}]}]
  site.primaryMenu='primary'
  site.patterns=[{id:'project-card',name:'Project card',kind:'pattern',children:[block('link',{text:'Project',url:'/projects'})]}]
  assert.equal((await post('publish',{site,version:0})).status,200)
  const password='a long password for an isolated editor'
  const login=async (route:string,info:object)=>required((await post('account/'+route,{password,...info})).headers.get('set-cookie')).split(';')[0]
  const call=(cookie:string,path:string,data?:object)=>fetch(origin+'/api/'+path,{method:data?'POST':'GET',headers:{origin,cookie,'x-plinth':'editor'},body:JSON.stringify(data)})
  const owner=await login('setup',{name:'Owner',email:'owner@example.org'})
  const email='editor@example.org'
  assert.equal((await call(owner,'account/users',{name:'Editor',email,password,role:'editor'})).ok,true)
  const editor=await login('login',{email})
  const {site:before,version}:EditorState=await (await call(editor,'site')).json()
  const next=structuredClone(before)
  next.pages[1].slug='work'
  const {relink}=await import('../../public/site/content.ts')
  relink(next,before)
  assert.equal(required(next.patterns)[0].children[0].url,'/work')
  assert.equal(required(next.menus)[0].items[0].url,'/work?from=menu#work')
  const forged=structuredClone(next)
  required(forged.menus)[0].items[0].text='Override'
  assert.equal((await call(editor,'draft',{intent:'edit',version,site:forged})).status,403)
  const altered=structuredClone(next)
  required(altered.patterns)[0].children[0].url='https://example.org'
  assert.equal((await call(editor,'draft',{intent:'edit',version,site:altered})).status,403)
  assert.equal((await call(editor,'publish',{version,site:next,pageId:project.id})).status,200)
  assert.match(await (await get('/')).text(),/href="\/work\?from=menu#work"/)
  assert.equal((await get('/work')).status,200)
})

test('an HTTPS deployment needs an owner, checks its configured origin and uses secure cookies behind a local proxy',async t=>{
  const {dir,post,close}=await start(t)
  const origin='https://cms.example.test'
  assert.throws(()=>createCMS(dir,{origin:'http://cms.example.test'}),/HTTPS origin/)
  assert.throws(()=>createCMS(dir,{trustedProxy:'loopback'}),/PLINTH_TRUSTED_PROXY/)
  assert.throws(()=>createCMS(dir,{origin,trustedProxy:'all'}),/PLINTH_TRUSTED_PROXY/)
  assert.throws(()=>createCMS(dir,{origin}),/owner account/)
  const identity={name:'Owner',email:'admin@cms.example.test',password:'a disposable owner passphrase'}
  assert.equal((await post('account/setup',identity)).ok,true)
  await close()
  const server=createCMS(dir,{origin})
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  try {
    function call(path:string,data?:object|null,headers:Record<string,string>={}) {
      return new Promise<{code?:number,body:string,headers:IncomingHttpHeaders}>((resolve,reject)=>{
        const req=request({host:'127.0.0.1',port:port(server),path,method:data?'POST':'GET',
          headers:{Host:'cms.example.test',Origin:origin,'X-Plinth':'editor','Content-Type':'application/json',...headers}},async res=>{
          let raw=''
          for await(const part of res) raw+=part
          resolve({code:res.statusCode,headers:res.headers,body:raw})
        })
        req.on('error',reject)
        req.end(data?JSON.stringify(data):undefined)
      })
    }
    assert.equal((await call('/api/site')).code,401)
    assert.equal((await call('/admin',null,{Host:'127.0.0.1:'+port(server)})).code,403)
    assert.equal((await call('/api/account/login',identity,{Origin:'http://cms.example.test'})).code,403)
    const login=await call('/api/account/login',identity)
    assert.equal(login.code,200)
    assert.ok(login.headers['set-cookie'])
    assert.match(login.headers['set-cookie'][0],/; Secure/)
    const headers={Cookie:login.headers['set-cookie'][0].split(';')[0]}
    const {site,version,canNetwork}:EditorState=JSON.parse((await call('/api/site',null,headers)).body)
    assert.equal(canNetwork,false)
    const {review}=JSON.parse((await call('/api/publish/review',{site,version},headers)).body)
    assert.equal((await call('/api/publish',{site,version,review},headers)).code,200)
    const page=await call('/')
    assert.equal(page.code,200)
    assert.ok(page.body.includes('rel="canonical" href="'+origin+'/"'))
    assert.equal((await call('/admin/network',null,headers)).code,403)
  } finally {await new Promise<void>(resolve=>server.close(()=>resolve()))}
})


test('two visitors behind the same trusted proxy have independent limits on one backend connection',async t=>{
  const {serverPlugins}=await import('../../server/extensions/installed.ts')
  serverPlugins.Quote={formChoices:{Topic:['Design']}}
  t.after(()=>{delete serverPlugins.Quote})
  const {dir,get,post,close}=await start(t)
  const {site,version}:EditorState=await (await get('/api/site')).json()
  const article=required(site.pages.find(page=>page.type==='post'))
  assert.equal((await post('publish',{site,version})).status,200)
  const owner={name:'Owner',email:'owner@example.test',password:'a disposable owner passphrase'}
  assert.equal((await post('account/setup',owner)).status,201)
  await close()
  const origin='https://cms.example.test'
  const server=createCMS(dir,{origin,trustedProxy:'loopback'})
  const agent=new Agent({keepAlive:true,maxSockets:1})
  let connections=0
  server.on('connection',()=>connections++)
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{
    agent.destroy()
    await new Promise<void>(resolve=>server.close(()=>resolve()))
  })
  // Each listener represents a different visitor. The proxy replaces any supplied address.
  async function visitor(address:string) {
    const proxy=createServer((req,res)=>{
      const upstream=request({agent,host:'127.0.0.1',port:port(server),path:req.url,method:req.method,
        headers:{...req.headers,host:'cms.example.test','x-real-ip':address}},response=>{
        res.writeHead(response.statusCode??502,response.headers)
        response.pipe(res)
      })
      upstream.on('error',error=>res.destroy(error))
      req.pipe(upstream)
    })
    await new Promise<void>(resolve=>proxy.listen(0,'127.0.0.1',resolve))
    t.after(()=>new Promise<void>(resolve=>proxy.close(()=>resolve())))
    return async (route:string,data:object,claim=address)=>{
      const response=await fetch('http://127.0.0.1:'+port(proxy)+'/api/'+route,{method:'POST',
        headers:{origin,'content-type':'application/json','x-real-ip':claim,'x-plinth':route.startsWith('forms/')?'form':'editor'},
        body:JSON.stringify(data)})
      await response.text()
      return response.status
    }
  }
  const first=await visitor('192.0.2.10'),second=await visitor('192.0.2.11')
  const enquiry={Topic:'Design'}
  const comment={name:'Guest',email:'guest@example.test',pageId:article.id,text:'Hello'}
  for(let i=0;i<10;i++) {
    assert.equal(await first('forms/Quote',enquiry),201)
    assert.equal(await first('comments',comment),201)
  }
  assert.equal(await first('forms/Quote',enquiry,'192.0.2.11'),429)
  assert.equal(await first('comments',comment,'192.0.2.11'),429)
  assert.equal(await second('forms/Quote',enquiry),201)
  assert.equal(await second('comments',comment),201)
  assert.equal(await second('account/login',owner),200)
  assert.equal(connections,1)
})

test('permanent removal identifies the child that still needs a parent',async t=>{
  const {get,post}=await start(t)
  const {site,version}:EditorState=await (await get('/api/site')).json()
  const parent=site.pages[1],child=site.pages[2]
  child.parentId=parent.id
  assert.equal((await post('draft',{site,version,intent:'edit'})).status,200)
  site.pages.splice(1,1)
  const response=await post('draft',{site,version:version+1,removed:[parent.id],intent:'edit'})
  assert.equal(response.status,400)
  assert.match((await response.json()).error,/Move.*Studio.*\/projects\/studio/)
  assert.equal((await (await get('/api/site')).json()).site.pages[1].id,parent.id)
})

test('same-name child pages keep distinct layouts, links and redirects when one branch moves',async t=>{
  const {get,post}=await start(t,undefined,{starter:'blank'})
  const {site}:EditorState=await (await get('/api/site')).json()
  const add=(slug:string,title:string,parentId?:string)=>{
    const page:Entry={id:id(),type:'page',slug,title,parentId,children:[block('paragraph',{text:title})]}
    site.pages.push(page)
    return page
  }
  const about=add('about','About'),careers=add('careers','Careers'),jobs=add('jobs','Jobs')
  const people=add('team','About our team',about.id),hiring=add('team','Hiring team',careers.id)
  const roles=add('openings','Open roles',hiring.id)
  const layout=newLayout(site,'custom','Recruitment')
  layout.children.unshift(block('heading',{text:'Join us'}))
  site.templates=[layout]
  hiring.layoutId=layout.id
  site.pages[0].children=[block('link',{text:'People',url:'/about/team'}),block('link',{text:'Jobs',url:'/careers/team/openings#roles'})]
  site.menus=[{id:'nav',name:'Links',items:[{id:'roles',text:'Roles',entryId:roles.id,url:'/careers/team/openings?q=1'}]}]
  site.pages[0].children.push(block('nav',{menuId:'nav',children:[]}))
  const published=await post('publish',{site,version:0})
  assert.equal(published.status,200,await published.text())
  assert.doesNotMatch(await (await get('/about/team')).text(),/Join us/)
  assert.match(await (await get('/careers/team')).text(),/Join us/)
  hiring.parentId=jobs.id
  hiring.slug='people'
  assert.equal((await post('publish',{site,version:1,pageId:hiring.id})).status,200)
  assert.equal((await get('/careers/team')).headers.get('location'),'/jobs/people')
  assert.equal((await get('/careers/team/openings?old=1')).headers.get('location'),'/jobs/people/openings?old=1')
  assert.match(await (await get('/jobs/people')).text(),/Join us/)
  assert.match(await (await get('/jobs/people/openings')).text(),/Open roles/)
  const home=await (await get('/')).text()
  assert.match(home,/href="\/about\/team".*href="\/jobs\/people\/openings#roles"/s)
  assert.match(home,/href="\/jobs\/people\/openings\?q=1"/)
  assert.equal((await (await get('/api/v1/pages/'+people.id)).json()).item.url,'/about/team')
  add('team','New recruiting team',careers.id)
  assert.equal((await post('publish',{site,version:2})).status,200)
  assert.match(await (await get('/careers/team')).text(),/New recruiting team/)
})

test('renamed public URLs resolve directly to the latest release, respect privacy and survive restart',async t=>{
  const {get,post,dir,close}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  const [home,projects,studio]=site.pages
  studio.parentId=projects.id
  assert.equal((await post('publish',{site,version:0})).status,200)
  projects.slug='作品'
  assert.equal((await post('draft',{intent:'edit',site,version:1})).status,200)
  assert.equal((await get('/projects/studio')).status,200)
  assert.equal((await post('publish',{site,version:2,pageId:projects.id})).status,200)
  const moved=await get('/projects/studio?src=old')
  assert.equal(moved.status,301)
  assert.equal(moved.headers.get('location'),encodeURI('/作品/studio?src=old'))
  assert.equal((await get('/作品/studio')).status,200)
  assert.equal((await get('/作品/studio/')).headers.get('location'),encodeURI('/作品/studio'))
  projects.slug='work'
  assert.equal((await post('publish',{site,version:3})).status,200)
  await close()
  const second=await start(t,dir)
  for(const slug of ['projects','作品']) {
    const result=await second.get('/'+slug+'/studio')
    assert.equal(result.status,301)
    assert.equal(result.headers.get('location'),'/work/studio')
  }
  studio.visibility='private'
  assert.equal((await second.post('publish',{site,version:4})).status,200)
  assert.equal((await second.get('/projects/studio')).status,404)
  projects.draft=true
  studio.visibility='public'
  home.children.push(block('page-list'))
  assert.equal((await second.post('publish',{site,version:5})).status,200)
  assert.equal((await second.get('/projects')).status,404)
  assert.match(await (await second.get('/')).text(),/href="\/work\/studio">Studio/)
  assert.match(await (await second.get('/sitemap.xml')).text(),/\/work\/studio<\/loc>/)
  assert.equal((await (await second.get('/api/v1/pages/'+studio.id)).json()).item.url,'/work/studio')
  site.pages[3].slug='projects'
  assert.equal((await second.post('publish',{site,version:6})).status,200)
  assert.match(await (await second.get('/projects')).text(),/Journal/)
  assert.equal((await second.get('/%ff')).status,400)
})

test('multilingual titles and terms have stable normalized URLs with escaped links and canonical redirects',async t=>{
  const {slugify,slugs}=await import('../../public/site/content.ts')
  const {get,post}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  assert.equal(slugify('São Paulo & 東京 123'),'sao-paulo-東京-123')
  assert.equal(slugify('Красная площадь'),'красная-площадь')
  for(const title of ['الهندسة المعمارية','भारत','서울','संग्रह']) assert.ok(slugs.test(slugify(title)))
  assert.ok(!slugs.test('bad/segment'))
  const p=required(site.pages.find(p=>p.type==='post'))
  p.slug=slugify('夜の家')
  p.tags=['東京']
  site.tags=[{slug:'東京',name:'東京'}]
  assert.equal((await post('publish',{site,version:0})).status,200)
  assert.equal((await get('/夜の家')).status,200)
  assert.match(await (await get('/tag/東京')).text(),/href="\/夜の家"/)
  assert.equal((await (await get('/api/v1/tags/東京')).json()).item.name,'東京')
})

test('published covers and images include local variants and intrinsic dimensions',async t=>{
  const {get,post}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  assert.equal((await post('publish',{site,version:0})).status,200)
  const html=await (await get('/')).text()
  assert.match(html,/<img class="cover-image" alt="" fetchpriority="high"[^>]*srcset="\/uploads\/sizes\/240\/images\/coast.webp.webp 240w/)
  assert.match(html,/<img loading="lazy"[^>]*width="\d+" height="\d+"[^>]*sizes="auto, 100vw"/)
  const resized=await get('/uploads/sizes/480/images/coast.webp.webp')
  assert.equal(resized.status,200)
  assert.equal(resized.headers.get('content-type'),'image/webp')
  assert.ok((await resized.arrayBuffer()).byteLength>100)
})

test('random discovery, archive filters, legacy IDs and search redirect only to public destinations',async t=>{
  const {get,post}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  const story=required(site.pages.at(-1))
  Object.assign(story,{categories:['studio'],tags:['ideas'],slug:'光',wordpressId:'import:36'})
  site.pages.push({id:id(),type:'post',title:'A secret',slug:'secret',children:[],visibility:'private',wordpressId:'import:40'})
  site.categories=[{slug:'studio',name:'Studio'}]
  site.tags=[{slug:'ideas',name:'Ideas'},{slug:'unused',name:'Unused'}]
  assert.equal((await post('publish',{site,version:0})).status,200)
  for(const path of ['/?random','/random/','/random?category=studio&author=local','/tag/ideas/random','/category/studio/?random','/author/local/random/','/?p=36']) {
    const response=await get(path)
    assert.equal(response.status,path==='/?p=36'?301:302,path)
    assert.equal(response.headers.get('location'),encodeURI('/光'))
    assert.equal(response.headers.get('cache-control'),'no-store')
  }
  for(const path of ['/?p=40','/random?tag=unused','/tag/unused/random/','/random?post_type=attachment']) assert.equal((await get(path)).status,404,path)
  assert.equal((await get('/?s=Light%20%26%20Dark')).headers.get('location'),'/search?q=Light+%26+Dark')
  assert.equal((await get('/journal?random')).status,200)
  site.settings={randomBase:'surprise'}
  assert.equal((await post('publish',{site,version:1})).status,200)
  assert.equal((await get('/surprise')).status,302)
  assert.equal((await get('/random')).status,404)
  site.settings.allowRandom=false
  assert.equal((await post('publish',{site,version:2})).status,200)
  assert.equal((await get('/surprise')).status,404)
  assert.equal((await get('/?random')).status,200)
})

test('RSS, Atom and RDF feeds are well-formed, isolated by archive and revalidate on repeat requests',async t=>{
  const {SaxesParser}=await import('saxes')
  const {get,post}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  site.tags=[{slug:'ideas',name:'Ideas & practice'}]
  const story=required(site.pages.at(-1))
  Object.assign(story,{title:'News & notes <2026>',tags:['ideas'],excerpt:'Important\u0000 summary.'})
  site.pages.push({id:id(),type:'post',title:'Outside the tag',slug:'another',children:[]})
  site.pages.push({id:id(),type:'post',title:'Confidential',slug:'secret',children:[],tags:['ideas'],draft:true})
  assert.equal((await post('publish',{site,version:0})).status,200)
  for(const path of ['/feed','/feed.xml','/feed/atom/','/feed/rss2','/feed/rdf','/feed/rss','/?feed=atom','/tag/ideas/feed','/tag/ideas/feed/atom','/author/local/feed/atom']) {
    const response=await get(path)
    assert.equal(response.status,200,path)
    const body=await response.text()
    new SaxesParser({xmlns:true}).write(body).close()
    assert.match(body,/News &amp; notes &lt;2026&gt;/)
    assert.doesNotMatch(body,/Confidential|\u0000/)
    if(path.includes('ideas')) assert.doesNotMatch(body,/Outside the tag/)
    const cached=await fetch(response.url,{headers:{'If-None-Match':required(response.headers.get('ETag'))}})
    assert.equal(cached.status,304)
  }
  assert.equal((await get('/tag/unknown/feed')).status,404)
})

for(const [theme,fullFeed] of [['Forma',false],[themes.Tailwind?'Tailwind':'Folio',true]] as const) {
  test(theme+' keeps plugin settings out of public text after restart with a newer draft',async t=>{
    const first=await start(t,undefined,{starter:'blank',initialTheme:theme})
    const {site,version}:EditorState=await (await first.get('/api/site')).json()
    site.settings={fullFeed}
    site.plugins=['Quote','PlinthCharts']
    const chart=()=>block('plugin-PlinthCharts',{values:{title:'Attendance chart',source:'manual',field:'unusedmarker'}})
    const article:Entry={id:id(),type:'post',title:'Garden notes',slug:'garden',children:[
      chart(),block('paragraph',{text:'Open daily.'}),block('plugin-Quote',{text:'Welcome inside.'}),
      block('plugin-Quote',{text:'hiddenmarker',hidden:true}),block('plugin-PlinthMaps',{text:'inactivemarker'})
    ]}
    const summary:Entry={id:id(),type:'post',title:'Hours',slug:'hours',description:'Search copy',excerpt:'Listing copy',
      children:[chart(),block('paragraph',{text:'Full article'})]}
    const {id:passwordId}=await (await first.post('protection',{password:'a password for this article'})).json()
    site.pages.push(article,summary,
      {id:id(),type:'post',title:'privatemarker',slug:'internal',visibility:'private',children:[chart()]},
      {id:id(),type:'post',title:'lockedmarker',slug:'locked',visibility:'password',passwordId,children:[chart()]})
    assert.equal((await first.post('publish',{site,version})).status,200)
    article.title='draftmarker'
    assert.equal((await first.post('draft',{intent:'edit',site,version:version+1})).status,200)
    await first.close()

    const {get}=await start(t,first.dir)
    const draft:EditorState=await (await get('/api/site')).json()
    assert.equal(draft.site.pages[1].title,'draftmarker')
    assert.equal(draft.releases.length,1)
    const read=async (path:string)=>{
      const response=await get(path)
      assert.equal(response.status,200,path)
      const body=await response.text()
      assert.doesNotMatch(body,/unusedmarker|hiddenmarker|inactivemarker|privatemarker|lockedmarker|draftmarker/,path)
      return body
    }
    const html=await read('/garden')
    assert.match(html,/Attendance chart/)
    assert.match(html,/name="description" content="Open daily\. Welcome inside\."/)
    assert.match(html,/property="og:description" content="Open daily\. Welcome inside\."/)
    assert.match(html,/"description":"Open daily\. Welcome inside\."/)
    assert.match(await read('/hours'),/name="description" content="Search copy"/)
    const archive=await read('/archive')
    assert.match(archive,/Open daily\. Welcome inside\./)
    assert.match(archive,/Listing copy/)
    const feed=await read('/feed.xml')
    assert.match(feed,/Open daily\. Welcome inside\./)
    assert.match(feed,fullFeed?/Full article/:/Listing copy/)
    assert.match(await read('/search?q=Welcome'),/href="\/garden"/)
    assert.doesNotMatch(await read('/search?q=marker'),/href="\/(garden|hours|locked|internal)"/)
    for(const [q,total] of [['marker',0],['Welcome',1],['Listing',1]] as const) {
      assert.equal((await (await get('/api/v1/search?q='+q)).json()).total,total)
    }
    for(const [entry,content] of [[article,'Open daily. Welcome inside.'],[summary,'Full article']] as const) {
      assert.equal(JSON.parse(await read('/api/v1/posts/'+entry.id)).item.content,content)
    }
  })
}

test('server-only native plugins publish scoped routes without exposing modules, hidden posts or draft settings',async t=>{
  const {get,post}=await start(t)
  const {site,version}:EditorState=await (await get('/api/site')).json()
  const path='/api/v1/extensions/ReadingTime/estimate?slug=designing-for-light'
  assert.equal((await get(path)).status,404)
  assert.equal((await get('/plugins/ReadingTime.server.js')).status,404)
  site.plugins.push('ReadingTime')
  assert.equal((await post('draft',{intent:'edit',site,version})).status,200)
  assert.equal((await get(path)).status,404)
  assert.equal((await post('publish',{site,version:1})).status,200)
  const reading=await (await get(path)).json()
  assert.equal(reading.item.minutes,1)
  assert.equal(reading.item.url,'/designing-for-light')
  assert.match(await (await get('/designing-for-light')).text(),/name="reading-time" content="1"/)
  assert.equal((await (await get('/api/v1')).json()).extensions[0].path,path.split('?')[0])
  assert.equal((await get('/plugins/ReadingTime.server.js')).status,404)
  required(site.pages.at(-1)).visibility='private'
  await post('publish',{site,version:2})
  assert.equal((await get(path)).status,404)
  site.plugins=[]
  await post('publish',{site,version:3})
  assert.deepEqual((await (await get('/api/v1')).json()).extensions,[])
})

test('startup identifies invalid settings without echoing values, paths or stack traces',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-startup-PRIVATE_SENTINEL-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const db=new DatabaseSync(join(dir,'plinth.sqlite'))
  db.exec('PRAGMA user_version=999')
  db.close()
  for(const [setting,value] of [
    ['PORT','PRIVATE_SENTINEL'],['PLINTH_ORIGIN','https://user:PRIVATE_SENTINEL@example.test'],
    ['PLINTH_SAFE_MODE','true'],['database schema','']
  ]) {
    const env={...process.env,PORT:'0',PLINTH_DATA:dir,[setting]:value}
    const {status,stderr,stdout}=spawnSync(process.execPath,['server.ts'],{env,encoding:'utf8',timeout:15000})
    assert.equal(status,1)
    assert.equal(stdout,'')
    assert.ok(stderr.includes(setting),setting)
    assert.match(stderr,/startup.*failed.*unconfirmed/)
    assert.doesNotMatch(stderr,/PRIVATE_SENTINEL|\bat .*server\.ts|file:\/\//)
  }
})

test('server plugins see released metadata, chosen public fields and deliberate route errors only',async t=>{
  const {RouteError}=await import('plinth-cms')
  const {serverPlugins}=await import('../../server/extensions/installed.ts')
  const events:unknown[]=[]
  serverPlugins.Quote={
    activated({site,entries}) {events.push([site.name,entries().map(row=>row.id)])},
    published({site,entries}) {events.push([site.name,entries('post',['visits']).map(row=>row.fields.visits)])},
    deactivated({site,entries}) {events.push([site.name,entries().map(row=>row.title)])},
    routes:{
      events:{method:'GET',permission:'public',handle({site,entries,params}) {
        if(!params.has('list')) throw new RouteError(422,'Choose an event list.')
        const rows=entries('post',['visits','constructor','_draft'])
        const listed=rows.map(row=>({...row,body:row.text()}))
        if(rows.length) rows[0].fields.visits='changed'
        return {site,listed,fresh:entries('post',['visits']).map(row=>row.fields),bare:entries().map(row=>row.fields)}
      }},
      missing:{method:'GET',permission:'public',async handle(){throw new RouteError(404,'Event not found.')}}
    }
  }
  t.after(()=>{delete serverPlugins.Quote})
  const {get,post}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  site.name='Events'
  site.settings={...site.settings,tagline:'Local dates',language:'fr',timezone:'Europe/Paris'}
  const article=required(site.pages.find(p=>p.type==='post'))
  for(const entry of site.pages) if(entry.type==='post' && entry!==article) entry.visibility='private'
  article.fields={visits:'28',notes:'Not requested'}
  article.children.push(block('paragraph',{hidden:true,text:'Unpublished paragraph'}))
  const published=await post('publish',{site,version:0})
  assert.equal(published.status,200,await published.text())
  assert.deepEqual(events,[['Events',[article.id]],['Events',['28']]])
  site.name='Unreleased project'
  article.fields.visits='99'
  assert.equal((await post('draft',{site,version:1,intent:'edit'})).status,200)
  const path='/api/v1/extensions/Quote/'
  const response=await get(path+'events?list=all')
  assert.equal(response.status,200)
  const {item}=await response.json()
  assert.deepEqual(item.site,{name:'Events',tagline:'Local dates',language:'fr',timezone:'Europe/Paris',url:''})
  assert.deepEqual(item.fresh,[{visits:'28'}])
  assert.deepEqual(item.bare,[{}])
  assert.equal(item.listed[0].url,'/'+article.slug)
  assert.ok(item.listed[0].date)
  assert.doesNotMatch(JSON.stringify(item),/Unreleased project|Not requested|Unpublished paragraph|pluginSettings/)
  for(const [name,status,error] of [['events',422,'Choose an event list.'],['missing',404,'Event not found.']] as const) {
    const refused=await get(path+name)
    assert.equal(refused.status,status)
    assert.deepEqual(await refused.json(),{error})
  }
  site.plugins=site.plugins.filter(id=>id!=='Quote')
  assert.equal((await post('publish',{site,version:2})).status,200)
  assert.deepEqual(events.at(-1),['Events',[article.title]])
  assert.equal((await get(path+'events?list=all')).status,404)
})

test('failed plugin hooks log safe phases and only administrators receive technical publication details',async t=>{
  const {serverPlugins}=await import('../../server/extensions/installed.ts')
  const logs:string[]=[]
  t.mock.method(console,'error',(...parts:unknown[])=>logs.push(parts.join(' ')))
  const failure=()=>{throw Object.assign(Error('PRIVATE_SENTINEL /private/plugin.ts'),{status:422})}
  let reject=true
  serverPlugins.Quote={
    validatePublication(){if(reject) failure()},
    published:failure,draftSaved:async()=>failure(),
    routes:{broken:{method:'GET',permission:'public',handle:failure}}
  }
  t.after(()=>{delete serverPlugins.Quote})
  const {get,post,origin}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  site.name='PRIVATE_SITE_NAME'
  const initial=await post('publish',{site,version:0})
  assert.equal(initial.status,422)
  assert.match(await initial.text(),/Quote.*publication validation.*No release has been published/)
  reject=false
  assert.equal((await post('publish',{site,version:0})).status,200)
  const route=await get('/api/v1/extensions/Quote/broken')
  assert.equal(route.status,500)
  assert.doesNotMatch(await route.text(),/PRIVATE_SENTINEL|plugin.ts|Quote/)
  reject=true
  const article=required(site.pages.find(p=>p.type==='post'))
  article.draft=true
  const payload={site,version:1,pageId:article.id}
  const result=await post('publish',payload)
  assert.equal(result.status,422)
  const details=await result.text()
  assert.match(details,/Quote.*publication validation.*previous page may still be public/)
  assert.doesNotMatch(details,/PRIVATE_SENTINEL|PRIVATE_SITE_NAME|plugin.ts/)
  assert.equal((await get('/'+article.slug)).status,200)
  const password='a sufficiently long local passphrase'
  const owner=await post('account/setup',{name:'Site owner',email:'owner@example.org',password})
  const headers=(response:Response)=>({origin,'x-plinth':'editor',cookie:required(response.headers.get('set-cookie')).split(';')[0]})
  const email='editor@example.org'
  const created=await fetch(origin+'/api/account/users',{method:'POST',headers:headers(owner),body:JSON.stringify({name:'Editor',role:'editor',email,password})})
  assert.equal(created.status,201)
  const editor=headers(await post('account/login',{email,password}))
  const state:EditorState=await (await fetch(origin+'/api/site',{headers:editor})).json()
  assert.equal(state.recovery,undefined)
  const denied=await fetch(origin+'/api/publish',{method:'POST',headers:editor,body:JSON.stringify(payload)})
  assert.equal(denied.status,422)
  const warning=await denied.text()
  assert.match(warning,/previous page may still be public/)
  assert.doesNotMatch(warning,/Quote|validation|PRIVATE_SENTINEL|plugin.ts/)
  for(const phase of ['published','draftSaved','route','publication validation']) assert.ok(logs.some(log=>log.includes('"phase":"'+phase+'"')),phase)
  assert.doesNotMatch(logs.join(' '),/PRIVATE_SENTINEL|PRIVATE_SITE_NAME|plugin.ts|example.org/)
})

test('an administrator can retry a failed final transition without publishing drafts or repeating notifications',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.UTC(2027,0,1)})
  const {serverPlugins}=await import('../../server/extensions/installed.ts')
  const events:string[]=[]
  let broken=false,failures=0
  serverPlugins.Quote={
    filterHTML(html) {
      if(broken) {failures++;throw Error('PRIVATE_SENTINEL')}
      return html
    },
    published(){events.push('published')},draftSaved(){events.push('draftSaved')},activated(){events.push('activated')}
  }
  t.after(()=>{delete serverPlugins.Quote})
  const {get,post,origin,close,dir}=await start(t,undefined,{starter:'blank'})
  const {site}:EditorState=await (await get('/api/site')).json()
  site.plugins=['Quote']
  site.name='Revista <script>alert(1)</script>'
  site.settings={language:'es-MX'}
  site.pages.push({id:'scheduled',type:'post',slug:'scheduled',title:'Scheduled story',
    publishAt:new Date(Date.now()+60000).toISOString(),children:[block('paragraph',{text:'Released story'})]})
  assert.equal((await post('publish',{site,version:0})).status,200)
  assert.equal((await get('/scheduled')).status,404)
  site.name='PRIVATE_DRAFT'
  site.settings.language='de'
  site.pages[1].children[0].text='PRIVATE_DRAFT'
  assert.equal((await post('draft',{intent:'edit',site,version:1})).status,200)
  const password='a temporary recovery test password'
  const owner=await post('account/setup',{name:'Owner',email:'owner@example.test',password})
  const headers={origin,'x-plinth':'editor',cookie:required(owner.headers.get('set-cookie')).split(';')[0]}
  const email='editor@example.test'
  const created=await fetch(origin+'/api/account/users',{method:'POST',headers,body:JSON.stringify({name:'Editor',role:'editor',email,password})})
  assert.equal(created.status,201)
  const login=await post('account/login',{email,password})
  const editor={...headers,cookie:required(login.headers.get('set-cookie')).split(';')[0]}
  const retry=(auth:Record<string,string>=headers)=>fetch(origin+'/api/retry-release',{method:'POST',headers:auth})
  assert.equal((await retry()).status,409)
  broken=true
  t.mock.timers.tick(60000)
  const response=await get('/')
  assert.equal(response.status,503)
  assert.equal(response.headers.get('cache-control'),'no-store')
  assert.equal(response.headers.get('retry-after'),'60')
  assert.match(response.headers.get('content-type')||'',/^text\/html/)
  const html=await response.text()
  assert.match(html,/<html lang="es">/)
  assert.match(html,/<main>[\s\S]*Revista &lt;script&gt;[\s\S]*<h1>Esta página no está disponible temporalmente<\/h1>/)
  assert.match(html,/Vuelve a intentarlo en un minuto\./)
  assert.doesNotMatch(html,/PRIVATE_|Quote|<script|<link|<img/)
  assert.equal((await get('/api/live')).status,200)
  assert.deepEqual(await (await get('/api/ready')).json(),{ready:false})
  assert.equal((await fetch(origin+'/api/v1/plugins?context=edit',{headers})).status,503)
  assert.equal((await fetch(origin+'/api/retry-release',{headers})).status,405)
  assert.equal((await retry({})).status,401)
  assert.equal((await retry(editor)).status,403)
  assert.equal((await retry({...headers,origin:'https://other.example.test'})).status,403)
  assert.equal(failures,1)
  for(let i=0;i<2;i++) {
    const failed=await retry()
    assert.equal(failed.status,503)
    assert.match(await failed.text(),/Visitors still see a maintenance message/)
    assert.equal((await get('/api/ready')).status,503)
    assert.equal((await get('/scheduled')).status,503)
  }
  assert.equal(failures,3)
  broken=false
  t.mock.timers.tick(60000)
  assert.equal((await get('/')).status,503)
  assert.deepEqual(await (await retry()).json(),{ready:true})
  assert.equal((await retry()).status,409)
  assert.deepEqual(await (await get('/api/ready')).json(),{ready:true})
  const story=await (await get('/scheduled')).text()
  assert.match(story,/Released story/)
  assert.doesNotMatch(story,/PRIVATE_DRAFT/)
  const saved:EditorState=await (await fetch(origin+'/api/site',{headers})).json()
  assert.equal(saved.site.name,'PRIVATE_DRAFT')
  assert.equal(saved.version,2)
  assert.equal(saved.releases.length,1)
  assert.equal(saved.recovery,undefined)
  await close()
  const restarted=await start(t,dir)
  assert.match(await (await restarted.get('/scheduled')).text(),/Released story/)
  assert.deepEqual(events,['draftSaved','activated','published','draftSaved'])
})

test('a failed scheduled release still refreshes at a later scheduled transition without a manual retry',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.UTC(2027,0,1)})
  const {serverPlugins}=await import('../../server/extensions/installed.ts')
  let broken=false,published=0
  serverPlugins.Quote={
    filterHTML(html){if(broken) throw Error('Unavailable');return html},
    published(){published++}
  }
  t.after(()=>{delete serverPlugins.Quote})
  const {get,post}=await start(t,undefined,{starter:'blank'})
  const {site}:EditorState=await (await get('/api/site')).json()
  site.plugins=['Quote']
  for(const [index,slug] of ['first','later'].entries()) {
    site.pages.push({id:slug,title:slug,type:'post',slug,children:[],publishAt:new Date(Date.now()+60000*(index+1)).toISOString()})
  }
  assert.equal((await post('publish',{site,version:0})).status,200)
  broken=true
  t.mock.timers.tick(60000)
  assert.equal((await get('/first')).status,503)
  broken=false
  t.mock.timers.tick(59999)
  assert.equal((await get('/api/ready')).status,503)
  t.mock.timers.tick(1)
  assert.equal((await get('/api/ready')).status,200)
  assert.equal((await get('/first')).status,200)
  assert.equal((await get('/later')).status,200)
  assert.equal(published,1)
})

test('administrators can distinguish plugin sources and inspect a failed project file while the release is ready',async t=>{
  const {pluginFailures,plugins}=await import('../../server/extensions/installed.ts')
  const quote=plugins.Quote
  t.after(()=>{plugins.Quote=quote;pluginFailures.delete('Quote')})
  const {get,post,dir,close}=await start(t,undefined,{starter:'blank'})
  const {site}:EditorState=await (await get('/api/site')).json()
  assert.equal((await post('publish',{site,version:0})).status,200)
  site.plugins=['Quote']
  site.pluginSettings={Quote:{caption:'PRIVATE_SENTINEL'}}
  assert.equal((await post('draft',{intent:'edit',version:1,site})).status,200)
  const owner=await post('account/setup',{name:'Owner',email:'owner@example.test',password:'a temporary plugin test password'})
  const headers={'x-plinth':'editor',cookie:required(owner.headers.get('set-cookie')).split(';')[0]}
  await close()
  delete plugins.Quote
  pluginFailures.set('Quote','browser import')
  const again=await start(t,dir)
  assert.equal((await again.get('/api/ready')).status,200)
  const url=again.origin+'/api/v1/plugins'
  assert.equal((await fetch(url+'?context=edit')).status,401)
  const response=await fetch(url+'?context=edit&per_page=100',{headers})
  assert.equal(response.status,200)
  const {items}:{items:{id:string,source:string}[]}=await response.json()
  assert.equal(items.find(item=>item.id==='PlinthForms')?.source,'included')
  assert.equal(items.find(item=>item.id==='ReadingTime')?.source,'operator')
  const failed=items.filter(item=>item.id==='Quote')
  assert.deepEqual(failed,[{id:'Quote',kind:'plugin',source:'operator',active:true,status:'failed',phase:'browser import'}])
  const detail=await fetch(url+'/Quote?context=edit',{headers})
  assert.deepEqual((await detail.json()).item,failed[0])
})

test('a missing active block never turns a committed page into a partial success on restart',async t=>{
  const {plugins}=await import('../../server/extensions/installed.ts')
  const original=plugins.Quote
  t.after(()=>{plugins.Quote=original})
  const {get,post,close,dir}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  site.pages[0].children.push(block('plugin-Quote',{text:'Restore this quotation'}))
  assert.equal((await post('publish',{site,version:0})).status,200)
  assert.match(await (await get('/')).text(),/Restore this quotation/)
  await close()
  delete plugins.Quote
  const standby=await start(t,dir)
  const home=await standby.get('/')
  assert.equal(home.status,503)
  assert.equal(home.headers.get('cache-control'),'no-store')
  assert.ok(home.headers.get('retry-after'))
  assert.doesNotMatch(await home.text(),/Quote|quotation|plugins\//)
  assert.equal((await standby.get('/api/ready')).status,503)
  assert.equal((await standby.get('/admin/plugins')).status,200)
  const state:EditorState=await (await standby.get('/api/site')).json()
  assert.deepEqual(state.site.pages[0].children.at(-1),site.pages[0].children.at(-1))
  assert.equal(state.version,1)
  await standby.close()
  plugins.Quote=original
  const repaired=await start(t,dir)
  assert.equal((await repaired.get('/api/ready')).status,200)
  assert.match(await (await repaired.get('/')).text(),/Restore this quotation/)
})

test('a visitor rendering error hides the plugin name, keeps valid static pages and reports the phase privately',async t=>{
  const {serverPlugins}=await import('../../server/extensions/installed.ts')
  let calls=0
  serverPlugins.Quote={filterHTML(html,{path}) {
    if(path==='/search') {calls++;throw Error('private source details')}
    return html
  }}
  t.after(()=>{delete serverPlugins.Quote})
  const {get,post}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  assert.equal((await post('publish',{site,version:0})).status,200)
  for(const path of ['/search?q=one','/search?q=two']) {
    const result=await get(path)
    assert.equal(result.status,503)
    assert.equal(result.headers.get('cache-control'),'no-store')
    assert.ok(result.headers.get('retry-after'))
    assert.doesNotMatch(await result.text(),/private|Quote|filter/i)
  }
  assert.equal(calls,1)
  assert.equal((await get('/')).status,200)
  const state:EditorState=await (await get('/api/site')).json()
  assert.equal(state.recovery?.issues[0].id,'Quote')
  assert.equal(state.recovery?.issues[0].phase,'HTML filtering')
  assert.equal((await post('retry-release',{})).status,200)
  assert.equal((await get('/api/ready')).status,200)
  assert.equal((await get('/search?q=three')).status,503)
  assert.equal(calls,2)
  const again:EditorState=await (await get('/api/site')).json()
  assert.deepEqual(again.recovery,state.recovery)
})

test('a failed password prompt keeps private diagnostics out of unlock responses with query strings',async t=>{
  const {serverPlugins}=await import('../../server/extensions/installed.ts')
  let broken=false
  serverPlugins.Quote={filterHTML(html) {
    if(broken) throw Error('private source details')
    return html
  }}
  t.after(()=>{delete serverPlugins.Quote})
  const {get,post,origin}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  const p=required(site.pages.find(p=>p.type==='post'))
  const {id}:{id:string}=await (await post('protection',{password:'memorable local preview'})).json()
  Object.assign(p,{visibility:'password',passwordId:id})
  assert.equal((await post('publish',{site,version:0})).status,200)
  broken=true
  const result=await fetch(origin+'/api/unlock?from=page',{method:'POST',headers:{origin},body:new URLSearchParams({id:p.id,password:'wrong'})})
  assert.equal(result.status,503)
  assert.doesNotMatch(await result.text(),/private|Quote|filter/i)
  assert.equal((await get('/')).status,200)
  const retry=await post('retry-release',{})
  assert.equal(retry.status,503)
  assert.match(await retry.text(),/last valid pages/)
  assert.equal((await get('/api/ready')).status,200)
  broken=false
  assert.equal((await post('retry-release',{})).status,200)
  const prompt=await get('/'+p.slug)
  assert.equal(prompt.status,401)
  assert.doesNotMatch(await prompt.text(),/Designing for light|memorable local preview/)
  assert.doesNotMatch(await (await get('/feed.xml')).text(),/Designing for light/)
})

test('safe mode can reopen a site without executing operator modules or losing their saved values',async t=>{
  const {dir,get,post,close}=await start(t)
  const {site}:EditorState=await (await get('/api/site')).json()
  site.pages[0].children.push(block('plugin-Quote',{text:'Retain this value'}))
  await post('publish',{site,version:0})
  await close()
  const child=spawn(process.execPath,['server.ts'],{env:{...process.env,PLINTH_DATA:dir,PLINTH_SAFE_MODE:'1',PORT:'0'}})
  const exited=once(child,'exit')
  try {
    const [line]=await Promise.race([once(child.stdout,'data'),exited])
    const origin=String(line).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
    assert.ok(origin,'Safe mode failed to start')
    assert.match(String(line),/Safe mode is ON.*disabled for all sites/)
    assert.doesNotMatch(await (await fetch(origin)).text(),/Retain this value/)
    assert.match(await (await fetch(origin+'/plugins/Quote.js')).text(),/disabled in safe mode/)
  } finally {
    child.kill()
    await exited
  }
  const normal=await start(t,dir)
  assert.match(await (await normal.get('/')).text(),/Retain this value/)
})

test('public pages share a fingerprinted stylesheet, font and modules with conditional compression',async t=>{
  const {origin,get,post}=await start(t)
  const site:EditorState=await (await get('/api/site')).json()
  assert.equal((await post('publish',{site:site.site,version:0})).status,200)
  const html=await (await get('/')).text()
  const root=html.match(/href="(\/_plinth\/[\w-]{22})\/site.css"/)?.[1]
  assert.ok(root)
  assert.equal(html.match(/rel="stylesheet"/g)?.length,1)
  for(const file of ['site.js','navigation.js','inter.woff2']) assert.ok(html.includes(root+'/'+file))
  for(const file of ['site.js','navigation.js','photo.js','embeds.js','carousel.js','html.js','content.js','i18n.js','responsive-image.js','comments.js','comments.css','inter.woff2']) {
    const response:Response=await fetch(origin+root+'/'+file,{method:'HEAD'})
    assert.equal(response.status,200,file)
    assert.equal(response.headers.get('cache-control'),'public, max-age=31536000, immutable')
    assert.ok(Number(response.headers.get('content-length'))>0)
  }
  // Public interaction modules must not pull the editor and renderer into visitor browsers.
  for(const [file,dependencies] of [['navigation.js',[]],['carousel.js',[]],['embeds.js',[]],['photo.js',['i18n.js']]] as const) {
    const source=await (await get(root+'/'+file)).text()
    assert.deepEqual([...source.matchAll(/(?:from\s*|import\s*\(?\s*)['"]\.\/([^'"]+)['"]/g)].map(m=>m[1]),dependencies,file)
  }
  const css=origin+root+'/site.css'
  const request=(encoding:string)=>fetch(css,{headers:{'accept-encoding':encoding}})
  const raw=await request('identity')
  const text=await raw.text()
  assert.match(text,/\.site \.section/)
  assert.match(text,/\.plinth|\.photo|lightbox/)
  assert.match(text,/url\(inter.woff2\)/)
  const weak=required(raw.headers.get('etag'))
  for(const [header,expected] of [['br, gzip','br'],['br;q=0.2, gzip;q=0.7','gzip'],['*;q=0, br;q=1','br'],['gzip;q=0, *;q=0.2','br'],['gzip;q=0, br;q=0',null],['identity;q=1,br;q=0.5',null]] as const) {
    const file=await request(header)
    assert.equal(file.headers.get('content-encoding'),expected,header)
    assert.equal(file.headers.get('vary'),'Accept-Encoding')
    assert.equal(file.headers.get('etag'),weak)
    assert.equal(await file.text(),text)
  }
  assert.equal((await request('br;q=0, *;q=0')).status,406)
  for(const tag of ['*','"stale", '+weak.slice(2)]) {
    const result=await fetch(css,{headers:{'If-None-Match':tag}})
    assert.equal(result.status,304)
    assert.match(required(result.headers.get('cache-control')),/immutable/)
  }
  const previous=await get('/_plinth/0000000000000000000000/site.js')
  assert.equal(previous.status,302)
  assert.equal(previous.headers.get('location'),root+'/site.js')
  assert.equal((await get(root+'/server.js')).status,404)
  assert.equal((await get('/site.css')).headers.get('cache-control'),'no-cache')
  assert.equal((await get('/')).headers.get('cache-control'),'no-cache')
})

test('a local catalog can be refreshed over HTTP and only selected updates reach the draft',async t=>{
  const {dir,origin,auth,get,post}=await start(t)
  const catalog=async():Promise<PackageCatalog>=>(await get('/api/package-catalog')).json()
  const stock=required((await catalog()).packages.find(p=>p.id==='Notice'))
  const draft:EditorState=await (await get('/api/site')).json()
  draft.site.packages=[stock]
  draft.site.plugins.push(stock.id)
  assert.equal((await post('publish',draft)).status,200)
  const original=await (await get('/')).text()
  const next={...stock,version:'1.8.1',title:'Updated announcement'}
  writeFileSync(join(dir,'catalog.json'),JSON.stringify([next]))
  assert.ok((await catalog()).local.includes('plugin/Notice'))
  assert.equal((await get('/catalog.json')).status,404)
  assert.equal((await fetch(origin+'/api/package-catalog',{method:'POST',headers:auth,body:'{}'})).status,403)
  const result=await post('package-catalog',{action:'configure',version:1,enabled:true,ids:['plugin/Notice']})
  assert.equal(result.status,200)
  assert.equal((await result.json()).automatic[0].status,'waiting')
  assert.deepEqual(await (await post('package-catalog',{action:'run',version:1})).json(),{updated:1,skipped:0})
  assert.equal((await (await get('/api/site')).json()).site.packages[0].version,next.version)
  assert.equal((await (await get('/api/package-history/plugin/Notice')).json()).version,stock.version)
  assert.equal(await (await get('/')).text(),original)
})

test('dashboard and editor reuse fingerprinted assets without exposing server code or authenticated screens',async t=>{
  const {get}=await start(t)
  const editor=await (await get('/admin')).text()
  const root=editor.match(/src="(\/_editor\/[\w-]{22})\/admin.js"/)?.[1]
  assert.ok(root)
  for(const [page,name] of [['/admin','admin'],['/admin/dashboard','manage'],['/admin/login','login']]) {
    const response=await get(page)
    const html=await response.text()
    assert.equal(html.match(/rel="stylesheet"/g)?.length,1)
    assert.ok(html.includes(root+'/'+name+'.js'))
    const scripts=[...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map(m=>m[1])
    assert.ok(scripts.length>0 && scripts.length===new Set(scripts).size)
    for(const src of scripts) {
      assert.ok(src.startsWith(root+'/'))
      const chunk=await get(src)
      assert.match(required(chunk.headers.get('content-type')),/javascript/)
      assert.match(required(chunk.headers.get('cache-control')),/immutable/)
    }
    const css=await get(root+'/'+name+'.bundle.css')
    assert.match(required(css.headers.get('cache-control')),/immutable/)
    const sheet=await css.text()
    assert.match(sheet,/@font-face/)
    if(name!=='login') assert.match(sheet,/--plinth-plus:url\("data:image\/svg\+xml,/)
  }
  for(const path of ['/admin.js','/plugins/Quote.js','/plugins/ReadingTime.js','/inter.woff2','/settings.css','/selection.js']) {
    assert.match(required((await get(root+path)).headers.get('cache-control')),/immutable/)
  }
  for(const path of ['/admin','/admin/login','/admin.html','/manage.html','/plugins/ReadingTime.server.js','/server.js','/api/site']) {
    assert.equal((await get(root+path)).status,404)
  }
  assert.match(required((await get('/icons/plus.svg')).headers.get('cache-control')),/max-age=86400/)
})

test('editor previews use responsive sizes only for referenced images and leave the saved draft untouched',async t=>{
  const {origin,auth,get,post}=await start(t)
  const bytes=readFileSync(new URL('../../public/images/interior.webp',import.meta.url))
  const used:MediaItem=await (await post('uploads',bytes)).json()
  const unused:MediaItem=await (await post('uploads',bytes)).json()
  const draft:EditorState=await (await get('/api/site')).json()
  draft.site.pages[0].featuredImage=used.src
  assert.equal((await post('draft',{...draft,intent:'edit'})).status,200)
  const data:EditorState=await (await fetch(origin+'/api/site',{headers:{...auth,'X-Plinth':'editor'}})).json()
  assert.ok(data.imageSizes)
  const paths=data.imageSizes.map(i=>i.src)
  assert.ok(paths.includes(used.src))
  assert.ok(paths.includes('/images/coast.webp'))
  assert.ok(!paths.includes(unused.src))
  assert.equal(paths.length,new Set(paths).size)
  rememberImages(data.imageSizes)
  assert.ok(required(editorImage(used.src)).height>0)
  assert.equal(thumbnail(used.src),'/uploads/sizes/240'+used.src+'.webp')
  assert.equal(thumbnail(used.src,480),'/uploads/sizes/480'+used.src+'.webp')
  assert.equal(thumbnail(unused.src),unused.src)
  assert.ok(!('imageSizes' in data.site))
  assert.ok(!('imageSizes' in await (await get('/api/site')).json()))
})

test('large editor reads are compressed, private and preserve the separate session recovery key',async t=>{
  const {origin,auth,get,post}=await start(t)
  const before:EditorState=await (await get('/api/site')).json()
  before.site.pages[0].children.push(block('paragraph',{text:'Quiet and bright. '.repeat(10000)}))
  assert.equal((await post('draft',{...before,intent:'edit'})).status,200)
  const request=(encoding:string)=>fetch(origin+'/api/site',{headers:{...auth,'X-Plinth':'editor','Accept-Encoding':encoding}})
  const response=await request('gzip')
  assert.equal(response.headers.get('cache-control'),'no-store')
  assert.equal(response.headers.get('content-encoding'),'gzip')
  assert.equal(response.headers.get('x-plinth-recovery'),before.recoveryKey)
  assert.ok(Number(response.headers.get('content-length'))<12000)
  const after:EditorState=await response.json()
  assert.ok(!Object.hasOwn(after,'recoveryKey'))
  assert.equal(after.version,1)
  assert.equal(after.site.pages[0].children.at(-1)?.text,before.site.pages[0].children.at(-1)?.text)
  const raw=await request('gzip;q=0')
  assert.equal(raw.headers.get('content-encoding'),null)
  assert.equal(raw.headers.get('x-plinth-recovery'),before.recoveryKey)
  assert.deepEqual(await raw.json(),after)
  assert.equal((await request('*;q=0')).status,406)
})

test('draft preview renders one saved entry, active design, part links and inert discussion without publishing',async t=>{
  const {get,post}=await start(t)
  const {site,version}:EditorState=await (await get('/api/site')).json()
  const entry=required(site.pages.at(-1))
  const url='/admin/preview?entry='+entry.id
  entry.title='A quiet corner'
  entry.children=[block('paragraph',{text:'First paragraph'}),block('page-break'),block('paragraph',{text:'Last paragraph'}),block('comments')]
  entry.draft=true
  const layout=newLayout(site,'single-post','Full posts')
  layout.enabled=true
  layout.children.unshift(block('paragraph',{text:'A shared introduction'}))
  site.templates=[layout]
  const saved=await post('draft',{intent:'edit',site,version})
  assert.equal(saved.status,200,await saved.text())
  const first=await get(url)
  assert.equal(first.status,200)
  assert.equal(first.headers.get('cache-control'),'private, no-store')
  assert.equal(first.headers.get('referrer-policy'),'no-referrer')
  assert.equal(first.headers.get('x-robots-tag'),'noindex, nofollow')
  const html=await first.text()
  assert.match(html,/<title>Preview · A quiet corner/)
  assert.match(html,/A shared introduction/)
  assert.match(html,/First paragraph/)
  assert.doesNotMatch(html,/<main[^>]*>.*Last paragraph/s)
  assert.ok(html.includes('href="'+url+'&amp;part=2"'))
  const second=await (await get(url+'&part=2')).text()
  assert.match(second,/Last paragraph/)
  assert.match(second,/comment-sample/)
  assert.doesNotMatch(second,/comments\.js|data-comments=/)
  assert.match(second,/\/_plinth\/[\w-]+\/site\.css/)
  assert.equal((await get(url+'&part=3')).status,404)
  assert.equal((await get('/admin/preview?entry=missing')).status,404)
  const template=await get('/admin/preview?entry='+layout.id+'&example='+entry.id)
  assert.match(await template.text(),/Last paragraph/)
  assert.equal((await get('/'+entry.slug)).status,404)
  const state:EditorState=await (await get('/api/site')).json()
  assert.equal(state.version,1)
  assert.equal(state.hasRelease,false)
})

test('posts index draft preview uses its own page links while a different public release stays online',async t=>{
  const {get,post}=await start(t)
  const {site,version}:EditorState=await (await get('/api/site')).json()
  assert.ok((await post('publish',{site,version})).ok)
  site.settings={homeMode:'latest',postsPerPage:1}
  site.pages.push({id:'fresh',type:'post',slug:'fresh',title:'Fresh writing',sticky:true,children:[]})
  const saved=await post('draft',{intent:'edit',site,version:1})
  assert.equal(saved.status,200,await saved.text())
  const url='/admin/preview?entry='+site.pages[0].id
  const html=await (await get(url)).text()
  assert.match(html,/Fresh writing/)
  assert.ok(html.includes('href="'+url+'&amp;part=2"'))
  assert.match(await (await get(url+'&part=2')).text(),/Designing for light/)
  assert.equal((await get(url+'&part=99')).status,404)
  assert.doesNotMatch(await (await get('/')).text(),/Fresh writing|Preview ·/)
  assert.equal((await get('/fresh')).status,404)
})

test('old publishing settings cannot restore retired routes or discovery, and native app passwords survive restart',async t=>{
  const first=await start(t)
  const {site,version}:EditorState=await (await first.get('/api/site')).json()
  site.settings=Object.assign({url:'https://publication.example'},{wpRestEditing:true,wpRestTerms:true,xmlRpc:true})
  assert.equal((await first.post('publish',{site,version})).status,200)
  const password='a long password for the existing site'
  const setup=await first.post('account/setup',{name:'Owner',email:'owner@example.test',password})
  const cookie=required(setup.headers.get('set-cookie')).split(';')[0]
  const app=await fetch(first.origin+'/api/account/apps',{method:'POST',headers:{cookie,origin:first.origin,'x-plinth':'editor'},
    body:JSON.stringify({name:'Native client',currentPassword:password})})
  assert.equal(app.status,201)
  const authorization='Bearer '+(await app.json()).password
  await first.close()
  const db=new DatabaseSync(join(first.dir,'plinth.sqlite'))
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS wordpress_ids (external INTEGER PRIMARY KEY,kind TEXT,local TEXT);
      INSERT INTO wordpress_ids(kind,local) VALUES ('post','previous');
      CREATE TRIGGER IF NOT EXISTS wordpress_comment_approved AFTER UPDATE OF status ON comments
      BEGIN INSERT INTO wordpress_ids(kind,local) VALUES ('comment',NEW.id); END;`)
  } finally {db.close()}
  const {get,origin}=await start(t,first.dir)
  for(const path of ['/','/projects','/search?q=Forma']) {
    const response=await get(path)
    assert.equal(response.status,200)
    assert.equal(response.headers.get('Link'),null)
    const html=await response.text()
    assert.doesNotMatch(html,/api\.w\.org|wp-json|xmlrpc\.php/)
    assert.ok(html.includes('rel="canonical" href="https://publication.example/'))
  }
  assert.equal((await fetch(origin,{method:'HEAD'})).headers.get('Link'),null)
  for(const path of ['/wp-json','/wp-json/','/wp-json/wp/v2/posts','/xmlrpc.php']) {
    assert.equal((await get(path)).status,404,path)
    assert.equal((await fetch(origin+path,{method:'POST',headers:{authorization}})).status,404,path)
  }
  const existing=await fetch(origin+'/api/v1/pages?context=edit',{headers:{authorization}})
  assert.equal(existing.status,200)
  const created=await fetch(origin+'/api/v1/pages',{method:'POST',headers:{authorization},
    body:JSON.stringify({version:(await existing.json()).version,title:'Former route',slug:'wp-json',publish:true})})
  assert.equal(created.status,201,await created.text())
  assert.match(await (await get('/wp-json')).text(),/Former route/)
  const check=new DatabaseSync(join(first.dir,'plinth.sqlite'),{readOnly:true})
  try {
    assert.equal(check.prepare("SELECT count(*) AS n FROM wordpress_ids").get()?.n,1)
    assert.equal(check.prepare("SELECT name FROM sqlite_schema WHERE type='trigger' AND name LIKE 'wordpress_comment_%'").get(),undefined)
  } finally {check.close()}
})

test('the code editor validates a page without changing its draft, release or revision history',async t=>{
  const {get,post}=await start(t)
  const before:EditorState=await (await get('/api/site')).json()
  const {version,site}=before
  const page=site.pages[0]
  const check=(blocks:unknown,overrides:object={})=>post('blocks/check',{pageId:page.id,version,blocks,...overrides})
  const response=await check([...page.children,{type:'paragraph',text:'New studio',mobile:{size:19}}])
  assert.equal(response.status,200)
  const {blocks}:{blocks:Entry['children']}=await response.json()
  assert.match(blocks.at(-1)?.id || '',/^[a-f0-9-]{36}$/)
  assert.deepEqual(blocks.slice(0,-1),page.children)
  assert.equal((await get('/')).status,302)
  const current:EditorState=await (await get('/api/site')).json()
  assert.equal(current.version,version)
  assert.deepEqual(current.site,site)
  assert.deepEqual(await (await get('/api/revisions/'+page.id)).json(),[])
  assert.equal((await check(blocks,{pageId:'missing'})).status,404)
  assert.equal((await check(blocks,{version:version+1})).status,409)
  page.children=blocks
  assert.equal((await post('draft',{intent:'edit',version,site})).status,200)
  assert.equal((await check(blocks)).status,409)
})

test('code checks reject invalid JSON trees, invalid styles, collisions and unsafe or malformed fields',async t=>{
  const {get,post}=await start(t)
  const {version,site}:EditorState=await (await get('/api/site')).json()
  const page=site.pages[0]
  const bad:unknown[]=[
    null,{},[null],[{}],[{id:'no-type'}],[{type:'unknown'}],[{type:'heading',text:55}],
    [{type:'section',children:false}],[{type:'paragraph',text:'Hi',children:[]}],
    [{type:'image',src:'/outside.webp'}],[{type:'heading',text:'Hi',level:9}],
    [{type:'section',children:[],coverSource:'external'}],
    [{type:'section',children:[],coverSource:'video',coverVideo:'https://example.test/remote.mp4'}],
    [{type:'section',children:[],coverVideo:'/uploads/movie.jpg'}],
    [{type:'section',children:[],tablet:{fullHeight:1}}],
    [{type:'paragraph',text:'Hi',coverSource:'featured'}],
    [{type:'paragraph',text:'Hi',tablet:{size:'large'}}],[{type:'paragraph',text:'Hi',szie:100}],
    [{type:'paragraph',text:'Hi',mobile:{text:'No'}}],[{type:'paragraph',text:'Hi',marks:[{start:9,end:10,type:'bold'}]}],
    [{type:'paragraph',text:'Hi',values:{constructor:'test'}}],
    [page.children[0],page.children[0]],[site.pages[1].children[0]]
  ]
  for(const blocks of bad) {
    const response=await post('blocks/check',{version,pageId:page.id,blocks})
    assert.equal(response.status,400,JSON.stringify(blocks).slice(0,100)+' '+await response.text())
  }
  const current:EditorState=await (await get('/api/site')).json()
  assert.deepEqual(current.site,site)
})

test('source editing preserves locked, linked and content-only designs and the required template slot',async t=>{
  const {get,post}=await start(t)
  const {version,site}:EditorState=await (await get('/api/site')).json()
  const page=site.pages[0]
  page.children[0].locked=true
  page.children[1].contentOnly=true
  const layout=newLayout(site,'single-post','Feature')
  site.templates=[layout]
  assert.equal((await post('draft',{intent:'edit',site,version})).status,200)
  const check=(blocks:unknown,pageId=page.id)=>post('blocks/check',{version:version+1,pageId,blocks})
  const next=structuredClone(page.children)
  next.push(block('paragraph',{text:'Additional copy'}))
  assert.equal((await check(next)).status,200)
  assert.equal((await check(next.slice(1))).status,400)
  const edit=structuredClone(next)
  required(edit[1].children)[0].text='Changed protected copy'
  assert.equal((await check(edit)).status,400)
  assert.equal((await check([...next,block('paragraph',{text:'Link',syncId:'invented'})])).status,400)
  assert.equal((await check(layout.children,layout.id)).status,200)
  assert.equal((await check([],layout.id)).status,400)
})
