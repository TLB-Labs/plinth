import type {Block,BlockOptions,RenderOptions} from '../../types/blocks.ts'
import type {Plugins,PluginContext} from '../../types/extensions.ts'
import type {Site,Entry} from '../../types/content.ts'
import {navigationHTML} from '../content/menu-model.ts'
import {resolveBindings} from '../blocks/bindings.ts'
import {checklistCSS} from '../blocks/checklist.ts'
import {cookieDetailsCSS} from '../blocks/cookie-details.ts'
import {readingCSS} from '../blocks/reading-preferences.ts'
import {footnotes} from '../blocks/footnotes.ts'
import {locale,translate} from './i18n.ts'
import {searchMetadata,structuredData} from './search-metadata.ts'
import {fitGridSpan,gridColumns,gridTracks,trackCount} from '../blocks/grid.ts'
import {imageAttrs,imageLoading,imageSrcset} from './responsive-image.ts'
import {coverPosition} from '../blocks/photo-block.ts'
import {toneDefinitions} from './tones.ts'
import {backgroundEffects,designCSS,paint,textEffects,themeStyles,validClasses,scopedCSS} from '../design/design.ts'
import {deviceStyle} from '../design/responsive.ts'
import {fontKey,fontCSS,bodyFontFile} from '../design/fonts.ts'
import { collectionCSS, loopContent } from '../blocks/loop.ts'
import { commentContent } from '../blocks/comment-blocks.ts'
import { storyContent,partNavigation } from '../blocks/story.ts'
import { widgetContent } from '../blocks/widgets.ts'
import { fieldValues } from '../extensions/extensions.ts'
import {pluginOverrides} from '../extensions/plugin-fields.ts'
import { isTemplate,layoutFor,isEdge,sampleContext,archiveLayout } from '../design/layouts.ts'

export function escape(value:unknown) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'})[c]!)
}
const arrow = '<svg class="arrow" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 16 16 4M4 4h12v12"/></svg>'
const mark = '<svg viewBox="0 0 36 34" fill="currentColor" aria-hidden="true"><path d="M0 31 12 3h6L6 31zm10 0L22 3h6L16 31zm10 0L30 8l6 23z"/></svg>'
const chevron = '<svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.6" fill="none"><path d="M3 12h17m-7-7 7 7-7 7"/></svg>'
export const mediaURL = (path:unknown) => typeof path==='string' && /^\/(images|uploads)\/[\w-]+\.(webp|jpg|png|gif|avif|mp3|wav|ogg|m4a|mp4|webm|pdf|vtt)$/.test(path) ? path : ''
export function coverImage(b:BlockOptions,page:Pick<Entry,'featuredImage'>) {
  return (b.coverSource==='featured' && localMedia(page.featuredImage,'image',mediaURL)) ||
    localMedia(b.slides?.[0],'image',mediaURL)
}
const hasCover=(b:BlockOptions)=>b.type==='section' && (b.slides?.length || b.coverSource==='featured' || b.coverSource==='video')
const hasSlides=(b:BlockOptions)=>(b.slides?.length||0)>1 && (!b.coverSource || b.coverSource==='images')
// Eager images need a width before layout. Lazy images use this as a fallback
// when the browser cannot select from the actual rendered width with sizes=auto.
function imageHint(path:Block[]) {
  function size(device:string) {
    let width=100,cap=Infinity
    for(const [i,block] of path.entries()) {
      const style=deviceStyle(block,device)
      const fraction=(style.width || 100)/100
      width*=fraction
      cap=Math.min(cap*fraction,style.maxWidth || Infinity,style.contentWidth || Infinity)
      let share=1
      if(style.layoutMode==='grid' && (!style.gridPattern || style.gridPattern==='equal') && path[i+1]) {
        const span=deviceStyle(path[i+1],device).gridSpan || 1
        share=Math.min(1,span/gridColumns(style,device))
      }
      if((block.type==='posts' || block.type==='query-results') && block.pager!=='carousel' && block.pager!=='tabs') {
        share=1/Math.min(device==='Mobile'?1:device==='Tablet'?2:4,Number(block.columns)||1)
      }
      width*=share
      cap*=share
    }
    const vw=Math.ceil(width)+'vw'
    return Number.isFinite(cap)?'min('+vw+', '+Math.ceil(cap)+'px)':vw
  }
  const mobile=size('Mobile'),tablet=size('Tablet'),desktop=size('Desktop')
  return (mobile===tablet?'':'(max-width:580px) '+mobile+', ')+(tablet===desktop?'':'(max-width:900px) '+tablet+', ')+desktop
}
// With object-fit:cover, the browser may have to scale a landscape photo to
// the section's height before cropping both sides on a narrow screen.
function coverHint(b:BlockOptions,ratio:number) {
  const size=(full:boolean|undefined,height?:number)=>{
    if(full) return 'max(100vw, '+Math.ceil(100*ratio)+'svh)'
    if(height!=null) return height?'max(100vw, '+Math.ceil(height*ratio)+'px)':'100vw'
    if(!b.minHeight) return '100vw'
    const width=ratio*b.minHeight
    return 'max('+Math.max(100,Math.ceil(width/10))+'vw, '+Math.ceil(width*.79)+'px)'
  }
  const desktop=size(b.fullHeight)
  const tablet=size(b.tablet?.fullHeight??b.fullHeight,b.tablet?.minHeight)
  const mobile=size(b.mobile?.fullHeight??b.tablet?.fullHeight??b.fullHeight,b.mobile?.minHeight??b.tablet?.minHeight)
  return (mobile===tablet?'':'(max-width:580px) '+mobile+', ')+(tablet===desktop?'':'(max-width:900px) '+tablet+', ')+desktop
}
const coverVideo=(b:BlockOptions)=>b.type==='section' && b.coverSource==='video' ? localMedia(b.coverVideo,'video',mediaURL) : ''
export const safeURL = (url:unknown) => typeof url==='string' && !/[\x00-\x1f\\]/.test(url) && /^(https?:\/\/|mailto:|tel:|#|\/(?!\/))/i.test(url) ? escape(url) : '#'
const color = (c?:string) => c && /^#[0-9a-f]{6}$/i.test(c) ? c : ''
const choice = (value:string, options:string[], fallback:string) => options.includes(value) ? value : fallback
export function themeCSS(site:Pick<Site,'styles'|'fonts'>,theme:string) {
  const s=site.styles || {}
  const fonts=['Inter','Georgia','Arial','Verdana','monospace']
  const rules=[]
  if (fonts.includes(s.body||'')||fontKey(s.body)) rules.push('--body:'+s.body)
  if (color(s.accent)) rules.push('--accent:'+s.accent)
  if (fonts.includes(s.heading||'')||fontKey(s.heading)) rules.push('--display:'+s.heading)
  if (color(s.paper)) rules.push('--paper:'+s.paper)
  if (color(s.ink)) rules.push('--ink:'+s.ink)
  return fontCSS(site.fonts)+theme+'\n.site{'+rules.join(';')+'}'+designCSS(s)+scopedCSS(s.customCSS)
}
export function currentMenu(site:Pick<Site,'menus'|'primaryMenu'>,b:BlockOptions) {
  if(b.type!=='nav' || b.menuId==='local') return
  return site.menus?.find(m=>m.id===(b.menuId || site.primaryMenu))
}
const shadows:Record<string,string> = {
  none:'none',soft:'0 3px 12px rgb(10 20 40 / .10)',
  medium:'0 8px 24px rgb(10 20 40 / .16)',deep:'0 18px 48px rgb(10 20 40 / .24)'
}
function styles(b:BlockOptions, responsive=false, top=false, flow=false, inherited=b) {
  const unit = (n:number) => responsive ? Number(n) + 'px' : Number(n) / 10 + 'cqw'
  const rules = []
  if (flow && b.layoutMode) {
    rules.push('--flow-display:'+(b.layoutMode==='grid'?'grid':'flex'))
    if (b.layoutMode!=='grid') rules.push('flex-direction:'+(b.layoutMode==='row'?'row':'column'),
      'flex-wrap:'+(b.layoutMode==='row'?'var(--flow-wrap)':'nowrap'))
  } else if (responsive && b.row != null) rules.push('flex-direction:' + (b.row ? 'row' : 'column'))
  if (flow && b.wrap!=null) rules.push('--flow-wrap:'+(b.wrap?'wrap':'nowrap'))
  if (flow && trackCount(b.gridColumns)) rules.push('grid-template-columns:'+gridTracks(b.gridColumns,b.gridPattern))
  if (trackCount(b.gridSpan)) rules.push('grid-column:span '+b.gridSpan)
  if (trackCount(b.gridRowSpan)) rules.push('grid-row:span '+b.gridRowSpan)
  if (b.padding) rules.push('padding:' + b.padding.map((n,i)=>i%2?'max('+unit(n)+',var(--inset))':unit(n)).join(' '))
  if (!responsive || b.padding) {
    // Keep controls clear of the content, even when the section grows.
    if (hasSlides(inherited)) rules.push('padding-bottom:max('+unit(b.padding?.[2]||0)+',62px,10cqw)')
    else if (coverVideo(inherited)) rules.push('padding-bottom:max('+unit(b.padding?.[2]||0)+',72px)')
  }
  if (b.margin) {
    const [above,right,below,left]=b.margin.map(unit)
    rules.push('--outside:'+unit(Number(b.margin[1])+Number(b.margin[3])))
    if (top) rules.push('margin-block:'+above+' '+below,'--manual-left:'+left,'--manual-right:'+right)
    else rules.push('margin:'+b.margin.map(unit).join(' '))
  }
  if (b.gap != null) rules.push('gap:'+(flow?'var(--track-row-gap,'+unit(b.gap)+') ':'')+unit(b.gap))
  if (flow && b.rowGap!=null) rules.push('--track-row-gap:'+unit(b.rowGap),'row-gap:'+unit(b.rowGap))
  if (b.minHeight!=null || (inherited.type==='section' && b.fullHeight!=null)) {
    // Switching full height off restores the original units, including a desktop cover's floor.
    const height=inherited.minHeight
    const pixels=responsive && (b.minHeight!=null || inherited.tablet?.minHeight!=null)
    if (inherited.type==='section' && inherited.fullHeight===true) rules.push('min-height:var(--plinth-viewport-height,100svh)')
    else if (height==null) rules.push('min-height:auto')
    else if (pixels) rules.push('min-height:'+Number(height)+'px')
    else {
      const scaled=Number(height)/10+'cqw'
      rules.push('min-height:'+(hasCover(inherited)?'max('+Number(height)*.79+'px,'+scaled+')':scaled))
    }
  }
  if (b.width) rules.push('width:'+Number(b.width)+'%','--box-width:'+Number(b.width)+'%','flex:0 1 auto')
  if (b.maxWidth!=null) rules.push('--box-max:'+(b.maxWidth?Number(b.maxWidth)+'px':'100%'))
  if (b.maxWidth!=null || b.margin) rules.push('max-width:min(var(--box-max),100% - var(--outside))')
  if (b.contentWidth!=null) rules.push('--inset:'+(b.contentWidth?
    'max(0px,(min(var(--box-width),var(--box-max),100% - var(--outside)) - '+Number(b.contentWidth)+'px)/2)':'0px'))
  if (b.selfAlign) {
    const align=choice(b.selfAlign,['start','center','end','stretch'],'auto')
    rules.push('align-self:'+align)
    if (top) rules.push('--position-start:'+(['center','end'].includes(align)?'auto':'initial'),
      '--position-end:'+(['center','start'].includes(align)?'auto':'initial'))
  }
  if (b.align) rules.push('align-items:' + choice(b.align, ['start','center','end','stretch'], 'start'))
  if (b.justify) rules.push('justify-content:' + choice(b.justify, ['start','center','end','space-between'], 'start'))
  if (flow && b.justify) rules.push('justify-items:'+choice(b.justify,['start','center','end'],'stretch'))
  if (b.size) {
    const floor = b.type === 'heading' ? .55 : .66
    rules.push(responsive ? 'font-size:' + unit(b.size) : 'font-size:clamp(' + Number(b.size)*floor + 'px,' + unit(b.size) + ',' + Number(b.size)*1.35 + 'px)')
  }
  if (b.font) rules.push('font-family:' + (fontKey(b.font)?b.font:choice(b.font,['Inter','Georgia','Arial','Verdana','monospace'],'inherit')))
  if (b.leading) rules.push('line-height:' + Number(b.leading) + '%')
  if (b.tracking!=null) rules.push('letter-spacing:'+Number(b.tracking)+'px')
  if (b.weight) rules.push('font-weight:' + Number(b.weight))
  if (b.textAlign) rules.push('text-align:' + choice(b.textAlign, ['left','center','right'], 'left'))
  if (b.radius != null) rules.push('border-radius:' + Number(b.radius) + 'px')
  if (b.borderWidth) rules.push('border-width:'+b.borderWidth.map(n=>Number(n)+'px').join(' '),'border-style:var(--edge-style)')
  if (b.borderStyle) {
    const style=choice(b.borderStyle,['solid','dashed','dotted','double'],'none')
    rules.push('--edge-style:'+style,'border-style:'+style)
  }
  if (color(b.borderColor)) rules.push('border-color:'+paint(b,'borderColor'))
  if (typeof b.shadow==='string' && Object.hasOwn(shadows,b.shadow)) rules.push('box-shadow:'+shadows[b.shadow])
  if (color(b.color)) rules.push('color:' + paint(b,'color'))
  if (color(b.bg)) rules.push('background-color:' + paint(b,'bg'))
  if(['heading','paragraph','post-title','post-excerpt','site-title','site-tagline'].includes(inherited.type||'')) rules.push(...textEffects(b,inherited))
  else rules.push(...backgroundEffects(b,inherited))
  if (hasCover(b) && b.photo?.focus) rules.push(...coverPosition(b.photo))
  if (b.overlay != null) rules.push('--shade:' + Number(b.overlay) / 100)
  return responsive ? rules.map(rule => rule + '!important').join(';') : rules.join(';')
}
// CSS text deduplicates repeated blocks. Only installed plugin rules have a public asset name.
export type BlockStyles=Map<string,string>
export function blockStyleTags(styles:BlockStyles,root='') {
  let tags='',inline=''
  for(const [css,plugin] of styles) {
    // Keep page-relative resource URLs and imports relative to the document.
    if(root && plugin && !/@import\b|\burl\s*\(\s*['"]?(?!\/|[a-z][\w+.-]*:)[^\s'")]/i.test(css)) {
      if(inline) tags+='<style>'+inline+'</style>'
      inline=''
      tags+='<link rel="stylesheet" href="'+escape(root+'/plugins/'+plugin+'.css')+'">'
    } else inline+=css+'\n'
  }
  return tags+(inline?'<style>'+inline+'</style>':'')
}

interface RenderExtras {
  landmarks?:boolean
  listing?:string
  imageOrder?:{header:boolean;main:boolean}
  ancestors?:Block[]
  example?:string
  page?:Entry
  template?:Pick<Entry,'children'|'footnotesHidden'> & Partial<Pick<Entry,'slug'|'type'>>
  rows?:Entry[]
  navigation?:string
  fragment?:boolean
  card?:boolean
  noteScopes?:{next:number}
  toneDefs?:Map<string,string>
  blockStyles?:BlockStyles
  coverSizes?:string
  staticCovers?:boolean
  thread?:string
  query?:string
  searchType?:string
  profile?:string
}
type PageInput=Partial<Entry> & Pick<Entry,'title'>
function completeEntry(input:PageInput):input is Entry {
  return input.id!==undefined && input.type!==undefined && input.slug!==undefined && input.children!==undefined
}
function renderEntry(input:PageInput):Entry {
  if(completeEntry(input)) return input
  return {...input,id:input.id??'',type:input.type??'',slug:input.slug??'',children:input.children??[]}
}
export function renderPage(site:Site, input:PageInput, plugins:Plugins, edit = false, extras:RenderExtras = {}):string {
  let page=renderEntry(input)
  const toneDefs=extras.toneDefs || new Map<string,string>()
  const blockStyles=extras.blockStyles || new Map<string,string>()
  const template=isTemplate(page)?page:extras.template || (!edit && !extras.fragment && layoutFor(site,page))
  const layout=template || page
  const staticCovers=edit || extras.staticCovers
  if(isTemplate(page)) {
    extras={...sampleContext(site,page,extras.example),...extras}
    page=extras.page!
  }
  const noteScopes=extras.noteScopes || {next:0}
  const notes=footnotes(layout,{site,escape,safeURL,edit,scope:++noteScopes.next,
    resolve:item=>resolveBindings(site,page,item,{mediaURL,safeURL})})
  function context(key:string):PluginContext {
    return {site,page,edit,escape,safeURL,mediaURL,textContent,permalink,settings:fieldValues(plugins[key].settings,site.pluginSettings?.[key])}
  }
  function placements(slot:'beforeContent'|'afterContent') {
    if(!page.id || !page.type || extras.fragment || layout.slug==='query-card' && isTemplate(layout)) return ''
    let result=''
    for(const key of site.plugins||[]) {
      const hook=plugins[key]?.[slot]
      if(typeof hook!=='function') continue
      const html=hook(context(key))
      if(html) result+='<div class="ext-placement">'+html+'</div>'
    }
    return result
  }
  const desktop:string[]=[], tablet:string[]=[], mobile:string[]=[], tabletOnly:string[]=[]
  const roots=new Set(layout.children)
  const first=layout.children[0],last=layout.children.at(-1)
  const masthead=first?.kind==='header'?first:undefined
  const colophon=last?.kind==='footer' || last?.name==='Footer'?last:undefined
  const imageOrder=extras.imageOrder || {header:false,main:false}
  const ancestors=extras.ancestors || []
  function render(item:Block,parent?:Block):string {
    if (item.hidden) return ''
    const b=fitGridSpan(item.bindings?resolveBindings(site,page,item,{mediaURL,safeURL}):item,parent)
    const type = b.type
    const children = () => {
      ancestors.push(b)
      const html=(b.children||[]).map(child=>render(child,b)).join('')
      ancestors.pop()
      return html
    }
    const sectionTag=extras.landmarks && item===masthead?'header':extras.landmarks && item===colophon?'footer':'section'
    const tag = ['heading','post-title'].includes(type) ? ([1,2,3,4,5,6].includes(b.level||0) ? 'h'+b.level : 'h2') :
      type === 'paragraph' ? 'p' : ['link','button','brand'].includes(type) ? 'a' :
      type === 'section' ? sectionTag : type === 'nav' ? 'nav' : 'div'
    const flow=type==='section' && [b,b.tablet,b.mobile].some(layer=>layer && (layer.layoutMode || layer.wrap!=null || layer.rowGap!=null || layer.gridColumns))
    const classes = ['node', type, type==='post-title' && 'heading', type==='query-results' && 'posts',
      !b.layoutMode && b.row && 'row', !b.layoutMode && b.grid && 'grid',flow && 'has-layout',b.outline && 'outline',
      b.kind === 'header' && 'header', hasCover(b) && 'backdrop'].filter(Boolean)
    if(b.cssClass && validClasses(b.cssClass)) classes.push(b.cssClass.trim())
    // Leave editable sections in flow so a pinned header never covers the layer being edited.
    const pin=!edit && type==='section' && roots.has(item) && !extras.card && !(isTemplate(layout) && layout.slug==='query-card') &&
      (b.stickToTop || b.tablet?.stickToTop || b.mobile?.stickToTop)
    if (b.tablet || b.mobile || b.hideDesktop || pin) {
      const name = 'view-'+String(b.id).replace(/[^\w-]/g,'')
      classes.push(name)
      const selector='.site .node.'+name
      const hide=selector+'{display:none!important}'
      if (b.hideDesktop) desktop.push(hide)
      if (b.tablet?.hidden) tabletOnly.push(hide)
      if (b.mobile?.hidden) mobile.push(hide)
      if (pin) {
        // Disjoint ranges let an explicit off setting restore normal header stacking.
        for (const [device,rules] of [['Desktop',desktop],['Tablet',tabletOnly],['Mobile',mobile]] as const) {
          const {stickToTop,stickyOffset=0}=deviceStyle(b,device)
          if (stickToTop===true && Number.isFinite(stickyOffset) && stickyOffset>=0 && stickyOffset<=500) {
            rules.push(selector+'{position:sticky;top:'+stickyOffset+'px;z-index:10}')
          }
        }
      }
      for (const [overrides,rules] of [[b.tablet,tablet],[b.mobile,mobile]] as const) {
        if (!overrides) continue
        let declarations=styles(overrides,true,roots.has(item),flow,deviceStyle(b,rules===tablet?'Tablet':'Mobile'))
        if(overrides.values && type.startsWith('plugin-')) {
          const controls=pluginOverrides(plugins[type.slice(7)]?.fields,overrides.values)
          if(controls) declarations+=(declarations?';':'')+controls
        }
        if (declarations) rules.push(selector+'{'+declarations+'}')
      }
    }
    const poster=type==='section'?coverImage(b,page):''
    const cover=poster && site.image?.(poster)
    let imageHints:RenderOptions['imageHints']
    if(cover || type==='image' && b.src || type==='featured-image' && page.featuredImage || type==='site-logo' && site.settings?.logo) {
      const root=ancestors[0] || item
      const header=root===masthead
      const eligible=!edit && root!==colophon && (!extras.fragment || !!extras.imageOrder)
      let priority:'high'|'eager'|'lazy'='lazy'
      if(eligible && header && !imageOrder.header) {
        imageOrder.header=true
        priority='eager'
      } else if(eligible && !header && !imageOrder.main && type!=='site-logo') {
        imageOrder.main=true
        priority='high'
      }
      imageHints={priority,sizes:!cover && site.image?imageHint([...ancestors,b]):'100vw'}
    }
    const fallback=poster && !cover?';background-image:url('+poster+')':''
    let attrs = 'class="' + escape(classes.join(' ')) + '" style="' + escape(styles(b,false,roots.has(item),flow)+fallback) + '"'
    if (edit) attrs += ' data-id="' + escape(b.id) + '"'
    if (!edit && type==='math') attrs+=' role="region" tabindex="0" aria-label="'+escape(b.name || translate(site,'Equation'))+'"'
    if (b.anchor && !extras.card) attrs += ' id="' + escape(b.anchor) + '"'
    if (tag === 'a') attrs += ' href="' + safeURL(b.url) + '"'+(b.external===true?' target="_blank" rel="noopener noreferrer"':'')
    const options={escape,mediaURL,safeURL,arrow,edit,image:site.image,imageHints,site,toneDefs,reference:notes.reference(b)}
    let html
    if(type==='reading-preferences') blockStyles.set(readingCSS,'')
    if(type==='cookie-details' && (edit || site.settings?.consent?.mode==='basic' || site.settings?.consent?.mode==='advanced')) blockStyles.set(cookieDetailsCSS,'')
    if((type==='list'||type==='ordered-list') && b.checklist) blockStyles.set(checklistCSS,'')
    if(type==='footnotes') html=notes.section(item)
    else if(type==='post-content') {
      const children=template?page.children.filter(child=>!isEdge(child)):[]
      html=children.length ? renderPage(site,{...page,children},plugins,false,{fragment:true,toneDefs,noteScopes,staticCovers,blockStyles,imageOrder,ancestors:[...ancestors,b]}) :
        (edit?'<span class="empty-block">Entry content appears here</span>':'')
    } else if(type==='query-results' || type==='posts') {
      if(type==='posts' && b.visitorFilter && b.pager!=='carousel' && b.pager!=='tabs') blockStyles.set(collectionCSS,'')
      html=extras.card?'':loopContent(site,page,b,extras.rows,options,
        (item,card)=>renderPage(site,item,plugins,false,{template:card,fragment:true,card:true,toneDefs,noteScopes,staticCovers,blockStyles,
          imageOrder:b.limit===1?imageOrder:undefined,ancestors:[...ancestors,b]}))
    } else if(type==='query-pagination') {
      html=extras.navigation || (edit?'<span class="empty-block">Previous · Next</span>':'')
    } else if(type==='archive-description') {
      html=escape(page.description)+(extras.profile||'') || (edit?'<span class="empty-block">Archive description</span>':'')
    } else if(type==='search' && extras.query!==undefined) {
      html=searchForm(escape,extras.query,b.placeholder,site,b.postType||extras.searchType)
    } else html=renderBlock(b,options) ?? dynamicContent(site,page,b,options) ?? widgetContent(site,page,b,{...options,rows:extras.rows}) ?? commentContent(site,page,b,options) ?? storyContent(site,page,b,options,plugins,context)
    if (html !== undefined) {
      if (!html && !edit) return ''
    } else if (type === 'section') {
      html = children()
      const video=!staticCovers && coverVideo(b)
      if(video) {
        const play=escape(translate(site,'Play background video'))
        const pause=escape(translate(site,'Pause background video'))
        // The responsive image remains behind the video until a frame is playing.
        html='<video class="cover-video" data-cover-video="'+video+'" muted loop playsinline preload="none" aria-hidden="true" disablepictureinpicture></video>'+
          html+'<button type="button" class="cover-toggle" data-cover-toggle hidden aria-label="'+play+'" data-play="'+play+'" data-pause="'+pause+'"></button>'
      }
      if(cover) {
        const priority=imageLoading(imageHints?.priority)
        html='<img class="cover-image" alt="" '+priority+' src="'+poster+'"'+imageAttrs(cover,extras.coverSizes||coverHint(b,cover.width/cover.height))+'>'+html
      }
      if (b.slides && hasSlides(b)) {
        const sources=cover && b.slides.map(src=>site.image?.(src))
        const sizes=sources?' data-sources="'+escape(JSON.stringify(sources.map(imageSrcset)))+'" data-sizes="'+
          escape(JSON.stringify(sources.map(img=>img?coverHint(b,img.width/img.height):'100vw')))+'"':''
        html += '<div class="slides"'+sizes+' data-images="' + escape(b.slides.map(mediaURL).join(',')) + '"><span>01</span><i></i>' +
          String(b.slides.length).padStart(2,'0') + '<button aria-label="'+escape(translate(site,'Previous image'))+'" data-slide="-1">' + chevron +
          '</button><button aria-label="'+escape(translate(site,'Next image'))+'" data-slide="1">' + chevron + '</button></div>'
      }
    } else if (type === 'nav') {
      const menu=currentMenu(site,b)
      attrs+=' aria-label="'+escape(menu?.name || b.name || translate(site,'Navigation'))+'"'
      html=navigationHTML(site,page,b,menu,children,{escape,safeURL,edit,translate})
    } else if (type.startsWith('plugin-')) {
      const key = type.slice(7)
      if (!site.plugins.includes(key) || !plugins[key]) return edit ? '<div ' + attrs + '>Plugin disabled</div>' : ''
      html = plugins[key].render!(b, escape, context(key))
      if(html && plugins[key].css) blockStyles.set(plugins[key].css,key)
      if(!edit && html && typeof plugins[key].mount==='function') {
        attrs+=' data-plinth-mount="'+escape((site.assetRoot||'')+'/plugins/'+key+'.js')+'"'
      }
    } else {
      html = (type === 'brand' ? mark : '') + '<span class="copy">' + escape(b.text) + '</span>' + (b.arrow ? arrow : '')
    }
    return '<' + tag + ' ' + attrs + '>' + html + '</' + tag + '>'
  }
  const parts=layout.children.map(b=>render(b))
  const footer=colophon?parts.pop():''
  const header=masthead?parts.shift():''
  const emptyTitle=extras.landmarks && !layout.children.length && !template?'<h1 class="plinth-empty-title">'+escape(page.title)+'</h1>':''
  const body=placements('beforeContent')+(extras.listing ?? (emptyTitle+parts.join('')))+notes.append()+placements('afterContent')+(extras.thread||'')
  const html=(header||'')+(extras.landmarks?'<main id="plinth-content" tabindex="-1">'+body+'</main>':body)+(footer||'')
  const query=(condition:string,rules:string[])=>rules.length?'@container ('+condition+'){'+rules.join('')+'}':''
  const css=query('width > 900px',desktop)+query('max-width:900px',tablet)+
    query('580px < width <= 900px',tabletOnly)+query('max-width:580px',mobile)
  if(css) blockStyles.set(css,'')
  return html+(extras.blockStyles?'':blockStyleTags(blockStyles))+(!extras.toneDefs?toneDefinitions(toneDefs):'')
}

export function renderPostsIndex(site:Site,page:Entry,plugins:Plugins,number=1,preview=false,blockStyles?:BlockStyles) {
  const posts=queryPosts(site)
  const size=site.settings?.postsPerPage || 10
  const count=Math.max(1,Math.ceil(posts.length/size))
  const rows=posts.slice((number-1)*size,number*size)
  const navigation=partNavigation(permalink(site,page),number,count,preview,true,site)
  const template=archiveLayout(site,'posts-index') || {children:[
    ...page.children.filter(b=>b.kind==='header'),
    {id:'',type:'section',padding:[60,75,90,75],gap:26,children:[
      {id:'',type:'post-title',level:1,size:58},{id:'',type:'archive-description',size:20},
      {id:'',type:'query-results',showDate:true,showImage:true,showExcerpt:true},{id:'',type:'query-pagination'}]},
    ...page.children.filter(b=>b.kind==='footer' || b.name==='Footer')
  ]}
  const heading=page.slug?page:{...page,title:translate(site,'Latest posts'),description:site.settings?.tagline || ''}
  return renderPage(site,heading,plugins,false,{template,rows,navigation,landmarks:!preview,blockStyles})
}
export function skipLink(site:Site) {
  return '<a class="plinth-skip" href="#plinth-content">'+escape(translate(site,'Skip to content'))+'</a>'
}
export const publicStyles=['site','navigation','grid','blocks','photo','embeds','widgets']
interface DocumentOptions {
  consent?:string
  content?:string
  blockStyles?:BlockStyles
  origin?:string
  path?:string
  noIndex?:boolean
  pageNumber?:number
  css?:string
}
export function documentHTML(site:Site,input:PageInput,plugins:Plugins,theme:string,options:DocumentOptions={}) {
  const page=renderEntry(input)
  const blockStyles=options.blockStyles || new Map<string,string>()
  const content=options.content ?? renderPage(site,page,plugins,false,{landmarks:true,blockStyles})
  const settings=site.settings || {}
  const preview=typeof site.previewPart==='function'
  const origin=settings.url || options.origin || ''
  const meta=searchMetadata(site,page,origin,options.path,options.noIndex)
  if(options.pageNumber && options.pageNumber>1) meta.title+=' · '+translate(site,'Page')+' '+options.pageNumber
  const title=(preview?'Preview · ':'')+escape(meta.title)
  const description=escape(meta.description)
  const socialDescription=escape(page.socialDescription?.trim() || meta.description)
  const url=options.noIndex && options.path==='/404'?'':escape(meta.canonical)
  const featured=localMedia(page.featuredImage,'image',mediaURL)
  const image=featured || localMedia(settings.shareImage,'image',mediaURL)
  const imageAlt=featured?page.imageAlt:settings.shareImageAlt
  const robots=[meta.noIndex?'noindex':'',meta.noFollow?'nofollow':''].filter(Boolean).join(', ')
  const icon=mediaURL(settings.icon)
  const root=site.assetRoot || ''
  const font=bodyFontFile(site.fonts,site.styles?.body || themeStyles(site)?.body)
  const sheets=root?'<link rel="stylesheet" href="'+root+'/site.css"><link rel="modulepreload" href="'+root+'/navigation.js">':
    publicStyles.map(name=>'<link rel="stylesheet" href="/'+name+'.css">').join('')
  return `<!doctype html><html lang="${escape(locale(site))}" dir="${settings.rtl?'rtl':'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>${description?'<meta name="description" content="'+description+'">':''}
${url?'<link rel="canonical" href="'+url+'">':''}
<link rel="alternate" type="application/rss+xml" title="${escape(site.name)}" href="/feed.xml">
<link rel="alternate" type="application/atom+xml" title="${escape(site.name)}" href="/feed/atom">
<link rel="alternate" type="application/rss+xml" title="${escape(translate(site,'Comments'))}" href="/feed/comments">
<meta property="og:title" content="${escape(page.socialTitle?.trim() || meta.title)}">${socialDescription?'<meta property="og:description" content="'+socialDescription+'">':''}${url?'<meta property="og:url" content="'+url+'">':''}
<meta property="og:site_name" content="${escape(site.name)}"><meta property="og:type" content="${page.type==='post'?'article':'website'}">
<meta name="twitter:card" content="${image?'summary_large_image':'summary'}">
${image?'<meta property="og:image" content="'+escape(origin+image)+'">'+(imageAlt?'<meta property="og:image:alt" content="'+escape(imageAlt)+'">':''):''}
${icon?'<link rel="icon" href="'+icon+'">':''}
${robots?'<meta name="robots" content="'+robots+'">':''}
${structuredData(site,page,meta,origin,featured,localMedia(settings.logo,'image',mediaURL))}
${font?'<link rel="preload" href="'+(font==='/inter.woff2'?root:'')+font+'" as="font" type="font/woff2" crossorigin>':''}
${sheets}${preview?'<link rel="stylesheet" href="'+root+'/comments.css">':''}<style>${options.css??themeCSS(site,theme)}</style>${blockStyleTags(blockStyles,root)}</head><body style="margin:0">
${skipLink(site)}${options.consent || ''}<div class="site"${page.type==='post'?' data-format="'+escape(page.postFormat||'standard')+'"':''}>${content}</div><script type="module" src="${root}/site.js"></script></body></html>`
}
import { localMedia,renderBlock } from '../blocks/blocks.ts'
import { dynamicContent, searchForm } from '../blocks/dynamic.ts'
import { permalink, queryPosts, textContent } from './content.ts'
