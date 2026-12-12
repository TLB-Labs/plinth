import type {Block,TextRange,TextRun} from '../../types/blocks.ts'
import {setMarks} from './writing.ts'

type Passage=Pick<TextRun,'text'|'marks'>
type Candidate=Pick<Block,'type'|'text'|'marks'|'bindings'|'syncId'|'syncKey'>
const editable=(b:Candidate):b is Candidate & Passage=>typeof b.text==='string' && !b.bindings?.text && !b.syncId && !b.syncKey

// Compare runs from one end, including the attributes of links and notes.
// Formatting changes alone can make an otherwise identical word a conflict.
function runs({text,marks=[]}:Passage,backwards:boolean) {
  return marks.map(({start,end,...style})=>({
    start:backwards?text.length-end:start,end:backwards?text.length-start:end,style:JSON.stringify(style)
  })).sort((a,b)=>a.start-b.start || a.style.localeCompare(b.style))
}
function edge(a:Passage,b:Passage,backwards:boolean) {
  const left=a.text,right=b.text
  let length=0,limit=Math.min(left.length,right.length)
  while(length<limit && left[backwards?left.length-1-length:length]===right[backwards?right.length-1-length:length]) length++
  if(length && (a.marks?.length || b.marks?.length)) {
    const x=runs(a,backwards),y=runs(b,backwards)
    for(let i=0;i<x.length || i<y.length;i++) {
      const l=x[i],r=y[i]
      if(!l || !r || l.start!==r.start || l.style!==r.style) {
        length=Math.min(length,l?.start??length,r?.start??length)
        break
      }
      if(l.end!==r.end) length=Math.min(length,l.end,r.end)
    }
  }
  return length
}
let graphemes:Intl.Segmenter|undefined
function boundary(text:string,size:number,backwards:boolean) {
  if(!size || size===text.length || !/[^\x20-\x7e]/.test(text)) return size
  if(!Intl.Segmenter) return 0
  graphemes??=new Intl.Segmenter(undefined,{granularity:'grapheme'})
  const part=graphemes.segment(text).containing(backwards?text.length-1-size:size)
  if(!part) return 0
  return backwards?text.length-part.index-part.segment.length:part.index
}
function change(original:Passage,edited:Passage) {
  const left=edge(original,edited,false),right=edge(original,edited,true)
  // Repeated letters can place an insertion at several offsets. Keep the
  // entire ambiguous run on the edited side of the cut.
  const repeat=Math.max(0,left+right-Math.min(original.text.length,edited.text.length))
  const start=Math.min(boundary(original.text,left-repeat,false),boundary(edited.text,left-repeat,false))
  const tail=Math.min(boundary(original.text,right-repeat,true),boundary(edited.text,right-repeat,true))
  return {start,end:original.text.length-tail,next:edited.text.length-tail,edited}
}

function sliceMarks(block:Passage,from:number,to:number,delta:number) {
  return (block.marks||[]).filter(m=>m.start<to && m.end>from).map(m=>({
    ...m,start:Math.max(m.start,from)+delta,end:Math.min(m.end,to)+delta
  }))
}

// Merge only provably separate edits. Overlapping work still uses the
// editor's explicit three-way choice, keeping each text and its marks together.
export function mergeInline(base:Candidate,mine:Candidate,theirs:Candidate) {
  if(!['heading','paragraph','details','pullquote','media-text','verse'].includes(base.type) ||
    !editable(base) || !editable(mine) || !editable(theirs)) return
  const [a,b]=[change(base,mine),change(base,theirs)].sort((x,y)=>x.start-y.start)
  if(a.end>=b.start) return
  const delta=a.next-a.end
  const result:Passage={text:a.edited.text.slice(0,a.next)+base.text.slice(a.end,b.start)+b.edited.text.slice(b.start)}
  setMarks(result,[...sliceMarks(a.edited,0,a.next,0),...sliceMarks(base,a.end,b.start,delta),
    ...sliceMarks(b.edited,b.start,b.edited.text.length,delta)])
  return result
}

// Avoid moving a local insertion point into text another writer just replaced.
export function mapWritingRange(before:string,after:string,range:TextRange) {
  if(before===after) return range
  const {start,end,next}=change({text:before},{text:after})
  if(range.end<=start) return range
  if(range.start>=end) return {start:range.start+next-end,end:range.end+next-end}
}
