// Snapshot the trusted handbook projects with Plinth's renderer. The standalone
// handbook can then ship these pages without depending on a running CMS.
import {execFileSync} from 'node:child_process'
import {globSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {buildSync} from 'esbuild'
import {blockStyleTags,escape,publicStyles,renderPage,skipLink,themeCSS} from '../public/site/render.ts'
import type {Site} from '../types/content.ts'
import type {Plugins} from '../types/extensions.ts'
import {officialPlugins} from '../public/extensions/extensions.ts'

const root=resolve(import.meta.dirname,'..')
const content=join(root,'docs/content')
const output=join(content,'previews')
const read=(path:string)=>readFileSync(path,'utf8')
function save(name:string,value:string,directory=output) {
  const path=join(directory,name)
  if(process.argv.includes('--check')) {
    if(read(path)!==value) throw Error('Outdated preview '+name+'. Run npm run docs:previews.')
  } else writeFileSync(path,value)
}

// Keep the standalone download identical to the files exercised by the installer test.
const example=join(content,'examples','studio-chart')
mkdirSync(join(example,'charts'),{recursive:true})
save('StudioChart.ts',read(join(root,'plugins/official/PlinthCharts.ts')),example)
save('charts/plot.ts',read(join(root,'plugins/official/charts/plot.ts')),example)

mkdirSync(output,{recursive:true})
const styles=publicStyles.map(name=>read(globSync(join(root,'public/*/'+name+'.css'))[0])).join('\n')
save('plinth.css',styles.replace('url(inter.woff2)','url(../inter.woff2)'))
const browser=buildSync({entryPoints:[join(root,'public/site/site.ts')],
  bundle:true,write:false,format:'iife',minify:true})
save('site.js','// Generated from public/site/site.ts by npm run docs:previews.\n'+browser.outputFiles[0].text)

const plugins:Plugins={}
mkdirSync(join(output,'plugins'),{recursive:true})
for(const id of readdirSync(join(content,'projects'))) {
  if(!/^[a-z-]+$/.test(id)) continue
  const dir=join(content,'projects',id)
  const {site}:{site:Site}=JSON.parse(read(join(dir,id==='romy-park'?'site.json':'with-plugins.json')))
  for(const name of site.plugins) {
    if(!officialPlugins.includes(name)) throw Error('Unknown workshop plugin '+name)
    if(plugins[name]) continue
    const entry=join(root,'plugins/official',name+'.ts')
    plugins[name]=(await import(entry)).default
    const bundle=buildSync({entryPoints:[entry],bundle:true,write:false,format:'esm',target:'es2022',
      platform:'browser',minify:true,external:['htmlparser2']})
    const notice=name==='PlinthMotion'?'/*! '+read(join(root,'node_modules/three/LICENSE'))+' */\n':''
    save('plugins/'+name+'.js',notice+bundle.outputFiles[0].text.replace(/[ \t]+$/gm,''))
  }
  // Run the normal preview path. There is no form inbox on the static host.
  // Service links in these practice files are examples on fictional domains.
  for(const category of site.settings?.consent?.categories||[]) {
    for(const service of category.services) delete service.url
  }
  site.previewPart=()=>''
  site.assetRoot='.'
  const theme=site.theme==='Tailwind'?
    execFileSync(process.execPath,['node_modules/@tailwindcss/cli/dist/index.mjs','-i','-','--minify'],{
      cwd:join(root,'themes/tailwind'),input:read(join(dir,'themes/tailwind/theme.css')),encoding:'utf8'
    }):read(join(root,'themes/Forma.css'))
  mkdirSync(join(output,id),{recursive:true})
  save(id+'/theme.css',themeCSS(site,theme)+'\n')
  for(const page of site.pages) {
    if(!/^[a-z-]*$/.test(page.slug)) throw Error('Expected a flat tutorial page URL.')
    const blockStyles=new Map<string,string>()
    const html=renderPage(site,page,plugins,false,{landmarks:true,blockStyles})
      .replaceAll('src="/uploads/','src="uploads/')
      .replace(/href="\/([a-z-]*)(#[-\w]+)?"/g,(_,slug,hash)=>'href="'+(slug||'index')+'.html'+(hash||'')+'"')
    save(id+'/'+(page.slug||'index')+'.html',`<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${escape(page.seoTitle || page.title+' — '+site.name)}</title>
<link rel="stylesheet" href="../plinth.css"><link rel="stylesheet" href="theme.css">${blockStyleTags(blockStyles)}
<script defer src="../site.js"></script>
</head><body style="margin:0">${skipLink(site)}<div class="site" data-preview>${html}</div></body></html>
`)
  }
}
