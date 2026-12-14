import type {Package,PackageCatalog,ThemePackage,Themes} from '../../types/extensions.ts'
import type {Site,Template,Pattern} from '../../types/content.ts'
import type {EditorState,Commit} from '../../types/admin.ts'
import {escape as esc} from '../site/render.ts'
import {t} from './package-i18n.ts'
import {variation,designChoices,addDesigns} from './theme-designs.ts'
import {officialPlugins,fieldValues,loadPlugins,resolveExtensions,validatePackage,validateValues,validatePluginBlock,packageCSS,comparePackageVersions,packageChanges} from './extensions.ts'
import {pluginControl} from './plugin-fields.ts'
import {gallery} from './catalog.ts'
import {walkBlocks} from '../site/content.ts'
import {readShortcode} from '../blocks/story.ts'
import {api} from '../content/entry.ts'
import {heading,icon,action,input,flag,select as selectField,modal,notify,include,required,errorMessage} from '../admin/manage-ui.ts'

const installed=(site:Site,kind:Package['kind'],id:string)=>site.packages?.find(p=>p.kind===kind && p.id===id)
export const galleryUpdate=(pkg:Pick<Package,'kind'|'id'|'version'>,entries=gallery)=>entries.find(p=>p.kind===pkg.kind && p.id===pkg.id && comparePackageVersions(p.version,pkg.version)>0)
export const pkgIcon=(p:Package)=>p.kind==='theme'?'<span class="package-swatch" style="'+esc(packageCSS(p).match(/\{([^}]*)\}/)![1])+'">Aa</span>':
  '<span class="setting-icon">'+icon(p.icon||'blocks',20)+'</span>'
const describe=(p:Package)=>'<div class="package-info">'+pkgIcon(p)+'<div><strong>'+esc(p.title)+'</strong> <small>v'+esc(p.version)+'</small><p>'+esc(p.description)+'</p></div></div>'
function download(pkg:Package) {
  const a=document.createElement('a')
  a.download=pkg.id+'.plinth.json'
  const readable=new Blob([JSON.stringify(pkg,null,2)],{type:'application/json'})
  a.href=URL.createObjectURL(readable.size<=512*1024?readable:new Blob([JSON.stringify(pkg)],{type:'application/json'}))
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function checkReferences(site:Site,old?:Package,pkg?:Package) {
  if(!old || old.kind!=='plugin') return
  if(pkg && pkg.kind!=='plugin') return
  if(pkg) validateValues(pkg.settings,site.pluginSettings?.[old.id])
  if(!old.block) return
  for(const source of [site,...(site.packages||[]).filter(p=>p.kind==='theme')]) {
    for(const tree of [...('pages' in source?source.pages:[]),...(source.patterns||[]),...(source.templates||[])]) {
      walkBlocks(tree,block=>{
        const shortcode=block.type==='shortcode'?readShortcode(block.shortcode):undefined
        if(block.type!=='plugin-'+old.id && shortcode?.tag?.toLowerCase()!==old.id.toLowerCase()) return
        const title='title' in tree?tree.title:tree.name
        const location='pages' in source?'“'+title+'”':'“'+title+'” in the '+source.title+' theme'
        if(!pkg?.block) throw Error('Remove this plugin’s blocks and shortcodes from '+location+' first.')
        try {validatePluginBlock(pkg.block.fields,shortcode?{values:shortcode.attrs}:block)}
        catch(err) {throw Error('Check '+location+'. '+errorMessage(err))}
      })
    }
  }
}
export function withPackage(site:Site,pkg:Package,activate=false) {
  validatePackage(pkg)
  checkReferences(site,installed(site,pkg.kind,pkg.id),pkg)
  const next=structuredClone(site)
  next.packages??=[]
  const old=installed(next,pkg.kind,pkg.id)
  if(old) next.packages[next.packages.indexOf(old)]=pkg
  else next.packages.push(pkg)
  if(pkg.kind==='theme' && activate) next.theme=pkg.id
  if(pkg.kind==='plugin' && activate && !next.plugins.includes(pkg.id)) next.plugins.push(pkg.id)
  return next
}
export function updatePackages(site:Site,candidates:Package[]) {
  const packages=(site.packages||[]).map(old=>{
    const pkg=galleryUpdate(old,candidates)
    if(!pkg) return old
    validatePackage(pkg)
    checkReferences(site,old,pkg)
    return pkg
  })
  return {...site,packages}
}
export function withoutPackage(site:Site,kind:Package['kind'],id:string) {
  if(!installed(site,kind,id)) throw Error('Choose a user-installed package.')
  const next=structuredClone(site)
  if(kind==='theme' && next.theme===id) throw Error('Apply a different theme before removing this one.')
  if(kind==='plugin') {
    if(next.plugins.includes(id)) throw Error('Deactivate the plugin before removing it.')
    checkReferences(next,installed(next,kind,id))
    if(next.pluginSettings) delete next.pluginSettings[id]
  }
  next.packages=next.packages!.filter(p=>p.kind!==kind || p.id!==id)
  return next
}
function removePackage(site:Site,pkg:Package,commit:Commit) {
  modal('Remove '+pkg.title+'?','<p>Remove this '+pkg.kind+', its settings and its previous package from the draft. Live pages keep using the published version until you publish the site.</p>',
    'Remove',async()=>commit(withoutPackage(site,pkg.kind,pkg.id),{message:'Package removed'}),{danger:true})
}
export function reviewTable(old:Package|undefined,pkg:Package) {
  const rows=packageChanges(old,pkg)
  if(!rows.length) return '<p>'+t('No changes to capabilities, designs or fields were detected.')+'</p>'
  function cell(value:string|number|undefined) {
    if(value==null || value==='') return '<span class="package-none">'+t('None')+'</span>'
    const swatch=/^#[a-f0-9]{6}$/i.test(String(value))?'<i style="background:'+value+'"></i>':''
    return swatch+esc(value)
  }
  return '<div class="package-diff" tabindex="0" role="region" aria-label="'+esc(t('Package comparison'))+'"><table><thead><tr><th>'+t('Feature')+'</th>'+
    (old?'<th>'+t('Installed')+'</th>':'')+'<th>'+ t(old?'Proposed':'Included')+'</th></tr></thead><tbody>'+
    rows.map(({name,before,after,note})=>'<tr><th scope="row">'+esc(name)+(note?'<small>'+esc(note)+'</small>':'')+'</th>'+
      (old?'<td data-label="'+esc(t('Installed'))+'">'+cell(before)+'</td>':'')+'<td data-label="'+t(old?'Proposed':'Included')+'">'+cell(after)+'</td></tr>').join('')+'</tbody></table></div>'
}
interface ConvertedStyle {
  pkg:ThemePackage
  notes:string[]
  skipped:string[]
  omitted?:number
}
interface ArchivePreview {
  ignored:number
  styles:ConvertedStyle[]
  notes:string[]
  skipped:string[]
  templates:Template[]
  patterns:Pattern[]
}
function conversionPreview({pkg,notes,skipped,omitted=0}:ConvertedStyle,archive?:ArchivePreview) {
  const s=pkg.styles
  const swatches=(s.palette||[]).map(c=>'<i style="background:'+c.value+'" title="'+esc(c.name+' · '+c.value)+'"></i>').join('')
  const list=(items:string[])=>'<ul>'+items.map(v=>'<li>'+esc(v)+'</li>').join('')+'</ul>'
  const elements=Object.entries(s.elements||{}).map(([key,style])=>key+' · '+
    Object.entries(style).map(([k,v])=>k+' '+(k==='font' && typeof v==='string' && v.startsWith('pf-')?t('Local font'):v)).join(', '))
  const report=[...notes,...(archive?.notes||[])]
  const misses=[...(archive?.skipped||[]),...skipped]
  const designs=archive?[...archive.templates.map(item=>item.title),...archive.patterns.map(item=>item.name)]:[]
  return '<strong>'+esc(pkg.description)+'</strong>'+
    '<p>'+t(archive?'Only supported styles and HTML designs are converted. Scripts, PHP, CSS and assets stay out of the package.':'Only supported styles are converted locally. No CSS, template files or font files are imported.')+'</p>'+
    '<div class="wp-theme-names">'+input('wp-title',t('Theme name'),pkg.title,'maxlength="75" required')+
    input('wp-id',t('Package ID'),pkg.id,'maxlength="56" required')+'</div>'+
    '<small>'+t('Use a different ID to keep an existing theme. Matching IDs are reviewed as replacements.')+'</small>'+
    '<div class="wp-theme-sample" style="'+esc(packageCSS(pkg).match(/\{([^}]*)\}/)![1])+'"><span>Aa</span>'+
    '<div><strong>'+esc(s.heading?.startsWith('pf-')?t('Local heading font'):s.heading)+'</strong><div>'+swatches+'</div></div></div>'+
    '<p>'+t('Palette colors · {colors}   Duotones · {tones}   Element styles · {elements}',{colors:s.palette?.length||0,tones:s.duotones?.length||0,elements:elements.length})+'</p>'+
    (designs.length && archive?flag('wp-designs',t('Include designs · Templates {templates} · Parts {parts}', {templates:archive.templates.length,parts:archive.patterns.length}),true)+
      '<small>'+t('Use Add designs after installation to copy selected layouts into your draft.')+'</small>'+list(designs):'')+
    (elements.length?'<details><summary>'+t('Mapped element values')+'</summary>'+list(elements)+'</details>':'')+
    (report.length?'<details open><summary>'+t('Conversions and defaults')+'</summary>'+list(report)+'</details>':'')+
    (misses.length?'<details open><summary>'+t('Skipped settings and designs · {count}',{count:misses.length+omitted})+'</summary>'+list(misses.slice(0,36))+
      (misses.length+omitted>36?'<small>'+t('Showing the first 36 skipped items.')+'</small>':'')+'</details>':'')+
    (archive?.ignored?'<small>'+t('Other files left out · {count}',{count:archive.ignored})+'</small>':'')+
    action('review-conversion',t('Review converted theme'),'arrow-right','primary')
}

async function archivePreview(file:File):Promise<ArchivePreview> {
  if(file.size>16*1024*1024) throw Error(t('Choose a theme ZIP up to 16 MiB.'))
  const response=await fetch('/api/theme-preview',{method:'POST',headers:{'X-Plinth':'editor','Content-Type':'application/zip'},body:file})
  const result:ArchivePreview & {error?:string}=await response.json()
  if(!response.ok) throw Error(result.error)
  return result
}

export async function installPackage(kind:Package['kind'],{site,plugins,themes,fonts,catalog,safeMode}:EditorState,commit:Commit,preset?:Package,restore=false) {
  if(!catalog) return
  const {local,automatic}=catalog
  const entries=catalog.packages.filter(p=>p.kind===kind && !installed(site,kind,p.id))
  const names=kind==='plugin' && !preset && !safeMode?officialPlugins.filter(key=>plugins.includes(key) && !site.plugins.includes(key)):[]
  const bundled=await loadPlugins(names)
  const data=names.map(key=>{
    const plugin=bundled[key]
    return '<button type="button" class="package-choice" data-choice="'+key+'"><div class="package-info">'+
      '<span class="setting-icon">'+icon(plugin.icon||'blocks',20)+'</span><div><strong>'+esc(plugin.title)+'</strong> '+
      '<small>'+t('Included with Plinth')+'</small><p>'+esc(plugin.description)+'</p></div></div></button>'
  }).join('')+entries.map(p=>'<button type="button" class="package-choice" data-choice="'+p.id+'">'+describe(p)+'</button>').join('')
  const select=preset?'':'<label>'+t(kind==='theme'?'Upload a Plinth or WordPress theme':'Upload a Plinth package')+
    '<input name="file" type="file" accept=".json,application/json'+(kind==='theme'?',.zip,application/zip':'')+'"></label>'+
    (kind==='theme'?'<p>'+t('Choose a Plinth theme, a WordPress theme.json (up to 512 KiB), or a block theme ZIP (up to 16 MiB).')+'</p><div data-conversion hidden></div>':
      '<p>'+t('Choose a JSON file to add or update a plugin. Packages in the gallery work offline.')+'</p>')+
    (catalog.warning?'<p role="alert">'+t('The site catalog could not be read. Showing the built-in gallery.')+'</p>':'')+
    (entries.length+names.length>4?input('find-package',t('Search packages'),'','type="search"'):'')+
    '<div class="package-choices">'+data+'<p hidden>'+t('No matching packages.')+'</p></div>'
  const title=restore?'Restore previous '+kind:preset && installed(site,kind,preset.id)?'Review '+kind+' update':'Install '+kind
  let choice:Package|null=null
  let included=''
  const el=modal(t(title),select+'<div id="package-summary" aria-live="polite"></div>'+
    flag('activate',t(kind==='theme'?'Apply to this draft':'Activate in this draft'),true),t('Install'),async values=>{
      if(included) return commit({...site,plugins:[...site.plugins,included]},{message:t('Plugin enabled in draft')})
      if(!choice) throw Error('Choose a package first.')
      const next=withPackage(site,choice,!!values.activate)
      await commit(next,{message:t('{title} v{version} saved to draft',{title:choice.title,version:choice.version})})
    },{wide:true})
  const summary=required<HTMLElement>(el,'#package-summary')
  const confirm=required<HTMLButtonElement>(el,'footer button:last-child')
  const activate=required<HTMLInputElement>(el,'[name=activate]')
  const errors=required<HTMLElement>(el,'form > [role=alert]')
  const conversion=el.querySelector<HTMLElement>('[data-conversion]')
  const choices=el.querySelector<HTMLElement>('.package-choices')
  function reset(keepConversion=false) {
    choice=null
    included=''
    confirm.disabled=true
    confirm.textContent=t('Install')
    errors.textContent=''
    summary.textContent=''
    activate.disabled=true
    activate.closest('label')!.hidden=true
    if(conversion && !keepConversion) {
      conversion.hidden=true
      conversion.oninput=null
      conversion.replaceChildren()
      choices!.hidden=false
    }
    for(const button of el.querySelectorAll<HTMLButtonElement>('[data-choice]')) button.setAttribute('aria-pressed','false')
  }
  reset()
  function choose(candidate:unknown,converted=false) {
    reset(converted)
    try {
      const pkg=validatePackage(candidate)
      if(pkg.kind!==kind) throw Error('Choose a '+kind+' package.')
      if(kind==='theme'?Object.hasOwn(themes,pkg.id):plugins.includes(pkg.id)) throw Error('This ID is reserved by a built-in '+kind+'.')
      const old=installed(site,kind,pkg.id)
      const order=old ? comparePackageVersions(pkg.version,old.version) : 0
      const operation=restore?'Restore':!old?'Install':order>0?'Update':order<0?'Downgrade':'Replace'
      let info=''
      if(old) {
        const source=restore?'Previous package':preset?local.includes(pkg.kind+'/'+pkg.id)?'Site catalog':'Offline gallery':'Uploaded file'
        info='<p class="package-current">'+esc(t(source))+' · v'+esc(old.version)+' → v'+esc(pkg.version)+'</p>'
        if(order<=0) info+='<p>'+t(order<0?'This is an older version.':'This file uses the same version number.')+'</p>'
        info+='<p>'+t(kind==='theme'?'This saves the current theme and style preview with the package. Copied designs stay in place.':
          'Activation and saved values are kept. Removed fields stop displaying until their keys return.')+'</p>'
      } else if(kind==='theme') info=converted?'<p>'+t('Saved global styles and local block styles take precedence.')+'</p>':
        '<p>'+t('Global style overrides take precedence. Choose Add designs after installation to copy templates or patterns.')+'</p>'
      if(old && automatic.some(p=>p.kind===kind && p.id===pkg.id)) info+='<p>'+t('Replacing this package turns off its automatic updates.')+'</p>'
      summary.innerHTML=describe(pkg)+info+reviewTable(old,pkg)+
        '<p>'+t('Changes stay in the draft until you publish the site.')+'</p>'+action('download-package',t('Download JSON'),'download','flat')
      summary.querySelector('button')!.onclick=()=>download(pkg)
      confirm.textContent=t(operation+' '+kind)
      if(old && JSON.stringify(old)===JSON.stringify(pkg)) throw Error('This exact package is already installed.')
      checkReferences(site,old,pkg)
      activate.disabled=!!old
      activate.closest('label')!.hidden=!!old
      choice=pkg
      confirm.disabled=false
    } catch(err) {errors.textContent=errorMessage(err)}
  }
  if(preset) return choose(preset)
  const upload=required<HTMLInputElement>(el,'input[type=file]')
  const search=el.querySelector<HTMLInputElement>('[name=find-package]')
  if(search && choices) search.oninput=()=>{
    let found=0
    const query=search.value.toLowerCase().trim()
    for(const button of choices.querySelectorAll<HTMLButtonElement>('[data-choice]')) {
      button.hidden=!(button.textContent+' '+button.dataset.choice).toLowerCase().includes(query)
      if(!button.hidden) found++
    }
    if(choices.lastElementChild instanceof HTMLElement) choices.lastElementChild.hidden=!!found
  }
  el.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach(b=>b.onclick=()=>{
    upload.value=''
    const key=b.dataset.choice!
    if(names.includes(key)) {
      reset()
      included=key
      summary.innerHTML=b.innerHTML+'<p>'+t('Changes stay in the draft until you publish the site.')+'</p>'
      confirm.textContent=t('Activate in this draft')
      confirm.disabled=false
    } else choose(entries.find(p=>p.id===key))
    b.setAttribute('aria-pressed','true')
  })
  upload.onchange=async()=>{
    const file=upload.files?.[0]
    reset()
    if(!file) return
    try {
      let archive:ArchivePreview|undefined,result:ConvertedStyle
      if(conversion && /\.zip$/i.test(file.name)) {
        summary.textContent=t('Checking theme files…')
        archive=await archivePreview(file)
        result=archive.styles[0]
      } else {
        if(file.size>512*1024) throw Error('Choose a package smaller than 512 KB.')
        const content=await file.text()
        if(upload.files?.[0]!==file) return
        const source:unknown=JSON.parse(content)
        if(!conversion || !source || typeof source!=='object' || ('kind' in source && source.kind)) return choose(source)
        const {wordpressTheme}=await import('./wordpress-theme.ts')
        result=wordpressTheme(source,{fileName:file.name,faces:fonts})
      }
      if(upload.files?.[0]!==file || !el.isConnected || !conversion || !choices) return
      summary.textContent=''
      choices.hidden=true
      conversion.hidden=false
      conversion.innerHTML='<div class="wp-theme-preview" tabindex="-1">'+
        (archive && archive.styles.length>1?selectField('wp-variant',t('Style variation'),'0',archive.styles.map(({pkg},i)=>[String(i),pkg.title])):'')+
        '<div class="wp-conversion"></div></div>'
      const details=required(conversion,'.wp-conversion')
      function show(style:ConvertedStyle) {
        const include=details.querySelector<HTMLInputElement>('[name=wp-designs]')?.checked
        result=style
        details.innerHTML=conversionPreview(result,archive)
        if(include===false) required<HTMLInputElement>(details,'[name=wp-designs]').checked=false
      }
      show(result)
      required(conversion,'.wp-theme-preview').focus()
      conversion.oninput=e=>{
        reset(true)
        if(archive && e.target instanceof HTMLSelectElement && e.target.name==='wp-variant') show(archive.styles[Number(e.target.value)])
      }
      details.onclick=e=>{
        if(!(e.target instanceof Element) || !e.target.closest('[data-do="review-conversion"]')) return
        const title=required<HTMLInputElement>(conversion,'[name=wp-title]').value.trim()
        const id=required<HTMLInputElement>(conversion,'[name=wp-id]').value.trim()
        const pkg={...result.pkg,title,id}
        if(archive && details.querySelector<HTMLInputElement>('[name=wp-designs]')?.checked) {
          if(archive.templates.length) pkg.templates=archive.templates
          if(archive.patterns.length) pkg.patterns=archive.patterns
        }
        choose(pkg,true)
        const target=choice?summary:errors
        target.tabIndex=-1
        target.focus()
      }
    } catch(err) {
      if(upload.files?.[0]===file) {
        summary.textContent=''
        errors.textContent=err instanceof SyntaxError?'This file is not valid JSON.':errorMessage(err)
      }
    }
  }
}

function versions(pkg:Package,{packages,history,automatic}:PackageCatalog) {
  const update=galleryUpdate(pkg,packages)
  const match=(p:Pick<Package,'id'|'kind'>)=>p.id===pkg.id && p.kind===pkg.kind
  const previous=history.find(match)
  return '<div class="package-versions" data-versions="'+pkg.id+'">'+
    (update?action('review-update:'+pkg.id,t('Review update · v{version}',{version:update.version}),'arrow-up-circle','flat'):'')+
    (previous?action('review-rollback:'+pkg.id,t('Restore previous · v{version}',previous),'history','flat'):'')+
    (automatic.some(match)?'<a class="mb flat" href="/admin/updates">'+t('Auto-updates on')+'</a>':'')+'</div>'
}
export async function reviewVersion(command:string,pkg:Package,current:EditorState,commit:Commit) {
  const restore=command==='review-rollback'
  try {
    const candidate=restore?await api<Package>('package-history/'+pkg.kind+'/'+pkg.id):galleryUpdate(pkg,current.catalog?.packages)
    if(candidate?.kind!==pkg.kind || candidate.id!==pkg.id) throw Error('Reload to see available versions.')
    installPackage(pkg.kind,current,commit,candidate,restore)
  } catch(err) {notify(err,true)}
}

const controls=(pkg:Package,active:boolean)=>action('export-package:'+pkg.id,t('Download {title}',{title:pkg.title}),'download','flat icon-only')+
  (active?'':action('remove-package:'+pkg.id,t('Remove {title}',{title:pkg.title}),'trash-2','flat icon-only red'))
async function reviewResponses(key:string,title:string) {
  const path='form-inbox/'+key
  try {
    const rows=await api<{id:number,created:string,answers:[string,string][]}[]>(path)
    const count=key==='PlinthForms'?t('Shared inbox · {count} of 100 responses',{count:rows.length}):''
    if(!rows.length)return notify(count || t('No responses yet.'))
    const body=(count?'<strong>'+esc(count)+'</strong>':'')+
      '<a class="mb" href="/api/'+esc(path)+'" download="'+esc(key)+'-responses.json">'+icon('download')+esc(t('Export responses (JSON)'))+'</a>'+
      '<p>'+t('Select only the responses you want to delete permanently.')+'</p>'+
      rows.map(row=>'<section>'+flag(String(row.id),new Date(row.created).toLocaleString())+
        row.answers.map(([label,value])=>'<p><strong>'+esc(label)+'</strong> · '+esc(value)+'</p>').join('')+'</section>').join('')
    modal(t('Responses · {title}',{title}),body,t('Delete selected'),async values=>{
      const remove=Object.keys(values).map(Number)
      if(!remove.length)throw Error(t('Select at least one response.'))
      await api(path,{remove})
      notify(t('Selected responses deleted.'))
    },{danger:true})
  } catch(error) {notify(error,true)}
}

function recoveryPanel({recovery,safeMode,site}:EditorState) {
  if(!recovery) return ''
  const {status,issues}=recovery
  const title=status==='maintenance'?'Visitors see a maintenance message':status==='retained'?'Serving the last valid pages':'Plugin recovery'
  const repair=safeMode?'Safe mode is on. Restore the matching project files and restart normally. If you intend to retire a plugin, review everything it uses before removing it from the draft.':
    'Restore the matching plugin files and restart Plinth. To retire a plugin, back up this site and restart in safe mode.'
  return '<section class="m-card plugin-recovery" aria-label="Plugin recovery"><div class="setting-row"><span class="setting-icon">'+icon('alert-triangle',22)+'</span>'+
    '<div><strong role="status">'+title+'</strong><small>'+repair+'</small><small>Saved content and earlier releases are preserved. No changes will publish automatically.</small></div>'+
    '<a class="mb" href="/api/transfer/json" download>Download draft</a></div>'+
    issues.map((issue,index)=>{
      const {id,phase,live,draft}=issue
      const use=[live?'Published site':'',draft?'Draft':''].filter(Boolean).join(' and ') || 'Unused on this site'
      const retired=live && id && !draft && !site.plugins.includes(id)
      return '<div class="setting-row"><div><strong>'+esc(id||'Site')+'</strong><small>'+esc(phase)+' · '+use+'</small>'+
        (retired?'<small>The draft no longer uses this plugin. In normal mode, review the draft and publish the whole site to retire it.</small>':'')+'</div>'+
        (safeMode && draft?action('review-removal:'+index,'Review removal of '+id,'trash-2','red'):'')+'</div>'
    }).join('')+'</section>'
}

function reviewRemoval(current:EditorState,index:number) {
  const issue=current.recovery?.issues[index]
  if(!issue?.draft) return
  const {id,draft}=issue
  const details=draft.locations.length?'<p>Blocks and shortcodes to remove</p><ul>'+draft.locations.map(label=>'<li>'+esc(label)+'</li>').join('')+'</ul>':'<p>No blocks or shortcodes to remove.</p>'
  modal('Remove '+id+' from the draft?',
    '<p>This removes '+(draft.active?'the activation and ':'')+draft.settings+' saved setting'+(draft.settings===1?'':'s')+'. Earlier releases, inbox responses and project files stay in place.</p>'+
    details+'<p>Save a backup first. Restart normally and review the draft before publishing.</p>'+
    input('confirm','Type '+id+' to confirm removal','','required autocomplete="off"'), 'Remove from draft',async values=>{
      await api('plugin-recovery',{id,confirm:values.confirm,version:current.version})
      location.reload()
    },{danger:true})
}

export async function pluginScreen(root:HTMLElement,current:EditorState,commit:Commit) {
  include('package-ui')
  const {site}=current
  const recovery=recoveryPanel(current)
  const showInbox=new URLSearchParams(location.search).get('responses')==='PlinthForms' && current.formPlugins?.includes('PlinthForms')
  if(recovery && (current.safeMode || current.recovery?.issues.some(i=>i.draft || i.live))) {
    // Recovery must work before loading any of the affected browser code.
    root.innerHTML=heading(t('Plugins'))+recovery
    if(showInbox) void reviewResponses('PlinthForms','Plinth Forms')
    root.onclick=e=>{
      const command=e.target instanceof Element && e.target.closest<HTMLElement>('[data-do]')?.dataset.do
      if(command && command.startsWith('review-removal:')) reviewRemoval(current,Number(command.split(':')[1]))
    }
    return
  }
  const {plugins}=resolveExtensions(site,{plugins:await loadPlugins(current.plugins),themes:current.themes})
  root.innerHTML=heading(t('Plugins'),action('add-package',t('Install plugin'),'plus','primary'))+
    recovery+
    (current.safeMode?'<p class="template-intro" role="status">Safe mode is active. Operator plugins are offline. Their saved settings and blocks are still in the draft.</p>':'')+
    '<section class="m-card">'+Object.entries(plugins).map(([key,plugin])=>{
    const on=site.plugins.includes(key)
    const pkg=installed(site,'plugin',key)
    return '<div class="setting-row plugin-row"><span class="setting-icon">'+icon(plugin.icon||'blocks',22)+'</span><div><strong>'+esc(plugin.title)+
      ' <span class="package-version">'+(pkg?'v'+esc(pkg.version):t(officialPlugins.includes(key)?'Included with Plinth':'Project file'))+'</span></strong><small>'+esc(plugin.description)+'</small>'+
      (pkg?versions(pkg,current.catalog!):'')+'</div><div class="m-row">'+
      (current.formPlugins?.includes(key)?action('responses:'+key,t('Responses · {title}',{title:plugin.title||key}),'inbox','flat icon-only'):'')+
      (pkg?controls(pkg,on):'')+(plugin.settings?.length?action('configure:'+key,t('Configure {title}',{title:plugin.title||key}),'settings-2','flat icon-only'):'')+
      action('plugin:'+key,t(on?'Deactivate':'Activate'),on?'toggle-right':'toggle-left',on?'':'primary')+'</div></div>'
  }).join('')+'</section><p class="m-caption">'+t('Activating or deactivating changes the draft. Publish the site to update live pages.')+'</p>'
  if(showInbox) {
    void reviewResponses('PlinthForms',plugins.PlinthForms.title||'Plinth Forms')
  }
  root.onclick=async e=>{
    if(!(e.target instanceof Element)) return
    const [command,key]=e.target.closest<HTMLElement>('[data-do]')?.dataset.do?.split(':') || []
    const pkg=installed(site,'plugin',key)
    if(command==='responses' && current.formPlugins?.includes(key))return reviewResponses(key,plugins[key].title||key)
    if(command==='add-package') return installPackage('plugin',current,commit)
    if(pkg && (command==='review-update' || command==='review-rollback')) return reviewVersion(command,pkg,current,commit)
    if(pkg && command==='export-package') return download(pkg)
    if(pkg && command==='remove-package') return removePackage(site,pkg,commit)
    if(command==='configure') {
      const plugin=plugins[key]
      const fields=plugin.settings||[]
      const settings=fieldValues(fields,site.pluginSettings?.[key])
      modal(plugin.title||key,fields.map(f=>pluginControl(f,settings[f.key],esc,true)).join(''),t('Save settings'),async values=>{
        const updated={...site.pluginSettings?.[key],...Object.fromEntries(fields.map(f=>[f.key,values['setting-'+f.key]??'false']))}
        await commit({...site,pluginSettings:{...site.pluginSettings,[key]:updated}},{message:t('Plugin settings saved')})
      })
    }
    if(command!=='plugin') return
    const enabled=site.plugins.includes(key)
    const next={...site,plugins:enabled?site.plugins.filter(k=>k!==key):[...site.plugins,key]}
    try {await commit(next,{message:t(enabled?'Plugin disabled in draft':'Plugin enabled in draft')})} catch(err) {notify(err,true)}
  }
}

export function themeTools(root:HTMLElement,current:EditorState,commit:Commit,next:Site,themes:Themes) {
  include('package-ui')
  const {site}=current
  const packages=(site.packages||[]).filter(p=>p.kind==='theme')
  const list=document.createElement('section')
  list.className='m-card theme-packages'
  list.innerHTML='<div class="m-panel-header"><h2>'+t('Theme packages')+'</h2>'+action('save-design',t('Save variation'),'copy-plus')+'</div>'+
    packages.map(pkg=>'<div class="setting-row">'+pkgIcon(pkg)+'<div><strong>'+esc(pkg.title)+'</strong><small>v'+esc(pkg.version)+' · '+esc(pkg.description)+'</small>'+versions(pkg,current.catalog!)+'</div><div class="m-row">'+
      (pkg.templates?.length || pkg.patterns?.length?action('copy-designs:'+pkg.id,t('Add designs'),'panels-top-left'):'')+controls(pkg,site.theme===pkg.id)+'</div></div>').join('')+
    (!packages.length?'<p class="m-caption">'+t('Save a reusable copy of your style preview, templates and patterns. Install a theme from the gallery or upload a JSON package.')+'</p>':'')
  required(root,'form').append(list)
  required(root,'[data-do="add-package"]').onclick=onClick
  list.onclick=onClick
  function onClick(e:MouseEvent) {
    if(!(e.target instanceof Element)) return
    const [command,key]=e.target.closest<HTMLElement>('[data-do]')?.dataset.do?.split(':') || []
    const pkg=installed(site,'theme',key)
    if(command==='add-package') return installPackage('theme',{...current,site:next},commit)
    if(pkg && (command==='review-update' || command==='review-rollback')) return reviewVersion(command,pkg,{...current,site:next},commit)
    if(pkg && command==='export-package') return download(pkg)
    if(pkg && command==='remove-package') return removePackage(next,pkg,commit)
    if(command==='copy-designs' && pkg?.kind==='theme') {
      const choices=designChoices(next,pkg)
      const available=choices.some(c=>!c.exists)
      let addsTitles=false
      const items=choices.map(({item,group,name,exists},i)=>{
        if(group==='templates' && !exists && item.enabled) {
          let title=false,content=false
          walkBlocks(item,b=>{if(b.type==='post-title') title=true;if(b.type==='post-content') content=true})
          if(title && content) addsTitles=true
        }
        const suffix=group==='templates'?(item.enabled?'Active site template':'Inactive site template'):
          item.kind==='template'?'Page layout':item.kind==='synced'?'Synced pattern':'Pattern'
        return '<label class="m-flag"><input type="checkbox" name="design-'+i+'" '+(exists?'disabled':'checked')+'>'+
          '<span>'+esc(name)+'<small>'+t(suffix)+(exists?' · '+t('Already in use'):'')+'</small></span></label>'
      }).join('')
      const titles=addsTitles?'<p><strong>'+t('Check for duplicate titles')+'</strong><br>'+t('These templates include the entry title. If your content starts with the same heading, remove one copy before publishing.')+'</p>':''
      return modal(t('Designs · {title}',{title:pkg.title}),'<p>'+t('Copy selected designs to your draft. Existing designs keep their settings. Review active templates before publishing.')+'</p>'+titles+items,
        t(available?'Add to draft':'Done'),async values=>{
          if(!available) return
          const ids=new Set(choices.flatMap((c,i)=>values['design-'+i]?[c.item.id]:[]))
          await commit(addDesigns(next,pkg,ids),{message:t('Designs added to Site templates and Patterns')})
        })
    }
    if(command!=='save-design') return
    modal('Save a theme variation',input('title','Variation name','','required maxlength="55" placeholder="Studio collection"')+
      '<p>Save the preview’s colors, fonts and element styles as a new theme. You can include copies of saved designs, including their text and links.</p>'+
      (next.templates?.length?flag('templates','Include site templates ('+next.templates.length+')',false):'')+
      (next.patterns?.length?flag('patterns','Include saved patterns and page layouts ('+next.patterns.length+')',false):'')+
      '<small>Media files, font files, pages, posts and menus stay on this site. Review the package before sharing it.</small>','Create theme',async values=>{
        const theme=variation(next,themes,{title:values.title,templates:values.templates,patterns:values.patterns})
        await commit(withPackage(next,theme,false),{message:'Theme variation saved'})
      })
  }
}
