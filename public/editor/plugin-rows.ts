import type {PluginField} from '../../types/extensions.ts'
import {escape as esc} from '../site/render.ts'
import {pluginControl,pluginRows,validFieldValue} from '../extensions/plugin-fields.ts'
import {thumbnail} from './editor-images.ts'
import {bt} from './builder-i18n.ts'

type RowsField=Extract<PluginField,{type:'rows'}>
export function rowTitle(field:RowsField,row:Record<string,string>,index:number) {
  const label=field.columns.find(column=>column.type==='text')
  const title=label && row[label.key]?.trim()
  return (index+1)+'. '+(title||field.rowLabel||field.label)
}

export function rowControls(field:RowsField,value:string,icon:(name:string,size:number)=>string,values?:Record<string,string>) {
  const rows=pluginRows(field,value) || []
  const item=(field.rowLabel||'Item').toLowerCase()
  const key=esc(field.key)
  const picker=field.pointPicker
  const image=picker && values?.[picker.image]
  const plan=picker && (image && validFieldValue({type:'image'},image)?thumbnail(image,480):
    'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(picker.fallback))
  const tools=rows.map((row,i)=>{
    const button=(action:string,symbol:string,label:string,disabled:boolean)=>{
      const title=esc(bt(label,{item:item+' '+(i+1)}))
      return '<button type="button" data-action="plugin-'+action+':'+key+':'+i+'" aria-label="'+title+
        '" title="'+title+'"'+(disabled?' disabled':'')+'>'+icon(symbol,15)+'</button>'
    }
    const point=picker && plan?'<button type="button" class="ext-point" aria-label="'+
      esc(bt('Position {item}',{item:item+' '+(i+1)}))+'"><img alt="" loading="lazy" src="'+esc(plan)+'">'+
      '<i style="left:'+Number(row[picker.x])+'%;top:'+Number(row[picker.y])+'%"></i></button>'+
      '<small class="sub">'+bt('Click the plan or use arrow keys to move the pin.')+'</small>':''
    const fields=field.columns.map(column=>(picker?.x===column.key?point:'')+pluginControl(column,row[column.key],esc)).join('')
    return '<details data-ext-row="'+i+'"'+(!i?' open':'')+'><summary>'+esc(rowTitle(field,row,i))+'</summary>'+
      '<div class="ext-fields">'+fields+'<div class="ext-tools">'+
      button('up','arrow-up','Move {item} up',i===0)+button('down','arrow-down','Move {item} down',i===rows.length-1)+
      button('remove','trash-2','Remove {item}',rows.length<=(field.min??0))+'</div></div></details>'
  }).join('')
  return '<div class="ext-rows" data-ext-rows="'+key+'"><strong>'+esc(field.label)+'</strong>'+tools+
    '<button type="button" class="secondary" data-action="plugin-add:'+key+'"'+(rows.length>=(field.max??100)?' disabled':'')+'>'+
    icon('plus',15)+esc(bt('Add {item}',{item}))+'</button></div>'
}

export function moveRow(field:RowsField,rows:Record<string,string>[],action:string,index:number) {
  if(action==='plugin-add') {
    rows.push(Object.fromEntries(field.columns.map(c=>[c.key,c.default??''])))
    return rows.length-1
  }
  if(!rows[index]) return
  if(action==='plugin-remove') {
    rows.splice(index,1)
    return Math.min(rows.length-1,index)
  }
  const next=index+(action==='plugin-up'?-1:1)
  if(!rows[next]) return
  rows.splice(next,0,...rows.splice(index,1))
  return next
}
