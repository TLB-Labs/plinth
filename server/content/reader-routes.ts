import type {Entry,Site,PreparedFile} from '../types.ts'
type Archive={title:string;path:string;rows:Entry[]}
import {escape} from '../../public/site/render.ts'
import {pageDate,permalink,excerpt,textContent,categoryBranch} from '../../public/site/content.ts'

const xml=(value:unknown)=>escape(String(value??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,''))
const header='<?xml version="1.0" encoding="UTF-8"?>'
const types:Record<string,string>={rss2:'application/rss+xml',rss:'application/rss+xml',atom:'application/atom+xml',rdf:'application/rdf+xml'}

export function syndicate(site:Site,archive:Archive,origin:string,format='rss2') {
  const {title,rows,path}=archive
  const entries=rows.slice(0,site.settings?.feedSize||20)
  const root=xml(origin+path)
  const label=xml(path==='/'?site.name:title+' — '+site.name)
  const description=xml(site.settings?.tagline || site.name)
  const items=entries.map(p=>{
    const url=xml(origin+permalink(site,p))
    const author=site.authors?.find(a=>a.id===p.authorId)
    const date=pageDate(p) || p.updatedAt
    const terms=[...(p.categories||[]).map(c=>site.categories?.find(t=>t.slug===c)?.name || c),
      ...(p.tags||[]).map(c=>site.tags?.find(t=>t.slug===c)?.name || c)]
    return {url,author:xml(author?.name || site.name),id:xml(p.id),title:xml(p.title),date,
      updated:new Date(p.updatedAt || date || 0).toISOString(),terms:terms.map(xml),
      summary:xml(site.settings?.fullFeed?textContent(p):excerpt(p))}
  })
  if(format==='atom') {
    const updated=items.reduce((latest,p)=>p.updated>latest?p.updated:latest,site.pages[0]?.updatedAt||'1970-01-01T00:00:00.000Z')
    const self=xml(origin+(path==='/'?'':path)+'/feed/atom')
    return header+'<feed xmlns="http://www.w3.org/2005/Atom"><title>'+label+'</title><subtitle>'+description+
      '</subtitle><id>'+root+'</id><updated>'+xml(updated)+'</updated><link rel="self" href="'+self+'"/><link href="'+root+'"/>'+
      items.map(p=>'<entry><id>urn:plinth:'+p.id+'</id><title>'+p.title+'</title><updated>'+p.updated+
        '</updated><author><name>'+p.author+'</name></author><link href="'+p.url+'"/>'+
        (p.date?'<published>'+new Date(p.date).toISOString()+'</published>':'')+
        p.terms.map(t=>'<category term="'+t+'"/>').join('')+'<summary>'+p.summary+'</summary></entry>').join('')+'</feed>'
  }
  if(format==='rdf') return header+'<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/">'+
    '<channel rdf:about="'+root+'"><title>'+label+'</title><link>'+root+'</link><description>'+description+'</description><items><rdf:Seq>'+
    items.map(p=>'<rdf:li rdf:resource="'+p.url+'"/>').join('')+'</rdf:Seq></items></channel>'+
    items.map(p=>'<item rdf:about="'+p.url+'"><title>'+p.title+'</title><link>'+p.url+'</link><description>'+p.summary+'</description></item>').join('')+'</rdf:RDF>'
  const legacy=format==='rss'
  return header+'<rss version="'+(legacy?'0.92':'2.0')+'"><channel><title>'+label+'</title><link>'+root+'</link><description>'+description+'</description>'+
    items.map(p=>'<item><title>'+p.title+'</title><link>'+p.url+'</link>'+
      (legacy?'':'<guid isPermaLink="false">'+p.id+'</guid>'+(p.date?'<pubDate>'+new Date(p.date).toUTCString()+'</pubDate>':''))+
      p.terms.map(t=>'<category>'+t+'</category>').join('')+'<description>'+p.summary+'</description></item>').join('')+'</channel></rss>'
}

export function readerRoutes(site:Site,origin:string,archives:Map<string,Archive>,prepare:(html:string,mime:string)=>PreparedFile) {
  const feeds=new Map<string,PreparedFile>()
  const legacy=new Map<string,Entry|null>()
  const randomBase='/'+(site.settings?.randomBase||'random')
  for(const page of site.pages) {
    const key=typeof page.wordpressId==='string' && page.wordpressId.match(/:(\d+)$/)?.[1]
    if(key) legacy.set(key,legacy.has(key)?null:page)
  }
  function feed(path:string,format:string) {
    const archive=archives.get(path)
    if(!archive || !Object.hasOwn(types,format)) return
    const key=format+path
    if(!feeds.has(key)) feeds.set(key,prepare(syndicate(site,archive,origin,format),types[format]+'; charset=utf-8'))
    return feeds.get(key)
  }
  function resolve(raw:string,query:string,occupied=false) {
    const path=raw.endsWith('/') && raw!=='/'?raw.slice(0,-1):raw
    const params=query && new URLSearchParams(query)
    if(path==='/' && params) {
      if(params.has('s')) return {location:'/search?'+new URLSearchParams({q:(params.get('s')||'').slice(0,250)})}
      if(params.has('p') || params.has('page_id')) {
        const id=params.get('p') || params.get('page_id')
        const entry=id && legacy.get(id) || site.pages.find(p=>p.id===id)
        return entry?{location:permalink(site,entry),status:301}:{status:404}
      }
    }
    if(params && params.has('feed') && archives.has(path)) {
      const file=feed(path,params.get('feed')||'rss2')
      return file?{file}:{status:404}
    }
    if(!occupied) {
      const match=path.match(/^(.*)\/feed(?:\/(atom|rss2|rss|rdf))?$/)
      if(match) {
        const file=feed(match[1]||'/',match[2]||'rss2')
        if(file) return {file}
      }
    }
    if(site.settings?.allowRandom===false) return
    const suffix=!occupied && path.endsWith(randomBase)
    if(!suffix && (!params || !params.has('random'))) return
    let archive=suffix?path.slice(0,-randomBase.length)||'/':path
    if(!archives.has(archive)) return
    const kind=params && params.get('post_type')
    if(archive==='/' && kind && kind!=='post') archive='/type/'+kind
    let rows=archives.get(archive)?.rows
    if(!rows) return {status:404}
    if(params) {
      const category=params.get('category_name') || params.get('category') || params.get('cat')
      const branch=category && categoryBranch(site,category)
      const tag=params.get('tag'),author=params.get('author') || params.get('author_name')
      if(branch || tag || author || kind) rows=rows.filter(p=>(!branch || p.categories?.some(t=>branch.has(t))) &&
        (!tag || p.tags?.includes(tag)) && (!author || p.authorId===author) && (!kind || p.type===kind))
    }
    if(!rows.length) return {status:404}
    return {location:permalink(site,rows[Math.floor(Math.random()*rows.length)])}
  }
  return {feed,resolve}
}
