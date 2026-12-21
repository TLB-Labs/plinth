import type {OutgoingHttpHeaders} from 'node:http'
import type {Plugins} from '../../types/extensions.ts'
import type {MediaBlocker} from '../../types/admin.ts'
import type {DB,Request,Response,Send,User,MediaItem,MediaPolicy,Site,SiteSettings,Entry,Block,Input} from '../types.ts'
import {record,jsonObject} from '../input.ts'
import {select} from '../sqlite.ts'
import { randomUUID } from 'node:crypto'
import {maxModelBytes,validModel} from '../../plugins/official/glb.ts'
import { open, readFile, rename, unlink } from 'node:fs/promises'
import { closeSync, createReadStream, opendirSync, openSync, readSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createImageSizes } from './responsive-image.ts'
import { imageInfo } from '../../public/site/responsive-image.ts'
import { permalink,walkBlocks } from '../../public/site/content.ts'
import { can, requirePermission } from '../admin/accounts.ts'

const types = {
  jpg:'image/jpeg', png:'image/png', gif:'image/gif', webp:'image/webp', avif:'image/avif',
  mp3:'audio/mpeg', wav:'audio/wav', ogg:'audio/ogg', m4a:'audio/mp4',
  mp4:'video/mp4', webm:'video/webm', pdf:'application/pdf', vtt:'text/vtt', glb:'model/gltf-binary'
}
const limits = {image:8, audio:64, video:128, document:32}
const headerLimit = 256 * 1024
// The old dot-UUID format has no owner. Count it in Site health but never guess who wrote it.
export const temporaryUpload=/^\.(?:plinth-upload-([1-9]\d{0,9})-)?[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

function discardInterruptedUpload(directory:string,name:string) {
  const owner=temporaryUpload.exec(name)?.[1]
  if(!owner) return
  try {
    process.kill(Number(owner),0)
  } catch(error) {
    // An existing or inaccessible process may still be streaming this upload.
    if(record(error) && error.code==='ESRCH') {
      try { unlinkSync(join(directory,name)) } catch { /* Site health reports remaining files. */ }
    }
  }
}
const usedSQL='SELECT coalesce(sum(size),0) AS bytes FROM media WHERE starter=0'
const quotaError='This file exceeds the site’s remaining media space.'
const kindError='The network owner has disabled this upload category.'

const sizeColumns={src:'text',width:'number?',height:'number?',size:'number',animated:'number'} as const
const mediaColumns={...sizeColumns,id:'number',name:'text',kind:'mediaKind',mime:'text',created:'text',starter:'number',trashed:'number',
  title:'text',alt:'text',caption:'text',description:'text'} as const
type UploadInfo=Pick<MediaItem,'width'|'height'|'kind'|'mime'|'size'|'animated'> & {ext:string}
type Insert=(src:string,name:string,info:UploadInfo,created:Date,starter:boolean,uploading?:boolean)=>MediaItem
type Allowance=()=>MediaPolicy & {remaining:number|null}|undefined
type UsageSource=Partial<Entry> & Pick<SiteSettings,'logo'|'icon'|'shareImage'> & {name?:string;kind?:string}
type Reference={id:string;title:string;trashed:string|null;template:boolean;kind:string;roles:string[];releaseRoles?:string[];scope:'draft'|'release'|'both';href:string}
type ImageSources=Pick<Site,'settings'|'templates'> & {pages:Partial<Pick<Entry,'featuredImage'|'trashedAt'|'children'>>[]}
const extension=(ext?:string):ext is keyof typeof types=>!!ext && Object.hasOwn(types,ext)

export function uploadedBytes(db:DB) {
  return select(db,usedSQL,{bytes:'number'}).one().bytes
}

function check(ok:unknown, message:string, status = 400):asserts ok {
  if (!ok) throw Object.assign(new Error(message), {status})
}

// Accept a bounded WebVTT subset. Cue text never becomes HTML. Exclude STYLE,
// REGION, metadata, arbitrary tags and cue settings that could reference files.
function validVTT(data:Buffer) {
  let text
  try { text=new TextDecoder('utf-8',{fatal:true}).decode(data) } catch { return false }
  if(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]|<(?!\/?(?:b|i|u|ruby|rt)>)/.test(text)) return false
  const [header,...blocks]=text.replace(/\r\n?/g,'\n').trimEnd().split(/\n{2,}/)
  if(!/^WEBVTT(?:[ \t][^\n]*)?$/.test(header) || header.includes('-->')) return false
  function time(value:string) {
    const match=/^(?:(\d{2,9}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/.exec(value)
    return match ? Number(match[1] || 0)*3600000 + Number(match[2])*60000 + Number(match[3])*1000 + Number(match[4]) : NaN
  }
  let previous=-1
  for(const block of blocks) {
    const lines=block.split('\n')
    if(/^NOTE(?:[ \t]|$)/.test(lines[0])) {
      if(block.includes('-->')) return false
      continue
    }
    const i=lines[0].includes('-->')?0:1
    if(!lines[i+1] || /^(?:STYLE|REGION)$/.test(lines[0])) return false
    const [from,arrow,to,...settings]=lines[i].split(/[ \t]+/)
    const start=time(from)
    if(arrow!=='-->' || !(start>=previous && time(to)>start)) return false
    if(settings.some(s=>!/^(?:vertical|line|position|size|align):[a-z0-9.,%-]+$/.test(s))) return false
    if(lines.slice(i+1).some(line=>line.includes('-->'))) return false
    previous=start
  }
  return previous>=0
}

// Read only the container header, including JPEG markers before the first frame.
function inspect(data:Buffer):[extension?:(keyof typeof types),width?:number|null,height?:number|null,animated?:boolean] {
  const at = (offset:number, text:string) => data.toString('latin1', offset, offset + text.length) === text
  const sig = data.toString('hex', 0, 8)
  const le = (pos:number) => data.readUInt16LE(pos)
  if (at(0,'WEBVTT') || at(0,'\xef\xbb\xbfWEBVTT')) return ['vtt']
  if (data.length < 12) return []
  if (at(0,'glTF')) return ['glb']
  if (sig === '89504e470d0a1a0a' && data.length >= 33 && at(12,'IHDR'))
    return ['png',data.readUInt32BE(16),data.readUInt32BE(20)]
  if (at(0,'GIF87a') || at(0,'GIF89a')) return ['gif',le(6),le(8)]
  if (at(0,'RIFF') && at(8,'WEBP') && data.length >= 30) {
    if (at(12,'VP8X')) return ['webp',1 + data.readUIntLE(24,3),1 + data.readUIntLE(27,3)]
    if (at(12,'VP8L') && data[20] === 47) return ['webp',1 + (le(21) & 16383),1 + ((data.readUInt32LE(21) >> 14) & 16383)]
    if (at(12,'VP8 ') && at(23,'\x9d\x01\x2a')) return ['webp',le(26) & 16383,le(28) & 16383]
  }
  if (sig.startsWith('ffd8ff')) {
    let i = 2
    while (i + 9 < data.length && data[i] === 255) {
      if (data[i+1] === 255) { i++; continue }
      if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(data[i+1]))
        return ['jpg',data.readUInt16BE(i+7),data.readUInt16BE(i+5)]
      if (data[i+1] === 218) break
      i += 2 + data.readUInt16BE(i+2)
    }
  }
  if (at(0,'%PDF-') && /^\d\.\d/.test(data.toString('latin1',5,8))) return ['pdf']
  if (at(0,'RIFF') && at(8,'WAVE') && data.length >= 36) return ['wav']
  if (at(0,'OggS') && (data.includes('vorbis') || data.includes('OpusHead'))) return ['ogg']
  if ((at(0,'ID3') && data[3] >= 2 && data[3] <= 4) ||
    (data[0] === 255 && (data[1] & 230) === 226 && (data[2] >> 4) !== 15)) return ['mp3']
  if (at(4,'ftyp') && data.length >= 20 && data.readUInt32BE(0) >= 16) {
    const end = data.readUInt32BE(0)
    if (end <= data.length && end % 4 === 0) {
      let avif = false
      for (let pos = 8; pos < end; pos += 4) {
        if (pos === 12) continue // Minor version, not a compatible brand
        if (at(pos,'avis')) return ['avif',null,null,true]
        if (at(pos,'avif')) avif = true
      }
      if (avif) return ['avif']
    }
    if (at(8,'M4A ')) return ['m4a']
    if (/^(isom|iso[2-9]|mp4[12]|avc1|M4V |dash)$/.test(data.toString('latin1',8,12))) return ['mp4']
  }
  if (sig.startsWith('1a45dfa3') && data.subarray(0,128).includes('webm')) return ['webm']
  return []
}

function describe(data:Buffer,size:number,legacyExt?:string):UploadInfo|undefined {
  const [detected, width = null, height = null, sequence = false] = inspect(data)
  const ext = detected || legacyExt
  check(extension(ext), 'Choose a JPEG, PNG, GIF, WebP, AVIF, MP3, WAV, Ogg, M4A, MP4, WebM, WebVTT, PDF or GLB file.')
  if(ext==='glb' || legacyExt==='glb') {
    if(legacyExt && (legacyExt!=='glb' || !validModel(data))) return
    check(size<=maxModelBytes,'Choose a GLB file up to 16 MiB.',413)
    check(legacyExt || validModel(data),'Choose a self-contained static GLB 2.0 model.')
    return {ext:'glb',mime:types.glb,kind:'model',width:null,height:null,size,animated:0}
  }
  if(ext==='vtt' || legacyExt==='vtt') {
    if(legacyExt && (legacyExt!=='vtt' || size>headerLimit || !validVTT(data))) return
    check(size<=headerLimit,'Choose a WebVTT file up to 256 KiB.',413)
    check(legacyExt || validVTT(data),'Choose UTF-8 WebVTT with timed cues. Omit styles, regions and unsupported markup.')
    return {ext:'vtt',mime:types.vtt,kind:'track',width:null,height:null,size,animated:0}
  }
  const mime = types[ext], kind = ext === 'pdf' ? 'document' : mime.split('/')[0]
  check(kind==='image' || kind==='audio' || kind==='video' || kind==='document','Unsupported media type.')
  if (!legacyExt) {
    check(size <= limits[kind] * 1024 * 1024, 'Maximum file size is ' + limits[kind] + ' MB for this format.', 413)
    check(!sequence, 'Choose a still AVIF image or use GIF or WebP for animation.')
    if (kind === 'image' && ext !== 'avif') check(width && height && width * height <= 64000000, 'Choose an image up to 64 megapixels.')
    if (ext === 'webp' || ext === 'wav') check(data.readUInt32LE(4) + 8 <= size, 'Incomplete file.')
  }
  const animated=sequence || ext==='webp' && data.toString('latin1',12,16)==='VP8X' && !!(data[20]&2) ||
    ext==='png' && data.includes('acTL')
  return {ext,mime,kind,width,height,size,animated:Number(animated)}
}

async function upload(req:Request, uploads:string, name:string, insert:Insert, sizes:ReturnType<typeof createImageSizes>, allowance:Allowance) {
  const max = limits.video * 1024 * 1024
  check(!(Number(req.headers['content-length']) > max), 'Maximum upload size is 128 MB.', 413)
  const start=allowance()
  const remaining=start?.remaining ?? Infinity
  check(remaining>0 && !(Number(req.headers['content-length'])>remaining),quotaError,413)
  const id = randomUUID()
  let path = join(uploads, '.plinth-upload-'+process.pid+'-'+id)
  const file = await open(path, 'wx')
  let info:(UploadInfo & {src:string})|undefined
  try {
    const header = Buffer.allocUnsafe(headerLimit)
    let size = 0
    try {
      for await (const chunk of req) {
        if (size < headerLimit) chunk.copy(header, size)
        size += chunk.length
        check(size <= max, 'Maximum upload size is 128 MB.', 413)
        check(size<=remaining,quotaError,413)
        await file.writeFile(chunk)
      }
    } finally { await file.close() }
    const prefix=header.subarray(0,size)
    const model=prefix.toString('latin1',0,4)==='glTF'
    const detected=describe(model && size>headerLimit && size<=maxModelBytes?await readFile(path):prefix,size)
    check(detected,'Unsupported media type.')
    info={...detected,src:'/uploads/'+id+'.'+detected.ext}
    check(!start?.allowed || start.allowed.includes(info.kind),kindError,403)
    const filename = id + '.' + info.ext
    await sizes.prepare(path,info)
    await rename(path, join(uploads, filename))
    path = join(uploads, filename)
    return insert('/uploads/' + filename, name || filename, info, new Date(), false, true)
  } catch (error) {
    await unlink(path).catch(() => {})
    if(info) sizes.remove(info)
    throw error
  }
}

function stream(req:Request, res:Response, uploads:string, item:Pick<MediaItem,'size'|'mime'|'src'>, path?:string) {
  const {size, mime, src} = item
  const etag = '"' + src.slice(9) + '"'
  const headers:OutgoingHttpHeaders = {'Content-Type':mime, 'X-Content-Type-Options':'nosniff', 'Accept-Ranges':'bytes',
    'Cache-Control':'public, max-age=31536000, immutable', ETag:etag}
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304,headers)
    return res.end()
  }
  const range = req.headers.range
  let start = 0, end = size - 1, status = 200
  if (range && (!req.headers['if-range'] || req.headers['if-range'] === etag)) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range)
    if (match) {
      start = match[1] ? Number(match[1]) : Math.max(0,size - Number(match[2]))
      if (match[1] && match[2]) end = Math.min(end,Number(match[2]))
    }
    if (!match || start > end) {
      res.writeHead(416,{'Content-Range':'bytes */' + size})
      return res.end()
    }
    status = 206
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + size
  }
  headers['Content-Length'] = end - start + 1
  if (req.method === 'HEAD') {
    res.writeHead(status, headers)
    return res.end()
  }
  const file = createReadStream(path || join(uploads,src.slice(9)),{start,end})
  file.on('error', error => {
    if (res.headersSent) return res.destroy()
    res.writeHead(record(error) && error.code === 'ENOENT' ? 404 : 500)
    res.end()
  })
  file.once('open', () => {
    res.writeHead(status,headers)
    file.pipe(res)
  })
  res.once('close', () => file.destroy())
}

async function json(req:Request) {
  const chunks:Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    check(size <= 32768, 'Request too large.', 413)
    chunks.push(chunk)
  }
  try { return jsonObject(Buffer.concat(chunks)) } catch { check(false,'Invalid JSON.') }
}

const fileTitle = (name:string) => name.replace(/\.[^.]+$/, '').replace(/[-_]+/g,' ').trim() || name
function metadata(input:Input) {
  function field(key:string,max:number) {
    const value=input[key]
    check(typeof value==='string' && value.length<=max,'Invalid '+key+'.')
    return value
  }
  const title=field('title',255).trim()
  check(title,'Enter a title.')
  return [title,field('alt',1000),field('caption',2000),field('description',4000)]
}

// Report stored field paths, never the surrounding text or arbitrary user keys.
const mediaFields=new Set(('pages templates patterns menus settings styles packages pluginSettings children featuredImage '+
  'items slides src source poster image model coverVideo tracks logo icon shareImage text url values fields customCSS').split(' '))
function mediaPaths(content:string,src:string) {
  const paths:string[]=[]
  function visit(value:unknown,path:string) {
    if(typeof value==='string' && value.includes(src)) paths.push(path)
    if(Array.isArray(value)) value.forEach((item,index)=>visit(item,path+'['+index+']'))
    else if(record(value)) {
      for(const [index,[key,child]] of Object.entries(value).entries()) {
        const next=mediaFields.has(key)?(path?path+'.':'')+key:path+'[#'+index+']'
        if(key.includes(src)) paths.push(next)
        visit(child,next)
      }
    }
  }
  visit(JSON.parse(content),'')
  return paths
}

// Return fixed usage labels only. A link, custom field or plugin setting can
// reference the same file without exposing the surrounding text or its value.
function mediaLocations(tree:UsageSource,src:string,section:string,plugins:Plugins) {
  const uses=new Set<string>()
  if(section==='settings') {
    if(tree.logo===src) uses.add('Site logo')
    if(tree.icon===src) uses.add('Browser icon')
    if(tree.shareImage===src) uses.add('Default sharing image')
    return [...uses]
  }
  if(!['pages','templates','patterns'].includes(section)) return []
  if(tree.featuredImage===src) uses.add('Featured image')
  if(Array.isArray(tree.children)) walkBlocks(tree,b=>{
    if(b.src===src) uses.add('Image')
    if(b.type?.startsWith('plugin-')) for(const field of plugins[b.type.slice(7)]?.fields || []) {
      if(b.values?.[field.key]!==src) continue
      if(field.type==='image') uses.add('Image')
      if(field.type==='model') uses.add('3D model')
    }
    if(b.poster===src) uses.add('Video poster')
    if(b.coverVideo===src) uses.add('Background video')
    if(b.source===src) uses.add(b.type==='audio'?'Audio':b.type==='video'?'Video':b.type==='file'?'Document':'Image')
    if(Array.isArray(b.slides) && b.slides.includes(src)) uses.add('Background image')
    if(Array.isArray(b.tracks) && b.tracks.some(t=>t?.src===src)) uses.add('Text tracks')
    if(Array.isArray(b.items) && b.items.some(t=>t?.src===src)) uses.add(b.type==='playlist'?'Playlist':'Gallery')
  })
  return [...uses]
}

export function createMedia(db:DB, uploads:string, mediaPolicy?:()=>MediaPolicy,includeSamples=true,plugins:Plugins={}) {
  const images=fileURLToPath(new URL('../../public/images/',import.meta.url))
  const sizes=createImageSizes(uploads,images)
  const newLibrary=!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='media'").get()
  db.exec(`CREATE TABLE IF NOT EXISTS media (
    id INTEGER PRIMARY KEY AUTOINCREMENT, src TEXT UNIQUE NOT NULL, name TEXT, kind TEXT, mime TEXT,
    size INTEGER, width INTEGER, height INTEGER, created TEXT, starter INTEGER, trashed INTEGER DEFAULT 0,
    title TEXT, alt TEXT DEFAULT '', caption TEXT DEFAULT '', description TEXT DEFAULT '', animated INTEGER DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS media_recent ON media(trashed,starter,id DESC);
  CREATE TABLE IF NOT EXISTS media_attachments (
    mediaId INTEGER PRIMARY KEY REFERENCES media(id) ON DELETE CASCADE, entryId TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS media_parent ON media_attachments(entryId);`)
  if(!db.prepare("SELECT 1 FROM pragma_table_info('media') WHERE name='animated'").get()) {
    db.exec('ALTER TABLE media ADD COLUMN animated INTEGER DEFAULT 0')
  }
  const find = select(db,'SELECT * FROM media WHERE src = ?',mediaColumns)
  const image = select(db,"SELECT src,width,height,size,animated FROM media WHERE src=? AND kind='image'",sizeColumns)
  function details(item:MediaItem) {
    if(item.kind==='image') item.variants=imageInfo(item)?.variants || []
    return item
  }
  const byId = select(db,'SELECT * FROM media WHERE id = ?',mediaColumns)
  function allowance() {
    const policy=mediaPolicy?.()
    if(policy?.quotaMiB || policy?.allowed) return {...policy,
      remaining:policy.quotaMiB?Math.max(0,policy.quotaMiB*1048576-uploadedBytes(db)):null}
  }
  // Check the final byte total inside the insert, including competing uploads
  // that finished while this file was streaming or generating image sizes.
  const add = select(db,`INSERT INTO media(src,name,kind,mime,size,width,height,created,starter,title,alt,caption,description,animated)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ?=0 OR (${usedSQL})+?<=? RETURNING *`,mediaColumns)
  function insert(src:string,name:string,info:UploadInfo,created:Date,starter:boolean,uploading=false) {
    const policy=uploading?mediaPolicy?.():undefined
    check(!policy?.allowed || policy.allowed.includes(info.kind),kindError,403)
    const quota=(policy?.quotaMiB || 0)*1048576
    const item=add.get(src,name,info.kind,info.mime,info.size,info.width,info.height,created.toISOString(),Number(starter),
      fileTitle(name),'','','',info.animated || 0,quota,info.size,quota)
    check(item,quotaError,413)
    return item
  }
  function index(directory:string, starter:boolean) {
    const dir = opendirSync(directory)
    try {
      for (let entry; (entry = dir.readSync());) {
        const {name} = entry
        if(!starter && entry.isFile() && name.startsWith('.')) {
          discardInterruptedUpload(directory,name)
          continue
        }
        const ext = /^[\w-]+\.(\w+)$/.exec(name)?.[1]
        if (!entry.isFile() || !extension(ext)) continue
        const src = (starter ? '/images/' : '/uploads/') + name
        if (find.get(src)) continue
        const file = join(directory,name), stat = statSync(file)
        if (!stat.size || ext==='glb' && stat.size>maxModelBytes) continue
        const header = Buffer.alloc(ext==='glb'?stat.size:Math.min(headerLimit,stat.size))
        const fd = openSync(file,'r')
        try { readSync(fd,header) } finally { closeSync(fd) }
        const info=describe(header,stat.size,ext)
        if(info) insert(src,name,info,stat.mtime,starter)
      }
    } finally { dir.closeSync() }
  }
  if(newLibrary?includeSamples:db.prepare('SELECT 1 FROM media WHERE starter=1 LIMIT 1').get()) index(images, true)
  index(uploads, false)

  const hasAvatars = () => db.prepare("SELECT 1 FROM pragma_table_info('accounts') WHERE name='avatar'").get()
  const snapshots = [
    ['the draft','SELECT draft AS doc FROM site LIMIT 1'],
    ['the latest release','SELECT content AS doc FROM releases ORDER BY rowid DESC LIMIT 1']
  ]
  function usedUploads() {
    const used = new Set<string>()
    // Scan each current document once, only for the optional unused filter.
    for (const [,sql] of snapshots) {
      const doc = select(db,sql,{doc:'text'}).get()?.doc || ''
      for (const match of doc.matchAll(/\/uploads\/[\w-]+\.[a-z0-9]+/g)) used.add(match[0])
    }
    if (hasAvatars()) for (const {avatar} of select(db,"SELECT avatar FROM accounts WHERE avatar<>''",{avatar:'text'}).iterate()) used.add(avatar)
    return JSON.stringify([...used])
  }
  const attachment = select(db,'SELECT entryId FROM media_attachments WHERE mediaId=?',{entryId:'text'})
  const entries = `SELECT json_extract(p.value,'$.id') AS id, json_extract(p.value,'$.title') AS title,
    json_extract(p.value,'$.slug') AS slug, json_extract(p.value,'$.type') AS type
    FROM site,json_each(site.draft,'$.pages') AS p WHERE coalesce(json_extract(p.value,'$.trashedAt'),'')=''`
  function list(params:URLSearchParams,user?:User) {
    const kind = params.get('kind'), q = params.get('q')?.trim()
    let where = 'WHERE trashed = ?'
    const args:(string|number)[] = [Number(params.get('trash') === '1')]
    const attachments = params.get('attachments') === '1', parents = params.get('parents') === '1'
    const attachedTo = params.get('attachedTo')
    if (attachments || parents || attachedTo !== null) requirePermission(user,'site')
    if (attachedTo !== null) {
      where += attachedTo ? ' AND starter=0 AND id IN (SELECT mediaId FROM media_attachments WHERE entryId=?)'
        : ' AND starter=0 AND id NOT IN (SELECT mediaId FROM media_attachments)'
      if (attachedTo) args.push(attachedTo)
    }
    const month = params.get('month')
    if (month) {
      check(/^\d{4}-(0[1-9]|1[0-2])$/.test(month),'Invalid month.')
      where += ' AND starter=0 AND substr(created,1,7)=?'
      args.push(month)
    }
    if (params.get('unused') === '1') {
      requirePermission(user,'site')
      where += ' AND starter=0 AND src NOT IN (SELECT value FROM json_each(?))'
      args.push(usedUploads())
    }
    if (kind) { where += ' AND kind = ?'; args.push(kind) }
    if (q) {
      where += " AND instr(lower(name || ' ' || title || ' ' || alt || ' ' || caption || ' ' || description),lower(?)) > 0"
      args.push(q)
    }
    const total = select(db,'SELECT count(*) AS n FROM media ' + where,{n:'number'}).one(...args).n
    const pages = Math.max(1,Math.ceil(total / 24))
    const page = Math.min(pages,Math.max(1,Math.floor(Number(params.get('page'))) || 1))
    const items = select(db,'SELECT * FROM media ' + where + ' ORDER BY starter,id DESC LIMIT 24 OFFSET ?',mediaColumns)
      .all(...args,(page-1)*24)
    const months = params.get('months') === '1' ? select(db,'SELECT DISTINCT substr(created,1,7) AS month FROM media WHERE starter=0 ORDER BY month DESC',{month:'text'})
      .all().map(row=>row.month) : undefined
    let choices
    if(parents) {
      const site:Site=JSON.parse(select(db,'SELECT draft FROM site LIMIT 1',{draft:'text'}).one().draft)
      choices=site.pages.filter(p=>!p.trashedAt).map(p=>({
        id:p.id,title:p.title,slug:p.slug,type:p.type,path:permalink(site,p)
      })).sort((a,b)=>a.title.localeCompare(b.title) || a.path.localeCompare(b.path))
    }
    const files = items.map(details)
    if (attachments) for (const file of files) {
      if (!file.starter) file.attachedTo = attachment.get(file.id)?.entryId || ''
    }
    return {items:files,total,page,pages,months,parents:choices,allowance:allowance()}
  }

  function references(item:MediaItem) {
    const found = []
    for(const [label,sql] of snapshots) {
      if(select(db,`SELECT instr((${sql}),?) AS used`,{used:'number?'}).one(item.src).used) found.push(label)
    }
    const refs = []
    if (hasAvatars()) refs.push(['accounts','avatar','a profile'])
    if (item.trashed) refs.push(['releases','content','a saved release'],['revisions','content','a revision'],
      ['package_history','content','a previous package'],['draft_copies','content','a draft recovery copy'])
    for (const [table,column,label] of refs) {
      if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table)) continue
      const older = table==='releases' ? 'rowid < (SELECT max(rowid) FROM releases) AND ' : ''
      const used = db.prepare(`SELECT 1 FROM ${table} WHERE ${older}instr(${column}, ?) LIMIT 1`).get(item.src)
      if (used) found.push(label)
    }
    return found
  }

  function purgeBlockers(src:string,sources:string[]) {
    const blockers:MediaBlocker[]=[]
    if(sources.includes('the draft')) {
      const {draft,version}=select(db,'SELECT draft,version FROM site LIMIT 1',{draft:'text',version:'number'}).one()
      blockers.push({kind:'draft',version,locations:mediaPaths(draft,src)})
    }
    // Read matching snapshots one at a time, including history outside the dashboard's recent list.
    if(sources.includes('the latest release') || sources.includes('a saved release')) {
      const rows=select(db,`SELECT id,created,content,id=(SELECT max(id) FROM releases) AS latest
        FROM releases WHERE instr(content,?) ORDER BY id DESC`,{id:'number',created:'text',content:'text',latest:'number'})
      for(const {id,created,content,latest} of rows.iterate(src)) {
        blockers.push({kind:'release',id,created,latest:!!latest,locations:mediaPaths(content,src)})
      }
    }
    if(sources.includes('a revision')) {
      const rows=select(db,'SELECT id,pageId,created,content FROM revisions WHERE instr(content,?) ORDER BY id DESC',
        {id:'number',pageId:'text',created:'text?',content:'text'})
      for(const {id,pageId,created,content} of rows.iterate(src)) {
        blockers.push({kind:'revision',id,pageId,created,locations:mediaPaths(content,src)})
      }
    }
    if(sources.includes('a draft recovery copy')) {
      const rows=select(db,'SELECT id,version,created,content FROM draft_copies WHERE instr(content,?) ORDER BY id DESC',
        {id:'number',version:'number',created:'text',content:'text'})
      for(const {id,version,created,content} of rows.iterate(src)) {
        blockers.push({kind:'recovery',id,version,created,locations:mediaPaths(content,src)})
      }
    }
    if(sources.includes('a previous package')) {
      const rows=select(db,`SELECT kind,id,content,json_extract(content,'$.version') AS version
        FROM package_history WHERE instr(content,?) ORDER BY kind,id`,{kind:'text',id:'text',version:'text',content:'text'})
      for(const {kind,id,version,content} of rows.iterate(src)) {
        blockers.push({kind:'package',packageKind:kind,id,version,locations:mediaPaths(content,src)})
      }
    }
    if(sources.includes('a profile')) {
      const rows=select(db,'SELECT id FROM accounts WHERE instr(avatar,?) ORDER BY id',{id:'text'})
      for(const {id} of rows.iterate(src)) blockers.push({kind:'profile',id,locations:['avatar']})
    }
    return blockers
  }

  function usage(item:MediaItem,user:User) {
    const sources = references(item)
    const entries = new Map<string,Reference>(), admin=can(user,'admin')
    const groups:Record<string,string>={pages:'Entry',templates:'Template',patterns:'Pattern',menus:'Navigation',
      packages:'Theme package',settings:'Settings',styles:'Appearance',pluginSettings:'Plugin settings'}
    for(const [label,sql] of snapshots) {
      if(!sources.includes(label)) continue
      const draft=label==='the draft'
      // Parse only matching trees in JS, never serialize a full site into the response.
      const rows=select(db,`SELECT g.key AS section, t.value AS tree
        FROM json_each((${sql})) g, json_each(CASE WHEN g.type='array' THEN g.value ELSE json_array(g.value) END) t
        WHERE g.type IN ('array','object') AND instr(t.value,?)`,{section:'text',tree:'text'}).iterate(item.src)
      for(const {section,tree} of rows) {
        if(!Object.hasOwn(groups,section)) continue
        const node:UsageSource=JSON.parse(tree)
        const named=['pages','templates','patterns','menus','packages'].includes(section)
        const id=named?node.id||'':''
        const title=named?node.title || node.name || '':''
        const roles=mediaLocations(node,item.src,section,plugins)
        const trashed=section==='pages'?node.trashedAt || null:null
        let kind=groups[section],href=''
        if(section==='packages' && node.kind==='plugin') kind='Plugin'
        if(section==='pages') {
          if(node.type==='page') kind='Page'
          if(node.type==='post') kind='Post'
          href=trashed?'/admin/library?status=Trash':'/admin?page='+encodeURIComponent(id)
        } else if(admin) {
          href={templates:'/admin?template='+encodeURIComponent(id),patterns:'/admin?pattern='+encodeURIComponent(id),
            menus:'/admin/navigation#'+encodeURIComponent(id),settings:'/admin/settings',styles:'/admin/design',
            packages:node.kind==='plugin'?'/admin/plugins':'/admin/design',pluginSettings:'/admin/plugins'}[section]??''
        }
        const key=JSON.stringify([section,kind,id,title,trashed])
        const existing=entries.get(key)
        if(existing) {
          existing.scope='both'
          if(existing.roles.join()!==roles.join()) existing.releaseRoles=roles
        } else entries.set(key,{id,title,trashed,template:section==='templates',kind,roles,scope:draft?'draft':'release',href:draft?href:''})
      }
    }
    const blockers=admin && item.trashed?purgeBlockers(item.src,sources):undefined
    return {sources,entries:[...entries.values()],blockers}
  }

  function bulk(input:Input) {
    const {ids,action} = input || {}
    check(typeof action==='string' && ['trash','restore'].includes(action) && Array.isArray(ids) && ids.length && ids.length<=500 &&
      ids.every(id=>Number.isSafeInteger(id) && id>0) && new Set(ids).size===ids.length,'Select 1 to 500 distinct uploads to move or restore.')
    const trashed = Number(action==='trash')
    db.exec('BEGIN IMMEDIATE')
    try {
      const {changes} = db.prepare('UPDATE media SET trashed=? WHERE starter=0 AND trashed<>? AND id IN (SELECT value FROM json_each(?))')
        .run(trashed,trashed,JSON.stringify(ids))
      check(changes===ids.length,'Selection changed or contains starter images. Refresh the library and try again.',409)
      db.exec('COMMIT')
      return {changes}
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  function purge(item:MediaItem) {
    check(item.trashed, 'Move the file to Trash first.',409)
    const [used] = references(item)
    check(!used, 'This file is still referenced by ' + used + '. Leave it in Trash to keep the URL working.',409)
    sizes.remove(item)
    try { unlinkSync(join(uploads,item.src.slice(9))) }
    catch (error) { if (!record(error) || error.code!=='ENOENT') throw error }
    db.prepare('DELETE FROM media WHERE id=?').run(item.id)
  }

  async function media(req:Request,res:Response,send:Send,user?:User) {
    const path = req.url.split('?')[0]
    const params = new URL(req.url,'http://localhost').searchParams
    const read = req.method === 'GET' || req.method === 'HEAD'
    if (read && path.startsWith('/uploads/')) {
      const match=/^\/uploads\/sizes\/\d+(\/(?:uploads|images)\/[\w-]+\.(?:webp|jpg|png|avif))\.webp$/.exec(path)
      if(match) {
        const source=find.get(match[1])
        const variant=source && imageInfo(source)?.variants.find(v=>v.src===path)
        check(source && variant,'File not found.',404)
        const cached=await sizes.get(source,variant)
        if(!cached) {
          res.writeHead(302,{Location:source.src,'Cache-Control':'no-store'})
          return res.end()
        }
        return stream(req,res,uploads,{src:path,size:cached.size,mime:'image/webp'},cached.file)
      }
      const item = find.get(path)
      check(item,'File not found.',404)
      return stream(req,res,uploads,item)
    }
    if (read && path === '/api/media') return send(200,list(params,user))
    if (req.method === 'POST' && path === '/api/media/bulk') {
      requirePermission(user,'site')
      return send(200,bulk(await json(req)))
    }
    if (req.method === 'POST' && path === '/api/uploads') {
      const name = ((params.get('name') || '').split(/[/\\]/).pop()||'').replace(/[\x00-\x1f]/g,'').trim().slice(0,255)
      return send(201,details(await upload(req,uploads,name,insert,sizes,allowance)))
    }
    const match = /^\/api\/media\/(\d+)(?:\/(trash|restore|usage))?$/.exec(path)
    check(match,'Not found.',404)
    if (match[2] === 'usage') {
      requirePermission(user,'site')
      check(read,'Not found.',404)
    }
    const id = Number(match[1])
    const item = byId.get(id)
    check(item,'File not found.',404)
    if (match[2] === 'usage' && user) return send(200,usage(item,user))
    if (read && !match[2]) return send(200,details(item))
    if (req.method === 'POST' && !match[2]) {
      const input = await json(req), fields = metadata(input)
      const {attachedTo,previousAttachment} = input
      const changing = attachedTo !== undefined || previousAttachment !== undefined
      if (changing) requirePermission(user,'site')
      db.exec('BEGIN IMMEDIATE')
      try {
        if (changing) {
          check(typeof attachedTo==='string' && typeof previousAttachment==='string','Invalid attachment.')
          const file = byId.get(id)
          check(file && !file.starter && !file.trashed,'Choose an active upload.',409)
          check((attachment.get(id)?.entryId || '')===previousAttachment,'Attachment changed. Refresh the library and try again.',409)
          if (attachedTo) {
            check(db.prepare(`SELECT 1 FROM (${entries}) WHERE id=?`).get(attachedTo),'Choose an available entry.',409)
            db.prepare('INSERT INTO media_attachments(mediaId,entryId) VALUES (?,?) ON CONFLICT(mediaId) DO UPDATE SET entryId=excluded.entryId').run(id,attachedTo)
          } else db.prepare('DELETE FROM media_attachments WHERE mediaId=?').run(id)
        }
        check(db.prepare('UPDATE media SET title=?,alt=?,caption=?,description=? WHERE id=?').run(...fields,id).changes,
          'File not found.',404)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    } else {
      check(!item.starter,'Starter images cannot be deleted.',409)
      if (req.method === 'POST' && match[2]) {
        db.prepare('UPDATE media SET trashed=? WHERE id=?').run(Number(match[2] === 'trash'),id)
      } else if (req.method === 'DELETE' && !match[2]) {
        purge(item)
        return send(200,{deleted:true})
      } else check(false,'Not found.',404)
    }
    send(200,details(byId.one(id)))
  }
  media.image=(src:unknown)=>{
    const item=typeof src==='string' && image.get(src)
    return item?imageInfo(item):null
  }
  const sizesFor=select(db,"SELECT src,width,height,size,animated FROM media WHERE src IN (SELECT value FROM json_each(?)) AND kind='image'",sizeColumns)
  media.editorImages=(site:ImageSources)=>{
    const paths=new Set<string>()
    const add=(src:unknown)=>{if(typeof src==='string' && src.startsWith('/')) paths.add(src)}
    function collect(b:Block) {
      add(b.src)
      add(b.poster)
      if(Array.isArray(b.slides)) b.slides.forEach(add)
      if(b.type==='gallery') b.items?.forEach(item=>add(item.src))
    }
    add(site.settings?.logo)
    for(const entry of [...site.pages,...(site.templates||[])]) {
      if(entry.trashedAt) continue
      add(entry.featuredImage)
      walkBlocks(entry,collect)
    }
    return sizesFor.all(JSON.stringify([...paths]))
  }
  return media
}
