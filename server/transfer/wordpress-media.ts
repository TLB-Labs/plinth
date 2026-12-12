import type {Block,Input} from '../types.ts'
import type {BlockOptions} from '../../types/blocks.ts'
import type {Hint,ResolveMedia,Tag} from './wordpress-blocks.ts'
import {record} from '../input.ts'
import {photoRatio} from '../../public/blocks/photo-block.ts'

const integer=(v:unknown,max:number)=>typeof v==='number' && Number.isInteger(v) && v>0 && v<=max?v:undefined
const px=(v:unknown)=>typeof v==='string' && /^\d{1,4}px$/.test(v)?parseInt(v,10):undefined
const fields=(v:unknown):Input=>record(v)?v:{}

export function imageSpans(attrs:Input) {
  const layout=fields(fields(attrs.style).layout)
  const gridSpan=integer(layout.columnSpan,6), gridRowSpan=integer(layout.rowSpan,4)
  return {...(gridSpan && gridSpan>1?{gridSpan}:{}),...(gridRowSpan && gridRowSpan>1?{gridRowSpan}:{})}
}

export function gallerySettings(images:Block[],classes:string,hint?:Hint):BlockOptions {
  const attrs=hint?.name==='gallery'?hint.attrs:{}
  const layout=fields(attrs.layout), minimum=px(layout.minimumColumnWidth)
  const auto=layout.type==='grid' && minimum!==undefined
  const rows=layout.type==='flex' || (!layout.type && hint?.name==='gallery' && classes.includes('has-nested-images'))
  const galleryMode=auto?'auto':rows?'rows':'grid'
  const columns=integer(layout.columnCount,6) || integer(attrs.columns,6) || Number(classes.match(/\bcolumns-([1-6])\b/)?.[1] || 3)
  const gap=px(fields(fields(attrs.style).spacing).blockGap)
  const crop=typeof attrs.imageCrop==='boolean'?attrs.imageCrop:layout.type==='grid' || classes.includes('is-cropped')
  const ratio=typeof attrs.aspectRatio==='string'?attrs.aspectRatio.replace('/',':'):''
  const items=images.map(({src,alt,caption,gridSpan,gridRowSpan})=>({src,alt,caption,
    ...(galleryMode==='grid' && gridSpan?{gridSpan}:{}),...(galleryMode==='grid' && gridRowSpan?{gridRowSpan}:{})}))
  return {items,columns,galleryMode,gutter:gap!==undefined && gap<=80?gap:16,crop,
    ...(auto && minimum>=80 && minimum<=1200?{minTileWidth:minimum}:{}),
    ...(crop && photoRatio(ratio)===ratio?{photo:{ratio,fit:'cover'}}:{})}
}

export function playback(node:Tag,media?:ResolveMedia):BlockOptions {
  const {attribs:a,name}=node
  const result:BlockOptions={}
  if (a.preload==='none' || a.preload==='auto' || a.preload==='metadata') result.preload=a.preload
  if (Object.hasOwn(a,'loop')) result.loop=true
  if (Object.hasOwn(a,'muted')) result.muted=true
  if (a['aria-label']) result.mediaLabel=a['aria-label']
  if (name==='video') {
    if (Object.hasOwn(a,'playsinline')) result.playsInline=true
    const poster=a.poster && media?.(a.poster,undefined,'image')
    if (poster) result.poster=poster.src
  }
  return result
}
