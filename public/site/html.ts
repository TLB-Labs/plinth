type ParsedNode=ReturnType<typeof import('htmlparser2').parseDocument>['childNodes'][number]
type Sanitizers=Pick<PluginContext,'escape'|'mediaURL'|'safeURL'>
import type {PluginContext} from '../../types/extensions.ts'
// Parse into an inert tree and emit only known tags and attributes. Source remains editable.
const parse=typeof document==='undefined'?(await import('htmlparser2')).parseDocument:(source:string)=>{
  const template=document.createElement('template')
  template.innerHTML=source
  return template.content
}
const elements=new Set(('a abbr article aside b blockquote br caption cite code dd del details div dl dt em figcaption figure footer h1 h2 h3 h4 h5 h6 header hr i img ins kbd li mark ol p pre q s samp section small span strong sub summary sup table tbody td tfoot th thead time tr u ul var').split(' '))
const skip=new Set(['script','style','object','embed','form','svg','iframe','math','template','noscript','audio','video','textarea','button','select'])
export function cleanHTML(source?:string,options?:Sanitizers):string {
  if(!source) return ''
  function read(node:ParsedNode|Node,depth:number):string {
    if(depth>48) return ''
    if(node.nodeType===3 && 'data' in node) return options?options.escape(node.data):node.data
    if(node.nodeType!==1 || !('attribs' in node || typeof Element!=='undefined' && node instanceof Element)) return ''
    const tag='attribs' in node?node.name:node.localName
    if(skip.has(tag)) return ''
    const attribute=(key:string)=>'getAttribute' in node?node.getAttribute(key):node.attribs[key]
    const inner=()=>[...node.childNodes].map(child=>read(child,depth+1)).join('')
    if(!options) {
      if(tag==='img') return ' '+(attribute('alt')||'')+' '
      const content=inner()
      return ['span','a','b','em','i','strong','s','u','code','sup','sub'].includes(tag)?content:content+' '
    }
    const {escape,safeURL,mediaURL}=options
    if(!elements.has(tag)) return inner()
    if(tag==='img') {
      const src=mediaURL(attribute('src'))
      return src?'<img loading="lazy" src="'+src+'" alt="'+escape(attribute('alt'))+'">':escape(attribute('alt'))
    }
    if(tag==='br' || tag==='hr') return '<'+tag+'>'
    let attrs=''
    if(tag==='a') {
      const href=attribute('href')
      if(href) attrs+=' href="'+safeURL(href)+'"'
      if(attribute('target')==='_blank') attrs+=' target="_blank" rel="noopener noreferrer"'
    }
    if(tag==='details' && attribute('open')!=null) attrs+=' open'
    if(attribute('title')) attrs+=' title="'+escape(attribute('title'))+'"'
    if(['th','td'].includes(tag)) for(const prop of ['colspan','rowspan']) {
      const value=attribute(prop)
      if(value && /^[1-9]\d?$/.test(value)) attrs+=' '+prop+'="'+value+'"'
    }
    return '<'+tag+attrs+'>'+inner()+'</'+tag+'>'
  }
  return [...parse(source).childNodes].map(node=>read(node,0)).join('')
}
