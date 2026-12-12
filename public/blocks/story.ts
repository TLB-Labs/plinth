import type {Block,BlockOptions,RenderOptions,ContentControls,BlockFactory,Elements} from '../../types/blocks.ts'
import type {Plugins,PluginContext} from '../../types/extensions.ts'
import type {Site,Entry} from '../../types/content.ts'
import {cleanHTML} from '../site/html.ts'
import {excerpt,queryPosts} from '../site/content.ts'
import {postRows,searchForm} from './dynamic.ts'
import {renderBlock} from './blocks.ts'
import {translate} from '../site/i18n.ts'

export const storyElements=(block:BlockFactory):Elements=>({
  'custom-html':['Custom HTML','file-code-2',()=>block('custom-html',{html:'<p>Write <strong>custom HTML</strong> here.</p>',size:18})],
  classic:['Classic editor','notebook-pen',()=>block('classic',{html:'<h2>Start with a heading</h2><p>Double-click to write in the classic editor.</p>',size:18})],
  shortcode:['Shortcode','brackets',()=>block('shortcode',{shortcode:'[site-title]'})],
  more:['More','ellipsis',()=>block('more')],
  'page-break':['Page break','between-horizontal-start',()=>block('page-break')]
})
export function validStory(b:BlockOptions) {
  if(['classic','custom-html'].includes(b.type||'')) return typeof b.html==='string' && b.html.length<=1024*1024
  if(b.type==='shortcode') return typeof b.shortcode==='string' && b.shortcode.length<=8000
  return true
}
export function readShortcode(source='') {
  const match=/^\[([a-zA-Z][\w-]*)\s*([^\]]*?)\/?\]$/.exec(source.trim())
  if(!match) return
  const attrs:Record<string,string>=Object.create(null)
  let input=match[2].trim()
  while(input) {
    const attr=/^([a-zA-Z][\w-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))(?:\s+|$)/.exec(input)
    if(!attr || Object.hasOwn(attrs,attr[1])) return
    attrs[attr[1]]=attr[2]??attr[3]??attr[4]
    input=input.slice(attr[0].length)
  }
  return {tag:match[1],attrs}
}

export function storyContent(site:Site,page:Entry,b:BlockOptions,options:RenderOptions,plugins:Plugins,context:(id:string)=>PluginContext) {
  const {escape:esc,mediaURL,edit}=options
  if(b.type==='more'||b.type==='page-break') {
    return edit?'<span class="story-break">'+(b.type==='more'?'End of excerpt':'Page break')+'</span>':''
  }
  if(b.type==='custom-html'||b.type==='classic') {
    return cleanHTML(b.html,options) || (edit?'<span class="empty-block">Add supported HTML in Content</span>':'')
  }
  if(b.type!=='shortcode') return
  const invalid=edit?'<span class="empty-block">Unknown or incomplete shortcode</span>':''
  const parsed=readShortcode(b.shortcode)
  if(!parsed) return invalid
  const {tag,attrs}=parsed
  if(tag==='site-title') return esc(site.name)
  if(tag==='site-tagline') return esc(site.settings?.tagline)
  if(tag==='page-title') return esc(page.title)
  if(tag==='excerpt') return esc(excerpt(page))
  if(tag==='author') return esc(site.authors?.find(a=>a.id===page.authorId)?.name)
  if(tag==='search') return searchForm(esc,'',attrs.placeholder,site)
  if(tag==='posts') {
    const limit=Math.max(1,Math.min(100,Number.parseInt(attrs.count,10)||5))
    const posts=queryPosts(site,{postType:attrs.type,limit,category:attrs.category,tag:attrs.tag})
    return '<div class="posts">'+postRows(site,posts,{showDate:true,showExcerpt:attrs.excerpts==='yes'},esc,mediaURL)+'</div>'
  }
  if(tag==='audio'||tag==='video') {
    return renderBlock({type:tag,source:attrs.src,caption:attrs.caption},options)||invalid
  }
  if(tag==='gallery') {
    const items=(attrs.src||'').split(',').map(src=>mediaURL(src.trim())).filter(src=>/\.(png|gif|webp|jpg|avif)$/.test(src)).map(src=>({src,alt:''}))
    if(!items.length) return invalid
    return '<div class="gallery">'+renderBlock({type:tag,items,columns:Number(attrs.columns)||3,crop:true},options)+'</div>'
  }
  const key=site.plugins.find(name=>name.toLowerCase()===tag.toLowerCase())
  if(!key) return invalid
  const plugin=plugins[key]
  if(typeof plugin?.shortcode==='function') return plugin.shortcode(attrs,context(key))
  if(plugin?.fields && plugin.render) return plugin.render({values:attrs},esc,context(key))
  return invalid
}

// A break inside a section reopens its containing sections in the next part.
export function splitEntry<T extends {children:Block[]}>(page:T):T[] {
  const start=page.children.filter(b=>b.kind==='header')
  const end=page.children.filter(b=>b.kind==='footer'||b.name==='Footer')
  function split(children:Block[]):Block[][] {
    const groups:Block[][]=[[]]
    for(const b of children) {
      if(!b.hidden && b.type==='page-break') {groups.push([]);continue}
      if(!b.hidden && b.type==='section' && b.children) {
        const sub=split(b.children)
        if(sub.length>1) {
          for(const [i,part] of sub.entries()) {
            if(i) groups.push([])
            if(part.length) groups.at(-1)!.push({...b,children:part})
          }
          continue
        }
      }
      groups.at(-1)!.push(b)
    }
    return groups
  }
  const parts=split(page.children.filter(b=>!start.includes(b) && !end.includes(b))).filter(group=>group.some(b=>!b.hidden))
  return parts.length>1 ? parts.map(part=>({...page,children:[...start,...part,...end]})) : [page]
}
export const partURL=(path:string,number:number)=>number===1?path:(path==='/'?'':path)+'/page/'+number
export function partNavigation(path:string,page:number,count:number,preview=false,posts=false,site?:Site) {
  if(count<2) return ''
  const href=(n:number)=>typeof site?.previewPart==='function'?site.previewPart(n):partURL(path,n)
  const link=(n:number,text:string)=>preview?'<button type="button" data-part="'+n+'">'+text+'</button>':'<a href="'+href(n)+'">'+text+'</a>'
  return '<nav class="pagination story-pages" aria-label="'+translate(site,posts?'Posts pages':'Article pages')+'">'+
    (page>1?link(page-1,'← '+translate(site,'Previous')):'')+
    '<span>'+translate(site,'Page {page} of {total}',{page,total:count})+'</span>'+(page<count?link(page+1,translate(site,'Next')+' →'):'')+'</nav>'
}
export function storyInspector(b:BlockOptions,{group,textInput}:Pick<ContentControls,'group'|'textInput'>) {
  if(b.type==='custom-html'||b.type==='classic') {
    return group('Editor','<button class="secondary" data-action="classic">Open visual editor</button>'+
      '<label>HTML source<textarea data-prop="html" maxlength="1048576" rows="9">'+
      (b.html||'').replaceAll('&','&amp;').replaceAll('<','&lt;')+'</textarea></label>'+
      '<p class="sub">Formatting, links, tables and local images are supported. Scripts, forms, inline styles and embeds are removed from the output.</p>'+
      '<button class="secondary" data-action="convert-html">Convert to blocks</button>')
  }
  if(b.type==='shortcode') return group('Shortcode',textInput('shortcode','Code',true)+
    '<p class="sub">Try [site-title], [search], [posts count="3"] or an enabled plugin’s shortcode.</p>')
  if(b.type==='more'||b.type==='page-break') return group('Behaviour','<p class="sub">'+(b.type==='more'?'Automatic excerpts stop here. A saved excerpt takes priority.':'Start a new numbered part of this entry. Use Preview to follow its page links.')+'</p>')
  return ''
}
