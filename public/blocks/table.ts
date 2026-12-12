import type {Block,BlockOptions,Escape} from '../../types/blocks.ts'

type Alignment=NonNullable<Block['columnAlignments']>[number]

export function columnAlignment(value:unknown):Alignment {
  return value==='left' || value==='center' || value==='right'?value:''
}

export function renderTable(b:Pick<BlockOptions,'rows'|'headerRow'|'footerRow'|'striped'|'fixedLayout'|'columnAlignments'|'caption'>,esc:Escape,part:(key:string)=>string) {
  const rows=(b.rows || []).map((row,i)=>{
    const header=b.headerRow && i===0
    return '<tr>'+row.map((cell,j)=>{
      const align=columnAlignment(b.columnAlignments?.[j])
      return (header?'<th scope="col"':'<td')+(align?' class="cell-'+align+'"':'')+
        part('cell:'+i+':'+j)+'>'+esc(cell)+(header?'</th>':'</td>')
    }).join('')+'</tr>'
  })
  const head=b.headerRow && rows.length?'<thead>'+rows.shift()+'</thead>':''
  const foot=b.footerRow && rows.length?'<tfoot>'+rows.pop()+'</tfoot>':''
  const fixed=b.fixedLayout?' style="table-layout:fixed;min-width:'+5*(b.rows?.[0]?.length || 1)+'em"':''
  return '<div class="table-scroll"><table'+(b.striped?' class="striped"':'')+fixed+'>'+
    (b.caption?'<caption'+part('caption')+'>'+esc(b.caption)+'</caption>':'')+
    head+'<tbody>'+rows.join('')+'</tbody>'+foot+'</table></div>'
}

// Selection belongs to the editor. It must never mark a draft as changed.
export const tableCells=new WeakMap<Pick<Block,'type'>,{row:number;column:number}>()

export function selectTableCell(b:Block,key?:string) {
  if(!key?.startsWith('cell:')) return
  const [,i,j]=key.split(':')
  const row=Number(i),column=Number(j)
  if(b.rows?.[row]?.[column]===undefined) return
  const cell={row,column}
  tableCells.set(b,cell)
  return cell
}

export function alignColumn(b:Block,value:unknown) {
  const {column}=tableCells.get(b) || {column:0}
  if(!b.rows?.[0]?.length) return
  const alignments=b.columnAlignments || b.rows[0].map(():Alignment=>'')
  alignments[column]=columnAlignment(value)
  if(alignments.some(Boolean)) b.columnAlignments=alignments
  else delete b.columnAlignments
}

export function editTable(b:Block,action:string) {
  const rows=b.rows
  if(!rows?.[0]?.length) return
  let {row,column}=tableCells.get(b) || {row:0,column:0}
  switch(action) {
    case 'rowAbove': case 'rowBelow':
      if(action==='rowBelow') row++
      rows.splice(row,0,rows[0].map(()=>''))
      break
    case 'removeRow':
      if(rows.length===1) return
      if(row===0 && b.headerRow) b.headerRow=false
      if(row===rows.length-1 && b.footerRow) b.footerRow=false
      rows.splice(row,1)
      row=Math.min(row,rows.length-1)
      break
    case 'columnBefore': case 'columnAfter':
      if(action==='columnAfter') column++
      for(const values of rows) values.splice(column,0,'')
      b.columnAlignments?.splice(column,0,'')
      break
    case 'removeColumn':
      if(rows[0].length===1) return
      for(const values of rows) values.splice(column,1)
      b.columnAlignments?.splice(column,1)
      if(!b.columnAlignments?.some(Boolean)) delete b.columnAlignments
      column=Math.min(column,rows[0].length-1)
      break
    default: return
  }
  tableCells.set(b,{row,column})
  return 'cell:'+row+':'+column
}
