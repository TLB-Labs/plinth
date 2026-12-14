import type {Site,Entry,Menu,MenuItem} from '../../types/content.ts'
import type {Block} from '../../types/blocks.ts'
import type {escape,safeURL as safeURLFn} from '../site/render.ts'
import {permalink,isPublic} from '../site/content.ts'
import type {translate as tr} from '../site/i18n.ts'
import {searchForm} from '../blocks/dynamic.ts'
// Menus stay in document order so link updates and older two-level drafts keep working.
export const menuDepth=(item:Pick<MenuItem,'depth'|'nested'>,index:number)=>item.depth ?? (item.nested && index ? 1 : 0)
export const validCollapse=(value:unknown)=>value===undefined || typeof value==='string' && ['','phone','tablet','always','never'].includes(value)
export const validRel=(value:unknown):value is string=>typeof value==='string' && value.length<=150 &&
  value.split(/\s+/).every(token=>!token || (/^[a-z][\w-]*$/i.test(token) && token.toLowerCase()!=='opener'))

export function validNavigation(menu:Pick<Menu,'items'|'collapse'|'showSearch'>) {
  if(!validCollapse(menu?.collapse) || !Array.isArray(menu?.items)) return false
  if(menu.showSearch!==undefined && typeof menu.showSearch!=='boolean') return false
  let previous=-1
  const ids=new Set<string>()
  return menu.items.every((item,index)=>{
    if(!item || ids.has(item.id)) return false
    ids.add(item.id)
    const depth=menuDepth(item,index)
    if(!Number.isInteger(depth) || depth<0 || depth>5 || depth>previous+1) return false
    previous=depth
    return (['nested','external','literal'] as const).every(key=>item[key]===undefined || typeof item[key]==='boolean') &&
      !(item.literal && item.entryId) &&
      (['description','title'] as const).every(key=>item[key]===undefined || typeof item[key]==='string' && item[key].length<=300) &&
      (item.rel===undefined || validRel(item.rel)) &&
      (item.entryId===undefined || typeof item.entryId==='string' && /^[\w-]{1,100}$/.test(item.entryId))
  })
}

export function visibleMenu(site:Site,menu:Menu) {
  const items:MenuItem[]=[]
  let hidden=Infinity
  for(const [index,item] of menu.items.entries()) {
    const depth=menuDepth(item,index)
    if(depth>hidden) continue
    hidden=Infinity
    if(!item.entryId) items.push(item)
    else {
      const entry=site.pages.find(p=>p.id===item.entryId && isPublic(p))
      if(!entry) hidden=depth
      else items.push({...item,url:permalink(site,entry)+(item.url.match(/[?#].*$/)?.[0] || '')})
    }
  }
  return items
}

export function navigationHTML(site:Site,page:Entry,b:Pick<Block,'collapse'>,menu:Menu|undefined,children:()=>string,{escape:esc,safeURL,edit,translate}:{escape:typeof escape,safeURL:typeof safeURLFn,edit?:boolean,translate:typeof tr}) {
  const collapse=b.collapse || menu?.collapse || 'phone'
  const current=page?.id && permalink(site,page)
  const mode=validCollapse(collapse)?collapse:'phone'
  const items=menu?visibleMenu(site,menu):[]
  let index=0
  function list(depth:number):string {
    if(!menu) return ''
    let html=''
    while(index<items.length && menuDepth(items[index],index)===depth) {
      const item=items[index++]
      const branch=depth<5?list(depth+1):''
      const url=item.url
      const href=safeURL(url)
      if(href==='#') continue
      const rel=new Set(validRel(item.rel)?item.rel.toLowerCase().split(/\s+/).filter(Boolean):[])
      if(item.external) rel.add('noopener')
      const attrs=(item.external?' target="_blank"':'')+(rel.size?' rel="'+[...rel].join(' ')+'"':'')+
        (item.title?' title="'+esc(item.title)+'"':'')+(url===current?' aria-current="page"':'')
      html+='<li><a class="link" href="'+href+'"'+attrs+'><span>'+esc(item.text)+'</span>'+
        (item.description?'<small>'+esc(item.description)+'</small>':'')+'</a>'
      if(branch) html+='<button type="button" class="nav-branch" aria-expanded="false" aria-label="'+esc(translate(site,'Submenu for {name}',{name:item.text}))+'"></button>'+
        '<ul class="nav-panel nav-sub">'+branch+'</ul>'
      html+='</li>'
    }
    return html
  }
  const search=menu?.showSearch?'<li class="nav-search">'+searchForm(esc,'','',site)+'</li>':''
  const links=menu?list(0)+search:children()
  if(!links && !edit) return ''
  const tag=menu?'ul':'div'
  return '<div class="plinth-nav nav-'+mode+'">'+
    '<button type="button" class="toggle nav-switch" aria-expanded="false" aria-label="'+esc(translate(site,'Menu'))+'"><span aria-hidden="true"></span></button>'+
    '<'+tag+' class="nav-panel nav-root">'+links+'</'+tag+'></div>'
}
