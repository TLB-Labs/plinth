import {tabPanels} from './tabs.ts'
import type {BlockOptions,RenderOptions,ContentControls} from '../../types/blocks.ts'
import type {Site,Entry,Template} from '../../types/content.ts'
import {assigned,attached,termsFor,validTaxonomySlug} from '../content/taxonomies.ts'
import {pageDate,queryPosts} from '../site/content.ts'
import {postRows} from './dynamic.ts'
import {locale,translate} from '../site/i18n.ts'

const columns=['1','2','3','4']
export function validLoop(b:BlockOptions) {
  if(!['posts','query-results'].includes(b.type||'')) return true
  return (b.cardId==null || typeof b.cardId==='string') &&
    (!b.columns || typeof b.columns==='string'&&columns.includes(b.columns)) &&
    (b.visitorFilter==null || b.type==='posts' && (['','search','categories','tags'].includes(b.visitorFilter) || validTaxonomySlug(b.visitorFilter))) &&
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
  if(b.type==='posts' && b.visitorFilter && !tabs && !carousel) {
    return collection(site,b,rows,render(rows),{edit,escape})
  }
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

function collection(site:Site,b:BlockOptions,rows:Entry[],html:string,{escape,edit}:Pick<RenderOptions,'escape'|'edit'>) {
  const key=b.visitorFilter!
  const custom=attached(site,b.postType||'post').find(t=>t.slug===key)
  const terms=custom || key==='categories' || key==='tags'?termsFor(site,key):[]
  const parents=new Map(terms.map(t=>[t.slug,t.parent]))
  const used=new Set<string>()
  const index=rows.map(row=>{
    const facets=new Set<string>()
    if(terms.length) for(const value of assigned(row,key)) {
      let slug:string|undefined=value
      while(slug && parents.has(slug) && !facets.has(slug)) {
        used.add(slug)
        facets.add(slug)
        slug=parents.get(slug)
      }
    }
    return [row.title,pageDate(row),[...facets]]
  })
  const t=(label:string)=>escape(translate(site,label))
  const label=custom?escape(custom.name):t(key==='categories'?'Categories':'Tags')
  const option=(value:string,title:string)=>'<option value="'+escape(value)+'">'+escape(title)+'</option>'
  const sort=[['','Default order'],['new','Newest first'],['old','Oldest first'],['az','Title A–Z'],['za','Title Z–A']]
  const size=b.pager?b.perPage||6:0
  const more=b.pager==='more'
  return '<div class="entry-loop" data-locale="'+escape(locale(site))+'" data-size="'+size+'"'+
    (edit?'':' data-collection="'+escape(JSON.stringify(index))+'"')+'>'+
    '<fieldset class="collection-tools" aria-label="'+t('Filter results')+'" '+(edit?'disabled':'hidden')+'>'+
    '<label>'+t('Search titles')+'<input type="search" autocomplete="off"></label>'+
    (used.size?'<label>'+label+'<select data-facet><option value="">'+t('All')+'</option>'+
      terms.filter(term=>used.has(term.slug)).map(term=>option(term.slug,term.name)).join('')+'</select></label>':'')+
    '<label>'+t('Sort by')+'<select data-order>'+sort.map(([value,title])=>option(value,translate(site,title))).join('')+'</select></label>'+
    '<button type="button">'+t('Reset')+'</button><span role="status">'+escape(translate(site,'results',{count:rows.length}))+'</span></fieldset>'+
    '<div class="loop-set" tabindex="-1">'+html+'</div>'+
    (size && size<rows.length?'<nav class="pagination" aria-label="'+t('Post list navigation')+'" hidden>'+
      (more?'':'<button type="button" data-filter-page="previous">← '+t('Previous')+'</button>')+
      '<span aria-live="polite"></span><button type="button" data-filter-page="'+(more?'more':'next')+'">'+
      (more?t('Load more'):t('Next')+' →')+'</button></nav>':'')+'</div>'
}

export const collectionCSS=`
.site .collection-tools {display:flex;flex-flow:row wrap;align-items:end;gap:12px;padding:0;border:0;min-width:0;margin:0 0 1.25em;font:500 14px/1.4 var(--body,Arial),sans-serif;text-align:start;color:inherit}
.site .collection-tools label {display:grid;gap:5px;flex:1 1 9rem;min-width:0}
.site .collection-tools label:first-child {flex-grow:2}
.site .collection-tools :is(select,input,button) {width:100%;min-width:0;min-height:42px;padding:8px 12px;border:1px solid color-mix(in srgb,currentColor 52%,transparent);border-radius:8px;background:var(--paper,#fff);color:var(--ink,#18191b);font:inherit;font-size:16px}
.site .collection-tools button {width:auto;cursor:pointer}
.site .collection-tools :focus-visible {outline:2px solid currentColor;outline-offset:2px}
.site .collection-tools [role=status] {flex-basis:100%;overflow-wrap:anywhere}
.site .collection-tools[hidden],.site [data-collection]>.pagination[hidden],.site [data-collection]>.loop-set>a[hidden],.site [data-collection]>.loop-set>.entry-grid>article[hidden] {display:none!important}
`
