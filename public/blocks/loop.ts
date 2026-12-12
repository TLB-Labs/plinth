import {tabPanels} from './tabs.ts'
import type {BlockOptions,RenderOptions,ContentControls} from '../../types/blocks.ts'
import type {Site,Entry,Template} from '../../types/content.ts'
import {queryPosts} from '../site/content.ts'
import {postRows} from './dynamic.ts'
import {translate} from '../site/i18n.ts'

const columns=['1','2','3','4']
export function validLoop(b:BlockOptions) {
  if(!['posts','query-results'].includes(b.type||'')) return true
  return (b.cardId==null || typeof b.cardId==='string') &&
    (!b.columns || typeof b.columns==='string'&&columns.includes(b.columns)) &&
    (b.pager==null || ['','number','more'].includes(b.pager) || (b.type==='posts' && (b.pager==='carousel'||b.pager==='tabs'))) &&
    (b.perPage==null || Number.isInteger(b.perPage) && b.perPage>=0 && b.perPage<=100) &&
    (b.offset==null || Number.isInteger(b.offset) && b.offset>=0 && b.offset<=100000)
}
export function loopInspector(site:Site,b:BlockOptions,{group,dropdown,check,field,num,canAdmin}:Omit<ContentControls,'textInput'>) {
  const cards=(site.templates||[]).filter(t=>t.slug==='query-card' && t.enabled)
  const single=b.pager==='carousel'||b.pager==='tabs'
  return group('Result design',dropdown('cardId','Layout',[['','Standard list'],...cards.map(t=>[t.id,t.title])])+
    (cards.some(t=>t.id===b.cardId)?(single?'':dropdown('columns','Columns',columns.map(n=>[n,n]))) :
      check('showImage','Featured image')+check('showDate','Publish date')+check('showExcerpt','Excerpt'))+
    (canAdmin?'<button class="secondary" data-action="go:templates">Manage query cards</button>':''))+
    (b.type==='posts'?group('Pagination',field('Skip',num('offset',b.offset||0,'',100000))+
      check('excludeCurrent','Skip current entry')+dropdown('pager','Navigation',[['','No pagination'],['number','Previous and next'],['more','Load more'],['carousel','Carousel'],['tabs','Tabs']])+
      (b.pager && !single?field('Per page',num('perPage',b.perPage||6,'',100)):'')):'')
}

export function loopContent(site:Site,page:Entry,b:BlockOptions,archive:Entry[]|undefined,{edit,escape,mediaURL,arrow}:Omit<RenderOptions,'safeURL'>,renderCard:(page:Entry,template:Template)=>string) {
  const rows=b.type==='query-results'?archive||[]:queryPosts(site,{...b,exclude:b.excludeCurrent?page.id:b.exclude,limit:0})
    .slice(b.offset||0,(b.offset||0)+(b.limit||site.pages.length))
  if(!rows.length) return b.type==='query-results'?'<p>'+translate(site,'No matches found.')+'</p>':edit?'<span class="empty-block">No matching posts</span>':''
  const layout=b.cardId && site.templates?.find(t=>t.id===b.cardId&&t.slug==='query-card'&&t.enabled)
  const carousel=b.type==='posts' && b.pager==='carousel'
  const tabs=b.type==='posts' && b.pager==='tabs'
  const render=(items:Entry[])=>layout?'<div class="entry-grid" style="--columns:'+(!carousel&&!tabs&&typeof b.columns==='string'&&columns.includes(b.columns)?b.columns:1)+'">'+
    items.map(item=>'<article>'+renderCard(item,layout)+'</article>').join('')+'</div>':postRows(site,items,b,escape,mediaURL,arrow)
  if(tabs && rows.length>1) {
    return '<div class="tabs entry-tabs">'+tabPanels(b.id,b.name||translate(site,'Tabs'),rows.map(row=>row.title),0,
      i=>render([rows[i]]),escape)+'</div>'
  }
  if(carousel && rows.length>1) {
    const t=(key:string)=>escape(translate(site,key))
    const labels=rows.map((row,i)=>escape(translate(site,'Slide {page} of {total}',{page:i+1,total:rows.length})+' · '+row.title))
    const dots=rows.length>8?'':labels.map((label,i)=>'<button type="button" data-carousel="select" aria-label="'+label+'"'+(i?'':' aria-current="true"')+'></button>').join('')
    const play=t('Play slides')
    return '<div class="entry-loop entry-carousel" role="group" aria-label="'+escape(b.name||translate(site,'Carousel'))+'">'+
      rows.map((row,i)=>'<div class="loop-set" role="group" aria-label="'+labels[i]+'"'+(i?' hidden':'')+'>'+render([row])+'</div>').join('')+
      '<div class="carousel-controls">'+
      '<button type="button" data-carousel="previous" aria-label="'+t('Previous')+'">←</button>'+dots+
      '<span class="carousel-status" aria-live="polite" aria-atomic="true">'+labels[0]+'</span>'+
      '<button type="button" data-carousel="next" aria-label="'+t('Next')+'">→</button>'+
      '<button type="button" data-carousel="play" aria-label="'+play+'" data-play="'+play+'" data-pause="'+t('Pause slides')+'"></button></div></div>'
  }
  const size=b.perPage||6
  if(b.type!=='posts' || !b.pager || size>=rows.length) return render(rows)
  const count=Math.ceil(rows.length/size)
  let html='<div class="entry-loop">'
  const label=(page:number)=>escape(translate(site,'Page {page} of {total}',{page,total:count}))
  for(let i=0;i<count;i++) html+='<div class="loop-set" tabindex="-1" data-page-label="'+label(i+1)+'"'+(i?' hidden':'')+'>'+render(rows.slice(i*size,i*size+size))+'</div>'
  const more=b.pager==='more'
  return html+'<nav aria-label="'+translate(site,'Post list navigation')+'" data-page="1" class="pagination">'+
    (more?'':'<button type="button" data-loop="previous" disabled>← '+translate(site,'Previous')+'</button>')+
    '<span aria-live="polite">'+label(1)+'</span><button type="button" data-loop="'+(more?'more':'next')+'">'+
    (more?translate(site,'Load more'):translate(site,'Next')+' →')+'</button></nav></div>'
}
