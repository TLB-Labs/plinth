import assert from 'node:assert/strict'
import test from 'node:test'
import type {Site} from '../../types/content.ts'
import {blankStarter,block,id,images,newPage} from '../../public/blocks/model.ts'
import {compilePublication} from '../../server/content/publication.ts'
import {validate} from '../../server/content/content-store.ts'
import {documentHTML} from '../../public/site/render.ts'
import {required,rows} from '../helpers/values.ts'

const origin='https://press.example'
const extensions={themes:{Forma:''},plugins:{}}
function compile(site:Site) {
  validate(site,extensions)
  return compilePublication(site,{...extensions,origin:'http://127.0.0.1',accounts:{
    byId:()=>({name:'Author'}),publicProfile:id=>({id,name:'Jules Marin',bio:'Not in schema',url:'https://example.org'})
  }})
}
const html=(release:ReturnType<typeof compile>,path:string)=>required(release.files.get(path)).content.toString()
function schema(source:string) {
  const data=required(source.match(/<script type="application\/ld\+json">(.+?)<\/script>/s))[1]
  const graph=JSON.parse(data)
  assert.equal(graph['@context'],'https://schema.org')
  return rows(graph['@graph'])
}

test('a release links the site, publisher, post, public author and local image without executable markup',()=>{
  const site=blankStarter()
  site.settings={url:origin,logo:images[0],tagline:'Along the coast',language:'fr-FR',permalink:'/journal/:slug'}
  site.name='Field & Water'
  const post=newPage('Last light','last-light',[],'post')
  const title='A walk </script><script>alert(1)</script> & a sunset'
  Object.assign(post,{seoTitle:title,authorId:'writer',description:'Walk the coast.',imageAlt:'A "golden" sky',featuredImage:images[1],
    publishedAt:'2026-01-02T08:00:00.000Z',updatedAt:'2026-01-03T08:00:00.000Z'})
  site.pages.push(post)
  const live=compile(site)
  const url=origin+'/journal/last-light',source=html(live,'/journal/last-light')
  assert.doesNotMatch(source,/<script>alert|Not in schema|http:\/\/127\.0\.0\.1\/images/)
  assert.match(source,/<title>A walk &lt;\/script&gt;.* &amp; a sunset<\/title>/)
  assert.ok(source.includes('<link rel="canonical" href="'+url+'">'))
  assert.ok(source.includes('<meta property="og:image" content="'+origin+images[1]+'">'))
  assert.match(source,/property="og:image:alt" content="A &quot;golden&quot; sky"/)
  assert.match(source,/property="og:type" content="article"/)
  assert.match(source,/name="twitter:card" content="summary_large_image"/)
  const graph=schema(source)
  const node=(type:string)=>required(graph.find(item=>item['@type']===type))
  const publisher=node('Organization'),website=node('WebSite'),webpage=node('WebPage'),article=node('BlogPosting'),image=node('ImageObject')
  assert.equal(publisher.name,site.name)
  assert.equal(publisher.logo,origin+images[0])
  assert.equal(website.url,origin+'/')
  assert.equal(website.description,site.settings.tagline)
  assert.equal(website.inLanguage,'fr-FR')
  assert.deepEqual(website.publisher,{'@id':publisher['@id']})
  assert.deepEqual(webpage.isPartOf,{'@id':website['@id']})
  assert.equal(webpage.name,title)
  assert.equal(webpage.url,url)
  assert.deepEqual(webpage.mainEntity,{'@id':article['@id']})
  assert.deepEqual(webpage.primaryImageOfPage,{'@id':image['@id']})
  assert.equal(image.url,origin+images[1])
  assert.equal(article.headline,post.title)
  assert.deepEqual(article.mainEntityOfPage,{'@id':webpage['@id']})
  assert.deepEqual(article.publisher,website.publisher)
  assert.deepEqual(article.author,{'@type':'Person',name:'Jules Marin',url:origin+'/author/writer'})
  assert.deepEqual(article.image,webpage.primaryImageOfPage)
  assert.equal(article.datePublished,post.publishedAt)
  assert.equal(article.dateModified,post.updatedAt)
  assert.deepEqual(schema(html(live,'/')).map(node=>node['@type']),['Organization','WebSite','WebPage'])
  assert.ok(schema(html(live,'/archive')).some(node=>node['@type']==='CollectionPage'))
  site.settings.publisherType='Person'
  site.settings.publisherName='Leslie Lake'
  assert.deepEqual(schema(html(compile(site),'/'))[0],{'@id':origin+'/#publisher','@type':'Person',name:'Leslie Lake',url:origin+'/'})
})

test('canonical copies, noindex, nofollow, legacy settings and subsequent parts have distinct release rules',()=>{
  const site=blankStarter()
  site.settings={url:origin}
  const page=newPage('Guide','guide',[block('paragraph',{text:'First stop'}),block('page-break'),block('paragraph',{text:'Next stop'})])
  site.pages.push(page)
  page.canonicalUrl='https://elsewhere.example/story?a=1&b=2'
  let live=compile(site)
  assert.match(html(live,'/guide'),/rel="canonical" href="https:\/\/elsewhere.example\/story\?a=1&amp;b=2"/)
  assert.match(html(live,'/guide'),/property="og:url" content="https:\/\/elsewhere.example\/story\?a=1&amp;b=2"/)
  assert.doesNotMatch(html(live,'/guide'),/application\/ld\+json/)
  assert.doesNotMatch(html(live,'/sitemap.xml'),/guide|elsewhere/)
  assert.ok(html(live,'/guide/page/2').includes('rel="canonical" href="'+origin+'/guide/page/2"'))
  page.canonicalUrl=origin+'/guide'
  page.noFollow=true
  live=compile(site)
  assert.match(html(live,'/guide'),/name="robots" content="nofollow"/)
  assert.match(html(live,'/guide'),/name="description" content="First stop Next stop"/)
  assert.ok(html(live,'/sitemap.xml').includes('<loc>'+origin+'/guide</loc>'))
  page.noIndex=true
  delete page.noFollow
  assert.match(html(compile(site),'/guide'),/name="robots" content="noindex, nofollow"/)
  page.noFollow=false
  live=compile(site)
  assert.match(html(live,'/guide'),/name="robots" content="noindex"/)
  assert.doesNotMatch(html(live,'/guide'),/application\/ld\+json/)
  assert.doesNotMatch(html(live,'/sitemap.xml'),/guide/)
  assert.equal(live.matches('First stop').length,1)
  site.settings.discourageSearch=true
  live=compile(site)
  assert.doesNotMatch(html(live,'/sitemap.xml'),/<loc>/)
  assert.doesNotMatch(html(live,'/robots.txt'),/Sitemap/)
  assert.doesNotMatch(html(live,'/'),/application\/ld\+json/)
  assert.match(html(live,'/guide'),/name="robots" content="noindex, nofollow"/)
})

test('unpublished or restricted content, private previews, search and 404 pages never enter public structured data',()=>{
  const site=blankStarter()
  site.settings={url:origin}
  for(const [slug,flags] of Object.entries({draft:{draft:true},pending:{pending:true},later:{publishAt:'2099-01-01'},
    trash:{trashedAt:'2020-01-01'},private:{visibility:'private'},locked:{visibility:'password',passwordId:id()}} as const)) {
    site.pages.push({...newPage('Secret '+slug,slug,[],'post'),...flags,description:'Unreleased details'})
  }
  const live=compile(site)
  assert.doesNotMatch(html(live,'/sitemap.xml'),/draft|pending|later|trash|private|locked/)
  assert.doesNotMatch(html(live,'/'),/Secret|Unreleased/)
  const protectedPages=[...live.guarded.values()].map(entry=>entry.html.content.toString())
  assert.equal(protectedPages.length,2)
  const preview=documentHTML({...site,previewPart:()=>'/admin/preview'},site.pages[0],{},'',{content:'Preview'})
  const prompt=live.prompt(required(site.pages.at(-1)),false)
  assert.doesNotMatch(prompt,/Secret|Unreleased/)
  for(const page of [preview,prompt,...protectedPages,live.search(new URLSearchParams('q=private')),live.notFound.content.toString()]) {
    assert.match(page,/name="robots" content="noindex, nofollow"/)
    assert.doesNotMatch(page,/application\/ld\+json/)
  }
})

test('error pages omit canonical addresses, empty summaries disappear and later pages get localised titles',()=>{
  const site=blankStarter()
  site.settings={url:origin,language:'de-DE',postsPerPage:1}
  const initial=compile(site)
  assert.doesNotMatch(html(initial,'/'),/name="description"|property="og:description"/)
  assert.doesNotMatch(initial.notFound.content.toString(),/rel="canonical"|property="og:url"/)
  site.pages.push(newPage('North','north',[],'post'),newPage('South','south',[],'post'))
  site.settings.homeMode='latest'
  const live=compile(site)
  for(const path of ['','/archive']) {
    const second=html(live,path+'/page/2')
    assert.match(second,/<title>[^<]* · Seite 2<\/title>/)
    assert.doesNotMatch(html(live,path||'/'),/ · Seite 2/)
    assert.ok(second.includes('rel="canonical" href="'+origin+path+'/page/2"'))
  }
})

test('social cards use the shared picture only when needed and omit the setup identity from schema',()=>{
  const site=blankStarter()
  site.settings={url:origin,shareImage:images[0],shareImageAlt:'A "bay" & lighthouse'}
  const post={...newPage('Low tide','low-tide',[],'post'),authorId:'local'}
  site.pages.push(post)
  const source=html(compilePublication(site,{...extensions,origin,accounts:{
    byId:()=>null,publicProfile:id=>({id,name:'Local administrator',local:true})
  }}),'/low-tide')
  assert.ok(source.includes('property="og:image" content="'+origin+images[0]+'"'))
  assert.match(source,/property="og:image:alt" content="A &quot;bay&quot; &amp; lighthouse"/)
  const article=required(schema(source).find(row=>row['@type']==='BlogPosting'))
  assert.equal(article.author,undefined)
  assert.equal(article.image,undefined)
  post.featuredImage=images[1]
  const featured=html(compile(site),'/low-tide')
  assert.ok(featured.includes('property="og:image" content="'+origin+images[1]+'"'))
  assert.doesNotMatch(featured,/property="og:image:alt"/)
  for(const value of [{shareImage:'https://example.com/wrong.jpg'},{shareImage:'/uploads/audio.wav'},{shareImageAlt:'a'.repeat(501)}]) {
    assert.throws(()=>validate({...site,settings:value},extensions),/sharing image/)
  }
})

test('canonical overrides and publisher settings are validated on the server',()=>{
  const site=blankStarter()
  const page=site.pages[0]
  for(const canonicalUrl of ['javascript:alert(1)','//example.org','/page','https://name:pass@host','https://host/#part',
    'https://host/\\path','https://host/with spaces','https:///path','https://host/\n','https://host/'+'a'.repeat(2048),false,null]) {
    Object.assign(page,{canonicalUrl})
    assert.throws(()=>validate(site,extensions),/canonical URL/)
  }
  page.canonicalUrl=''
  for(const key of ['noIndex','noFollow']) {
    assert.throws(()=>validate({...site,pages:[{...page,[key]:'false'}]},extensions),/search preferences/)
  }
  for(const value of [{publisherType:'News'},{publisherName:1},{publisherName:'a'.repeat(121)}]) {
    assert.throws(()=>validate({...site,settings:Object.assign({},site.settings,value)},extensions),/publisher/)
  }
})
