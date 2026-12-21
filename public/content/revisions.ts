import type {Site,Entry} from '../../types/content.ts'
import type {Block} from '../../types/blocks.ts'
import type {Package} from '../../types/extensions.ts'
import type {Author} from '../../types/admin.ts'
import type {api as request} from './entry.ts'
import { escape as esc } from '../site/render.ts'
import { dateLabel,isPublic,permalink } from '../site/content.ts'
import { addressError,childNotice,childPaths } from './entry-address.ts'
import { include,required,errorMessage,replacementSummary } from '../admin/manage-ui.ts'
import type {DraftCopy,ReplacementReview} from '../../types/transfer.ts'

type Comparable={id?:string,name?:string,title?:string,type?:string,children?:Block[]}
type Item=Comparable & {id:string}
type StoredPackage=Pick<Package,'kind'|'id'|'title'|'version'>
type Snapshot={pages:Item[],templates?:Item[],patterns?:Item[],menus?:Item[],settings?:object,styles?:object,theme?:string,plugins?:string[],packages?:StoredPackage[]}
type Format=(key:string,value:unknown,side:0|1)=>string
type Change={kind:'Added'|'Removed'|'Edited'|'Moved',name:string,before?:string,after?:string}
type Group={category:string,title:string,kind:Change['kind'],changes:()=>Change[]}
type Version={id:number,created:string}
type Batch={before:number|null,records:(Version|DraftCopy)[]}
const valueAt=(source:unknown,key:string):unknown=>source && typeof source==='object' && Object.hasOwn(source,key)?Reflect.get(source,key):undefined

const omitted=new Set(['children','id','createdAt','publishedAt','updatedAt'])
const label = (key:unknown)=>String(key).replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[-_]/g,' ').replace(/^./,s=>s.toUpperCase())
function text(value:unknown):string {
  if (value===undefined || value===null) return ''
  if (typeof value==='boolean') return value?'On':'Off'
  if (Array.isArray(value)) return value.map(text).join(', ')
  if (typeof value==='object') return Object.entries(value).map(([k,v])=>label(k)+' · '+text(v)).join('\n')
  return String(value)
}
function fields(node:object) {
  return Object.keys(node).filter(key=>!omitted.has(key))
}
function describe(node:Block,format:Format,side:0|1) {
  return fields(node).filter(key=>key!=='type').map(key=>label(key)+' · '+format(key,valueAt(node,key),side)).join('\n') || label(node.type)
}
function blocks(entry:Comparable,format:Format,side:0|1) {
  const nodes=new Map<string,{node:Block,parent?:string,location:string,name:string}>()
  function visit(parent:Comparable,path:string) {
    for (const [i,node] of (parent.children || []).entries()) {
      const name=node.name || format('blockName',node.type,side)
      const location=path+' › '+(i+1)
      nodes.set(node.id,{node,parent:parent.id,location,name})
      visit(node,location+' '+name)
    }
  }
  visit(entry,'Entry')
  return nodes
}

// Compare sibling positions only among blocks present under the same parent in
// both versions, so inserting a paragraph does not mark the rest as moved.
function positions(nodes:ReturnType<typeof blocks>,other:ReturnType<typeof blocks>) {
  const result=new Map<string,number>(),counts=new Map<string|undefined,number>()
  for (const [id,{parent}] of nodes) {
    if (other.get(id)?.parent!==parent) continue
    const rank=(counts.get(parent)||0)+1
    counts.set(parent,rank)
    result.set(id,rank)
  }
  return result
}
export function compareEntries(before:Comparable,after:Comparable,format:Format=(key,value)=>key==='blockName'?label(value):text(value)) {
  const changes:Change[]=[]
  function compare(a:object,b:object,name:string) {
    for (const key of new Set([...fields(a),...fields(b)])) {
      if (JSON.stringify(valueAt(a,key))===JSON.stringify(valueAt(b,key))) continue
      const masked=key==='passwordId'
      const display=(value:unknown,side:0|1)=>masked?(value?'Password protected':'No password'):format(key,value,side)
      changes.push({kind:'Edited',name:name+' · '+(masked?'Password changed':label(key)),before:display(valueAt(a,key),0),after:display(valueAt(b,key),1)})
    }
  }
  compare(before,after,before.type==='template'?'Template':'Entry')
  const a=blocks(before,format,0),b=blocks(after,format,1)
  const old=positions(a,b),now=positions(b,a)
  for (const [id,item] of a) {
    const next=b.get(id)
    if (!next) changes.push({kind:'Removed',name:item.name,before:describe(item.node,format,0)})
    else {
      if (item.parent!==next.parent || old.get(id)!==now.get(id)) {
        changes.push({kind:'Moved',name:next.name,before:item.location,after:next.location})
      }
      compare(item.node,next.node,next.name)
    }
  }
  for (const [id,item] of b) if (!a.has(id)) changes.push({kind:'Added',name:item.name,after:describe(item.node,format,1)})
  return changes
}

function mark(value:string,tag:'ins'|'del') {
  return value?'<'+tag+'>'+esc(value)+'</'+tag+'>':'<em>None</em>'
}
// Word-level longest common subsequence, with a bounded fallback for large fields.
export function compareText(before='',after='') {
  const words=(value:string)=>value.match(/\s+|[\p{L}\p{M}\p{N}_]+|[^\s]/gu)||[]
  if (!before || !after || before.length+after.length>16000) return [mark(before,'del'),mark(after,'ins')]
  const a=words(before),b=words(after)
  if (a.length*b.length>120000) return [mark(before,'del'),mark(after,'ins')]
  const table=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1))
  for (let i=a.length-1;i>=0;i--) for (let j=b.length-1;j>=0;j--) {
    table[i][j]=a[i]===b[j]?1+table[i+1][j+1]:Math.max(table[i+1][j],table[i][j+1])
  }
  let i=0,j=0,left='',right=''
  while (i<a.length || j<b.length) {
    if (a[i]===b[j]) {
      left+=esc(a[i++])
      right+=esc(b[j++])
    } else if (j===b.length || (i<a.length && table[i+1][j]>=table[i][j+1])) left+=mark(a[i++],'del')
    else right+=mark(b[j++],'ins')
  }
  return [left,right]
}
export function changeRows(changes:Change[],leftLabel='Before',rightLabel='After') {
  return changes.map(change=>{
    const [left,right]=compareText(change.before,change.after)
    return `<article class="rv-change">
      <h3><span data-kind="${change.kind}">${change.kind}</span>${esc(change.name)}</h3>
      <div class="rv-pair"><div><small>${esc(leftLabel)}</small><p>${left}</p></div>
      <div><small>${esc(rightLabel)}</small><p>${right}</p></div></div></article>`
  }).join('') || '<p class="rv-empty">No changes to content or settings.</p>'
}

export function recoveryChanges(site:Snapshot,next:Snapshot) {
  const changes:Change[]=[]
  for (const field of ['pages','templates'] as const) {
    const entries=(state:Snapshot)=>new Map((state[field]||[]).map(page=>[page.id,page]))
    const previous=entries(site), recovered=entries(next)
    const order=(items:Map<string,Item>)=>[...items.keys()].filter(id=>previous.has(id) && recovered.has(id))
    if (JSON.stringify(order(previous))!==JSON.stringify(order(recovered))) {
      const titles=(items:Map<string,Item>)=>order(items).map(id=>items.get(id)?.title).join(' → ')
      changes.push({kind:'Moved',name:label(field)+' · Order',before:titles(previous),after:titles(recovered)})
    }
    for (const id of new Set([...previous.keys(),...recovered.keys()])) {
      const from=previous.get(id), to=recovered.get(id)
      if (JSON.stringify(from)===JSON.stringify(to)) continue
      const title=(to || from)?.title
      if (!from || !to) changes.push({kind:from?'Removed':'Added',name:label(field),before:from?.title,after:to?.title})
      for (const row of compareEntries(from || {},to || {})) changes.push({...row,name:title+' › '+row.name})
    }
  }
  // Site settings may contain private values. Show which sections are affected.
  for (const key of new Set([...Object.keys(site),...Object.keys(next)])) {
    if (key==='pages' || key==='templates' || JSON.stringify(valueAt(site,key))===JSON.stringify(valueAt(next,key))) continue
    changes.push({kind:'Edited',name:'Site · '+label(key),before:'Current settings',after:'Recovered settings'})
  }
  return changes
}

export function reviewRecovery(site:Site,next:Site,time:number,conflicts:number) {
  const changes=recoveryChanges(site,next)
  if (!changes.length && !conflicts) return 'discard'
  include('revisions')
  const dialog=document.createElement('dialog')
  dialog.className='rv-dialog'
  dialog.dataset.recovery=''
  dialog.setAttribute('aria-labelledby','rv-title')
  dialog.innerHTML=`<header><div><h2 id="rv-title">Recover unsaved changes?</h2>
    <p>Saved in this browser · ${esc(dateLabel(site,new Date(time).toISOString(),true))}</p></div>
    <button data-close aria-label="Close" title="Review later">×</button></header>
    <p role="status">Restoring updates your draft. You can undo it before publishing.
    ${conflicts?'Some edits overlap. You’ll choose which version to keep next.':''}</p>
    <div class="rv-body" tabindex="0" aria-label="Unsaved changes">${changeRows(changes,'Current draft','Recovered copy')}</div>
    <footer><button data-discard>Discard copy</button><button data-later>Review later</button>
    <button class="rv-primary">${conflicts?'Review conflicts':'Restore draft'}</button></footer>`
  return new Promise<string>(done=>{
    required(dialog,'[data-close]').onclick=required(dialog,'[data-later]').onclick=()=>dialog.close()
    required(dialog,'[data-discard]').onclick=()=>{
      if (confirm('Discard these unsaved changes from this browser?')) dialog.close('discard')
    }
    required(dialog,'.rv-primary').onclick=()=>dialog.close('restore')
    dialog.onclose=()=>{dialog.remove();done(dialog.returnValue || 'later')}
    document.body.append(dialog)
    dialog.showModal()
  })
}

// The entry form writes explicit defaults that older snapshots may omit.
// Compare their effective values without adding those fields to the restore.
function revisionValues(entry:Entry) {
  if(entry.type==='template') return entry
  return {draft:false,pending:false,visibility:'public',sticky:false,noIndex:false,noFollow:false,footnotesHidden:false,
    parentId:'',publishAt:'',excerpt:'',description:'',seoTitle:'',canonicalUrl:'',featuredImage:'',imageAlt:'',fields:{},...entry}
}

function revisionAddress(site:Site,page:Entry,selected:Entry) {
  if(page.type==='template') return {issue:'',notice:''}
  const next={...site,pages:site.pages.map(row=>row.id===page.id?selected:row)}
  const issue=selected.parentId && !next.pages.some(row=>row.id===selected.parentId && row.type==='page')
    ?'The parent page for “'+selected.slug+'” is no longer available.'
    :addressError(next,selected)
  if(issue || page.type!=='page') return {issue,notice:''}
  const moved=permalink(site,page)!==permalink(next,selected)
  if(!moved && (!isPublic(page) || isPublic(selected))) return {issue,notice:''}
  const paths=childPaths(next,new Set([page.id]))
  const previous=moved?childPaths(site,new Set([page.id])):paths
  return {issue,notice:childNotice(paths.map((path,i)=>path===previous[i]?path:previous[i]+' → '+path))}
}

export async function openRevisions(site:Site,page:Entry,onRestore:(page:Entry)=>unknown,api:typeof request) {
  include('revisions')
  const dialog=document.createElement('dialog')
  dialog.className='rv-dialog'
  dialog.setAttribute('aria-labelledby','rv-title')
  dialog.innerHTML=`<header><div><h2 id="rv-title">Revision history</h2><p>${esc(page.title)}</p></div>
    <button aria-label="Close" data-close>×</button></header>
    <div class="rv-tools"></div><p role="status">Loading history…</p>
    <label class="rv-address" hidden><input type="checkbox"><span></span></label>
    <div class="rv-body" tabindex="0" aria-label="Changes"></div><p role="alert"></p>
    <footer hidden><small>Restores the selected revision to the draft. Live content stays unchanged.</small>
    <button class="rv-primary" disabled>Restore to draft</button></footer>`
  document.body.append(dialog)
  const $=<T extends HTMLElement=HTMLElement>(selector:string)=>required<T>(dialog,selector)
  const body=$('.rv-body'), status=$('[role=status]'), error=$('[role=alert]'), restore=$<HTMLButtonElement>('.rv-primary')
  let ticket=0,timer:ReturnType<typeof setTimeout>
  $('[data-close]').onclick=()=>dialog.close()
  dialog.onclose=()=>{clearTimeout(timer);dialog.remove()}
  dialog.showModal()
  try {
    const route='revisions/'+page.id
    const records=(await api<(Version & {actor:string})[]>(route)).reverse()
    if (!records.length) {status.textContent='No earlier revisions for this entry.';return}
    const current=records.length
    const choices=records.map((row,i)=>`<option value="${i}">#${row.id} · ${esc(dateLabel(site,row.created,true))}</option>`).join('')
    $('.rv-tools').innerHTML=`<div class="rv-rail">
      <button data-step="-1">Older</button><input type="range" aria-label="Selected revision" min="0" max="${current-1}" value="${current-1}">
      <button data-step="1">Newer</button></div>
      <div class="rv-pair"><label>Revision to restore<select data-left>${choices}</select><small></small></label>
      <label>Compare with<select data-right>${choices}<option value="${current}" selected>Current draft</option></select><small></small></label></div>`
    $('footer').hidden=false
    const slider=$<HTMLInputElement>('input[type=range]'), left=$<HTMLSelectElement>('[data-left]'), right=$<HTMLSelectElement>('[data-right]')
    const address=$('.rv-address'),keep=$<HTMLInputElement>('.rv-address input')
    const load=(index:number)=>index===current ? structuredClone(page) : api<Entry>(route+'/'+records[index].id)
    const actor=(index:number)=>index===current ? 'Current working copy' : 'Replaced by '+records[index].actor
    let selected:Entry
    async function compare(delay=0) {
      const id=++ticket
      clearTimeout(timer)
      restore.disabled=true
      address.hidden=true
      keep.checked=false
      keep.onchange=null
      error.textContent=''
      status.textContent='Comparing revisions…'
      const a=Number(slider.value), b=Number(right.value)
      left.value=String(a)
      slider.setAttribute('aria-valuetext',left.selectedOptions[0].textContent)
      $<HTMLButtonElement>('[data-step="-1"]').disabled=a===0
      $<HTMLButtonElement>('[data-step="1"]').disabled=a===current-1
      required(dialog,'[data-left]+small').textContent=actor(a)
      required(dialog,'[data-right]+small').textContent=actor(b)
      body.replaceChildren()
      timer=setTimeout(async()=>{
        try {
          const [from,to]=await Promise.all([load(a),load(b)])
          if (id!==ticket || !dialog.open) return
          const changes=compareEntries(revisionValues(from),revisionValues(to))
          status.textContent=changes.length+' '+(changes.length===1?'change':'changes')+' · Selected revision → '+(b===current?'current draft':'revision #'+records[b].id)
          body.innerHTML='<p class="rv-children" aria-live="polite"></p>'+changeRows(changes,'Selected',b===current?'Current draft':'Comparison')
          const summary=$('.rv-children')
          address.hidden=page.type==='template' || (from.slug===page.slug && (from.parentId||'')===(page.parentId||''))
          if(!address.hidden) required(address,'span').textContent=page.type==='page'
            ?'Keep current slug and parent · '+permalink(site,page)
            :'Keep current slug · '+page.slug
          function review() {
            selected={...from}
            if(keep.checked) {
              selected.slug=page.slug
              if(page.parentId) selected.parentId=page.parentId
              else delete selected.parentId
            }
            const {issue,notice}=revisionAddress(site,page,selected)
            const actual=b===current && !keep.checked?changes:compareEntries(revisionValues(selected),revisionValues(page))
            error.textContent=issue
            summary.textContent=keep.checked && !actual.length?'No other changes to restore.':notice
            body.scrollTop=0
            restore.disabled=!!issue || a===b || !actual.length
          }
          keep.onchange=review
          review()
        } catch (err) {
          if (id===ticket) {error.textContent=errorMessage(err);status.textContent=''}
        }
      },delay)
    }
    slider.oninput=()=>compare(100)
    for (const button of dialog.querySelectorAll<HTMLButtonElement>('[data-step]')) button.onclick=()=>{
      slider.value=String(Number(slider.value)+Number(button.dataset.step))
      compare()
    }
    left.onchange=()=>{slider.value=left.value;compare()}
    right.onchange=()=>compare()
    restore.onclick=async()=>{
      restore.disabled=true
      try {await onRestore(structuredClone(selected));dialog.close()}
      catch (err) {error.textContent=errorMessage(err);restore.disabled=false}
    }
    compare()
  } catch (err) {status.textContent='';error.textContent=errorMessage(err)}
}

const sameValue=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b)
const changedKeys=(a:object,b:object)=>[...new Set([...Object.keys(a),...Object.keys(b)])].filter(key=>!sameValue(valueAt(a,key),valueAt(b,key)))
const kindOf=(a:unknown,b:unknown):Change['kind']=>a===undefined?'Added':b===undefined?'Removed':'Edited'
const hiddenValue=(value:unknown)=>value==null?'':'Value hidden'
const settingFields=new Set(['tagline','publisherType','publisherName','shareImage','shareImageAlt','url','language','timezone','dateStyle','clock','registration','rtl','discourageSearch',
  'fullFeed','notifySignups','notifyModeration','notifyForms','notifyNotes','homeMode','defaultFormat','defaultCategory','postsPerPage','feedSize',
  'permalink','postsPageId','privacyPageId','pageCounts','consent','randomBase','allowRandom','logo','icon'])
function readable(value:unknown) {
  return String(value).replace(/\b(?:pf-)?[a-f\d]{32}\b/gi,'Custom asset')
    .replace(/\b[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}\b/gi,'Reference')
    .replace(/https?:\/\/[^\s/]+@[^\s]+/gi,'Private link')
    .replace(/\b[\w.+-]+@[\w.-]+\.[\w-]+/g,'Email hidden')
    .replace(/([?&](?:key|secret|password|token|code|signature|auth)=)[^&\s]+/gi,'$1…')
}
const packageTitle=(site:Snapshot,id:string,kind:Package['kind'])=>site.packages?.find(pkg=>pkg.id===id && pkg.kind===kind)?.title || id

// Site snapshots can include private options. Resolve relationships by name,
// and never render arbitrary extension configuration, embed code or IDs.
function formatter(site:Snapshot,authors:Author[]) {
  const names=new Map<string,string|undefined>()
  for (const rows of [site.pages,site.templates,site.patterns,site.menus,authors]) {
    for (const item of rows || []) names.set(item.id,('title' in item && item.title) || item.name)
  }
  return function format(key:string,value:unknown):string {
    if (value==null || value==='') return ''
    if (/password|token|secret|credential|api.?key|email|keywords|^fields$|^values$|^html$|shortcode|^syncKey$/i.test(key)) return hiddenValue(value)
    if ((key==='type' || key==='blockName') && typeof value==='string') {
      if (value.startsWith('plugin-')) return readable(packageTitle(site,value.slice(7),'plugin'))
      return readable(label(value))
    }
    if (key==='primaryMenu' || /Id$/.test(key)) {
      if (key==='authorId' && value==='local') return 'Site owner'
      if (key==='layoutId' && value==='standalone') return 'Standalone'
      return readable(names.get(String(value)) || 'Linked item')
    }
    if (Array.isArray(value)) return value.map(v=>format(key,v)).join(', ')
    if (typeof value==='object') return Object.entries(value).filter(([k])=>k!=='id')
      .map(([k,v])=>label(k)+' · '+format(k,v)).join('\n')
    return readable(text(value))
  }
}

export function compareReleases(before:Snapshot,after:Snapshot,authors:Author[]=[]) {
  const groups:Group[]=[]
  const formatters=[formatter(before,authors),formatter(after,authors)]
  const format:Format=(key,value,side)=>formatters[side](key,value)
  function add(category:string,title:string,kind:Change['kind'],changes:()=>Change[]) {
    groups.push({category,title:readable(title),kind,changes})
  }
  function row(name:string,a:unknown,b:unknown,display:Format=(_key,v)=>readable(text(v))) {
    const before=display(name,a,0),after=display(name,b,1)
    return {kind:kindOf(a,b),name:label(name),before,after}
  }
  const collections=['pages','templates','patterns'] as const
  for (const field of collections) {
    const map=(site:Snapshot)=>new Map((site[field] || []).map(entry=>[entry.id,entry]))
    const a=map(before),b=map(after)
    const shared=(items:Map<string,Item>)=>[...items.keys()].filter(id=>a.has(id) && b.has(id))
    const was=shared(a), now=shared(b)
    if (!sameValue(was,now)) {
      const titles=(order:string[],items:Map<string,Item>)=>order.map(id=>readable(items.get(id)?.title || items.get(id)?.name)).join(' → ')
      add(label(field),'Order','Moved',()=>[{kind:'Moved',name:'Order',before:titles(was,a),after:titles(now,b)}])
    }
    for (const id of new Set([...a.keys(),...b.keys()])) {
      const left=a.get(id),right=b.get(id),entry=right || left
      if (!entry) continue
      if (left && right && ![...new Set([...fields(left),...fields(right),'children'])].some(key=>!sameValue(valueAt(left,key),valueAt(right,key)))) continue
      const name=entry.title || entry.name || label(entry.type || field)
      const category=field==='pages' && entry.type!=='page' ? entry.type==='post'?'Posts':'Other entries' : label(field)
      add(category,name,kindOf(left,right),()=>compareEntries(left || {},right || {},format)
        .map(change=>({...change,name:readable(change.name)})))
    }
  }
  const primary:Change[]=[],preferences:Change[]=[],styles:Change[]=[],extensions:Change[]=[],library:Change[]=[]
  for (const key of changedKeys(before.settings || {},after.settings || {})) {
    const a=valueAt(before.settings,key),b=valueAt(after.settings,key)
    if (key==='discussion') {
      for (const field of changedKeys(a || {},b || {})) {
        const safe=(v:unknown)=>typeof v==='boolean' || typeof v==='number' || v==='oldest' || v==='newest'
        preferences.push(row('Discussion · '+label(field),valueAt(a,field),valueAt(b,field),(_,v)=>safe(v)?text(v):hiddenValue(v)))
      }
    } else preferences.push(row(key,a,b,settingFields.has(key)?format:(_,v)=>hiddenValue(v)))
  }
  for (const key of changedKeys(before.styles || {},after.styles || {})) {
    const a=valueAt(before.styles,key),b=valueAt(after.styles,key)
    if (key==='elements') {
      for (const element of changedKeys(a || {},b || {})) {
        styles.push(row(label(element)+' styles',valueAt(a,element),valueAt(b,element),format))
      }
    } else styles.push(row(key,a,b,['body','heading','accent','paper','ink','palette'].includes(key)?format:(_,v)=>hiddenValue(v)))
  }
  for (const key of new Set([...Object.keys(before),...Object.keys(after)])) {
    if ([...collections,'styles','settings'].includes(key)) continue
    const a=valueAt(before,key),b=valueAt(after,key)
    if (sameValue(a,b)) continue
    if (key==='name' || key==='primaryMenu') primary.push(row(key,a,b,format))
    else if (key==='theme' || key==='plugins') {
      const names=(site:Snapshot)=>key==='theme'?packageTitle(site,site.theme||'','theme'):(site.plugins||[]).map(id=>packageTitle(site,id,'plugin'))
      extensions.push(row(key,names(before),names(after)))
    } else if (key==='packages') {
      const map=(rows:StoredPackage[]|undefined)=>new Map((rows||[]).map(pkg=>[pkg.kind+'/'+pkg.id,pkg]))
      const from=map(before.packages),to=map(after.packages)
      const summary=(pkg:StoredPackage|undefined)=>pkg && pkg.title+' · '+pkg.version
      for (const id of new Set([...from.keys(),...to.keys()])) {
        const left=from.get(id),right=to.get(id)
        if (sameValue(left,right)) continue
        const details=left && right?changedKeys(left,right).filter(key=>!['version','title'].includes(key)).map(label):[]
        extensions.push(row(['Installed '+(right || left)?.kind,...details].join(' · '),summary(left),summary(right)))
      }
    } else if (key==='pluginSettings') {
      for (const id of changedKeys(a || {},b || {})) {
        extensions.push(row('Plugin settings · '+readable(packageTitle(valueAt(b,id)?after:before,id,'plugin')),valueAt(a,id),valueAt(b,id),(_,v)=>hiddenValue(v)))
      }
    } else if (['menus','categories','tags','types','taxonomies'].includes(key)) {
      const names=(rows:unknown)=>Array.isArray(rows)?rows.map((item:unknown)=>valueAt(item,'name') || valueAt(item,'title')):undefined
      library.push(row(key,names(a),names(b)))
    } else primary.push(row(key,a,b,(_,v)=>hiddenValue(v)))
  }
  for (const [title,rows] of [['Site details',primary],['Preferences',preferences],['Global styles',styles],
    ['Themes and plugins',extensions],['Menus and content types',library]] as const) {
    if (rows.length) add('Site',title,'Edited',()=>rows)
  }
  return groups
}

// Keep the word diff and DOM bounded even when a release changes every page.
function excerptChange(row:Change) {
  const a=row.before||'',b=row.after||''
  if (a.length<=2400 && b.length<=2400) return row
  let start=0
  while (start<a.length && a[start]===b[start]) start++
  start=Math.max(0,start-300)
  const cut=(s:string)=>(start?'…':'')+s.slice(start,start+2400)+(s.length>start+2400?'…':'')
  return {...row,before:cut(a),after:cut(b)}
}
function browseChanges(body:HTMLElement,groups:Group[],rightLabel:string) {
  const size=12
  let page=0,part=0,selected:Group|undefined,rows:Change[]=[],results=groups
  const categories=[...new Set(groups.map(g=>g.category))]
  body.innerHTML='<div class="rv-find"><input type="search" placeholder="Find a page or section" aria-label="Find a page or section">'+
    '<select aria-label="Filter site changes"><option value="">All areas</option>'+categories.map(c=>'<option>'+esc(c)+'</option>').join('')+
    '</select></div><div class="rv-results"></div>'
  const find=required(body,'.rv-find'), list=required(body,'.rv-results')
  const search=required<HTMLInputElement>(find,'input'), scope=required<HTMLSelectElement>(find,'select')
  function navigation(index:number,total:number) {
    return total<=size?'':'<div class="rv-pager"><button data-move="-1" '+(index===0?'disabled':'')+'>Previous</button>'+
      '<span>Page '+(index+1)+' of '+Math.ceil(total/size)+'</span><button data-move="1" '+((index+1)*size>=total?'disabled':'')+'>Next</button></div>'
  }
  function draw() {
    find.hidden=!!selected
    if (selected) {
      list.innerHTML='<div class="rv-section"><button data-back>All changes</button><strong tabindex="-1">'+esc(selected.title)+'</strong></div>'+
        changeRows(rows.slice(part*size,(part+1)*size).map(excerptChange),'Selected',rightLabel)+navigation(part,rows.length)
    } else {
      list.innerHTML=results.slice(page*size,(page+1)*size).map((group,i)=>
        '<button class="rv-summary" data-row="'+(page*size+i)+'"><span><small>'+group.category+' · '+group.kind+'</small>'+
        '<strong>'+esc(group.title)+'</strong></span><span aria-hidden="true">›</span></button>').join('')+
        navigation(page,results.length) || '<p class="rv-empty">No matching changes.</p>'
    }
    body.scrollTop=0
  }
  function filter() {
    const query=search.value.trim().toLowerCase()
    results=groups.filter(g=>(!scope.value || g.category===scope.value) && g.title.toLowerCase().includes(query))
    page=0
    draw()
  }
  search.oninput=scope.onchange=filter
  list.onclick=e=>{
    const button=e.target instanceof Element && e.target.closest('button')
    if (!button) return
    let focus='.rv-summary'
    if (selected && button.hasAttribute('data-back')) {
      focus='[data-row="'+results.indexOf(selected)+'"]'
      selected=undefined
      rows=[]
    } else if (button.dataset.row) {
      selected=results[Number(button.dataset.row)]
      rows=selected.changes()
      part=0
    } else if (selected) part+=Number(button.dataset.move)
    else page+=Number(button.dataset.move)
    draw()
    list.querySelector<HTMLElement>(selected?'.rv-section strong':focus)?.focus()
  }
  draw()
}

export async function openReleases(site:Site,version:number,key:string|number|undefined,onRestore:(id:string,review:string)=>Promise<void>,api:typeof request,authors:Author[]=[],source:'releases'|'draft-copies'='releases') {
  include('revisions')
  const copies=source==='draft-copies'
  const loading=copies?'Loading draft recovery copies…':'Loading releases…'
  const item=copies?'copy':'version'
  const zone=site.settings?.timezone || 'UTC'
  const reasons={release:'Before a release restore',import:'Before a JSON replacement',recovery:'Before a recovery copy restore'}
  async function load(before?:number|null):Promise<Batch> {
    const result=await api<{before:number|null}&({copies:DraftCopy[]}|{releases:Version[]})>(source+(before?'?before='+before:''))
    return {before:result.before,records:'copies' in result?result.copies:result.releases}
  }
  const dialog=document.createElement('dialog')
  dialog.className='rv-dialog rv-releases'
  dialog.setAttribute('aria-labelledby','rv-site-title')
  const picker=(side:string,name:string)=>`<div data-side="${side}">
    <label>${name}<select disabled></select></label>
    <div class="rv-batch"><button data-older disabled>Older</button><button data-newer disabled>Newer</button></div>
  </div>`
  dialog.innerHTML=`<header><div><h2 id="rv-site-title">${copies?'Draft recovery copies':'Site release history'}</h2>
    <p>${copies?'Compare a saved copy with the current draft.':'Compare published versions and your working draft.'}</p></div><button data-close aria-label="Close">×</button></header>
    <div class="rv-tools rv-pair">${picker('left',copies?'Draft copy to restore':'Version to restore')}${copies?'<p data-copy></p>':picker('right','Compare with')}</div>
    <p role="status">${loading}</p><div class="rv-body" tabindex="0" aria-label="Site changes"></div>
    <p data-impact role="region" aria-live="polite" tabindex="0" aria-label="Impact on the current draft"></p>
    <p role="alert"></p><footer><small>This replaces the whole draft and reloads the builder. The live site stays unchanged.</small>
    <button class="rv-primary" disabled>Restore to draft</button></footer>`
  const $=<T extends HTMLElement=HTMLElement>(selector:string)=>required<T>(dialog,selector)
  const body=$('.rv-body'), status=$('[role=status]'), error=$('[role=alert]'), restore=$<HTMLButtonElement>('.rv-primary')
  let ticket=0,current:{id:string,review:string}|undefined,restoring=false
  const impact=$('[data-impact]')
  $('[data-close]').onclick=()=>dialog.close()
  dialog.oncancel=e=>{if(restoring) e.preventDefault()}
  dialog.onclose=()=>{ticket++;dialog.remove()}
  document.body.append(dialog)
  dialog.showModal()
  function selector(side:'left'|'right') {
    const host=$('[data-side='+side+']')
    const field=required<HTMLSelectElement>(host,'select'), older=required<HTMLButtonElement>(host,'[data-older]'), newer=required<HTMLButtonElement>(host,'[data-newer]')
    const cursors:(number|null)[]=[null]
    let cursor:number|null,records:Batch['records']=[]
    function fill(batch:Batch,id?:string|number) {
      cursor=batch.before
      records=batch.records
      field.innerHTML=(side==='right'?'<option value="">Current draft</option>':'')+batch.records.map(record=>
        '<option value="'+record.id+'">'+(copies?'Copy ':'Version ')+record.id+' · '+esc(dateLabel(site,record.created,true))+'</option>').join('')
      if (id!=null) field.value=String(id)
      field.disabled=false
      older.disabled=!cursor
      newer.disabled=cursors.length===1
    }
    async function move(previous:boolean) {
      const next=previous?cursors.at(-2):cursor
      const id=++ticket
      const enabled=[...dialog.querySelectorAll<HTMLButtonElement|HTMLSelectElement>('.rv-tools :is(button,select):enabled,.rv-primary:enabled')]
      const previousStatus=status.textContent
      const pending=!body.hasChildNodes() && left.field.value && left.field.value!==right?.field.value
      status.textContent=loading
      error.textContent=''
      for (const el of enabled) el.disabled=true
      let batch
      try {
        batch=await load(next)
      } catch (err) {
        if (id!==ticket) return
        if (pending) await compare()
        else status.textContent=previousStatus
        error.textContent=errorMessage(err)
        return
      } finally {
        for (const el of enabled) el.disabled=false
      }
      if (id!==ticket || !dialog.open) return
      if (previous) cursors.pop()
      else cursors.push(next??null)
      fill(batch,batch.records[0]?.id)
      compare()
    }
    older.onclick=()=>move(false)
    newer.onclick=()=>move(true)
    field.onchange=compare
    return {field,fill,selected:()=>records[field.selectedIndex]}
  }
  const left=selector('left'),right=copies?undefined:selector('right')
  async function compare() {
    const id=++ticket
    const a=left.field.value,b=right?.field.value || ''
    const record=left.selected()
    if(record && 'source' in record) $('[data-copy]').textContent=reasons[record.source]+' · Draft version '+record.version+
      ' · '+record.bytes.toLocaleString()+' bytes · '+dateLabel(site,record.created,true)+' '+zone
    current=undefined
    restore.disabled=true
    restore.textContent='Restore '+item+' '+a
    impact.textContent=''
    body.replaceChildren()
    error.textContent=''
    if (!a || a===b) {status.textContent='Choose two different versions.';return}
    status.textContent=copies?'Comparing drafts…':'Comparing releases…'
    try {
      const [review,to]=await Promise.all([
        api<ReplacementReview>(source+'/'+a+'?review=1'),
        b?api<Site>('releases/'+b):site
      ])
      if (id!==ticket || !dialog.open) return
      if(review.version!==version || !review.review) throw Error('The draft changed. Close this window and reopen History.')
      current={id:a,review:review.review}
      impact.textContent=replacementSummary(review.impact)
      const groups=compareReleases(review.site,to,authors)
      const rightName=b?'Version '+b:'Current draft'
      status.textContent=(copies?'Copy ':'Version ')+a+' → '+rightName+' · '+groups.length+' changed '+(groups.length===1?'section':'sections')
      if (groups.length) browseChanges(body,groups,rightName)
      else body.innerHTML='<p class="rv-empty">No changes to content or settings.</p>'
      restore.disabled=b?!compareReleases(review.site,site,authors).length:!groups.length
    } catch (err) {
      if (id===ticket) {status.textContent='';error.textContent=errorMessage(err)}
    }
  }
  restore.onclick=async()=>{
    if (!current || restore.disabled || !confirm('Replace your entire draft with '+item+' '+current.id+'? '+impact.textContent+' The live site stays unchanged.')) return
    restoring=true
    restore.disabled=true
    const close=$<HTMLButtonElement>('[data-close]')
    close.disabled=true
    $('.rv-tools').inert=body.inert=true
    status.textContent='Saving a recovery copy and restoring the draft…'
    try {await onRestore(current.id,current.review)}
    catch (err) {
      restoring=close.disabled=false
      $('.rv-tools').inert=body.inert=false
      status.textContent=''
      error.textContent=errorMessage(err)
      close.focus()
    }
  }
  try {
    const latest=await load()
    if (!dialog.open) return
    if (!latest.records.length) {
      status.textContent=copies?'No draft recovery copies yet. Plinth saves one before replacing a draft.':'Publish the site to create the first version.'
      $('.rv-tools').hidden=$('footer').hidden=true
      return
    }
    left.fill(latest,key || latest.records[0].id)
    right?.fill(latest,'')
    await compare()
  } catch (err) {status.textContent='';error.textContent=errorMessage(err)}
}
