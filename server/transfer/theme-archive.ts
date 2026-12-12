import {fromBufferPromise,type Entry} from 'yauzl'
import {crc32} from 'node:zlib'
import {check} from '../content/content-store.ts'
import {wordpressTheme} from '../../public/extensions/wordpress-theme.ts'
import {convertWPLayouts} from './wordpress-layouts.ts'

import {message,record as object} from '../input.ts'
import type {Site,Input} from '../types.ts'
import type {Font} from '../../types/design.ts'

const kib=1024
export const maxThemeZip=16*kib*kib

// Select by the central directory. Never extract a path to disk or load PHP,
// CSS, binary assets, other archives, or anything outside the chosen theme.
async function readFiles(data:Buffer) {
  check(data.length<=maxThemeZip,'Choose a theme ZIP up to 16 MiB.',413)
  let zip
  try {
    zip=await fromBufferPromise(data,{strictFileNames:true,validateEntrySizes:true})
    check(zip.entryCount<=2000,'Choose an archive with up to 2,000 entries.')
    const entries=new Map<string,Entry>(),names=new Set<string>()
    for await(const entry of zip.eachEntry()) {
      const name=entry.fileName
      const normalized=name.normalize('NFC').toLowerCase()
      check(name.length<=300 && !/[\x00-\x1f\x7f\\:\ufffd]/.test(name) && !/(?:^|\/)\.(?:\/|$)|\/\//.test(name) &&
        !names.has(normalized),'The theme ZIP contains an invalid or duplicate path.')
      names.add(normalized)
      const type=(entry.externalFileAttributes>>>16)&0xf000
      check(!entry.isEncrypted() && (!type || type===0x8000 || type===0x4000),'Use a theme ZIP without encryption or symbolic links.')
      if(!name.endsWith('/') && !name.startsWith('__MACOSX/')) entries.set(name,entry)
    }
    const roots=[...entries.keys()].filter(name=>/^(?:[^/]+\/)?theme\.json$/.test(name))
    check(roots.length===1,'Choose one block theme with theme.json at the root or inside one folder.')
    const folder=roots[0].slice(0,-'theme.json'.length)
    const files:Record<string,string>=Object.create(null),variations:{name:string;text:string}[]=[],base=roots[0],decoder=new TextDecoder('utf-8',{fatal:true})
    let bytes=0,layouts=0,htmlBytes=0
    for(const [path,entry] of entries) {
      if(!path.startsWith(folder)) continue
      const name=path.slice(folder.length)
      const layout=/^(templates|parts)\/[\w-]+\.html$/.test(name)
      const variation=/^styles\/[\w-]+\.json$/.test(name)
      if(path!==base && !layout && !variation) continue
      if(layout) check(++layouts<=80,'Choose a theme with at most 80 HTML designs.')
      if(variation) check(variations.length<24,'Choose a theme with at most 24 style variations.')
      const limit=(layout?256:512)*kib
      check(entry.uncompressedSize<=limit && entry.compressedSize<=limit+4096,
        'Limit each HTML design to 256 KiB and each JSON file to 512 KiB.',413)
      if(layout) {
        htmlBytes+=entry.uncompressedSize
        check(htmlBytes<=2*kib*kib,'HTML designs must fit within 2 MiB when decompressed.',413)
      }
      bytes+=entry.uncompressedSize
      check(bytes<=4*kib*kib,'The selected files must fit within 4 MiB when decompressed.',413)
      const stream=await zip.openReadStreamPromise(entry)
      const chunks:Buffer[]=[]
      let length=0
      for await(const chunk of stream) {
        length+=chunk.length
        check(length<=entry.uncompressedSize,'The archive reports an incorrect file size.')
        chunks.push(chunk)
      }
      const content=Buffer.concat(chunks)
      check(content.length===entry.uncompressedSize && crc32(content)===entry.crc32,'A file in the theme archive is damaged.')
      const text=decoder.decode(content)
      if(variation) variations.push({name,text})
      else files[name]=text
    }
    return {files,variations,folder:folder.slice(0,-1),ignored:entries.size-layouts-variations.length-1}
  } catch(error) {
    if(object(error) && error.status) throw error
    check(false,'Choose a readable ZIP with intact UTF-8 theme files.')
  } finally {zip?.close()}
}

function merge(source:unknown,layer:Input,depth=0):Input {
  check(depth<=32,'The theme variation is too deeply nested.')
  const result:Input=object(source)?{...source}:{}
  for(const [key,value] of Object.entries(layer)) {
    if(['__proto__','prototype','constructor'].includes(key)) continue
    result[key]=object(value)?merge(result[key],value,depth+1):value
  }
  return result
}

export async function previewThemeZip(bytes:Buffer,site:Site,faces:Font[]) {
  const {files,variations,folder,ignored}=await readFiles(bytes)
  let base:unknown
  try {base=JSON.parse(files['theme.json'])} catch {check(false,'The theme.json file is not valid JSON.')}
  delete files['theme.json']
  const name=folder?folder.replaceAll(/[-_]+/g,' ')+'.json':'theme.json'
  const convert=(source:unknown)=>{
    const {pkg,notes,skipped}=wordpressTheme(source,{fileName:name,faces})
    return {pkg,notes:notes.slice(0,50),skipped:skipped.slice(0,36),omitted:Math.max(0,skipped.length-36)}
  }
  let main
  try {main=convert(base)} catch(error) {check(false,message(error))}
  const result=convertWPLayouts(site,files)
  const styles=[main]
  const skipped=[...result.skipped]
  for(const {name,text} of variations.sort((a,b)=>a.name.localeCompare(b.name))) {
    try {
      const layer:unknown=JSON.parse(text)
      if(!object(layer) || !layer.styles && !layer.settings || layer.blockTypes || layer.slug || layer.kind) throw Error()
      const label=typeof layer.title==='string' && layer.title.trim() || name.slice(7,-5)
      const source=merge(base,layer)
      source.title=main.pkg.title.slice(0,40)+' · '+label.slice(0,32)
      const choice=convert(source)
      if(JSON.stringify(choice.pkg.styles)===JSON.stringify(main.pkg.styles)) throw Error()
      styles.push(choice)
    } catch {skipped.push(name+' — No usable global style changes.')}
  }
  return {styles,templates:result.templates,patterns:result.patterns,notes:result.notes,ignored,skipped}
}
