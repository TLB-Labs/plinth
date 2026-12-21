import type {DB,Store,Publication,Site,Entry,Block,User} from '../types.ts'
import type {PluginPackage,PluginField} from '../../types/extensions.ts'
import {select} from '../sqlite.ts'
import {draftLimit} from '../input.ts'
import {coreRoot,source} from '../paths.ts'
import { readFileSync, statSync } from 'node:fs'
import { lstat,opendir } from 'node:fs/promises'
import { temporaryUpload } from '../media/media.ts'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { requirePermission } from './accounts.ts'
import { check } from '../content/content-store.ts'
import { permalink, reserved, status } from '../../public/site/content.ts'
import {visibleMenu} from '../../public/content/menu-model.ts'
import { fieldValues } from '../../public/extensions/extensions.ts'
import { isEdge, isTemplate, layoutFor, missingSlot } from '../../public/design/layouts.ts'
import { currentMenu, mediaURL } from '../../public/site/render.ts'

type Source={href:string;label:string}
type Level='ok'|'review'|'issue'|'info'
type Finding=Source & {id:string;level:Level;title:string;detail:string;examples:Source[]}
type Link={destination:string;fragment:string;from:Source}
const version:string = JSON.parse(readFileSync(new URL('../../package.json',import.meta.url),'utf8')).version
const images = fileURLToPath(new URL('../../public/images/',import.meta.url))
const maxFiles = 200
const size = (bytes:number) => bytes<1048576 ? Math.ceil(bytes/1024)+' KiB' : (bytes/1048576).toFixed(1)+' MiB'
const count = (n:number,one:string,many=one+'s') => n+' '+(n===1?one:many)

function finding() {
  const examples = new Map<string,Source>()
  let total = 0
  return {
    add(source:Source) {
      total++
      if (examples.size<5) examples.set(source.href,source)
    },
    result() {return {total,examples:[...examples.values()]}}
  }
}

function scanContent(site:Site,live:Publication|null) {
  const paths = new Map<string,{anchors:Set<string>;inherited?:Set<string>}>(), links:Link[] = [], sources = new Map<string,Source>()
  const duplicates = finding(), missingAlt = finding(), broken = finding()
  const settings = {href:'/admin/settings',label:'Site settings'}
  const navigation = {href:'/admin/navigation',label:'Navigation'}
  const menus = new Map<string,ReturnType<typeof visibleMenu>>()
  const templates = (site.templates || []).filter(t=>t.enabled)
  const templateAnchors = new Map<Entry,Set<string>>(), incomplete = finding()
  const plugins = new Map((site.packages || []).filter((pkg):pkg is PluginPackage=>pkg.kind==='plugin' && site.plugins.includes(pkg.id)).map(pkg=>[pkg.id,pkg]))
  function media(src:string|undefined,source:Source) {
    if (src && mediaURL(src) && !sources.has(src)) sources.set(src,source)
  }
  media(site.settings?.icon,settings)
  media(site.settings?.logo,settings)
  media(site.settings?.shareImage,settings)
  function link(value:string|undefined,from:Source,path?:string|null) {
    if (typeof value!=='string') return
    let url=value
    if (site.settings?.url && url.startsWith(site.settings.url+'/')) url=url.slice(site.settings.url.length)
    if (!/^(#|\/(?!\/))/.test(url)) return
    const [target,fragment] = url.split('#')
    let destination = target.split('?')[0] || path || ''
    try {destination=decodeURI(destination).normalize('NFC')} catch {}
    if (mediaURL(destination)) media(destination,from)
    else if (destination) links.push({destination,fragment,from})
  }
  function fields(schema:PluginField[]|undefined,values:Record<string,string>|undefined,source:Source,path?:string|null) {
    const data = fieldValues(schema,values)
    for (const field of schema || []) if (field.type==='url') link(data[field.key],source,path)
  }
  for (const pkg of plugins.values()) {
    fields(pkg.settings,site.pluginSettings?.[pkg.id],{href:'/admin/plugins',label:'Plugin settings'})
  }
  for (const page of [...templates,...site.pages]) {
    if (page.trashedAt) continue
    const path = isTemplate(page) ? null : permalink(site,page)
    const source = {href:(path?'/admin?page=':'/admin?template=')+encodeURIComponent(page.id),label:path || 'Template '+page.slug}
    const layout = layoutFor(site,page)
    const inherited = layout?templateAnchors.get(layout):undefined
    const anchors = new Set<string>()
    if (path) {
      if (paths.has(path)) duplicates.add(source)
      paths.set(path,{anchors,inherited})
    } else {
      if (missingSlot(page)) incomplete.add(source)
      templateAnchors.set(page,anchors)
    }
    function image(src?:string,alt?:string) {
      media(src,source)
      if (src && (typeof alt!=='string' || !alt.trim())) missingAlt.add(source)
    }
    function visit(node:Block) {
      if (node.hidden) return
      if (node.anchor) {
        if (anchors.has(node.anchor) || inherited?.has(node.anchor)) duplicates.add(source)
        anchors.add(node.anchor)
      }
      if (node.type==='image') image(node.src,node.alt)
      if (node.type==='media-text') image(node.source,node.alt)
      if (node.type==='gallery') for (const item of node.items||[]) image(item.src,item.alt)
      if (['file','audio','video'].includes(node.type)) media(node.source,source)
      if (node.coverVideo) media(node.coverVideo,source)
      if (Array.isArray(node.slides)) for (const slide of node.slides) media(slide,source)
      if (['link','button','brand'].includes(node.type)) link(node.url,source,path)
      if (node.type.startsWith('plugin-')) fields(plugins.get(node.type.slice(7))?.block?.fields,node.values,source,path)
      for (const mark of node.marks || []) if (mark.type==='link') link(mark.href,source,path)
      const menu = currentMenu(site,node)
      if (menu) {
        const items=menus.get(menu.id) || visibleMenu(site,menu)
        for (const item of items) {
          if (!menus.has(menu.id) || item.url.startsWith('#')) link(item.url,navigation,path)
        }
        menus.set(menu.id,items)
      } else for (const child of node.children || []) visit(child)
    }
    image(page.featuredImage,page.imageAlt)
    for (const child of page.children) if (!layout || !isEdge(child)) visit(child)
  }
  for (const {destination,fragment,from} of links) {
    const target=paths.get(destination)
    if (target) {
      const {anchors,inherited} = target
      if (fragment && /^[\w-]+$/.test(fragment) && fragment!=='top' && !anchors.has(fragment) && !inherited?.has(fragment)) broken.add(from)
    } else if (/^\/[\p{L}\p{M}\p{N}-]+(?:\/[\p{L}\p{M}\p{N}-]+)*$/u.test(destination) &&
      !reserved.has(destination.split('/')[1]) &&
      !live?.files.has(destination) && !live?.guarded.has(destination)) broken.add(from)
  }
  return {sources,duplicates:duplicates.result(),broken:broken.result(),missingAlt:missingAlt.result(),incomplete:incomplete.result()}
}

async function checkFiles(db:DB,uploads:string,sources:Map<string,Source>) {
  const row = select(db,'SELECT size FROM media WHERE src=?',{size:'number'})
  const missing = finding()
  let checked = 0
  for (const [src,source] of sources) {
    if (checked===maxFiles) break
    checked++
    const record = row.get(src)
    const bundled = src.startsWith('/images/')
    const path = join(bundled?images:uploads,src.slice(src.lastIndexOf('/')+1))
    const file = await lstat(path).catch(()=>null)
    if (!file?.isFile() || (record ? file.size!==record.size : !bundled)) missing.add(source)
  }
  return {...missing.result(),checked}
}

// Finish each query before waiting on the filesystem so the scan never holds a WAL reader open.
async function checkOriginals(db:DB,uploads:string,lastId:number) {
  const rows=select(db,`SELECT id,src,size,trashed FROM media
    WHERE starter=0 AND id>? AND id<=? ORDER BY id LIMIT 32`,{id:'number',src:'text',size:'number',trashed:'number'})
  const examples:Source[]=[]
  let last=0,checked=0,missing=0,trash=0
  while(last<lastId) {
    const batch=rows.all(last,lastId)
    if(!batch.length) break
    const files=await Promise.all(batch.map(({src})=>/^\/uploads\/[\w-]+\.\w+$/.test(src)?
      lstat(join(uploads,src.slice(9))).catch(()=>null):null))
    for(const [index,{id,src,size,trashed}] of batch.entries()) {
      checked++
      last=id
      const file=files[index]
      if(file?.isFile() && file.size===size) continue
      missing++
      if(trashed) trash++
      if(examples.length<5) examples.push({href:'/admin/media',label:(trashed?'Trash':'Media')+' #'+id+' · '+src})
    }
  }
  return {checked,missing,trash,examples}
}

export function createHealth({db,store,uploads}:{db:DB;store:Store;uploads:string}) {
  return async function health(user:User) {
    requirePermission(user,'admin')
    check(!user.application,'Sign in to review site health.',403)
    const {site,version:draftVersion,publishedPages,hasRelease} = store.state(user)
    const live = store.published()
    const today = Date.now()
    const checks:Finding[] = []
    function add(id:string,level:Level,title:string,detail:string,href:string,label:string,examples:Source[]=[]) {
      checks.push({id,level,title,detail,href,label,examples})
    }
    const recovery=store.diagnostics()
    if(recovery) {
      const status=recovery.status==='maintenance'?'The published site is temporarily unavailable.':
        recovery.status==='retained'?'The last valid output is still in use.':'Check the affected plugins before editing.'
      const list=recovery.issues.map(i=>(i.id || 'Site')+' ('+i.phase+')')
      add('plugins',recovery.status==='maintenance'?'issue':'review','Plugin recovery',status+' '+list.join(', '),'/admin/plugins','Plugins')
    }
    const owner = db.prepare('SELECT 1 FROM accounts WHERE owner=1 AND disabled=0').get()
    add('owner',owner?'ok':process.env.PLINTH_PASSWORD?'review':'issue','Administrator access',
      owner?'An active owner account is configured.':process.env.PLINTH_PASSWORD?
        'Legacy password access is active. Set up a site owner.':'Anyone with access to this local editor can administer the site. Set up an owner.',
      '/admin/people','People')
    const requests = select(db,'SELECT count(*) AS n FROM privacy_requests WHERE verified IS NOT NULL AND expires>?',{n:'number'}).one(today).n
    add('privacy',requests?'review':'ok','Privacy requests',requests ?
      count(requests,'confirmed request')+' awaiting review.':'No confirmed requests are awaiting review.',
      '/admin/tools#privacy','Privacy')
    const {sqlite,stored,draftBytes} = select(db,'SELECT sqlite_version() AS sqlite,version AS stored,octet_length(draft) AS draftBytes FROM site WHERE id=1',{sqlite:'text',stored:'number',draftBytes:'number'}).one()
    const dbBytes = select(db,'PRAGMA page_count',{page_count:'number'}).one().page_count * select(db,'PRAGMA page_size',{page_size:'number'}).one().page_size
    const journal = select(db,'PRAGMA journal_mode',{journal_mode:'text'}).one().journal_mode
    const small = dbBytes<=8*1024*1024
    const consistent = stored===draftVersion && (!small || select(db,'PRAGMA quick_check(1)',{quick_check:'text'}).one().quick_check==='ok')
    add('database',consistent ? small?'ok':'info':'issue','Database',
      !consistent?'The saved draft version or database check failed. Check a separate backup before making changes.':
        small?'The saved draft version matches and SQLite’s quick check passed.':
        'The draft version matches. Use the backup command for an integrity check on this larger database.',
      '#backup-guide','Backup guide')
    if (process.platform!=='win32') {
      const dir=dirname(uploads), file=join(dir,'plinth.sqlite')
      const shared=[dir,file,file+'-wal',file+'-shm',file+'-journal'].some(path=>
        ((statSync(path,{throwIfNoEntry:false})?.mode || 0) & 0o077)!==0)
      add('permissions',shared?'review':'ok','Data permissions',shared?
        'Ask the operator to restrict the data directory and SQLite files to the server account. Use 0700 for the directory and 0600 for files.':
        'The data directory and SQLite file modes grant no group or other access.',
        '#backup-guide','Backup guide')
    }
    const integrity=source?{level:'info' as const,detail:'Source checkout. Release file checks require a packaged Plinth runtime.'}:
      await (await import('./integrity.ts')).checkRelease(coreRoot,version)
    add('integrity',integrity.level,'Release files',integrity.detail,'/admin/tools#backup-guide','Back up and restore')
    const totals = select(db,'SELECT count(*) AS files,coalesce(sum(size),0) AS bytes,coalesce(max(id),0) AS lastId FROM media WHERE starter=0',
      {files:'number',bytes:'number',lastId:'number'}).one()
    const history=select(db,`SELECT count(*) AS releases,coalesce(sum(octet_length(content)),0) AS releaseBytes,
      coalesce(sum(octet_length(content)) FILTER (WHERE created>=?),0) AS recentReleaseBytes,
      coalesce((SELECT octet_length(content) FROM releases ORDER BY id DESC LIMIT 1),0) AS latestReleaseBytes FROM releases`,
      {releases:'number',releaseBytes:'number',recentReleaseBytes:'number',latestReleaseBytes:'number'}).one(new Date(today-30*86400000).toISOString())
    const info = {plinth:version,node:process.versions.node,sqlite,journal,databaseBytes:dbBytes,draftBytes,draftLimit,...history,uploadedFiles:totals.files,
      uploadBytes:totals.bytes,plugins:site.plugins.length,packages:site.packages?.length || 0,templates:site.templates?.length || 0,
      entries:site.pages.length,publicEntries:live?.site.pages.length || 0}
    const staged = new Map(publishedPages.map(p=>[p.id,p.updatedAt]))
    const pending = site.pages.filter(p=>!p.trashedAt && (!staged.has(p.id) || staged.get(p.id)!==p.updatedAt)).length
    const drafts = site.pages.filter(p=>p.draft && !p.trashedAt).length
    const scheduled = site.pages.filter(p=>status(p,today)==='Scheduled').length
    add('publication','info','Publication',hasRelease ?
      `${info.publicEntries} public now · ${pending} new or changed · ${count(drafts,'draft')} · ${scheduled} scheduled in the working site.` :
      'No release yet. The public site will appear after the first publication.','/admin/library','Content')
    add('configuration','info','Site configuration',
      `${site.theme} theme · ${count(info.templates,'template')} · ${site.settings?.language || 'en-GB'} · ${site.settings?.timezone || 'UTC'}.`,
      '/admin/settings','Settings')
    add('extensions','info','Extensions',count(info.plugins,'enabled plugin')+' · '+count(info.packages,'installed theme or plugin package')+'.',
      '/admin/plugins','Plugins')
    add('storage','info','Storage',`${size(dbBytes)} database · ${size(totals.bytes)} in ${count(totals.files,'upload')}, including Trash.`,
      '/admin/media','Media')
    let partials=0,partialBytes=0
    const directory=await opendir(uploads).catch(()=>null)
    if(!directory) add('temporary-uploads','issue','Temporary uploads',
      'Could not inspect the uploads directory. Ask the operator to check its location and permissions.','/admin/media','Media')
    for await (const entry of directory ?? []) {
      if(!entry.isFile() || !temporaryUpload.test(entry.name)) continue
      const file=await lstat(join(uploads,entry.name)).catch(error=>{
        if(error.code!=='ENOENT') throw error
      })
      if(file?.isFile()) {partials++;partialBytes+=file.size}
    }
    if(partials) add('temporary-uploads','review','Temporary uploads',
      `${size(partialBytes)} in ${count(partials,'temporary file')} outside the library. Wait for uploads to finish and check again. If files remain, ask the operator to check them with Plinth stopped.`,
      '/admin/media','Media')
    add('draft-size',draftBytes>=draftLimit*0.9?'review':'info','Saved draft',
      `${draftBytes.toLocaleString('en-GB')} bytes of UTF-8 JSON. The whole draft must stay below ${draftLimit.toLocaleString('en-GB')} bytes (32 MiB). Cleaning history won’t reduce it.`,
      '/admin/library','Content')
    add('releases','info','Release history',
      `${count(history.releases,'full snapshot')} · ${size(history.releaseBytes)} retained · ${size(history.recentReleaseBytes)} from the last 30 days · ${size(history.latestReleaseBytes)} latest. Even publishing one entry saves a full snapshot.`,
      '/admin/tools#retention','Storage and retention')
    const originals=await checkOriginals(db,uploads,totals.lastId)
    add('originals',originals.missing?'issue':'ok','Backup originals',
      `Checked ${originals.checked} uploads including Trash. `+(originals.missing?
        `${originals.missing} missing or inconsistent, including ${originals.trash} in Trash. Restore the originals before backup or permanently delete only unused items from Trash.`:
        'All checked originals match their recorded sizes.'),'/admin/media','Media',originals.examples)
    const {sources,duplicates,broken,missingAlt,incomplete} = scanContent(site,live)
    if (info.templates) add('templates',incomplete.total?'issue':'ok','Site templates',incomplete.total ?
      count(incomplete.total,'enabled template')+' with a missing or repeated Entry content or Query results block.':'Enabled templates have their required blocks.',
      '/admin/templates','Templates',incomplete.examples)
    async function mediaCheck(id:string,title:string,files:Map<string,Source>) {
      const missing = await checkFiles(db,uploads,files)
      const limited = files.size>missing.checked
      add(id,missing.total?'issue':limited?'info':'ok',title,
        `Checked ${missing.checked} of ${files.size} distinct files. ${missing.total ? count(missing.total,'missing or inconsistent file')+'.' : 'No issues in the files checked.'}`,
        '/admin/media','Media',missing.examples)
    }
    await mediaCheck('media','Referenced media in the draft',sources)
    if(live) await mediaCheck('live-media','Referenced media on the public site',scanContent(live.site,live).sources)
    add('paths',duplicates.total?'issue':'ok','URLs and anchors',duplicates.total ?
      count(duplicates.total,'duplicate path or anchor')+' found. Use unique paths and page anchors.':'No duplicate page paths or anchors found.',
      '/admin/library','Content',duplicates.examples)
    add('links',broken.total?'issue':'ok','Internal links',broken.total ?
      count(broken.total,'link')+' to missing page paths or anchors.':'Checked page links and anchors have a destination.',
      '/admin/navigation','Navigation',broken.examples)
    add('alt',missingAlt.total?'review':'ok','Image descriptions',missingAlt.total ?
      count(missingAlt.total,'image placement')+' with blank alternative text. Leave decorative images blank.':'No blank descriptions on the content images checked.',
      '/admin','Builder',missingAlt.examples)
    return {checkedAt:new Date(today).toISOString(),info,checks}
  }
}
