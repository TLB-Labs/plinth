type Box=Pick<DOMRect,'width'|'height'|'left'|'top'>
export type Cursor={start:number,end:number,version:number}
export type Peer={name:string,color:number,ownTab?:boolean,blockId?:string,cursor?:Cursor}
import {bt} from './builder-i18n.ts'

const colors=['#8a3889','#02736e','#b24c06','#4f50bc','#a62952','#236797']

// Read geometry only. Additional nodes in the writer's .copy would change
// the offsets used for typing, undo, notes and links.
function textRects(element:Element,cursor:Cursor) {
  const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT)
  const boxes=[]
  let node,offset=0,caret
  while((node=walker.nextNode())) {
    if(!(node instanceof Text) || node.parentElement?.closest('.note-ref')) continue
    const end=offset+node.length
    if(end>=cursor.start && offset<=cursor.end) {
      const range=document.createRange()
      range.setStart(node,Math.max(0,cursor.start-offset))
      range.setEnd(node,Math.min(node.length,cursor.end-offset))
      for(const box of range.getClientRects()) if(box.width && box.height) boxes.push(box)
      if(end>=cursor.end) {
        range.collapse(false)
        caret=range.getClientRects()[0]
        break
      }
    }
    offset=end
  }
  return {boxes,caret}
}

export function presenceLayer(read:()=>{change:number,saved:number},version:()=>number) {
  const paper=document.getElementById('paper')!,canvas=document.getElementById('canvas')!
  const layer=document.createElement('div')
  layer.className='pc-presence'
  layer.setAttribute('aria-hidden','true')
  paper.append(layer)
  let peers:Peer[]=[],frame:number|null
  function paint() {
    frame=null
    layer.replaceChildren()
    if(!peers.length || document.body.classList.contains('preview')) return
    const outer=paper.getBoundingClientRect(),scale=outer.width/paper.offsetWidth
    if(!scale) return
    const state=read()
    const tags:Box[]=[]
    const fragment=document.createDocumentFragment()
    function box(kind:string,rect:Box,color:string) {
      const item=document.createElement('span')
      item.className='pc-'+kind
      item.style.setProperty('--peer',color)
      Object.assign(item.style,{left:(rect.left-outer.left)/scale+'px',top:(rect.top-outer.top)/scale+'px',
        width:rect.width/scale+'px',height:rect.height/scale+'px'})
      fragment.append(item)
      return item
    }
    for(const person of peers) {
      if(!person.blockId) continue
      const target=canvas.querySelector('[data-id="'+CSS.escape(person.blockId)+'"]')
      if(!target?.getClientRects().length) continue
      const bounds=target.getBoundingClientRect()
      let rect=bounds,kind='outline'
      const color=colors[person.color]
      if(person.cursor?.version===version() && state.change===state.saved) {
        const span=target.querySelector('.copy')
        if(span) {
          const {boxes,caret}=textRects(span,person.cursor)
          if(caret?.height) {
            for(const b of boxes) box('shade',b,color)
            rect=caret
            kind='caret'
          }
        }
      }
      box(kind,rect,color)
      const label=person.ownTab?bt('Your other tab'):person.name
      const width=Math.min(154,outer.width,Math.max(52,16+label.length*7))
      const left=Math.min(outer.right-width,Math.max(outer.left,bounds.right-width))
      let top=bounds.top-23
      const overlaps=()=>tags.some(t=>t.left<left+width && t.left+t.width>left && Math.abs(t.top-top)<21)
      while(overlaps()) top-=21
      if(top<outer.top) {
        top=kind==='outline'?bounds.top:bounds.bottom+3
        while(overlaps()) top+=21
      }
      const tag={left,top,width,height:20}
      tags.push(tag)
      const badge=box('name',tag,color)
      badge.textContent=label
    }
    layer.append(fragment)
  }
  function schedule() {
    if(!frame && (peers.length || layer.childElementCount)) frame=requestAnimationFrame(paint)
  }
  const observer=new MutationObserver(schedule)
  observer.observe(canvas,{childList:true,subtree:true,characterData:true})
  observer.observe(paper,{attributes:true,attributeFilter:['style']})
  new ResizeObserver(schedule).observe(paper)
  canvas.addEventListener('load',schedule,true)
  return (list:Peer[])=>{peers=list;schedule()}
}
