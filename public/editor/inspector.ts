import type {Block} from '../../types/blocks.ts'
import type {Site} from '../../types/content.ts'
import type {ElementStyle} from '../../types/design.ts'
import {colorFields,elementRules,themeStyles,validDesign} from '../design/design.ts'

// The inspector receives string keys from the DOM. Only accept fields that
// match the control's value type. Plugins have their own validated values.
const numbers=['size','leading','tracking','weight','width','maxWidth','minHeight','contentWidth','radius',
  'gap','rowGap','gridColumns','gridSpan','gridRowSpan','bgAngle','bgOpacity','fillAngle','overlay','level',
  'offset','perPage','limit','stickyOffset'] as const
const toggles=['fullHeight','wrap','row','hidden','external','arrow','link','automatic','author','date','terms','excludeCurrent',
  'archiveLink','feedAuthor','feedDate','feedExcerpt','linkToComments','showAvatar','showCount','showCounts',
  'showCurrent','showDate','showEmpty','showExcerpt','showFeed','showImage','showLabel','showMonths','showTime',
  'showWebsite','stickToTop'] as const
const strings=[...colorFields,'align','justify','textAlign','layoutMode','font','bgFill','textFill','textShadow',
  'borderStyle','shadow','selfAlign','html','shortcode','name','anchor','cssClass','alt','url','placeholder',
  'commentsTitle','formLabel','linkLabel','menuId','collapse','taxonomy','field','postType','postFormat','category',
  'tag','term','authorId','sort','cardId','columns','pager','visitorFilter','commentLimit','formPosition','separator','monthSource',
  'weekStarts','avatarSize','speed','dateKind','customDate','dateFormat','destination','feedId','feedCount','feedColumns','feedWords','direction'] as const

export function setInspectorValue(target:Partial<Block>,key:string,value:string|number|boolean|null) {
  if (key==='coverSource' && target.type==='section') {
    if (value==='images') delete target.coverSource
    else if (value==='featured' || value==='video') target.coverSource=value
  } else if (typeof value==='boolean') {
    const field=toggles.find(name=>name===key)
    if (field) target[field]=value
  } else if (typeof value==='number' || value===null) {
    const field=numbers.find(name=>name===key)
    if (field) {
      if (value===null) delete target[field]
      else target[field]=value
    }
  } else {
    const field=strings.find(name=>name===key)
    if (field) {
      if (field==='font' && !value) delete target.font
      else target[field]=value
    }
  }
}


// Only include blocks whose outer element receives the corresponding site rule.
export function styleGroup(type:string) {
  switch (type) {
    case 'post-title':return 'heading'
    case 'ordered-list':return 'list'
    case 'preformatted':return 'code'
    case 'heading':case 'paragraph':case 'button':case 'link':case 'list':case 'code':return type
  }
}

const defaults=[
  ['font','Font',''],['size','Size','px'],['leading','Line height','%'],['tracking','Tracking','px'],
  ['weight','Weight',''],['color','Text color',''],['bg','Background',''],['radius','Radius','px'],
  ['padding','Padding','px'],['borderWidth','Border width','px'],['borderColor','Border color','']
] as const
const styleKey=(key:typeof defaults[number][0])=>key==='tracking'?'spacing':key

function inherited(site:Site,group:string):ElementStyle {
  return {...themeStyles(site)?.elements?.[group],...site.styles?.elements?.[group]}
}

// A new single block follows site defaults. A copied block or layout keeps its design.
export function inheritDefaults(item:Block,site:Site) {
  const group=styleGroup(item.type)
  if (!group) return
  const saved=inherited(site,group)
  for (const [field] of defaults) if(saved[styleKey(field)]!=null) delete item[field]
}

export function reviewDefaults(site:Site,block:Block) {
  const group=styleGroup(block.type)
  if (!group) return
  const saved=inherited(site,group)
  const changes=defaults.flatMap(([field,label,unit])=>{
    const key=styleKey(field)
    if ((field==='color' || field==='bg' || field==='borderColor') && block[`${field}Ref`]) return []
    if (field==='bg' && block.bgFill && block.bgFill!=='solid') return []
    if (field==='color' && block.textFill && block.textFill!=='solid') return []
    if (field==='borderWidth' && block.borderStyle && block.borderStyle!=='solid') return []
    const local=block[field]
    const value=Array.isArray(local)?(local.length===4 && local.every(n=>n===local[0])?local[0]:undefined):local
    if (value==null || value===saved[key] || !validDesign({elements:{[group]:{[key]:value}}})) return []
    return [{key,field,label,unit,before:saved[key],value}]
  })
  return {name:elementRules[group][0],changes,apply(chosen:Set<string>) {
    for (const {key,field,value} of changes) {
      if (!chosen.has(key)) continue
      const elements=(site.styles??={}).elements??={}
      Object.assign(elements[group]??={},{[key]:value})
      delete block[field]
    }
  }}
}
