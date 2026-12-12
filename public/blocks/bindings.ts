import type {Block,BlockOptions,RenderOptions,InspectorOptions} from '../../types/blocks.ts'
import type {Site,Entry} from '../../types/content.ts'
import {bt} from '../editor/builder-i18n.ts'
import {permalink} from '../site/content.ts'
import {isTemplate,sampleContext} from '../design/layouts.ts'

type BindingKey='text'|'url'|'src'|'alt'
type URLs=Pick<RenderOptions,'mediaURL'|'safeURL'>
const targets:Record<string,BindingKey[]>={
  heading:['text'],paragraph:['text'],button:['text','url'],link:['text','url'],
  brand:['text','url'],image:['src','alt']
}
const sources:Record<BindingKey,string[]>={text:['title','excerpt'],url:['permalink'],src:['featuredImage'],alt:['imageAlt','title']}
const fieldKey=(key:string)=>/^[a-zA-Z][\w-]*$/.test(key) && key!=='prototype' && !Object.hasOwn(Object.prototype,key)
const custom=(source:string)=>source.startsWith('field:') && fieldKey(source.slice(6))

export function validBindings(b:Pick<Block,'type'|'bindings'>) {
  const map=b.bindings
  if (map===undefined) return true
  if (!map || typeof map!=='object' || Array.isArray(map) || !Object.hasOwn(targets,b.type)) return false
  const keys=Object.keys(map)
  return keys.length>0 && keys.every(key=>targets[b.type].some(target=>target===key) && typeof map[key]==='string' &&
    (sources[key as BindingKey].includes(map[key]) || custom(map[key])))
}

function valueFor(site:Site,page:Entry,key:string,source:string,{mediaURL,safeURL}:URLs) {
  let value
  if (custom(source)) {
    const name=source.slice(6)
    if (Object.hasOwn(page,'fields') && page.fields && Object.hasOwn(page.fields,name)) value=page.fields[name]
  } else if (source==='permalink') {
    if (page.id) value=permalink(site,page)
  } else if (Object.hasOwn(page,source)) value=page[source as keyof Entry]
  if (typeof value!=='string' || !value.trim()) return
  if (key==='src' && (!mediaURL(value) || !/\.(webp|jpg|png|gif|avif)$/.test(value))) return
  if (key==='url' && (value.length>4096 || safeURL(value)==='#')) return
  return value
}

// Resolve into a render-only copy. Unlinking restores the original content,
// including rich text marks whose offsets belong only to the fallback text.
export function resolveBindings<T extends Pick<Block,'type'|'bindings'> & BlockOptions>(site:Site,page:Entry,b:T,options:URLs):T {
  if (!b.bindings || !validBindings(b)) return b
  let result=b
  for (const [key,source] of Object.entries(b.bindings)) {
    const value=valueFor(site,page,key,source,options)
    if (value===undefined) continue
    if (result===b) result={...b}
    result[key as BindingKey]=value
    if (key==='text') delete result.marks
  }
  return result
}

const labels={text:'Text',url:'Destination',src:'Image',alt:'Alt text'}
const names:Record<string,string>={title:'Entry title',excerpt:'Entry excerpt',permalink:'Entry permalink',featuredImage:'Featured image',imageAlt:'Featured image alt'}

export function bindingInspector(site:Site,page:Entry,b:Block,example:string|undefined,ui:Pick<InspectorOptions,'escape'|'group'|'icon'> & URLs) {
  if (!Object.hasOwn(targets,b.type)) return ''
  const {escape:esc,group,icon}=ui
  const entry=isTemplate(page)?sampleContext(site,page,example).page:page
  const declared=site.types?.find(t=>t.slug===entry.type)?.fields || []
  const keys=new Set([...declared,...Object.keys(entry.fields || {})].filter(fieldKey))
  const rows=targets[b.type].map(key=>{
    const source=b.bindings?.[key] || ''
    const label=labels[key]
    const option=(value:string,title:string)=>'<option value="'+esc(value)+'"'+(value===source?' selected':'')+'>'+esc(value.startsWith('field:')?title:bt(title))+'</option>'
    const choices=new Set(keys)
    if (custom(source)) choices.add(source.slice(6))
    const options=option('','Static value')+sources[key].map(id=>option(id,names[id])).join('')+
      '<optgroup label="'+bt('Custom fields')+'">'+[...choices].map(name=>option('field:'+name,name)).join('')+
      option('custom','Enter field key…')+'</optgroup>'
    let preview=''
    if (source) {
      const value=valueFor(site,entry,key,source,ui)
      preview='<span class="binding-status'+(value?'':' missing')+'" role="status">'+
        (value?icon('link',12)+'<span class="truncate">'+esc(value.slice(0,120))+'</span>':bt('Using fallback for this entry'))+'</span>'
    }
    return '<div class="binding-row"><div class="line-between"><label for="binding-'+key+'">'+bt(label+' source')+'</label>'+
      (source?'<button type="button" data-unbind="'+key+'" aria-label="'+bt('Unlink '+label.toLowerCase())+'">'+bt('Unlink')+'</button>':'')+'</div>'+
      '<select id="binding-'+key+'" data-binding="'+key+'">'+options+'</select>'+preview+'</div>'
  })
  return group('Dynamic content',rows.join('')+(b.bindings?
    '<span class="sub binding-note">'+bt('Missing or invalid values use the fallbacks below.')+
      (b.bindings.src?' '+bt('Image fields use local media paths.'):'')+'</span>':''))
}

export function installBindings({right,selected,remember,changed,openDialog}:{
  right:HTMLElement
  selected:()=>Block|undefined
  remember:()=>void
  changed:()=>void
  openDialog:(title:string,html:string,submit:(values:Record<string,string>)=>void)=>void
}) {
  function apply(b:Block|undefined,key:string,value:string) {
    if (!b || b!==selected() || value===(b.bindings?.[key] || '')) return
    const bindings={...b.bindings}
    if (value) bindings[key]=value
    else delete bindings[key]
    const next=Object.keys(bindings).length?bindings:undefined
    if (!validBindings({type:b.type,bindings:next})) return
    remember()
    if (next) b.bindings=next
    else delete b.bindings
    changed()
    right.querySelector<HTMLElement>('[data-binding="'+key+'"]')?.focus()
  }
  right.addEventListener('click',e=>{
    if (!(e.target instanceof Element)) return
    const key=e.target.closest<HTMLElement>('[data-unbind]')?.dataset.unbind
    if (key) apply(selected(),key,'')
  })
  right.addEventListener('change',e=>{
    if (!(e.target instanceof HTMLSelectElement)) return
    const key=e.target.dataset.binding
    if (!key) return
    const b=selected()
    if (!b) return
    if (e.target.value!=='custom') return apply(b,key,e.target.value)
    e.target.value=b.bindings?.[key] || ''
    openDialog(bt('Bind a custom field'),'<label>'+bt('Field key')+'<input name="bindingKey" autofocus required placeholder="project_name"></label>'+
      '<span class="sub">'+bt('Use the exact name from entry settings. Only choose values meant for visitors.')+'</span>',
      ({bindingKey})=>{apply(b,key,'field:'+bindingKey)})
    const input=document.querySelector<HTMLInputElement>('#dialog [name="bindingKey"]')!
    input.oninput=()=>input.setCustomValidity(fieldKey(input.value)?'':'Use a public field key beginning with a letter. Only letters, numbers, underscores and hyphens are allowed.')
  })
}
