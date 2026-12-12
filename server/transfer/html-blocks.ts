import {parseDocument} from 'htmlparser2'
import {gallerySettings,imageSpans,playback} from './wordpress-media.ts'
import {check} from '../input.ts'
import {block} from '../../public/blocks/model.ts'
import {permalink} from '../../public/site/content.ts'
import {escape,mediaURL,safeURL} from '../../public/site/render.ts'
import {renderBlock} from '../../public/blocks/blocks.ts'
import {embedSource} from '../../public/blocks/embed-block.ts'
import {renderInline} from '../../public/editor/format.ts'
import {writeList} from '../../public/blocks/lists.ts'
import {columnAlignment} from '../../public/blocks/table.ts'
import {footnotes} from '../../public/blocks/footnotes.ts'
import {tag,wpHint,wpLayout,wpStyle,wpSpacer,wpBlock,wpText,wpSection,wpButton,wpList,wpTable,wpImage} from './wordpress-blocks.ts'
import type {Block,Entry,Input,Mark,Site} from '../types.ts'
import type {ListRow} from '../../types/blocks.ts'
import type {HTMLNode,HTMLReport,Hint,ResolveMedia,ThemeLayout} from './wordpress-blocks.ts'

type ResolveLink=(url:string,embed?:boolean)=>string
export type Reusable=(attrs:Input)=>Block|undefined
interface HTMLImport {
  resolve?:ResolveLink
  media?:ResolveMedia
  report?:HTMLReport
  reusable?:Reusable
  themeLayout?:ThemeLayout
}

const marks = new Map(Object.entries({strong:'bold',b:'bold',em:'italic',i:'italic',u:'underline',
  s:'strike',del:'strike',strike:'strike',mark:'highlight',code:'code',sub:'subscript',sup:'superscript',a:'link'}))
const ignored = new Set(['script','style','iframe','object','embed','svg','math','template','noscript','form'])
const containers = new Set(['div','main','section','article','header','footer','figure','aside','body','html'])

// Flatten inline HTML to the same UTF-16 ranges used by the visual editor.
function inline(nodes:(HTMLNode|string)[],resolve?:ResolveLink) {
  let text = ''
  const ranges:Mark[] = []
  function read(node:HTMLNode|string,depth:number) {
    if (typeof node==='string') {text+=node;return}
    check(depth < 64,'HTML nesting is too deep.')
    if (node.type === 'text') { text += node.data; return }
    if (node.type !== 'tag' || ignored.has(node.name)) return
    if (node.name === 'br') { text += '\n'; return }
    if (node.name === 'img') { text += node.attribs.alt || ''; return }
    const start = text.length
    for (const child of node.children) read(child,depth+1)
    if (node.name==='sup' && Object.hasOwn(node.attribs,'data-footnote')) return
    const type = marks.get(node.name)
    if (!type || start === text.length) return
    const mark:Mark = {type,start,end:text.length}
    if (type === 'link') {
      const href=resolve ? resolve(node.attribs.href) : node.attribs.href
      if (safeURL(href) === '#') return
      mark.href = href
      if(node.attribs.target==='_blank') mark.external=true
    }
    ranges.push(mark)
  }
  for (const node of nodes) read(node,0)
  return ranges.length ? {text,marks:ranges} : {text}
}

export const plain = (text?:string)=>inline(parseDocument(text || '').children).text.trim()

export function htmlBlocks(html:string,{resolve,media,report,reusable,themeLayout}:HTMLImport={}):Block[] {
  check(html.length <= 1024*1024,'A WordPress entry exceeds 1 MiB.',413)
  const blocks:Block[] = []
  function embedded(value:string,caption='',title='') {
    if(!value || !/^(https?:\/\/|\/(?!\/))/i.test(value)) return
    const source=embedSource(value) || resolve?.(value,true)
    if(!source || !/^entry:[\w-]{1,100}$/.test(source) && !embedSource(source)) return
    return block('embed',{source,title,caption})
  }
  function paragraph(value:{text:string;marks?:Mark[]},caption?:string) {
    if(!value.text.trim()) return
    const url=value.text.trim()
    const shortcode=url.match(/^\[embed(?:\s+[^\]]*)?\]\s*(\S+?)\s*\[\/embed\]$/i)
    const player=!value.marks && embedded(shortcode?.[1] || url,caption)
    if(player) {blocks.push(player);return}
    const gallery=media && value.text.trim().match(/^\[gallery\s+([^\]]*)\]$/i)
    const ids=gallery && gallery[1].match(/\bids=["']([\d, ]+)["']/)?.[1]
    if(ids && media && gallery) {
      const items=ids.split(',').map(id=>media('',id.trim(),'image')).filter(item=>!!item)
        .map(({src,alt,caption})=>({src,alt:alt || '',caption:caption || ''}))
      const columns=Number(gallery[1].match(/\bcolumns=["']([1-6])["']/)?.[1] || 3)
      if(items.length) blocks.push(block('gallery',{items,columns,gutter:16,crop:true}))
    } else blocks.push(block('paragraph',{...value,size:18}))
  }
  function group(nodes:HTMLNode[],depth:number,caption='',imageId?:string) {
    check(depth < 64,'HTML nesting is too deep.')
    let run:(HTMLNode|string)[] = [], pending:Hint|undefined
    function flush() {
      paragraph(inline(run,resolve),caption)
      run = []
    }
    for (let i=0;i<nodes.length;i++) {
      const node=nodes[i]
      if (node.type === 'comment') {
        const data=node.data.trim()
        pending=wpHint(data,report,!!reusable,themeLayout?.names)
        if(pending && themeLayout?.names.has(pending.name)) {
          flush()
          const result=themeLayout.convert(pending,nodes,i)
          blocks.push(...result.blocks)
          i=result.end
          pending=undefined
          continue
        }
        if(pending?.name==='block' && reusable) {
          flush()
          const instance=reusable(data.endsWith('/')?pending.attrs:{})
          if(instance) blocks.push(instance)
          pending=undefined
          continue
        }
        const boundary=/^(more|nextpage)(?:\s.*)?$/.exec(data)?.[1] ||
          (pending && data.endsWith('/') && ['more','nextpage'].includes(pending.name) && pending.name)
        if (boundary) {flush();blocks.push(block(boundary==='more'?'more':'page-break'))}
        continue
      }
      const hint=pending
      if (node.type!=='text' || node.data.trim()) pending=undefined
      if (node.type === 'text') {
        const parts = node.data.split(/\n[ \t]*\n+/)
        for (const [i,data] of parts.entries()) {
          if (i) flush()
          if (data.trim() || run.length) run.push(data)
        }
        continue
      }
      if (!('attribs' in node)) continue
      const {name,children,attribs} = node
      if(name==='iframe' && !Object.hasOwn(attribs,'srcdoc')) {
        const player=embedded(attribs.src,caption,attribs.title)
        if(player) {flush();blocks.push(player);continue}
      }
      if (ignored.has(name)) { if(report) report.removed++; continue }
      if (node.type !== 'tag') continue
      const tags=children.filter(tag)
      const gallery=/\b(wp-block-gallery|blocks-gallery-grid|gallery-grid)\b/.test(attribs.class)
      const wrapsImage=['p','a','li','picture'].includes(name) && tags.some(n=>['img','figure','picture','iframe'].includes(n.name) ||
        n.name==='a' && n.children.some(child=>tag(child) && child.name==='img'))
      if (!containers.has(name) && !wrapsImage && !/^(p|h[1-6]|ul|ol|blockquote|pre|hr|img|audio|video|table|details)$/.test(name)) {
        run.push(node)
        continue
      }
      flush()
      const start=blocks.length
      const layout=containers.has(name) && wpLayout(node,hint,media)
      const spacer=wpSpacer(node,hint)
      const button=attribs.class?.split(/\s+/).includes('wp-block-button') && tags.find(n=>n.name==='a' || n.name==='button')
      const table=name==='table'?node:name==='figure' && tags.find(n=>n.name==='table')
      const pdf=media && /\bwp-block-file\b/.test(attribs.class) && tags.find(n=>n.name==='a' && /\.pdf([?#]|$)/i.test(n.attribs.href))
      const file=pdf && media?.(pdf.attribs.href,hint?.name==='file' && Number.isSafeInteger(hint.attrs.id)?String(hint.attrs.id):undefined,'document')
      if(layout) {
        group(layout.content,depth+1)
        layout.block.children=blocks.splice(start)
        blocks.push(layout.block)
        if(report) report.layouts++
      } else if(spacer) blocks.push(block('spacer',{height:spacer}))
      else if(button) {
        const {href,target}=button.attribs
        const url=resolve?resolve(href):href
        const text=inline(button.children).text.trim()
        if(text && url && safeURL(url)!=='#' && url.length<=4096) blocks.push(block('button',{
          text,url,external:target==='_blank',...wpStyle(button,hint?.attrs)
        }))
        else if(text) paragraph({text})
      } else if(table) {
        const rows=table.children.filter(tag).flatMap(n=>['thead','tbody','tfoot'].includes(n.name)?n.children.filter(tag):[n]).filter(n=>n.name==='tr')
        const cells=rows.map(row=>row.children.filter(tag).filter(n=>n.name==='td' || n.name==='th'))
        const values=cells.map(row=>row.map(cell=>inline(cell.children).text.trim()))
        const title=tags.find(n=>n.name==='figcaption') || table.children.filter(tag).find(n=>n.name==='caption')
        const caption=title?inline(title.children).text:''
        if(values[0]?.length && values.every(row=>row.length===values[0].length)) {
          const headerRow=cells[0].every(n=>n.name==='th')
          const footer=table.children.filter(tag).find(n=>n.name==='tfoot')?.children.filter(tag).filter(n=>n.name==='tr')
          const alignments=cells[0].map((_,j)=>{
            for(const row of cells) {
              const attrs=row[j].attribs
              const align=columnAlignment(attrs['data-align'] || attrs.align ||
                attrs.class?.match(/\bhas-text-align-(left|right|center)\b/)?.[1])
              if(align) return align
            }
            return '' as const
          })
          blocks.push(block('table',{rows:values,headerRow,striped:/\bis-style-stripes\b/.test(attribs.class),caption,
            ...(footer?.length===1 && footer[0]===rows.at(-1) && (!headerRow || rows.length>1)?{footerRow:true}:{}),
            ...(/\bhas-fixed-layout\b/.test(table.attribs.class)?{fixedLayout:true}:{}),
            ...(alignments.some(Boolean)?{columnAlignments:alignments}:{})
          }))
        } else {
          paragraph({text:[...values.map(row=>row.join(' · ')),caption].filter(Boolean).join('\n')})
          if(report) report.unsupportedBlocks++
        }
      } else if(name==='details') {
        const summary=tags.find(n=>n.name==='summary')
        const body=children.filter(n=>n!==summary && (n.type==='tag' || n.type==='text' && n.data.trim()))
        const content=body.flatMap<HTMLNode|string>((n,i)=>i && tag(n) && n.name==='p'?['\n',n]:[n])
        blocks.push(block('details',{summary:summary?inline(summary.children).text:'',open:Object.hasOwn(attribs,'open'),
          ...inline(content,resolve),size:18}))
      } else if(file && pdf) {
        const download=hint?.name!=='file' || hint.attrs.showDownloadButton!==false
        blocks.push(block('file',{source:file.src,fileLabel:inline(pdf.children).text || file.name,download}))
      }
      else if (gallery || containers.has(name) || wrapsImage) {
        const fig=tags.find(n=>n.name==='figcaption')
        const label=fig ? inline(fig.children).text : caption
        const attached=hint && ['image','audio','video'].includes(hint.name) && Number.isSafeInteger(hint.attrs.id) ? String(hint.attrs.id) : imageId
        group(children.filter(n=>n!==fig),depth+1,gallery?'':label,attached)
        if(gallery && blocks.length>start && blocks.slice(start).every(b=>b.type==='image' && !b.syncId)) {
          blocks.push(block('gallery',gallerySettings(blocks.splice(start),attribs.class,hint)))
        } else if (blocks.length===start+1 && !blocks[start].syncId && hint?.name===blocks[start].type) {
          if (hint.name==='image') Object.assign(blocks[start],imageSpans(hint.attrs))
          if (hint.name==='audio' || hint.name==='video') blocks[start].preload ??= 'metadata'
        }
        if(fig && label && (gallery || blocks[start]?.type!=='image' && !['audio','video','embed'].includes(blocks[start]?.type))) {
          blocks.push(block('paragraph',{text:label,size:15}))
        }
      }
      else if (name === 'hr') blocks.push(block('separator'))
      else if (name === 'ul' || name === 'ol') {
        const rows:Pick<ListRow,'depth'|'text'|'marks'>[]=[]
        function list(nodes:HTMLNode[],level:number) {
          check(level<64,'HTML nesting is too deep.')
          const nested=(n:HTMLNode)=>tag(n) && (n.name==='ul' || n.name==='ol')
          for(const li of nodes.filter(tag).filter(n=>n.name==='li')) {
            const value=inline(li.children.filter(n=>!nested(n)),resolve)
            const offset=value.text.length-value.text.trimStart().length
            const text=value.text.trim().replaceAll('\n','\u2028')
            const marks=[]
            for (const m of value.marks || []) {
              const start=Math.max(0,m.start-offset), end=Math.min(text.length,m.end-offset)
              if (start<end) marks.push({...m,start,end})
            }
            rows.push({depth:level,text,marks})
            for(const child of li.children.filter(tag).filter(nested)) list(child.children,level+1)
          }
        }
        list(children,0)
        const first=parseInt(attribs.start,10) || 1
        blocks.push(writeList(block(name === 'ol' ? 'ordered-list' : 'list',{text:'',size:18,start:first>0 && first<=99999?first:1}),rows))
      } else if (name === 'pre') {
        blocks.push(block(tags.some(n=>n.name==='code') ? 'code' : 'preformatted',{text:inline(children).text,size:15}))
      } else if (name==='img' || name==='audio' || name==='video') {
        const url = attribs.src || tags.find(n=>n.name==='source')?.attribs.src || ''
        const id=attribs['data-id'] || attribs.class?.match(/\bwp-image-(\d+)\b/)?.[1] || imageId
        const match=media?.(url,id,name==='img'?'image':name)
        if (match) {
          const label=caption || match.caption || ''
          if(name==='img') blocks.push(block('image',{src:match.src,alt:attribs.alt ?? match.alt ?? '',caption:label}))
          else blocks.push(block(name,{source:match.src,caption:label,...playback(node,media)}))
        } else {
          const target=resolve?resolve(url):url
          if (target && safeURL(target) !== '#') blocks.push(block('link',{text:attribs.alt || target,url:target}))
        }
      } else {
        const value = inline(children,resolve)
        if (!value.text.trim()) continue
        if (name === 'blockquote') blocks.push(block('pullquote',{...value,size:28}))
        else if (name === 'p') paragraph(value,caption)
        else blocks.push(block('heading',{...value,level:Number(name[1]),size:name==='h1'?44:32}))
      }
      if(blocks[start] && !blocks[start].syncId) {
        if(!layout && (hint || attribs.class?.includes('wp-block-'))) Object.assign(blocks[start],wpStyle(node,hint?.attrs))
        const anchor=attribs.id || attribs.name
        if(anchor && /^[\w.-]{1,200}$/.test(anchor)) blocks[start].anchor=anchor
      }
    }
    flush()
  }
  group(parseDocument(html).children,0)
  return blocks
}

export function exportHTML(page:Pick<Entry,'children'|'footnotesHidden'>,origin:string,media:(src:string)=>string,site:Site):string {
  function link(url:unknown) {
    if(typeof url!=='string' || safeURL(url)==='#' || /^mailto:/i.test(url)) return '#'
    let target
    try {target=new URL(url,origin)} catch {return '#'}
    if(target.username || target.password || /(?:pass|nonce|token|secret|key|signature)=/i.test(target.search)) return '#'
    if(target.origin===origin && mediaURL(target.pathname)) return safeURL(media(target.pathname))
    return safeURL(url.startsWith('/') ? origin+url : url)
  }
  const include=(b:Block)=>!b.hidden && b.kind!=='header' && b.kind!=='footer' && b.type!=='nav' && b.name!=='Footer'
  const notes=footnotes({...page,children:page.children.filter(include)},{site,escape,safeURL:link,scope:1})
  const rich=(b:Block)=>renderInline(b,escape,link,notes.reference(b)).replaceAll('\n','<br>')
  function render(b:Block,insideButtons=false):string {
    if(!include(b)) return ''
    if(b.children) return wpSection(b,b.children.filter(include),render,media)
    if(b.type==='heading' || b.type==='paragraph') return wpText(b,rich(b))
    if(b.type==='button') return wpButton(b,link(b.url),insideButtons)
    if(b.type==='link') return wpText({...b,type:'paragraph'},'<a href="'+link(b.url)+'"'+
      (b.external?' target="_blank" rel="noopener noreferrer"':'')+'>'+escape(b.text)+'</a>')
    if(b.type==='more') return wpBlock('more','<!--more-->')
    if(b.type==='page-break') return wpBlock('nextpage','<!--nextpage-->')
    if(b.type==='list' || b.type==='ordered-list') return wpList(b,link,notes.reference(b))
    if(b.type==='footnotes') return wpBlock('html',notes.section(b))
    if(b.type==='table') return wpTable(b)
    if(b.type==='image') return wpImage(b,media(b.src || ''))
    if(b.type==='separator') return wpBlock('separator','<hr class="wp-block-separator has-alpha-channel-opacity"/>',{},b)
    if(b.type==='spacer') {
      const height=Math.min(2000,Math.max(1,Math.round(Number(b.height)) || 48))+'px'
      return wpBlock('spacer','<div style="height:'+height+'" aria-hidden="true" class="wp-block-spacer"></div>',{height},b)
    }
    if(b.type==='details') return wpBlock('details','<details class="wp-block-details"'+(b.open?' open':'')+
      '><summary>'+escape(b.summary)+'</summary>'+wpText({type:'paragraph'},rich(b))+'</details>',b.open?{showContent:true}:{},b)
    if(b.type==='code') return wpBlock('code','<pre class="wp-block-code"><code>'+escape(b.text)+'</code></pre>',{},b)
    if(b.type==='preformatted') return wpBlock('preformatted','<pre class="wp-block-preformatted">'+escape(b.text)+'</pre>',{},b)
    if(b.type==='classic' || b.type==='custom-html') return htmlBlocks(b.html || '').map(child=>render(child)).join('\n\n')
    if(b.type==='tabs' || b.type==='accordion') return (b.items || []).map(item=>render({
      id:b.id,type:'details',summary:item.title,text:item.text,open:true
    })).join('\n\n')
    if(b.type==='embed') {
      const source=embedSource(b.source,site,origin)
      if(!source) return ''
      const entry=source.startsWith('entry:') && site.pages.find(p=>p.id===source.slice(6))
      const url=entry?permalink(site,entry):source
      return wpBlock('html','<figure class="wp-block-embed"><div class="wp-block-embed__wrapper">'+link(url)+'</div>'+
        (b.caption?'<figcaption>'+escape(b.caption)+'</figcaption>':'')+'</figure>')
    }
    if(b.type==='playlist') return (b.items || []).map(item=>render({id:b.id,type:'audio',source:item.src,caption:item.title})).join('\n')
    // Shared block markup uses relative paths after validation. Write absolute URLs for the receiving site.
    let html=renderBlock(b,{escape,mediaURL:src=>typeof src==='string'?media(src):'',safeURL:link,reference:notes.reference(b)})
    if(html==null) return b.text?wpText({type:'paragraph'},escape(b.text)):''
    html=html.replace(/ (src|href)="(\/(?:uploads|images)\/[\w.-]+)"/g,(_,key,src)=>' '+key+'="'+escape(media(src))+'"')
    if(b.type==='file' && html) html='<div class="wp-block-file">'+html+'</div>'
    return wpBlock('html',html)
  }
  return [...page.children.map(child=>render(child)),wpBlock('html',notes.append())].filter(Boolean).join('\n\n')
}
