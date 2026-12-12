import {readFileSync,readdirSync} from 'node:fs'
import {join,extname} from 'node:path'
import {pathToFileURL} from 'node:url'
import {projectRoot as root} from '../paths.ts'
import type {Plugins,Themes} from '../../types/extensions.ts'
import type {ServerPlugin} from './server-extensions.ts'

export const plugins:Plugins=Object.create(null)
export const serverPlugins:Record<string,ServerPlugin>=Object.create(null)
export const safeMode=process.env.PLINTH_SAFE_MODE==='1'
export const themes:Themes=Object.create(null)
export const browserPlugins:Record<string,string>=Object.create(null)
const files=readdirSync(join(root,'plugins'))
for(const file of files) {
  if(!/^[\w-]+\.[jt]s$/.test(file)) continue
  const name=file.slice(0,-3)
  if(Object.hasOwn(plugins,name)) throw Error('Duplicate plugin ID '+name)
  if(safeMode) {
    plugins[name]={title:name,description:'Operator plugin disabled in safe mode.',icon:'blocks',render:()=>''}
    continue
  }
  const companion=name+'.server'+extname(file)
  const path=join(root,'plugins',file)
  browserPlugins['plugins/'+name]=path
  plugins[name]=(await import(pathToFileURL(path).href)).default
  if(files.includes(companion)) serverPlugins[name]=(await import(pathToFileURL(join(root,'plugins',companion)).href)).default
}
for(const file of readdirSync(join(root,'themes'))) {
  if(/^[\w-]+\.css$/.test(file)) themes[file.slice(0,-4)]=readFileSync(join(root,'themes',file),'utf8')
}
