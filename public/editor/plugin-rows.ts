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

// Forms saves conditions as labels. Keep a broken reference visible until the
// editor chooses its replacement, even when the question was moved or removed.
export function formConditions(root:HTMLElement) {
  const earlier=new Map<string,string[]>()
  for(const group of ['questions','results']) {
    const question=group==='questions'
    for(const row of root.querySelectorAll<HTMLDetailsElement>('[data-ext-rows="'+group+'"] details')) {
      const field=(name:string)=>row.querySelector<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>('[data-ext="'+name+'"]')!
      const when=field('when').value.trim(),equals=field('equals').value.trim()
      const conditional=!question || !!when || !!equals
      function picker(key:string,value:string,options:string[],placeholder:string,help:string) {
        const input=field(key)
        const select=input instanceof HTMLSelectElement?input:document.createElement('select')
        if(input!==select) {
          select.dataset.ext=key
          input.replaceWith(select)
        }
        const invalid=conditional && !options.includes(value)
        select.replaceChildren(new Option(placeholder,''),...options.map(v=>new Option(v,v)))
        if(invalid && value) {
          const old=new Option(bt('{value} (unavailable)',{value}),value)
          old.disabled=true
          select.add(old)
        }
        select.value=value
        const id='form-'+group+'-'+row.dataset.extRow+'-'+key
        let note=row.querySelector<HTMLElement>('#'+id)
        if(invalid) {
          if(!note) {
            note=document.createElement('small')
            note.className='sub'
            note.id=id
            select.parentElement!.after(note)
            row.open=true
          }
          note.textContent=help
          select.setAttribute('aria-describedby',id)
          select.setAttribute('aria-invalid','true')
        } else {
          note?.remove()
          select.removeAttribute('aria-describedby')
          select.removeAttribute('aria-invalid')
        }
      }
      picker('when',when,[...earlier.keys()],question?bt('Always show'):bt('Choose a question'),
        question?bt('Choose an earlier choice question or select Always show.'):bt('Choose a question with listed choices.'))
      picker('equals',equals,earlier.get(when)||[],bt('Choose an answer'),
        earlier.has(when)?bt('Choose an answer from this question.'):bt('Choose a question first.'))
      if(question) {
        const label=field('label').value.trim()
        const choices=field('choices').value.split('\n').map(v=>v.trim()).filter(Boolean)
        if(label && ['choice','multiple'].includes(field('kind').value) && choices.length && choices.length<=20 &&
          choices.every(choice=>choice.length<=180) && new Set(choices).size===choices.length) earlier.set(label,choices)
      }
    }
  }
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
