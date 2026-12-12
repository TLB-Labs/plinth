import {readFileSync,readdirSync} from 'node:fs'
import {join,extname} from 'node:path'
import {fileURLToPath} from 'node:url'
import type {Plugins,Themes} from '../../types/extensions.ts'
import type {ServerPlugin} from './server-extensions.ts'

const root=fileURLToPath(new URL('../../',import.meta.url))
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
  browserPlugins['plugins/'+name]='plugins/'+file
  plugins[name]=(await import('../../plugins/'+file)).default
  if(files.includes(companion)) serverPlugins[name]=(await import('../../plugins/'+companion)).default
}
for(const file of readdirSync(join(root,'themes'))) {
  if(/^[\w-]+\.css$/.test(file)) themes[file.slice(0,-4)]=readFileSync(join(root,'themes',file),'utf8')
}
