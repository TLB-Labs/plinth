import type {BlockOptions,Escape} from '../../types/blocks.ts'
import type {PluginField} from '../../types/extensions.ts'
// Portable plugins bind named fields to a limited list of CSS properties.
// Untrusted text and shortcode attributes never become CSS declarations.
const properties:Record<string,string|string[]>={
  'color':'color','background-color':'color','border-color':'color',
  'gap':'number','padding':'number','border-radius':'number','font-size':'number','max-width':'number',
  'text-align':['left','center','right','start','end','justify'],
  'align-items':['start','center','end','stretch','baseline'],
  'justify-content':['start','center','end','space-between','space-around','space-evenly'],
  'flex-direction':['row','column','row-reverse','column-reverse'],
  'font-weight':['300','400','500','600','700','800','900'],
  'font-style':['normal','italic'],'text-transform':['none','uppercase','lowercase','capitalize']
}
const numeric=(field:Partial<Extract<PluginField,{type:'number'}>>)=>[field.min??0,field.max??2000,field.step??1]

// Repeating fields in trusted block modules share the same string storage,
// revision history and validation path as a single inspector control.
export function pluginRows(field:Partial<PluginField>,value:string):Record<string,string>[]|undefined {
  if(field.type!=='rows') return
  const columns=field.columns
  if(!columns?.length || value.length>30000) return
  try {
    const rows:unknown=JSON.parse(value)
    if(!Array.isArray(rows) || rows.length<(field.min??0) || rows.length>(field.max??100)) return
    if(rows.every(row=>row && typeof row==='object' && !Array.isArray(row) &&
      Object.keys(row).length===columns.length && columns.every(column=>!('columns' in column) &&
        Object.hasOwn(row,column.key) && validFieldValue(column,row[column.key])))) return rows
  } catch {}
}

export function validFieldValue(field:Partial<PluginField>,value:unknown):value is string {
  if(typeof value!=='string') return false
  switch(field.type) {
    case 'rows': return !!pluginRows(field,value)
    case 'model': return !value || /^\/uploads\/[\w-]+\.glb$/.test(value)
    case 'image': return !value || /^\/(images|uploads)\/[\w-]+\.(webp|jpg|png|gif|avif)$/.test(value)
    case 'decimal': return /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) && value.length<=32 &&
      +value>=(field.min??-Number.MAX_SAFE_INTEGER) && +value<=(field.max??Number.MAX_SAFE_INTEGER)
    case 'color': return /^#[\da-f]{6}$/i.test(value)
    case 'boolean': return value==='true' || value==='false'
    case 'number': {
      const [min,max,step]=numeric(field)
      return /^(0|[1-9]\d{0,3})$/.test(value) && +value>=min && +value<=max && (+value-min)%step===0
    }
    case 'select': return !!field.options?.some(o=>value===o.value)
    case 'url': return value.length<=4096
    case 'text': case 'multiline': return value.length<=30000
    default: return false
  }
}

export function validControl(field:Partial<PluginField>,block=false,trusted=false) {
  if(typeof field.type!=='string') return false
  if(field.responsive!==undefined && (!block || typeof field.responsive!=='boolean' ||
    !['color','number','select'].includes(field.type))) return false
  if(field.type==='number') {
    const [min,max,step]=numeric(field)
    const limit=trusted?9999:2000
    if(![min,max,step].every(Number.isInteger) || min<0 || max>limit || min>max || step<1 || step>limit) return false
  } else if(trusted && (field.type==='decimal' || field.type==='rows')) {
    if(Object.hasOwn(field,'step')) return false
    const rows=field.type==='rows'
    const min=field.min??(rows?0:-Number.MAX_SAFE_INTEGER),max=field.max??(rows?100:Number.MAX_SAFE_INTEGER)
    if(!Number.isFinite(min) || !Number.isFinite(max) || min>max ||
      rows && (!block || min<0 || !Number.isSafeInteger(min) || !Number.isSafeInteger(max))) return false
  } else if(['min','max','step'].some(k=>Object.hasOwn(field,k))) return false
  if(field.type==='select') {
    const opts=field.options
    if(!Array.isArray(opts) || opts.length<1 || opts.length>32 ||
      !opts.every(o=>o && typeof o.label==='string' && o.label.trim() && o.label.length<=80 &&
        typeof o.value==='string' && /^[\w-]{1,64}$/.test(o.value) && Object.keys(o).length===2) ||
      new Set(opts.map(o=>o.value)).size!==opts.length) return false
  } else if(Object.hasOwn(field,'options')) return false
  if(trusted) {
    if(!['text','multiline','url','color','boolean','number','select','decimal'].includes(field.type) &&
      !(block && ['image','model','rows'].includes(field.type))) return false
    return field.default===undefined || validFieldValue(field,field.default)
  }
  if(['text','multiline','url'].includes(field.type)) return field.default===undefined ||
    typeof field.default==='string' && field.default.length<=4000
  return ['color','boolean','number','select'].includes(field.type) && validFieldValue(field,field.default)
}

export function viewField(key:unknown,fields?:PluginField[],settings?:PluginField[]) {
  if(typeof key!=='string') return
  return key.startsWith('setting.')?settings?.find(s=>s.key===key.slice(8)):fields?.find(f=>f.key===key)
}

export function supportsStyle(property:string,field?:PluginField):field is PluginField {
  if(!field || !Object.hasOwn(properties,property)) return false
  const options=properties[property]
  return Array.isArray(options)?field.type==='select' && !!field.options?.every(o=>options.includes(o.value)):field.type===options
}

const variable=(field:PluginField)=>'--plinth-field-'+field.key
const unit=(field:PluginField,value:string|undefined)=>value+(field.type==='number'?'px':'')
export function viewStyle(style:Record<string,string>,fields:PluginField[]|undefined,settings:PluginField[]|undefined,values:Record<string,string>) {
  const css=[]
  for(const [property,key] of Object.entries(style)) {
    const field=viewField(key,fields,settings)
    if(!supportsStyle(property,field)) continue
    const raw=validFieldValue(field,values[key])?values[key]:field.default
    const value=unit(field,raw)
    css.push(property+':'+(field.responsive?'var('+variable(field)+','+value+')':value))
  }
  return css.join(';')
}

export function pluginOverrides(fields?:PluginField[],values?:Record<string,string>) {
  const rules=[]
  for(const field of fields||[]) {
    const value=values?.[field.key]
    if(field.responsive && ['number','color','select'].includes(field.type) && validFieldValue(field,value) &&
      /^[\w-]+$/.test(field.key) && /^#?[\w-]+$/.test(value)) rules.push(variable(field)+':'+unit(field,value))
  }
  return rules.join(';')
}

export function pluginValue(block:BlockOptions,field:PluginField,device:string) {
  return (field.responsive && device==='Mobile'?block.mobile?.values?.[field.key]:undefined) ??
    (field.responsive && device!=='Desktop'?block.tablet?.values?.[field.key]:undefined) ??
    block.values?.[field.key] ?? field.default ?? ''
}

export function pluginControl(field:PluginField,value:string,escape:Escape,setting=false) {
  const attrs=setting?' name="setting-'+field.key+'"':' data-ext="'+field.key+'"'
  const body=escape(value)
  let control
  if(field.type==='multiline') control='<textarea maxlength="30000"'+attrs+'>'+body+'</textarea>'
  else if(field.type==='boolean') control='<input type="checkbox"'+attrs+' value="true"'+(value==='true'?' checked':'')+'>'
  else if(field.type==='select') control='<select'+attrs+'>'+(field.options||[]).map(o=>'<option value="'+escape(o.value)+
    '"'+(value===o.value?' selected':'')+'>'+escape(o.label)+'</option>').join('')+'</select>'
  else if(field.type==='decimal') {
    control='<input type="number" required step="any"'+(field.min!=null?' min="'+field.min+'"':'')+
      (field.max!=null?' max="'+field.max+'"':'')+attrs+' value="'+body+'">'
  } else if(field.type==='number') {
    const [min,max,step]=numeric(field)
    control='<input type="number" required min="'+min+'" max="'+max+'" step="'+step+'"'+attrs+' value="'+body+'">'
  } else if(field.type==='color') control='<input type="color"'+attrs+' value="'+body+'">'
  else if(field.type==='text' || field.type==='url') control='<input maxlength="'+(field.type==='url'?4096:30000)+'"'+attrs+' value="'+body+'">'
  else throw Error('Unsupported plugin control.')
  return '<label class="ext-control ext-'+field.type+'">'+escape(field.label)+control+'</label>'
}
