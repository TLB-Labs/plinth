import type {BlockOptions,Escape,RenderOptions} from '../../types/blocks.ts'
import type {Site,Entry} from '../../types/content.ts'
import { adjacent, calendarParts, dateLabel, excerpt, isPublic, pageDate, permalink, queryPosts, postFormats } from '../site/content.ts'
import { imageAttrs } from '../site/responsive-image.ts'
import {assigned,attached,termsFor,termBase} from '../content/taxonomies.ts'
import {translate,monthLabel} from '../site/i18n.ts'

export function searchType(site?:Site,key?:string) {
  if(key==='post' || key==='page') return translate(site,key==='post'?'Posts':'Pages')
  return key && site?.types?.find(type=>type.slug===key)?.name
}
export function searchForm(escape:Escape, value='', placeholder='', site?:Site,postType?:string) {
  const label=translate(site,'Search this site')
  const scope=searchType(site,postType)
  return `<form action="/search" method="get" class="site-search" role="search">
    <input type="search" name="q" aria-label="${escape(scope?label+' · '+scope:label)}" placeholder="${escape(placeholder || label)}" value="${escape(value)}" maxlength="250">
    ${scope?'<input type="hidden" name="type" value="'+escape(postType)+'">':''}
    <button type="submit">${escape(translate(site,'Search'))}</button></form>`
}
function termLink(site:Site,key:string,slug:string,escape:Escape) {
  const item=termsFor(site,key).find(t=>t.slug===slug)
  return '<a href="'+escape(termBase(key)+slug)+'">'+escape(item?.name || slug)+'</a>'
}
export function byline(site:Site,p:Entry,b:BlockOptions,escape:Escape) {
  const parts=[]
  if(b.date && pageDate(p)) parts.push('<time datetime="'+escape(pageDate(p))+'">'+escape(dateLabel(site,pageDate(p)))+'</time>')
  const name=site.authors?.find(a=>a.id===p.authorId)?.name
  if(b.author && name) parts.push('<a href="/author/'+escape(p.authorId)+'">'+escape(name)+'</a>')
  if(b.terms) for(const key of ['categories','tags',...attached(site,p.type).map(t=>t.slug)]) {
    for(const slug of assigned(p,key)) parts.push(termLink(site,key,slug,escape))
  }
  return parts.join('<span aria-hidden="true"> · </span>')
}
export function postRows(site:Site,posts:Entry[],options:BlockOptions,escape:Escape,mediaURL:Escape,arrow='↗') {
  return posts.map(p=>{
    const picture=options.showImage && p.featuredImage ? '<img loading="lazy" src="'+mediaURL(p.featuredImage)+'" alt="'+escape(p.imageAlt)+'"'+imageAttrs(site.image?.(p.featuredImage),'auto, 22vw')+'>' : ''
    const meta=options.showDate && pageDate(p) ? '<time>'+escape(dateLabel(site,pageDate(p)))+'</time>' : ''
    const summary=options.showExcerpt ? '<span class="summary">'+escape(excerpt(p))+'</span>' : ''
    return '<a href="'+escape(permalink(site,p))+'">'+picture+'<span>'+meta+'<span>'+escape(p.title)+'</span>'+summary+'</span>'+arrow+'</a>'
  }).join('')
}
export function dynamicContent(site:Site,page:Entry,b:BlockOptions,{escape,mediaURL,arrow,edit}:Omit<RenderOptions,'safeURL'>) {
  const empty=(message:string)=>edit ? '<span class="empty-block">'+message+'</span>' : ''
  switch(b.type) {
    case 'posts':return postRows(site,queryPosts(site,b),b,escape,mediaURL,arrow) || empty('No matching posts')
    case 'search':return searchForm(escape,'',b.placeholder,site,b.postType)
    case 'post-format': {
      const format=page.type==='post' && postFormats.find(([slug])=>slug===(page.postFormat||'standard'))
      if(!format) return empty('Choose a post to see its format')
      const label=escape(translate(site,format[1]))
      return b.link?'<a href="/archive/format/'+format[0]+'">'+label+'</a>':label
    }
    case 'post-title':return b.link && page.id?'<a href="'+escape(permalink(site,page))+'">'+escape(page.title)+'</a>':escape(page.title)
    case 'post-excerpt':return escape(b.automatic?excerpt(page):page.excerpt || page.description) || empty('Add an excerpt in page settings')
    case 'post-meta':return byline(site,page,b,escape) || empty('Post details')
    case 'featured-image': {
      const image=page.featuredImage ? '<img alt="'+escape(page.imageAlt)+'" src="'+mediaURL(page.featuredImage)+'"'+imageAttrs(site.image?.(page.featuredImage))+'>' : ''
      if(!image) return empty('Set a featured image in page settings')
      return b.link && page.id?'<a href="'+escape(permalink(site,page))+'">'+image+'</a>':image
    }
    case 'site-title':return '<a href="/">'+escape(site.name)+'</a>'
    case 'site-tagline':return escape(site.settings?.tagline) || empty('Add a tagline in site settings')
    case 'site-logo':return site.settings?.logo ? '<a href="/"><img loading="lazy" src="'+mediaURL(site.settings.logo)+'" alt="'+escape(site.name)+'"'+imageAttrs(site.image?.(site.settings.logo),'auto, 100vw')+'></a>' : empty('Select a site logo in settings')
    case 'page-list':return site.pages.filter(p=>p.type==='page' && isPublic(p)).map(p=>'<a href="'+escape(permalink(site,p))+'">'+escape(p.title)+'</a>').join('') || empty('No pages')
    case 'post-terms': {
      const key=b.taxonomy||'categories'
      return termsFor(site,key).map(item=>termLink(site,key,item.slug,escape)).join(' ') || empty('No terms yet')
    }
    case 'custom-field':return escape(b.field && page.fields?.[b.field]) || empty('Choose a custom field')
    case 'archive-list': {
      const seen=new Set<string>()
      for(const post of queryPosts(site)) {
        if(!pageDate(post)) continue
        const {year,month}=calendarParts(site,pageDate(post))
        seen.add(year+'/'+month)
      }
      return [...seen].sort().reverse().map(s=>'<a href="/archive/'+s+'">'+escape(monthLabel(site,s))+'</a>').join(' ') || empty('No monthly archives yet')
    }
    case 'post-navigation': {
      const {previous:prev,next}=adjacent(site,page)
      if(!prev&&!next) return empty('No adjacent posts')
      return ((prev?'<a rel="prev" href="'+escape(permalink(site,prev))+'">← '+escape(prev.title)+'</a>':'')+
        (next?'<a rel="next" href="'+escape(permalink(site,next))+'">'+escape(next.title)+' →</a>':'')) || empty('No adjacent posts')
    }
  }
}
