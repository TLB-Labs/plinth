import { validClasses } from '../../public/design/design.ts'
import { section } from '../../public/blocks/model.ts'
import { escape, safeURL } from '../../public/site/render.ts'
import { renderInline } from '../../public/editor/format.ts'
import { listHTML } from '../../public/blocks/lists.ts'

import {record} from '../input.ts'
import type {parseDocument} from 'htmlparser2'
import type {Input,Block,Mark} from '../types.ts'
import type {BlockOptions,Escape} from '../../types/blocks.ts'

export type HTMLNode=ReturnType<typeof parseDocument>['children'][number]
export type Tag=Extract<HTMLNode,{attribs:Record<string,string>}>
export type HTMLReport={unsupportedBlocks:number;malformedBlocks:number;layouts:number;removed:number}
export type Hint={name:string;attrs:Input}
export type FileKind='image'|'video'|'audio'|'document'
export type ResolveMedia=(url:string,id:string|undefined,kind:FileKind)=>{src:string;name?:string;alt?:string;caption?:string}|void
export type ThemeLayout={
  names:Set<string>
  convert:(hint:Hint,nodes:HTMLNode[],index:number)=>{end:number;blocks:Block[]}
}
export function tag(node:HTMLNode):node is Tag {return node.type==='tag'}
function fields(item:unknown):Input {return record(item)?item:{}}

const known = new Set(['group','columns','column','buttons','button','cover','spacer','heading','paragraph','image',
  'list','list-item','table','details','more','nextpage','separator','preformatted','code','quote','pullquote','audio',
  'video','gallery','file','embed','html','freeform'])
const layouts:Record<string,string> = {group:'Group',columns:'Columns',column:'Column',buttons:'Buttons',cover:'Cover'}
const sides = ['top','right','bottom','left']
const anchor = (id:unknown):id is string=>typeof id==='string' && /^[\w.-]{1,200}$/.test(id)
const classes = (node:HTMLNode)=>(tag(node) && node.attribs.class || '').split(/\s+/)
function customClasses(value:unknown) {
  if(typeof value!=='string') return ''
  const tokens=value.split(/\s+/).filter(token=>token && validClasses(token) &&
    !/^(?:wp-|has-|is-|size-|columns-|blocks-gallery-|block-editor-|editor-|components-|align(?:left|right|center|wide|full|none)$)/i.test(token))
  const names=[...new Set(tokens)].join(' ')
  return validClasses(names)?names:''
}

const px = (value:unknown,min=0,max=500)=>{
  if(typeof value!=='string' || !/^(?:0|-?\d{1,4}(?:\.\d+)?px)$/.test(value)) return
  const n=parseFloat(value)
  if(n>=min && n<=max) return n
}
function declaration(node:Pick<Tag,'attribs'>) {
  const css:Record<string,string>=Object.create(null)
  for(const part of (node.attribs?.style || '').split(';')) {
    const [key,value]=part.split(':')
    if(value) css[key.trim().toLowerCase()]=value.trim()
  }
  return css
}

// Associate metadata with the following saved element. HTML, never a claimed block name,
// determines which tags and links can be imported.
export function wpHint(comment:string,report:HTMLReport|null|undefined,reusable:boolean,additional?:Set<string>):Hint|undefined {
  const match=/^wp:(?:core\/)?([\w-]+(?:\/[\w-]+)?)(?:\s+([\s\S]*))?$/.exec(comment.replace(/\/$/,'').trim())
  if(!match) return
  const [,name,data]=match
  if(!known.has(name) && !(reusable && name==='block') && !additional?.has(name)) {
    if(report) report.unsupportedBlocks++
    return
  }
  const raw=data?.trim()
  if(!raw) return {name,attrs:{}}
  if(raw.length<=32768) {
    try {
      const attrs:unknown=JSON.parse(raw)
      if(record(attrs)) return {name,attrs}
    } catch {}
  }
  if(report) report.malformedBlocks++
}

export function wpStyle(node:Pick<Tag,'attribs'>,attrs:Input={}) {
  const css=declaration(node), result:BlockOptions={}
  const names=customClasses(attrs.className ?? node.attribs.class)
  if(names) result.cssClass=names
  const style=fields(attrs.style), typography=fields(style.typography), spacing=fields(style.spacing), color=fields(style.color)
  const align=attrs.textAlign || attrs.align || css['text-align'] || node.attribs.class?.match(/\bhas-text-align-(center|left|right)\b/)?.[1]
  if(typeof align==='string' && ['left','right','center'].includes(align)) result.textAlign=align
  const size=px(typography?.fontSize || css['font-size'],6,400)
  if(size) result.size=size
  const weight=typography?.fontWeight || css['font-weight']
  if(typeof weight==='string' && /^[1-9]00$/.test(weight)) result.weight=Number(weight)
  const line=typography?.lineHeight ?? css['line-height']
  if(['string','number'].includes(typeof line) && Number(line)>=0.7 && Number(line)<=4) result.leading=Math.round(Number(line)*100)
  const tracking=px(typography?.letterSpacing || css['letter-spacing'],-10,30)
  if(tracking!=null) result.tracking=tracking
  for(const [key,value] of [['color',color?.text || css.color],['bg',color?.background || css['background-color']]] as const) {
    if(typeof value==='string' && /^#[a-f\d]{6}$/i.test(value)) result[key]=value
  }
  for(const key of ['padding','margin'] as const) {
    const unit=(v:unknown)=>px(v,key==='margin'?-500:0)
    const shorthand=css[key]?.split(/\s+/) || []
    const [top,right=top,bottom=top,left=right]=shorthand
    const values=sides.map((side,i)=>unit(fields(spacing[key])[side] || css[key+'-'+side] || [top,right,bottom,left][i]))
    if(values.some(n=>n!=null)) result[key]=values.map(n=>n ?? 0)
  }
  const gap=px(spacing?.blockGap || css.gap)
  if(gap!=null) result.gap=gap
  const id=node.attribs.id || node.attribs.name || attrs.anchor
  if(anchor(id)) result.anchor=id
  return result
}

export function wpLayout(node:Tag,hint?:Hint,media?:ResolveMedia) {
  const {children}=node
  const tokens=classes(node)
  const name=Object.keys(layouts).find(key=>tokens.includes('wp-block-'+key))
  if(!name) return
  const attrs=hint?.name===name ? hint.attrs : {}
  const layout=fields(attrs.layout)
  const row=name==='buttons' || layout.type==='flex'
  const style:BlockOptions={padding:[0,0,0,0],gap:row?12:24,...wpStyle(node,attrs)}
  let content=children
  if(name==='columns' || layout.type==='grid') {
    const columns=children.filter(tag).filter(n=>classes(n).includes('wp-block-column'))
    const count=columns.length || layout.columnCount
    if(typeof count==='number' && Number.isInteger(count) && count>0 && count<=12) {
      Object.assign(style,{layoutMode:'grid',gridColumns:count,mobile:{gridColumns:1}})
      const widths=columns.map(n=>declaration(n)['flex-basis']).map(w=>typeof w==='string' && w.endsWith('%')?Math.round(parseFloat(w)):0)
      if(widths.join(',')==='67,33') style.gridPattern='2-1'
      if(widths.join(',')==='33,67') style.gridPattern='1-2'
      if(widths.join(',')==='25,50,25') style.gridPattern='1-2-1'
    }
  } else if(row) {
    style.layoutMode=layout.orientation==='vertical'?'stack':'row'
    style.wrap=layout.flexWrap!=='nowrap'
    const justify=layout.justifyContent
    if(typeof justify==='string' && ['left','right','center','space-between'].includes(justify)) style.justify=justify==='left'?'start':justify==='right'?'end':justify
  }
  if(name==='cover') {
    const inner=children.filter(tag).find(n=>classes(n).includes('wp-block-cover__inner-container'))
    const picture=children.filter(tag).find(n=>n.name==='img')
    const player=children.filter(tag).find(n=>n.name==='video')
    const video=!!player || attrs.backgroundType==='video'
    const featured=attrs.useFeaturedImage===true
    const url=(video?player:picture)?.attribs.src || attrs.url
    const id=attrs.id ?? picture?.attribs.class?.match(/\bwp-image-(\d+)\b/)?.[1]
    const file=!featured && media && (typeof url==='string' || Number.isInteger(id)) &&
      media(typeof url==='string'?url:'',typeof id==='string' || Number.isInteger(id)?String(id):undefined,video?'video':'image')
    const poster=player?.attribs.poster
    if (featured) style.coverSource='featured'
    else if (video) {
      const fallback=poster && media?.(poster,undefined,'image')
      if (fallback) style.slides=[fallback.src]
      if (file) {style.coverSource='video';style.coverVideo=file.src}
    } else if (file) style.slides=[file.src]
    const sourceHeight=fields(fields(attrs.style).dimensions).minHeight || declaration(node)['min-height']
    if (sourceHeight==='100vh' || sourceHeight==='100svh' || attrs.minHeight===100 && attrs.minHeightUnit==='vh') style.fullHeight=true
    else style.minHeight=px(sourceHeight,1,2000) || (typeof attrs.minHeight==='number' && attrs.minHeight>0 && attrs.minHeight<=2000 &&
      (!attrs.minHeightUnit || attrs.minHeightUnit==='px')?attrs.minHeight:420)
    const dim=attrs.dimRatio
    if (style.slides || style.coverSource) {
      style.overlay=typeof dim==='number' && Number.isFinite(dim) && dim>=0 && dim<=100 ? dim : 50
      const {x,y}=fields(attrs.focalPoint)
      if(typeof x==='number' && x>=0 && x<=1 && typeof y==='number' && y>=0 && y<=1) style.photo={focus:[Math.round(x*100),Math.round(y*100)]}
    }
    content=inner?.children || children.filter(n=>n!==picture && n!==player && !classes(n).includes('wp-block-cover__background'))
  }
  return {block:section(layouts[name],[],style),content}
}

export function wpSpacer(node:Tag,hint?:Hint) {
  if(!classes(node).includes('wp-block-spacer')) return
  return px(hint?.attrs.height || declaration(node).height,1,2000) || 100
}

// Only emit core blocks whose saved HTML we can reproduce. WordPress reconstructs
// the element markup from the comment attributes and compares it on editor load.
export function wpBlock(name:string,html:string,attrs:Input={},block?:BlockOptions) {
  if(!html) return ''
  const className=customClasses(block?.cssClass)
  if(className) {
    attrs={...attrs,className}
    html=html.replace(/^<[^>]+>/,tag=>tag.includes(' class="')?
      tag.replace(/ class="([^"]*)"/,' class="$1 '+className+'"'):tag.replace(/^<\w+/,'$& class="'+className+'"'))
  }
  const json=Object.keys(attrs).length ? JSON.stringify(attrs).replaceAll('--','\\u002d\\u002d')
    .replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('&','\\u0026')+' ' : ''
  return '<!-- wp:'+name+' '+json+'-->\n'+html+'\n<!-- /wp:'+name+' -->'
}
const id=(b:BlockOptions)=>anchor(b.anchor)?' id="'+escape(b.anchor)+'"':''
const wrap=(name:string,body:string,attrs:Input={},extra='',b?:BlockOptions)=>wpBlock(name,'<div class="wp-block-'+name+'"'+extra+'>'+body+'</div>',attrs,b)

function appearance(b:BlockOptions,attrs:Input,typography=false,height?:string) {
  const css:string[]=[], spacing:Input={}, type:Record<string,string>={}
  for(const key of ['padding','margin'] as const) {
    const values=b[key]
    if(!Array.isArray(values) || values.length!==4 || values.every(v=>!v)) continue
    const sidesByName:Record<string,string>={}
    spacing[key]=sidesByName
    for(const [i,side] of sides.entries()) {
      const value=Number(values[i])+'px'
      sidesByName[side]=value
      css.push(key+'-'+side+':'+value)
    }
  }
  if(typography) {
    for(const [key,prop,unit] of [['size','font-size','px'],['weight','font-weight',''],['tracking','letter-spacing','px'],['leading','line-height','']] as const) {
      if(b[key]==null || !Number.isFinite(b[key])) continue
      const value=(key==='leading'?b[key]/100:b[key])+unit
      type[prop.replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=value
      css.push(prop+':'+value)
    }
  } else if(Number.isFinite(b.gap)) spacing.blockGap=b.gap+'px'
  if(height) css.push('min-height:'+height)
  if(Object.keys(spacing).length || Object.keys(type).length) {
    const style:Input={}
    if(Object.keys(spacing).length) style.spacing=spacing
    if(Object.keys(type).length) style.typography=type
    attrs.style=style
  }
  return id(b)+(css.length?' style="'+css.join(';')+'"':'')
}

export function wpText(b:BlockOptions & {type:string},body:string) {
  const heading=b.type==='heading'
  const level=b.level!=null && Number.isInteger(b.level) && b.level>=1 && b.level<=6 ? b.level : 2
  const tag=heading?'h'+level:'p'
  const attrs:Input=heading && level!==2?{level}:{}
  const tokens=heading?['wp-block-heading']:[]
  if(b.textAlign && ['left','center','right'].includes(b.textAlign)) {
    attrs[heading?'textAlign':'align']=b.textAlign
    tokens.push('has-text-align-'+b.textAlign)
  }
  const classes=tokens.length?' class="'+tokens.join(' ')+'"':''
  return wpBlock(b.type,'<'+tag+classes+appearance(b,attrs,true)+'>'+body+'</'+tag+'>',attrs,b)
}

function wpCover(b:Block,body:string,image:string,video:string) {
  const dim=Math.max(0,Math.min(100,Math.round(b.overlay ?? 0)))
  const attrs:Input={dimRatio:dim}
  const minHeight=b.fullHeight?100:b.minHeight
  const height=minHeight && minHeight>0?minHeight+(b.fullHeight?'vh':'px'):undefined
  if(height) attrs.minHeight=minHeight
  if(b.fullHeight) attrs.minHeightUnit='vh'
  const [x,y]=b.photo?.focus || []
  let position=' data-object-fit="cover"',background=''
  if(Number.isInteger(x) && Number.isInteger(y)) {
    attrs.focalPoint={x:x/100,y:y/100}
    const focus=x+'% '+y+'%'
    position=' style="object-position:'+focus+'"'+position+' data-object-position="'+focus+'"'
  }
  if(b.coverSource==='featured') attrs.useFeaturedImage=true
  else if(video) {
    attrs.backgroundType='video'
    attrs.url=video
    background='<video class="wp-block-cover__video-background intrinsic-ignore" autoplay muted loop playsinline src="'+escape(video)+'"'+
      (image?' poster="'+escape(image)+'"':'')+position+'></video>'
  } else {
    attrs.url=image
    background='<img class="wp-block-cover__image-background" alt="" src="'+escape(image)+'"'+position+'/>'
  }
  const dimClass=dim===50?'':' has-background-dim-'+10*Math.round(dim/10)
  const overlay='<span aria-hidden="true" class="wp-block-cover__background'+dimClass+' has-background-dim"></span>'
  return wrap('cover',background+overlay+'<div class="wp-block-cover__inner-container">'+body+'</div>',attrs,appearance(b,attrs,false,height),b)
}

export function wpSection(b:Block,children:Block[],render:(b:Block,inside?:boolean)=>string,media:(src:string)=>string):string {
  const content=()=>children.map(child=>render(child)).filter(Boolean).join('\n\n')
  // The importer adds this frame and its title; do not grow a new frame on each trip.
  if(b.name==='Content' && b.children?.[0]?.type==='post-title') return content()
  // Slides have no equivalent in a single Cover block. Keep them as separate images.
  const featured=b.coverSource==='featured'
  const video=b.coverSource==='video'
  const slides=featured?[]:video?b.slides?.slice(0,1) || []:b.slides || []
  const movie=video && b.coverVideo?media(b.coverVideo):''
  const images=slides.map(media).filter(Boolean)
  if(featured || movie || images.length===1) return wpCover(b,content(),images[0] || '',movie)
  const cover=images.map(src=>wpImage({},src)).join('\n\n')
  if(!cover && children.length && children.every(child=>child.type==='button'))
    return wrap('buttons',children.map(child=>render(child,true)).join('\n\n'),{},id(b),b)
  if(!cover && (b.layoutMode==='grid' || b.grid) && children.length===(b.gridColumns || children.length) &&
    children.length<=12 && children.every(child=>child.type==='section' && !child.gridSpan && !child.slides?.length && child.coverSource!=='featured' && child.coverSource!=='video')) {
    const patterns:Record<string,string[]>={'2-1':['66.67%','33.33%'],'1-2':['33.33%','66.67%'],'1-2-1':['25%','50%','25%']}
    const widths=patterns[b.gridPattern || '']
    const columns=children.map((child,i)=>{
      const width=widths?.[i]
      const inner=(child.children || []).map(n=>render(n)).filter(Boolean).join('\n\n')
      return wrap('column',inner,width?{width}:{},id(child)+(width?' style="flex-basis:'+width+'"':''),child)
    })
    const attrs:Input={}
    return wrap('columns',columns.join('\n\n'),attrs,appearance(b,attrs),b)
  }
  const body=[cover,content()].filter(Boolean).join('\n\n')
  if(!body) return ''
  const attrs:Input={}
  if(b.layoutMode==='row' || b.row) attrs.layout={type:'flex',flexWrap:b.wrap?'wrap':'nowrap'}
  return wrap('group',body,attrs,appearance(b,attrs),b)
}

export function wpButton(b:Block,href:string,inside:boolean) {
  const button=wrap('button','<a class="wp-block-button__link wp-element-button" href="'+href+'"'+
    (b.external?' target="_blank" rel="noreferrer noopener"':'')+'>'+escape(b.text)+'</a>',{},id(b),b)
  return inside?button:wrap('buttons',button)
}

export function wpList(b:Block,link:Escape=safeURL,reference?:(mark:Mark,offset:number)=>string) {
  const ordered=b.type==='ordered-list', tag=ordered?'ol':'ul'
  const start=ordered && b.start!=null && Number.isInteger(b.start) && b.start>1?' start="'+b.start+'"':''
  return listHTML({...b,text:b.text || ''},(row,index,child)=>{
    const text=renderInline(row,value=>escape(value).replaceAll('\u2028','<br>'),link,reference && (m=>reference(m,row.start)))
    return wpBlock('list-item','<li>'+text+child+'</li>')
  },(items,depth)=>wpBlock('list','<'+tag+(depth?'':start)+' class="wp-block-list"'+(depth?'':id(b))+'>'+
    items.join('\n\n')+'</'+tag+'>',ordered?{ordered:true,start:!depth && start?b.start:undefined}:{},depth?undefined:b))
}

export function wpTable(b:Block) {
  if(!b.rows?.length) return ''
  const row=(values:string[],tag:string)=>'<tr>'+values.map(text=>'<'+tag+'>'+escape(text)+'</'+tag+'>').join('')+'</tr>'
  const head=b.headerRow?'<thead>'+row(b.rows[0],'th')+'</thead>':''
  const body=b.rows.slice(b.headerRow?1:0).map(values=>row(values,'td')).join('')
  const caption=b.caption?'<figcaption class="wp-element-caption">'+escape(b.caption)+'</figcaption>':''
  return wpBlock('table','<figure class="wp-block-table"'+id(b)+'><table class="has-fixed-layout">'+head+
    (body?'<tbody>'+body+'</tbody>':'')+'</table>'+caption+'</figure>',{},b)
}

export function wpImage(b:BlockOptions,url?:string) {
  if(!url) return ''
  return wpBlock('image','<figure class="wp-block-image size-full"'+id(b)+'><img src="'+escape(url)+'" alt="'+escape(b.alt)+'"/>'+
    (b.caption?'<figcaption class="wp-element-caption">'+escape(b.caption)+'</figcaption>':'')+'</figure>',{sizeSlug:'full',linkDestination:'none'},b)
}
