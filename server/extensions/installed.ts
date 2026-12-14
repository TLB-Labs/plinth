import {readFileSync,readdirSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {coreRoot,projectRoot as root,scriptExtension} from '../paths.ts'
import {check,record} from '../input.ts'
import {officialPlugins,reservedPluginId,validateFields} from '../../public/extensions/extensions.ts'
import type {Plugin,Plugins,Themes} from '../../types/extensions.ts'
import type {ServerPlugin} from './server-extensions.ts'
import {validateServerPlugin} from './plugin-registration.ts'

export const plugins:Plugins=Object.create(null)
export const serverPlugins:Record<string,ServerPlugin>=Object.create(null)
export const pluginFailures=new Map<string,string>()
// The launcher rejects invalid values. Never import operator code before that check.
export const safeMode=process.env.PLINTH_SAFE_MODE!==undefined && process.env.PLINTH_SAFE_MODE!=='0'
export const themes:Themes=Object.create(null)
export const browserPlugins:Record<string,string>=Object.create(null)

const optionalHook=(value:unknown)=>value===undefined || typeof value==='function'
const project=join(root,'plugins')
const files=statSync(project,{throwIfNoEntry:false})?readdirSync(project):[]
const operators=new Set<string>()
for(const file of files) {
  const match=/^([\w-]+)(?:\.server)?\.[jt]s$/.exec(file)
  if(match) operators.add(match[1])
}
const official=join(coreRoot,'plugins','official')
const included=readdirSync(official)
for(const name of new Set([...operators,...officialPlugins])) {
  if(safeMode) {
    pluginFailures.set(name,'safe mode')
    plugins[name]={title:name,description:'Operator plugin disabled in safe mode.',icon:'blocks',render:()=>''}
    continue
  }
  if(operators.has(name) && reservedPluginId(name)) {
    pluginFailures.set(name,'reserved Plinth plugin ID')
    continue
  }
  const builtin=officialPlugins.includes(name)
  const directory=builtin?official:project
  const listed=builtin?included:files
  const extensions=builtin?[scriptExtension]:['.ts','.js']
  const browser=extensions.filter(ext=>listed.includes(name+ext))
  const companion=extensions.filter(ext=>listed.includes(name+'.server'+ext))
  if(browser.length>1 || companion.length>1) {
    pluginFailures.set(name,'duplicate ID')
    continue
  }
  if(!browser.length || companion.length && browser[0]!==companion[0]) {
    pluginFailures.set(name,'missing browser module')
    continue
  }
  if(name==='PlinthForms' && !companion.length) {
    pluginFailures.set(name,'missing server companion')
    continue
  }
  const path=join(directory,name+browser[0])
  let phase='browser import'
  try {
    const plugin:Plugin=(await import(pathToFileURL(path).href)).default
    phase='unsupported browser apiVersion (expected 1)'
    check(plugin?.apiVersion===undefined || plugin.apiVersion===1)
    phase='browser registration'
    check(record(plugin) &&
      [plugin.render,plugin.mount,plugin.beforeContent,plugin.afterContent,plugin.shortcode].every(optionalHook) &&
      [plugin.css,plugin.title,plugin.description,plugin.icon,plugin.version].every(value=>value===undefined || typeof value==='string') &&
      (plugin.defaults===undefined || record(plugin.defaults)))
    validateFields(plugin.fields,{block:true,trusted:true})
    validateFields(plugin.settings,{trusted:true})
    if(companion.length) {
      phase='server import'
      const imported=await import(pathToFileURL(join(directory,name+'.server'+companion[0])).href)
      const server:ServerPlugin=imported.default
      phase='unsupported server apiVersion (expected 1)'
      check(server?.apiVersion===undefined || server.apiVersion===1)
      phase='server registration'
      check(record(server) &&
        [server.validateDraft,server.validatePublication,server.activated,server.deactivated,server.published,server.draftSaved,server.filterHTML].every(optionalHook) &&
        [server.formChoices,server.routes,server.abilities].every(value=>value===undefined || record(value)))
      validateServerPlugin(name,server)
      if(name==='PlinthForms') check(server.validatePublication && typeof imported.publishedAnswers==='function')
      serverPlugins[name]=server
    }
    browserPlugins['plugins/'+name]=path
    plugins[name]=plugin
  } catch {pluginFailures.set(name,phase)}
}
for(const file of readdirSync(join(root,'themes'))) {
  if(/^[\w-]+\.css$/.test(file)) themes[file.slice(0,-4)]=readFileSync(join(root,'themes',file),'utf8')
}
