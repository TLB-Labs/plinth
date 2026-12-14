import type {MediaItem} from '../../types/admin.ts'
import type {Original,MappingKey,Options,ImportReport,ExportReport} from '../../types/transfer.ts'
import {required,errorMessage} from './manage-ui.ts'
import { escape as esc } from '../site/render.ts'

type LocalFiles={files:File[],pending:Map<string,MediaItem>}
type FileMatch={record:Original,file?:File,reason?:string,via?:string}
const icon = (name:string) => `<i aria-hidden="true" style="--tr-icon:url(/icons/${name}.svg)"></i>`
const count = (n=0,one:string,many:string) => n + ' ' + (n===1 ? one : many)

function choices({mapping:m}:ImportReport,options:Options) {
  if(!m) return ''
  const select=(kind:MappingKey,key:string|number,label:string,values:string[][])=>`<label>${esc(label)}<select data-map="${kind}" data-key="${esc(key)}">
    ${values.map(([id,name])=>`<option value="${esc(id)}" ${options[kind]?.[key]===id?'selected':''}>${esc(name)}</option>`).join('')}</select></label>`
  const check=(key:'fields'|'menus'|'comments'|'filenames',label:string,value='')=>`<label class="tr-check"><input type="checkbox" data-map="${key}" value="${esc(value)}"
    ${(value?options.fields?.includes(value):options[key])?'checked':''}>${esc(label)}</label>`
  return `<details class="tr-options"><summary>WordPress import options</summary>
    <div class="tr-fields">
      ${m.authors.length?'<h3>Assign authors</h3><p>Keep the original byline or assign an existing writer. No account will be created.</p>':''}
      ${m.authors.map((name,i)=>select('authors',i,name,[['','Me · keep original byline'],...m.users.map(u=>[u.id,u.name+' · '+u.role])])).join('')}
      ${m.types.length?'<h3>Custom content types</h3>':''}
      ${m.types.map(name=>select('types',name,name,[['','Skip'],[':create','Create '+name],['post','Posts'],['page','Pages'],...m.destinations.map(t=>[t.slug,t.name])])).join('')}
      ${m.taxonomies.length?'<h3>Custom taxonomies</h3><p>Keep native terms or convert to prefixed categories or tags. Existing taxonomies only accept attached content types.</p>':''}
      ${m.taxonomies.map(key=>select('taxonomies',key,key,[['','Skip'],[':create','Create '+key],
        ...m.native.map(t=>[t.slug,t.name+' · '+t.types.join(', ')]),['categories','Categories'],['tags','Tags']])).join('')}
      ${m.fields.length?'<h3>Plain text custom fields</h3><p>Only select fields you trust. Review their values before publishing.</p>':''}
      ${m.fields.map(key=>check('fields',key,key)).join('')}
      ${m.menuCount || m.blockMenus?`<h3>Navigation menus</h3>${check('menus','Import inactive menus')}
        <p>${[m.menuCount && count(m.menuCount,'classic link','classic links'),m.blockMenus && count(m.blockMenus,'block-theme menu','block-theme menus')].filter(Boolean).join(' · ')}.
        Only public entries in this import, their archives and checked custom links are eligible. The primary menu stays unchanged.
        ${m.blockMenus?'Navigation blocks can reference the new menus in the draft.':''}</p>`:''}
      <h3>Media and comments</h3>
      ${check('filenames','Match unique filenames in the local media library')}
      ${m.commentCount?check('comments','Import eligible comments as anonymous, pending moderation'):''}
      <button type="button" data-recheck>Update preview</button>
    </div></details>`
}

function summary(report:ImportReport,options:Options) {
  if(report.blocked) {
    const {conflicts,children,links,menus}=report.blocked
    const list=(heading:string,items:string[])=>items.length?
      `<h3>${esc(heading)}</h3><ul>${items.map(item=>`<li>${esc(item)}</li>`).join('')}</ul>`:''
    return `<p class="tr-warning" role="alert"><strong>WordPress import blocked.</strong> No entries, comments or menus were saved.
      Files already uploaded remain in Media.</p>
      <p>Plinth needs a unique slug for each entry, even under different parents or across content types.
      Resolve the conflicts in the source or change the selection, then preview again.</p>
      ${conflicts.map(({reason,sources})=>list(reason,sources)).join('')}
      ${list('Affected child pages',children)}${list('Affected content links',links)}${list('Affected menu links',menus)}`
  }
  const {added,skipped,unsupported,protected:locked,reassigned,replaced,terms,entries,format} = report
  const assignments=Object.entries(options.authors || {}).filter(([,id])=>id).map(([i,id])=>
    report.mapping?.authors[Number(i)]+' → '+report.mapping?.users.find(u=>u.id===id)?.name)
  const messages = [
    replaced && `This replaces the current draft (${count(replaced,'entry','entries')}) and the site configuration. Cookie consent and page counts start off. Any imported Tag Manager ID is removed. Download a JSON copy first.`,
    locked && `${count(locked,'protected entry will become a private draft','protected entries will become private drafts')}. Set a new password before making protected content available.`,
    reassigned && `${count(reassigned,'entry has an unavailable author','entries have unavailable authors')}. Imported drafts will be assigned to you.`,
    report.homeReassigned && 'The homepage author is unavailable. The homepage will stay public and be assigned to you.',
    unsupported && `${count(unsupported,'WordPress item','WordPress items')} skipped because the type is unsupported or unselected.`,
    report.blockMenus && !options.menus && `${count(report.blockMenus,'block-theme menu','block-theme menus')} found. Choose Import inactive menus to review eligible links.`,
    report.skippedBlockMenus && `${count(report.skippedBlockMenus,'block-theme menu','block-theme menus')} omitted. Hidden, protected, malformed, duplicate, unnamed and empty menus are skipped.`,
    report.promotedSubmenus && `${count(report.promotedSubmenus,'submenu label','submenu labels')} without a destination omitted. Eligible child links move up one level per omitted label.`,
    report.missingMenuReferences && `${count(report.missingMenuReferences,'navigation block','navigation blocks')} omitted. Only references to menus newly imported from this file can be linked.`,
    report.skippedPatterns && `${count(report.skippedPatterns,'pattern','patterns')} skipped. Only published, unprotected patterns with unique IDs and recoverable content can transfer.`,
    report.missingPatterns && `${count(report.missingPatterns,'pattern reference','pattern references')} omitted because the target is unavailable, circular or invalid, or the instance uses content overrides.`,
    report.detachedPatterns && `${count(report.detachedPatterns,'pattern reference','pattern references')} converted to editable copies. Nested patterns, unsynced or partially synced patterns and conflicts with local edits stay separate.`,
    report.existingMenus && `${count(report.existingMenus,'same-name menu','same-name menus')} kept unchanged.`,
    report.skippedLinks && `${count(report.skippedLinks,'menu item','menu items')} omitted. Hidden or skipped targets, unsafe URLs, duplicates, unsupported blocks, labels without links and branches with missing parents or more than six levels are excluded.`,
    report.held && `${count(report.held,'entry','entries')} with a custom type or selected custom fields will stay in draft until reviewed.`,
    report.skippedFields && `${count(report.skippedFields,'metadata value','metadata values')} skipped. Private, structured and unselected fields are omitted.`,
    report.conflicts?.length && 'Kept existing taxonomies with conflicting hierarchies and skipped their imported assignments ('+report.conflicts.join(', ')+').',
    report.skippedTaxonomies && `${count(report.skippedTaxonomies,'taxonomy assignment','taxonomy assignments')} skipped.`,
    report.removed && `${count(report.removed,'unsupported HTML element','unsupported HTML elements')} removed.`,
    report.malformedBlocks && `${count(report.malformedBlocks,'invalid block setting','invalid block settings')} ignored. Check the recovered content.`,
    report.unsupportedBlocks && `${count(report.unsupportedBlocks,'unsupported block','unsupported blocks')} converted to readable content where available. Dynamic output may be missing.`,
    report.unmatched && `${count(report.unmatched,'media reference','media references')} unmatched. Safe links may remain. Upload missing files separately.`,
    report.mapping?.commentCount && `${count(report.comments,'comment','comments')} pending and ${report.mapping.commentCount-(report.comments || 0)} skipped. ${count(report.flattened,'reply','replies')} moved to the top thread. Names, contact details and links to user accounts are discarded. Review the text before approving.`
  ].filter(Boolean)
  return `<h3>${esc(format)} preview</h3>
    <p>${count(added,'entry','entries')} to import · ${report.mapping?count(skipped,'previously imported entry','previously imported entries'):count(skipped,'conflict','conflicts')} skipped${terms ? ' · '+count(terms,'term or schema change','term or schema changes') : ''}</p>
    ${report.mapping?`<p>${count(report.rewritten,'internal link','internal links')} updated · ${count(report.customFields,'field','fields')} copied · ${count(report.matched,'local media reference','local media references')}. Importing the draft creates no additional media files. Shortcodes and plugin layouts may need editing.</p>`:''}
    ${report.menus?.length?`<p>${count(report.menuLinks,'link','links')} in new menus · ${esc(report.menus.join(' · '))}. The primary menu stays unchanged. Check links in Navigation before publishing.</p>`:''}
    ${report.menuReferences?`<p>${count(report.menuReferences,'navigation block','navigation blocks')} linked to new menus. These menus can appear when you publish the imported content.</p>`:''}
    ${report.patterns || report.keptPatterns?`<p>Patterns · ${(report.patterns || 0)-(report.localPatterns || 0)} new synced · ${report.localPatterns} new unsynced · ${report.keptPatterns} kept unchanged · ${count(report.linkedPatterns,'synced instance','synced instances')}. Review them in Patterns.</p>`:''}
    ${report.layouts?`<p>${count(report.layouts,'layout section','layout sections')} recovered. Check column widths, cover images and theme styles before publishing.</p>`:''}
    ${report.createdTaxonomies?.length?`<p>New taxonomies include ${esc(report.createdTaxonomies.join(', '))}.</p>`:''}
    ${report.createdTypes?.length?`<p>New types include ${esc(report.createdTypes.join(', '))}.</p>`:''}
    ${assignments.length?`<p>Author assignments · ${esc(assignments.join(' · '))}</p>`:''}
    ${report.files?.length?`<details><summary>Check matched media (${report.files.length})</summary><ul>${report.files.map(f=>`<li>${esc(f.name)}<span>${esc(f.src)}</span></li>`).join('')}</ul></details>`:''}
    ${messages.map(message=>`<p class="tr-warning">${esc(message)}</p>`).join('')}
    ${entries.length ? `<details><summary>View ${added>entries.length ? 'first '+entries.length : 'entries'}</summary>
    <ul>${entries.map(entry=>`<li><strong>${esc(entry.title)}</strong><span>${esc(entry.type)} · ${esc(entry.url)}</span></li>`).join('')}</ul></details>` : ''}
    ${added || terms || report.menus?.length || report.patterns ? `<label class="tr-check"><input type="checkbox" required>
      ${replaced ? 'I understand this replaces the current draft, including settings and all existing content.' : 'I have reviewed the changes to the draft.'}</label>
      <button type="button" class="tr-apply" disabled>${replaced ? 'Replace draft' : 'Import into draft'}</button>` : '<p>No changes to import.</p>'}`
}

function exportOptions(details:HTMLDetailsElement) {
  const body=required(details,'div')
  let request=0
  async function update() {
    const current=++request
    const form=body.querySelector('form')
    const params=new URLSearchParams()
    if(form) for(const [key,value] of new FormData(form)) if(typeof value==='string') params.append(key,value)
    const notice=required(body,'[role=status]')
    notice.textContent='Checking selection…'
    try {
      const response=await fetch('/api/transfer/wxr-preview?'+params)
      const result:ExportReport=await response.json()
      if(current!==request) return
      if(!response.ok) throw Error(result.error || 'Could not preview this export.')
      if(!form) {
        const {types,categories,authors,fields}=result.options
        const select=(key:string,label:string,list:string[][])=>`<label>${label}<select name="${key}">${list.map(([value,name])=>
          `<option value="${esc(value)}">${esc(name)}</option>`).join('')}</select></label>`
        const check=(key:string,label:string,value='1')=>`<label class="tr-check"><input type="checkbox" name="${key}" value="${esc(value)}">${esc(label)}</label>`
        notice.insertAdjacentHTML('beforebegin',`<form>
          ${select('type','Content type',[[':standard','Posts and pages'],[':all','All types'],...types])}
          ${select('status','Draft status',[['','Any status'],['publish','Ready'],['draft','Draft'],['pending','In review'],['future','Scheduled'],['private','Private'],['protected','Protected'],['trash','Trash']])}
          ${select('category','Category and descendants',[['','Any category'],...categories])}
          ${select('author','Assigned author',[['','Any author'],...authors])}
          <label>From<input name="from" type="date"></label><label>Through<input name="to" type="date"></label>
          <fieldset><legend>Also include</legend>
            ${check('attachments','Referenced media links and attachment metadata')}
            ${check('taxonomies','Custom taxonomies and term trees')}
            ${check('menus','Classic menus with eligible links')}
            ${check('comments','Approved public comments as anonymous guests')}
          </fieldset>
          ${fields.length?`<fieldset><legend>Plain text custom fields</legend>${fields.map(key=>check('field',key,key)).join('')}</fieldset>`:''}
        </form><p>Dates use the site timezone. Media files stay on this site. Check field values and comment text for personal details before sharing.</p>`)
        body.querySelector('form')!.onchange=update
        body.querySelector('form')!.onsubmit=event=>{event.preventDefault();update()}
      }
      notice.innerHTML=`<strong>${count(result.entries,'entry','entries')}</strong> · ${count(result.attachments,'attachment','attachments')} · ${count(result.terms,'term','terms')} · ${count(result.fields,'field','fields')} · ${count(result.comments,'comment','comments')}
        ${result.menus.length?`<span>${count(result.menuLinks,'menu link','menu links')} · ${esc(result.menus.join(' · '))}</span>`:''}
        ${result.skippedLinks?`<span class="tr-warning">${count(result.skippedLinks,'menu link','menu links')} omitted. Only selected public destinations, matching archives and checked custom links transfer. Select custom taxonomies to include their archives.</span>`:''}
        ${result.missing?`<span class="tr-warning">${count(result.missing,'missing or trashed file','missing or trashed files')} omitted.</span>`:''}
        ${result.protected?`<span class="tr-warning">${count(result.protected,'protected entry','protected entries')} included as drafts without passwords.</span>`:''}
        ${result.entries || result.menus.length?`<a href="/api/transfer/wxr?${esc(params.toString())}" download>Download selected XML</a>`:''}`
    } catch(error) {
      if(current===request) notice.textContent=errorMessage(error)
    }
  }
  details.ontoggle=()=>{if(details.open) update()}
}

// Only compare paths in this browser. Never send a directory listing or an
// unselected original to the server.
export function matchOriginals<F extends Pick<File,'name'|'size'|'webkitRelativePath'>&{type?:string}>(records:Original[],files:F[]) {
  const paths=new Map<string,F|null>(), loose=new Map<string,F|null>(), expected=new Map<string,Original|null>()
  function add<T>(map:Map<string,T|null>,key:string,value:T) {
    if(!map.has(key)) map.set(key,value)
    else if(map.get(key)!==value) map.set(key,null)
  }
  for(const record of records) add(expected,record.path,record)
  for(const file of files) {
    if(!file.webkitRelativePath) {add(loose,file.name.normalize('NFC'),file);continue}
    const parts=file.webkitRelativePath.normalize('NFC').split('/')
    if(parts.some(part=>!part || part.startsWith('.') || part.includes('\\'))) continue
    const root=parts.lastIndexOf('uploads')
    const path=parts.slice(root>=0?root+1:1).join('/')
    add(paths,path,file)
    if(root<0 && /^\d{4}$/.test(parts[0])) add(paths,parts.join('/'),file)
  }
  const limits={image:8,audio:64,video:128,document:32}
  return records.map(record=>{
    const name=record.path.split('/').pop()!
    const direct=paths.has(record.path)
    const file=direct?paths.get(record.path):loose.get(name)
    if(!expected.get(record.path) || file===null || file && !direct && !record.unique)
      return {record,reason:'Ambiguous name. Choose the matching uploads folder.'}
    if(!file) return {record,reason:'No matching file'}
    const limit=limits[record.kind]
    if(!file.size || file.size>limit*1024*1024) return {record,reason:!file.size?'Empty file':'Over '+limit+' MiB'}
    if(file.type && !['application/octet-stream','application/ogg'].includes(file.type) &&
      (record.kind==='document'?file.type!=='application/pdf':!file.type.startsWith(record.kind+'/')))
      return {record,reason:'Different file type'}
    return {record,file,via:direct?'Exact path':'Unique filename'}
  })
}

async function writeMedia(path:string,body:BodyInit):Promise<MediaItem> {
  const response=await fetch('/api/'+path,{method:'POST',headers:{'X-Plinth':'editor'},body})
  const result=await response.json()
  if(!response.ok) throw Error(result.error || 'Could not save the file.')
  return result
}

function originalsPanel(root:HTMLElement,records:Original[],state:LocalFiles,upload:(rows:FileMatch[])=>Promise<void>) {
  root.innerHTML=`<h3>Local WordPress originals</h3>
    <p>${count(records.length,'referenced attachment','referenced attachments')} missing from the library. Choose the WordPress uploads folder to match year and month, or choose files with unique names. Matching happens in your browser.</p>
    <div class="tr-choosers"><label>Uploads folder<input type="file" webkitdirectory multiple></label>
      <label>Individual files<input type="file" multiple></label></div><div class="tr-comparison"></div>`
  const pickers=root.querySelectorAll('input')
  if(!Reflect.has(pickers[0],'webkitdirectory')) pickers[0].parentElement!.hidden=true
  for(const input of pickers) input.onchange=()=>{
    if(!input.files?.length) return
    state.files=[...input.files]
    for(const other of pickers) if(other!==input) other.value=''
    compare()
  }
  const panel=required(root,'.tr-comparison')
  function compare() {
    const rows=matchOriginals(records,state.files)
    const matches=rows.filter(row=>row.file || state.pending.has(row.record.id))
    const missing=rows.filter(row=>!row.file && !state.pending.has(row.record.id))
    let page=0
    function show() {
      const batch=matches.slice(page*50,page*50+50)
      panel.innerHTML=`<p role="status">${state.files.length?count(matches.length,'match','matches')+' · '+count(missing.length,'not matched','not matched')+'. Only checked files will be uploaded.':''}</p>
        ${missing.length?`<details><summary>${state.files.length?'Unmatched originals':'Expected paths'} (${missing.length})</summary>
          <ul>${missing.map(({record,reason})=>'<li>'+esc(record.path)+(state.files.length?'<span>'+esc(reason)+'</span>':'')+'</li>').join('')}</ul></details>`:''}
        ${batch.length?`<p class="tr-warning">Uploads create public file URLs immediately, even if you cancel the draft import. Check the files and metadata for private information first.</p>
          <label class="tr-check"><input type="checkbox" data-all>Select this page (${batch.length})</label>
          <ul>${batch.map(({file,record:r,via},index)=>{
            const pending=state.pending.get(r.id)
            return `<li><label class="tr-check"><input type="checkbox" data-row="${index}">${esc(r.path)}</label>
              <span>${pending?'Retry metadata · '+esc(pending.src):via+' · '+esc(file!.webkitRelativePath || file!.name)+' · '+Math.ceil(file!.size/1024)+' KiB'}</span>
              <details><summary>Metadata</summary><p>Title · ${esc(r.title || r.path.split('/').pop())}</p><p>Alt · ${esc(r.alt || '—')}</p>
                <p>Caption · ${esc(r.caption || '—')}</p><p>Description · ${esc(r.description || '—')}</p></details></li>`
          }).join('')}</ul>
          <div class="tr-run">${matches.length>50?`<button type="button" data-back ${page?'':'disabled'}>Previous</button>
            <span>${page+1} / ${Math.ceil(matches.length/50)}</span><button type="button" data-forward ${(page+1)*50<matches.length?'':'disabled'}>Next</button>`:''}
            <button type="button" data-upload disabled>Upload selected originals</button></div>`:''}`
      if(!batch.length) return
      const selected=()=>[...panel.querySelectorAll<HTMLInputElement>('[data-row]:checked')].map(input=>batch[Number(input.dataset.row)])
      const all=required<HTMLInputElement>(panel,'[data-all]'), run=required<HTMLButtonElement>(panel,'[data-upload]')
      panel.onchange=event=>{
        if(event.target===all) for(const el of panel.querySelectorAll<HTMLInputElement>('[data-row]')) el.checked=all.checked
        const n=selected().length
        run.disabled=!n
        all.checked=n===batch.length
        all.indeterminate=n>0 && n<batch.length
      }
      if(matches.length>50) {
        required(panel,'[data-back]').onclick=()=>{page--;show()}
        required(panel,'[data-forward]').onclick=()=>{page++;show()}
      }
      run.onclick=()=>upload(selected())
    }
    show()
  }
  compare()
}

export function mountTransfer(root:HTMLElement,onImported?:(result:ImportReport)=>unknown) {
  const tool = document.createElement('section')
  tool.className = 'plinth-transfer'
  tool.innerHTML = `<h1>Tools</h1>
    <section><h2>${icon('download')}Export draft</h2>
      <p>Exports include unpublished and private content. Keep the files secure.</p>
      <div class="tr-export"><div><h3>Plinth JSON</h3><p>Pages, posts, editable blocks, terms and site settings. Media files, accounts and history are separate.</p></div>
        <a href="/api/transfer/json" download>Download JSON</a></div>
      <div class="tr-export"><div><h3>WordPress XML</h3><p>Posts and pages in WXR format. Select options below for custom types, media, menus and comments.</p></div>
        <a href="/api/transfer/wxr" download>Download XML</a></div>
      <details class="tr-wxr"><summary>WordPress export options</summary>
        <div><p role="status"></p></div></details>
    </section>
    <section><h2>${icon('upload')}Import content</h2>
      <p>Choose a UTF-8 WordPress WXR or Plinth JSON export up to 34 MiB. Imports save a draft. Your published site stays unchanged.</p>
      <p>External media is never downloaded. Preview WordPress XML to match local originals. WordPress authors are credited without creating accounts.</p>
      <form>
        <label>Export file<input required type="file" accept=".xml,.wxr,.json,application/xml,text/xml,application/json"></label>
        <label>Existing content<select><option value="merge">Merge and skip matching entries</option>
          <option value="replace">Replace entire draft (Plinth JSON only)</option></select></label>
        <button type="submit">Preview import</button>
      </form>
      <p role="status"></p><div class="tr-progress"></div><div class="tr-preview"></div>
    </section>`
  root.replaceChildren(tool)
  const $ = <T extends HTMLElement=HTMLElement>(selector:string) => required<T>(tool,selector)
  const form = $<HTMLFormElement>('form'), file = $<HTMLInputElement>('input[type=file]'), mode = $<HTMLSelectElement>('select')
  const preview = $('.tr-preview'), notice = $('form + [role=status]')
  const progress=$('.tr-progress'), local:LocalFiles={files:[],pending:new Map()}
  exportOptions($<HTMLDetailsElement>('.tr-wxr'))
  let options:Options={}
  function reset() {
    options={}
    local.files=[]
    local.pending.clear()
    progress.replaceChildren()
    preview.replaceChildren()
    notice.textContent = ''
  }
  form.onchange=reset
  async function upload(rows:FileMatch[]) {
    if(!rows.length || rows.length>50) return
    for(const control of form.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,button,select')) control.disabled=true
    preview.replaceChildren()
    let stopped=false, saved=0
    const errors=[]
    progress.innerHTML='<progress value="0" max="'+rows.length+'" aria-label="Upload progress"></progress><button type="button">Stop after this file</button>'
    const stop=progress.querySelector('button')!
    stop.onclick=()=>{stopped=true;stop.disabled=true}
    for(const [i,{file,record}] of rows.entries()) {
      if(stopped || !tool.isConnected) break
      notice.textContent='Saving '+(i+1)+' of '+rows.length+' · '+record.path
      try {
        let item=local.pending.get(record.id)
        if(!item) {
          if(!file) throw Error('Choose the matching file again.')
          item=await writeMedia('uploads?name='+encodeURIComponent(file.name),file)
          local.pending.set(record.id,item)
        }
        if(item.kind!==record.kind) {
          local.pending.delete(record.id)
          local.files=local.files.filter(other=>other!==file)
          throw Error('Saved as '+item.kind+' at '+item.src+'. Wrong file type. Review it in Media.')
        }
        const {alt,caption,description}=record
        await writeMedia('media/'+item.id,JSON.stringify({title:record.title || item.title,alt,caption,description}))
        options.originals ||= {}
        options.originals[record.id]=item.src
        local.pending.delete(record.id)
        saved++
      } catch(error) {
        const pending=local.pending.get(record.id)
        errors.push(record.path+' — '+(pending?'File already uploaded at '+pending.src+'. ':'')+errorMessage(error))
      }
      progress.querySelector('progress')!.value=i+1
    }
    if(!tool.isConnected) return
    progress.innerHTML=`<p role="status">${stopped?'Stopped. ':''}${count(saved,'original linked','originals linked')}. Uploaded files are already in Media. Review the refreshed draft preview separately.</p>
      ${errors.length?'<p class="tr-warning">Check Media before retrying a failed connection. A saved file may already exist.</p><ul>'+errors.map(message=>'<li>'+esc(message)+'</li>').join('')+'</ul>':''}`
    await submit()
  }
  async function submit(token?:string) {
    if (!file.files?.[0]) return
    if (file.files[0].size>34*1024*1024) { notice.textContent='Choose a file up to 34 MiB.'; return }
    const choice = mode.value
    const settings=new Blob([JSON.stringify(options)])
    const headers:Record<string,string> = {'X-Plinth':'editor','X-Transfer-Options-Length':String(settings.size)}
    if (token) {
      headers['X-Transfer-Preview'] = token
      headers['X-Transfer-Confirm'] = choice
    }
    notice.textContent = token ? 'Saving draft…' : 'Checking file…'
    preview.replaceChildren()
    for (const control of form.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,button,select')) control.disabled = true
    try {
      const response = await fetch('/api/transfer/' + (token?'import':'preview') + '?mode=' + choice,
        {method:'POST',headers,body:new Blob([settings,file.files[0]])})
      const result:ImportReport = await response.json()
      if (!response.ok) throw Error(result.error || 'Could not import this file.')
      if (token) {
        form.reset()
        reset()
        notice.textContent = 'Saved the draft with ' + count(result.added,'imported entry','imported entries') +
          (result.patterns?' and '+count(result.patterns,'pattern','patterns'):'') +
          (result.menus?.length?' and '+count(result.menus.length,'menu','menus'):'') + '. The published site is unchanged.'
        $<HTMLDetailsElement>('.tr-wxr').open=false
        tool.querySelector('.tr-wxr form')?.remove()
        tool.querySelector('.tr-wxr p:not([role])')?.remove()
        onImported?.(result)
        return
      }
      notice.textContent = ''
      const originals=result.blocked?undefined:result.originals
      preview.innerHTML = choices(result,options)+(originals?.length?'<div class="tr-local"></div>':'')+'<div class="tr-plan">'+summary(result,options)+'</div>'
      if(originals?.length) originalsPanel($('.tr-local'),originals,local,upload)
      if(result.mapping) {
        $('.tr-options').onchange=event=>{
          const control=event.target
          if(!(control instanceof HTMLInputElement || control instanceof HTMLSelectElement)) return
          const key=control.dataset.map
          if(key==='fields') options.fields=[...preview.querySelectorAll<HTMLInputElement>('[data-map="fields"]:checked')].map(el=>el.value)
          else if(control instanceof HTMLInputElement && (key==='comments'||key==='menus'||key==='filenames')) options[key]=control.checked
          else if(key==='authors'||key==='types'||key==='taxonomies') {
            options[key] ||= {}
            options[key][control.dataset.key!]=control.value
          }
          $('.tr-plan').hidden=true
          const originals=tool.querySelector<HTMLElement>('.tr-local')
          if(originals) originals.hidden=true
          notice.textContent='Update the preview to review your changes.'
        }
        $('[data-recheck]').onclick=()=>submit()
      }
      const confirm = tool.querySelector<HTMLInputElement>('.tr-plan .tr-check input'), apply = tool.querySelector<HTMLButtonElement>('.tr-apply')
      if (confirm && apply) {
        confirm.onchange = () => {apply.disabled = !confirm.checked}
        apply.onclick = () => {if (confirm.checked) submit(result.token)}
      }
    } catch (error) {
      notice.textContent = errorMessage(error)
    } finally {
      for (const control of form.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input,button,select')) control.disabled = false
    }
  }
  form.onsubmit = event => {event.preventDefault();submit()}
}
