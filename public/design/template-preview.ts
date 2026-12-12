import type {Template,Pattern} from '../../types/content.ts'
import type {EditorState} from '../../types/admin.ts'
import {renderPage,themeCSS,publicStyles,escape as esc} from '../site/render.ts'
import {isSingle,newLayout,sampleContext} from './layouts.ts'
import {block,section} from '../blocks/model.ts'
import {resolveExtensions} from '../extensions/extensions.ts'
import {editorImage,thumbnail} from '../editor/editor-images.ts'
import {tr} from './template-i18n.ts'

// Use the dashboard's draft and declarative packages. Never load operator
// scripts, visitor modules or live pages to make a thumbnail.
type PreviewState=Pick<EditorState,'site'|'themes'> & Partial<Pick<EditorState,'authors'|'fonts'>>
export interface TemplatePreview {
  item?:Template
  slug:string
  title:string
  example?:string
  pattern?:never
}
type PreviewRow=TemplatePreview|{title:string,pattern:Pattern,example?:string,slug?:never,item?:never}
export function previewRenderer({site,themes,authors,fonts}:PreviewState) {
  const draft={...site,authors,fonts,image:editorImage}
  const packages=resolveExtensions({...site,pluginSettings:undefined},{themes,plugins:{}})
  const css=themeCSS(draft,packages.themes[site.theme] || '').replaceAll('<','\\3c ')
  const sheets=publicStyles.map(name=>'<link rel="stylesheet" href="'+new URL(name+'.css',import.meta.url).pathname+'">').join('')
  // The script-free navigation fallback expands every submenu. Show the
  // ordinary closed state in these static design previews instead.
  const head=`<!doctype html><html dir="${site.settings?.rtl?'rtl':'ltr'}"><head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'">
    <meta name="referrer" content="no-referrer">${sheets}<style>${css}
    html,body{margin:0;overflow:hidden;background:#f0f2f6}*{animation:none!important;transition:none!important}
    .site .plinth-nav .nav-switch+.nav-root.nav-panel{display:var(--links,flex);flex-direction:row;align-items:center}
    .site .plinth-nav .nav-root .nav-panel.nav-sub{display:none}
    .site .plinth-nav .nav-branch{display:flex}.site .plinth-nav .nav-switch{display:var(--switch,none)}
    .site[data-preview-card]{width:420px;margin:auto}
    body:has(.site[data-pattern]){height:100vh;display:flex;flex-direction:column}
    .site[data-pattern]{min-height:0;margin-block:auto;flex:none}</style></head>`
  return ({item,slug,title,example,pattern}:PreviewRow)=>{
    if(pattern) {
      const page=draft.pages.find(p=>p.id===example) || draft.pages[0]
      const body=renderPage(draft,{...page,children:pattern.children},packages.plugins,false,{fragment:true})
      return body?{head,body:'<main class="site" data-pattern>'+body+'</main>'}:''
    }
    const design=item || newLayout(site,slug,title)
    const {page,...context}=sampleContext(draft,design,example)
    let sample=page
    if (!page.id && isSingle(slug)) {
      sample={...page,title:tr('Example entry'),children:[section('',[block('heading',{text:tr('Entry content'),size:46})])]}
    }
    const body=renderPage(draft,sample,packages.plugins,false,{...context,template:design,card:slug==='query-card'})
    if (!body) return ''
    const format=sample.type==='post'?' data-format="'+esc(sample.postFormat||'standard')+'"':''
    return {head,body:'<main class="site"'+format+(slug==='query-card'?' data-preview-card':'')+'>'+body+'</main>'}
  }
}

export function observePreviews(root:HTMLElement,current:PreviewState,rows:PreviewRow[]) {
  let render:ReturnType<typeof previewRenderer>|undefined
  const sizes=new ResizeObserver(entries=>{
    for(const {target,contentRect} of entries) {
      const frame=target.querySelector('iframe')
      if(frame) frame.style.transform='scale('+contentRect.width/Number(frame.width)+')'
    }
  })
  function mount(box:HTMLElement) {
    const row=rows[Number(box.dataset.preview)]
    try {
      render??=previewRenderer(current)
      const html=render(row)
      if(html) {
        const template=document.createElement('template')
        template.innerHTML=html.body
        // Inert parsing avoids starting media downloads or prefetching links.
        for(const node of template.content.querySelectorAll('source,track,script,iframe,object,embed')) node.remove()
        for(const node of template.content.querySelectorAll('a[href],audio[src],video[src]')) {
          node.removeAttribute('href')
          node.removeAttribute('src')
        }
        for(const image of template.content.querySelectorAll<HTMLImageElement>('img[src]')) {
          image.src=thumbnail(image.getAttribute('src')!,480)
          image.removeAttribute('srcset')
        }
        const frame=document.createElement('iframe')
        frame.tabIndex=-1
        frame.title=row.title
        frame.setAttribute('sandbox','allow-same-origin')
        frame.width=row.slug==='query-card'?'768':'1120'
        frame.height=String(Number(frame.width)*5/8)
        frame.srcdoc=html.head+'<body inert>'+template.innerHTML+'</body></html>'
        box.replaceChildren(frame)
        sizes.observe(box)
        return
      }
    } catch {
      // The editor remains accessible even if a particular preview cannot render.
    }
    box.textContent=tr('Open the editor to preview this design.')
  }
  const nearby=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries) {
      if(isIntersecting && target instanceof HTMLElement) mount(target)
      else {
        sizes.unobserve(target)
        target.replaceChildren()
      }
    }
  },{rootMargin:'200px 0px'})
  for(const box of root.querySelectorAll('[data-preview]')) nearby.observe(box)
  return ()=>{nearby.disconnect();sizes.disconnect()}
}
