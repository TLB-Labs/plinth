import type {Block,DB,Site} from '../types.ts'
import type {PluginIssue} from '../../types/admin.ts'
import type {Plugin,Plugins} from '../../types/extensions.ts'
import type {ServerPlugin} from './server-extensions.ts'
import {select} from '../sqlite.ts'
import {check} from '../input.ts'
import {readShortcode} from '../../public/blocks/story.ts'
import {permalink,walkBlocks} from '../../public/site/content.ts'
import {officialPlugins,validateValues} from '../../public/extensions/extensions.ts'

// Never put a module's exception text, paths or settings in an HTTP response.
export class PluginFailure extends Error {
  readonly status=422
  readonly id:string
  readonly phase:string
  constructor(id:string,phase:string) {
    super(id+' failed during '+phase+'. Ask the operator to check the plugin and restart after file changes.')
    this.id=id
    this.phase=phase
  }
}

export function repairStep(phase:string) {
  if(phase==='browser import' || phase==='server import') return 'Check module dependencies and the matching lockfile, then restart.'
  if(phase==='browser registration' || phase==='server registration') return 'Check the default export, fields and hook declarations, then restart.'
  if(phase==='browser build') return 'Check browser imports for server-only code, then restart.'
  if(phase==='safe mode') return 'Restore the matching files and restart with PLINTH_SAFE_MODE unset.'
  return 'Review Plugins, repair the project and restart. Check readiness.'
}

export function renderPlugin(id:string,phase:string,render:()=>string) {
  try {
    const html:unknown=render()
    if(typeof html==='string') return html
    if(html instanceof Promise) void html.catch(()=>{})
  } catch { /* The public response must not include the plugin's exception. */ }
  throw new PluginFailure(id,phase)
}

export function guardRendering(id:string,plugin:Plugin):Plugin {
  const {render,shortcode,beforeContent,afterContent}=plugin
  return {...plugin,
    render:(...args)=>{
      if(!render) throw new PluginFailure(id,'missing block renderer')
      return renderPlugin(id,'block rendering',()=>render.apply(plugin,args))
    },
    shortcode:shortcode && ((...args)=>renderPlugin(id,'shortcode rendering',()=>shortcode.apply(plugin,args))),
    beforeContent:beforeContent && (ctx=>renderPlugin(id,'before content',()=>beforeContent(ctx))),
    afterContent:afterContent && (ctx=>renderPlugin(id,'after content',()=>afterContent(ctx)))}
}

function sources(site:Site) {
  return [site,...(site.packages||[]).filter(pkg=>pkg.kind==='theme')]
}

// storyContent resolves these exact, case-sensitive tags before plugin names.
const builtins=new Set(['site-title','site-tagline','page-title','excerpt','author','search','posts','audio','video','gallery'])

// Preview and removal walk exactly the same content, including reusable designs.
function references(site:Site,id:string,remove=false) {
  const locations:string[]=[]
  const key=id.toLowerCase()
  const owner=site.plugins.find(name=>name.toLowerCase()===key)
  function match(b:Block) {
    if(b.type!=='shortcode') return b.type==='plugin-'+id?b.type:undefined
    const tag=readShortcode(b.shortcode)?.tag
    if((!owner || owner===id) && tag && !builtins.has(tag) && tag.toLowerCase()===key) return '['+tag+']'
  }
  for(const source of sources(site)) {
    const trees=[...('pages' in source?source.pages:[]),...(source.templates||[]),...(source.patterns||[])]
    for(const tree of trees) {
      const matches:string[]=[]
      function visit(parent:{children?:Block[]}) {
        if(!parent.children) return
        for(const block of parent.children) {
          const kind=match(block)
          if(kind) matches.push(kind+' #'+block.id)
          else visit(block)
        }
        if(remove) parent.children=parent.children.filter(block=>!match(block))
      }
      visit(tree)
      if(!matches.length) continue
      const label='name' in tree?'Pattern “'+tree.name+'”':tree.type==='template'?'Template “'+tree.title+'”':
        tree.type+' “'+tree.title+'” '+permalink(site,tree)
      const theme='pages' in source?'':' · '+source.title+' #'+source.id
      locations.push(label+' #'+tree.id+theme+' · '+matches.length+' · '+matches.join(', '))
    }
    if(remove && source.patterns) source.patterns=source.patterns.filter(pattern=>pattern.children.length)
  }
  return {active:site.plugins.includes(id),settings:Object.keys(site.pluginSettings?.[id]||{}).length,locations}
}

export function createPluginRecovery(db:DB,plugins:Plugins,modules:Record<string,ServerPlugin>,failures:Map<string,string>,safeMode:boolean) {
  const requirements=select(db,'SELECT plugin,draft,publication FROM plugin_requirements',{plugin:'text',draft:'number',publication:'number'})
  const remember=db.prepare(`INSERT INTO plugin_requirements(plugin,draft,publication) VALUES (?,?,?)
    ON CONFLICT(plugin) DO UPDATE SET draft=max(draft,excluded.draft),publication=max(publication,excluded.publication)
    WHERE draft<excluded.draft OR publication<excluded.publication`)
  const forget=db.prepare('DELETE FROM plugin_requirements WHERE plugin=?')
  const read=()=>new Map(requirements.all().map(row=>[row.plugin,row]))
  let cache:ReturnType<typeof read>|undefined
  // Keep the union until both the draft and release have intentionally let go.
  function record(draft:Site,live:Site|null) {
    if(safeMode) return
    const prior=cache || read()
    // The caller may still roll back. Read the committed requirements on next use.
    cache=undefined
    const used=new Set([...draft.plugins,...(live?.plugins||[])])
    for(const id of used) {
      const plugin=modules[id]
      if(!plugin) continue
      remember.run(id,Number(!!plugin.validateDraft),Number(!!plugin.validatePublication))
    }
    for(const id of prior.keys()) if(!used.has(id)) forget.run(id)
  }
  function reason(site:Site,id:string) {
    const expected=cache??=read()
    if(site.packages?.some(pkg=>pkg.kind==='plugin' && pkg.id===id) && !expected.has(id)) return
    if(failures.has(id)) return failures.get(id)
    if(!Object.hasOwn(plugins,id)) return 'missing browser module'
    const hooks=expected.get(id)
    if(hooks && !modules[id]) return 'missing server companion'
    if(hooks?.draft && !modules[id].validateDraft) return 'missing draft validator'
    if(hooks?.publication && !modules[id].validatePublication) return 'missing publication validator'
    try {validateValues(plugins[id].settings,site.pluginSettings?.[id])}
    catch {return 'incompatible settings'}
  }
  function requireActive(site:Site) {
    for(const id of site.plugins) {
      const phase=reason(site,id)
      if(phase) throw new PluginFailure(id,phase)
    }
  }
  function inspect(draft:Site,live:Site|null) {
    const issues=new Map<string,PluginIssue>()
    if(!safeMode) for(const [id,phase] of failures) issues.set(id,{id,phase})
    if(live) for(const id of live.plugins) {
      const phase=reason(live,id)
      if(phase) issues.set(id,{id,phase,live:true})
    }
    const blocks=new Set<string>()
    for(const source of sources(draft)) {
      for(const tree of [...('pages' in source?source.pages:[]),...(source.templates||[]),...(source.patterns||[])]) {
        walkBlocks(tree,b=>{if(b.type.startsWith('plugin-')) blocks.add(b.type.slice(7))})
      }
    }
    const configured=Object.entries(draft.pluginSettings||{}).filter(([,values])=>Object.keys(values||{}).length).map(([id])=>id)
    const ids=new Set([...draft.plugins,...configured,...blocks])
    for(const id of ids) {
      const phase=reason(draft,id) || (blocks.has(id) && plugins[id] && !plugins[id].render && 'missing block renderer')
      if(phase) issues.set(id,{...issues.get(id),id,phase,draft:references(draft,id)})
    }
    return [...issues.values()]
  }
  function retirement(draft:Site,live:Site|null,id:string) {
    if(!safeMode) check(Object.hasOwn(plugins,id) && !officialPlugins.includes(id) && !failures.has(id) &&
      !draft.packages?.some(pkg=>pkg.kind==='plugin' && pkg.id===id),'Choose an installed project plugin.')
    const count=(table:'form_responses'|'plugin_options')=>db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table)
      ?select(db,'SELECT count(*) AS total FROM '+table+' WHERE plugin=?',{total:'number'}).one(id).total:0
    return {
      draft:references(draft,id),live:live?references(live,id):undefined,
      releases:select(db,'SELECT count(*) AS total FROM releases',{total:'number'}).one().total,
      copies:select(db,'SELECT count(*) AS total FROM draft_copies',{total:'number'}).one().total,
      responses:count('form_responses'),options:count('plugin_options')
    }
  }
  function remove(draft:Site,id:string) {
    check(safeMode,'Start in safe mode to remove a project plugin.',409)
    const copy=structuredClone(draft)
    references(copy,id,true)
    copy.plugins=copy.plugins.filter(item=>item!==id)
    if(copy.pluginSettings) delete copy.pluginSettings[id]
    return copy
  }
  return {safeMode,record,inspect,requireActive,retirement,remove}
}
