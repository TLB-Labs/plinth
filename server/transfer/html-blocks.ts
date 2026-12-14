import {parseDocument} from 'htmlparser2'
import {check} from '../input.ts'
import {block} from '../../public/blocks/model.ts'
import {safeURL} from '../../public/site/render.ts'
import {embedSource} from '../../public/blocks/embed-block.ts'
import {writeList} from '../../public/blocks/lists.ts'
import {columnAlignment} from '../../public/blocks/table.ts'
import type {Block,Mark} from '../types.ts'
import type {ListRow} from '../../types/blocks.ts'

type HTMLNode=ReturnType<typeof parseDocument>['children'][number]
type Tag=Extract<HTMLNode,{attribs:Record<string,string>}>
const tag=(node:HTMLNode):node is Tag=>node.type==='tag'

const marks = new Map(Object.entries({strong:'bold',b:'bold',em:'italic',i:'italic',u:'underline',
  s:'strike',del:'strike',strike:'strike',mark:'highlight',code:'code',sub:'subscript',sup:'superscript',a:'link'}))
const ignored = new Set(['script','style','iframe','object','embed','svg','math','template','noscript','form'])
const containers = new Set(['div','main','section','article','header','footer','figure','aside','body','html'])

// Flatten inline HTML to the same UTF-16 ranges used by the visual editor.
function inline(nodes:(HTMLNode|string)[]) {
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
    if (start === text.length) return
    // Only translate these two inline styles into marks. Never copy style attributes.
    const style=node.attribs.style || ''
    if(node.name==='span') {
      if(/(?:^|;)\s*font-weight\s*:\s*(?:bold|[6-9]00)\s*(?:;|$)/i.test(style)) ranges.push({type:'bold',start,end:text.length})
      if(/(?:^|;)\s*font-style\s*:\s*italic\s*(?:;|$)/i.test(style)) ranges.push({type:'italic',start,end:text.length})
    }
    const type = marks.get(node.name)
    if (!type || type==='bold' && /(?:^|;)\s*font-weight\s*:\s*(?:normal|400)\s*(?:;|$)/i.test(style)) return
    const mark:Mark = {type,start,end:text.length}
    if (type === 'link') {
      const href=node.attribs.href
      if (safeURL(href) === '#') return
      mark.href = href
      if(node.attribs.target==='_blank') mark.external=true
    }
    ranges.push(mark)
  }
  for (const node of nodes) read(node,0)
  return ranges.length ? {text,marks:ranges} : {text}
}

function listRow(value:ReturnType<typeof inline>,depth:number,marker=0) {
  const body=value.text.slice(marker)
  const offset=marker+body.length-body.trimStart().length
  const text=body.trim().replaceAll('\n','\u2028')
  const marks=[]
  for(const m of value.marks || []) {
    const start=Math.max(0,m.start-offset),end=Math.min(text.length,m.end-offset)
    if(start<end) marks.push({...m,start,end})
  }
  return {depth,text,marks}
}

export function htmlBlocks(html:string):Block[] {
  check(html.length <= 1024*1024,'HTML exceeds 1 MiB.',413)
  const blocks:Block[] = []
  function embedded(value:string,caption='',title='') {
    if(!value || !/^(https?:\/\/|\/(?!\/))/i.test(value)) return
    const source=embedSource(value)
    if(!source) return
    return block('embed',{source,title,caption})
  }
  function paragraph(value:{text:string;marks?:Mark[]},caption?:string) {
    if(!value.text.trim()) return
    const url=value.text.trim()
    const player=!value.marks && embedded(url,caption)
    if(player) {blocks.push(player);return}
    blocks.push(block('paragraph',{...value,size:18}))
  }
  function group(nodes:HTMLNode[],depth:number,caption='') {
    check(depth < 64,'HTML nesting is too deep.')
    let run:(HTMLNode|string)[] = []
    const wordRows:Pick<ListRow,'depth'|'text'|'marks'>[]=[]
    let firstNumber=0
    function flush() {
      if(wordRows.length) {
        blocks.push(writeList(block(firstNumber?'ordered-list':'list',{text:'',size:18,start:firstNumber||1}),wordRows))
        wordRows.length=0
      }
      paragraph(inline(run),caption)
      run = []
    }
    for (const node of nodes) {
      if (node.type === 'text') {
        if(wordRows.length && !node.data.trim()) continue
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
      if (ignored.has(name)) continue
      if (node.type !== 'tag') continue
      const tags=children.filter(tag)
      const wrapsImage=['p','a','li','picture'].includes(name) && tags.some(n=>['img','figure','picture','iframe'].includes(n.name) ||
        n.name==='a' && n.children.some(child=>tag(child) && child.name==='img'))
      if(name==='b' && attribs.id?.startsWith('docs-internal-guid-')) {
        flush()
        group(children,depth+1,caption)
        continue
      }
      if(name==='p' && !wrapsImage && (/\bmso-list\s*:/i.test(attribs.style||'') || /\bMsoListParagraph/i.test(attribs.class||''))) {
        const value=inline(children)
        const marker=/^\s*(?:[·•\uf0a7]|(\d{1,5})[.)])\s+/.exec(value.text)
        if(marker) {
          const number=Number(marker[1]||0)
          if(run.length || !!firstNumber!==!!number) flush()
          if(!wordRows.length) firstNumber=number
          wordRows.push(listRow(value,0,marker[0].length))
          continue
        }
      }
      if (!containers.has(name) && !wrapsImage && !/^(p|h[1-6]|ul|ol|blockquote|pre|hr|img|audio|video|table|details)$/.test(name)) {
        run.push(node)
        continue
      }
      flush()
      const start=blocks.length
      const table=name==='table'?node:name==='figure' && tags.find(n=>n.name==='table')
      if(table) {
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
              const align=columnAlignment(attrs.align)
              if(align) return align
            }
            return '' as const
          })
          blocks.push(block('table',{rows:values,headerRow,striped:false,caption,
            ...(footer?.length===1 && footer[0]===rows.at(-1) && (!headerRow || rows.length>1)?{footerRow:true}:{}),
            ...(alignments.some(Boolean)?{columnAlignments:alignments}:{})
          }))
        } else {
          paragraph({text:[...values.map(row=>row.join(' · ')),caption].filter(Boolean).join('\n')})
        }
      } else if(name==='details') {
        const summary=tags.find(n=>n.name==='summary')
        const body=children.filter(n=>n!==summary && (n.type==='tag' || n.type==='text' && n.data.trim()))
        const content=body.flatMap<HTMLNode|string>((n,i)=>i && tag(n) && n.name==='p'?['\n',n]:[n])
        blocks.push(block('details',{summary:summary?inline(summary.children).text:'',open:Object.hasOwn(attribs,'open'),
          ...inline(content),size:18}))
      } else if (containers.has(name) || wrapsImage) {
        const fig=tags.find(n=>n.name==='figcaption')
        const label=fig ? inline(fig.children).text : caption
        group(children.filter(n=>n!==fig),depth+1,label)
        if(fig && label && blocks[start]?.type!=='embed') {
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
            rows.push(listRow(inline(li.children.filter(n=>!nested(n))),level))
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
        if (url && safeURL(url) !== '#') blocks.push(block('link',{text:attribs.alt || url,url}))
      } else {
        const value = inline(children)
        if (!value.text.trim()) continue
        if (name === 'blockquote') blocks.push(block('pullquote',{...value,size:28}))
        else if (name === 'p') paragraph(value,caption)
        else blocks.push(block('heading',{...value,level:Number(name[1]),size:name==='h1'?44:32}))
      }
      if(blocks[start]) {
        const anchor=attribs.id || attribs.name
        if(anchor && /^[\w.-]{1,200}$/.test(anchor)) blocks[start].anchor=anchor
      }
    }
    flush()
  }
  group(parseDocument(html).children,0)
  return blocks
}
