import type {Sharp} from 'sharp'
import type {MediaItem,ImageSize} from '../../types/admin.ts'
import type {ImageVariant} from '../../types/content.ts'
import {record} from '../input.ts'
import { constants, existsSync, lstatSync, renameSync, unlinkSync } from 'node:fs'
import { lstat, mkdir, open, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { imageInfo } from '../../public/site/responsive-image.ts'

// Bound native memory across requests and subsites. Queued jobs hold paths, not decoded images.
let queue:Promise<unknown>=Promise.resolve(), waiting=0
function schedule<T>(work:()=>Promise<T>) {
  if(waiting>=48) throw Object.assign(Error('The image processor is busy. Try again shortly.'),{status:503})
  waiting++
  const result=queue.then(work)
  queue=result.catch(()=>{}).finally(()=>waiting--)
  return result
}

async function readImage(path:string,item:ImageSize) {
  const input=await open(path,constants.O_RDONLY | constants.O_NOFOLLOW)
  let data
  try {
    const stat=await input.stat()
    if(!stat.isFile() || stat.size!==item.size || stat.size>8*1024*1024) throw Error('Invalid input.')
    data=await input.readFile()
  } finally {await input.close()}
  const sharp=(await import('sharp')).default
  const image=sharp(data,{limitInputPixels:64000000,failOn:'error'})
  const meta=await image.metadata()
  const supported=item.src.endsWith('.avif') ? meta.format==='heif' && meta.compression==='av1' && meta.pages===1
    : ['jpeg','png','webp'].includes(meta.format)
  if(!supported || !meta.width || !meta.height || meta.width*meta.height>64000000) {
    throw Error('Unsupported image.')
  }
  const {width,height}=meta.autoOrient
  const animated=!!item.animated || (meta.pages??1)>1 || (meta.format==='png' && data.includes('acTL'))
  return {image,width,height,animated}
}

export function createImageSizes(uploads:string,images:string) {
  const dir=join(uploads,'.sizes')
  const pending=new Map<string,Promise<{file:string;size:number}|null>>()
  const cacheFile=(variant:ImageVariant)=>join(dir,createHash('sha256').update(variant.src).digest('hex')+'.webp')
  async function ensureDirectory() {
    try {await mkdir(dir,{mode:0o700})} catch(error) {if(!record(error) || error.code!=='EEXIST') throw error}
    if(!(await lstat(dir)).isDirectory()) throw Error('Invalid image cache.')
  }
  async function render(image:Sharp,variant:ImageVariant,path:string) {
    const file=cacheFile(variant), temporary=join(dir,'.'+randomUUID())
    try {
      const result=await image.clone().autoOrient().resize({width:variant.width,withoutEnlargement:true})
        .webp({quality:80,effort:3}).toFile(temporary)
      if(!existsSync(path) || result.width!==variant.width) throw Error('Source changed.')
      renameSync(temporary,file)
      return {file,size:result.size}
    } catch(error) {
      await unlink(temporary).catch(()=>{})
      throw error
    }
  }
  function remove(item:ImageSize) {
    if(!lstatSync(dir,{throwIfNoEntry:false})?.isDirectory()) return
    for(const variant of imageInfo(item)?.variants || []) {
      try {unlinkSync(cacheFile(variant))} catch(error) {if(!record(error) || error.code!=='ENOENT') throw error}
    }
  }
  async function prepare(path:string,item:ImageSize & {kind:string;ext:string}) {
    if(item.kind!=='image' || item.ext==='gif') return
    await schedule(async()=>{
      const decoded=await readImage(path,item).catch(()=>null)
      if(!decoded) throw Object.assign(Error('Choose a complete JPEG, PNG, WebP or still AVIF image up to 64 megapixels.'),{status:400})
      const {width,height,animated,image}=decoded
      Object.assign(item,{width,height,animated:Number(animated)})
      const info=imageInfo(item)
      if(!info) throw Object.assign(Error('Invalid image dimensions.'),{status:400})
      const {variants}=info
      if(variants.length) await ensureDirectory()
      try {
        // Metadata alone can succeed on a truncated AVIF with no thumbnail to render.
        if(!variants.length && item.ext==='avif') await image.resize(1,1).raw().toBuffer()
        for(const variant of variants) await render(image,variant,path)
      } catch(error) {
        remove(item)
        if(record(error) && error.code) throw error
        throw Object.assign(Error('This image could not be decoded.'),{status:400})
      }
    })
  }
  async function get(item:MediaItem,variant:ImageVariant) {
    const file=cacheFile(variant)
    const root=await lstat(dir).catch(()=>null)
    if(root && !root.isDirectory()) return null
    const cached=await lstat(file).catch(()=>null)
    if(cached?.isFile()) return {file,size:cached.size}
    if(!pending.has(file)) {
      const task=schedule(async()=>{
        const path=join(item.starter?images:uploads,item.src.slice(item.src.lastIndexOf('/')+1))
        const decoded=await readImage(path,item)
        if(decoded.animated) return null
        await ensureDirectory()
        return render(decoded.image,variant,path)
      })
      pending.set(file,task.catch(()=>null).finally(()=>pending.delete(file)))
    }
    return pending.get(file)
  }
  return {prepare,get,remove}
}
