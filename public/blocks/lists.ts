import type {TextRun,ListCaret,ListRow,TextRange,Mark} from '../../types/blocks.ts'
import {setMarks} from '../editor/writing.ts'

// The inspector, pattern overrides and imported lists all use one line per
// item. Keep offsets in the complete text on disk and local to a row in edit.
const maxDepth=63
export const isList=<T extends {type?:string}>(b:T|null|undefined):b is T & TextRun & {type:'list'|'ordered-list'}=>b?.type==='list' || b?.type==='ordered-list'

export function listRows(b:TextRun):ListRow[] {
  let offset=0, depth=-1
  const rows:ListRow[]=b.text.split('\n').map(line=>{
    depth=Math.min(depth+1,maxDepth,Math.floor(line.match(/^ */)![0].length/2))
    const row={type:b.type,depth,start:offset+depth*2,text:line.slice(depth*2)}
    offset+=line.length+1
    return row
  })
  let i=0
  for (const mark of [...(b.marks || [])].sort((a,b)=>a.start-b.start)) {
    while (rows[i+1]?.start<=mark.start) i++
    for (let j=i;j<rows.length && rows[j].start<mark.end;j++) {
      const row=rows[j], start=Math.max(0,mark.start-row.start), end=Math.min(row.text.length,mark.end-row.start)
      if (start<end) (row.marks ??= []).push({...mark,start,end})
    }
  }
  return rows
}

export function writeList<T extends Pick<TextRun,'text'|'marks'>>(b:T,rows:Pick<ListRow,'depth'|'text'|'marks'>[]):T {
  let text=''
  const marks:Mark[]=[]
  for (const [i,row] of rows.entries()) {
    text+=(i?'\n':'')+'  '.repeat(row.depth)
    for (const m of row.marks || []) marks.push({...m,start:text.length+m.start,end:text.length+m.end})
    // In the inspector a newline starts another item. A line separator is
    // the same length, so shifts between the two keep all mark offsets intact.
    text+=row.text.replaceAll('\n','\u2028')
  }
  b.text=text
  setMarks(b,marks)
  return b
}

export function listCaret(b:TextRun,offset:number|ListCaret):ListCaret {
  if (typeof offset==='object') return offset
  const item=b.text.slice(0,offset).split('\n').length-1
  const start=Math.max(0,offset-listRows(b)[item].start)
  return {item,start,end:start}
}

export function listPaste(rows:ListRow[],item:number,pasted:{text:string,marks?:Mark[],caret:number}) {
  const fragment={...pasted,type:rows[item].type}
  const inserted=listRows(fragment)
  for (const row of inserted) row.depth=Math.min(maxDepth,row.depth+rows[item].depth)
  const caret=listCaret(fragment,pasted.caret)
  caret.item+=item
  return {rows:[...rows.slice(0,item),...inserted,...rows.slice(item+1)],caret}
}

// Both native HTML and Gutenberg delimiters nest a sublist inside its parent li.
export function listHTML(b:TextRun,item:(row:ListRow,index:number,child:string)=>string,group:(items:string[],depth:number)=>string) {
  const rows=listRows(b)
  let i=0
  function level(depth:number):string {
    const items=[]
    while (rows[i]?.depth===depth) {
      const index=i++, row=rows[index]
      const child=rows[i]?.depth>depth?level(depth+1):''
      items.push(item(row,index,child))
    }
    return group(items,depth)
  }
  return level(0)
}

export function canIndent(rows:ListRow[],index:number,delta:number) {
  const {depth}=rows[index]
  if (delta<0) return depth>0
  if (!index || rows[index-1].depth<depth || depth>=maxDepth) return false
  for (let i=index+1;rows[i]?.depth>depth;i++) if (rows[i].depth===maxDepth) return false
  return true
}

// One operation yields the rows and local selection for a single history step.
export function listChange(rows:ListRow[],item:number,{start,end}:TextRange,action:string) {
  const current=rows[item], {depth,text}=current
  const next=rows.slice()
  if (depth && (action==='Enter' && !text || action==='Backspace')) action='outdent'
  if (action==='indent' || action==='outdent') {
    const delta=action==='indent'?1:-1
    if (!canIndent(rows,item,delta)) return
    for (let i=item;i===item || rows[i]?.depth>depth;i++) next[i]={...rows[i],depth:rows[i].depth+delta}
    return {rows:next,caret:{item,start,end}}
  }
  if (action==='Enter') {
    const marks=current.marks || []
    const left={...current,text:text.slice(0,start),marks:marks.filter(m=>m.start<start).map(m=>({...m,end:Math.min(m.end,start)}))}
    const right={...current,text:text.slice(end),marks:marks.filter(m=>m.end>end).map(m=>({...m,start:Math.max(0,m.start-end),end:m.end-end}))}
    if (start===text.length && rows[item+1]?.depth>depth) right.depth++
    next.splice(item,1,left,right)
    return {rows:next,caret:{item:item+1,start:0,end:0}}
  }
  if (action==='Backspace') item--
  const first=rows[item], second=rows[item+1]
  if (!first || !second) return
  const at=first.text.length
  const merged={...first,text:first.text+second.text,marks:[...(first.marks || []),
    ...(second.marks || []).map(m=>({...m,start:at+m.start,end:at+m.end}))]}
  // Deleting into a child promotes its subtree along with the child's text.
  if (second.depth>first.depth) {
    for (let i=item+2;rows[i]?.depth>second.depth;i++) next[i]={...rows[i],depth:rows[i].depth-1}
  }
  next.splice(item,2,merged)
  return {rows:next,caret:{item,start:at,end:at}}
}
