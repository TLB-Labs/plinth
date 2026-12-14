import type {Request,Response,Send,DB,User,Body} from '../types.ts'
import type {Font} from '../../types/design.ts'
import {select} from '../sqlite.ts'
import { randomBytes } from 'node:crypto'
import { promisify } from 'node:util'
import { brotliDecompress } from 'node:zlib'
import { requirePermission } from '../admin/accounts.ts'
import { check } from '../content/content-store.ts'
import { fonts as builtins } from '../../public/extensions/extensions.ts'

const limit=4*1024*1024
const expanded=24*1024*1024
const decompress=promisify(brotliDecompress)
const id=()=>randomBytes(16).toString('hex')

// Check the single-face WOFF2 container and the bounded Brotli stream before storage.
async function validate(data:Buffer) {
  const invalid='Choose a valid, single-face WOFF2 font.'
  check(data.length<=limit,'Choose a font up to 4 MiB.',413)
  check(data.length>=48 && data.toString('latin1',0,4)==='wOF2' &&
    [0x00010000,0x4f54544f].includes(data.readUInt32BE(4)) && data.readUInt32BE(8)===data.length,invalid)
  const tables=data.readUInt16BE(12), size=data.readUInt32BE(16), compressed=data.readUInt32BE(20)
  check(tables>=6 && tables<=256 && size>=12+tables*16 && size<=expanded && compressed>0,invalid)
  let offset=48, length=0
  function uintBase128() {
    let n=0
    for(let i=0;i<5;i++) {
      const byte=data[offset++]
      check(byte!==undefined && (i || byte!==128) && n<0x2000000,invalid)
      n=n*128+(byte&127)
      if(!(byte&128)) return n
    }
    check(false,invalid)
  }
  const names=['cmap','head','hhea','hmtx','maxp','name','OS/2','post','cvt ','fpgm','glyf','loca']
  const records=new Map<string|number,{offset:number;bytes:number}>()
  for(let i=0;i<tables;i++) {
    const flags=data[offset++], index=flags&63
    let tag:string|number=names[index] || index
    if(index===63) {
      tag=data.toString('latin1',offset,offset+4)
      offset+=4
    }
    check(!records.has(tag),invalid)
    const original=uintBase128()
    const transformed=typeof tag==='string' && ['glyf','loca'].includes(tag)?flags>>6!==3:flags>>6!==0
    const bytes=transformed?uintBase128():original
    check(original<=expanded && length+bytes<=expanded,invalid)
    records.set(tag,{offset:length,bytes})
    length+=bytes
  }
  const end=offset+compressed
  check(end<=data.length && names.slice(0,6).every(tag=>records.get(tag)?.bytes),invalid)
  let boundary=end
  for(const field of [28,40]) {
    const start=data.readUInt32BE(field), bytes=data.readUInt32BE(field+4)
    if(!start && !bytes) continue
    check(bytes>0 && start===Math.ceil(boundary/4)*4 && start+bytes<=data.length,invalid)
    boundary=start+bytes
  }
  check(data.length-boundary<=3,invalid)
  const raw=await decompress(data.subarray(offset,end),{maxOutputLength:length}).catch(()=>null)
  const head=records.get('head')
  check(raw?.length===length && head && head.bytes>=54 && raw.readUInt32BE(head.offset+12)===0x5f0f3cf5,invalid)
}

export function createFonts(db:DB) {
  db.exec(`CREATE TABLE IF NOT EXISTS fonts (
    id TEXT PRIMARY KEY, key TEXT NOT NULL, family TEXT NOT NULL, style TEXT NOT NULL,
    min INTEGER NOT NULL, max INTEGER NOT NULL, data BLOB NOT NULL
  )`)
  const catalog=select(db,'SELECT id,key,family,style,min,max,length(data) AS size FROM fonts ORDER BY family,style,min',
    {id:'text',key:'text',family:'text',style:'text',min:'number',max:'number',size:'number'})
  const list=()=>catalog.all().map(f=>({...f,src:'/fonts/'+f.id+'.woff2'}))
  const get=select(db,'SELECT data FROM fonts WHERE id=?',{data:'blob'})
  function asset(req:Request,res:Response,send:Send) {
    const match=req.url.split('?')[0].match(/^\/fonts\/([a-f0-9]{32})\.woff2$/)
    const row=match && get.get(match[1])
    check(row,'Font not found.',404)
    res.setHeader('Content-Length',row.data.length)
    return send(200,req.method==='HEAD'?null:row.data,'font/woff2','public, max-age=31536000, immutable')
  }
  function remove(face:Font) {
    const refs=[['site','draft','the draft'],['releases','content','a release'],['revisions','content','a revision']]
    const tableExists=db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?")
    if(tableExists.get('package_history')) refs.push(['package_history','content','a previous package'])
    if(tableExists.get('draft_copies')) refs.push(['draft_copies','content','a draft recovery copy'])
    for(const [table,column,label] of refs) {
      const used=db.prepare(`SELECT 1 FROM ${table} WHERE instr(${column},?) AND EXISTS
        (SELECT 1 FROM json_tree(${column}) WHERE key IN ('font','body','heading') AND value=?) LIMIT 1`).get(face.key,face.key)
      check(!used,'This family is used in '+label+'. Referenced fonts must stay installed.',409)
    }
    db.prepare('DELETE FROM fonts WHERE id=?').run(face.id)
  }
  async function handle(req:Request,res:Response,send:Send,user:User,body:Body) {
    requirePermission(user,'admin')
    const {pathname,searchParams:params}=new URL(req.url,'http://localhost')
    if(pathname==='/api/fonts' && ['GET','HEAD'].includes(req.method)) return send(200,{faces:list()})
    const match=pathname.match(/^\/api\/fonts\/([a-f0-9]{32})$/)
    if(match && req.method==='DELETE') {
      const face=list().find(f=>f.id===match[1])
      check(face,'Font not found.',404)
      db.exec('BEGIN IMMEDIATE')
      try {
        remove(face)
        db.exec('COMMIT')
      } catch (error) {db.exec('ROLLBACK');throw error}
      return send(200,{faces:list()})
    }
    check(pathname==='/api/fonts' && req.method==='POST','Unknown font operation.',404)
    const family=(params.get('family') || '').trim().normalize().replace(/ +/g,' ')
    const style=params.get('style') || 'normal'
    const min=Number(params.get('min') || 400),max=Number(params.get('max') || min)
    check(/^[\p{L}\p{N}][\p{L}\p{N}\p{M} ._-]{0,69}$/u.test(family),'Use a family name of up to 70 letters, numbers, spaces, periods, hyphens or underscores.')
    check(!builtins.some(f=>f.toLowerCase()===family.toLowerCase()),'Choose a name different from a built-in family.')
    check(['normal','italic'].includes(style) && Number.isInteger(min) && Number.isInteger(max) && min>=1 && min<=max && max<=1000,
      'Choose normal or italic and a weight or range from 1 to 1000.')
    const data=await body(req,limit)
    await validate(data)
    const existing=list().filter(f=>f.family.toLowerCase()===family.toLowerCase())
    check(!existing.some(f=>f.style===style && min<=f.max && max>=f.min),'That style and weight already exist in this family.',409)
    const key=existing[0]?.key || 'pf-'+id()
    db.prepare('INSERT INTO fonts VALUES (?,?,?,?,?,?,?)').run(id(),key,existing[0]?.family || family,style,min,max,data)
    return send(201,{faces:list()})
  }
  return {list,asset,handle}
}
