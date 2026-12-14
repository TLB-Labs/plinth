import type {Site,Menu,MenuItem} from '../../types/content.ts'
import {mt} from './menu-i18n.ts'
import {translate} from '../site/i18n.ts'
import {menuDepth,validRel} from './menu-model.ts'
import {escape as esc,safeURL} from '../site/render.ts'
import {isPublic,permalink,status} from '../site/content.ts'
import {termBase} from './taxonomies.ts'
import {id} from '../blocks/model.ts'
import {input,flag,select,modal,action,icon,notify,required} from '../admin/manage-ui.ts'

export {mt}

// Index each branch as a half-open slice. A move keeps all descendants in that slice.
type Row={item:MenuItem,index:number,depth:number,end:number,parent:number,previous?:number,next?:number,height:number}
export function outline(items:MenuItem[]) {
  const rows:Row[]=[], stack:Row[]=[]
  items.forEach((item,index)=>{
    const depth=menuDepth(item,index), previous=stack[depth]
    stack.length=depth
    const row={item,index,depth,end:index+1,parent:stack.at(-1)?.index ?? -1,previous:previous?.index,height:0}
    if(previous) previous.next=index
    for(const ancestor of stack) {
      ancestor.end=index+1
      ancestor.height=Math.max(ancestor.height,depth-ancestor.depth)
    }
    rows.push(row)
    stack.push(row)
  })
  return rows
}

export function destination(rows:Row[],index:number,action:string,target?:number) {
  const row=rows[index]
  if(!row) return
  if(action==='up') {action='before';target=row.previous}
  if(action==='down') {action='after';target=row.next}
  if(action==='indent') {action='inside';target=row.previous}
  if(action==='outdent') {action='after';target=row.parent}
  if(target===undefined) return
  const parent=rows[target]
  if(action==='inside' && target===-1) return {at:rows.length,depth:0}
  if(!parent || (target>=index && target<row.end)) return
  const at=action==='before'?target:parent.end
  const depth=parent.depth+Number(action==='inside')
  if(depth+row.height>5 || ((at===index || at===row.end) && depth===row.depth)) return
  return {at,depth}
}

function copyAt(row:Row,delta=0) {
  const {nested,...item}=row.item
  return {...item,depth:row.depth+delta}
}

export function moveBranch(rows:Row[],index:number,action:string,target?:number) {
  const dest=destination(rows,index,action,target)
  if(!dest) return
  const row=rows[index], result=rows.map(item=>copyAt(item))
  const branch=result.splice(index,row.end-index)
  for(const item of branch) item.depth+=dest.depth-row.depth
  const at=dest.at>index?dest.at-branch.length:dest.at
  result.splice(at,0,...branch)
  return result
}

export function removeLink(rows:Row[],index:number) {
  const row=rows[index]
  return rows.filter(item=>item!==row).map(item=>copyAt(item,item.index>index && item.index<row.end?-1:0))
}

function choices(site:Site,kind:string):{text:string,label:string,url:string,entryId?:string}[] {
  if(kind==='entry') return site.pages.filter(p=>!p.trashedAt).map(p=>({
    text:p.title,url:permalink(site,p),entryId:p.id,label:p.title+' · '+permalink(site,p)+(isPublic(p)?'':' · '+mt(status(p)))
  }))
  if(kind==='archive') {
    const groups=[{slug:'categories',name:mt('Category'),terms:site.categories},{slug:'tags',name:mt('Tag'),terms:site.tags},...(site.taxonomies || [])]
    return [...groups.flatMap(g=>(g.terms || []).map(t=>({text:t.name,label:g.name+' · '+t.name,url:termBase(g.slug)+t.slug}))),
      ...(site.types || []).map(t=>({text:t.name,label:mt('Content type')+' · '+t.name,url:'/type/'+t.slug}))]
  }
  return []
}

export function editLink(site:Site,menu:Menu,index:number|undefined,kind:string,draw:(id:string)=>void) {
  const rows=outline(menu.items), row=index===undefined?undefined:rows[index]
  const item:Partial<MenuItem>=row?.item || (kind==='search'?{text:translate(site,'Search'),url:'/search'}:{})
  const sources=choices(site,kind)
  if(!sources.length && ['entry','archive'].includes(kind)) return notify(mt('Create an entry or archive before adding it to this menu.'),true)
  const parents=rows.filter(r=>(!row || r.index<row.index || r.index>=row.end) && r.depth+1+(row?.height || 0)<6)
  const sourceField=sources.length?select('source',kind==='entry'?mt('Page, post or other entry'):mt('Archive'),'0',sources.map((s,i)=>[String(i),s.label])):''
  const body=sourceField+input('text',mt('Link label'),item.text || sources[0]?.text,'required maxlength="150"')+
    (sources.length?'':input('url',mt('Destination'),item.url,'required maxlength="4096" placeholder="'+esc(mt('/archive or https://…'))+'"'))+
    (item.entryId?flag('follow',mt('Follow this entry when its URL or visibility changes'),true):'')+
    select('parent',mt('Parent link'),String(row?.parent ?? -1),[['-1',mt('Top level')],...parents.map(r=>[String(r.index),'— '.repeat(r.depth)+r.item.text])])+
    flag('external',mt('Open in a new tab'),item.external)+
    '<details class="nav-extra"><summary>'+esc(mt('Link options'))+'</summary><div class="m-fields">'+
    input('description',mt('Visible description'),item.description,'maxlength="300"')+
    input('title',mt('Title attribute'),item.title,'maxlength="300"')+
    input('rel',mt('Link relationship'),item.rel,'maxlength="150" placeholder="nofollow sponsored"')+
    '<small>'+esc(mt('Separate relationship values with spaces. New tabs automatically include noopener.'))+'</small></div></details>'
  const dialog=modal(mt(row?'Edit link':'Add link'),body,mt('Save link'),values=>{
    const source=sources[Number(values.source)]
    const text=values.text.trim(),url=source?.url || values.url.trim(),rel=values.rel.trim()
    if(!text || safeURL(url)==='#') throw Error(mt('Enter a label and a relative path, anchor or full web address.'))
    if(!validRel(rel)) throw Error(mt('Use space-separated relationship values without opener.'))
    const link={...item,id:item.id || id(),text,url,external:!!values.external,rel,title:values.title.trim(),description:values.description.trim()}
    if(source) link.entryId=source.entryId
    else if(!values.follow || item.url?.split(/[?#]/)[0]!==url.split(/[?#]/)[0]) {
      delete link.entryId
      link.literal=true
    }
    const links=menu.items.slice()
    const start=row?row.index:links.length
    links[start]=link
    const parent=Number(values.parent)
    const result=parent===(row?.parent ?? -1)?links:moveBranch(outline(links),start,'inside',parent)
    if(!result) throw Error(mt('Choose a parent outside this branch and keep the menu within six levels.'))
    menu.items=result
    draw(link.id)
  },{protect:true})
  if(sources.length) {
    const fields={source:required<HTMLSelectElement>(dialog,'[name=source]'),text:required<HTMLInputElement>(dialog,'[name=text]')}
    let previous=sources[0].text
    fields.source.onchange=()=>{
      const value=sources[Number(fields.source.value)].text
      if(fields.text.value===previous || !fields.text.value) fields.text.value=value
      previous=value
    }
  }
}

const actions=[['up','Move up','arrow-up'],['down','Move down','arrow-down'],['outdent','Outdent','outdent'],['indent','Indent','indent']]
export function menuRows(rows:Row[]) {
  return rows.map(({index,item,depth})=>{
    const controls=actions.map(([move,label,symbol])=>destination(rows,index,move)?
      action(move+':'+index,mt(label)+' · '+item.text,symbol,'icon-only flat'):'').join('')
    return '<li class="menu-item" draggable="true" data-row="'+index+'" style="--level:'+depth+'">'+
      '<button type="button" class="nav-grip" aria-label="'+esc(mt('Move {name}, level {level}',{name:item.text,level:depth+1}))+'" aria-describedby="menu-help">'+icon('grip-vertical')+'</button>'+
      '<div><strong>'+esc(item.text)+(item.external?' ↗':'')+'</strong><small>'+(item.entryId?esc(mt('Entry'))+' · ':'')+esc(item.url)+'</small></div><div class="m-row">'+controls+
      action('item:'+index,mt('Edit link')+' · '+item.text,'pencil','icon-only flat')+
      action('remove:'+index,mt('Remove link')+' · '+item.text,'x','icon-only flat red')+'</div></li>'
  }).join('')
}

export function menuControls(container:HTMLElement,rows:Row[],move:(index:number,action:string,target?:number)=>void) {
  let drag:number|undefined
  container.onkeydown=event=>{
    const grip=event.target instanceof Element && event.target.closest<HTMLElement>('.nav-grip')
    if(!grip) return
    const command={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'outdent',ArrowRight:'indent'}[event.key]
    if(!command) return
    event.preventDefault()
    move(Number(grip.closest<HTMLElement>('[data-row]')!.dataset.row),command)
  }
  container.ondragstart=event=>{
    const row=event.target instanceof Element && event.target.closest<HTMLElement>('[data-row]')
    if(!row) return
    drag=Number(row.dataset.row)
    event.dataTransfer!.setData('text/plain',rows[drag].item.text)
    event.dataTransfer!.effectAllowed='move'
  }
  const clear=()=>container.querySelectorAll<HTMLElement>('[data-drop]').forEach(node=>delete node.dataset.drop)
  container.ondragend=()=>{clear();drag=undefined}
  container.ondragover=event=>{
    if(drag===undefined) return
    clear()
    const row=event.target instanceof Element && event.target.closest<HTMLElement>('[data-row]')
    if(!row) return
    const rect=row.getBoundingClientRect(), fraction=(event.clientY-rect.top)/rect.height
    const action=fraction<.28?'before':fraction>.72?'after':'inside'
    if(!destination(rows,drag,action,Number(row.dataset.row))) return
    event.preventDefault()
    event.dataTransfer!.dropEffect='move'
    row.dataset.drop=action
  }
  container.ondrop=event=>{
    event.preventDefault()
    const row=event.target instanceof Element && event.target.closest<HTMLElement>('[data-drop]')
    if(row && drag!==undefined) move(drag,row.dataset.drop!,Number(row.dataset.row))
    clear()
    drag=undefined
  }
}
