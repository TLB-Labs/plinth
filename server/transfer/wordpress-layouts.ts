import {htmlBlocks} from './html-blocks.ts'
import {wpHint,wpStyle} from './wordpress-blocks.ts'
import {block,elements,id,section} from '../../public/blocks/model.ts'
import {isEdge,missingSlot,scopes,validScope} from '../../public/design/layouts.ts'
import {savePattern,patternCopy} from '../../public/design/patterns.ts'
import {safeURL,mediaURL} from '../../public/site/render.ts'
import {validBlock} from '../../public/blocks/blocks.ts'
import {check} from '../content/content-store.ts'

import type {HTMLNode,ThemeLayout} from './wordpress-blocks.ts'
import type {Block,Site,Pattern,Template,Input} from '../types.ts'
import {message,record} from '../input.ts'

type Note=(message:string)=>void
type Parts=Map<string,{pattern:Pattern;bytes:number}>

const aliases=new Map(Object.entries({
  'post-featured-image':'featured-image','post-author-name':'post-author','post-author-biography':'author-profile',
  'post-terms':'entry-terms','post-navigation-link':'post-link','read-more':'post-link','query-title':'post-title',
  'term-description':'archive-description','query-total':'query-count',archives:'archive-list','latest-posts':'posts',
  categories:'term-list',navigation:'nav','loginout':'account-link'
}))
const names=new Set([...aliases.keys(),'template-part','query','post-template','query-pagination','query-no-results',
  'post-title','post-content','post-date','post-excerpt','post-author','avatar','site-title','site-tagline','site-logo',
  'page-list','search','calendar','tag-cloud','comments','latest-comments','post-comments-count','post-comments-link'])
const containers=new Set(['query','post-template','query-pagination','query-no-results','navigation','comments'])
const navigationLinks=new Set(['navigation-link'])
const size=(value:unknown)=>Buffer.byteLength(JSON.stringify(value))
const limit=384*1024

function link(value:unknown) {
  if(typeof value!=='string' || safeURL(value)==='#' || value.length>4096) return ''
  try {
    const url=new URL(value,'https://plinth.invalid')
    if(!url.username && !url.password && !/(?:pass|nonce|token|secret|key|signature)=/i.test(url.search)) return value
  } catch {}
  return ''
}

// Consume a paired dynamic block as a unit. A query card's post-content must
// never stand in for the entry slot of the surrounding template.
function paired(nodes:HTMLNode[],index:number,name:string) {
  let depth=1
  for(let i=index+1;i<nodes.length;i++) {
    const node=nodes[i]
    if(node.type!=='comment') continue
    const data=node.data.trim().replace('wp:core/','wp:')
    if(data==='/wp:'+name && !--depth) return i
    if(data.split(/\s/,1)[0]==='wp:'+name && !data.endsWith('/')) depth++
  }
  check(false,'Unclosed '+name+' block.')
}

function queryResults(body:HTMLNode[],attrs:Input,note:Note) {
  const children:string[]=[]
  let cards=0
  function visit(nodes:HTMLNode[],depth:number) {
    check(depth<32,'Query nested too deeply.')
    for(const node of nodes) {
      if(node.type==='comment') {
        const data=node.data.trim()
        if(/^\/wp:(?:core\/)?post-template$/.test(data)) cards--
        const name=/^wp:(?:core\/)?([\w-]+)(?:\s|$)/.exec(data)?.[1]
        if(name==='post-template' && !data.endsWith('/')) cards++
        if(name) children.push(name)
      } else if(node.type==='tag' && ['div','main','section','article','ul','ol','li'].includes(node.name)) visit(node.children,depth+1)
    }
  }
  visit(body,0)
  if(cards || (attrs.query!==undefined && (!record(attrs.query) || attrs.query.inherit!==true)) || children.includes('query') ||
    children.filter(n=>n==='post-template').length!==1) {
    note('A custom, nested or incomplete query was omitted.')
    return []
  }
  note('Query cards and empty states use the standard result layout and the current collection.')
  const results=block('query-results',{locked:true,showImage:children.includes('post-featured-image'),
    showDate:children.includes('post-date'),showExcerpt:children.includes('post-excerpt')})
  return children.includes('query-pagination')?[results,block('query-pagination')]:[results]
}

function placeholder(name:string,attrs:Input,site:Site,note:Note) {
  const type=aliases.get(name) || name
  const b=elements[type][2]()
  Object.assign(b,wpStyle({attribs:{}},attrs))
  if(type==='post-title' && typeof attrs.level==='number' && Number.isInteger(attrs.level) && attrs.level>=1 && attrs.level<=6) b.level=attrs.level
  if(['post-title','featured-image'].includes(type)) b.link=attrs.isLink===true
  if(type==='post-excerpt') b.automatic=true
  if(type==='post-date' && attrs.displayType==='modified') b.dateKind='modified'
  if(type==='search' && typeof attrs.placeholder==='string') b.placeholder=attrs.placeholder.slice(0,250)
  if(type==='post-link' && name==='post-navigation-link') b.direction=attrs.type==='previous'?'previous':'next'
  if(type==='entry-terms') {
    const term=attrs.term
    const taxonomy=term==='category'?'categories':term==='post_tag'?'tags':site.taxonomies?.find(t=>t.slug===term)?.slug
    if(!taxonomy) {note('Unknown post taxonomy omitted.');return []}
    b.taxonomy=taxonomy
  }
  return [b]
}

function convertFile(site:Site,html:string,part:boolean,parts:Parts,budget:number,note:Note) {
  check(typeof html==='string' && !/<\?(?:php\b|=)/i.test(html),'Choose static block HTML without PHP.')
  const report={removed:0,layouts:0,unsupportedBlocks:0,malformedBlocks:0}
  const themeLayout:ThemeLayout={names,convert({name,attrs},nodes,i) {
    const node=nodes[i]
    const single=node.type==='comment' && node.data.trim().endsWith('/')
    const end=!single && containers.has(name)?paired(nodes,i,name):i
    const body=nodes.slice(i+1,end)
    let blocks:Block[]=[]
    if(!single && !containers.has(name)) note('Nonstandard dynamic block omitted.')
    else if(name==='template-part') {
      const target=typeof attrs.slug==='string' && parts.get(attrs.slug)
      if(part) note('Nested part references omitted to keep each shared design independent.')
      else if(!target) note('A referenced template part was unavailable.')
      else {
        budget-=target.bytes
        check(budget>=0,'Repeated parts exceed the 384 KiB design limit.')
        blocks=[patternCopy(target.pattern,true)]
      }
    } else if(name==='query') blocks=queryResults(body,attrs,note)
    else if(name==='post-template' || name==='query-no-results') note('Query fragment outside a supported loop omitted.')
    else if(name==='navigation') {
      const links=[]
      for(const node of body) if(node.type==='comment') {
        const hint=wpHint(node.data.trim(),null,false,navigationLinks)
        if(hint?.name!=='navigation-link') continue
        const {label,url,opensInNewTab}=hint.attrs
        if(typeof label==='string' && label.trim() && typeof url==='string' && link(url)) {
          links.push(block('link',{text:label.slice(0,250),url,external:opensInNewTab===true}))
        }
      }
      if(!links.length) note('Navigation uses the destination primary menu. WordPress menu IDs are not imported.')
      else note('Inline navigation keeps safe links as a flat menu.')
      blocks=[block('nav',{name:'Navigation',children:links,...(links.length?{menuId:'local'}:{})})]
    } else {
      if(name==='comments') note('Comments use the destination discussion layout and settings.')
      blocks=placeholder(name,attrs,site,note)
    }
    return {end,blocks}
  }}
  const children=htmlBlocks(html,{themeLayout,report,resolve:link,media:()=>{note('Media files are not installed. Check links and cover images.')}})
  if(report.removed || report.unsupportedBlocks || report.malformedBlocks) note('Unsupported blocks, scripts or invalid settings were omitted or reduced to their saved content.')
  return children
}

function checkTree(tree:Pick<Template,'children'> & {slug:string;type:string}) {
  function verify(b:Block,depth:number):boolean {
    check(depth<32 && validScope(tree,b.type) && validBlock(b,mediaURL),'Incompatible block or excessive layout depth.')
    if(b.children) return b.children.map(c=>verify(c,depth+1)).some(Boolean) || b.type==='nav'
    return true
  }
  check(tree.children.map(b=>verify(b,1) && (tree.slug!=='not-found' || !isEdge(b))).some(Boolean),'No supported content.')
}

export function convertWPLayouts(site:Site,files:Record<string,string>) {
  const templates:Template[]=[],patterns:Pattern[]=[],notes:string[]=[],skipped:string[]=[]
  const result={templates,patterns}
  const parts:Parts=new Map(),used=new Set<string>()
  const locations=new Map(scopes(site).map(([slug,title])=>[slug,title]))
  const routes=new Map([['single','single-post'],['page','single-page'],['home','posts-index'],['404','not-found'],
    ['index','archive'],['singular','single-post']])
  const paths=Object.keys(files).filter(path=>/^(?:parts|templates)\//.test(path)).sort()
  // Specific files win over WordPress hierarchy fallbacks.
  const rank=(path:string)=>/\/(?:index|singular)\.html$/.test(path)?2:/\/single\.html$/.test(path)?1:0
  paths.sort((a,b)=>rank(a)-rank(b))
  let remaining=limit-size(result)
  for(const path of paths) {
    const match=/^(parts|templates)\/([a-z0-9][a-z0-9_-]{0,89})\.html$/.exec(path)
    if(!match) {skipped.push('Unsupported layout filename.');continue}
    const [,folder,key]=match, part=folder==='parts'
    const fileNotes=new Set<string>()
    try {
      const slug=routes.get(key) || (key.startsWith('archive-')?'type-'+key.slice(8):key)
      if(!part) {
        check(locations.has(slug) && !['query-card','custom','not-found','posts-index'].includes(key),'No matching template location.')
        check(!used.has(slug),'A more specific template already covers this location.')
      }
      const children=convertFile(site,files[path],part,parts,remaining,message=>fileNotes.add(message))
      let item:Template|Pattern
      if(part) {
        const name=key.replaceAll(/[-_]/g,' ').replace(/^./,c=>c.toUpperCase())
        const root=children.length===1 && children[0].type==='section'?children[0]:section(name,children,{padding:[0,0,0,0]})
        const kind=/(?:^|[-_])(header|footer)(?:[-_]|$)/.exec(key)?.[1]
        if(kind) root.kind=kind
        root.name=name
        checkTree({type:'pattern',slug:'',children:[root]})
        check(size(root)<=remaining,'Part exceeds the remaining design budget.')
        item=savePattern({},root,name,'synced')
      } else {
        const title=locations.get(slug)
        check(title,'No matching template location.')
        item={id:id(),type:'template',slug,title,enabled:true,children}
        const missing=missingSlot(item)
        if(missing) check(false,missing)
        checkTree(item)
        if(key==='index' || key==='singular') fileNotes.add('Fallback mapped to '+item.title+' only.')
      }
      const list=part?patterns:templates, bytes=size(item)+(list.length?1:0)
      check(list.length<100 && bytes<=remaining,'Theme design limit reached (100 per kind, 384 KiB total).')
      remaining-=bytes
      if('kind' in item) {
        patterns.push(item)
        parts.set(key,{pattern:item,bytes})
      } else {
        templates.push(item)
        used.add(slug)
      }
      for(const message of fileNotes) notes.push(path+' — '+message)
    } catch(error) {
      skipped.push(path+' — '+(record(error) && error.status?message(error):'Invalid layout markup.'))
    }
  }
  return {...result,notes,skipped}
}
