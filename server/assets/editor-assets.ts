import {readFileSync} from 'node:fs'
import {dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {scriptExtension} from '../paths.ts'
import {build,stop} from 'esbuild'

// Bundle browser entry points once per process. Platform plugins stay separate
// so a site can add or disable them independently of the editor.
export async function editorScripts(root:string,entries:Record<string,string>,failed?:(id:string)=>void) {
  try {
    const pluginEntries=Object.fromEntries(Object.entries(entries).filter(([key])=>key.startsWith('plugins/')))
    const readerEntries=Object.fromEntries(Object.entries(entries).filter(([key])=>!key.startsWith('plugins/')))
    const modules=await build({
      absWorkingDir:root,entryPoints:readerEntries,bundle:false,format:'esm',target:'es2022',platform:'browser',
      minify:true,charset:'utf8',outdir:'.',write:false
    })
    // A visitor can load just one plugin without an import map or the admin bundle.
    async function bundlePlugins(entryPoints:Record<string,string>) {
      const plugins=await build({
        absWorkingDir:root,entryPoints,bundle:true,format:'esm',target:'es2022',platform:'browser',
        splitting:true,chunkNames:'plugins/chunks/[hash]',
        minify:true,charset:'utf8',outdir:'.',write:false,logLevel:'silent',
        plugins:[{name:'browser-plugins',setup(build) {
          build.onLoad({filter:/\.server\.[cm]?[jt]sx?$/i},()=>({errors:[{text:'Browser plugins cannot import server companions'}]}))
        }}]
      })
      if(plugins.outputFiles.some(file=>!file.path.endsWith('.js'))) throw Error('Place plugin styles in the site theme')
      modules.outputFiles.push(...plugins.outputFiles)
    }
    if(Object.keys(pluginEntries).length) {
      try {await bundlePlugins(pluginEntries)}
      catch(error) {
        if(!failed) throw error
        // Only pay for individual builds when the shared build fails.
        for(const [key,path] of Object.entries(pluginEntries)) {
          try {await bundlePlugins({[key]:path})}
          catch {failed(key.slice('plugins/'.length))}
        }
      }
    }
    const result=await build({
      absWorkingDir:root,entryPoints:{
        admin:'public/editor/admin'+scriptExtension,manage:'public/admin/manage'+scriptExtension,
        login:'public/admin/login'+scriptExtension,site:'public/site/site'+scriptExtension
      },
      bundle:true,format:'esm',target:'es2022',platform:'browser',splitting:true,minify:true,charset:'utf8',
      external:['htmlparser2'],outdir:'.',write:false,metafile:true
    })
    return {modules:modules.outputFiles,bundles:result.outputFiles,preload:preloadLinks(result.metafile.outputs)}
  } finally {await stop()}
}

function preloadLinks(outputs:import('esbuild').Metafile['outputs']) {
  function links(name:string) {
    const shared=new Set<string>()
    function visit(file:string) {
      for(const {path,kind} of outputs[file].imports) {
        if(kind!=='import-statement' || shared.has(path)) continue
        shared.add(path)
        visit(path)
      }
    }
    visit(name+'.js')
    return Array.from(shared,path=>'<link rel="modulepreload" href="/'+path+'">').join('')
  }
  return Object.fromEntries(['admin','manage','login'].map(name=>[name,links(name)]))
}

// First-screen masks share the existing stylesheet. Less common and plugin
// icons retain the normal /icons/ URL as a CSS variable fallback.
const common='chevron-down plus files image palette layout-template blocks layout-dashboard settings chevron-right columns-3 x'
const masks:Record<string,string>={
  admin:common+' monitor tablet smartphone cloud-check cloud-upload messages-square search undo-2 redo-2 eye arrow-up-right layers history circle-help list-checks list-tree chevrons-down-up house panel-top square-dashed type align-left rectangle-horizontal panel-bottom ellipsis rows-3 chevron-up layout-grid align-horizontal-justify-start align-horizontal-justify-center align-horizontal-justify-end align-vertical-justify-start stretch-horizontal align-vertical-justify-center align-vertical-justify-end align-vertical-space-between',
  manage:common+' newspaper messages-square tags menu users wrench panels-top-left pencil-ruler pencil globe file-pen-line arrow-right file inbox trash-2 calendar-days log-out arrow-up-right'
}
export const lucideRoot=dirname(fileURLToPath(import.meta.resolve('lucide-static/package.json')))
export function screenIcons(name:string) {
  if(!masks[name]) return ''
  const variables=masks[name].split(' ').map(key=>{
    const svg=readFileSync(join(lucideRoot,'icons',key+'.svg'),'utf8')
    return '--plinth-'+key+':url("data:image/svg+xml,'+encodeURIComponent(svg)+'")'
  })
  return '\n/*! '+readFileSync(join(lucideRoot,'LICENSE'),'utf8')+' */\n:root{'+variables.join(';')+'}'
}
