import {IncomingMessage,ServerResponse} from 'node:http'
import {Socket} from 'node:net'
import type {User} from '../../types/admin.ts'
import type {Font} from '../../types/design.ts'
import type {TestContext} from 'node:test'
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createFonts } from '../../server/media/fonts.ts'
import { fontCSS, fontChoices, fontKey } from '../../public/design/fonts.ts'
import { createCMS } from '../../server.ts'
import { documentHTML } from '../../public/site/render.ts'
import { createBackup, restoreBackup } from '../../scripts/backup.ts'

const fixture=(style:string)=>readFileSync(new URL('../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-'+style+'.woff2',import.meta.url))
const normal=fixture('normal'),italic=fixture('italic')
const admin:User={role:'administrator',name:'Admin',id:'admin'}
const variable='?family=Studio+Sans&style=normal&min=100&max=900'

test('only the registered normal face used for body text gets a font preload',async t=>{
  const [face]=await setup(t).post()
  const html=(body?:string,fonts=[face])=>documentHTML({name:'Example',theme:'',plugins:[],pages:[],styles:{body},fonts},{title:'Example',slug:'',children:[]},{},'',{content:''})
  assert.match(html(),/preload" href="\/inter\.woff2"/)
  assert.ok(html(face.key).includes('preload" href="'+face.src+'"'))
  assert.doesNotMatch(html(face.key),/inter\.woff2/)
  assert.doesNotMatch(html('Georgia'),/rel="preload"/)
  for(const invalid of [{style:'italic'},{min:600},{src:'/fake" onload="code'}]) {
    assert.doesNotMatch(html(face.key,[{...face,...invalid}]),/rel="preload"|onload=/)
  }
})

function setup(t:TestContext) {
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  db.exec('CREATE TABLE site(draft TEXT);CREATE TABLE releases(content TEXT);CREATE TABLE revisions(content TEXT)')
  const fonts=createFonts(db)
  async function handle(method:string,path:string,data:Buffer=normal,user:User=admin) {
    const req=Object.assign(new IncomingMessage(new Socket()),{method,url:'/api/fonts'+path})
    try {
      let reply:unknown
      await fonts.handle(req,new ServerResponse(req),(_,body)=>{reply=body},user,async()=>data)
      const faces=fonts.list()
      assert.deepEqual(reply,{faces})
      return faces
    } finally {req.socket.destroy()}
  }
  return {db,fonts,post:(path=variable,data:Buffer=normal,user?:User)=>handle('POST',path,data,user),remove:(id:string)=>handle('DELETE','/'+id),handle}
}

test('families share an opaque CSS name across non-overlapping faces and accept no CSS or remote URLs',async t=>{
  const {post,remove}=setup(t)
  const [first]=await post()
  assert.equal(first.family,'Studio Sans')
  assert.equal(first.size,normal.length)
  assert.ok(fontKey(first.key))
  assert.ok(!('data' in first))
  const faces=await post('?family=studio%20%20sans&min=100&max=900&style=italic',italic)
  assert.equal(faces.length,2)
  assert.deepEqual(fontChoices(faces),[[first.key,first.family]])
  const css=fontCSS(faces)
  assert.match(css,/font-style:italic;font-weight:100 900;font-display:swap/)
  assert.ok(css.includes('url('+first.src+')'))
  assert.doesNotMatch(css,/Studio|https?:/)
  for(const bad of [{key:'Inter;display:none'},{min:'normal'},{style:'url(other)'},{id:'../other'},{src:'https://example.test/font.woff2'}]) {
    assert.equal(fontCSS([{...first,...bad}]),'')
  }
  await assert.rejects(post('?family=STUDIO+SANS&min=800'),{status:409})
  const extended=await post('?family=Studio+Sans&min=950')
  assert.equal(extended.length,3)
  assert.equal((await remove(first.id)).length,2)
  await assert.rejects(remove(first.id),{status:404})
})

test('administrator permissions, metadata, file size, table directory and compressed stream are checked',async t=>{
  const {fonts,handle,post}=setup(t)
  for(const method of ['GET','POST','DELETE']) await assert.rejects(handle(method,'',normal,{...admin,role:'editor'}),{status:403})
  for(const params of ['?family=Inter','?family=A%3Bcolor%3Ared','?family=Var&min=800&max=600',
    '?family=Var&min=0','?family=Var&max=1001','?family=Var&style=oblique','?family=Var&min=500.1']) {
    await assert.rejects(post(params),{status:400})
  }
  await assert.rejects(post(variable,Buffer.alloc(4*1024*1024+1)),{status:413})
  const corrupt=(offset:number,value:number)=>{const data=Buffer.from(normal);data.writeUInt32BE(value,offset);return data}
  for(const input of [Buffer.from('wOF2'),normal.subarray(0,90),corrupt(0,0),corrupt(4,0),corrupt(12,0),corrupt(16,0xffffffff),
    corrupt(20,normal.length),corrupt(28,40),corrupt(48,0xffffffff),corrupt(160,0xffffffff)]) {
    await assert.rejects(post(variable,input),{status:400})
  }
  assert.deepEqual(fonts.list(),[])
})

test('fonts referenced by global styles, nested blocks, responsive overrides or history cannot be removed',async t=>{
  const {db,post,remove}=setup(t)
  const [face]=await post()
  db.exec('CREATE TABLE draft_copies(content TEXT)')
  for(const [table,data] of [['site',{styles:{body:face.key}}],['site',{styles:{heading:face.key}}],
    ['releases',{templates:[{children:[{font:face.key}]}]}],['revisions',{children:[{mobile:{font:face.key}}]}],
    ['draft_copies',{patterns:[{children:[{mobile:{font:face.key}}]}]}]]) {
    db.prepare('INSERT INTO '+table+' VALUES(?)').run(JSON.stringify(data))
    await assert.rejects(remove(face.id),{status:409})
    db.exec('DELETE FROM '+table)
  }
  db.prepare('INSERT INTO site VALUES(?)').run(JSON.stringify({fonts:[face],title:face.key}))
  assert.deepEqual(await remove(face.id),[])
})

test('an isolated site serves immutable font bytes, and SQLite backup and restore preserve the site-local library',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-fonts-'))
  const source=join(dir,'source'),snapshot=join(dir,'snapshot'),target=join(dir,'restored')
  const sites:ReturnType<typeof createCMS>[]=[]
  t.after(async()=>{
    for(const server of sites) await new Promise<void>(resolve=>server.close(()=>resolve()))
    rmSync(dir,{recursive:true})
  })
  async function listen(path:string) {
    const server=createCMS(path)
    sites.push(server)
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
    const address=server.address()
    assert.ok(address && typeof address==='object')
    return 'http://127.0.0.1:'+address.port
  }
  const origin=await listen(source)
  const auth:Record<string,string>=process.env.PLINTH_PASSWORD ? {authorization:'Basic '+Buffer.from('admin:'+process.env.PLINTH_PASSWORD).toString('base64')} : {}
  const response=await fetch(origin+'/api/fonts'+variable,{method:'POST',body:normal,headers:{...auth,origin,'x-plinth':'editor'}})
  assert.equal(response.status,201)
  const {faces:[face]}:{faces:Font[]}=await response.json()
  const head=await fetch(origin+face.src,{method:'HEAD'})
  assert.equal(head.headers.get('content-type'),'font/woff2')
  assert.equal(head.headers.get('content-length'),String(normal.length))
  assert.match(head.headers.get('cache-control')!,/immutable/)
  assert.equal((await fetch(origin+'/fonts/other.woff2')).status,404)
  await createBackup(source,snapshot)
  await restoreBackup(snapshot,target)
  const restored=await listen(target)
  const metadata=await (await fetch(restored+'/api/fonts',{headers:auth})).json()
  assert.deepEqual(metadata.faces,[face])
  assert.deepEqual(Buffer.from(await (await fetch(restored+face.src)).arrayBuffer()),normal)
  const unrelated=await listen(join(dir,'unrelated'))
  assert.equal((await fetch(unrelated+face.src)).status,404)
})
