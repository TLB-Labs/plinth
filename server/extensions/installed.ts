import {readFileSync,readdirSync} from 'node:fs'
import {join,extname} from 'node:path'
import {pathToFileURL} from 'node:url'
import {coreRoot,projectRoot as root,scriptExtension} from '../paths.ts'
import {officialPlugins} from '../../public/extensions/extensions.ts'
import type {Plugins,Themes} from '../../types/extensions.ts'
import type {ServerPlugin} from './server-extensions.ts'

export const plugins:Plugins=Object.create(null)
export const serverPlugins:Record<string,ServerPlugin>=Object.create(null)
export const safeMode=process.env.PLINTH_SAFE_MODE==='1'
export const themes:Themes=Object.create(null)
export const browserPlugins:Record<string,string>=Object.create(null)
async function load(directory:string,file:string,files:string[]) {
  const name=file.slice(0,-3)
  if(Object.hasOwn(plugins,name)) throw Error('Duplicate plugin ID '+name)
  if(safeMode) {
    plugins[name]={title:name,description:'Operator plugin disabled in safe mode.',icon:'blocks',render:()=>''}
    return
  }
  const companion=name+'.server'+extname(file)
  const path=join(directory,file)
  browserPlugins['plugins/'+name]=path
  plugins[name]=(await import(pathToFileURL(path).href)).default
  if(files.includes(companion)) serverPlugins[name]=(await import(pathToFileURL(join(directory,companion)).href)).default
}
const project=join(root,'plugins')
const files=readdirSync(project)
for(const file of files) {
  if(/^[\w-]+\.[jt]s$/.test(file)) await load(project,file,files)
}
const official=join(coreRoot,'plugins','official')
const included=readdirSync(official)
for(const name of officialPlugins) await load(official,name+scriptExtension,included)
for(const file of readdirSync(join(root,'themes'))) {
  if(/^[\w-]+\.css$/.test(file)) themes[file.slice(0,-4)]=readFileSync(join(root,'themes',file),'utf8')
}
