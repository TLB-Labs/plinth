import type {BlockOptions,RenderOptions,InspectorOptions,Field} from '../../types/blocks.ts'
import type {Site} from '../../types/content.ts'
import {provider} from '../site/embeds.ts'
import {excerpt,isPublic,permalink} from '../site/content.ts'
import {imageAttrs} from '../site/responsive-image.ts'
import {translate} from '../site/i18n.ts'

const ratios=[['auto','Automatic'],['wide','16:9 · Wide'],['square','1:1 · Square'],['portrait','9:16 · Portrait']]

export const embedURL=(value:unknown)=>provider(value)?.frame || ''

function localEntry(value:unknown,site?:Site,origin?:string) {
  if(!site?.pages || typeof value!=='string' || value.length>4096) return
  const source=value.trim()
  if(/^entry:[\w-]{1,100}$/.test(source)) return site.pages.find(p=>p.id===source.slice(6) && isPublic(p))
  if(!/^(?:\/(?!\/)|https?:\/\/)/i.test(source) || /[\s\\]/.test(source)) return
  let path
  try {
    const url=new URL(source,'https://plinth.invalid')
    if(url.username || url.password || (!source.startsWith('/') && url.origin!==site.settings?.url && url.origin!==origin)) return
    path=decodeURI(url.pathname).replace(/\/$/,'') || '/'
  } catch {return}
  return site.pages.find(p=>isPublic(p) && permalink(site,p)===path)
}

export function embedSource(value:unknown,site?:Site,origin?:string) {
  const item=provider(value)
  if(item) return item.source
  const local=localEntry(value,site,origin)
  return local ? 'entry:'+local.id : ''
}

export function embedDisplaySource(value:string|undefined,site?:Site) {
  const page=localEntry(value,site)
  return page && site ? permalink(site,page) : value
}

export function validEmbed(b:Partial<Record<'title'|'caption'|'source'|'ratio',unknown>>) {
  return (['title','caption','source'] as const).every(key=>b[key]===undefined || typeof b[key]==='string') &&
    (!b.source || typeof b.source==='string' && b.source.length<=4096) && (b.ratio===undefined || ratios.some(([key])=>key===b.ratio))
}

export function embedStatus(value:unknown,site?:Site) {
  const item=provider(value)
  if(item) return item.name+' loads only when a reader chooses to connect.'
  if(localEntry(value,site,globalThis.location?.origin)) return 'Public entry linked. Private and draft entries stay hidden.'
  return value ? 'Use a supported HTTPS address or a public entry on this site.' : 'Paste a link or choose a public entry.'
}

export function embedInspector(b:BlockOptions,{group,select,caption,input,site,escape:esc}:Pick<InspectorOptions,'group'|'site'|'escape'> & {
  select:(key:string,label:string,choices:string[][],value:string)=>string
  caption:()=>string
  input:Field
}) {
  const entries=(site?.pages || []).filter(p=>isPublic(p)).map(p=>
    '<option value="'+esc(permalink(site!,p))+'">'+esc(p.title)+'</option>').join('')
  const field='<label>Embed URL<input data-block-field="source" maxlength="4096" list="embed-entries" placeholder="https:// or /page" value="'+esc(embedDisplaySource(b.source,site))+'"></label>'+
    '<datalist id="embed-entries">'+entries+'</datalist>'
  return group('Embed',field+'<span class="sub" data-embed-status role="status">'+embedStatus(b.source,site)+'</span>'+
    '<span class="sub">YouTube, Vimeo, TED, VideoPress, TikTok, Dailymotion player URLs, Spotify, SoundCloud, Mixcloud or a public page on this site.</span>'+
    input('title','Player title')+select('ratio','Player shape',ratios,b.ratio || 'auto')+caption())
}

export function embedContent(b:Pick<BlockOptions,'title'|'caption'|'source'|'ratio'>,{site,edit,escape:esc,mediaURL}:Omit<RenderOptions,'safeURL'>) {
  const caption=b.caption?'<figcaption'+(edit?' data-block-text="caption"':'')+'>'+esc(b.caption)+'</figcaption>':''
  const item=provider(b.source)
  if(!item) {
    const page=localEntry(b.source,site,globalThis.location?.origin)
    if(!page || !site) return edit?'<button type="button" class="block-setup" data-action="tab:Content">'+embedStatus(b.source,site)+'</button>':''
    const src=mediaURL(page.featuredImage)
    const picture=src?'<img loading="lazy" src="'+esc(src)+'" alt="'+esc(page.imageAlt)+'"'+imageAttrs(site.image?.(src),'auto, 240px')+'>':''
    const text=excerpt(page,155)
    return '<figure>'+(edit?'<div':'<a href="'+esc(permalink(site,page))+'"')+' class="entry-embed">'+picture+
      '<span><small>'+esc(site.name)+'</small><strong>'+esc(page.title)+'</strong>'+(text?'<span>'+esc(text)+'</span>':'')+
      '</span><span aria-hidden="true">↗</span>'+(edit?'</div>':'</a>')+caption+'</figure>'
  }
  const ratio=ratios.find(([key])=>key===b.ratio)?.[0] || 'auto'
  const shape=ratio==='auto'?item.audio || (item.portrait?'portrait':'wide'):ratio
  const providerName={provider:item.name}
  const title=b.title?.trim() || translate(site,item.audio?'{provider} audio':'{provider} video',providerName)
  const label=translate(site,item.audio?'Load {provider} audio':'Load {provider} video',providerName)
  // The builder also renders its preview with the public layout.
  const inert=edit || globalThis.location?.pathname==='/admin'
  const control=inert?'<div class="embed-face">':'<button class="embed-face" type="button" data-embed-load="'+esc(item.source)+'" data-embed-title="'+esc(title)+'">'
  return '<figure><div class="embed-player embed-'+shape+(item.audio?' embed-sound':'')+'">'+control+
    '<span class="embed-play" aria-hidden="true"></span><span><strong>'+esc(title)+'</strong>'+
    '<span class="embed-action">'+(inert?item.name+' preview':esc(label))+'</span>'+
    '<small>'+(inert?'Player disabled while editing.':esc(translate(site,'Loading connects to {provider}.',providerName)))+'</small></span>'+
    (inert?'</div>':'</button>')+'</div>'+caption+'</figure>'
}
