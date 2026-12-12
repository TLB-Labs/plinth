import type {Block,BlockItem} from '../../types/blocks.ts'
import type {MediaItem,MediaKind} from '../../types/admin.ts'
import type {Plugins} from '../../types/extensions.ts'
import type {Site,Entry,Pattern} from '../../types/content.ts'
import { block, section, copy, id, images, elements } from '../blocks/model.ts'
import { t as tr,adminLanguage,translateAdmin } from '../admin/admin-i18n.ts'
import { applyBlockMedia } from '../blocks/blocks.ts'
import { escape as esc, mediaURL, renderPage, safeURL } from '../site/render.ts'
import { listContentFields, updateListContent, updateText } from '../editor/format.ts'
import { isList } from '../blocks/lists.ts'
import { layoutOnly } from './layouts.ts'
import { walkBlocks } from '../site/content.ts'

type PatternSite=Pick<Site,'patterns'|'pages'|'templates'>
type Invalidate=(tree:Entry|Pattern)=>void
type Starter=Pick<Pattern,'id'|'kind'|'name'> & {make:()=>Block[],children?:never}
type PatternItem=(Pattern & {make?:never})|Starter

const heading = (text:string,size=42)=>block('heading',{text,size})
const paragraph = (text:string,size=18)=>block('paragraph',{text,size})
const label = (text:string)=>block('paragraph',{text,size:13,weight:650})
const title = ()=>block('post-title',{level:1,size:66})
const image = (src:string,alt:string)=>block('image',{src,alt})
const column = (name:string,children:Block[])=>section(name,children,{padding:[0,0,0,0],gap:15})
const link = (text:string,url:string)=>block('link',{text,url,arrow:true})
const grid = {row:true,grid:true,align:'center',gap:48}
const intro = ()=>section('Studio introduction',[
  column('Introduction',[label('01   /   THE STUDIO'),heading('Design shaped by place.'),paragraph('We design homes and smaller public spaces with an eye for daylight, local materials and the way people gather.'),link('Meet the team','/studio')]),
  image(images[1],'Sunlit courtyard and olive tree')
],{...grid,bg:'#f2efe8',color:'#272924'})
const process = ()=>section('Our approach',[
  heading('From site to home.'),
  section('Three stages',[
    column('Research',[label('01'),heading('Listen',28),paragraph('We walk the site with you and learn how you want to live.')]),
    column('Design',[label('02'),heading('Explore',28),paragraph('We use drawings and models to test light, space and proportion.')]),
    column('Construction',[label('03'),heading('Build',28),paragraph('We work with the trades on site, from the first footing to the last fitting.')])
  ],{...grid,padding:[0,0,0,0],align:'start'})
],{gap:42})
const feature = ()=>section('Project feature',[
  label('FIELD NOTES   /   01'),heading('The house on the headland.',58),link('Explore the work','/projects')
],{slides:[images[0]],overlay:32,color:'#ffffff',minHeight:440,justify:'end'})
const contact = ()=>section('Contact invitation',[
  label('NEW ENQUIRIES'),heading('Tell us about your site.',50),link('Contact the studio','mailto:hello@forma.studio')
],{bg:'#24372e',color:'#fffdf2',gap:22,padding:[72,65,72,65]})
const questions = ()=>section('Common questions',[
  heading('Before we begin'),
  block('details',{summary:'What should I bring to the first meeting?',text:'Bring a site plan if you have one, a rough budget and a few notes about your priorities.',size:18}),
  block('details',{summary:'Can we start before we own a site?',text:'Yes. We can help you compare locations and understand the constraints of each site.',size:18})
],{gap:16})
const portfolio = ()=>section('Project gallery',[
  title(),block('post-excerpt',{size:21}),
  block('gallery',{columns:2,gutter:20,crop:true,items:[
    {src:images[1],alt:'Courtyard garden',caption:'Courtyard House'},
    {src:images[2],alt:'Woodland living room',caption:'Woodland Retreat'}
  ]}),image(images[0],'Coastal residence overlooking the ocean')
])
const starters:Starter[] = ([
  ['studio','Studio introduction',intro],['process','Three-step process',process],
  ['feature','Project feature',feature],['contact','Contact invitation',contact],['questions','Common questions',questions]
] as const).map(([key,name,make])=>({id:'starter-'+key,name,kind:'pattern',make:()=>[make()]}))
const templates:Starter[] = ([
  ['landing','Studio landing page',()=>[
    section('Introduction',[title(),block('post-excerpt',{size:22})],{slides:[images[0]],overlay:32,minHeight:490,justify:'center',color:'#ffffff'}),
    intro(),process(),contact()
  ]],
  ['portfolio','Project portfolio',()=>[portfolio(),contact()]],
  ['article','Journal article',()=>[
    section('Article header',[title(),block('post-meta',{author:true,date:true,terms:true}),block('featured-image')],{padding:[70,80,20,80]}),
    section('Article',[block('post-excerpt',{size:24}),paragraph('Start writing the story here.'),block('post-navigation')],{padding:[22,145,70,145]})
  ]],
  ['enquiries','Contact and FAQ',()=>[section('Contact',[title(),link('Email the studio','mailto:hello@forma.studio')]),questions(),intro()]]
] as const).map(([key,name,make])=>({id:'starter-'+key,name,kind:'template',make}))
const catalog = (site:Pick<Site,'patterns'>):PatternItem[]=>[...(site.patterns || []),...starters,...templates]
const part = (b:Pick<Block,'kind'|'name'>)=>b.kind==='header' || b.kind==='footer' ? b.kind : b.name==='Footer' ? 'footer' : ''
export {part as patternPart}
export const patternBrowserTitle=()=>translateAdmin(adminLanguage(),'Patterns and parts',null,{
  'Patterns and parts':['Compositions et éléments','Patrones y partes','Muster und Vorlagenteile']
})
const synced = (site:Pick<Site,'patterns'>)=>new Map((site.patterns || []).filter(p=>p.kind==='synced').map(p=>[p.id,p]))

// Only the field names are additional metadata. Actual content stays on its
// block, so a detached copy, revision or static release is self-contained.
const fields:Record<string,(keyof Block)[]>={
  text:['text','marks'],link:['url','external'],summary:['summary'],citation:['citation'],
  image:['src','alt','caption'],illustration:['source','alt','caption'],slides:['slides'],gallery:['items'],
  audio:['source','caption'],video:['source','caption'],document:['source','fileLabel']
}
const fieldLabels:Record<string,string>={text:'Text',summary:'Summary',citation:'Citation',link:'Link destination',image:'Image',illustration:'Image',
  slides:'Background images',gallery:'Gallery images',audio:'Audio',video:'Video',document:'File'}
export function patternFields(b:Pick<Block,'type'|'slides'|'syncFields'>) {
  switch(b.type) {
    case 'heading':case 'paragraph':case 'verse':case 'list':case 'ordered-list':case 'code':case 'preformatted':return ['text']
    case 'details':return ['summary','text']
    case 'pullquote':return ['text','citation']
    case 'link':case 'button':case 'brand':return ['text','link']
    case 'icon':return ['link']
    case 'media-text':return ['text','illustration']
    case 'image':case 'gallery':case 'audio':case 'video':return [b.type]
    case 'section':return b.slides?.length || b.syncFields?.includes('slides')?['slides']:[]
    case 'file':return ['document']
    default:return []
  }
}

export function setPatternFields(item:Block,keys:string[]) {
  const enabled=patternFields(item).filter(key=>keys.includes(key))
  if (enabled.length) item.syncFields=enabled
  else delete item.syncFields
}
function copyField(from:Block,to:Block,field:string) {
  for (const key of fields[field]) {
    if (Object.hasOwn(from,key)) Object.assign(to,{[key]:structuredClone(from[key])})
    else delete to[key]
  }
}
function previousFields(next:Block,old?:Block|null,defaults?:Block) {
  if (!old || old.type!==next.type) return
  for (const field of next.syncFields || []) {
    if (!old.syncFields?.includes(field)) continue
    if (defaults && fields[field].every(key=>JSON.stringify(defaults[key])===JSON.stringify(old[key]))) continue
    copyField(old,next,field)
  }
}
function fieldBlocks(root:Block) {
  const map=new Map<string|null,Block>([[null,root]])
  walkBlocks(root,b=>{if (b.syncKey) map.set(b.syncKey,b)})
  return map
}

export function validatePatterns(site:PatternSite,validateNode:(tree:Pattern,depth:number)=>void,check:(ok:unknown,message:string)=>void) {
  if (site.patterns!==undefined) {
    check(Array.isArray(site.patterns),'Invalid pattern library')
    for (const item of site.patterns) {
      check(item && typeof item.name==='string' && item.name.trim() && item.name.length<=100 &&
        typeof item.id==='string' && !item.id.startsWith('starter-') &&
        ['template','pattern','synced'].includes(item.kind) && Array.isArray(item.children) && item.children.length &&
        (item.kind==='template' || item.children.length===1),'Invalid pattern or template')
      validateNode(item,0)
    }
  }
  for (const tree of [...site.pages,...(site.templates||[]),...(site.patterns || [])]) walkBlocks(tree,b=>{
    for (const key of ['syncId','syncKey'] as const) if (b[key]!==undefined) {
      check(typeof b[key]==='string' && /^[\w-]{1,100}$/.test(b[key]),'Invalid synced pattern link')
    }
    if (b.syncFields!==undefined) {
      check(Array.isArray(b.syncFields) && b.syncFields.length>0 && b.syncFields.length<=2 &&
        new Set(b.syncFields).size===b.syncFields.length && b.syncFields.every(key=>patternFields(b).includes(key)),
        'Invalid pattern content field')
    }
  })
}

export function detachPattern<T extends Block>(root:T):T {
  function unlink(b:Block) {
    delete b.syncId
    delete b.syncKey
    delete b.syncFields
  }
  unlink(root)
  walkBlocks(root,unlink)
  return root
}

type LinkedBlock=Block & {syncId:string}
const linked=(b:Block):b is LinkedBlock=>!!b.syncId
function linkedRoots(tree:Pick<Entry,'children'>) {
  const result:LinkedBlock[] = []
  function visit(b:Block) {
    if (linked(b)) result.push(b)
    else b.children?.forEach(visit)
  }
  tree.children.forEach(visit)
  return result
}

function owner(page:Pick<Entry,'children'>,selected?:Block) {
  if (!selected) return
  return linkedRoots(page).find(root=>{
    if (root===selected) return true
    let inside = false
    walkBlocks(root,b=>{if (b===selected) inside=true})
    return inside
  })
}

// Clones have unique block IDs. Keys stay with their children on reorder,
// allowing every other instance to keep its local IDs when content changes.
function indexChildren(root:Block) {
  const seen=new Set<string>()
  if (root.syncFields) setPatternFields(root,root.syncFields)
  walkBlocks(root,b=>{
    if (b.syncFields) setPatternFields(b,b.syncFields)
    delete b.syncId
    if (!b.syncKey || seen.has(b.syncKey)) b.syncKey=id()
    seen.add(b.syncKey)
  })
}
function replica(source:Block,previous?:Block|null,syncId?:string,defaults?:Map<string|null,Block>):Block {
  const blocks=previous?fieldBlocks(previous):new Map<string|null,Block>()
  const next = structuredClone(source)
  next.id = previous?.id || id()
  previousFields(next,previous,defaults?.get(null))
  if (syncId) next.syncId=syncId
  else delete next.syncId
  walkBlocks(next,b=>{
    const old=blocks.get(b.syncKey!)
    b.id=old?.id || id()
    previousFields(b,old,defaults?.get(b.syncKey!))
    blocks.delete(b.syncKey!)
  })
  return next
}
function replace(target:Block,next:Block) {
  for (const key of Object.keys(target)) delete target[key as keyof Block]
  Object.assign(target,next)
}
function signature(root:Block) {
  return JSON.stringify(root,function(this:Pick<Block,'syncFields'>,key:string,value:unknown) {
    if (key==='id' || key==='syncId') return
    if (Array.isArray(this.syncFields) && this.syncFields.some(group=>Object.hasOwn(fields,group) && fields[group].some(prop=>prop===key))) return
    return value
  })
}

export function savePattern(site:Pick<Site,'patterns'>,...[root,name,kind]:
  [root:Block,name:string,kind:'pattern'|'synced'] | [root:Pick<Entry,'children'>,name:string,kind:'template']) {
  const pattern:Pattern = {id:id(),name,kind,children:[]}
  if (kind==='template') pattern.children=root.children.map(copy)
  else if (kind==='pattern') pattern.children=[detachPattern(copy(root))]
  else {
    root.syncId=pattern.id
    indexChildren(root)
    pattern.children=[replica(root)]
  }
  site.patterns ??= []
  site.patterns.push(pattern)
  return pattern
}

export function patternCopy(pattern:PatternItem,canAdmin:boolean) {
  if (pattern.make) return pattern.make()[0]
  if (pattern.kind==='synced' && canAdmin) return replica(pattern.children[0],null,pattern.id)
  return detachPattern(copy(pattern.children[0]))
}

export function removePattern(site:PatternSite,pattern:Pattern,invalidate?:Invalidate) {
  if (pattern.kind==='synced') {
    for (const tree of [...site.pages,...(site.templates||[]),...(site.patterns||[])]) {
      for (const root of linkedRoots(tree)) if (root.syncId===pattern.id) {
        detachPattern(root)
        invalidate?.(tree)
      }
    }
  }
  site.patterns=(site.patterns||[]).filter(item=>item.id!==pattern.id)
}

// Server saves, imports, page revisions and single-page releases can combine
// blocks and libraries from different points in time. Keep those blocks local.
export function detachUnmatched(site:PatternSite) {
  const library = synced(site)
  for (const tree of [...site.pages,...(site.templates||[]),...(site.patterns || [])]) {
    for (const root of linkedRoots(tree)) {
      const source = library.get(root.syncId)?.children[0]
      if (!source || signature(source)!==signature(root)) detachPattern(root)
    }
  }
}

export function syncPatterns(site:PatternSite,page:Pick<Entry,'children'>,canAdmin:boolean,invalidate?:Invalidate):string[] {
  const library = synced(site)
  const edits = new Map<string,Block>()
  for (const root of linkedRoots(page)) {
    const source = library.get(root.syncId)?.children[0]
    if (source && signature(source)===signature(root)) continue
    if (!source || !canAdmin) {
      if (site.patterns || canAdmin) detachPattern(root)
    } else edits.set(root.syncId,root)
  }
  if (!edits.size) return []
  for (const [key,root] of edits) {
    indexChildren(root)
    const pattern = library.get(key)!
    pattern.children[0] = replica(root,pattern.children[0])
  }
  const updated = []
  for (const tree of [...site.pages,...(site.templates||[]),...(site.patterns||[])]) {
    for (const root of linkedRoots(tree)) {
      const source = edits.get(root.syncId)
      if (source && source!==root) {
        const original=library.get(root.syncId)!.children[0]
        replace(root,replica(original,root,root.syncId))
        invalidate?.(tree)
        if (tree===page) updated.push(root.id)
      }
    }
  }
  return updated
}

// An explicit edit of the library source may change defaults. Copies that
// still matched their previous default inherit it. Customized ones stay local.
export function updatePatternDesign(site:PatternSite,pattern:Pattern,newChild:Block,invalidate?:Invalidate) {
  if (pattern.kind!=='synced') return
  const previous=pattern.children[0], defaults=fieldBlocks(previous)
  const next=structuredClone(newChild)
  indexChildren(next)
  pattern.children[0]=replica(next,previous,undefined,defaults)
  for (const tree of [...site.pages,...(site.templates||[]),...(site.patterns||[])]) {
    for (const root of linkedRoots(tree)) if (root.syncId===pattern.id) {
      replace(root,replica(pattern.children[0],root,root.syncId,defaults))
      invalidate?.(tree)
    }
  }
}

function partTargets(site:PatternSite,page:Pick<Entry,'children'>) {
  return [...site.pages,...(site.templates||[])].filter(target=>
    target!==page && !target.trashedAt && !(target.type==='template' && target.slug==='query-card'))
}

export function sharePart(site:PatternSite,page:Pick<Entry,'children'>,root:Block,invalidate?:Invalidate):Pattern|undefined {
  const kind = part(root)
  if (!kind || !page.children.includes(root)) return
  const pattern = synced(site).get(root.syncId||'') || savePattern(site,root,kind==='header'?'Header':'Footer','synced')
  for (const target of partTargets(site,page)) {
    invalidate?.(target)
    const old = target.children.find(b=>part(b)===kind)
    if (old) replace(old,replica(pattern.children[0],old,pattern.id))
    else if (kind==='header') target.children.unshift(patternCopy(pattern,true))
    else target.children.push(patternCopy(pattern,true))
  }
  return pattern
}

function templateBlocks(site:Pick<Site,'pages'>,page:Pick<Entry,'children'>,template:PatternItem,canAdmin:boolean) {
  if (!template.make) return template.children.map(b=>canAdmin ? copy(b) : detachPattern(copy(b)))
  const blocks = template.make()
  for (const kind of ['header','footer']) {
    const edge = page.children.find(b=>part(b)===kind) || site.pages.find(p=>!p.slug)?.children.find(b=>part(b)===kind)
    if (edge) {
      const item = canAdmin ? copy(edge) : detachPattern(copy(edge))
      if (kind==='header') blocks.unshift(item)
      else blocks.push(item)
    }
  }
  return blocks
}
export function applyTemplate(site:PatternSite,page:Pick<Entry,'children'>,key:string|undefined,canAdmin:boolean) {
  const template=catalog(site).find(t=>t.kind==='template' && t.id===key)
  if (!template) return false
  page.children=templateBlocks(site,page,template,canAdmin)
  return true
}

export function templateSelect(site:Pick<Site,'patterns'>,selected?:string) {
  return '<label>'+esc(tr('Template'))+'<select name="template"><option value="">'+esc(tr('Default layout'))+'</option>'+
    catalog(site).filter(t=>t.kind==='template').map(t=>'<option value="'+esc(t.id)+'" '+(selected===t.id?'selected':'')+'>'+esc(t.name)+'</option>').join('')+'</select></label>'
}

function previewHTML(site:Site,page:Entry,plugins:Plugins,item:PatternItem) {
  const children = item.kind==='template' ? templateBlocks(site,page,item,true) : [patternCopy(item,true)]
  const demo = {...page,children}
  walkBlocks(demo,b=>{
    delete b.anchor
    if (b.type==='embed') b.hidden=true
  })
  return '<div class="pattern-window" inert aria-hidden="true"><div class="site pattern-scene">'+renderPage(site,demo,plugins,false,{fragment:true})+'</div></div>'
}

const button = (action:string,label:string,style='secondary')=>'<button type="button" class="'+style+'" data-pattern="'+action+'">'+label+'</button>'
const titleOf = (kind:string)=>kind==='template'?'Template':kind==='synced'?'Synced pattern':'Pattern'
const syncIcon = '<i class="icon" aria-hidden="true" style="--icon:url(/icons/link-2.svg);--sz:14px"></i>'

function dialog(title:string,body:string,buttons:string) {
  const el=document.createElement('dialog')
  el.className='pattern-dialog'
  el.setAttribute('aria-label',title)
  el.innerHTML='<div class="dialog-head"><strong>'+esc(title)+'</strong><button type="button" class="icon-btn" data-pattern="cancel" aria-label="Close"><i aria-hidden="true" class="icon" style="--icon:url(/icons/x.svg)"></i></button></div>'+
    body+'<div class="pattern-foot">'+buttons+'</div>'
  document.body.append(el)
  el.showModal()
  return new Promise<{action:string,name:string,linked?:boolean}|null>(resolve=>{
    el.onclose=()=>{el.remove();resolve(null)}
    function submit(action:string) {
      const name=el.querySelector<HTMLInputElement>('[name=patternName]')
      if (action!=='cancel' && name && !name.value.trim()) {
        name.setCustomValidity('Enter a name.')
        name.reportValidity()
        name.oninput=()=>name.setCustomValidity('')
        return
      }
      resolve({action,name:name?.value.trim()||'',linked:el.querySelector<HTMLInputElement>('[name=linked]')?.checked})
      el.close()
    }
    el.onclick=e=>{
      if(!(e.target instanceof Element)) return
      const action=e.target.closest<HTMLElement>('[data-pattern]')?.dataset.pattern
      if (action) submit(action)
    }
    el.onkeydown=e=>{if (e.key==='Enter' && e.target instanceof HTMLInputElement && e.target.name==='patternName') {e.preventDefault();submit('save')}}
  })
}
const confirmAction = async (title:string,text:string,action:string)=>(await dialog(title,'<p>'+text+'</p>',
  button('cancel','Cancel')+button('confirm',action,'primary')))?.action==='confirm'

function nameDialog(title:string,name:string,allowSync=false) {
  return dialog(title,'<label>Name<input name="patternName" autofocus maxlength="100" value="'+esc(name)+'"></label>'+
    (allowSync?'<label class="pattern-check"><input type="checkbox" name="linked">Sync all instances</label><p>Edits to a synced pattern update every linked copy in your draft.</p>':''),
    button('cancel','Cancel')+button('save','Save','primary'))
}

function fieldEditor(item:Block,field:string,canUpload:boolean,contentOnly:boolean) {
  if (contentOnly && field==='text' && isList(item)) return listContentFields(item,esc)
  const input=(key:keyof Block,title:string,b:Partial<Block>=item)=>'<label>'+title+'<input type="text" data-field="'+key+'" value="'+esc(b[key])+'" maxlength="'+(key==='url'?4096:30000)+'"></label>'
  if (field==='text') return '<textarea aria-label="Text" data-field="text" rows="3" maxlength="1048576">'+esc(item.text)+'</textarea>'
  if (field==='summary' || field==='citation') return input(field,fieldLabels[field])
  if (field==='link') return input('url','Destination')+'<label class="field-tab"><input type="checkbox" data-field="external" '+(item.external?'checked':'')+'>Open in new tab</label>'
  const thumb=(src:string|undefined,i:number)=>'<div class="line">'+
    (src && ['image','slides','gallery','illustration'].includes(field)?'<img alt="" src="'+esc(mediaURL(src))+'">':
      '<span class="truncate">'+esc(src?.split('/').at(-1) || 'No file')+'</span>')+
    (canUpload?'<button type="button" class="secondary" data-replace="'+i+'">'+(src?'Replace':'Choose')+'</button>':'')+'</div>'
  const description=(b:BlockItem)=>input('alt','Alternative text',b)+input('caption','Caption',b)
  if (field==='gallery' || field==='slides') {
    const rows=field==='gallery'?item.items:item.slides
    return (rows || []).map((b,i)=>'<div class="field-image" data-index="'+i+'">'+
      thumb(typeof b==='string'?b:b.src,i)+(typeof b==='string'?'':description(b))+'</div>').join('')+
      (canUpload && !contentOnly?'<button type="button" class="secondary" data-replace="'+(rows?.length || 0)+'">Add image</button>':'')
  }
  return thumb(item.src || item.source,0)+(['image','illustration'].includes(field)?description(item):
    field==='document'?input('fileLabel','Download label'):input('caption','Caption'))
}

// Work on a private copy until the dialog is applied. A nested media picker
// may change several fields, but the whole edit still has one undo step.
interface ContentEditor {
  pickMedia:(kind:MediaKind)=>Promise<MediaItem|null>
  designOwner:(b:Block)=>Block|undefined|null
}
interface PatternField {
  item:Block
  field:string
  name:string
  source:Block|null
}
function fieldsDialog({root,selected,pattern,manage,defaults,canUpload,pickMedia,designOwner}:ContentEditor & {
  root:Block,selected:Block,pattern?:Pattern|null,manage:boolean,defaults:boolean,canUpload:boolean
}) {
  const draft=structuredClone(root)
  const original=pattern && fieldBlocks(pattern.children[0])
  const rows:PatternField[]=[]
  for (const [key,item] of fieldBlocks(draft)) {
    const name=item.name || elements[item.type]?.[0] || item.type
    for (const field of patternFields(item)) {
      if (!manage && !item.syncFields?.includes(field)) continue
      const source=original?.get(key)
      rows.push({item,field,name,source:source?.syncFields?.includes(field)?source:null})
    }
  }
  const title=manage?'Manage fields':defaults?'Edit defaults':'Edit content'
  const el=document.createElement('dialog')
  el.setAttribute('aria-label',title)
  el.className='pattern-fields'
  function rowHTML({item,field,name,source}:PatternField,i:number) {
    const label=fieldLabels[field]
    if (manage) {
      const preview=item.text || item.alt || item.summary
      return '<label class="field-choice"><input type="checkbox" data-enable="'+i+'" '+(item.syncFields?.includes(field)?'checked':'')+'>'+
        '<span><strong>'+esc(name)+' · '+label+'</strong>'+(preview?'<small class="truncate">'+esc(preview.slice(0,100))+'</small>':'')+'</span></label>'
    }
    return '<div class="line-between"><strong>'+esc(name)+' · '+label+'</strong>'+
      (source?'<button type="button" data-reset aria-label="Reset '+esc(name)+' '+label+'">Reset</button>':'')+'</div>'+
      fieldEditor(item,field,canUpload,!!designOwner(item))
  }
  const help=manage?'Choose what can change in each copy. Unchecked fields and design settings stay shared.':
    defaults?'New copies and fields using the previous defaults will update. Customized values stay on their own copies.':
    'Changes here apply only to this copy.'+(original?' Reset restores the original pattern value.':'')
  el.innerHTML='<div class="dialog-head"><strong>'+title+'</strong><button type="button" class="icon-btn" data-pattern="cancel" aria-label="Close">×</button></div>'+
    '<p>'+help+'</p><div class="pattern-field-list">'+rows.map((row,i)=>'<div data-row="'+i+'" '+
      (row.item.id===selected.id?'data-current':'')+'>'+rowHTML(row,i)+'</div>').join('')+'</div>'+
    '<div class="pattern-foot">'+button('cancel','Cancel')+button('apply',manage?'Save fields':defaults?'Update defaults':'Apply changes','primary')+'</div>'
  document.body.append(el)
  el.showModal()
  el.querySelector('[data-current]')?.scrollIntoView({block:'nearest'})
  return new Promise<Block|null>(resolve=>{
    el.onclose=()=>{el.remove();resolve(null)}
    el.oninput=e=>{
      const input=e.target
      if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)) return
      const {item,field}=rows[Number(input.closest<HTMLElement>('[data-row]')!.dataset.row)]
      if (manage) {
        const keys=new Set(item.syncFields)
        if (input instanceof HTMLInputElement && input.checked) keys.add(field)
        else keys.delete(field)
        setPatternFields(item,[...keys])
        return
      }
      const key=input.dataset.field
      if (input.hasAttribute('data-list-row')) return updateListContent(item,Number(input.dataset.listRow),input.value)
      if(!key) return
      if (key==='text') updateText(item,input.value)
      else {
        const target=field==='gallery'?item.items![Number(input.closest<HTMLElement>('[data-index]')!.dataset.index)]:item
        Object.assign(target,{[key]:input instanceof HTMLInputElement && input.type==='checkbox'?input.checked:input.value})
      }
      if (key==='url') input.setCustomValidity(input.value && safeURL(input.value)==='#' && input.value!=='#'?'Use a page path, anchor or supported URL.':'')
    }
    el.onclick=async e=>{
      if(!(e.target instanceof Element)) return
      const control=e.target.closest('button')
      if (!control) return
      if (control.dataset.pattern==='cancel') return el.close()
      if (control.dataset.pattern==='apply') {
        for (const input of el.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('input,textarea')) if (!input.reportValidity()) return
        resolve(draft)
        return el.close()
      }
      const row=control.closest<HTMLElement>('[data-row]')!, i=Number(row.dataset.row)
      const {item,field,source}=rows[i]
      if (source && control.hasAttribute('data-reset')) copyField(source,item,field)
      else if (canUpload && control.hasAttribute('data-replace')) {
        const kind=field==='audio'||field==='video'||field==='document'?field:'image'
        const media=await pickMedia(kind)
        if (!media || !el.open) return
        const index=Number(control.dataset.replace)
        if (field==='slides') (item.slides ??= [])[index]=media.src
        else applyBlockMedia(item,media,index,()=>{})
      }
      row.innerHTML=rowHTML(rows[i],i)
      row.querySelector<HTMLElement>('[data-field],button[data-replace]')?.focus({preventScroll:true})
    }
  })
}

export function installPatterns({left,right,context,remember,changed,insert,select,toast,newPage,pickMedia,invalidate,designOwner}:ContentEditor & {
  left:HTMLElement
  right:HTMLElement
  context:()=>{site:Site,page:Entry,selected?:Block,canAdmin:boolean,canUpload:boolean,plugins:Plugins}
  remember:()=>void
  changed:()=>void
  insert:(item:Block,target?:Block,after?:boolean)=>void
  select:(item:Block,reveal?:boolean)=>void
  showPanel?:(name:string)=>void
  toast:(html:string)=>void
  newPage:(template:string)=>void
  invalidate:Invalidate
}) {
  let templatesOnly=false, search=''
  function cards() {
    const {site,page,canAdmin,plugins}=context()
    const query=search.toLowerCase().trim()
    const items=catalog(site).filter(item=>(item.kind==='template')===templatesOnly &&
      (item.name+' '+titleOf(item.kind)).toLowerCase().includes(query))
    return items.map(item=>'<div class="pattern-card">'+previewHTML(site,page,plugins,item)+
      '<button type="button" class="pattern-open" data-pattern="open:'+esc(item.id)+'" aria-label="Preview '+esc(item.name)+'">'+
      '<span class="truncate">'+esc(item.name)+'</span>'+(item.kind==='synced'?syncIcon:'')+'</button>'+
      '<div class="pattern-meta">'+(item.make?'Starter':item.kind==='synced'?(canAdmin?'Synced':'Local copy'):'Saved')+'</div></div>').join('') ||
      '<p class="sub">No matching '+(templatesOnly?'templates':'patterns')+'.</p>'
  }
  function panel() {
    const {page,selected,canAdmin}=context()
    const containsSlot=(b:Block):boolean=>layoutOnly.has(b.type)||!!b.children?.some(containsSlot)
    const save = templatesOnly ? page.type!=='template' && page.children.length && button('template','Save page as template') :
      selected && !containsSlot(selected) && button('save','Save selection')
    return '<div class="stack pattern-panel"><div class="segments">'+
      button('patterns','Patterns',templatesOnly?'':'active')+button('templates','Templates',templatesOnly?'active':'')+'</div>'+
      '<input type="search" aria-label="Search patterns and templates" data-pattern-search placeholder="Search '+(templatesOnly?'templates':'patterns')+'…" value="'+esc(search)+'">'+
      (canAdmin && save ? save : '')+(canAdmin?'<button class="secondary" data-action="go:templates?tab=patterns">'+esc(patternBrowserTitle())+' <span aria-hidden="true">↗</span></button>':'')+
      '<div class="pattern-results">'+cards()+'</div></div>'
  }
  function indicator(contentOnly=false) {
    const {site,page,selected,canAdmin}=context()
    if (!selected) return ''
    const root = owner(page,selected)
    const kind = page.children.includes(selected) && part(selected)
    let html = ''
    if (root) {
      const pattern=synced(site).get(root.syncId||'')
      const name = pattern?.name || 'Shared section'
      const blocks=[...fieldBlocks(root).values()]
      const editable=blocks.some(item=>item.syncFields?.length)
      const options=canAdmin && pattern && blocks.some(item=>patternFields(item).length)
      const note=editable?(canAdmin?'Custom fields stay on this copy. Other edits update all linked copies.':
        'Custom fields stay linked. Other edits detach this copy.'):(canAdmin?'Edits update all linked copies.':'Editing detaches this copy.')
      html = '<span class="line">'+syncIcon+'<strong class="truncate">'+esc(name)+'</strong></span>'+
        '<span>'+note+'</span>'+
        (selected.syncFields?.length?'<strong>Local · '+selected.syncFields.map(key=>fieldLabels[key]).join(', ')+'</strong>':'')+
        (editable?button('edit-content','Edit content','primary'):'')+
        (contentOnly?'':(options?button('fields','Manage fields'):'')+'<div class="pattern-links">'+
        (options && editable?button('defaults','Edit defaults','pattern-detach'):'')+button('detach','Detach this copy','pattern-detach')+'</div>')
    }
    if (kind && canAdmin && !contentOnly) html+=button('share','Share '+kind+' site-wide')
    return html ? '<div class="pattern-note">'+html+'</div>' : ''
  }
  function sync() {
    const {site,page,canAdmin,plugins}=context()
    const updates=syncPatterns(site,page,canAdmin,invalidate)
    if (!updates.length) return
    // Update siblings without replacing the active editable text or its selection.
    const canvas=document.getElementById('canvas')!
    const next=document.createElement('template')
    next.innerHTML=renderPage(site,page,plugins,true)
    for (const id of updates) {
      const selector='[data-id="'+id+'"]'
      const old=canvas.querySelector(selector), fresh=next.content.querySelector(selector)
      if (fresh) old?.replaceWith(fresh)
      else old?.remove()
    }
  }
  function refresh() {
    const results=left.querySelector('.pattern-results')
    if (results) results.innerHTML=cards()
  }
  async function act(command:string) {
    const {site,page,selected,canAdmin,plugins}=context()
    const [action,key]=command.split(':')
    const root=owner(page,selected)
    if (action==='patterns' || action==='templates') {
      templatesOnly=action==='templates'
      search=''
      left.querySelector('.pattern-panel')!.outerHTML=panel()
      return
    }
    if (action==='open') {
      const item=catalog(site).find(p=>p.id===key)
      if(!item) return
      const template=item.kind==='template'
      const linked=item.kind==='synced'
      const manage=canAdmin && !item.make
      const result=await dialog(item.name,
        '<div class="pattern-preview">'+previewHTML(site,page,plugins,item)+'</div>'+
        '<p>'+(template?'Apply to this entry or start a new page.':linked && canAdmin?'Linked edits affect all instances. Insert a copy for independent edits.':'This creates an independent copy in your layout.')+'</p>',
        (manage?button('rename','Rename','')+button('delete','Delete','danger')+
          (template?'':button('convert',linked?'Stop syncing':'Make synced','')):'')+
        '<span class="spacer"></span>'+
        (template ? button('new','New page')+button('apply','Apply template','primary') :
          (linked && canAdmin ? button('copy','Insert copy') : '')+button('insert',linked && canAdmin?'Insert synced':'Insert pattern','primary')))
      if (!result) return
      if (result.action==='new') return newPage(item.id)
      if (result.action==='apply') {
        if(page.type==='template') return toast('Use a starter layout when creating a page, or insert a pattern here.')
        if (!await confirmAction('Replace this layout?','The template will replace all blocks on “'+esc(page.title)+'”. Its title, URL and settings stay the same. Use Undo to recover the previous layout.','Replace layout')) return
        remember()
        applyTemplate(site,page,item.id,canAdmin)
        changed()
        select(page.children.find(b=>!part(b)) || page.children[0],true)
        return
      }
      if (result.action==='copy' || result.action==='insert') {
        const b=patternCopy(item,canAdmin && result.action==='insert')
        if (root && b.syncId) insert(b,root,true)
        else insert(b)
        return
      }
      if (!manage || item.make) return
      if (result.action==='rename') {
        const value=await nameDialog('Rename '+titleOf(item.kind).toLowerCase(),item.name)
        if (value?.action!=='save') return
        remember()
        item.name=value.name
      } else if (result.action==='delete') {
        if (!await confirmAction('Delete '+titleOf(item.kind).toLowerCase()+'?','“'+esc(item.name)+'” will be removed from the library. Existing blocks stay on their pages as independent copies.','Delete')) return
        remember()
        removePattern(site,item,invalidate)
      } else if (result.action==='convert') {
        if (!await confirmAction(linked?'Stop syncing?':'Make a synced pattern?',linked?
          'All current instances will become independent copies. The pattern will remain in the library.':
          'Future linked copies will update together. Previously inserted independent copies stay as they are.',linked?'Stop syncing':'Make synced')) return
        remember()
        if (linked) {
          removePattern(site,item,invalidate)
          item.kind='pattern'
          detachPattern(item.children[0])
          site.patterns!.push(item)
        } else {
          item.kind='synced'
          indexChildren(item.children[0])
        }
      } else return
      changed()
      return
    }
    if (action==='detach' && root) {
      remember()
      detachPattern(root)
      changed()
      return
    }
    if (['edit-content','fields','defaults'].includes(action) && root && selected) {
      const manage=action==='fields', defaults=action==='defaults'
      const pattern=synced(site).get(root.syncId||'')
      if ((manage || defaults) && (!canAdmin || !pattern)) return
      const target=defaults?pattern!.children[0]:root
      const draft=await fieldsDialog({root:target,selected,pattern:defaults?null:pattern,manage,defaults,pickMedia,designOwner,canUpload:context().canUpload})
      if (!draft || JSON.stringify(draft)===JSON.stringify(target)) return
      const next=fieldBlocks(draft), current=fieldBlocks(root)
      if (manage && [...current].some(([key,b])=>b.syncFields?.some(field=>!next.get(key)?.syncFields?.includes(field)))) {
        if (!await confirmAction('Share these values?','Fields you turned off will use this copy’s values everywhere. This replaces any custom values for those fields in other linked copies.','Share values')) return
      }
      if (context().page!==page || owner(page,selected)!==root) return toast('The pattern changed. Reopen it and try again.')
      remember()
      if (defaults && pattern) {
        updatePatternDesign(site,pattern,draft,invalidate)
        select(fieldBlocks(root).get(selected.syncKey ?? null) || root)
        changed()
        return toast('Pattern defaults updated')
      }
      for (const [key,b] of current) {
        const item=next.get(key)!
        if (manage) setPatternFields(b,item.syncFields || [])
        else for (const field of b.syncFields || []) copyField(item,b,field)
      }
      changed()
      toast(manage?'Pattern fields updated':'Content updated on this copy')
      return
    }
    if (!canAdmin) return
    if (action==='save' || action==='template') {
      const template=action==='template'
      if(!template && !selected) return
      const allowSync=!template && !root && !!selected && !linkedRoots({children:[selected]}).length
      const value=await nameDialog(template?'Save page as template':'Save selection',template?page.title:selected?.name || '',allowSync)
      if (value?.action!=='save') return
      remember()
      if(template) savePattern(site,page,value.name,'template')
      else if(selected) savePattern(site,selected,value.name,value.linked?'synced':'pattern')
      search=''
      changed()
      toast(template?'Template saved':'Pattern saved')
    } else if (action==='share' && selected) {
      const kind=part(selected)
      const count=partTargets(site,page).length
      if (!await confirmAction('Share this '+kind+'?', 'Add or replace the '+kind+' in '+count+' other '+(count===1?'layout':'layouts')+'. This includes entries and site templates except query cards. Later edits will update all linked copies. This changes the draft only.','Share '+kind)) return
      remember()
      sharePart(site,page,selected,invalidate)
      changed()
      toast('Shared '+kind+' across the site')
    }
  }
  new ResizeObserver(()=>{
    left.style.setProperty('--shot-scale',String(Math.max(.1,(left.clientWidth-30)/1000)))
  }).observe(left)
  left.addEventListener('input',e=>{
    if (e.target instanceof HTMLInputElement && e.target.hasAttribute('data-pattern-search')) {
      search=e.target.value
      refresh()
    }
  })
  for (const el of [left,right]) el.addEventListener('click',e=>{
    if(!(e.target instanceof Element)) return
      const action=e.target.closest<HTMLElement>('[data-pattern]')?.dataset.pattern
    if (action) act(action).catch((error:unknown)=>toast(esc(error instanceof Error?error.message:error)))
  })
  function open(id:string) {
    const {site,canAdmin}=context()
    if(canAdmin && site.patterns?.some(p=>p.id===id)) act('open:'+id).catch((error:unknown)=>toast(esc(error instanceof Error?error.message:error)))
  }
  return {panel,indicator,sync,open}
}
