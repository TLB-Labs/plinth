import type {ImageInfo} from '../../types/content.ts'
import type {ImageSize} from '../../types/admin.ts'
import type {RenderOptions} from '../../types/blocks.ts'
const widths=[240,480,768,1200,1600,2048]
const source=(src:unknown)=>typeof src==='string' && /^\/(?:images|uploads)\/[\w-]+\.(?:jpg|png|webp|gif|avif)$/.test(src)
const validSize=(width:number,height:number)=>Number.isInteger(width) && Number.isInteger(height) &&
  width>0 && height>0 && width*height<=64000000

export function imageInfo({src,width,height,animated,size}:Omit<ImageSize,'animated'> & {animated?:boolean|number}):ImageInfo|null {
  if(!source(src) || width==null || height==null || !validSize(width,height)) return null
  const variants=[]
  if(!animated && !src.endsWith('.gif') && size<=8*1024*1024) {
    for(const w of widths) {
      if(w>=width) break
      const h=Math.max(1,Math.round(w*height/width))
      if(h>8192 || w*h>6000000) break
      variants.push({width:w,height:h,src:'/uploads/sizes/'+w+src+'.webp'})
    }
  }
  return {src,width,height,variants}
}

export function imageSrcset(image?:ImageInfo|null) {
  if(!image || !source(image.src) || !validSize(image.width,image.height)) return ''
  const {src,width,variants}=image
  if(!Array.isArray(variants) || !variants.length) return ''
  const candidates=variants.filter(v=>widths.includes(v?.width) && v.width<width && v.src==='/uploads/sizes/'+v.width+src+'.webp')
  if(!candidates.length) return ''
  return [...candidates,image].map(v=>v.src+' '+v.width+'w').join(', ')
}

export function imageAttrs(image:ImageInfo|null|undefined,sizes='100vw') {
  if(!image || !source(image.src) || !validSize(image.width,image.height)) return ''
  const dimensions=' width="'+image.width+'" height="'+image.height+'"'
  const srcset=imageSrcset(image)
  if(!srcset) return dimensions
  const hint=typeof sizes==='string' && /^[\w():., %+-]{1,200}$/.test(sizes)?sizes:'100vw'
  return dimensions+' srcset="'+srcset+'" sizes="'+hint+'"'
}

export function imageLoading(priority:'high'|'eager'|'lazy'='lazy') {
  return priority==='high'?'fetchpriority="high"':'loading="'+priority+'"'
}

export function inlineImage(src:string,alt:string|undefined,{escape,image,imageHints}:Pick<RenderOptions,'escape'|'image'|'imageHints'>,style='') {
  const {priority='lazy',sizes='100vw'}=imageHints || {}
  return '<img '+imageLoading(priority)+' src="'+escape(src)+'" alt="'+escape(alt)+'"'+
    imageAttrs(image?.(src),(priority==='lazy'?'auto, ':'')+sizes)+style+'>'
}
