import type {TestContext} from 'node:test'
import type {User,MediaPolicy} from '../../server/types.ts'
import {select} from '../../server/sqlite.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,readdirSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {createMedia} from '../../server/media/media.ts'
import {xmlrpcMedia} from '../../server/wordpress/xmlrpc/xmlrpc-media.ts'
import {rpcResponse} from '../../server/wordpress/xmlrpc/xmlrpc-codec.ts'

const origin='https://studio.example'
const image=readFileSync(new URL('../../public/images/coast.webp',import.meta.url))
const photo={name:'Coast-line.webp',type:'image/webp',bits:image}
const pdf={name:'Proof.pdf',bits:Buffer.from('%PDF-1.7\n%%EOF\n')}
function fixture(t:TestContext,mediaPolicy?:()=>MediaPolicy) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-xmlrpc-media-'))
  const db=new DatabaseSync(':memory:')
  t.after(()=>{db.close();rmSync(dir,{recursive:true})})
  const media=createMedia(db,dir,mediaPolicy)
  const user:User={id:'a',name:'Writer',role:'author'}
  type Result=Awaited<ReturnType<typeof xmlrpcMedia>>
  type Options={user?:User|null;verify?:()=>void}
  function call(method:'wp.uploadFile'|'metaWeblog.newMediaObject',arg:unknown,options?:Options):Promise<Extract<Result,{id:number}>>
  function call(method:'wp.getMediaLibrary',arg?:unknown,options?:Options):Promise<Extract<Result,unknown[]>>
  function call(method:string,arg?:unknown,options?:Options):Promise<Result>
  function call(method:string,arg?:unknown,options?:Options) {
    return xmlrpcMedia({db,media,user,origin,method,arg,verify(){},...options})
  }
  const count=()=>select(db,'SELECT count(*) AS n FROM media WHERE starter=0',{n:'number'}).one().n
  return {call,db,dir,count}
}

test('XML-RPC and MetaWeblog uploads share network category and storage limits',async t=>{
  let policy={quotaMiB:1,allowed:['image']}
  const {call,dir,count}=fixture(t,()=>policy)
  await assert.rejects(call('wp.uploadFile',pdf),{status:403})
  policy={quotaMiB:1,allowed:['document']}
  const bits=Buffer.alloc(1048576)
  pdf.bits.copy(bits)
  await call('metaWeblog.newMediaObject',{...pdf,bits})
  await assert.rejects(call('wp.uploadFile',pdf),{status:413})
  assert.equal(count(),1)
  assert.equal(readdirSync(dir).length,1)
})

test('uploads preserve original bytes and plain metadata, returning native IDs and public responsive URLs',async t=>{
  const {call,db,dir}=fixture(t)
  const arg=Object.assign(Object.create(null),photo,{title:'  Côte  ',caption:'A & B',description:'Copy',alt:'<clouds>',overwrite:false})
  const upload=await call('wp.uploadFile',arg)
  assert.equal(upload.id,upload.attachment_id)
  assert.ok(Number.isInteger(upload.id))
  assert.equal(upload.url,upload.link)
  assert.equal(upload.file,photo.name)
  assert.equal(upload.parent,0)
  assert.ok(upload.date_created_gmt instanceof Date)
  assert.equal(upload.type,photo.type)
  assert.equal(upload.title,'Côte')
  assert.equal(upload.description,arg.description)
  assert.equal(upload.alt,arg.alt)
  assert.equal(upload.caption,arg.caption)
  assert.equal(upload.metadata.filesize,image.length)
  assert.ok(upload.metadata.width && upload.metadata.width>240 && upload.metadata.height && upload.metadata.height>0)
  assert.ok(upload.metadata.sizes)
  assert.equal(upload.metadata.sizes.thumbnail.width,240)
  assert.equal(upload.metadata.sizes.thumbnail.url,upload.thumbnail)
  assert.match(upload.thumbnail,/^https:\/\/studio\.example\/uploads\/sizes\/240\/uploads\//)
  const row=select(db,'SELECT * FROM media WHERE id=?',{src:'text'}).one(upload.id)
  assert.equal(upload.link,origin+row.src)
  assert.deepEqual(readFileSync(join(dir,upload.metadata.file)),image)
  const item=await call('wp.getMediaItem',String(upload.id))
  const {id,file,url,...rest}=upload
  assert.deepEqual(item,rest)
  assert.match(rpcResponse(item),/&lt;clouds&gt;/)
  const duplicate=await call('metaWeblog.newMediaObject',photo)
  assert.notEqual(duplicate.id,upload.id)
  assert.notEqual(duplicate.link,upload.link)
  assert.equal(duplicate.title,'Coast line')
  assert.deepEqual(await call('wp.getMediaItem',id),item)
})

test('library filters paginate active files without exposing usage, private entries or Trash',async t=>{
  const {call,db}=fixture(t)
  const uploads=[]
  for(let i=1;i<=6;i++) uploads.push(await call('wp.uploadFile',{...pdf,name:'Proof-'+i+'.pdf',caption:i===2?'Snow':'Rain'}))
  const latest=uploads.at(-1)
  assert.ok(latest)
  assert.equal(latest.type,'application/pdf')
  assert.equal(latest.thumbnail,latest.link)
  assert.equal(latest.metadata.width,undefined)
  assert.equal((await call('wp.getMediaLibrary')).length,5)
  const items=await call('wp.getMediaLibrary',{number:'2',offset:1,mime_type:'application/pdf',parent_id:'0'})
  assert.deepEqual(items.map(row=>row.attachment_id),[uploads[4].id,uploads[3].id])
  assert.equal((await call('wp.getMediaLibrary',{mime_type:'application/*',search:'snow'}))[0].attachment_id,uploads[1].id)
  assert.deepEqual(await call('wp.getMediaLibrary',{parent_id:912}),[])
  assert.ok((await call('wp.getMediaLibrary',{mime_type:'image'})).every(item=>item.type.startsWith('image/')))
  db.exec('CREATE TABLE site(draft TEXT)')
  db.prepare('INSERT INTO site VALUES(?)').run(JSON.stringify({privateTitle:'Secret page',src:latest.link.slice(origin.length)}))
  const xml=rpcResponse(await call('wp.getMediaLibrary',{mime_type:'application',number:100}))
  assert.doesNotMatch(xml,/Secret page|privateTitle|entries|sources|trashed|starter/)
  db.prepare('UPDATE media SET trashed=1 WHERE id=?').run(latest.id)
  await assert.rejects(call('wp.getMediaItem',latest.id),{status:404})
  assert.equal((await call('wp.getMediaLibrary',{mime_type:'application/pdf'}))[0].attachment_id,uploads[4].id)
})

test('all methods require upload permission and uploads verify the account after image processing',async t=>{
  const {call,dir,count}=fixture(t)
  for(const user of [{id:'a',name:'A',role:'contributor'},{id:'b',name:'B',role:'subscriber'},{id:'c',name:'C',role:'editor',disabled:true},null] as const) {
    for(const [method,arg] of [['wp.uploadFile',photo],['metaWeblog.newMediaObject',photo],['wp.getMediaLibrary',{}],['wp.getMediaItem',1]] as const)
      await assert.rejects(call(method,arg,{user}),{status:403})
  }
  await assert.rejects(call('wp.uploadFile',photo,{verify:undefined}),{status:403})
  let checked=0
  await assert.rejects(call('wp.uploadFile',photo,{verify(){
    checked++
    assert.equal(count(),0)
    assert.ok(readdirSync(join(dir,'.sizes')).length>0)
    throw Object.assign(Error('Revoked'),{status:403})
  }}),{status:403})
  assert.equal(checked,1)
  assert.equal(count(),0)
  assert.deepEqual(readdirSync(dir),['.sizes'])
  assert.deepEqual(readdirSync(join(dir,'.sizes')),[])
})

test('file names, MIME, metadata and binary limits fail closed before creating a library item',async t=>{
  const {call,dir,count}=fixture(t)
  for(const changes of [{name:'../proof.pdf'},{name:'C:\\proof.pdf'},{name:'a\0b.pdf'},{name:'image.png'},{name:'file.php'},
    {bits:'JVBERi0xLjc='},{bits:Buffer.from('invalid')},{bits:Buffer.alloc(0)},{type:'image/jpeg'},{type:55},
    {title:' '},{alt:'a'.repeat(1001)},{caption:[]},{description:'x'.repeat(4001)},
    {post_id:1},{overwrite:true},{url:'https://other.example/remote.pdf'}])
    await assert.rejects(call('wp.uploadFile',{...pdf,...changes}),{status:400})
  await assert.rejects(call('wp.uploadFile',{name:'track.vtt',bits:Buffer.from('WEBVTT\n\n<script>')}),{status:400})
  const bits=Buffer.alloc(8*1024*1024+1)
  pdf.bits.copy(bits)
  await assert.rejects(call('wp.uploadFile',{...pdf,bits}),{status:413})
  assert.equal(count(),0)
  assert.deepEqual(readdirSync(dir),[])
  const item=await call('wp.uploadFile',{...pdf,bits:bits.subarray(0,-1)})
  assert.equal(item.metadata.filesize,8*1024*1024)
})

test('invalid media filters and IDs cannot select extra rows or private data',async t=>{
  const {call}=fixture(t)
  for(const id of [0,-1,true,'1e2','1 OR 1=1',null,{},2147483648])
    await assert.rejects(call('wp.getMediaItem',id),{status:400})
  for(const query of [null,[],Buffer.alloc(1),{number:-1},{number:101},{offset:1.5},{parent_id:-1},
    {trash:true},{unused:true},{search:{}},{mime_type:"image%' OR 1=1"}])
    await assert.rejects(call('wp.getMediaLibrary',query),{status:400})
  await assert.rejects(call('wp.deleteMediaItem',1),{status:-32601})
})
