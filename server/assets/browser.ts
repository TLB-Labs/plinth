import {createHash} from 'node:crypto'
import {brotliCompressSync,constants} from 'node:zlib'
import {readFileSync,readdirSync} from 'node:fs'
import {basename,join,extname,relative,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import type {PreparedFile} from '../types.ts'
import {plugins,serverPlugins,safeMode,browserPlugins,pluginFailures} from '../extensions/installed.ts'
import {prepare} from '../content/publication.ts'
import {publicStyles} from '../../public/site/render.ts'
import {editorScripts,screenIcons} from './editor-assets.ts'
import {coreRoot as root,scriptExtension} from '../paths.ts'

const types:Record<string,string> = { '.js':'text/javascript', '.css':'text/css', '.webp':'image/webp', '.jpg':'image/jpeg', '.avif':'image/avif',
  '.png':'image/png', '.gif':'image/gif', '.html':'text/html', '.svg':'image/svg+xml', '.woff2':'font/woff2' }
const files = new Map<string,PreparedFile>()
function asset(url:string,path:string) {
  files.set(url,prepare(readFileSync(resolve(root,path)),types[extname(path)]))
}
// Source directories have no effect on the public asset names. The editor
// and the smaller set of public reader modules are versioned separately.
const entries={...browserPlugins}
if(process.env.PLINTH_DEV==='1' && !process.env.PLINTH_ORIGIN) entries['dev-reload']='scripts/dev-reload'+scriptExtension
for(const file of readdirSync(join(root,'public'),{recursive:true,encoding:'utf8'})) {
  const name=basename(file)
  if(/^[\w-]+\.css$/.test(name)) {
    if(files.has('/'+name)) throw Error('Duplicate stylesheet '+name)
    asset('/'+name,join('public',file))
  } else if(/^[\w-]+\.[jt]s$/.test(name) && name.endsWith(scriptExtension)) {
    const key=name.slice(0,-3)
    if(Object.hasOwn(entries,key)) throw Error('Duplicate browser module '+name)
    entries[key]=join('public',file)
  }
}
const {modules,bundles,preload}=await editorScripts(root,entries,id=>{
  pluginFailures.set(id,'browser build')
  delete plugins[id]
  delete serverPlugins[id]
  delete browserPlugins['plugins/'+id]
})
for(const file of modules) {
  const url='/'+relative(root,file.path).split(sep).join('/')
  const source=url.startsWith('/plugins/')?file.text:file.text.replace(/((?:from\s*|import\s*\(?\s*)["'])(?:\.\.\/[\w-]+\/|\.\/)([\w-]+)\.[jt]s(["'])/g,'$1./$2.js$3')
  files.set(url,prepare(source,types['.js']))
}
asset('/inter.woff2',fileURLToPath(import.meta.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')))
if(safeMode) for(const name of Object.keys(plugins)) {
  files.set('/plugins/'+name+'.js',prepare('export default {...'+JSON.stringify(plugins[name])+',render:()=>""}',types['.js']))
}
for (const name of readdirSync(join(root,'public/images'))) {
  asset('/images/' + name, 'public/images/' + name)
  files.get('/images/'+name)!.cache='public, max-age=86400'
}

// ES modules use relative imports. Version each graph together, including lazy modules.
function versionFiles(prefix:string,entries:Map<string,PreparedFile>) {
  const digest=createHash('sha256')
  for(const [name,file] of entries) digest.update(name).update(file.etag)
  const path=prefix+digest.digest('base64url').slice(0,22)
  for(const [name,file] of entries) {
    if(file.gzip && !file.br) file.br=brotliCompressSync(file.content,{params:{[constants.BROTLI_PARAM_QUALITY]:5}})
    files.set(path+name,{...file,immutable:true})
  }
  return path
}
function stylesheet(paths:string[],extra='') {
  return prepare(paths.map(name=>files.get(name)!.content.toString()).join('\n')+extra,types['.css'])
}
const editorFiles=new Map([...files].filter(([name])=>/^\/(?:plugins\/(?:chunks\/)?)?[\w-]+\.(js|css|woff2)$/.test(name)))
const screens:Record<string,string>={}
for(const file of bundles) editorFiles.set('/'+basename(file.path),prepare(Buffer.from(file.contents),types['.js']))
for(const name of ['admin','manage','login']) {
  const paths:string[]=[]
  const template=readFileSync(join(root,'public',name==='admin'?'editor':'admin',name+'.html'),'utf8')
  screens[name]=template.replace(/<link rel="stylesheet" href="(\/[\w-]+\.css)">/g,(_,file)=>{
    paths.push(file)
    return paths.length===1?'<link rel="stylesheet" href="/'+name+'.bundle.css">'+preload[name]:''
  })
  editorFiles.set('/'+name+'.bundle.css',stylesheet(paths,screenIcons(name)))
}
const editorRoot=versionFiles('/_editor/',editorFiles)
function screen(name:string) {
  return prepare(screens[name].replace(/(src|href)="(\/[\w.-]+\.(?:js|css))"/g,(_,attr,path)=>attr+'="'+editorRoot+path+'"'))
}
files.set('/admin',screen('admin'))
files.set('/admin/login',screen('login'))
const management=screen('manage')
const visitorFiles=new Map<string,PreparedFile>()
visitorFiles.set('/site.css',stylesheet(publicStyles.map(name=>'/'+name+'.css')))
// Lazy imports resolve beside the entry module under both versioned origins.
for(const [name,file] of files) if(name.startsWith('/plugins/chunks/')) {
  visitorFiles.set(name,file)
}
for(const name of ['site.js','navigation.js','embeds.js','photo.js','cover.js','carousel.js','checklist-controls.js','reading-controls.js','collection-controls.js','cookie-controls.js','cookie-controls.css','tones.js','content.js','html.js','i18n.js','responsive-image.js','comments.js','comments.css','inter.woff2']) {
  visitorFiles.set('/'+name,files.get('/'+name)!)
}
for(const [name,plugin] of Object.entries(plugins)) {
  if(plugin.css) visitorFiles.set('/plugins/'+name+'.css',prepare(plugin.css,types['.css']))
  if(typeof plugin.mount!=='function') continue
  const path='/plugins/'+name+'.js'
  visitorFiles.set(path,files.get(path)!)
}
const assetRoot=versionFiles('/_plinth/',visitorFiles)


export {files,asset,editorRoot,assetRoot,management}
