import {cpSync, copyFileSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {basename, dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {Marked} from 'marked'
import {build,stop} from 'esbuild'
import {guides,type Guide,type Article,type Topic,type Heading} from './guides.ts'
import {escape, icon, page, home} from './templates.ts'

const root=fileURLToPath(new URL('../',import.meta.url))
const output=join(root,'site')
const assets=join(output,'assets')
mkdirSync(assets,{recursive:true})
try {
  await build({absWorkingDir:root,entryPoints:['src/site.ts','src/theme.ts'],outdir:assets,
    bundle:true,format:'iife',platform:'browser',target:'es2022',minify:true})
} finally {await stop()}
for(const name of ['site.css','plinth.svg']) copyFileSync(join(root,'src',name),join(assets,name))
cpSync(join(root,'content/images'),join(assets,'images'),{recursive:true})
const font=join(root,'node_modules/@fontsource-variable/inter')
copyFileSync(join(font,'files/inter-latin-wght-normal.woff2'),join(assets,'inter.woff2'))
copyFileSync(join(root,'LICENSE'),join(assets,'plinth-license.txt'))
copyFileSync(join(font,'LICENSE'),join(assets,'inter-license.txt'))
copyFileSync(join(root,'node_modules/lucide-static/LICENSE'),join(assets,'lucide-license.txt'))

const paths=new Map(guides.map(guide=>[join(root,'content',guide.section.id,guide.id+'.md'),guide]))
if(new Set(guides.map(g=>g.id)).size!==guides.length) throw Error('Each guide needs a unique file name.')
const search:Topic[]=[]
const entities:Record<string,string>={
  '&quot;':'"','&amp;':'&','&gt;':'>','&lt;':'<','&#39;':"'",'&#x27;':"'"
}
const plain=(str:string)=>str.replace(/<[^>]*>/g,' ').replace(/&(?:quot|amp|gt|lt|#39|#x27);/g,x=>entities[x]).replace(/\s+/g,' ').trim()

// All Markdown is maintained with the documentation. No CMS data is read.
function article(path:string,guide:Guide):Article {
  const source=readFileSync(path,'utf8')
  const heading=source.match(/^# (.+)\n/)
  if(!heading) throw Error('Expected a title in '+path)
  const title=heading[1]
  const sections:Heading[]=[]
  const used=new Set<string>()
  const markdown=new Marked({
    gfm:true,
    walkTokens(token) {
      if(token.type!=='link' || /^(https?:|mailto:|#)/.test(token.href)) return
      const [file,fragment]=token.href.split('#')
      const target=paths.get(resolve(dirname(path),file))
      if(!target) throw Error('Unknown guide in '+basename(path)+': '+token.href)
      token.href=target.id+'.html'+(fragment?'#'+fragment:'')
    },
    renderer:{
      heading({tokens,depth}) {
        const label=this.parser.parseInline(tokens)
        const text=plain(label)
        const slug=text.toLowerCase().replace(/[’']/g,'').replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'')
        let id=slug
        for(let n=2;used.has(id);n++) id=slug+'-'+n
        used.add(id)
        sections.push({id,text,depth})
        return `<h${depth} id="${id}">${label}<a class="anchor" aria-label="Link to ${escape(text)}" href="#${id}">${icon('link')}</a></h${depth}>`
      },
      image({href,text}) {
        if(!/^\.\.\/images\/[a-z-]+\.jpg$/.test(href)) throw Error('Expected a local screenshot in '+path)
        return `<a class="shot" href="assets/images/${basename(href)}" aria-label="Enlarge screenshot · ${escape(text)}"><img src="assets/images/${basename(href)}" loading="lazy" width="1400" height="880" alt="${escape(text)}">${icon('expand')}</a>`
      }
    }
  })
  const html=markdown.parse(source.slice(heading[0].length),{async:false})
    .replaceAll('<table>','<div class="table-wrap" tabindex="0"><table>').replaceAll('</table>','</table></div>')
  const parts=html.split(/<h[2-6] id="[^"]+">.*?<\/h[2-6]>/)
  for(const [i,part] of parts.entries()) {
    const section=sections[i-1]
    search.push({url:guide.id+'.html'+(section?'#'+section.id:''),title:section?.text||title,
      guide:guide.name,group:guide.section.name,body:plain(part.replaceAll(/<pre>[\s\S]*?<\/pre>/g,''))})
  }
  return {title,sections,html,description:plain(html.match(/<p>(.*?)<\/p>/s)?.[1]||guide.section.intro).slice(0,170)}
}

for(const [path,guide] of paths) writeFileSync(join(output,guide.id+'.html'),page(guide,article(path,guide)))
writeFileSync(join(output,'index.html'),home())
writeFileSync(join(assets,'search.js'),'window.plinthTopics='+JSON.stringify(search))
console.log('Built '+guides.length+' guides and the documentation home page in docs/site.')
