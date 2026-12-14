import {cookieDetails} from './cookie-details.ts'
import {readingPreferences} from './reading-preferences.ts'
import {tabPanels} from './tabs.ts'
import type {Block,BlockOptions,BlockItem,BlockEditor,Photo,RenderOptions,InspectorOptions,Escape,TextTrack,BlockFactory,Elements} from '../../types/blocks.ts'
import type {MediaItem,MediaKind} from '../../types/admin.ts'
import {bt} from '../editor/builder-i18n.ts'
import {embedStatus,embedSource,embedDisplaySource,embedContent,embedInspector,validEmbed} from './embed-block.ts'
export {embedURL} from './embed-block.ts'
import { clickCaret, renderInline, restoreTextSelection, validMarks } from '../editor/format.ts'
import {alignColumn,columnAlignment,editTable,renderTable,selectTableCell,tableCells} from './table.ts'
import { listHTML } from './lists.ts'
import {checklistHTML,checklistRow} from './checklist.ts'
import { inlineImage } from '../site/responsive-image.ts'
import { focalEditor, installPhoto, photoControls, photoLink, photoLinkControls, photoRatio, photoStyle, validPhoto } from './photo-block.ts'
import { mathML, formulaLimit } from './math.ts'
import { locale, translate } from '../site/i18n.ts'

type BlockInput=BlockOptions & Pick<Block,'type'>
type Unchecked<T>=Partial<Record<keyof T,unknown>>
type RenderInput=Omit<BlockInput,'tracks'|'thickness'> & Unchecked<Pick<Block,'tracks'|'thickness'>>
const kinds:Record<string,keyof typeof extensions> = {image:'image',gallery:'image','media-text':'image',audio:'audio',playlist:'audio',video:'video',file:'document'}
const extensions = {image:/\.(webp|jpg|png|gif|avif)$/,audio:/\.(mp3|wav|ogg|m4a)$/,video:/\.(mp4|webm)$/,document:/\.pdf$/}
const isString = (value:unknown)=>typeof value==='string'
const number = (n:unknown,min:number,max:number,initial:number)=>typeof n==='number' && Number.isInteger(n) ? Math.max(min,Math.min(max,n)) : initial
const validSpan=(n:unknown,max:number)=>n===undefined || typeof n==='number' && Number.isInteger(n) && n>=1 && n<=max
const glyphs=['heart','star','smile','sparkles','circle-check','check','arrow-up-right','arrow-down','download',
  'globe','mail','phone','map-pin','message-circle','send','at-sign','link-2','clock','calendar-days','house',
  'building-2','sun','moon','leaf','flower-2','mountain','camera','music','headphones','podcast','rss']
const networks:Record<string,string>={instagram:'Instagram',youtube:'YouTube',linkedin:'LinkedIn',facebook:'Facebook',x:'X',
  pinterest:'Pinterest',mastodon:'Mastodon',github:'GitHub',podcast:'Podcast',rss:'RSS',mail:'Email',globe:'Website'}
const editingPanel=new WeakMap<Pick<Block,'type'>,number>()
const socialItem=(network:string)=>({network,label:'',url:''})

export function blockElements(block:BlockFactory,images:string[]):Elements {
  const list = (type:string)=>block(type,{text:'Concept design\nDetailed drawings\nConstruction',size:18,start:1})
  return {
    'cookie-details':['Cookie details','cookie',()=>block('cookie-details',{width:100})],
    'reading-preferences':['Reading preferences','a-large-small',()=>block('reading-preferences',{label:'',width:100})],
    list:['List','list',()=>list('list')],
    'ordered-list':['Ordered list','list-ordered',()=>list('ordered-list')],
    details:['Details','chevrons-up-down',()=>block('details',{summary:'How do we get started?',text:'Tell us about your site, timeline and ideas for the project.',size:18,open:false})],
    tabs:['Tabs','panels-top-left',()=>block('tabs',{label:'Our process',size:18,active:0,items:[
      {title:'Design',text:'We begin with a site visit and a conversation about how you live.'},
      {title:'Construction',text:'We work alongside local builders, from the first drawings to the final details.'}
    ]})],
    accordion:['Accordion','square-stack',()=>block('accordion',{size:18,active:0,multiple:false,items:[
      {title:'Where do you work?',text:'Our studio is in California. We also work with clients remotely.'},
      {title:'What should I bring?',text:'A floor plan, a few photographs and your questions are a good start.'}
    ]})],
    pullquote:['Pullquote','quote',()=>block('pullquote',{text:'The best rooms change with the light.',citation:'Forma Studio',size:34})],
    verse:['Verse / Poetry','feather',()=>block('verse',{text:'At first light\n    a line of sun\ncrosses the floor.',size:22})],
    math:['Math','sigma',()=>block('math',{formula:'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',size:26})],
    icon:['Icon','smile',()=>block('icon',{glyph:'heart',label:'',url:'',external:false,size:42})],
    'social-icons':['Social icons','share-2',()=>block('social-icons',{items:['instagram','youtube','linkedin'].map(socialItem),external:false,showLabels:false,size:26})],
    code:['Code','code-xml',()=>block('code',{text:'const area = width * height',size:15})],
    preformatted:['Preformatted','text-cursor-input',()=>block('preformatted',{text:'Monday – Friday    9:00 – 17:00\nSaturday           By appointment',size:16})],
    separator:['Separator','minus',()=>block('separator',{thickness:1,lineStyle:'solid'})],
    spacer:['Spacer','unfold-vertical',()=>block('spacer',{height:48})],
    table:['Table','table-2',()=>block('table',{rows:[['Project','Location'],['Courtyard House','Montecito'],['Woodland Retreat','Big Sur']],headerRow:true,striped:false,caption:''})],
    gallery:['Gallery','gallery-horizontal-end',()=>block('gallery',{items:images.map(src=>({src,alt:'',caption:''})),columns:3,gutter:16,crop:true})],
    'media-text':['Media & text','panels-left-bottom',()=>block('media-text',{source:images[1],alt:'',caption:'',text:'A quiet courtyard brings morning light deep into the house.',size:22,mediaRight:false})],
    audio:['Audio','audio-lines',()=>block('audio',{source:'',caption:''})],
    playlist:['Playlist','list-music',()=>block('playlist',{items:[],label:'',size:18})],
    video:['Video','video',()=>block('video',{source:'',caption:''})],
    file:['PDF file','file-down',()=>block('file',{source:'',fileLabel:'',download:true})],
    embed:['Embed','square-play',()=>block('embed',{source:'',title:'',caption:''})]
  }
}

export function localMedia(src:unknown,kind:keyof typeof extensions,mediaURL:Escape) {
  return isString(src) && extensions[kind].test(src) && mediaURL(src) ? src : ''
}

const textKinds=[['captions','Captions'],['subtitles','Subtitles'],['descriptions','Descriptions']]
const preloadModes=[['none','None'],['metadata','Metadata'],['auto','Auto']]
function validLanguage(value:unknown):value is string {
  if(!isString(value) || !value || value.length>64) return false
  try {return !!Intl.getCanonicalLocales(value)[0]} catch {return false}
}
function validTracks(tracks:unknown):tracks is TextTrack[] {
  let defaults=0
  const names=new Set<string>()
  return Array.isArray(tracks) && tracks.every((track:Unchecked<TextTrack>)=>{
    if(!track || !isString(track.src) || !/^\/uploads\/[\w-]+\.vtt$/.test(track.src) ||
      !textKinds.some(([kind])=>kind===track.kind) || !validLanguage(track.language) ||
      !isString(track.label) || !track.label.trim() || track.label.length>255 ||
      (track.default!==undefined && typeof track.default!=='boolean')) return false
    if(track.default && ++defaults>1) return false
    const key=track.kind+':'+track.language.toLowerCase()+':'+track.label.trim()
    if(names.has(key)) return false
    names.add(key)
    return true
  })
}

export function validBlock(b:Unchecked<Block> & Pick<Block,'type'>,mediaURL:Escape) {
  if (!validMarks(b) || !validPhoto(b.photo)) return false
  const text = (...keys:(keyof Block)[])=>keys.every(key=>b[key]===undefined || isString(b[key]))
  const items = (check:(item:Unchecked<BlockItem>)=>boolean)=>Array.isArray(b.items) && b.items.every((item:Unchecked<BlockItem>)=>item && check(item))
  const picture = (item:Unchecked<BlockItem>)=>!!item && !!localMedia(item.src,'image',mediaURL) &&
    (item.alt===undefined || isString(item.alt)) && (item.caption===undefined || isString(item.caption))
  switch (b.type) {
    case 'cookie-details': case 'reading-preferences': return text('label')
    case 'image': return picture(b)
    case 'tabs': case 'accordion':
      return Array.isArray(b.items) && items(item=>isString(item.title) && isString(item.text)) && !!b.items.length && text('label') &&
        typeof b.active==='number' && Number.isInteger(b.active) && b.active>=(b.type==='tabs'?0:-1) && b.active<b.items.length &&
        (b.multiple===undefined || typeof b.multiple==='boolean')
    case 'math': return isString(b.formula) && b.formula.length<=formulaLimit
    case 'icon': return isString(b.glyph) && glyphs.includes(b.glyph) && text('label','url') && typeof b.external==='boolean'
    case 'social-icons':
      return items(item=>isString(item.network) && Object.hasOwn(networks,item.network) && isString(item.label) &&
        isString(item.url) && item.url.length<=4096) && typeof b.external==='boolean' && typeof b.showLabels==='boolean'
    case 'playlist':
      return text('label') && items(item=>!!localMedia(item.src,'audio',mediaURL) && isString(item.title) && isString(item.artist))
    case 'gallery': return items(item=>picture(item) && validPhoto(item.photo) && validSpan(item.gridSpan,6) && validSpan(item.gridRowSpan,4)) &&
      (b.galleryMode==null || isString(b.galleryMode) && ['grid','auto','rows'].includes(b.galleryMode)) &&
      (b.minTileWidth==null || typeof b.minTileWidth==='number' && Number.isInteger(b.minTileWidth) && b.minTileWidth>=80 && b.minTileWidth<=1200) &&
      [b.tabletColumns,b.mobileColumns].every(n=>n==null || isString(n) && ['','1','2','3','4','5','6'].includes(n))
    case 'media-text': return !!localMedia(b.source,'image',mediaURL) && text('text','caption','alt')
    case 'audio': case 'video':
      return (!b.source || !!localMedia(b.source,kinds[b.type],mediaURL)) && text('source','caption','mediaLabel','transcript') &&
        (b.preload===undefined || preloadModes.some(([key])=>key===b.preload)) &&
        (['muted','loop','playsInline'] as const).every(key=>b[key]===undefined || typeof b[key]==='boolean') &&
        (b.poster===undefined || b.type==='video' && !!localMedia(b.poster,'image',mediaURL)) &&
        (b.tracks===undefined || validTracks(b.tracks))
    case 'file':
      return (!b.source || !!localMedia(b.source,kinds[b.type],mediaURL)) && text('source','caption','fileLabel')
    case 'embed': return validEmbed(b)
    case 'table': {
      const rows=b.rows
      return text('caption') && Array.isArray(rows) && !!rows[0]?.length &&
        rows.every((row:unknown)=>Array.isArray(row) && row.length===rows[0].length && row.every(isString)) &&
        [b.headerRow,b.footerRow,b.striped,b.fixedLayout].every(flag=>flag===undefined || typeof flag==='boolean') &&
        !(rows.length===1 && b.headerRow && b.footerRow) &&
        (b.columnAlignments===undefined || Array.isArray(b.columnAlignments) && b.columnAlignments.length===rows[0].length &&
          b.columnAlignments.every((value:unknown)=>columnAlignment(value)===value))
    }
    case 'code': return isString(b.text) && text('summary','citation') && (b.copyCode===undefined || typeof b.copyCode==='boolean')
    case 'list': case 'ordered-list':
      return isString(b.text) && text('summary','citation') && (b.checklist===undefined || typeof b.checklist==='boolean')
    case 'heading': case 'paragraph': case 'details': case 'pullquote':
    case 'preformatted': case 'verse':
      return isString(b.text) && text('summary','citation')
    default: return true
  }
}

function glyph(name='') {
  if (glyphs.includes(name)) return '<span aria-hidden="true" class="plinth-glyph" style="--glyph:url(/icons/'+name+'.svg)"></span>'
  const initials:Record<string,string>={linkedin:'in',facebook:'f',x:'𝕏',pinterest:'P',mastodon:'M',github:'GH'}
  if (Object.hasOwn(initials,name)) return '<span aria-hidden="true" class="network-initial" data-letter="'+initials[name]+'"></span>'
  const shape=name==='instagram'
    ? '<rect x="2" y="2" width="20" height="20" rx="6"/><circle cx="12" cy="12" r="4.6"/><circle cx="18" cy="6" r=".5"/>'
    : '<rect x="1" y="4" width="22" height="16" rx="5"/><path d="M10 9v6l5-3z" fill="currentColor"/>'
  return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2">'+shape+'</svg>'
}

export function renderBlock(b:RenderInput,{escape:esc,mediaURL,safeURL,edit,image,imageHints,site,toneDefs,reference}:RenderOptions) {
  const items=b.items || []
  const inline = ()=>'<span class="copy">'+renderInline(b,esc,safeURL,reference)+'</span>'
  const part = (key:string)=>edit ? ' data-block-text="'+key+'"' : ''
  const caption = (value?:string,key='caption')=>value ? '<figcaption'+part(key)+'>'+esc(value)+'</figcaption>' : ''
  const picture = (src?:string,alt?:string,value?:string,key?:string,photo?:Photo,link=photo,tile?:BlockItem)=>{
    const url = localMedia(src,'image',mediaURL)
    if (!url) return ''
    const img=inlineImage(url,alt,{escape:esc,image,imageHints},photoStyle(photo,site,toneDefs))
    const content=photoLink(img,link,url,alt || value,{site,safeURL,escape:esc,edit})
    if(tile) return '<figure style="--photo-columns:'+number(tile.gridSpan,1,6,1)+';--photo-rows:'+number(tile.gridRowSpan,1,4,1)+'">'+
      '<div class="gallery-media">'+content+'</div>'+caption(value,key)+'</figure>'
    return value ? '<figure>'+content+caption(value,key)+'</figure>' : content
  }
  const setup = (label:string)=>edit ? '<button type="button" class="block-setup" data-action="tab:Content">'+label+'</button>' : ''
  const link=(url:string|undefined,label:string,contents:string)=>{
    const href=safeURL(url)
    if (href==='#') return ''
    return '<a href="'+href+'" aria-label="'+esc(label)+'"'+(b.external?' target="_blank" rel="noopener noreferrer"':'')+'>'+contents+'</a>'
  }
  switch (b.type) {
    case 'heading': case 'paragraph': return inline()
    case 'verse': return '<div>'+inline()+'</div>'
    case 'math':
      return mathML(b.formula,esc) || (b.formula?'<code>'+esc(b.formula)+'</code>':setup('Enter an equation'))
    case 'icon': {
      if (!isString(b.glyph) || !glyphs.includes(b.glyph)) return ''
      const art=glyph(b.glyph)
      return link(b.url,b.label || b.glyph.replaceAll('-',' '),art) ||
        (b.label?'<span role="img" aria-label="'+esc(b.label)+'">'+art+'</span>':art)
    }
    case 'social-icons': {
      const icons=items.map(item=>{
        if (!item.network || !Object.hasOwn(networks,item.network)) return ''
        const label=item.label || networks[item.network]
        const art=glyph(item.network)+(b.showLabels?'<span>'+esc(label)+'</span>':'')
        const html=link(item.url,label,art) || (edit?'<span class="missing-link" title="Add a URL for '+esc(label)+'">'+art+'</span>':'')
        return html?'<li>'+html+'</li>':''
      }).join('')
      return icons?'<ul aria-label="'+esc(translate(site,'Social links'))+'">'+icons+'</ul>':setup('Add a social link')
    }
    case 'tabs': case 'accordion': {
      const active=edit?editingPanel.get(b) ?? b.active:b.active
      const prefix='panel-'+esc(b.id)+'-'
      const content=(item:BlockItem,i:number)=>'<div class="panel-text"'+part('panelText:'+i)+'>'+esc(item.text)+'</div>'
      if (b.type==='accordion') {
        return items.map((item,i)=>'<details'+(b.multiple?'':' name="'+prefix+'group"')+(i===active?' open':'')+'>'+
          '<summary>'+esc(item.title || 'Item '+(i+1))+'</summary>'+content(item,i)+'</details>').join('')
      }
      return tabPanels(b.id,b.label||translate(site,'Tabs'),items.map(item=>item.title||''),active,i=>content(items[i],i),esc)
    }
    case 'cookie-details': return cookieDetails(site,esc,b.label) || (edit?'<span class="empty-block">'+esc(bt('Set up cookie categories and services in Settings → Privacy.'))+'</span>':'')
    case 'reading-preferences': return readingPreferences({label:b.label},{escape:esc,site,edit,mediaURL,safeURL})
    case 'image': return picture(b.src,b.alt,b.caption,undefined,b.photo)
    case 'list': case 'ordered-list': {
      const ordered = b.type==='ordered-list'
      const tag = ordered ? 'ol' : 'ul'
      const start = ordered ? ' start="'+number(b.start,1,99999,1)+'"' : ''
      const html=listHTML({...b,text:b.text||''},(row,i,child)=>{
        const text=renderInline(row,value=>esc(value).replaceAll('\u2028','<br>'),safeURL,reference && (m=>reference(m,row.start)))
        const body=edit?'<span'+part('item:'+i)+'>'+text+'</span>':text
        return '<li>'+(b.checklist?checklistRow(row,body,esc,edit):body)+child+'</li>'
      },(items,depth)=>'<'+tag+(depth?'':start)+'>'+items.join('')+'</'+tag+'>')
      return b.checklist?checklistHTML(b.id,html,esc,site,edit):html
    }
    case 'details':
      return '<details'+(b.open?' open':'')+'><summary>'+esc(b.summary)+'</summary><p>'+inline()+'</p></details>'
    case 'code': return '<pre><code class="copy">'+esc(b.text)+'</code></pre>'+
      (b.copyCode && b.text?'<button type="button" data-copy-code data-copied="'+esc(translate(site,'Copied'))+
        '" data-manual="'+esc(translate(site,'Copy the selected text with your keyboard.'))+'"'+(edit?' disabled':'')+'>'+
        esc(translate(site,'Copy code'))+'</button><span role="status"></span>':'')
    case 'preformatted': return '<pre class="copy">'+esc(b.text)+'</pre>'
    case 'separator': {
      const style = ['solid','dashed','dotted'].includes(b.lineStyle||'') ? b.lineStyle : 'solid'
      return '<hr style="border-top:'+number(b.thickness,1,20,1)+'px '+style+' currentColor">'
    }
    case 'spacer': return '<div aria-hidden="true" style="height:'+number(b.height,1,2000,48)+'px"></div>'
    case 'pullquote':
      return '<figure><blockquote>'+inline()+'</blockquote>'+caption(b.citation,'citation')+'</figure>'
    case 'table': return renderTable(b,esc,part)
    case 'gallery': {
      if (!items.length) return setup('Add images')
      const style=b.crop && b.photo?.ratio && !b.photo.fit?{...b.photo,fit:'cover'}:b.photo
      const mode=b.galleryMode==='rows'?' gallery-rows':b.galleryMode==='auto'?' gallery-auto':''
      const spans=!mode && items.some(item=>number(item.gridSpan,1,6,1)>1 || number(item.gridRowSpan,1,4,1)>1)
      const capacity=spans?Math.min(6,items.reduce((sum,item)=>sum+number(item.gridSpan,1,6,1),0)):6
      const variables=['--columns:'+Math.min(capacity,number(b.columns,1,6,3)),'--gallery-gap:'+number(b.gutter,0,80,16)+'px']
      if(spans) {
        const [w,h]=photoRatio(style?.fit==='cover' || style?.fit==='contain'?style.ratio:undefined).split(':').map(Number)
        variables.push('--cell-aspect:'+h/w)
      }
      if(b.galleryMode==='auto') variables.push('--tile-size:'+number(b.minTileWidth,80,1200,240)+'px')
      for(const screen of ['tablet','mobile'] as const) {
        const count=b[`${screen}Columns`]
        if(count) variables.push('--'+screen+'-columns:'+Math.min(capacity,number(+count,1,6,2)))
      }
      const photos=items.map((item,i)=>picture(item.src,item.alt,item.caption,'galleryCaption:'+i,
        {...style,...item.photo},item.photo?.action?item.photo:b.photo,spans?item:undefined)).join('')
      return '<div class="gallery-grid'+mode+(spans?' gallery-spans':'')+(b.crop && !style?.fit?' crop':'')+'" style="'+variables.join(';')+'">'+
        (spans?'<div class="gallery-cells">'+photos+'</div>':photos)+'</div>'
    }
    case 'media-text':
      return '<div class="media-pair'+(b.mediaRight?' reverse':'')+'">'+picture(b.source,b.alt,b.caption)+
        '<div>'+inline()+'</div></div>'
    case 'playlist': {
      const tracks=items.filter(item=>localMedia(item.src,'audio',mediaURL))
      if (!tracks.length) return setup('Add an audio track')
      const title=(item:BlockItem,i:number)=>esc(item.title || translate(site,'Track {number}',{number:i+1}))
      const buttons=tracks.map((item,i)=>'<li><button type="button" data-track="'+esc(item.src)+'"'+(i?'':' aria-current="true"')+
        '><span aria-hidden="true">'+String(i+1).padStart(2,'0')+'</span><span><strong>'+title(item,i)+'</strong>'+
        (item.artist?'<small>'+esc(item.artist)+'</small>':'')+'</span></button></li>').join('')
      return '<div role="group" aria-label="'+esc(b.label || translate(site,'Audio playlist'))+'">'+
        '<audio controls preload="none" aria-label="'+title(tracks[0],0)+'" src="'+esc(tracks[0].src)+'"></audio>'+
        '<ol>'+buttons+'</ol><span role="status" data-playback-error="'+esc(translate(site,'Unable to play this track. Try another track or use the audio controls.'))+'"></span></div>'
    }
    case 'audio': case 'video': {
      const src=localMedia(b.source,kinds[b.type],mediaURL)
      if(!src) return setup('Choose '+b.type)
      const video=b.type==='video'
      const preload=!edit && preloadModes.some(([key])=>key===b.preload)?b.preload:'none'
      const original=video && localMedia(b.poster,'image',mediaURL)
      const poster=original && (image?.(original)?.variants?.find(v=>v.src==='/uploads/sizes/1200'+original+'.webp')?.src || original)
      const attrs=(b.mediaLabel?' aria-label="'+esc(b.mediaLabel)+'"':'')+
        (b.loop===true?' loop':'')+(b.muted===true?' muted':'')+(video && b.playsInline===true?' playsinline':'')+
        (poster?' poster="'+esc(poster)+'"':'')
      const tracks=validTracks(b.tracks)?b.tracks.map(t=>({...t,src:mediaURL(t.src)})).filter(t=>t.src):[]
      const cues=tracks.map(track=>'<track kind="'+track.kind+'" label="'+esc(track.label)+'" srclang="'+esc(track.language)+
        '" src="'+esc(track.src)+'"'+(track.default?' default':'')+'>').join('')
      const downloads=tracks.map(track=>'<a href="'+esc(track.src)+'" download>'+
        esc(translate(site,'Download {label}',{label:track.label}))+' ('+esc(track.language)+', WebVTT)</a>').join('')
      const extra=downloads || b.transcript?'<details class="media-transcript"><summary>'+
        esc(translate(site,b.transcript?'Transcript':'Text tracks'))+'</summary>'+
        (b.transcript?'<p>'+esc(b.transcript)+'</p>':'')+downloads+'</details>':''
      return '<figure><'+b.type+' controls preload="'+preload+'" src="'+esc(src)+'"'+attrs+'>'+cues+'</'+b.type+'>'+
        caption(b.caption)+'</figure>'+extra
    }
    case 'file': {
      const src = localMedia(b.source,'document',mediaURL)
      if (!src) return setup('Choose a PDF')
      return '<a href="'+esc(src)+'"'+(b.download?' download':'')+'>'+esc(b.fileLabel || translate(site,b.download?'Download PDF':'PDF file'))+'</a>'
    }
    case 'embed': return embedContent(b,{site,edit,escape:esc,mediaURL})
  }
}

export type MediaTarget=number|'poster'|{slot:'track',pos?:number,language?:string}
type PickedMedia=Pick<MediaItem,'src'|'kind'> & Partial<Pick<MediaItem,'title'|'name'|'alt'|'caption'>>
export function applyBlockMedia(b:BlockInput|undefined,item:PickedMedia|PickedMedia[]|null,index:MediaTarget|undefined,remember:()=>void):boolean {
  if (!b || !item) return false
  if (b?.type==='video' && index==='poster' && !Array.isArray(item) && item.kind==='image') {
    remember()
    b.poster=item.src
    return true
  }
  if (['audio','video'].includes(b?.type) && typeof index==='object' && index.slot==='track' && !Array.isArray(item) && item.kind==='track') {
    const tracks=b.tracks || []
    const previous=index.pos===undefined?undefined:tracks[index.pos]
    const base=(item.title || item.name || 'Captions').slice(0,245)
    let label=base
    for(let n=2;tracks.some(t=>t.label===label);n++) label=base+' '+n
    const track={kind:'captions',label,language:locale(index.language),...previous,src:item.src}
    if(!validTracks([track])) return false
    remember()
    if(previous && index.pos!==undefined) tracks[index.pos]=track
    else tracks.push(track)
    b.tracks=tracks
    return true
  }
  if (Array.isArray(item)) {
    if (!['gallery','playlist'].includes(b?.type) || !item.length || item.some(file=>file?.kind!==kinds[b.type])) return false
    remember()
    for (const file of item) applyBlockMedia(b,file,undefined,()=>{})
    return true
  }
  if (!Object.hasOwn(kinds,b.type) || kinds[b.type]!==item.kind) return false
  remember()
  const {src,alt='',caption=''} = item
  if (b.type==='playlist') {
    const items=b.items ??= []
    const pos=typeof index==='number' && Number.isInteger(index)?Math.min(index,items.length):items.length
    items[pos]={src,title:item.title || item.name || 'Track '+(pos+1),artist:items[pos]?.artist || ''}
  } else if (b.type==='gallery') {
    const items=b.items ??= []
    const pos = typeof index==='number' && Number.isInteger(index) ? index : items.length
    items[Math.min(pos,items.length)] = {...items[pos],src,alt,caption}
  } else if (b.type==='image') Object.assign(b,{src,alt,caption})
  else {
    b.source = src
    if (b.type==='media-text') b.alt = alt
    if (b.type==='file') b.fileLabel = item.title || item.name || ''
    else b.caption = caption
  }
  return true
}

export function blockInspector(b:BlockInput,{group,field,icon,escape:esc,mediaURL,site,contentOnly}:InspectorOptions) {
  const items=b.items||[], rows=b.rows||[]
  const photoOptions={field,escape:esc,mediaURL,site}
  const input = (name:string,label:string,value:unknown=b[name as keyof Block])=>'<label>'+esc(bt(label))+'<input data-block-field="'+name+'" '+
    (name.endsWith('url')?'maxlength="4096" placeholder="https:// or /page" ':'')+'value="'+esc(value)+'"></label>'
  const check = (name:keyof Block,label:string,disabled=false)=>contentOnly && !['external','download'].includes(name)?'':field(label,'<input type="checkbox" aria-label="'+esc(bt(label))+'" data-block-field="'+name+'" '+(b[name]?'checked':'')+(disabled?' disabled':'')+'>')
  const amount = (name:keyof Block,label:string,min:number,max:number,initial:number)=>field(label,'<input aria-label="'+esc(bt(label))+'" data-block-field="'+name+'" type="number" min="'+min+'" max="'+max+'" value="'+number(b[name],min,max,initial)+'">')
  const select = (name:string,label:string,options:(string|number)[][],selected:unknown=b[name as keyof Block])=>contentOnly?'':field(label,'<select aria-label="'+esc(bt(label))+'" data-block-field="'+name+'">'+
    options.map(([value,title])=>'<option value="'+value+'" '+(value===selected?'selected':'')+'>'+esc(bt(String(title)))+'</option>').join('')+'</select>')
  const button = (command:string,label:string,symbol:string,small=false,disabled=false)=>contentOnly && !/^(pick|poster|removePoster|textTrack|removeTrack)(:|$)/.test(command)?'':
    '<button type="button" class="'+(small?'icon-btn':'secondary')+'" data-block-action="'+command+'" aria-label="'+esc(bt(label))+'" title="'+esc(bt(label))+'" '+(disabled?'disabled':'')+'>'+icon(symbol,15)+(small?'':esc(bt(label)))+'</button>'
  const thumb = (src:string|undefined,i=0)=>'<button type="button" class="preview-image" data-block-action="pick:'+i+'"><img src="'+esc(localMedia(src,'image',mediaURL))+'" alt=""><span>'+bt('Replace image')+'</span></button>'
  const caption = ()=>input('caption','Caption')
  const entries=(label:string,fields:(item:BlockItem,i:number,key:string)=>string,keepOne=false)=>items.map((item,i)=>{
    const title=label+' '+(i+1)
    return '<div class="block-photo"><div class="line-between"><span class="sub">'+title+'</span><div class="line">'+
      button('earlier:'+i,'Move '+title+' up','arrow-up',true,i===0)+button('later:'+i,'Move '+title+' down','arrow-down',true,i===items.length-1)+
      button('removeItem:'+i,'Remove '+title,'trash-2',true,keepOne && items.length===1)+'</div></div>'+
      fields(item,i,'itemField:'+i+':')+'</div>'
  }).join('')
  const linkHelp='<span class="sub">Use a web address, /page, #anchor, mailto: or tel: link. Incomplete links stay inactive.</span>'
  switch (b.type) {
    case 'cookie-details': return group('Cookie details',input('label','Cookie settings button',b.label||'')+
      '<span class="sub">'+esc(bt('Set up cookie categories and services in Settings → Privacy.'))+'</span>')
    case 'reading-preferences': return group('Reading preferences',input('label','Label'))
    case 'code': return contentOnly?'':group('Code',check('copyCode','Show copy button'))
    case 'image': return group('Caption',caption())+group('Image link',photoLinkControls(b,photoOptions))
    case 'tabs': case 'accordion': {
      const tabs=b.type==='tabs', name=tabs?'Tab':'Item'
      const initial=items.map((item,i)=>[i,name+' '+(i+1)])
      if (!tabs) initial.unshift([-1,'All closed'])
      return group(tabs?'Tabs':'Accordion',
        (tabs?input('label','Tab group label'):check('multiple','Allow multiple open'))+select('active','Initially open',initial)+
        entries(name,(item,i,key)=>input(key+'title','Title',item.title)+
          '<label>Content<textarea data-block-field="'+key+'text">'+esc(item.text)+'</textarea></label>',true)+
        button('addItem',tabs?'Add tab':'Add item','plus'))
    }
    case 'math':
      return group('Equation','<label>Formula<textarea class="formula" maxlength="'+formulaLimit+'" spellcheck="false" data-block-field="formula">'+
        esc(b.formula)+'</textarea></label><span class="sub" data-formula-status role="status">'+formulaStatus(b.formula,mathML(b.formula,esc))+'</span>'+
        '<span class="sub">Try x^2, a_{n+1}, \\frac{1}{2}, \\sqrt{x} or \\pi.</span>')
    case 'icon':
      if (contentOnly) return group('Icon',input('label','Accessible label')+input('url','Link (optional)')+check('external','Open in new tab'))
      return group('Icon','<div class="glyph-picker">'+glyphs.map(name=>
        '<button type="button" data-block-action="glyph:'+name+'" aria-label="'+name.replaceAll('-',' ')+'" title="'+name.replaceAll('-',' ')+
        '" aria-pressed="'+(b.glyph===name)+'">'+icon(name,18)+'</button>').join('')+'</div>'+
        input('label','Accessible label')+'<span class="sub">Leave blank for a decorative icon. Describe a link’s destination.</span>'+
        input('url','Link (optional)')+check('external','Open in new tab')+linkHelp)
    case 'social-icons':
      return group('Social links',check('showLabels','Show text labels')+check('external','Open in new tab')+linkHelp+
        entries('Link',(item,i,key)=>select(key+'network','Network',Object.entries(networks),item.network)+
          input(key+'url','URL',item.url)+input(key+'label','Custom label',item.label))+
        button('addItem','Add social link','plus'))
    case 'playlist':
      return group('Playlist',input('label','Playlist label')+
        entries('Track',(item,i,key)=>input(key+'title','Track title',item.title)+input(key+'artist','Artist',item.artist)+
          button('pick:'+i,'Replace audio','audio-lines'))+button('addMedia','Add tracks','plus'))
    case 'list': case 'ordered-list':
      if (contentOnly) return ''
      return group('List','<span class="sub">'+bt('One item per line. Indent with two spaces, or double-click an item and use Tab or Shift + Tab.')+'</span>'+select('type','Style',[['list','Bulleted'],['ordered-list','Numbered']])+
        (b.type==='ordered-list'?amount('start','Start at',1,99999,1):'')+check('checklist','Track checklist progress'))
    case 'details': return group('Disclosure',input('summary','Summary')+check('open','Open by default'))
    case 'pullquote': return group('Attribution',input('citation','Source'))
    case 'separator':
      if (contentOnly) return ''
      return group('Line',select('lineStyle','Style',[['solid','Solid'],['dashed','Dashed'],['dotted','Dotted']])+
        amount('thickness','Weight (px)',1,20,1)+field('Color','<input type="color" aria-label="Line color" data-block-field="color" value="'+esc(b.color || '#20222a')+'">'))
    case 'spacer': return contentOnly?'':group('Space',amount('height','Height (px)',1,2000,48))
    case 'table': {
      const {row,column}=tableCells.get(b) || {row:0,column:0}
      const tools=contentOnly?'':'<div class="table-tools">'+
        '<div class="line-between"><span data-table-row>'+bt('Row {n}',{n:row+1})+'</span><div class="line">'+
          button('rowAbove','Insert row above','rows-2-plus-top',true)+button('rowBelow','Insert row below','rows-2-plus-bottom',true)+
          button('removeRow','Delete row','trash-2',true,rows.length===1)+'</div></div>'+
        '<div class="line-between"><span data-table-column>'+bt('Column {n}',{n:column+1})+'</span><div class="line">'+
          button('columnBefore','Insert column before','columns-2-plus-left',true)+button('columnAfter','Insert column after','columns-2-plus-right',true)+
          button('removeColumn','Delete column','trash-2',true,rows[0].length===1)+'</div></div>'+
        select('columnAlign','Column alignment',[['','Inherit'],['left','Left'],['center','Center'],['right','Right']],b.columnAlignments?.[column] || '')+'</div>'
      return group('Table',caption()+check('headerRow','Header row',rows.length===1 && b.footerRow)+
        check('footerRow','Footer row',rows.length===1 && b.headerRow)+check('fixedLayout','Equal column widths')+check('striped','Striped rows')+
        '<span class="sub">'+bt(contentOnly?'Double-click any cell on the canvas to edit.':'Select a cell here or on the canvas to edit its row and column.')+'</span>'+
        '<div class="block-cells">'+rows.map((values,i)=>
          '<div class="line"><span class="sub">'+(i+1)+'</span><div class="block-cell-fields">'+values.map((cell,j)=>
            '<input aria-label="'+bt('Row {row}, column {column}',{row:i+1,column:j+1})+'" '+
            (!contentOnly && i===row && j===column?'aria-current="true" ':'')+
            'data-block-field="cell:'+i+':'+j+'" value="'+esc(cell)+'">').join('')+'</div></div>').join('')+'</div>'+tools)
    }
    case 'gallery': {
      if (contentOnly) return group('Gallery',photoLinkControls(b,photoOptions)+items.map((item,i)=>
        '<div class="block-photo" data-photo-index="'+i+'">'+thumb(item.src,i)+input('galleryAlt:'+i,'Alternative text',item.alt)+
        input('galleryCaption:'+i,'Caption',item.caption)+photoLinkControls(item,photoOptions,i)+'</div>').join(''))
      const counts=['1','2','3','4','5','6'].map(n=>[n,n])
      const grid=!b.galleryMode || b.galleryMode==='grid'
      function spans(item:BlockItem,i:number) {
        const span=(key:'gridSpan'|'gridRowSpan',title:string,max:number)=>{
          const label=esc(bt(title))
          return '<label>'+label+'<select aria-label="'+bt('Image')+' '+(i+1)+', '+label+'" data-block-field="gallerySpan:'+i+':'+key+'">'+
            counts.slice(0,max).map(([n])=>'<option value="'+n+'" '+(+n===(item[key]??1)?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'
        }
        return '<div class="gallery-size">'+span('gridSpan','Column span',6)+span('gridRowSpan','Row span',4)+'</div>'
      }
      const layout=select('galleryMode','Layout',[['grid','Grid'],['auto','Auto grid'],['rows','Flexible rows']],b.galleryMode||'grid')+
        (b.galleryMode==='auto'?amount('minTileWidth','Min. width (px)',80,1200,240):
          amount('columns','Columns',1,6,3)+select('tabletColumns','Tablet',[['','Inherit'],...counts])+
          select('mobileColumns','Mobile',[['','Up to 2'],...counts]))
      return group('Gallery',layout+amount('gutter','Gap (px)',0,80,16)+photoControls(b,photoOptions)+photoLinkControls(b,photoOptions)+
        (grid && items.length?'<small class="sub">'+bt('Column spans shrink to fit. Mobile uses one row per image.')+'</small>':'')+
        items.map((item,i)=>'<div class="block-photo" data-photo-index="'+i+'"><div class="line-between"><span class="sub">'+bt('Image')+' '+(i+1)+'</span><div class="line">'+
          button('earlier:'+i,'Move image up','arrow-up',true,i===0)+button('later:'+i,'Move image down','arrow-down',true,i===items.length-1)+
          button('removePhoto:'+i,'Remove image','trash-2',true)+'</div></div>'+(grid?spans(item,i):'')+focalEditor(item,photoOptions,i)+
          input('galleryAlt:'+i,'Alternative text',item.alt)+input('galleryCaption:'+i,'Caption',item.caption)+photoLinkControls(item,photoOptions,i)+'</div>').join('')+
        button('addMedia','Add images','plus'))
    }
    case 'media-text':
      return group('Image',thumb(b.source)+input('alt','Alternative text')+caption()+check('mediaRight','Image on right'))
    case 'file': case 'audio': case 'video': {
      const file=b.type==='file',video=b.type==='video'
      const name=file?'PDF':b.type
      const source=button('pick:0',(b.source?'Replace ':'Choose ')+name,file?'file-text':video?'video':'audio-lines')
      if(file) return group('Media',source+input('fileLabel','Link text')+check('download','Download file'))
      const poster=video?group('Poster image',b.poster?
        '<button type="button" class="preview-image" data-block-action="poster"><img src="'+esc(localMedia(b.poster,'image',mediaURL))+
        '" alt=""><span>Replace poster</span></button>'+button('removePoster','Remove poster','trash-2'):button('poster','Choose poster','image')):''
      const rows=(b.tracks || []).map((track,i)=>'<div class="block-photo" data-vtt-index="'+i+'">'+
        '<div class="line-between"><span class="sub">Text track '+(i+1)+'</span>'+
        button('removeTrack:'+i,'Remove text track '+(i+1),'trash-2',true)+'</div>'+
        '<label>Track label<input required data-vtt="label" maxlength="255" value="'+esc(track.label)+'"></label>'+
        '<label>Language tag<input required data-vtt="language" maxlength="64" placeholder="en-GB" value="'+esc(track.language)+'"></label>'+
        field('Track type','<select aria-label="Track type" data-vtt="kind">'+textKinds.map(([value,label])=>
          '<option value="'+value+'" '+(track.kind===value?'selected':'')+'>'+label+'</option>').join('')+'</select>')+
        field('Default track','<input type="checkbox" data-vtt="default" aria-label="Default text track '+(i+1)+'" '+(track.default?'checked':'')+'>')+
        button('textTrack:'+i,'Replace WebVTT','file-text')+'<span class="sub" role="status"></span></div>').join('')
      return group('Media',source+caption()+input('mediaLabel','Accessible player name',b.mediaLabel || ''))+
        (contentOnly?'':group('Playback',select('preload','Preload',preloadModes,b.preload || 'none')+check('loop','Loop')+check('muted','Start muted')+
          (video?check('playsInline','Play inline'):'')+'<span class="sub">Playback starts on request. Auto preload may download the entire file.</span>'))+
        poster+group('Text tracks',rows+button('textTrack','Add WebVTT track','plus')+
          '<span class="sub">Use a language tag such as en-GB. Mark one default. Check timing after replacing the media.</span>')+
        group('Transcript','<label>Plain text<textarea data-block-field="transcript" rows="5">'+esc(b.transcript || '')+'</textarea></label>'+
          '<span class="sub">Include dialogue and important sounds. Some audio players do not display captions.</span>')
    }
    case 'embed': return embedInspector(b,{group,input,select,caption,site,escape:esc})
    default: return ''
  }
}

const formulaStatus = (value:unknown,ready:unknown)=>!value?'Enter a formula.':ready?'Equation ready':'Check commands and braces. This will display as text.'

function setField(b:Block,key:string,value:string|boolean|number) {
  const [name,row,col] = key.split(':')
  if (name==='cell') b.rows![Number(row)][Number(col)] = String(value)
  else if (name==='columnAlign') alignColumn(b,value)
  else if (name==='active') b.active=Number(value)
  else if (name==='itemField') Object.assign(b.items![Number(row)],{[col]:value})
  else if (name==='panelText') b.items![Number(row)].text=String(value)
  else if (name==='galleryCaption') b.items![Number(row)].caption = String(value)
  else if (name==='galleryAlt') b.items![Number(row)].alt = String(value)
  else if (name==='gallerySpan' && (col==='gridSpan' || col==='gridRowSpan')) {
    const item=b.items![Number(row)]
    const span=number(Number(value),1,col==='gridSpan'?6:4,1)
    if(span===1) delete item[col]
    else item[col]=span
  }
  else Object.assign(b,{[name]:value})
}

export function installBlocks({right,canvas,selected,getSite,remember,changed,renderCanvas,renderRight,markSelection,chooseMedia}:BlockEditor & {
  markSelection:()=>void
  chooseMedia:(kind:MediaKind,index?:MediaTarget)=>void
}) {
  installPhoto({right,canvas,selected,getSite,remember,changed,renderCanvas,renderRight})
  canvas.addEventListener('toggle',e=>{
    if (e.target instanceof Element && e.target.matches('details')) markSelection()
  },true)
  for (const event of ['click','keydown']) canvas.addEventListener(event,e=>{
    if (e.target instanceof Element && e.target.closest('[role="tab"]')) requestAnimationFrame(markSelection)
  })
  // Reveal the panel being edited without changing the initial public view.
  function draw(b:Block,key:string) {
    if ((b.type==='tabs' || b.type==='accordion') && key?.startsWith('itemField:')) {
      editingPanel.set(b,Number(key.split(':')[1]))
      try { renderCanvas() } finally { editingPanel.delete(b) }
    } else renderCanvas()
  }
  right.addEventListener('focusin',e=>{
    if (!(e.target instanceof HTMLElement)) return
    const key=e.target.dataset.blockField,b=selected()
    if (b && key?.startsWith('itemField:') && ['tabs','accordion'].includes(b.type)) draw(b,key)
    if(b?.type!=='table') return
    const cell=selectTableCell(b,key),tools=right.querySelector('.table-tools')
    if(!cell || !tools) return
    right.querySelector('.block-cells [aria-current]')?.removeAttribute('aria-current')
    e.target.setAttribute('aria-current','true')
    tools.querySelector('[data-table-row]')!.textContent=bt('Row {n}',{n:cell.row+1})
    tools.querySelector('[data-table-column]')!.textContent=bt('Column {n}',{n:cell.column+1})
    tools.querySelector('select')!.value=b.columnAlignments?.[cell.column] || ''
  })
  right.addEventListener('change',e=>{
    const el=e.target
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement)) return
    const key=el.dataset.vtt
    if(key!=='label' && key!=='kind' && key!=='language' && key!=='default') return
    const row=el.closest<HTMLElement>('[data-vtt-index]')!, index=Number(row.dataset.vttIndex), b=selected()
    if(!b?.tracks) return
    const value=key==='default' && el instanceof HTMLInputElement?el.checked:el.value.trim()
    const next=b.tracks.map((track,i)=>i===index?{...track,[key]:value}:
      key==='default' && value?{...track,default:false}:track)
    const message=row.querySelector('[role=status]')!
    if(!validTracks(next)) {
      el.value=String(b.tracks[index][key])
      message.textContent=key==='language' && !validLanguage(value)?'Use a language tag such as fr or en-GB. Previous value kept.':
        'Enter a distinct track label for this type and language. Previous value kept.'
      return
    }
    message.textContent=''
    remember()
    b.tracks=next
    if(key==='default') right.querySelectorAll<HTMLInputElement>('[data-vtt=default]').forEach((input,i)=>input.checked=!!next[i].default)
    changed(false)
    renderCanvas()
  })
  right.addEventListener('input',e=>{
    const el = e.target
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement)) return
    const key=el.dataset.blockField,b=selected()
    if (!key || !b) return
    let value:string|boolean|number = el instanceof HTMLInputElement && el.type==='checkbox' ? el.checked : el.value
    if (el instanceof HTMLInputElement && el.type==='number') value = number(+value,+el.min,+el.max,+el.min)
    remember(key==='columnAlign'?undefined:b.id+key)
    setField(b,key,value)
    if (key==='type' || key==='galleryMode' || (key==='headerRow' || key==='footerRow') && b.rows?.length===1) return changed()
    if (key==='source' && b.type==='embed') right.querySelector('[data-embed-status]')!.textContent=embedStatus(value,getSite())
    changed(false)
    draw(b,key)
    if (key==='formula') right.querySelector('[data-formula-status]')!.textContent =
      formulaStatus(value,canvas.querySelector('[data-id="'+b.id+'"] math'))
  })
  right.addEventListener('change',e=>{
    const el = e.target,b=selected()
    if (!(el instanceof HTMLInputElement) || !b) return
    if(el.dataset.blockField==='source' && b.type==='embed') {
      const source=embedSource(el.value,getSite(),location.origin)
      if(source && source!==el.value) {
        b.source=source
        el.value=embedDisplaySource(source,getSite())||''
        changed(false)
        renderCanvas()
      }
    }
    if (el.type==='number' && el.dataset.blockField) el.value = String(b[el.dataset.blockField as keyof Block])
  })
  right.addEventListener('click',e=>{
    if (!(e.target instanceof Element)) return
    const button = e.target.closest<HTMLElement>('[data-block-action]'), b=selected()
    if (!button?.dataset.blockAction || !b) return
    const [action,pos] = button.dataset.blockAction.split(':')
    const index = Number(pos)
    if (action==='pick') return chooseMedia(kinds[b.type],index)
    if (action==='poster') return chooseMedia('image','poster')
    if (action==='textTrack') return chooseMedia('track',{slot:'track',pos:index,language:getSite().settings?.language})
    if (action==='addMedia') return chooseMedia(kinds[b.type])
    const panels=b.type==='tabs' || b.type==='accordion'
    const items=b.items||[]
    const active=panels && items[b.active??-1]
    remember()
    const focus=b.type==='table'?editTable(b,action):undefined
    switch (action) {
      case 'glyph': b.glyph=pos; break
      case 'addItem':
        items.push(panels?{title:(b.type==='tabs'?'Tab ':'Item ')+(items.length+1),text:''}:socialItem('globe'))
        break
      case 'removeItem': items.splice(index,1); break
      case 'removePhoto': items.splice(index,1); break
      case 'removePoster': delete b.poster; break
      case 'removeTrack': b.tracks?.splice(index,1); break
      case 'earlier': case 'later':
        items.splice(index+(action==='earlier'?-1:1),0,items.splice(index,1)[0])
        break
    }
    if (active) b.active=Math.max(b.type==='tabs'?0:-1,items.indexOf(active))
    changed(false)
    renderCanvas()
    renderRight(true)
    if (focus) right.querySelector<HTMLInputElement>('[data-block-field="'+focus+'"]')?.select()
    if (action==='addItem') right.querySelector<HTMLElement>('[data-block-field^="itemField:'+(items.length-1)+':"]')?.focus()
    if (action==='glyph') right.querySelector<HTMLElement>('[data-block-action="glyph:'+pos+'"]')?.focus({preventScroll:true})
    if (action==='earlier' || action==='later') {
      const moved=index+(action==='earlier'?-1:1)
      right.querySelector<HTMLElement>('[data-block-field^="itemField:'+moved+':"]')?.focus()
    }
  })
  canvas.addEventListener('dblclick',e=>{
    if (!(e.target instanceof Element)) return
    const part = e.target.closest<HTMLElement>('[data-block-text]')
    const b = selected()
    if (!b || !part?.dataset.blockText || part.dataset.blockText.startsWith('item:') || part.isContentEditable || part.closest<HTMLElement>('[data-id]')?.dataset.id!==b?.id) return
    e.preventDefault()
    const key = part.dataset.blockText
    const multiline=key.startsWith('panelText:')
    const value=()=>multiline?part.innerText:part.innerText.replace(/\r?\n/g,' ')
    const caret=clickCaret(part,e)
    part.contentEditable = 'plaintext-only'
    restoreTextSelection(part,{start:caret,end:caret})
    part.onkeydown = e=>{
      if (e.key==='Enter' && (!multiline || e.ctrlKey || e.metaKey)) { e.preventDefault(); part.blur() }
    }
    part.oninput = ()=>{
      remember(b.id+key)
      setField(b,key,value())
      changed(false)
      renderRight(true)
      markSelection()
    }
    part.onblur = ()=>{
      part.textContent = value()
      part.removeAttribute('contenteditable')
      part.oninput = part.onkeydown = part.onblur = null
    }
  })
}
