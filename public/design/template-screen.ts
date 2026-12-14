import type {Template,Site} from '../../types/content.ts'
import type {EditorState,Commit} from '../../types/admin.ts'
import {escape as esc} from '../site/render.ts'
import {icon,heading,action,input,option,select,empty,modal,notify,include,link,required} from '../admin/manage-ui.ts'
import {patternBrowserTitle} from './patterns.ts'
import {copy} from '../blocks/model.ts'
import {newLayout,layoutFor,missingSlot,isSingle} from './layouts.ts'
import {observePreviews,type TemplatePreview} from './template-preview.ts'
import {tr,templateChoices} from './template-i18n.ts'

interface TemplateRow extends TemplatePreview {scope:string,detail:string,issue?:string}
const open=(id:string)=>'/admin?template='+encodeURIComponent(id)
const fold=(value:string)=>value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
const issueFor=(item:Template)=>missingSlot(item)?tr(isSingle(item.slug)?'Use exactly one visible Entry content block.':'Use exactly one visible Query results block.'):''
let query='',status='all',view='grid',stopPreviews:(()=>void)|undefined

export function templateRows(site:Site,choices=templateChoices(site)) {
  const list=site.templates||[]
  const locations=new Map(choices.map(([slug,name])=>[slug,name]))
  const used=new Map<string,{count:number,example:string}>()
  for(const page of site.pages) {
    if(page.trashedAt) continue
    const id=layoutFor(site,page)?.id
    if(!id) continue
    const info=used.get(id) || {count:0,example:page.id}
    info.count++
    used.set(id,info)
  }
  const rows:TemplateRow[]=list.map(item=>{
    const {id,title,slug}=item
    const scope=locations.get(slug)||slug
    const {count=0,example}=used.get(id)||{}
    const detail=scope+(isSingle(slug)?' · '+tr(count===1?'{count} entry':'{count} entries',{count}):'')
    return {item,title,slug,scope,example,detail,issue:issueFor(item)}
  })
  for(const [slug,title,detail] of choices) {
    if(!['query-card','custom'].includes(slug) && list.some(item=>item.slug===slug)) continue
    rows.push({slug,title,detail,scope:title})
  }
  return rows
}

export function matchesTemplate(row:TemplateRow,query:string,status:string) {
  if(status==='issues' && !row.issue) return false
  if(status==='available' && row.item || status==='saved' && !row.item) return false
  if(status==='active' && !row.item?.enabled || status==='inactive' && row.item?.enabled!==false) return false
  const text=fold(row.title+' '+row.scope+' '+row.slug.replaceAll('-',' '))
  return fold(query).trim().split(/\s+/).every(word=>text.includes(word))
}

function card({item,slug,title,detail,issue}:TemplateRow,i:number) {
  const label='layout-name-'+i
  const thumb='<div class="layout-thumb" inert aria-hidden="true" data-preview="'+i+'"></div>'
  const detailText='<small>'+esc(detail)+'</small>'
  const start='<article class="m-card layout-card" aria-labelledby="'+label+'"><div class="layout-main">'+thumb+'<div class="layout-info">'
  if(!item) return start+'<h3 id="'+label+'">'+esc(title)+'</h3>'+detailText+
    '<button type="button" class="layout-open layout-create" aria-label="'+esc(tr('Create template for {name}',{name:title}))+
    '" data-do="add-layout:'+esc(slug)+'">'+esc(tr('Create template'))+icon('arrow-up-right',15)+'</button></div></div></article>'
  const {id,enabled}=item
  const state=enabled?'Active':'Inactive'
  return start+'<div class="layout-title"><h3 id="'+label+'"><a class="layout-open" href="'+open(id)+'" title="'+esc(tr('Edit design'))+
    '" aria-label="'+esc(tr('Edit design for {title}',{title}))+'">'+esc(title)+icon('pencil',14)+'</a></h3>'+
    '<span class="layout-state'+(enabled?' is-active':'')+'">'+esc(tr(state))+'</span></div>'+detailText+
    (issue?'<small class="layout-error">'+icon('circle-alert',15)+esc(issue)+'</small>':'')+'</div></div>'+
    '<div class="m-row layout-actions">'+
    action('toggle-layout:'+id,tr(enabled?'Deactivate':'Activate'),enabled?'toggle-right':'toggle-left','flat')+
    action('edit-layout:'+id,tr('Settings for {title}',{title}),'settings-2','icon-only flat')+
    action('copy-layout:'+id,tr('Duplicate {title}',{title}),'copy','icon-only flat')+
    action('delete-layout:'+id,tr('Delete {title}',{title}),'trash-2','icon-only flat red')+'</div></article>'
}

export function templatesScreen(root:HTMLElement,current:EditorState,commit:Commit) {
  include('settings')
  include('template-screen')
  stopPreviews?.()
  if(new URLSearchParams(location.search).get('tab')==='patterns') {
    return import('./pattern-browser.ts').then(({patternBrowser})=>patternBrowser(root,current,commit))
  }
  const {site}=current
  const choices=templateChoices(site)
  const rows=templateRows(site,choices)
  const available=rows.filter(row=>!row.item).map(row=>[row.slug,row.title])
  const filters=[['all','All statuses'],['saved','Your templates'],['active','Active'],['inactive','Inactive'],['issues','Needs attention'],['available','Available layouts']]
  const key='plinth:template-view:'+(current.user?.id || 'local')
  try {view=sessionStorage.getItem(key)==='list'?'list':'grid'} catch {}
  const section=(name:string,items:string[])=>items.length?'<section class="layout-section"><h2 class="template-section">'+esc(tr(name))+'</h2>'+
    '<div class="layout-collection">'+items.join('')+'</div></section>':''
  const cards=rows.map(card)
  const count=cards.length-available.length
  root.innerHTML=heading(tr('Site templates'),link('/admin/templates?tab=patterns',patternBrowserTitle(),'blocks')+action('add-layout',tr('New template'),'plus','primary'))+
    '<p class="template-intro">'+esc(tr('Design a layout once for many entries. Publish the site to make changes live.'))+'</p>'+
    '<div class="layout-browser"><div class="m-toolbar layout-toolbar"><label class="m-search">'+icon('search')+
    '<input type="search" aria-label="'+esc(tr('Search templates'))+'" placeholder="'+esc(tr('Search templates'))+'" value="'+esc(query)+'"></label>'+
    '<span role="status"></span><select aria-label="'+esc(tr('Filter by status'))+'">'+filters.map(([id,name])=>option(id,tr(name),status)).join('')+'</select>'+
    '<div class="layout-switch" role="group" aria-label="'+esc(tr('Template view'))+'">'+
    action('templates-view:grid',tr('Grid view'),'layout-grid','icon-only flat')+action('templates-view:list',tr('List view'),'list','icon-only flat')+'</div></div>'+
    section('Your templates',cards.slice(0,count))+section('Available layouts',cards.slice(count))+
    empty(tr('No templates found'),tr('Try a different name or status.'),action('clear-templates',tr('Clear filters'),'x'),'search')+'</div>'
  const browser=required(root,'.layout-browser')
  const search=required<HTMLInputElement>(browser,'input'),filter=required<HTMLSelectElement>(browser,'select')
  const all=browser.querySelectorAll<HTMLElement>('.layout-card')
  function applyFilters() {
    query=search.value
    status=filter.value
    let count=0
    all.forEach((el,i)=>{
      el.hidden=!matchesTemplate(rows[i],query,status)
      if(!el.hidden) count++
    })
    for(const group of browser.querySelectorAll<HTMLElement>('.layout-section')) group.hidden=!group.querySelector('.layout-card:not([hidden])')
    required(browser,'.m-empty').hidden=!!count
    required(browser,'[role=status]').textContent=tr(count===1?'{count} result':'{count} results',{count})
  }
  function showView() {
    stopPreviews?.()
    browser.dataset.view=view
    for(const el of browser.querySelectorAll<HTMLElement>('.layout-switch button')) el.setAttribute('aria-pressed',String(el.dataset.do==='templates-view:'+view))
    stopPreviews=view==='grid'?observePreviews(browser,current,rows):undefined
    if(view==='list') for(const el of browser.querySelectorAll<HTMLElement>('[data-preview]')) el.replaceChildren()
  }
  search.oninput=filter.onchange=applyFilters
  applyFilters()
  showView()
  root.onclick=async e=>{
    if(!(e.target instanceof Element)) return
    const [cmd,id]=e.target.closest<HTMLElement>('[data-do]')?.dataset.do?.split(':')||[]
    if(!cmd) return
    if(cmd==='templates-view') {
      if(view===id) return
      view=id
      try {sessionStorage.setItem(key,view)} catch {}
      return showView()
    }
    if(cmd==='clear-templates') {
      search.value=''
      filter.value='all'
      applyFilters()
      return search.focus()
    }
    const next=structuredClone(site)
    next.templates??=[]
    const found=next.templates.find(t=>t.id===id)
    try {
      if(cmd==='toggle-layout' && found) {
        found.enabled=!found.enabled
        if(found.enabled && missingSlot(found)) throw Error(issueFor(found))
        await commit(next,{message:tr(found.enabled?'Template activated in draft':'Template deactivated in draft')})
        const target=root.querySelector<HTMLElement>('[data-do="toggle-layout:'+id+'"]')
        ;(target?.closest('[hidden]')?root.querySelector<HTMLSelectElement>('.layout-toolbar select'):target)?.focus()
      } else if(cmd==='delete-layout' && found) {
        const visible=()=>[...root.querySelectorAll<HTMLElement>('.layout-card:not([hidden]) .layout-open')]
        const index=visible().findIndex(link=>link.getAttribute('href')===open(id))
        const dialog=modal(tr('Delete {title}?',{title:found.title}),'<p>'+esc(tr('Entries keep their content and use the next available layout. Publish the site to update live pages.'))+'</p>',tr('Delete'),async()=>{
          next.templates=next.templates!.filter(t=>t!==found)
          for(const p of next.pages) if(p.layoutId===id) delete p.layoutId
          await commit(next,{message:tr('Template removed from draft')})
          dialog.addEventListener('close',()=>{
            const links=visible()
            const target=links[index] || links.at(-1) || required(root,'.layout-toolbar input')
            target.focus()
          },{once:true})
        },{danger:true})
      } else if(['add-layout','edit-layout','copy-layout'].includes(cmd)) {
        const duplicate=cmd==='copy-layout' && !!found
        const edit=cmd==='edit-layout' && !!found
        const title=tr(edit?'Template settings':duplicate?'Duplicate template':'New template')
        const enabled=available.filter(([slug])=>!duplicate || (found.slug==='query-card'?slug==='query-card':
          !['not-found','query-card'].includes(slug) && isSingle(slug)===isSingle(found.slug)))
        if(!enabled.length) throw Error(tr('There are no other compatible layout locations.'))
        const selected=edit?found.slug:id && !duplicate?id:enabled[0][0]
        const defaultName=duplicate?tr('{title} copy',{title:found.title}):edit?found.title:choices.find(([slug])=>slug===selected)?.[1]
        const el=modal(title,(edit?'':select('scope',tr('Use for'),selected,enabled))+
          input('name',tr('Template name'),defaultName,'required maxlength="120"')+
          '<p>'+esc(tr('Entry content stays separate from its template. Header and footer blocks are copied from your home page unless they already belong to a synced section.'))+'</p>',
        tr(edit?'Save':'Open editor'),async values=>{
          const name=values.name.trim()
          if(!name) throw Error(tr('Choose a template name.'))
          if(edit) {
            found.title=name
            await commit(next,{message:tr('Template saved')})
          } else {
            const item=duplicate?{...copy(found),slug:values.scope,title:name}:newLayout(site,values.scope,name)
            next.templates!.push(item)
            await commit(next,{stay:false,message:''})
            location.assign(open(item.id))
          }
        })
        if(!edit && !duplicate) {
          const scope=required<HTMLSelectElement>(el,'[name=scope]'),name=required<HTMLInputElement>(el,'[name=name]')
          scope.onchange=()=>{name.value=choices.find(([slug])=>slug===scope.value)![1]}
        }
      }
    } catch(err) {notify(err,true)}
  }
}
