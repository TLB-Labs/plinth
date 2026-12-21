import type {MediaItem,MediaPolicy} from '../../server/types.ts'
import type {Plugins} from '../../types/extensions.ts'
import type {ImageInfo} from '../../types/content.ts'
import type {Usage} from '../../public/media/media.ts'
import {createDraftCopies,isRole} from '../../server/sqlite.ts'
import {errorStatus,message} from '../../server/input.ts'
import type {TestContext} from 'node:test'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createMedia } from '../../server/media/media.ts'
import { imageAttrs, imageInfo } from '../../public/site/responsive-image.ts'
import { escape, mediaURL, safeURL } from '../../public/site/render.ts'
import { validBlock } from '../../public/blocks/blocks.ts'
import { storyContent } from '../../public/blocks/story.ts'
import sharp from 'sharp'

const image = readFileSync(new URL('../../public/images/coast.webp', import.meta.url))
const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64')

async function start(t:TestContext,policy?:()=>MediaPolicy,plugins?:Plugins) {
  const dir = mkdtempSync(join(tmpdir(),'plinth-media-'))
  const db = new DatabaseSync(':memory:')
  db.exec(`CREATE TABLE site(draft TEXT);
    CREATE TABLE releases(id INTEGER PRIMARY KEY,created TEXT,content TEXT);
    CREATE TABLE revisions(id INTEGER PRIMARY KEY,pageId TEXT,created TEXT,content TEXT)`)
  writeFileSync(join(dir,'old.webp'),image)
  let handle = createMedia(db,dir,policy,true,plugins)
  const server = createServer(async (req,res) => {
    const send = (status:number,value:unknown) => {
      res.writeHead(status,{'Content-Type':'application/json'})
      res.end(JSON.stringify(value))
    }
    const user = isRole(req.headers.role) ? {role:req.headers.role,id:'test',name:'Test'} : undefined
    try { await handle(Object.assign(req,{url:req.url!,method:req.method!}),res,send,user) } catch (error) { send(errorStatus(error),{error:message(error)}) }
  })
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async () => {
    await new Promise<void>(resolve=>server.close(()=>resolve()))
    db.close()
    rmSync(dir,{recursive:true})
  })
  const address=server.address()
  assert.ok(address && typeof address==='object')
  const request = (path:string,options?:RequestInit) => fetch('http://127.0.0.1:' + address.port + path,options)
  const post = (path:string,body?:string|Buffer) => request('/api/' + path,{method:'POST',body:Buffer.isBuffer(body)?new Uint8Array(body):body})
  const list = async (params=''):Promise<{items:MediaItem[],total:number,page:number,pages:number,months?:string[]}> => (await request('/api/media?' + params)).json()
  return {db,dir,request,post,list,lookup:(src:string)=>handle.image(src),reindex:() => { handle = createMedia(db,dir) }}
}

test('startup removes only unfinished uploads whose writer has exited',async t=>{
  const {dir,reindex,list}=await start(t)
  const child=spawnSync(process.execPath,['-e',''])
  assert.equal(child.status,0)
  const prefix='.plinth-upload-'+child.pid+'-'
  const abandoned=prefix+randomUUID()
  for(const name of [abandoned,'.plinth-upload-'+process.pid+'-'+randomUUID(),'.'+randomUUID(),prefix+'notes','.keep']) {
    writeFileSync(join(dir,name),'partial')
  }
  mkdirSync(join(dir,prefix+randomUUID()))
  if(process.platform!=='win32') symlinkSync(join(dir,'old.webp'),join(dir,prefix+randomUUID()))
  const before=readdirSync(dir)
  const items=(await list()).total
  reindex()
  assert.deepEqual(readdirSync(dir),before.filter(name=>name!==abandoned))
  assert.equal((await list()).total,items)
})

test('indexes old uploads once, retains metadata, and pages filtered results',async t => {
  const {list,post,reindex} = await start(t)
  const {items} = await list()
  assert.ok(items.some(item => item.starter && item.src === '/images/interior.webp'))
  const old = items.find(item => item.src === '/uploads/old.webp')
  assert.ok(old && old.width && old.width > 0 && old.height && old.height > 0)
  const path = 'media/' + old.id
  assert.equal((await post(path,'{}')).status,400)
  const fields = {title:'North',alt:'Rock pools',caption:'Waves',description:'Low tide'}
  assert.equal((await post(path,JSON.stringify(fields))).status,200)
  reindex()
  assert.equal((await list()).total,items.length)
  for (const term of ['NORTH','rock','waves','tide','old.webp']) {
    assert.deepEqual((await list('q=' + term)).items,[{...old,...fields}])
  }
  for (let i=0;i<25;i++) assert.equal((await post('uploads?name=tile-' + i + '.gif',gif)).status,201)
  const page = await list('kind=image&q=tile&page=2')
  assert.equal(page.total,25)
  assert.equal(page.items.length,1)
  assert.equal(page.items[0].width,1)
  assert.equal(page.items[0].name,'tile-0.gif')
  assert.equal((await list('kind=audio')).total,0)
})

test('streams binary files with HEAD, revalidation, suffix and bounded ranges',async t => {
  const {post,request} = await start(t)
  const {src} = await (await post('uploads',image)).json()
  assert.match(src,/^\/uploads\/[a-f0-9-]+\.webp$/)
  const head = await request(src,{method:'HEAD'})
  assert.equal(Number(head.headers.get('content-length')),image.length)
  assert.equal(head.headers.get('accept-ranges'),'bytes')
  assert.match(head.headers.get('cache-control')!,/immutable/)
  assert.equal((await request(src,{headers:{'If-None-Match':head.headers.get('etag')!}})).status,304)
  for (const [range,start,end] of [['2-8',2,8],['-10',image.length-10,image.length-1],['20-',20,image.length-1]] as const) {
    const response = await request(src,{headers:{range:'bytes=' + range}})
    assert.equal(response.status,206)
    assert.equal(response.headers.get('content-range'),`bytes ${start}-${end}/${image.length}`)
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),image.subarray(start,end+1))
  }
  for (const range of ['-0','3-1','99999999-','1-2,4-6']) {
    assert.equal((await request(src,{headers:{range:'bytes=' + range}})).status,416)
  }
})

test('uses file signatures for audio, video and PDF, rejects invalid or oversized images without residue',async t => {
  const {post,request,dir} = await start(t)
  const samples:[string,Buffer][] = [
    ['audio/wav',Buffer.from('RIFF\x24\0\0\0WAVEfmt '.padEnd(44,'\0'))],
    ['video/mp4',Buffer.from('\0\0\0\x14ftypisom\0\0\0\0mp42')],
    ['application/pdf',Buffer.from('%PDF-1.7\n%%EOF\n')]
  ]
  for (const [mime,data] of samples) {
    const item = await (await post('uploads?name=file.jpg',data)).json()
    assert.equal(item.mime,mime)
    assert.equal((await request(item.src)).headers.get('content-type'),mime)
  }
  const names = readdirSync(dir)
  assert.equal((await post('uploads?name=bad.png',Buffer.from('<svg onload="alert(0)"/>'))).status,400)
  assert.equal((await post('uploads',image.subarray(0,35))).status,400)
  assert.equal((await post('uploads',Buffer.concat([gif,Buffer.alloc(8*1024*1024)]))).status,413)
  assert.deepEqual(readdirSync(dir),names)
})

test('Trash preserves URLs and only unreferenced uploads can be permanently deleted',async t => {
  const {list,db,post,request} = await start(t)
  const starter = (await list()).items.find(item => item.starter)!
  assert.equal((await post('media/' + starter.id + '/trash')).status,409)
  const {src,id} = await (await post('uploads',gif)).json()
  const route = 'media/' + id
  const purge = () => request('/api/' + route,{method:'DELETE'})
  assert.equal((await purge()).status,409)
  await post(route + '/trash')
  assert.equal((await list('trash=1')).items[0].id,id)
  assert.equal((await list()).items.some(item => item.id === id),false)
  assert.deepEqual(Buffer.from(await (await request(src)).arrayBuffer()),gif)
  await post(route + '/restore')
  assert.equal((await list()).items[0].id,id)
  await post(route + '/trash')
  for (const table of ['site','releases','revisions']) {
    db.prepare('INSERT INTO '+table+(table==='site'?'(draft)':'(content)')+' VALUES (?)').run(JSON.stringify({children:[{src}]}))
    assert.equal((await purge()).status,409)
    db.exec('DELETE FROM ' + table)
  }
  assert.equal((await purge()).status,200)
  assert.equal((await request(src)).status,404)
  assert.equal((await list('trash=1')).total,0)
})

test('missing originals retain deletion protections and other filesystem failures leave the record in Trash',async t=>{
  const {dir,db,post,request,list} = await start(t)
  const {src,id} = await (await post('uploads',gif)).json()
  const file = join(dir,src.slice('/uploads/'.length))
  const purge = () => request('/api/media/'+id,{method:'DELETE'})
  unlinkSync(file)
  assert.equal((await purge()).status,409)
  await post('media/'+id+'/trash')
  for (const table of ['site','releases','revisions']) {
    db.prepare('INSERT INTO '+table+(table==='site'?'(draft)':'(content)')+' VALUES (?)').run(JSON.stringify({src}))
    assert.equal((await purge()).status,409)
    db.exec('DELETE FROM '+table)
  }
  mkdirSync(file)
  assert.equal((await purge()).status,500)
  assert.equal((await list('trash=1')).items[0].id,id)
  rmSync(file,{recursive:true})
  assert.equal((await purge()).status,200)
  assert.equal((await list('trash=1')).total,0)
})

test('uploads generate orientation-correct responsive WebP files, retain originals and clean up after permanent removal',async t=>{
  const {dir,post,request,lookup}=await start(t)
  const bytes=await sharp(image).resize(300,520).withMetadata({orientation:6}).jpeg().toBuffer()
  const response=await post('uploads?name=coast.jpg',bytes)
  const item:MediaItem & ImageInfo & {error?:string}=await response.json()
  assert.equal(response.status,201,item.error)
  assert.deepEqual([item.width,item.height],[520,300])
  assert.deepEqual(item.variants.map(v=>v.width),[240,480])
  assert.deepEqual(lookup(item.src)!.variants,item.variants)
  assert.equal(readdirSync(join(dir,'.sizes')).length,2)
  assert.deepEqual(Buffer.from(await (await request(item.src)).arrayBuffer()),bytes)
  for(const variant of item.variants) {
    const asset=await request(variant.src)
    assert.equal(asset.headers.get('content-type'),'image/webp')
    assert.match(asset.headers.get('cache-control')!,/immutable/)
    const result=await sharp(Buffer.from(await asset.arrayBuffer())).metadata()
    assert.equal(result.width,variant.width)
    assert.equal(result.height,variant.height)
    assert.equal(result.orientation,undefined)
    const partial=await request(variant.src,{headers:{Range:'bytes=0-3'}})
    assert.equal(partial.status,206)
    assert.equal(await partial.text(),'RIFF')
  }
  const route='media/'+item.id, first=item.variants[0].src
  assert.equal((await post(route+'/trash')).status,200)
  assert.equal((await request(first,{method:'HEAD'})).status,200)
  assert.equal((await request('/api/'+route,{method:'DELETE'})).status,200)
  assert.deepEqual(readdirSync(join(dir,'.sizes')),[])
  assert.equal((await request(first)).status,404)
  assert.equal(lookup(item.src),null)
})

test('existing images and starter assets use a lazy cache with fixed widths and no duplicate jobs',async t=>{
  const {dir,request,lookup}=await start(t)
  const info=lookup('/uploads/old.webp')
  const variant=info!.variants[0]
  assert.ok(!readdirSync(dir).includes('.sizes'))
  for(const path of [variant.src.replace('240','239'),variant.src.replace('240','2048'),variant.src.replace('240','0240'),
    variant.src.replace('old.webp','other.webp'),variant.src.replace('old.webp','old.mp4')]) {
    assert.equal((await request(path)).status,404)
  }
  const responses=await Promise.all([request(variant.src),request(variant.src)])
  const results=await Promise.all(responses.map(r=>r.arrayBuffer()))
  assert.deepEqual(results[0],results[1])
  assert.ok(results[0].byteLength<image.length)
  assert.equal(readdirSync(join(dir,'.sizes')).length,1)
  const starter=lookup('/images/interior.webp')
  assert.equal((await request(starter!.variants[0].src,{method:'HEAD'})).status,200)
  assert.equal(readdirSync(join(dir,'.sizes')).length,2)
})

test('responsive markup is limited to local image records and safe candidates, skipping GIF, tiny or oversized images',async t=>{
  const {post,dir}=await start(t)
  const tiny=await sharp(image).resize(160).png().toBuffer()
  const item=await (await post('uploads',tiny)).json()
  assert.deepEqual(item.variants,[])
  assert.equal(imageAttrs(item),' width="160" height="90"')
  const base={src:'/uploads/test.jpg',width:800,height:500,size:20000}
  const attrs=imageAttrs(imageInfo(base),'auto, 45vw')
  assert.match(attrs,/width="800" height="500" srcset=".*240w, .*480w, .*768w, \/uploads\/test.jpg 800w" sizes="auto, 45vw"/)
  assert.doesNotMatch(imageAttrs({...base,variants:[{width:240,height:150,src:'https://example.test/x'}]},'"><script>'),/script|example/)
  assert.equal(imageAttrs({...base,src:'https://example.test/image.jpg',variants:[]}),'')
  assert.equal(imageInfo({...base,width:200000}),null)
  assert.deepEqual(imageInfo({...base,animated:1})!.variants,[])
  assert.deepEqual(imageInfo({...base,src:'/uploads/test.gif'})!.variants,[])
  assert.deepEqual(imageInfo({...base,size:9*1024*1024})!.variants,[])
  const huge=Buffer.from(tiny)
  huge.writeUInt32BE(1000000,16)
  const before=readdirSync(dir)
  assert.equal((await post('uploads',huge)).status,400)
  assert.equal((await post('uploads',tiny.subarray(0,38))).status,400)
  assert.deepEqual(readdirSync(dir),before)
})

test('animated WebP retains its original frames on upload and legacy indexing',async t=>{
  const {dir,post,lookup,reindex,request}=await start(t)
  const frames=Buffer.concat([Buffer.alloc(320*2*3,60),Buffer.alloc(320*2*3,80)])
  const bytes=await sharp(frames,{raw:{width:320,height:4,pageHeight:2,channels:3}}).webp().toBuffer()
  const item=await (await post('uploads?name=loop.webp',bytes)).json()
  assert.equal(item.animated,1)
  assert.deepEqual(item.variants,[])
  assert.deepEqual(Buffer.from(await (await request(item.src)).arrayBuffer()),bytes)
  writeFileSync(join(dir,'previous.webp'),bytes)
  reindex()
  assert.deepEqual(lookup('/uploads/previous.webp')!.variants,[])
})

test('still AVIF requires a decodable AV1 image and preserves bytes and responsive widths',async t=>{
  const {post,dir,request,lookup}=await start(t)
  const bytes=await sharp(image).resize(640,360).avif({effort:0}).toBuffer()
  const response=await post('uploads?name=photo.jpg',bytes)
  const item:MediaItem & ImageInfo & {error?:string}=await response.json()
  assert.equal(response.status,201,item.error)
  assert.equal(item.mime,'image/avif')
  assert.match(item.src,/\.avif$/)
  assert.deepEqual([item.width,item.height],[640,360])
  assert.deepEqual(item.variants.map(v=>v.width),[240,480])
  assert.match(imageAttrs(lookup(item.src)),/\.avif\.webp 480w, .*\.avif 640w/)
  for (const block of [{type:'image',src:item.src},{type:'gallery',items:[item]},{type:'media-text',source:item.src}])
    assert.ok(validBlock(block,mediaURL))
  const gallery={type:'shortcode',shortcode:'[gallery src="'+item.src+'"]'}
  assert.match(storyContent({name:'Test',theme:'',plugins:[],pages:[]},{id:'post',type:'post',slug:'post',title:'Post',children:[]},gallery,{escape,mediaURL,safeURL,image:lookup},{},()=>assert.fail('Unexpected plugin lookup')) || '',/\.avif\.webp 480w/)
  const original=await request(item.src)
  assert.equal(original.headers.get('content-type'),'image/avif')
  assert.deepEqual(Buffer.from(await original.arrayBuffer()),bytes)
  const variant=await request(item.variants[0].src)
  assert.equal(variant.headers.get('content-type'),'image/webp')
  assert.equal((await sharp(Buffer.from(await variant.arrayBuffer())).metadata()).width,240)
  const tiny=await sharp(image).resize(64).avif({effort:0}).toBuffer()
  assert.equal((await post('uploads',tiny)).status,201)
  const before=readdirSync(dir)
  const sequence=Buffer.from(bytes)
  sequence.write('avis',16)
  const animated=await post('uploads',sequence)
  assert.equal(animated.status,400)
  assert.match((await animated.json()).error,/still AVIF/)
  for(const invalid of [bytes.subarray(0,32),tiny.subarray(0,tiny.length-50),Buffer.from('\0\0\0\x14ftypheic\0\0\0\0mif1')]) {
    assert.equal((await post('uploads?name=bad.avif',invalid)).status,400)
  }
  assert.deepEqual(readdirSync(dir),before)
})

test('bulk Trash and Restore are atomic and work only for privileged users and uploaded files',async t=>{
  const {list,post,request}=await start(t)
  const a=await (await post('uploads',gif)).json(), b=await (await post('uploads',gif)).json()
  const starter=(await list()).items.find(item=>item.starter)!
  const move=(ids:number[],action='trash',role='editor')=>request('/api/media/bulk',{method:'POST',headers:{role},body:JSON.stringify({ids,action})})
  assert.equal((await move([a.id],'trash','author')).status,403)
  assert.equal((await move([a.id],'delete')).status,400)
  assert.equal((await move([a.id,a.id])).status,400)
  assert.equal((await move([a.id,starter.id])).status,409)
  assert.equal((await move([b.id,50000])).status,409)
  assert.equal((await list('trash=1')).total,0)
  assert.deepEqual(await (await move([a.id,b.id])).json(),{changes:2})
  assert.equal((await list('trash=1')).total,2)
  assert.equal((await request(a.src)).status,200)
  assert.equal((await move([a.id,b.id])).status,409)
  assert.equal((await move([a.id,b.id],'restore','administrator')).status,200)
  assert.equal((await list('trash=1')).total,0)
})

test('file usage recognizes declared project image and model fields without returning arbitrary field labels',async t=>{
  const {db,post,request}=await start(t,undefined,{StudioEvents:{fields:[
    {key:'picture',label:'Project artwork',type:'image'},
    {key:'scene',label:'Project scene',type:'model'},
    {key:'notes',label:'Project notes',type:'text'}]}})
  const file=await (await post('uploads',gif)).json()
  const pages=['picture','scene','notes'].map(key=>({id:key,title:key,
    children:[{type:'plugin-StudioEvents',values:{[key]:file.src}}]}))
  db.prepare('INSERT INTO site VALUES(?)').run(JSON.stringify({pages}))
  const response=await request('/api/media/'+file.id+'/usage',{headers:{role:'editor'}})
  const usage:Usage=await response.json()
  assert.deepEqual(usage.entries.map(entry=>entry.roles),[['Image'],['3D model'],[]])
  assert.doesNotMatch(JSON.stringify(usage),/Project/)
})

test('usage and unused filters protect private entries, distinguish saved history and exclude profile pictures',async t=>{
  const {db,list,post,request}=await start(t)
  const [a,b,c,d]=await Promise.all([1,2,3,4].map(async()=> (await post('uploads',gif)).json()))
  db.prepare('UPDATE media SET created=? WHERE id IN (?,?,?,?)').run('2025-03-12T01:00:00.000Z',a.id,b.id,c.id,d.id)
  assert.ok((await list('months=1')).months?.includes('2025-03'))
  assert.equal((await list('month=2025-03')).total,4)
  assert.equal((await request('/api/media?month=2025-14')).status,400)
  db.exec('CREATE TABLE accounts(avatar TEXT)')
  db.prepare('INSERT INTO accounts VALUES(?)').run(c.src)
  db.prepare('INSERT INTO site VALUES(?)').run(JSON.stringify({
    pages:[{id:'p',title:'Private',featuredImage:a.src},{id:'t',title:'Deleted',trashedAt:'yesterday',link:a.src}],
    templates:[{id:'x',title:'Layout',children:[{src:a.src}]}]
  }))
  for (const file of [d,b]) db.prepare('INSERT INTO releases(content) VALUES(?)').run(JSON.stringify({image:file.src}))
  const path='/api/media/'+a.id+'/usage', unused='/api/media?unused=1&month=2025-03'
  const get=async (url:string):Promise<Usage&{items:MediaItem[]}>=>(await request(url,{headers:{role:'editor'}})).json()
  for (const url of [path,unused]) {
    assert.equal((await request(url)).status,403)
    assert.equal((await request(url,{headers:{role:'author'}})).status,403)
  }
  assert.deepEqual((await get(unused)).items.map(x=>x.id),[d.id])
  assert.deepEqual((await get('/api/media/'+b.id+'/usage')).sources,['the latest release'])
  const usage=await get(path)
  assert.deepEqual(usage.sources,['the draft'])
  assert.deepEqual(usage.entries.map(x=>x.title),['Private','Deleted','Layout'])
  assert.equal(usage.entries[1].trashed,'yesterday')
  assert.equal(usage.entries[2].template,true)
  for (const [file,source] of [[d,'a saved release'],[c,'a profile']]) {
    const route='media/'+file.id
    await post(route+'/trash')
    assert.deepEqual((await get('/api/'+route+'/usage')).sources,[source])
    assert.equal((await request('/api/'+route,{method:'DELETE'})).status,409)
  }
})

const webvtt='\ufeffWEBVTT English\r\n\r\nNOTE Recording\r\n\r\n1\r\n00:00.000 --> 00:01.000 align:start\r\nHello <i>world</i>.\r\n\r\n00:00:01.050 --> 00:00:04.000\r\nNext cue\r\n'

test('only administrators see every retained record and field blocking a purge, without the underlying values',async t=>{
  const {db,post,request}=await start(t)
  const {id,src}=await (await post('uploads',gif)).json()
  const path='/api/media/'+id
  const usage=async (role='administrator'):Promise<Usage>=>(await request(path+'/usage',{headers:{role}})).json()
  db.exec(`ALTER TABLE site ADD COLUMN version INTEGER;
    CREATE TABLE accounts(id TEXT, email TEXT, avatar TEXT);
    CREATE TABLE package_history(kind TEXT,id TEXT,content TEXT)`)
  db.exec(createDraftCopies)
  const created='2026-05-07T01:02:03.000Z'
  const doc=JSON.stringify({pages:[{id:'post',title:'Note',featuredImage:src,children:[{type:'paragraph',text:'secret '+src}]}]})
  db.prepare('INSERT INTO site VALUES(?,9)').run(doc)
  db.prepare('INSERT INTO draft_copies VALUES(?,?,?,?,?,?)').run(51,5,created,'secret-actor','release',doc)
  for(const id of [20,30,40]) db.prepare('INSERT INTO releases(rowid,content,created) VALUES(?,?,?)').run(id,doc,created)
  db.prepare('INSERT INTO revisions(rowid,content,pageId,created) VALUES(1,?,?,?)')
    .run(JSON.stringify({children:[{src}],pluginSettings:{'person@example.test':{url:src}},private:'secret'}),'post',created)
  db.prepare('INSERT INTO revisions(rowid,content,pageId,created) VALUES(2,?,?,NULL)')
    .run(JSON.stringify({styles:{customCSS:'secret '+src}}),'@styles')
  db.prepare('INSERT INTO package_history VALUES(?,?,?)').run('theme','blue',JSON.stringify({version:'1.0',patterns:[{children:[{src}]}]}))
  db.prepare('INSERT INTO accounts VALUES(?,?,?)').run('account-id','person@example.test',src)
  assert.equal((await usage()).blockers,undefined)
  await post('media/'+id+'/trash')
  const editor=await usage('editor')
  assert.equal(editor.blockers,undefined)
  assert.deepEqual(editor.sources,['the draft','the latest release','a profile','a saved release','a revision','a previous package','a draft recovery copy'])
  assert.doesNotMatch(JSON.stringify(editor),/account-id|example.test|secret/)
  const admin=await usage()
  const locations=['pages[0].featuredImage','pages[0].children[0].text']
  assert.deepEqual(admin.blockers,[
    {kind:'draft',version:9,locations},
    ...[40,30,20].map(id=>({kind:'release',id,created,latest:id===40,locations})),
    {kind:'revision',id:2,pageId:'@styles',created:null,locations:['styles.customCSS']},
    {kind:'revision',id:1,pageId:'post',created,locations:['children[0].src','pluginSettings[#0].url']},
    {kind:'recovery',id:51,version:5,created,locations},
    {kind:'package',packageKind:'theme',id:'blue',version:'1.0',locations:['patterns[0].children[0].src']},
    {kind:'profile',id:'account-id',locations:['avatar']}
  ])
  assert.doesNotMatch(JSON.stringify(admin),/person@example.test|secret|\/uploads\//)
  db.exec('DELETE FROM site; DELETE FROM releases; DELETE FROM revisions; DELETE FROM accounts')
  assert.equal((await usage()).blockers?.length,2)
  assert.equal((await request(path,{method:'DELETE'})).status,409)
  db.exec('DELETE FROM package_history')
  assert.deepEqual(await usage('editor'),{sources:['a draft recovery copy'],entries:[]})
  const blocked=await request(path,{method:'DELETE'})
  assert.equal(blocked.status,409)
  assert.match(await blocked.text(),/a draft recovery copy/)
  db.exec('DELETE FROM draft_copies')
  assert.deepEqual((await usage()).blockers,[])
  assert.equal((await request(path,{method:'DELETE'})).status,200)
})

test('usage identifies matching draft and release locations without leaking settings or linking inaccessible screens',async t=>{
  const {db,post,request}=await start(t)
  const {src,id}=await (await post('uploads?name=detail.gif',gif)).json()
  const shared={id:'landing',type:'page',title:'Landing',featuredImage:src,children:[{type:'section',slides:[src],children:[
    {type:'video',poster:src},{type:'gallery',items:[{src},{src}]}]}]}
  const draft={
    pages:[shared,{id:'private',type:'post',title:'Private story',visibility:'private',children:[{type:'image',src}]}],
    patterns:[{id:'grid',name:'Grid & images',kind:'synced',children:[{type:'image',src}]}],
    templates:[{id:'archive',title:'Archive',children:[{type:'media-text',source:src}]}],
    settings:{logo:src,icon:src,shareImage:src,discussion:{blockedKeywords:'do not expose'}},
    packages:[{id:'dawn',title:'Dawn',kind:'theme',patterns:[{name:'Banner',children:[{src}]}]}],
    pluginSettings:{notice:{message:'do not expose',url:src}},
    menus:[{name:'Downloads',id:'main',items:[{url:src}]}]
  }
  db.prepare('INSERT INTO site VALUES(?)').run(JSON.stringify(draft))
  db.prepare("INSERT INTO releases(created,content) VALUES('2026-05-07',?)").run(JSON.stringify({pages:[{...shared,children:[]},
    {id:'past',title:'Former home',type:'page',children:[{type:'image',src}]}]}))
  const path='/api/media/'+id
  const usage=async (role:string):Promise<Usage>=>(await request(path+'/usage',{headers:{role}})).json()
  const admin=await usage('administrator')
  assert.deepEqual(admin.sources,['the draft','the latest release'])
  assert.equal(admin.entries.filter(e=>e.id==='landing').length,1)
  const find=(id:string)=>admin.entries.find(e=>e.id===id)!
  assert.equal(find('landing').scope,'both')
  assert.deepEqual(find('landing').roles,['Featured image','Background image','Video poster','Gallery'])
  assert.deepEqual(find('landing').releaseRoles,['Featured image'])
  assert.equal(find('past').scope,'release')
  assert.equal(find('past').href,'')
  assert.equal(find('private').href,'/admin?page=private')
  assert.equal(find('grid').href,'/admin?pattern=grid')
  assert.equal(find('grid').title,'Grid & images')
  assert.equal(find('archive').href,'/admin?template=archive')
  assert.equal(find('dawn').href,'/admin/design')
  assert.equal(find('main').href,'/admin/navigation#main')
  assert.deepEqual(admin.entries.find(e=>e.href==='/admin/settings')!.roles,['Site logo','Browser icon','Default sharing image'])
  assert.ok(admin.entries.some(e=>e.href==='/admin/plugins'))
  assert.doesNotMatch(JSON.stringify(admin),/do not expose|blockedKeywords|children/)
  const editor=await usage('editor')
  assert.ok(editor.entries.some(e=>e.href==='/admin?page=landing'))
  assert.ok(editor.entries.every(e=>!e.href || e.href.startsWith('/admin?page=')))
  assert.equal((await request(path+'/usage',{headers:{role:'author'}})).status,403)
  await post('media/'+id+'/trash')
  db.exec('DELETE FROM site')
  assert.deepEqual((await usage('administrator')).sources,['the latest release'])
  assert.equal((await request(path,{method:'DELETE'})).status,409)
  assert.equal((await request(src)).status,200)
})

test('unused filter and purge agree for standalone patterns, site settings, archived designs and prior packages',async t=>{
  const {db,post,request}=await start(t)
  const {src,id}=await (await post('uploads',gif)).json()
  const path='/api/media/'+id
  const unused=async()=> (await (await request('/api/media?trash=1&unused=1',{headers:{role:'editor'}})).json()).items.map((row:MediaItem)=>row.id)
  await post('media/'+id+'/trash')
  for(const draft of [
    {patterns:[{id:'p',name:'A',children:[{type:'gallery',items:[{src}]}]}]},
    {settings:{icon:src}},{settings:{logo:src}},
    {packages:[{kind:'theme',templates:[{children:[{type:'video',poster:src}]}]}]},
    {pluginSettings:{download:{url:'https://example.org'+src+'?file'}}},
    {pages:[{title:'Archived',trashedAt:'yesterday',featuredImage:src}]}
  ]) {
    db.prepare('INSERT INTO site VALUES(?)').run(JSON.stringify(draft))
    assert.deepEqual(await unused(),[])
    assert.equal((await request(path,{method:'DELETE'})).status,409)
    db.exec('DELETE FROM site')
  }
  db.exec('CREATE TABLE package_history(content TEXT)')
  db.prepare('INSERT INTO package_history VALUES(?)').run(JSON.stringify({patterns:[{children:[{src}]}]}))
  assert.deepEqual(await unused(),[id])
  assert.equal((await request(path,{method:'DELETE'})).status,409)
  db.exec('DELETE FROM package_history')
  assert.equal((await request(path,{method:'DELETE'})).status,200)
})

test('WebVTT tracks keep UTF-8 cues, MIME, usage and deletion protection after Trash',async t=>{
  const {post,request,list,db,dir,reindex}=await start(t)
  const result=await post('uploads?name=English.vtt',webvtt)
  assert.equal(result.status,201)
  const track=await result.json()
  assert.equal(track.kind,'track')
  assert.equal(track.mime,'text/vtt')
  assert.match(track.src,/^\/uploads\/[\w-]+\.vtt$/)
  const served=await request(track.src)
  assert.equal(served.headers.get('content-type'),'text/vtt')
  assert.equal(served.headers.get('x-content-type-options'),'nosniff')
  assert.deepEqual(Buffer.from(await served.arrayBuffer()),Buffer.from(webvtt))
  writeFileSync(join(dir,'invalid.vtt'),'<script>bad()</script>')
  writeFileSync(join(dir,'local.vtt'),webvtt)
  reindex()
  assert.equal((await list('kind=track')).total,2)
  const poster=await (await post('uploads',gif)).json()
  const draft={pages:[{id:'video-page',title:'Media',children:[{type:'video',poster:poster.src,tracks:[{src:track.src}]}]}]}
  db.prepare('INSERT INTO site VALUES(?)').run(JSON.stringify(draft))
  for(const item of [poster,track]) {
    const path='/api/media/'+item.id
    const usage=await (await request(path+'/usage',{headers:{role:'editor'}})).json()
    assert.equal(usage.entries[0].id,'video-page')
    assert.deepEqual(usage.entries[0].roles,[item===poster?'Video poster':'Text tracks'])
    assert.equal((await post('media/'+item.id+'/trash')).status,200)
    assert.equal((await request(path,{method:'DELETE'})).status,409)
  }
})

test('WebVTT rejects scripts, style rules, invalid bytes, missing or malformed cue timings and oversized files',async t=>{
  const {post,dir}=await start(t)
  const cue='00:00.000 --> 00:01.000\nHello'
  for(const body of ['','STYLE\n::cue {color:red}\n\n'+cue,'REGION\nid:x\n\n'+cue,
    cue+'<script>alert(1)</script>',cue+'<img src="https://fake.invalid">',cue+'\u0000',
    '00:02.000 --> 00:01.000\nTest','00:60.000 --> 01:00.000\nTest','00:00.000 --> 00:01.000',
    '00:02.000 --> 00:03.000\nTest\n\n'+cue, '00:00.000 --> 00:01.000 url:https://example.com\nTest']) {
    assert.equal((await post('uploads?name=text.vtt','WEBVTT\n\n'+body)).status,400,body)
  }
  assert.equal((await post('uploads',Buffer.concat([Buffer.from('WEBVTT\n\n'+cue),Buffer.from([255])]))).status,400)
  assert.equal((await post('uploads','WEBVTT\n\n'+cue+'x'.repeat(256*1024))).status,413)
  assert.deepEqual(readdirSync(dir),['old.webp'])
})

test('a network policy changed during a streamed upload rejects it and removes pending image sizes',async t=>{
  const initial={quotaMiB:0,allowed:null}
  const policies:MediaPolicy[]=[initial,{quotaMiB:0,allowed:['document']},initial,{quotaMiB:1,allowed:null}]
  const {db,dir,post}=await start(t,()=>policies.shift()!)
  assert.equal((await post('uploads?name=image.webp',image)).status,403)
  assert.deepEqual(readdirSync(join(dir,'.sizes')),[])
  const bits=Buffer.alloc(1048577)
  bits.write('%PDF-1.7\n')
  assert.equal((await post('uploads?name=proof.pdf',bits)).status,413)
  assert.equal(db.prepare('SELECT count(*) n FROM media WHERE starter=0').get()!.n,1)
  assert.deepEqual(readdirSync(dir).sort(),['.sizes','old.webp'])
})

test('attachments are explicit, independent of usage and restricted to administrators and editors',async t=>{
  const {db,request,list,post,reindex}=await start(t)
  const {items}=await list()
  const file=items.find(item=>!item.starter), starter=items.find(item=>item.starter)
  assert.ok(file && starter)
  const page={id:'a',title:'Internal plan',slug:'plan',type:'page'}
  const work={id:'b',title:'Work',slug:'work',type:'project'}
  const removed={id:'c',title:'Deleted',slug:'deleted',type:'post',trashedAt:'yesterday'}
  const initial=JSON.stringify({pages:[{...page,visibility:'private',children:[{text:'secret'}]},work,removed]})
  db.prepare('INSERT INTO site VALUES(?)').run(initial)
  const path='/api/media/'+file.id
  const fields={title:'Plan',alt:'',description:'',caption:''}
  const save=(values:Record<string,unknown>,role='editor',id=file.id)=>request('/api/media/'+id,
    {method:'POST',headers:{role},body:JSON.stringify({...fields,...values})})
  const library=async (query=''):Promise<{items:MediaItem[],parents?:(typeof page & {path:string})[]}>=>{
    const response=await request('/api/media?attachments=1&'+query,{headers:{role:'editor'}})
    assert.equal(response.status,200)
    return response.json()
  }
  const choices=await library('parents=1&attachedTo=')
  assert.deepEqual(choices.parents,[{...page,path:'/plan'},{...work,path:'/project/work'}])
  const team={title:'Team',slug:'team',type:'page',children:[]}
  db.prepare('UPDATE site SET draft=?').run(JSON.stringify({pages:[page,{...page,id:'second',slug:'careers'},
    {...team,id:'p1',parentId:'a'},{...team,id:'p2',parentId:'second'}]}))
  const paths=await library('parents=1')
  assert.deepEqual(paths.parents?.filter(item=>item.title==='Team').map(item=>item.path).sort(),['/careers/team','/plan/team'])
  db.prepare('UPDATE site SET draft=?').run(initial)
  assert.deepEqual(choices.items.map(row=>row.id),[file.id])
  assert.equal(choices.items[0].attachedTo,'')
  const assign={previousAttachment:'',attachedTo:page.id}
  for (const query of ['attachments=1','parents=1','attachedTo=','attachedTo=a']) {
    assert.equal((await request('/api/media?'+query,{headers:{role:'author'}})).status,403)
  }
  assert.equal((await save(assign,'author')).status,403)
  assert.equal((await save(assign,'editor',starter.id)).status,409)
  assert.equal((await save({attachedTo:page.id})).status,400)
  for (const id of ['missing',removed.id]) assert.equal((await save({...assign,attachedTo:id})).status,409)
  assert.equal((await save(assign,'administrator')).status,200)
  reindex()
  const assigned=await library('attachedTo=a&unused=1')
  assert.equal(assigned.parents,undefined)
  assert.deepEqual(assigned.items.map(row=>row.attachedTo),['a'])
  assert.equal((await library('attachedTo=')).items.length,0)
  assert.equal((await save({...assign,title:'Stale',attachedTo:work.id})).status,409)
  assert.equal((await library('attachedTo=a')).items[0].title,'Plan')
  for(const url of [path,'/api/media']) {
    const body=await (await request(url,{headers:{role:'author'}})).text()
    assert.doesNotMatch(body,/attachedTo|Internal plan|parents|secret/)
  }
  db.prepare('UPDATE site SET draft=?').run(JSON.stringify({pages:[{...page,trashedAt:'today'},work]}))
  assert.equal((await save({title:'Renamed'})).status,200)
  const unavailable=await library('parents=1&attachedTo=a')
  assert.deepEqual(unavailable.parents,[{...work,path:'/project/work'}])
  assert.equal(unavailable.items[0].attachedTo,page.id)
  assert.equal((await save({previousAttachment:page.id,attachedTo:work.id})).status,200)
  const detach={previousAttachment:work.id,attachedTo:''}
  await post('media/'+file.id+'/trash')
  assert.equal((await save(detach)).status,409)
  await post('media/'+file.id+'/restore')
  assert.equal((await library('attachedTo=b')).items[0].src,file.src)
  assert.equal((await save(detach)).status,200)
  db.prepare('UPDATE site SET draft=?').run(JSON.stringify({pages:[{...work,featuredImage:file.src}]}))
  assert.equal((await library('attachedTo=')).items[0].id,file.id)
  assert.equal((await library('attachedTo=&unused=1')).items.length,0)
  assert.equal((await save({...assign,attachedTo:work.id})).status,200)
  await post('media/'+file.id+'/trash')
  assert.equal((await request(path,{method:'DELETE'})).status,409)
  assert.equal((await library('trash=1&attachedTo=b')).items[0].id,file.id)
  db.prepare('UPDATE site SET draft=?').run(JSON.stringify({pages:[work]}))
  assert.equal((await request(path,{method:'DELETE'})).status,200)
  assert.equal(db.prepare('SELECT * FROM media_attachments').get(),undefined)
})
