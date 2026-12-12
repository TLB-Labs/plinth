import {imageInfo} from '../site/responsive-image.ts'

// Upload URLs identify immutable originals. Keep geometry out of the draft,
// revision snapshots, plugin settings and undo history.
import type {ImageInfo} from '../../types/content.ts'

const images=new Map<string,ImageInfo>()
export function rememberImages(items:Parameters<typeof imageInfo>[0][]) {
  for(const item of items) {
    const info=imageInfo(item)
    if(info) images.set(info.src,info)
  }
}
export const editorImage=(src:string)=>images.get(src)
export const thumbnail=(src:string,width=240)=>images.get(src)?.variants.find(v=>v.width>=width)?.src || src
