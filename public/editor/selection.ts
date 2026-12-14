import type {Block} from '../../types/blocks.ts'
import type {Entry,Site} from '../../types/content.ts'
export type LayerState={page:Entry,parent:Block|Entry,items:Block[],chain:Block[],canAdmin:boolean}
export type Destination={parent:Block|Entry,chain:Block[],pos?:string,target?:Block}
import {bt} from './builder-i18n.ts'
import {transformTargets} from './transforms.ts'
import {isLocked} from './builder-tools.ts'
import {isEdge,isTemplate} from '../design/layouts.ts'
import {copy,section} from '../blocks/model.ts'
import {currentMenu,escape as esc} from '../site/render.ts'

// The anchor stays fixed across Shift-clicks, including when the range reverses.
export function pickSiblings(siblings:Block[],current:Block[],target:Block,anchor:Block|false|undefined|null,range:boolean) {
  if (!siblings.includes(target) || current.some(item=>!siblings.includes(item))) return
  if (range && anchor && siblings.includes(anchor)) {
    const a=siblings.indexOf(anchor), b=siblings.indexOf(target)
    return {items:siblings.slice(Math.min(a,b),Math.max(a,b)+1),anchor,active:target}
  }
  const next=new Set(current)
  if (!next.delete(target)) next.add(target)
  const items=siblings.filter(item=>next.has(item))
  const active=next.has(target)?target:items.at(-1)
  return {items,anchor:active,active}
}

const hasSlot=(item:Block):boolean=>['post-content','query-results'].includes(item.type) || !!item.children?.some(hasSlot)
const depth=(item:Block):number=>1+(item.children || []).reduce((max,child)=>Math.max(max,depth(child)),0)
const shared=(chain:Block[])=>chain.find(item=>item.syncId)

// Parents are nearest first. A nested protected section retains its own
// setting when the outer design is reopened.
export function protectedSection(item:Block|null|undefined,chain:Block[]) {
  let owner=item?.contentOnly?item:undefined
  for (const parent of chain) if (parent.contentOnly) owner=parent
  return owner
}

export function nestingTarget(action:string,{parent,items,chain,page}:LayerState,site:Pick<Site,'menus'|'primaryMenu'>):Destination|undefined {
  if(action==='outdent' && chain.length) {
    const [target,...ancestors]=chain
    return {parent:ancestors[0] || page,chain:ancestors,pos:'bottom',target}
  }
  if(action==='indent' && parent.children) {
    const target=parent.children[parent.children.indexOf(items[0])-1]
    if(target?.children && (target.type==='section' || target.type==='nav' && !currentMenu(site,target))) {
      return {parent:target,chain:[target,...chain],pos:'in',target}
    }
  }
}

export function layerIssue(action:string,{page,parent,items,chain,canAdmin}:LayerState,destination?:Destination) {
  const siblings=parent.children
  if (!items.length || !siblings || items.some(item=>!siblings.includes(item))) return 'Select layers with the same parent.'
  if (chain.some(b=>b.contentOnly) || destination?.chain.some(b=>b.contentOnly) ||
      action==='unwrap' && items.some(b=>b.contentOnly)) return bt('Choose Edit design on the section to change its layout or styles.')
  if (!canAdmin && shared(chain)) return 'Detach this linked pattern before rearranging its contents.'
  if (action!=='duplicate' && items.some(isLocked)) return 'Unlock the selected layers and their contents first.'
  if (isTemplate(page) && ['duplicate','remove'].includes(action) && items.some(hasSlot)) {
    return 'Keep the template’s entry content or query results in place.'
  }
  if (action==='wrap') {
    if (items.length<2) return 'Select two or more sibling layers.'
    if (items.some(isEdge)) return 'Keep headers and footers at page level.'
    if (parent.type==='nav') return 'Keep navigation links directly in the navigation block.'
    if (items.some(item=>chain.length+1+depth(item)>=32)) return 'This group would be nested too deeply.'
  }
  if (action==='unwrap') {
    const [item]=items
    if (items.length!==1 || item.type!=='section' || !item.children?.length || isEdge(item)) return 'Select a group to ungroup.'
    if (item.syncId) return 'Detach this linked pattern before ungrouping it.'
  }
  if (action==='up' && items.every((item,i)=>item===siblings[i])) return 'Already at the top.'
  if (action==='down' && items.every((item,i)=>item===siblings[siblings.length-items.length+i])) return 'Already at the bottom.'
  if(action==='indent' && !destination) return bt('Move the selection just below a container first.')
  if(action==='outdent' && !destination) return bt('These layers are already at page level.')
  if (destination && ['move','indent','outdent'].includes(action)) {
    if (destination.chain.some(item=>items.includes(item))) return 'A layer cannot contain itself.'
    if (shared(chain)!==shared(destination.chain)) return 'Keep layers within the same linked pattern.'
    if (destination.parent!==page && items.some(isEdge)) return 'Keep headers and footers at page level.'
    if (destination.parent.type==='nav' && items.some(item=>item.type!=='link')) return 'Only links fit inside navigation.'
    if (items.some(item=>destination.chain.length+depth(item)>=32)) return 'These layers would be nested too deeply.'
  }
  return ''
}

function duplicate(item:Block) {
  const fresh=copy(item)
  function clean(b:Block) {
    // A complete linked instance keeps its keys. A new child within a
    // linked instance needs a fresh key assigned by the normal sync pass.
    if (b.syncId) return
    delete b.syncKey
    delete b.anchor
    b.children?.forEach(clean)
  }
  clean(fresh)
  return fresh
}

// The caller validates first and takes one history snapshot for the operation.
export function arrangeLayers(action:string,{page,parent,items}:LayerState,destination?:Destination):Block[] {
  const list=parent.children!, chosen=new Set(items)
  const first=list.indexOf(items[0])
  if (action==='duplicate') {
    const copies=items.map(duplicate)
    list.splice(list.indexOf(items.at(-1)!)+1,0,...copies)
    return copies
  }
  if (action==='up' || action==='down') {
    const step=action==='up'?-1:1
    for (let i=step===-1?1:list.length-2; i>=0 && i<list.length; i-=step) {
      if (chosen.has(list[i]) && !chosen.has(list[i+step])) [list[i],list[i+step]]=[list[i+step],list[i]]
    }
    return items
  }
  if (action==='unwrap') {
    const children=items[0].children!
    list.splice(first,1,...children)
    return children
  }
  parent.children=list.filter(item=>!chosen.has(item))
  if (action==='wrap') {
    const layout='slug' in parent?undefined:parent
    const row=layout?.layoutMode==='row' || !layout?.layoutMode && layout?.row
    const group=section('Group',items,{padding:[0,0,0,0],gap:layout?.gap ?? 24,layoutMode:row?'row':'stack'})
    parent.children.splice(first,0,group)
    return [group]
  }
  if (destination && ['move','indent','outdent'].includes(action)) {
    const next=destination.parent.children!
    const index=destination.pos==='in'?next.length:next.indexOf(destination.target!)+Number(destination.pos==='bottom')
    next.splice(index,0,...items)
    return items
  }
  const fallback=parent.children[first] || parent.children[first-1] || (parent!==page && !('slug' in parent)?parent:null)
  return fallback?[fallback]:[]
}

export function selectionPanel(state:LayerState,{label,symbol,icon,btn}:{label:(item:Block)=>string,symbol:(item:Block)=>string,icon:(name:string,size:number)=>string,btn:(action:string,icon:string,title:string,cls?:string,size?:number)=>string}) {
  const {items,chain,canAdmin}=state
  const action=(key:string,title:string,ic:string,cls='secondary')=>{
    const reason=layerIssue(key,state)
    return '<button type="button" data-action="'+key+'" class="'+cls+'" '+(reason?'disabled title="'+esc(reason)+'"':'')+'>'+
      icon(ic,15)+bt(title)+'</button>'
  }
  const issue=layerIssue('wrap',state)
  return '<div class="inspector-name">'+icon('layers',18)+'<span class="truncate">'+bt('{count} layers selected',{count:items.length})+'</span>'+
    btn('end-selection','x','Clear multi-selection')+'</div><div class="stack picked-panel">'+
    (shared(chain) && canAdmin?'<span class="sub">'+bt('Edits update all linked copies.')+'</span>':'')+
    (transformTargets(state).length?action('transform','Transform to','arrow-right-left'):'')+
    action('wrap','Group layers','group','primary')+(issue?'<span class="sub">'+esc(issue)+'</span>':'')+
    '<div class="line">'+action('up','Move up','arrow-up')+action('down','Move down','arrow-down')+'</div>'+
    action('duplicate','Duplicate layers','copy-plus')+action('remove','Delete layers','trash-2','secondary danger')+
    '<div class="picked-list">'+items.map(item=>'<div class="line">'+icon(symbol(item),15)+'<span class="truncate">'+esc(label(item))+'</span>'+
      btn('unpick:'+item.id,'minus',bt('Deselect {name}',{name:label(item)}),'',14)+'</div>').join('')+'</div></div>'
}
