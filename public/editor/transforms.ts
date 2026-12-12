import type {Block,Mark} from '../../types/blocks.ts'
import type {LayerState} from './selection.ts'
import {validScope} from '../design/layouts.ts'
import {bt} from './builder-i18n.ts'

const rich=['paragraph','heading','list','ordered-list','pullquote','verse','details']
const literal=['code','preformatted']

function targets(items:Block[]) {
  const [first]=items
  if (items.every(item=>item.type==='image')) return items.length===1?['gallery','media-text']:['gallery']
  if (items.length>1 && items.some(item=>!['paragraph','heading'].includes(item.type))) return []
  if (rich.includes(first.type) || literal.includes(first.type)) {
    let length=items.length-1
    for (const b of items) {
      length+=b.text?.length || 0
      const extra=b.type==='details'?b.summary:b.type==='pullquote'?b.citation:undefined
      if (extra) length+=extra.length+1
    }
    if (length>1024*1024) return []
    if (items.length>1) return ['list','ordered-list']
    return first.marks?.length?rich:[...rich,...literal]
  }
  switch(first.type) {
    case 'gallery':return first.items?.length?['image']:[]
    case 'media-text':return first.text?[]:['image']
    case 'link':return ['button']
    case 'button':return ['link']
    case 'tabs':return ['accordion']
    case 'accordion':return ['tabs']
    default:return []
  }
}

// Check the live selection both when drawing the menu and when applying a choice.
// Only adjacent layers can merge, and a later layer must not lose a link target.
export function transformTargets({items,parent,chain,page}:LayerState) {
  const [first]=items, siblings=parent.children
  if (!first || !siblings || parent.type==='nav' || chain.some(b=>b.contentOnly || b.syncId)) return []
  const start=siblings.indexOf(first)
  if (items.some((b,i)=>siblings[start+i]!==b || b.locked || b.contentOnly || b.syncId || b.syncKey ||
    b.syncFields || b.bindings || b.children || i && (b.name || b.anchor || b.cssClass ||
    !!b.hidden!==!!first.hidden || !!b.hideDesktop!==!!first.hideDesktop ||
    !!b.tablet?.hidden!==!!first.tablet?.hidden || !!b.mobile?.hidden!==!!first.mobile?.hidden))) return []
  return targets(items).filter(type=>type!==first.type && validScope(page,type))
}

function transformText(items:Block[],type:string,level:number) {
  const result:Block={...items[0],type}
  let text=''
  const marks:Mark[]=[]
  for (const [i,b] of items.entries()) {
    if (i) text+='\n'
    if (b.type==='details' && b.summary) text+=b.summary+'\n'
    for (const m of b.marks || []) marks.push({...m,start:m.start+text.length,end:m.end+text.length})
    text+=b.text || ''
    if (b.type==='pullquote' && b.citation) text+='\n'+b.citation
  }
  result.text=text
  if (marks.length) result.marks=marks
  else delete result.marks
  delete result.level
  delete result.citation
  delete result.summary
  delete result.open
  if (type==='heading') result.level=level
  if (type==='pullquote') result.citation=''
  if (type==='details') {result.summary=bt('Details');result.open=true}
  if (type==='list' || type==='ordered-list') result.start??=1
  else delete result.start
  return result
}

export function transformBlocks(state:LayerState,type:string,level=2):Block[]|undefined {
  const {items}=state, [first]=items
  const choices=transformTargets(state)
  if (type==='heading') {
    if (!Number.isInteger(level) || level<1 || level>6) return
    if (first?.type==='heading' && choices.includes('paragraph') && (first.level || 2)!==level) return [{...first,level}]
  }
  if (!choices.includes(type)) return
  if (type==='gallery') {
    const {src,alt,caption,photo,...base}=first
    return [{...base,type,items:items.map(({src,alt,caption,photo})=>({src,alt,caption,photo})),
      columns:Math.min(3,items.length),gutter:16,crop:false}]
  }
  if (type==='media-text') {
    const {src,...base}=first
    return [{...base,type,source:src,text:'',mediaRight:false}]
  }
  if (first.type==='media-text') {
    const {source,text,marks,mediaRight,...base}=first
    return [{...base,type,src:source}]
  }
  if (first.type==='gallery') {
    const {items:photos,photo,columns,gutter,crop,galleryMode,minTileWidth,tabletColumns,mobileColumns,...base}=first
    return photos!.map((item,i)=>{
      const image:Block={...structuredClone(base),type,src:item.src,alt:item.alt,caption:item.caption}
      if (i) {image.id=crypto.randomUUID();delete image.name;delete image.anchor}
      if (photo || item.photo) {
        const style=structuredClone(photo || {})
        if (crop && style.ratio && !style.fit) style.fit='cover'
        // An individual link replaces the entire gallery link, including its target.
        if (item.photo?.action) for (const key of ['action','url','pageId','label','external'] as const) delete style[key]
        image.photo={...style,...structuredClone(item.photo)}
      }
      return image
    })
  }
  if (type==='tabs' || type==='accordion') return [{...first,type,active:Math.max(0,first.active??0)}]
  if (type==='link' || type==='button') return [{...first,type}]
  return [transformText(items,type,level)]
}
