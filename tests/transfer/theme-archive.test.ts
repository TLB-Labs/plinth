import test from 'node:test'
import assert from 'node:assert/strict'
import {crc32,deflateRawSync} from 'node:zlib'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {createAccounts} from '../../server/admin/accounts.ts'
import {createCMS} from '../../server.ts'
import {starter} from '../../public/blocks/model.ts'
import {previewThemeZip} from '../../server/transfer/theme-archive.ts'
import {validatePackage} from '../../public/extensions/extensions.ts'

// Small fixtures with independently adjustable headers for invalid archive cases.
type ZipEntry=[string,string|Buffer,{encrypted?:boolean,crc?:number,size?:number,link?:boolean}?]
function zip(files:ZipEntry[]) {
  const local=[],directory=[]
  let offset=0
  for(const [name,value,options={}] of files) {
    const path=Buffer.from(name),bytes=Buffer.from(value),compressed=deflateRawSync(bytes)
    const header=Buffer.alloc(30)
    header.writeUInt32LE(0x04034b50)
    header.writeUInt16LE(20,4)
    header.writeUInt16LE(0x800+Number(!!options.encrypted),6)
    header.writeUInt16LE(8,8)
    header.writeUInt32LE(options.crc??crc32(bytes),14)
    header.writeUInt32LE(compressed.length,18)
    header.writeUInt32LE(options.size??bytes.length,22)
    header.writeUInt16LE(path.length,26)
    local.push(header,path,compressed)
    const entry=Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50)
    entry.writeUInt16LE(0x314,4)
    header.copy(entry,6,4)
    if(options.link) entry.writeUInt32LE(0xa1ff0000,38)
    entry.writeUInt32LE(offset,42)
    directory.push(entry,path)
    offset+=header.length+path.length+compressed.length
  }
  const end=Buffer.alloc(22),central=Buffer.concat(directory)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(files.length,8)
  end.writeUInt16LE(files.length,10)
  end.writeUInt32LE(central.length,12)
  end.writeUInt32LE(offset,16)
  return Buffer.concat([...local,central,end])
}

const base=JSON.stringify({version:3,styles:{color:{background:'#ffeecc',text:'#222'},typography:{fontFamily:'Georgia'}}})
const files:ZipEntry[]=[
  ['grove/theme.json',base],
  ['grove/parts/header.html','<!-- wp:site-title /-->'],
  ['grove/templates/single.html','<!-- wp:template-part {"slug":"header"} /--><!-- wp:post-title /--><!-- wp:post-content /-->'],
  ['grove/styles/night.json','{"title":"Midnight","styles":{"color":{"background":"#112244"}}}'],
  ['grove/styles/invalid.json','broken'],
  ['grove/templates/unknown.html','<h1>Unsupported</h1>'],
  ['grove/functions.php','<?php echo "do-not-run"; ?>'],
  ['grove/styles/custom.css','body{color:red}'],
  ['grove/patterns/about.php','<?php /* Private text */ ?>'],
  ['other/templates/page.html','<p>Ignored</p>']
]

test('preview reads one WordPress block theme in memory with selectable variations and linked designs',async()=>{
  const site=starter(),original=structuredClone(site)
  const {styles,patterns,templates,skipped,ignored}=await previewThemeZip(zip(files),site,[])
  assert.deepEqual(site,original)
  assert.equal(ignored,4)
  assert.equal(styles.length,2)
  assert.equal(styles[0].pkg.styles.paper,'#ffeecc')
  assert.equal(styles[1].pkg.styles.paper,'#112244')
  assert.equal(styles[1].pkg.styles.body,'Georgia')
  assert.equal(styles[1].pkg.styles.ink,'#222222')
  assert.equal(styles[1].pkg.id,'wp-grove-midnight')
  assert.deepEqual(templates.map(t=>t.slug),['single-post'])
  assert.equal(patterns.length,1)
  assert.equal(templates[0].children[0].syncId,patterns[0].id)
  validatePackage({...styles[1].pkg,patterns,templates})
  assert.match(skipped.join('\n'),/styles\/invalid.json/)
  assert.match(skipped.join('\n'),/templates\/unknown.html/)
  assert.doesNotMatch(JSON.stringify({styles,templates,patterns,skipped}),/do-not-run|Private text|body\{color:red\}|Ignored/)
  assert.equal((await previewThemeZip(zip([['theme.json',base]]),site,[])).styles.length,1)
})

test('invalid ZIPs, ambiguous names, unreadable files and excessive content fail before preview',async()=>{
  const read=(files:ZipEntry[])=>previewThemeZip(zip(files),starter(),[])
  await assert.rejects(previewThemeZip(Buffer.from('invalid'),starter(),[]),{status:400})
  const invalid:ZipEntry[][]=[
    [['theme.json',base],['theme.json',base]],
    [['theme.json',base],['THEME.JSON',base]],
    [['theme.json',base],['other/theme.json',base]],
    [['theme.json',base],['../readme.txt','bad']],
    [['theme.json',base],['/absolute','bad']],
    [['theme.json',base],['parts\\header.html','bad']],
    [['theme.json',base,{link:true}]],
    [['theme.json',base,{encrypted:true}]],
    [['theme.json',base,{size:2}]],
    [['theme.json',base,{crc:12}]],
    [['theme.json',Buffer.from([0xc0,0xff])]],
    [['theme.json','{"version":1}']],
    [['style.css','body{color:black}']]
  ]
  for(const entries of invalid) await assert.rejects(read(entries),{status:400})
  await assert.rejects(read([['theme.json',base],['parts/huge.html','a'.repeat(256*1024+1)]]),{status:413})
  await assert.rejects(read([['theme.json',base],...Array.from({length:9},(_,i):ZipEntry=>['parts/p'+i+'.html','x'.repeat(256*1024)])]),{status:413})
  await assert.rejects(read([['theme.json',base],...Array.from({length:81},(_,i):ZipEntry=>['templates/p'+i+'.html','hello'])]),{status:400})
  await assert.rejects(read([['theme.json',base],...Array.from({length:25},(_,i):ZipEntry=>['styles/s'+i+'.json','{}'])]),{status:400})
})

test('the preview endpoint requires a signed-in administrator and does not modify the draft or publish',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-themezip-'))
  const db=new DatabaseSync(join(dir,'plinth.sqlite'))
  createAccounts(db)
  for(const role of ['administrator','editor']) {
    db.prepare('INSERT INTO accounts(id,name,email,password,role,owner) VALUES(?,?,?,?,?,?)')
      .run(role,role,role+'@example.test','fake',role,Number(role==='administrator'))
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(role).digest('hex'),role,Date.now()+60000)
  }
  const server=createCMS(dir)
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  t.after(async()=>{await new Promise<void>(done=>server.close(()=>done()));db.close();rmSync(dir,{recursive:true})})
  const address=server.address()
  assert.ok(address && typeof address==='object')
  const origin='http://127.0.0.1:'+address.port
  const send=(role:string,headers={},body=zip(files))=>fetch(origin+'/api/theme-preview',{method:'POST',body,
    headers:{origin,'X-Plinth':'editor',cookie:'plinth_administrator='+role,...headers}})
  assert.equal((await send('anonymous')).status,401)
  assert.equal((await send('editor')).status,403)
  assert.equal((await send('administrator',{origin:'https://other.test'})).status,403)
  assert.equal((await send('administrator',{},zip([]))).status,400)
  const result=await send('administrator')
  assert.equal(result.status,200)
  assert.equal((await result.json()).templates[0].slug,'single-post')
  assert.equal(db.prepare('SELECT version FROM site').get()?.version,0)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM releases').get()?.n,0)
})
