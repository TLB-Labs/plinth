import type {Site,Entry} from '../../types/content.ts'
import {required,errorMessage,formValues} from '../admin/manage-ui.ts'
import type {Author,EditorState} from '../../types/admin.ts'
import {t as tr} from '../admin/admin-i18n.ts'
import {rememberImages} from '../editor/editor-images.ts'
import {applyTemplate,templateSelect} from '../design/patterns.ts'
import {attached,termsFor} from './taxonomies.ts'
import {block,section,copy,id} from '../blocks/model.ts'
import {escape as esc} from '../site/render.ts'
import {pickMedia} from '../media/media.ts'
import {appendErrorDetails} from '../editor/error-details.ts'
import {nextSlug,permalink,relink,slugify,postFormats,isPublic} from '../site/content.ts'
import {addressError,childNotice,childPaths,pageParents} from './entry-address.ts'

export function api(path:'site'):Promise<EditorState>
export function api<T=unknown>(path:string,data?:object,method?:string):Promise<T>
export async function api(path:string,data?:object,method=data?'POST':'GET') {
  const site=globalThis.location?.host || 'primary'
  const reportAction=path==='site' || path.startsWith('site?')?'load':path==='draft'?'draft':path==='publish'?(data && 'pageId' in data && data.pageId?'publishEntry':'publish'):undefined
  try {
    const body=data && JSON.stringify(path==='draft'?{...data,intent:'edit'}:data)
    const response=await fetch('/api/'+path,{method,headers:{'X-Plinth':'editor','Content-Type':'application/json'},body})
    let result
    try {result=await response.json()}
    catch {throw Object.assign(new Error('The server returned an unexpected response.'),{status:response.status})}
    if(!response.ok) {
      const {issue,publication,reason}=path==='draft' || path==='publish'?result||{}:{}
      let detail=result?.error || 'Request failed'
      if(response.status===413 || path==='publish/review' || path==='publish' && response.status===409) detail=tr(detail)
      if(issue) detail=tr('{plugin} failed during {phase}. Ask the operator to check the plugin and restart after file changes.',
        {plugin:issue.id,phase:tr(issue.phase)})
      else if(reason || path==='plugin-recovery') detail=tr(reason || detail)
      const message=issue || publication?site+' · '+detail+(publication?' '+tr(publication):''):detail
      throw Object.assign(new Error(message),{status:response.status,publication})
    }
    if(path==='publish' && !Number.isInteger(result?.version)) throw Object.assign(new Error('The server returned an unexpected response.'),{status:response.status})
    if(path==='site' || path.startsWith('site?')) {
      if(response.headers.has('X-Plinth-Recovery')) result.recoveryKey=response.headers.get('X-Plinth-Recovery')
      rememberImages(result.imageSizes||[])
    }
    return result
  } catch(error) {
    if(reportAction && error instanceof Error) {
      Object.assign(error,{reportAction})
      if(path==='publish' && !('publication' in error && error.publication)) {
        error.message=site+' · '+tr('Publication not confirmed. The previous page may still be public. Check the live site and History before trying again.')+
          (error instanceof TypeError?'':' '+error.message)
      }
    }
    throw error
  }
}
export function localDate(iso:string|number|undefined,timezone?:string) {
  if(iso===undefined || iso==='') return ''
  const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  const parts=Object.fromEntries(fmt.formatToParts(new Date(iso)).map(part=>[part.type,part.value]))
  return parts.year+'-'+parts.month+'-'+parts.day+'T'+parts.hour+':'+parts.minute
}
export function utcDate(input:string,timezone?:string) {
  if(!input) return ''
  const expected=Date.parse(input+'Z')
  let time=expected
  for(let i=0;i<3;i++) {
    const local=localDate(time,timezone)
    if(local===input) return new Date(time).toISOString()
    time+=expected-Date.parse(local+'Z')
  }
  throw Error(tr('This local time does not exist. Check the clock change in {timezone}.',{timezone:timezone || "UTC"}))
}
const option=(value:string|undefined,label:string,selected?:string)=>'<option value="'+esc(value)+'" '+(selected===value?'selected':'')+'>'+esc(label)+'</option>'
const input=(name:string,label:string,value='',extra='')=>'<label>'+esc(label)+'<input name="'+name+'" value="'+esc(value)+'" '+extra+'></label>'
const textArea=(name:string,label:string,value='')=>'<label>'+esc(label)+'<textarea rows="3" name="'+name+'">'+esc(value)+'</textarea></label>'
const selectedTerms=(site:Site,p:Entry,key:'categories'|'tags')=>(p[key]||[]).map(slug=>site[key]?.find(t=>t.slug===slug)?.name || slug).join(', ')
const flag=(key:string,label:string,checked?:boolean)=>'<label class="entry-flag"><input name="'+key+'" type="checkbox" '+(checked?'checked':'')+'>'+esc(label)+'</label>'
function termValues(site:Site,name:string,raw:string,editable:boolean) {
  const terms:string[]=[]
  const items=termsFor(site,name)
  for(const label of raw.split(',').map(value=>value.trim()).filter(Boolean)) {
    const slug=slugify(label)
    let term=items.find(t=>t.slug===slug || t.name.toLowerCase()===label.toLowerCase())
    if(!term) {
      if(!editable) throw Error(tr('Choose an existing term. Only editors can add new terms.'))
      if(!slug) throw Error(tr('Use the taxonomy screen to assign a URL to “{term}”.',{term:label}))
      term={name:label,slug}
      items.push(term)
      if(name==='categories'||name==='tags') site[name]=items
    }
    if(!terms.includes(term.slug)) terms.push(term.slug)
  }
  return terms
}
export function blankEntry(site:Site,type:string,title:string,authorId:string,parentId?:string) {
  const home=site.pages.find(p=>!p.slug)
  const header=home?.children.find(b=>b.kind==='header')
  const footer=home?.children.find(b=>b.kind==='footer' || b.name==='Footer')
  const body=section(type==='post'?'Article':'Section',[
    block('post-title',{size:56,level:1}),
    ...(type==='post'?[block('post-meta',{date:true,terms:true,author:true})]:[]),
    block('paragraph',{text:'Add your text here.',size:18})
  ])
  const time=new Date().toISOString()
  const page:Entry={id:id(),title,slug:nextSlug(site,title,parentId),type,draft:true,authorId,description:'',createdAt:time,
    children:[...(header?[copy(header)]:[]),body,...(footer?[copy(footer)]:[])]}
  if(type==='post') {
    page.comments=site.settings?.discussion?.posts ?? true
    if(site.settings?.defaultCategory) page.categories=[site.settings.defaultCategory]
    if(site.settings?.defaultFormat) page.postFormat=site.settings.defaultFormat
  }
  return page
}
function fieldRow(key='',value='') {
  return '<div class="entry-field-row"><input aria-label="'+esc(tr('Field name'))+'" name="fieldName" placeholder="'+esc(tr('Key'))+'" value="'+esc(key)+'"><input aria-label="'+esc(tr('Field value'))+'" name="fieldValue" placeholder="'+esc(tr('Value'))+'" value="'+esc(value)+'"><button type="button" data-remove aria-label="'+esc(tr('Remove field'))+'">×</button></div>'
}

export function authorLabel(person:Pick<Author,'name'|'disabled'>) {
  return person.disabled?tr('{name} (deactivated)',{name:person.name}):person.name
}

export function entryDialog({site,user,authors,template}:Pick<EditorState,'site'|'user'|'authors'>&{template?:string},type:string,existing?:Entry) {
  const canReview=['administrator','editor'].includes(user.role)
  const canPublish=user.role!=='contributor'
  const home=existing?.slug===''
  const p=existing || blankEntry(site,type,'',user.id)
  const choices=authors.filter(a=>!a.disabled || a.id===p.authorId)
  if(p.authorId && !choices.some(a=>a.id===p.authorId)) choices.push({id:p.authorId,name:p.authorId==='local'?tr('Site owner'):tr('Former author')})
  const timezone=site.settings?.timezone || 'UTC'
  const dialog=document.createElement('dialog')
  dialog.className='entry-dialog'
  const title=existing ? tr(type==='post'?'Post settings':type==='page'?'Page settings':'Entry settings') :
    type==='post'?tr('New post'):type==='page'?tr('New page'):tr('New {type}',{type:site.types?.find(t=>t.slug===type)?.singular || tr('Entry')})
  const visibility=p.visibility || 'public'
  const defaultStatus=p.pending?'pending':p.draft?'draft':'ready'
  const parents=type==='page' && !home?pageParents(site,p):[]
  const oldParent=p.parentId && !parents.some(row=>row.id===p.parentId)?option(p.parentId,tr('Keep current parent'),p.parentId):''
  dialog.setAttribute('aria-label',title)
  const fieldKeys=site.types?.find(t=>t.slug===type)?.fields || []
  const taxonomies=attached(site,type)
  const fields={...Object.fromEntries(fieldKeys.map(key=>[key,''])),...(p.fields||{})}
  dialog.innerHTML=`<form>
    <header><h2>${esc(title)}</h2><button type="button" data-close aria-label="${esc(tr('Close'))}">×</button></header>
    <div class="entry-tabs"><button type="button" data-pane="general" aria-pressed="true">${esc(tr('General'))}</button><button type="button" data-pane="publish">${esc(tr('Publishing'))}</button><button type="button" data-pane="details">${esc(tr('Details'))}</button><button type="button" data-pane="seo">SEO</button></div>
    <div class="entry-form">
      <div data-section="general">
        ${input('title',tr('Title'),existing?.title,'maxlength="300" autofocus required')}
        ${home?'<small>'+esc(tr('This is your home page.'))+'</small>':input('slug',tr('URL slug'),existing?.slug,'placeholder="'+esc(tr('Generated from title'))+'" maxlength="250"')}
        ${!home && type==='page'?'<label>'+esc(tr('Parent page'))+'<select name="parentId">'+option('',tr('None'),p.parentId)+oldParent+parents.map(row=>option(row.id,row.title+' · '+permalink(site,row),p.parentId)).join('')+'</select></label><small data-entry-path></small>':''}
        ${!existing?templateSelect(site,template):''}
        ${site.templates?.length?'<label>'+esc(tr('Site layout'))+'<select name="layoutId">'+option('',tr('Automatic'),p.layoutId||'')+option('standalone',tr('Use this entry alone'),p.layoutId)+site.templates.filter(t=>t.slug==='custom').map(t=>option(t.id,t.title+(t.enabled?'':' '+tr('(inactive)')),p.layoutId)).join('')+'</select></label>':''}
        ${textArea('excerpt',tr('Excerpt'),p.excerpt)}
        ${canPublish?'<div class="entry-cover"></div>':''}
      </div>
      <div data-section="publish" hidden>
        ${!home?`<label>${esc(tr('Status'))}<select name="state">${option('draft',tr('Draft'),defaultStatus)}${option('pending',tr('In review'),defaultStatus)}${canPublish?option('ready',tr('Ready for publication'),defaultStatus):''}</select></label>`:'<small>'+esc(tr('The home page is always included when publishing.'))+'</small>'}
        ${canReview?'<label>'+esc(tr('Author'))+'<select name="authorId">'+choices.map(a=>option(a.id,authorLabel(a),p.authorId)).join('')+'</select></label>':''}
        ${canPublish && !home?`<label>${esc(tr('Visibility'))}<select name="visibility">${option('public',tr('Public'),visibility)}${option('private',tr('Private'),visibility)}${option('password',tr('Password protected'),visibility)}</select></label>
        <div data-password ${visibility==='password'?'':'hidden'}>${input('password',p.passwordId?tr('New password (blank keeps existing)'):tr('Page password'),'','type="password" maxlength="256" autocomplete="new-password"')}</div>
        ${input('publishAt',tr('Publish date')+' ('+timezone+')',localDate(p.publishAt,timezone),'type="datetime-local"')}
        <small>${esc(tr('A future date schedules this entry after you publish it. Clear the date to publish immediately.'))}</small>`:''}
        ${type==='post'?flag('sticky',tr('Pin this post to the top of lists'),p.sticky):''}
        <label>${esc(tr('Discussion'))}<select name="comments">${option('',tr('Site default'),p.comments===undefined?'':'-')}${option('open',tr('Allow comments'),p.comments===true?'open':'')}${option('closed',tr('Close comments'),p.comments===false?'closed':'')}</select></label>
      </div>
      <div data-section="details" hidden>
        ${type==='post'?'<label>'+esc(tr('Post format'))+'<select name="postFormat">'+postFormats.map(([key,label])=>option(key,tr(label),p.postFormat||'standard')).join('')+'</select></label>':''}
        ${type!=='page'?(['categories','tags'] as const).map(key=>input(key,key==='tags'?tr('Tags'):tr('Categories'),selectedTerms(site,p,key),'list="entry-'+key+'" placeholder="'+esc(tr('Separate names with commas'))+'"')+'<datalist id="entry-'+key+'">'+(site[key]||[]).map(term=>option(term.name,term.name)).join('')+'</datalist>').join('')+
          '<small>'+esc(tr('Separate names with commas'))+'. '+esc(tr(canReview?'New terms will be created automatically.':'Select terms from the existing library.'))+'</small>':''}
        ${taxonomies.map(t=>'<fieldset class="entry-terms"><legend>'+esc(t.name)+'</legend>'+
          (t.terms.length?'<div>'+t.terms.map(term=>'<label class="entry-flag"><input type="checkbox" name="terms-'+t.slug+'" value="'+term.slug+'" '+(p.terms?.[t.slug]?.includes(term.slug)?'checked':'')+'>'+
            esc((term.parent?t.terms.find(parent=>parent.slug===term.parent)?.name+' › ':'')+term.name)+'</label>').join('')+'</div>':'<small>'+esc(tr('No terms yet.'))+'</small>')+
          (canReview?input('new-'+t.slug,tr('Add {name}',{name:t.name}),'','placeholder="'+esc(tr('Separate names with commas'))+'"'):'')+'</fieldset>').join('')}
        <strong>${esc(tr('Custom fields'))}</strong><div class="entry-fields">${Object.entries(fields).map(([k,v])=>fieldRow(k,v)).join('')}</div>
        <button type="button" class="entry-secondary" data-add>+ ${esc(tr('Add a field'))}</button>
      </div>
      <div data-section="seo" hidden></div>
    </div>
    <div class="entry-children" role="status" tabindex="0" hidden></div>
    <div role="alert" id="entry-error" class="entry-error"></div>
    <footer><button type="button" data-close class="entry-secondary">${esc(tr('Cancel'))}</button><button class="entry-primary">${esc(tr('Save'))}</button></footer></form>`
  document.body.append(dialog)
  const form=required<HTMLFormElement>(dialog,'form')
  const error=required(dialog,'.entry-error')
  let image=p.featuredImage || '',alt=p.imageAlt || ''
  let searchPanel:ReturnType<typeof import('./search-panel.ts').mountSearchPanel> | undefined
  function show(name:string) {
    dialog.classList.toggle('entry-search',name==='seo')
    dialog.querySelectorAll<HTMLElement>('[data-pane]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.pane===name)))
    dialog.querySelectorAll<HTMLElement>('[data-section]').forEach(el=>el.hidden=el.dataset.section!==name)
    required(dialog,'.entry-form').scrollTop=0
    if(name==='seo') void loadSearchPanel()
  }
  async function loadSearchPanel() {
    try {
      const {mountSearchPanel}=await import('./search-panel.ts')
      searchPanel??=mountSearchPanel(required(form,'[data-section=seo]'),site,p)
      const values=formValues(form)
      const title=values.title.trim() || tr('Page title')
      let publishAt=p.publishAt
      try {if(values.publishAt!==undefined) publishAt=utcDate(values.publishAt,timezone)} catch {}
      const category=values.categories?.split(',')[0].trim()
      const slug=category && (site.categories?.find(t=>t.name.toLowerCase()===category.toLowerCase() || t.slug===category)?.slug || slugify(category))
      searchPanel({...p,title,publishAt,slug:home?'':values.slug.trim() || nextSlug(site,title,values.parentId),parentId:values.parentId,
        authorId:values.authorId || p.authorId,categories:slug?[slug]:site.settings?.defaultCategory?[site.settings.defaultCategory]:[],
        visibility:values.visibility==='password'||values.visibility==='private'?values.visibility:'public',
        excerpt:values.excerpt.trim(),featuredImage:image,imageAlt:alt})
    } catch(err) {error.textContent=errorMessage(err)}
  }
  function cover() {
    const el=dialog.querySelector('.entry-cover')
    if(!el) return
    el.innerHTML=(image?'<img src="'+esc(image)+'" alt="">':'')+'<div><button type="button" class="entry-secondary" data-cover>'+(image?tr('Replace'):tr('Set featured image'))+'</button>'+
      (image?'<button type="button" data-clear>'+esc(tr('Remove'))+'</button></div>'+input('alt',tr('Image description'),alt):'</div>')
  }
  cover()
  function previewAddress() {
    const label=form.querySelector<HTMLElement>('[data-entry-path]')
    if(!label) return
    const values=formValues(form)
    const parentId=values.parentId || ''
    const row={...p,parentId,slug:values.slug.trim() || nextSlug(site,values.title,parentId)}
    const path=permalink(site,row)
    label.textContent=path
    const changed=path!==permalink(site,p)
    const notice=required(form,'.entry-children')
    const warnings:string[]=[]
    if(existing && (changed || values.state!=='ready' || values.visibility!=='public' || values.publishAt)) {
      const pages=site.pages.map(item=>item.id===p.id?row:item)
      const children=childNotice(childPaths({...site,pages},new Set([p.id])))
      if(children) warnings.push(children)
    }
    const parent=site.pages.find(page=>page.id===parentId)
    if(parent && !isPublic(parent) && values.state==='ready' && values.visibility==='public')
      warnings.push(tr('This public address includes a parent that is not public.')+' '+path)
    const message=warnings.join(' ')
    if(notice.textContent!==message) notice.textContent=message
    notice.hidden=!message
  }
  previewAddress()
  form.oninput=e=>{
    if(!(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement)) return
    if(e.target.name==='visibility') required(dialog,'[data-password]').hidden=e.target.value!=='password'
    if(e.target.name==='alt') alt=e.target.value
    if(['title','slug','parentId','visibility','state','publishAt'].includes(e.target.name)) previewAddress()
    if(e.target.name==='slug') e.target.removeAttribute('aria-invalid')
  }
  form.addEventListener('invalid',e=>{if(e.target instanceof Element) show(e.target.closest<HTMLElement>('[data-section]')!.dataset.section!)},true)
  form.onclick=async e=>{
    const target=e.target instanceof Element && e.target.closest('button')
    if(!target) return
    if(target.hasAttribute('data-close')) dialog.close()
    if(target.dataset.pane) show(target.dataset.pane)
    if(target.hasAttribute('data-add')) required(dialog,'.entry-fields').insertAdjacentHTML('beforeend',fieldRow())
    if(target.hasAttribute('data-remove')) target.closest('.entry-field-row')?.remove()
    if(target.hasAttribute('data-cover')) {
      const item=await pickMedia()
      if(item) {image=item.src;alt=item.alt;cover()}
    }
    if(target.hasAttribute('data-clear')) {image='';alt='';cover()}
  }
  dialog.showModal()
  return new Promise<{site:Site,id:string}|null>(resolve=>{
    dialog.onclose=()=>{dialog.remove();resolve(null)}
    form.onsubmit=async e=>{
      e.preventDefault()
      const save=required<HTMLButtonElement>(form,'.entry-primary')
      if(save.disabled) return
      save.disabled=true
      error.textContent=''
      const values=formValues(form)
      const next=structuredClone(site)
      const entry=existing ? next.pages.find(row=>row.id===p.id)! : p
      try {
        entry.title=values.title.trim()
        if(!entry.title) throw Error(tr('Enter a title.'))
        if(!home) {
          if(type==='page') entry.parentId=values.parentId||''
          entry.slug=values.slug.trim() || nextSlug(next,entry.title,entry.parentId)
          entry.draft=values.state!=='ready'
          entry.pending=values.state==='pending'
          entry.visibility=values.visibility==='password'||values.visibility==='private'?values.visibility:'public'
          entry.publishAt=utcDate(values.publishAt,timezone)
        }
        if(values.layoutId) entry.layoutId=values.layoutId
        else delete entry.layoutId
        entry.authorId=values.authorId || entry.authorId || user.id
        if(type!=='page') for(const kind of ['categories','tags'] as const) entry[kind]=termValues(next,kind,values[kind],canReview)
        if(taxonomies.length) {
          const data=new FormData(form)
          entry.terms={}
          for(const t of taxonomies) {
            const existing=data.getAll('terms-'+t.slug).filter(value=>typeof value==='string')
            const added=termValues(next,t.slug,values['new-'+t.slug]||'',canReview)
            if(existing.length || added.length) entry.terms[t.slug]=[...new Set([...existing,...added])]
          }
        }
        if(type==='post') {
          entry.sticky=!!values.sticky
          entry.postFormat=values.postFormat
          if(!entry.categories?.length && next.settings?.defaultCategory) entry.categories=[next.settings.defaultCategory]
        }
        if(values.comments) entry.comments=values.comments==='open'
        else delete entry.comments
        entry.excerpt=values.excerpt.trim()
        if(searchPanel) {
          if(values.description!==undefined) entry.description=values.description.trim()
          if(values.seoTitle!==undefined) entry.seoTitle=values.seoTitle.trim()
          for(const key of ['focusPhrase','socialTitle','socialDescription'] as const) {
            if(values[key]?.trim()) entry[key]=values[key].trim()
            else delete entry[key]
          }
          entry.canonicalUrl=values.canonicalUrl.trim()
          entry.noIndex=!!values.noIndex
          entry.noFollow=!!values.noFollow
        }
        entry.featuredImage=image
        entry.imageAlt=alt
        entry.fields={}
        for(const row of form.querySelectorAll('.entry-field-row')) {
          const key=required<HTMLInputElement>(row,'[name=fieldName]').value.trim()
          const value=required<HTMLTextAreaElement>(row,'[name=fieldValue]').value
          if(!key && !value) continue
          if(!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(key) || Object.hasOwn(entry.fields,key)) throw Error(tr('Use unique field keys beginning with a letter.'))
          entry.fields[key]=value
        }
        if(!home) {
          const issue=addressError(next,entry)
          if(issue) {
            show('general')
            const field=required(form,'[name=slug]')
            field.setAttribute('aria-invalid','true')
            field.setAttribute('aria-describedby','entry-error')
            field.focus()
            throw Error(issue)
          }
        }
        if(entry.visibility==='password') {
          if(values.password) entry.passwordId=(await api<{id:string}>('protection',{password:values.password})).id
          if(!entry.passwordId) throw Error(tr('Set a password on the Publishing tab.'))
        } else delete entry.passwordId
        if(!existing && values.template) applyTemplate(next,entry,values.template,user.role==='administrator')
        if(!existing) next.pages.push(entry)
        else relink(next,site)
        resolve({site:next,id:entry.id})
        dialog.close()
      } catch(err) {
        error.textContent=errorMessage(err)
        appendErrorDetails(error,err,'entry')
        save.disabled=false
      }
    }
  })
}

export async function revisionDialog(site:Site,page:Entry,onRestore:(page:Entry)=>unknown) {
  const {openRevisions}=await import('./revisions.ts')
  return openRevisions(site,page,onRestore,api)
}
