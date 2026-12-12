import type {Block} from '../../types/blocks.ts'
import type {Site,Entry,Pattern} from '../../types/content.ts'
import type {EditorState,Commit} from '../../types/admin.ts'
import {escape as esc} from '../site/render.ts'
import {copy} from '../blocks/model.ts'
import {slugify,walkBlocks} from '../site/content.ts'
import {patternBrowserTitle,patternPart,savePattern,removePattern,validatePatterns} from './patterns.ts'
import {action,empty,flag,heading,icon,include,input,link,modal,option,select,required,errorMessage} from '../admin/manage-ui.ts'
import {api} from '../content/entry.ts'
import {observePreviews} from './template-preview.ts'
import {tr} from './pattern-browser-i18n.ts'

interface PatternRow {
  pattern:Pattern
  title:string
  part:string
  label:string
  example?:string
  uses:{type:string,title:string,position:number,href:string}[]
}
interface PortableBlock extends Omit<Block,'id'|'children'> {
  id?:string
  children?:PortableBlock[]
}
type PatternContent=Pick<Pattern,'name'|'kind'|'children'>
type TransferReport={matched:number,unmatched:number,removed?:number,malformedBlocks?:number,unsupportedBlocks:number}
const fold=(value:string)=>value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
const open=(id:string)=>'/admin?pattern='+encodeURIComponent(id)
const usesLabel=(count:number)=>tr(count===1?'{count} linked copy':'{count} linked copies',{count})

export function patternRows(site:Site) {
  const rows:PatternRow[]=(site.patterns || []).map(pattern=>{
    const part=pattern.kind==='template'?'':patternPart(pattern.children[0])
    const label=tr(part==='header'?'Header':part==='footer'?'Footer':pattern.kind==='template'?'Page template':'Pattern')
    return {pattern,part,label,title:pattern.name,uses:[]}
  })
  const linked=new Map(rows.filter(row=>row.pattern.kind==='synced').map(row=>[row.pattern.id,row]))
  if(!linked.size) return rows
  function visit(tree:Entry|Pattern,type:string,url:string) {
    const positions=new Map<string,number>()
    walkBlocks(tree,b=>{
      if(!b.syncId) return
      const row=linked.get(b.syncId)
      if(!row) return
      const position=(positions.get(b.syncId) || 0)+1
      positions.set(b.syncId,position)
      if(!row.example && 'type' in tree && tree.type!=='template') row.example=tree.id
      row.uses.push({type,title:'title' in tree?tree.title:tree.name,position,href:url+('kind' in tree?'':'&block='+encodeURIComponent(b.id))})
    })
  }
  for(const p of site.pages) if(!p.trashedAt) {
    const type=p.type==='page'?tr('Page'):p.type==='post'?tr('Post'):site.types?.find(t=>t.slug===p.type)?.singular || tr('Entry')
    visit(p,type,'/admin?page='+encodeURIComponent(p.id))
  }
  for(const t of site.templates || []) visit(t,tr('Site template'),'/admin?template='+encodeURIComponent(t.id))
  for(const item of site.patterns || []) if(item.kind==='template') visit(item,tr('Page template'),open(item.id))
  return rows
}

export function matchesPattern(row:PatternRow,query:string,filter:string) {
  if(filter!=='all' && filter!==row.part && filter!==row.pattern.kind &&
    !(filter==='unused' && row.pattern.kind==='synced' && !row.uses.length)) return false
  const words=fold(query).trim()
  if(!words) return true
  const text=fold([row.title,row.label,...row.uses.map(use=>use.title)].join(' '))
  return words.split(/\s+/).every(word=>text.includes(word))
}

// A portable item carries one design. References to another library, menu or
// query card must never resolve against matching IDs on the destination site.
function cleanPattern({kind,name,children}:PatternContent) {
  const data={format:'plinth-pattern',version:1,kind,name,children:structuredClone(children)}
  walkBlocks(data,b=>{
    delete b.syncKey
    delete b.syncId
    if(kind!=='synced') delete b.syncFields
    if(b.menuId!=='local') delete b.menuId
    delete b.cardId
  })
  return data
}

export function portablePattern(pattern:PatternContent):{format:string,version:number,kind:Pattern['kind'],name:string,children:PortableBlock[]} {
  const data=cleanPattern(pattern)
  walkBlocks(data,(block:PortableBlock)=>{delete block.id})
  return data
}

export function importPattern(site:Site,text:string) {
  function check(ok:unknown):asserts ok {if(!ok) throw Error(tr('Choose a valid Plinth pattern JSON file.'))}
  let data:unknown
  try {
    data=JSON.parse(text,(key,value:unknown)=>{
      check(!['__proto__','constructor','prototype'].includes(key))
      return value
    })
  } catch {check(false)}
  const record=(v:unknown):v is Record<string,unknown>=>!!v && typeof v==='object' && !Array.isArray(v)
  check(record(data) && data.format==='plinth-pattern' && data.version===1)
  check(typeof data.name==='string' && Array.isArray(data.children))
  check(data.kind==='pattern'||data.kind==='synced'||data.kind==='template')
  function shape(node:unknown,depth:number):asserts node is Block {
    check(record(node) && depth<32 && typeof node.type==='string' && node.type)
    node.id=''
    if(node.children!==undefined) {
      check(Array.isArray(node.children))
      for(const child of node.children) shape(child,depth+1)
    }
  }
  const children:Block[]=data.children.map((child:unknown)=>{shape(child,1);return child})
  const item={id:'import',name:data.name,kind:data.kind,children} satisfies Pattern
  validatePatterns({pages:[],patterns:[item]},()=>{},check)
  return addPattern(site,item)
}

function addPattern(site:Site,data:PatternContent) {
  const item=cleanPattern(data)
  const next=structuredClone(site)
  const names=new Set((next.patterns || []).map(p=>p.name))
  let name=item.name.trim()
  for(let i=2;names.has(name);i++) {
    const suffix=' '+i
    name=item.name.trim().slice(0,100-suffix.length)+suffix
  }
  if(item.kind==='template') savePattern(next,item,name,item.kind)
  else savePattern(next,item.children[0],name,item.kind)
  return next
}

function download(pattern:Pattern,wordpress?:object) {
  const a=document.createElement('a')
  a.download=(slugify(pattern.name).slice(0,60) || pattern.id)+(wordpress?'.wp.json':'.pattern.json')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(wordpress || portablePattern(pattern),null,wordpress?2:0)],{type:'application/json'}))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}

function reportText(report:TransferReport) {
  const omitted=report.unsupportedBlocks+(report.malformedBlocks || 0)+(report.removed || 0)
  return tr('Media links included · {matched} · Unmatched or excluded · {unmatched}',{matched:report.matched,unmatched:report.unmatched})+
    (omitted?' · '+tr('Unsupported or removed elements and settings · {count}',{count:omitted}):'')
}

function importDialog(current:EditorState,save:(site:Site)=>Promise<void>) {
  let next:Site,stop:(()=>void)|undefined
  const el=modal(tr('Import pattern'),'<label>'+esc(tr('Plinth or WordPress pattern JSON file'))+
    '<input type="file" name="file" accept=".json,application/json" required></label>'+
    '<p>'+esc(tr('Adds a new library item. Existing designs stay unchanged. Media files stay on the original site.'))+'</p>'+
    '<div class="pattern-review" role="status"></div>',tr('Import pattern'),()=>save(next))
  const file=required<HTMLInputElement>(el,'[name=file]'),review=required(el,'.pattern-review')
  const confirm=required<HTMLButtonElement>(el,'footer .primary'),alert=required(el,'[role=alert]')
  confirm.disabled=true
  el.addEventListener('close',()=>stop?.())
  file.onchange=async()=>{
    stop?.()
    confirm.disabled=true
    alert.textContent=''
    review.replaceChildren()
    const selected=file.files?.[0]
    if(!selected) return
    const active=()=>el.open && selected===file.files?.[0]
    try {
      if(!selected.size || selected.size>32*1024*1024) throw Error(tr('Choose a pattern file up to 32 MiB.'))
      review.textContent=tr('Checking pattern…')
      const text=await selected.text()
      if(!active()) return
      let data:unknown
      try {data=JSON.parse(text)} catch {throw Error(tr('Choose a valid pattern JSON file.'))}
      const wordpress=!!data && typeof data==='object' && '__file' in data && data.__file==='wp_block'?data:null
      if(wordpress && selected.size>8*1024*1024) throw Error(tr('Choose a WordPress pattern file up to 8 MiB.'))
      const result=wordpress?await api<{pattern:PatternContent,report:TransferReport}>('transfer/pattern-preview',wordpress):null
      if(!active()) return
      next=result?addPattern(current.site,result.pattern):importPattern(current.site,text)
      const pattern=next.patterns!.at(-1)!
      review.innerHTML='<strong>'+esc(pattern.name)+'</strong><p>'+esc(tr(pattern.kind==='synced'?'Synced':pattern.kind==='template'?'Page template':'Independent'))+'</p>'
      if(result) {
        review.innerHTML+='<div class="layout-thumb" inert aria-hidden="true" data-preview="0"></div><p>'+esc(reportText(result.report))+
          '</p><p>'+esc(tr('External media can become links. References to other WordPress patterns are omitted. Review the layout before publishing.'))+'</p>'
        stop=observePreviews(review,current,[{pattern,title:pattern.name}])
      }
      confirm.disabled=false
    } catch(error) {
      if(!active()) return
      review.replaceChildren()
      alert.textContent=tr(errorMessage(error))
    }
  }
}

function exportDialog(pattern:Pattern,version:number) {
  let wordpress:object|undefined,revision=0
  const el=modal(tr('Export {title}',{title:pattern.name}),select('format',tr('Format'),'plinth',
    [['plinth','Plinth JSON'],['wordpress','WordPress JSON']])+
    '<div class="pattern-review" hidden>'+flag('media',tr('Include links to local media'),false)+
    '<p>'+esc(tr('Exports a single pattern. Shared parts become groups. Dynamic blocks, HTML, field overrides and theme styles may be lost. Links can reveal your site address.'))+'</p>'+
    '<p role="status"></p></div>',tr('Download'),()=>download(pattern,wordpress))
  const review=required(el,'.pattern-review'),status=required(review,'[role=status]')
  const confirm=required<HTMLButtonElement>(el,'footer .primary'),alert=required(el,'[role=alert]')
  el.onchange=async()=>{
    const run=++revision
    alert.textContent=''
    wordpress=undefined
    review.hidden=required<HTMLSelectElement>(el,'[name=format]').value!=='wordpress'
    confirm.disabled=!review.hidden
    if(review.hidden) return
    status.textContent=tr('Checking pattern…')
    const media=required<HTMLInputElement>(el,'[name=media]').checked?'1':'0'
    try {
      const result=await api<{pattern:object,report:TransferReport}>('transfer/pattern?id='+encodeURIComponent(pattern.id)+'&version='+version+'&media='+media)
      if(run!==revision) return
      wordpress=result.pattern
      status.textContent=reportText(result.report)
      confirm.disabled=false
    } catch(error) {
      if(run!==revision) return
      status.textContent=''
      alert.textContent=tr(errorMessage(error))
    }
  }
}

function card({pattern,title,label,uses}:PatternRow,i:number) {
  const id=pattern.id,synced=pattern.kind==='synced'
  const status=synced?tr('Synced'):tr('Independent')
  const summary=synced?uses.length?action('uses:'+id,usesLabel(uses.length),'link-2','flat'):
    '<small>'+esc(tr('No linked copies'))+'</small>':link(open(id),tr('Open builder'),'arrow-up-right','flat')
  return '<article class="m-card layout-card" aria-labelledby="pattern-name-'+i+'"><div class="layout-main">'+
    '<div class="layout-thumb" inert aria-hidden="true" data-preview="'+i+'"></div>'+
    '<div class="layout-info"><div class="layout-title"><h3 id="pattern-name-'+i+'"><a class="layout-open" href="'+open(id)+
    '" aria-label="'+esc(tr('Open {title} in the builder',{title}))+'">'+esc(title)+icon('arrow-up-right',14)+'</a></h3>'+
    '<span class="layout-state'+(synced?' is-linked':'')+'">'+esc(status)+'</span></div><small>'+esc(label)+'</small></div></div>'+
    '<div class="m-row pattern-actions">'+summary+
    action('rename-pattern:'+id,tr('Rename {title}',{title}),'pencil','icon-only flat')+
    action('duplicate-pattern:'+id,tr('Duplicate {title}',{title}),'copy','icon-only flat')+
    action('export-pattern:'+id,tr('Export {title}',{title}),'download','icon-only flat')+
    action('delete-pattern:'+id,tr('Delete {title}',{title}),'trash-2','icon-only flat red')+'</div></article>'
}

function usageDialog({title,pattern,uses}:PatternRow) {
  const search=uses.length>5?input('search',tr('Search linked copies'),'','type="search"'):''
  const el=modal(title,'<p>'+esc(tr('Choose a linked copy to edit. Shared changes apply to every linked copy in the draft.'))+'</p>'+
    search+'<div class="pattern-uses"></div>',tr('Open builder'),()=>location.assign(open(pattern.id)))
  const list=required(el,'.pattern-uses')
  function show(query:string) {
    list.innerHTML=uses.filter(use=>fold(use.title+' '+use.type).includes(fold(query.trim()))).map(use=>
      '<a href="'+esc(use.href)+'"><span>'+esc(use.title)+(use.position>1?' · '+use.position:'')+'</span><small>'+esc(use.type)+'</small>'+
      icon('arrow-up-right',15)+'</a>').join('') || '<p role="status">'+esc(tr('No matches found.'))+'</p>'
  }
  show('')
  if(search) {
    const input=required<HTMLInputElement>(el,'[name=search]')
    input.oninput=()=>show(input.value)
  }
}

let stopPreviews:(()=>void)|undefined,query='',filter='all'
export function patternBrowser(root:HTMLElement,current:EditorState,commit:Commit) {
  include('pattern-browser')
  stopPreviews?.()
  const {site}=current
  const rows=patternRows(site)
  const filters=[['all','All patterns'],['synced','Synced'],['pattern','Independent patterns'],['header','Headers'],['footer','Footers'],['template','Page templates'],['unused','No linked copies']]
  document.title=patternBrowserTitle()+' — Plinth'
  root.innerHTML=heading(patternBrowserTitle(),link('/admin/templates',tr('Site templates'),'layout-template')+
    action('import-pattern',tr('Import pattern'),'upload','primary'))+
    '<p class="template-intro">'+esc(tr('Open a design in the builder or choose a linked copy to edit it in place. Independent copies are not tracked.'))+'</p>'+
    (rows.length?'<div class="layout-browser pattern-browser"><div class="m-toolbar layout-toolbar"><label class="m-search">'+icon('search')+
    '<input type="search" aria-label="'+esc(tr('Search patterns and locations'))+'" placeholder="'+esc(tr('Search patterns and locations'))+'" value="'+esc(query)+'"></label>'+
    '<span role="status"></span><select aria-label="'+esc(tr('Filter patterns'))+'">'+filters.map(([key,label])=>option(key,tr(label),filter)).join('')+'</select></div>'+
    '<div class="layout-collection">'+rows.map(card).join('')+'</div>'+
    empty(tr('No matching patterns'),tr('Try another name or location.'),action('clear-patterns',tr('Clear filters'),'x'),'search')+'</div>':
    empty(tr('Save your first pattern'),tr('In the builder, select a section and choose Patterns → Save selection. Turn on syncing to link future copies.'),
      link('/admin',tr('Open builder'),'pencil','primary'),'blocks'))
  const browser=root.querySelector<HTMLElement>('.pattern-browser')
  const search=browser?.querySelector('input'),select=browser?.querySelector('select')
  function apply() {
    if(!browser || !search || !select) return
    query=search.value
    filter=select.value
    let count=0
    browser.querySelectorAll<HTMLElement>('.layout-card').forEach((el,i)=>{
      el.hidden=!matchesPattern(rows[i],query,filter)
      if(!el.hidden) count++
    })
    required(browser,'.m-empty').hidden=!!count
    required(browser,'[role=status]').textContent=tr(count===1?'{count} result':'{count} results',{count})
  }
  if(browser && search && select) {
    search.oninput=select.onchange=apply
    apply()
    stopPreviews=observePreviews(browser,current,rows)
  }
  root.onclick=e=>{
    if(!(e.target instanceof Element)) return
    const [command,id]=e.target.closest<HTMLElement>('[data-do]')?.dataset.do?.split(':') || []
    if(!command) return
    if(command==='clear-patterns' && search && select) {
      search.value=''
      select.value='all'
      apply()
      return search.focus()
    }
    if(command==='import-pattern') {
      return importDialog(current,async next=>{
        query=''
        filter='all'
        await commit(next,{message:tr('Pattern imported')})
      })
    }
    const row=rows.find(({pattern})=>pattern.id===id)
    if(!row) return
    const {pattern,title,uses}=row
    if(command==='uses') return usageDialog(row)
    if(command==='export-pattern') return exportDialog(pattern,current.version)
    if(command==='delete-pattern') {
      return modal(tr('Delete {title}?',{title}),'<p>'+esc(tr('This removes the library item. Existing blocks keep their content and become independent.'))+'</p>'+
        (uses.length?'<p>'+esc(usesLabel(uses.length))+'</p>':''),tr('Delete'),async()=>{
        const next=structuredClone(site)
        removePattern(next,pattern)
        await commit(next,{message:tr('Library item deleted')})
      },{danger:true})
    }
    if(command!=='rename-pattern' && command!=='duplicate-pattern') return
    const duplicate=command==='duplicate-pattern'
    modal(tr(duplicate?'Duplicate {title}':'Rename {title}',{title}),
      input('name',tr('Pattern name'),duplicate?tr('{title} copy',{title}).slice(0,100):title,'required maxlength="100"')+
      (duplicate && pattern.kind==='synced'?'<p>'+esc(tr('The duplicate starts a new group of linked copies.'))+'</p>':''),
      tr(duplicate?'Duplicate':'Save'),async({name})=>{
        if(!name.trim()) throw Error(tr('Choose a pattern name.'))
        const next=structuredClone(site)
        const item=duplicate?copy(pattern):next.patterns!.find(p=>p.id===id)!
        item.name=name.trim()
        if(duplicate) next.patterns!.push(item)
        await commit(next,{message:tr(duplicate?'Library item duplicated':'Library item renamed')})
      })
  }
}
