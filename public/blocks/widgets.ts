import type {BlockOptions,ContentControls,Escape,RenderOptions,Elements} from '../../types/blocks.ts'
import type {Site,Entry,FeedSource} from '../../types/content.ts'
import {bt} from '../editor/builder-i18n.ts'
import { adjacent, dateLabel, isPublic, pageDate, permalink, textContent } from '../site/content.ts'
import { imageAttrs } from '../site/responsive-image.ts'
import {assigned,taxonomyFor,termsFor,termBase} from '../content/taxonomies.ts'
import {locale,numberLabel,translate} from '../site/i18n.ts'

export function widgetElements<T extends BlockOptions>(block:(type:string,options?:BlockOptions)=>T):Elements<T> {
  return {
    breadcrumbs:['Breadcrumbs','chevrons-right',()=>block('breadcrumbs',{showCurrent:true,separator:'chevron'})],
    calendar:['Post calendar','calendar-range',()=>block('calendar',{monthSource:'latest',weekStarts:'site',showMonths:true})],
    'tag-cloud':['Tag cloud','cloud',()=>block('tag-cloud',{taxonomy:'tags',showCounts:false})],
    'term-list':['Terms list','list-tree',()=>block('term-list',{taxonomy:'categories',showCounts:true,showEmpty:false})],
    'entry-terms':['Entry terms','tags',()=>block('entry-terms',{taxonomy:'tags',showCounts:false})],
    'author-profile':['Author biography','contact',()=>block('author-profile',{showAvatar:true,showWebsite:true,archiveLink:true})],
    avatar:['Author avatar','circle-user-round',()=>block('avatar',{avatarSize:'medium',archiveLink:true})],
    'post-author':['Author name','user-round',()=>block('post-author',{archiveLink:true})],
    'reading-time':['Time to read','timer',()=>block('reading-time',{speed:'225'})],
    'word-count':['Word count','whole-word',()=>block('word-count')],
    date:['Date','calendar-days',()=>block('date',{customDate:new Date(Math.floor(Date.now()/60000)*60000).toISOString(),dateFormat:'site',showTime:false,link:false})],
    'post-date':['Entry date','calendar-clock',()=>block('post-date',{dateKind:'published',showTime:false})],
    'post-type-label':['Entry type label','tag',()=>block('post-type-label',{link:false})],
    'account-link':['Sign in or account','log-in',()=>block('account-link',{destination:'account',linkLabel:''})],
    'rss-reader':['RSS reader','rss',()=>block('rss-reader',{feedId:'',feedCount:'5',feedColumns:'1',feedAuthor:false,feedDate:false,feedExcerpt:false,feedWords:'30'})],
    'feed-link':['RSS feed','rss',()=>block('feed-link',{linkLabel:''})],
    'query-count':['Result count','list-ordered',()=>block('query-count')],
    'post-link':['Entry link','move-right',()=>block('post-link',{direction:'current',linkLabel:''})]
  }
}

const weekdays=['sunday','monday','tuesday','wednesday','thursday','friday','saturday']
const dateFormats=['short','medium','long','full'] as const
const choices:Record<string,string[][]>={
  feedColumns:[['1','List'],['2','2'],['3','3'],['4','4']],
  feedCount:Array.from({length:20},(_,i)=>[String(i+1),String(i+1)]),
  feedWords:['10','20','30','40','50','75','100'].map(n=>[n,n]),
  separator:[['chevron','Chevron'],['slash','Slash'],['dot','Dot']],
  monthSource:[['latest','Latest month with posts'],['entry','Month of this entry']],
  weekStarts:[['site','Site default'],...weekdays.map(day=>[day,day[0].toUpperCase()+day.slice(1)])],
  taxonomy:[['categories','Categories'],['tags','Tags']],
  avatarSize:[['small','Small'],['medium','Medium'],['large','Large']],
  speed:[['175','175 words per minute'],['225','225 words per minute'],['275','275 words per minute']],
  dateKind:[['published','Publication date'],['modified','Last modified']],
  dateFormat:[['site','Site default'],...dateFormats.map(style=>[style,style[0].toUpperCase()+style.slice(1)+' date'])],
  destination:[['account','Account and sign out'],['login','Sign in']],
  direction:[['current','This entry'],['previous','Previous entry'],['next','Next entry']]
}
const defaults=Object.fromEntries(Object.entries(widgetElements<BlockOptions>((type,props)=>props||{})).map(([type,entry])=>[type,entry[2]()]))
// A custom date is an instant. Reject local strings and calendar rollovers such as February 30.
function validCustomDate(value:unknown):value is string {
  return typeof value==='string' && /^[1-9]\d{3}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,16)===value.slice(0,16)
}
export function validWidget(b:Partial<Record<keyof BlockOptions,unknown>>,site:Pick<Site,'taxonomies'>={}) {
  if(typeof b.type!=='string' || !Object.hasOwn(defaults,b.type)) return true
  return Object.entries(defaults[b.type]).every(([key,value])=>{
    const actual=b[key as keyof BlockOptions]
    if(key==='customDate') return validCustomDate(actual)
    if(actual===undefined) return true
    if(key==='feedId') return typeof b.feedId==='string' && (!b.feedId || /^[\w-]{1,64}$/.test(b.feedId))
    if(key==='taxonomy' && typeof actual==='string' && taxonomyFor(site,actual)) return true
    if(choices[key]) return choices[key].some(([v])=>actual===v)
    return typeof actual===typeof value && (key!=='linkLabel' || typeof actual==='string' && actual.length<=250)
  })
}

export function widgetInspector(b:BlockOptions,{group,dropdown,check,textInput,site,feedSources=[],canAdmin,dateInput=''}:Omit<ContentControls,'field'|'num'> & {site?:Site,feedSources?:Pick<FeedSource,'title'|'id'>[],dateInput?:string}) {
  const select=(key:string,label:string)=>dropdown(key,label,choices[key].map(([id,name])=>[id,bt(name)]))
  const label=()=>textInput('linkLabel','Link label')
  const archive=()=>check('archiveLink','Link to author archive')
  switch(b.type) {
    case 'breadcrumbs':return group('Trail',select('separator','Separator')+check('showCurrent','Current title'))
    case 'calendar':return group('Calendar',select('monthSource','Month')+select('weekStarts','Week starts on')+check('showMonths','Adjacent months'))
    case 'tag-cloud':case 'term-list':case 'entry-terms':
      return group('Terms',dropdown('taxonomy','Taxonomy',[...choices.taxonomy,...(site?.taxonomies||[]).map(t=>[t.slug,t.name])])+check('showCounts','Entry counts')+(b.type==='term-list'?check('showEmpty','Empty terms'):''))
    case 'author-profile':return group('Profile',check('showAvatar','Avatar')+check('showWebsite','Website')+archive())
    case 'avatar':return group('Avatar',select('avatarSize','Size')+archive())
    case 'post-author':return group('Author',archive())
    case 'reading-time':return group('Reading time',select('speed','Reading speed'))
    case 'date':return group('Date',dateInput+select('dateFormat','Date format')+check('showTime','Include time')+check('link','Link to entry'))
    case 'post-date':return group('Date',select('dateKind','Show')+check('showTime','Include time'))
    case 'post-type-label':return group('Entry type label',check('link','Link to entry'))
    case 'account-link':return group('Account',select('destination','Destination')+label())
    case 'rss-reader':return group('RSS reader',
      dropdown('feedId','Feed source',[['',bt('Choose a feed')],...feedSources.map(s=>[s.id,s.title])])+
      (canAdmin?'<button type="button" class="secondary" data-action="feed-sources">'+bt('Manage feeds')+'</button>':'')+
      select('feedCount','Number of entries')+select('feedColumns','Columns')+
      check('feedAuthor','Show author')+check('feedDate','Show date')+check('feedExcerpt','Show excerpt')+
      select('feedWords','Excerpt length'))
    case 'feed-link':return group('Feed',label())
    case 'post-link':return group('Entry link',select('direction','Destination')+label())
    default:return ''
  }
}

function reader(site:Site,b:BlockOptions,{escape:esc,safeURL,edit}:RenderOptions) {
  const feed=Array.isArray(site.feedSources) ? site.feedSources.find(s=>s.id===b.feedId) : undefined
  if(!Array.isArray(feed?.entries) || !feed.entries.length) {
    return edit?'<span class="empty-block">'+esc(bt('Choose a feed in Content'))+'</span>':''
  }
  const columns=Number(b.feedColumns)
  return '<ul class="feed-entries" style="--feed-columns:'+columns+'">'+feed.entries.slice(0,Number(b.feedCount)).map(entry=>{
    const author=b.feedAuthor && entry.author?esc(entry.author):''
    const date=b.feedDate && entry.date?'<time datetime="'+esc(entry.date)+'">'+esc(dateLabel(site,entry.date))+'</time>':''
    const details=[author,date].filter(Boolean).join(' · ')
    const words=b.feedExcerpt && entry.excerpt?entry.excerpt.split(/\s+/):[]
    const excerpt=words.slice(0,Number(b.feedWords)).join(' ')+(words.length>Number(b.feedWords)?'…':'')
    return '<li><a rel="external noreferrer" href="'+safeURL(entry.url)+'">'+esc(entry.title)+'</a>'+
      (details?'<small>'+details+'</small>':'')+(excerpt?'<p>'+esc(excerpt)+'</p>':'')+'</li>'
  }).join('')+'</ul>'
}

function breadcrumbs(site:Site,page:Entry,b:BlockOptions,esc:Escape) {
  const trail=[]
  const home=site.pages.find(p=>p.slug==='' && isPublic(p))
  if(home && home.id!==page.id) trail.push('<a href="/">'+esc(home.title)+'</a>')
  if(page.type==='page') {
    const parents=[]
    let id=page.parentId
    while(id && parents.length<32) {
      const parent=site.pages.find(p=>p.id===id && isPublic(p))
      if(!parent?.slug) break
      parents.unshift('<a href="'+esc(permalink(site,parent))+'">'+esc(parent.title)+'</a>')
      id=parent.parentId
    }
    trail.push(...parents)
  } else if(page.type==='post') trail.push('<a href="/archive">'+translate(site,'Posts')+'</a>')
  else {
    const type=site.types?.find(t=>t.slug===page.type)
    if(type) trail.push('<a href="/type/'+esc(type.slug)+'">'+esc(type.name)+'</a>')
  }
  if(b.showCurrent) trail.push('<span aria-current="page">'+esc(page.title)+'</span>')
  const divider=b.separator==='slash'?'/':b.separator==='dot'?'·':'›'
  return trail.length?'<nav aria-label="'+translate(site,'Breadcrumb')+'">'+trail.join('<span aria-hidden="true">'+divider+'</span>')+'</nav>':''
}

function calendar(site:Site,page:Entry,b:BlockOptions,esc:Escape) {
  const language=locale(site)
  const date=new Intl.DateTimeFormat('en-GB',{timeZone:site.settings?.timezone || 'UTC',year:'numeric',month:'2-digit',day:'2-digit'})
  const parts=(value:string)=>Object.fromEntries(date.formatToParts(new Date(value)).map(p=>[p.type,p.value]))
  const month=({year,month}:Record<string,string>)=>year+'/'+month
  const days=new Map<string,Entry[]>(), months=new Set<string>()
  for(const post of site.pages) {
    if(post.type!=='post' || !isPublic(post) || !pageDate(post)) continue
    const d=parts(pageDate(post)), period=month(d), key=period+'/'+Number(d.day)
    months.add(period)
    if(!days.has(key)) days.set(key,[])
    days.get(key)!.push(post)
  }
  const periods=[...months].sort()
  const selected=b.monthSource==='entry' && pageDate(page)?month(parts(pageDate(page))):periods.at(-1)
  if(!selected) return ''
  const [year,m]=selected.split('/').map(Number)
  const start=new Date(Date.UTC(year,m-1,1))
  const length=new Date(Date.UTC(year,m,0)).getUTCDate()
  const first=b.weekStarts && weekdays.includes(b.weekStarts)?weekdays.indexOf(b.weekStarts):(site.settings?.weekStarts??1)
  const offset=(start.getUTCDay()-first+7)%7
  const format=(options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat(language,{timeZone:'UTC',calendar:'gregory',...options})
  const weekday=format({weekday:'short'}), full=format({weekday:'long'})
  const periodName=format({month:'long',year:'numeric'})
  const title=esc(periodName.format(start))
  const archive='/archive/'+selected
  let html='<table><caption>'+(months.has(selected)?'<a href="'+archive+'">'+title+'</a>':title)+'</caption><thead><tr>'
  for(let i=0;i<7;i++) {
    const day=Date.UTC(2023,0,1+first+i)
    html+='<th scope="col" abbr="'+esc(full.format(day))+'">'+esc(weekday.format(day))+'</th>'
  }
  html+='</tr></thead><tbody>'
  for(let i=0;i<Math.ceil((offset+length)/7)*7;i++) {
    if(i%7===0) html+='<tr>'
    const n=i-offset+1
    const posts=days.get(selected+'/'+n)
    let cell=n<1 || n>length?'':numberLabel(site,n)
    if(posts) {
      const one=posts.length===1
      const label=one?posts[0].title:translate(site,'{count} posts, open month',{count:posts.length})
      cell='<a href="'+(one?esc(permalink(site,posts[0])):archive)+'" aria-label="'+cell+' · '+esc(label)+'">'+cell+'</a>'
    }
    html+='<td>'+cell+'</td>'
    if(i%7===6) html+='</tr>'
  }
  html+='</tbody></table>'
  if(b.showMonths) {
    const previous=periods.findLast(s=>s<selected), next=periods.find(s=>s>selected)
    const adjacent=(p:string|undefined,rel:string)=>{
      if(!p) return ''
      const [y,m]=p.split('/').map(Number)
      return '<a rel="'+rel+'" href="/archive/'+p+'">'+esc(periodName.format(Date.UTC(y,m-1)))+'</a>'
    }
    if(previous || next) html+='<nav aria-label="'+translate(site,'Other months')+'">'+adjacent(previous,'prev')+adjacent(next,'next')+'</nav>'
  }
  return html
}

function terms(site:Site,page:Entry,b:BlockOptions,esc:Escape) {
  const taxonomy=b.taxonomy||''
  const group=taxonomyFor(site,taxonomy)
  const categories=b.taxonomy==='categories' || group?.hierarchical
  const list=termsFor(site,taxonomy)
  const bySlug=new Map(list.map(t=>[t.slug,t]))
  const counts=new Map<string,number>()
  for(const post of site.pages) {
    if((group?!group.types.includes(post.type):post.type!=='post') || !isPublic(post)) continue
    const seen=new Set<string>()
    for(let slug of assigned(post,taxonomy)) {
      while(slug && !seen.has(slug)) {
        seen.add(slug)
        counts.set(slug,(counts.get(slug)||0)+1)
        slug=categories?bySlug.get(slug)?.parent||'':''
      }
    }
  }
  const current=b.type==='entry-terms', cloud=b.type==='tag-cloud'
  const selected=current?assigned(page,taxonomy).map(s=>bySlug.get(s)).filter(t=>!!t):list.filter(t=>b.showEmpty || counts.has(t.slug))
  if(!selected.length) return ''
  const max=cloud?selected.reduce((n,t)=>Math.max(n,counts.get(t.slug)||0),1):1
  return '<ul>'+selected.map(t=>{
    const n=counts.get(t.slug)||0
    const style=cloud?' style="font-size:'+(1+0.75*n/max).toFixed(2)+'em"':''
    return '<li'+style+'><a href="'+esc(termBase(taxonomy)+t.slug)+'">'+esc(t.name)+
      (b.showCounts?' <span>('+numberLabel(site,n)+')</span>':'')+'</a></li>'
  }).join('')+'</ul>'
}

function author(site:Site,page:Entry,b:BlockOptions,{escape:esc,safeURL,mediaURL}:RenderOptions) {
  const profile=site.authors?.find(a=>a.id===page.authorId)
  const name=profile?.name || page.fields?.wordpress_author
  if(!name) return ''
  const linked=b.archiveLink && profile && site.pages.some(p=>p.type==='post' && p.authorId===profile.id && isPublic(p))
  const link=(content:string)=>linked?'<a href="/author/'+esc(profile.id)+'">'+content+'</a>':content
  if(b.type==='post-author') return link(esc(name))
  const initials=name.trim().split(/\s+/).slice(0,2).map(part=>[...part][0]).join('').toUpperCase()
  const photo=mediaURL(profile?.avatar)
  const avatar='<span class="widget-avatar '+esc(b.avatarSize || 'medium')+'" '+
    (b.type==='avatar'?'role="img" aria-label="'+esc(name)+'"':'aria-hidden="true"')+'>'+
    (photo?'<img loading="lazy" src="'+photo+'" alt=""'+imageAttrs(site.image?.(photo),'auto, 96px')+'>':esc(initials))+'</span>'
  if(b.type==='avatar') return link(avatar)
  const website=b.showWebsite && profile?.url && /^https?:\/\//i.test(profile?.url) && safeURL(profile.url)!=='#'
  return (b.showAvatar?avatar:'')+'<div><strong>'+link(esc(name))+'</strong>'+
    (profile?.bio?'<p>'+esc(profile.bio)+'</p>':'')+(website?'<a href="'+safeURL(profile.url)+'" rel="me">'+translate(site,'Website')+'</a>':'')+'</div>'
}

function wordCount(site:Site,page:Entry) {
  const text=textContent(page)
  if(!Intl.Segmenter) return text.split(/\s+/).filter(Boolean).length
  const words=new Intl.Segmenter(locale(site),{granularity:'word'}).segment(text)
  let count=0
  for(const word of words) if(word.isWordLike) count++
  return count
}

export function widgetContent(site:Site,page:Entry,b:BlockOptions,options:RenderOptions & {rows?:Entry[]}) {
  if(typeof b.type!=='string' || !Object.hasOwn(defaults,b.type)) return
  const {escape:esc,edit,rows}=options
  const empty=(message:string)=>edit?'<span class="empty-block">'+message+'</span>':''
  const entryLink=(content:string)=>b.link && page.id && isPublic(page)?'<a href="'+esc(permalink(site,page))+'">'+content+'</a>':content
  const fixed=b.customDate
  b={...defaults[b.type],...b}
  switch(b.type) {
    case 'breadcrumbs':return breadcrumbs(site,page,b,esc) || empty('No parent pages')
    case 'calendar':return calendar(site,page,b,esc) || empty('No published posts')
    case 'term-list':case 'tag-cloud':case 'entry-terms':
      return terms(site,page,b,esc) || empty('No matching terms')
    case 'avatar':case 'post-author':case 'author-profile':
      return author(site,page,b,options) || empty('Choose an entry author')
    case 'reading-time':case 'word-count': {
      if(!page.id) return empty('Add this block to an entry')
      const n=wordCount(site,page)
      return b.type==='reading-time'?translate(site,'{count} min read',{count:Math.ceil(n/Number(b.speed))}):translate(site,'words',{count:n})
    }
    case 'date': {
      if(!validCustomDate(fixed)) return empty(bt('Choose a date'))
      const dateStyle=dateFormats.find(style=>style===b.dateFormat)
      const source=dateStyle?{settings:{...site.settings,dateStyle}}:site
      return entryLink('<time datetime="'+esc(fixed)+'">'+esc(dateLabel(source,fixed,b.showTime))+'</time>')
    }
    case 'post-type-label': {
      const type=site.types?.find(t=>t.slug===page.type)
      const name=page.type==='post'?translate(site,'Post'):page.type==='page'?translate(site,'Page'):type?.singular || type?.name
      return name?entryLink(esc(name)):empty(bt('No entry type available'))
    }
    case 'post-date': {
      const date=b.dateKind==='modified'?page.updatedAt:pageDate(page)
      return date?'<time datetime="'+esc(date)+'">'+esc(dateLabel(site,date,b.showTime))+'</time>':empty('No date available')
    }
    case 'account-link': {
      const login=b.destination==='login'
      return '<a href="'+(login?'/admin/login':'/admin/people')+'">'+esc(b.linkLabel || translate(site,login?'Sign in':'My account'))+'</a>'
    }
    case 'rss-reader':return reader(site,b,options)
    case 'feed-link':return '<a href="/feed.xml" type="application/rss+xml">'+esc(b.linkLabel || translate(site,'Subscribe via RSS'))+'</a>'
    case 'query-count': {
      if(!rows) return empty('Open a collection to see the count')
      return translate(site,'results',{count:rows.length})
    }
    case 'post-link': {
      let target:Entry|undefined=page, rel=''
      if(b.direction!=='current') {
        const previous=b.direction==='previous'
        target=adjacent(site,page)[previous?'previous':'next']
        rel=previous?' rel="prev"':' rel="next"'
      }
      if(!target?.id || !isPublic(target)) return empty('No matching entry')
      return '<a'+rel+' href="'+esc(permalink(site,target))+'">'+esc(b.linkLabel || target.title)+'</a>'
    }
  }
}
