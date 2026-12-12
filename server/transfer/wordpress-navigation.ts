import {parseDocument} from 'htmlparser2'
import {block} from '../../public/blocks/model.ts'
import {safeURL} from '../../public/site/render.ts'
import {wpHint} from './wordpress-blocks.ts'
import {check} from '../content/content-store.ts'

import type {ThemeLayout} from './wordpress-blocks.ts'
import type {Menu} from '../types.ts'
import type {ImportReport} from '../../types/transfer.ts'

// Custom links may point off site. Local links must resolve inside this transfer.
export type MenuTarget={url:string;text?:string;entryId?:string}
export function menuURL<T>(value:string,origin:URL|undefined,resolve:(url:URL)=>T|undefined):MenuTarget|T|undefined {
  if(!value || value.length>4096 || safeURL(value)==='#' || /[<>"\s]/.test(value)) return
  if(value.startsWith('#')) return {url:value}
  let url
  try {url=new URL(value,origin || 'https://plinth.invalid')} catch {return}
  if(!['http:','https:'].includes(url.protocol) || url.username || url.password ||
    [...url.searchParams.keys()].some(key=>/pass|nonce|token|secret|key|signature|auth|session/i.test(key))) return
  if(!value.startsWith('/') && url.hostname!==origin?.hostname) return {url:value}
  if(url.pathname==='/search' && !url.search) return {url:'/search'+url.hash,text:'Search'}
  return resolve(url)
}

type Key=number|string
export type MenuRows=Map<Key,{id:Key;meta:Record<string,string>;row:Record<string,string>;order:number}[]>
type Counts=Required<Pick<ImportReport,'blockMenuItems'|'mapping'|'missingMenuReferences'|'menuReferences'>>

const names=new Set(['navigation-link','navigation-submenu','home-link'])
const string=(value:unknown)=>typeof value==='string'?value:''
const start=/^wp:(?:core\/)?([\w-]+(?:\/[\w-]+)?)(?:\s|$)/
const close=/^\/wp:(?:core\/)?([\w-]+(?:\/[\w-]+)?)$/

// Convert only the structure and attributes. The classic menu importer owns
// destination resolution, visibility, label cleanup and sibling deduplication.
export function navigationGroup(html:string,report:Counts) {
  check(html.length<=1024*1024,'A WordPress navigation menu exceeds 1 MiB.',413)
  const children:MenuRows=new Map(), stack:{name:string;parent:Key|null}[]=[]
  let promoted=0, malformed=false
  for(const node of parseDocument(html).children) {
    const data=node.type==='comment'?node.data.trim():''
    const closing=close.exec(data)
    if(closing) {
      if(stack.pop()?.name!==closing[1]) malformed=true
      continue
    }
    const single=data.endsWith('/')
    const name=start.exec(single?data.slice(0,-1).trim():data)?.[1]
    if(!name && node.type!=='tag' && !(node.type==='text' && node.data.trim())) continue
    const id=++report.blockMenuItems
    check(id+report.mapping.menuCount<=10000,'Import at most 10,000 WordPress menu items at a time.',413)
    if(!name) continue
    const parent=stack.length?stack[stack.length-1].parent:'0'
    const attrs=wpHint(data,null,false,names)?.attrs
    let branch:Key|null=null
    if(parent!==null && stack.length<6 && attrs && names.has(name)) {
      const submenu=name==='navigation-submenu'
      const label=string(attrs.label)
      const custom=(!attrs.kind || attrs.kind==='custom') && (!attrs.type || attrs.type==='custom') && attrs.id===undefined
      if(submenu && custom && (attrs.url===undefined || attrs.url==='') && label.trim() && !single) {
        // A label-only submenu has no native URL. Keep the original nesting
        // limit even when its children move up in the destination tree.
        branch=parent
        promoted++
      } else {
        const home=name==='home-link'
        const type=home || custom?'custom':attrs.kind==='post-type'?'post_type':attrs.kind==='taxonomy'?'taxonomy':''
        const objectId=typeof attrs.id==='number' && Number.isSafeInteger(attrs.id) && attrs.id>0?String(attrs.id):''
        const meta={_menu_item_type:type,_menu_item_object:string(attrs.type),_menu_item_object_id:objectId,
          _menu_item_url:home?'/':string(attrs.url),_menu_item_target:attrs.opensInNewTab===true?'_blank':'',
          _menu_item_xfn:string(attrs.rel)}
        const row={title:label,'excerpt:encoded':string(attrs.title),'content:encoded':string(attrs.description)}
        const items=children.get(parent) || []
        children.set(parent,items)
        items.push({id,meta,row,order:id})
        if(submenu) branch=id
      }
    }
    if(!single) stack.push({name,parent:branch})
  }
  if(!stack.length && !malformed) return {children,promoted}
}

export function navigationReferences(menus:Map<string,Menu>,report:Counts):ThemeLayout {
  let remaining=10000
  return {names:new Set(['navigation']),convert({attrs},nodes,i) {
    let end=i
    const current=nodes[i]
    if(current.type==='comment' && !current.data.trim().endsWith('/')) {
      // Skip inline fallback children so a missing reference cannot expose them.
      let depth=1
      for(let j=i+1;j<nodes.length;j++) {
        const child=nodes[j]
        if(child.type!=='comment') continue
        const data=child.data.trim()
        if(start.exec(data)?.[1]==='navigation' && !data.endsWith('/')) depth++
        if(close.exec(data)?.[1]==='navigation' && !--depth) {end=j;break}
      }
      check(end!==i,'Unclosed WordPress navigation block.')
    }
    const menu=Number.isSafeInteger(attrs.ref) && menus.get(String(attrs.ref))
    if(!menu) {report.missingMenuReferences++;return {end,blocks:[]}}
    remaining-=menu.items.length
    check(remaining>=0,'Navigation blocks would repeat more than 10,000 menu items. Import fewer entries at once.',413)
    report.menuReferences++
    const collapse=attrs.overlayMenu==='never'?'never':attrs.overlayMenu==='always'?'always':'phone'
    return {end,blocks:[block('nav',{name:menu.name,menuId:menu.id,children:[],collapse})]}
  }}
}
