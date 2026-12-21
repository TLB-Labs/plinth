import type {Entry,Site} from '../../types/content.ts'
import {excerpt,permalink,postsIndex} from './content.ts'
import {locale} from './i18n.ts'

export function canonicalURL(value:unknown) {
  if(typeof value!=='string' || value.length>2048 || !/^https?:\/\/[^/?#]+/i.test(value) || /[\s\\#<>"\x00-\x1f\x7f]/.test(value)) return ''
  try {
    const url=new URL(value)
    if(!url.username && !url.password && !value.split('/')[2].includes('@')) return url.href
  } catch {}
  return ''
}

export function preferredURL(page:Entry,url:string) {
  const preferred=page.canonicalUrl && canonicalURL(page.canonicalUrl)
  return preferred && preferred!==canonicalURL(url)?preferred:url
}

export function searchTitle(site:Site,page:Entry) {
  return page.seoTitle?.trim() || page.title+' — '+site.name
}

export function searchMetadata(site:Site,page:Entry,origin:string,path=permalink(site,page),restricted=false) {
  const url=origin+path
  const hidden=restricted || !!site.previewPart || !!site.settings?.discourageSearch || !!(page.visibility && page.visibility!=='public')
  const noIndex=hidden || !!page.noIndex
  // Older entries used one switch for both instructions.
  const noFollow=hidden || !!(page.noFollow??page.noIndex)
  const canonical=page.canonicalUrl && path===permalink(site,page)?preferredURL(page,url):url
  return {title:searchTitle(site,page),description:page.description?.trim() || page.excerpt?.trim() || excerpt(page),
    url,canonical,noIndex,noFollow}
}

export function structuredData(site:Site,page:Entry,meta:ReturnType<typeof searchMetadata>,origin:string,image:string,logo:string) {
  if(!origin || meta.noIndex || meta.canonical!==meta.url) return ''
  const settings=site.settings
  const url=meta.url,home=origin+'/',language=locale(site)
  const publisher={'@id':home+'#publisher'},website={'@id':home+'#website'},webpage={'@id':url+'#webpage'}
  const article={'@id':url+'#article'},photo={'@id':url+'#image'}
  const type=settings?.publisherType || 'Organization'
  const post=page.type==='post'
  const author=post && page.authorId && site.authors?.find(a=>a.id===page.authorId)
  const published=page.publishAt || page.publishedAt
  const modified=page.updatedAt
  const graph=[
    {...publisher,'@type':type,name:settings?.publisherName?.trim() || site.name,url:home,
      logo:type==='Organization' && logo?origin+logo:undefined},
    {...website,'@type':'WebSite',url:home,name:site.name,description:settings?.tagline || undefined,inLanguage:language,publisher},
    {...webpage,'@type':!page.id || postsIndex(site,page)?'CollectionPage':'WebPage',url,name:meta.title,
      description:meta.description || undefined,inLanguage:language,isPartOf:website,
      primaryImageOfPage:image?photo:undefined,mainEntity:post?article:undefined},
    ...(image?[{...photo,'@type':'ImageObject',url:origin+image}]:[]),
    ...(post?[{...article,'@type':'BlogPosting',headline:page.title,mainEntityOfPage:webpage,publisher,inLanguage:language,
      description:meta.description || undefined,image:image?photo:undefined,datePublished:published || undefined,
      dateModified:modified && (!published || Date.parse(modified)>=Date.parse(published))?modified:undefined,
      author:author && !author.local?{'@type':'Person',name:author.name,url:origin+'/author/'+author.id}:undefined}]:[])
  ]
  // Keep data inside the inert script even when a title contains a closing tag.
  const data=JSON.stringify({'@context':'https://schema.org','@graph':graph}).replace(/</g,'\\u003c')
  return '<script type="application/ld+json">'+data+'</script>'
}
