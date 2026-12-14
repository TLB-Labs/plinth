import type {Site} from '../../types/content.ts'
import type {User} from '../../types/admin.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createAccounts} from '../../server/admin/accounts.ts'
import {createContentStore,validate} from '../../server/content/content-store.ts'
import {compilePublication} from '../../server/content/publication.ts'
import {block,starter,copy} from '../../public/blocks/model.ts'
import {layoutFor,newLayout,scopes} from '../../public/design/layouts.ts'
import {renderPage} from '../../public/site/render.ts'
import Quote from '../../plugins/Quote.ts'

const extensions={themes:{Forma:''},plugins:{Quote}}
const compile=(site:Site)=>compilePublication(site,{...extensions,accounts:{byId:()=>({name:'Creative director'})},origin:'https://studio.test'})
const text=(value:string)=>block('paragraph',{text:value})
function add(site:Site,slug:string,title=slug) {
  const template=newLayout(site,slug,title)
  template.children.splice(1,0,text('Template marker '+title))
  site.templates??=[]
  site.templates.push(template)
  return template
}
const html=(release:ReturnType<typeof compile>,path:string)=>release.files.get(path)!.content.toString()

test('skip links bypass only the outer page chrome, including on default listings and custom templates',()=>{
  const site=starter()
  site.settings={language:'fr-FR'}
  const custom=add(site,'custom')
  site.pages[1].layoutId=custom.id
  custom.children[0].cssClass='custom-header'
  custom.children.at(-1)!.cssClass='custom-footer'
  const live=compile(site)
  for(const page of [html(live,'/'),html(live,'/projects'),html(live,'/archive'),live.search(new URLSearchParams()),live.notFound.content.toString()]) {
    assert.match(page,/<a class="plinth-skip" href="#plinth-content">Aller au contenu<\/a>/)
    assert.match(page,/<header [^>]*>.*<nav .*<\/header><main id="plinth-content" tabindex="-1">.*<\/main><footer /s)
    assert.equal(page.match(/<main\b/g)?.length,1)
  }
  assert.match(html(live,'/projects'),/<header [^>]*custom-header.*<main [^>]*>.*Template marker custom.*<\/main><footer [^>]*custom-footer/s)
  assert.doesNotMatch(renderPage(site,custom,extensions.plugins,true),/<main |<header |<footer /)
})

test('template hierarchy preserves entry content, header, navigation, privacy and an explicit override',()=>{
  const site=starter()
  const [home,work]=site.pages
  const standard=add(site,'single-page')
  const front=add(site,'front-page')
  const custom=add(site,'custom')
  assert.equal(layoutFor(site,home),front)
  assert.equal(layoutFor(site,work),standard)
  work.layoutId=custom.id
  assert.equal(layoutFor(site,work),custom)
  custom.enabled=false
  assert.equal(layoutFor(site,work),standard)
  custom.enabled=true
  site.pages[2].layoutId='standalone'
  const secret=copy(work)
  Object.assign(secret,{slug:'internal',title:'Secret brief',visibility:'private'})
  site.pages.push(secret)
  validate(site,extensions)
  const live=compile(site)
  assert.match(html(live,'/'),/Template marker front-page/)
  assert.match(html(live,'/projects'),/Template marker custom/)
  assert.doesNotMatch(html(live,'/studio'),/Template marker/)
  assert.equal((html(live,'/projects').match(/<nav /g)||[]).length,1)
  assert.equal((html(live,'/projects').match(/Courtyard House/g)||[]).length>0,true)
  assert.equal(live.files.has('/internal'),false)
  assert.match(live.guarded.get('/internal')!.html.content.toString(),/Template marker custom/)
  assert.doesNotMatch(renderPage(site,work,extensions.plugins,true),/Template marker/)
  assert.match(renderPage(site,work,extensions.plugins),/Template marker custom/)
  const design=renderPage(site,custom,extensions.plugins,true,{example:work.id})
  assert.match(design,/Entry content|Courtyard House/)
  assert.ok(!design.includes('data-id="'+work.children[1].id+'"'))
})

test('archive, search and error templates use the current query and never leak draft titles',()=>{
  const site=starter()
  site.settings={postsPerPage:1}
  const post=site.pages.at(-1)!
  post.publishedAt='2026-09-18T12:00:00Z'
  post.authorId='local'
  post.categories=['studio']
  site.categories=[{slug:'studio',name:'Studio news',description:'Our latest work'}]
  site.pages.push({...copy(post),title:'Another day',slug:'another',publishedAt:'2026-09-17T12:00:00Z'},
    {...copy(post),title:'Invisible idea',slug:'private-idea',draft:true})
  for(const slug of ['archive','category','search','not-found']) add(site,slug)
  validate(site,extensions)
  const live=compile(site)
  assert.match(html(live,'/category/studio'),/Template marker category/)
  assert.match(html(live,'/category/studio'),/Our latest work/)
  assert.match(html(live,'/category/studio'),/href="\/category\/studio\/page\/2"/)
  assert.match(html(live,'/category/studio/page/2'),/Another day/)
  assert.match(html(live,'/author/local'),/Template marker archive/)
  assert.match(html(live,'/archive/2026'),/Template marker archive/)
  assert.match(live.search(new URLSearchParams({q:'another'})),/Template marker search/)
  assert.match(live.search(new URLSearchParams({q:'another'})),/Another day/)
  assert.doesNotMatch(live.search(new URLSearchParams({q:'Invisible'})),/Invisible idea/)
  assert.doesNotMatch(live.search(new URLSearchParams({q:'<img src=x>'})),/<img src=x>/)
  assert.match(live.notFound.content.toString(),/Template marker not-found/)
  assert.deepEqual(scopes(site).filter(([slug])=>slug.startsWith('single-')).map(([slug])=>slug),['single-page','single-post'])
})

test('site templates are protected by role, editable in draft, revisioned and checked before release',t=>{
  const db=new DatabaseSync(':memory:')
  const store=createContentStore(db,createAccounts(db),extensions,compile)
  t.after(()=>{store.close();db.close()})
  const admin:User={role:'administrator',id:'local',name:'Admin'},editor:User={role:'editor',id:'someone',name:'Editor'}
  const {site}=store.state(admin)
  const layout=add(site,'single-post')
  store.save(admin,{site,version:0},true)
  const changed=store.state(admin).site
  changed.templates![0].children[1].text='New design'
  assert.throws(()=>store.save(editor,{site:changed,version:1}),{status:403})
  store.save(admin,{site:changed,version:1})
  const revisions=store.revisions(admin,layout.id)
  assert.equal(revisions.length,1)
  assert.equal(store.revisions(admin,layout.id,revisions[0].id).children[1].text,'Template marker single-post')
  assert.throws(()=>store.revisions(editor,layout.id),{status:403})
  const invalid=store.state(admin).site
  invalid.templates![0].children=invalid.templates![0].children.filter(b=>b.type!=='post-content')
  store.save(admin,{site:invalid,version:2})
  assert.throws(()=>store.save(admin,{site:invalid,version:3},true),/Entry content/)
  assert.match(html(store.published()!,'/designing-for-light'),/Template marker single-post/)
  assert.equal(store.state(admin).version,3)
  invalid.templates![0].enabled=false
  store.save(admin,{site:invalid,version:3},true)
  assert.doesNotMatch(html(store.published()!,'/designing-for-light'),/Template marker/)
})

test('a query card repeats the selected layout with each matching post and editor navigation uses the right records',()=>{
  const site=starter()
  const post=site.pages.at(-1)!
  post.categories=['report']
  post.createdAt='2026-01-01'
  const second={...copy(post),title:'Outside the studio',slug:'outside',createdAt:'2026-03-01'}
  const third={...copy(post),title:'Lakeside visit',slug:'lake',createdAt:'2026-02-01'}
  site.pages.push(second,third,{...copy(post),title:'Internal diary',slug:'internal',visibility:'private'})
  const card=add(site,'query-card','Notebook')
  const archive=add(site,'archive')
  archive.children.find(b=>b.name==='Collection')!.children!.find(b=>b.type==='query-results')!.cardId=card.id
  const list=site.pages[3].children[1].children!.find(b=>b.type==='posts')!
  Object.assign(list,{category:'report',cardId:card.id,offset:1,perPage:1,columns:'2',pager:'more'})
  validate(site,extensions)
  const live=compile(site)
  const result=html(live,'/journal')
  assert.equal((result.match(/Template marker Notebook/g)||[]).length,2)
  assert.match(result,/href="\/lake">Lakeside visit/)
  assert.doesNotMatch(result,/Outside the studio|Internal diary/)
  assert.match(result,/data-loop="more">Load more/)
  assert.match(result,/--columns:2/)
  assert.equal((html(live,'/archive').match(/Template marker Notebook/g)||[]).length,3)
  card.children.push(block('posts',{cardId:card.id}))
  assert.throws(()=>validate(site,extensions),{status:400})
})

test('a carousel repeats one public entry per slide and handles a single match without controls',()=>{
  const site=starter()
  const post=site.pages.at(-1)!
  const card=add(site,'query-card','Featured stories')
  const list=block('posts',{pager:'carousel',cardId:card.id,columns:'3',perPage:6})
  site.pages[0].children=[list]
  const render=()=>html(compile(site),'/')
  assert.doesNotMatch(render(),/entry-carousel|--columns:3/)
  site.settings={language:'fr'}
  site.pages.push({...copy(post),title:'News <&> "Today"',slug:'today',sticky:true},
    {...copy(post),title:'Internal note',slug:'internal',visibility:'private'})
  validate(site,extensions)
  const out=render()
  assert.match(out,/aria-label="Diapositive 1 sur 2 · News &lt;&amp;&gt; &quot;Today&quot;"/)
  assert.match(out,/aria-label="Diapositive 2 sur 2 · Designing for light" hidden/)
  assert.equal(out.match(/--columns:1/g)?.length,2)
  assert.equal(out.match(/data-carousel="select"/g)?.length,2)
  assert.match(out,/data-carousel="play" aria-label="Lire le diaporama"/)
  assert.match(out,/href="\/today"/)
  assert.doesNotMatch(out,/Internal note|data-loop=/)
  list.limit=1
  assert.doesNotMatch(render(),/entry-carousel|href="\/designing-for-light"/)
  list.pager='not-a-mode'
  assert.throws(()=>validate(site,extensions),/Invalid post list options/)
})

test('query tabs pair escaped public titles with complete cards and collapse a single result',()=>{
  const site=starter()
  const post=site.pages.at(-1)!
  const card=add(site,'query-card','Product panel')
  const list=block('posts',{name:'Products & tools',pager:'tabs',cardId:card.id,columns:'4',perPage:1})
  site.pages[0].children=[list]
  const render=()=>html(compile(site),'/')
  assert.doesNotMatch(render(),/entry-tabs|--columns:4/)
  site.pages.push({...copy(post),title:'Design <&> tools',slug:'tools',sticky:true},
    {...copy(post),title:'Private roadmap',slug:'roadmap',visibility:'private'})
  validate(site,extensions)
  const out=render()
  assert.match(out,/role="tablist" aria-label="Products &amp; tools"/)
  assert.match(out,/aria-selected="true" tabindex="0">Design &lt;&amp;&gt; tools<\/button>/)
  for(const i of [0,1]) {
    const prefix='panel-'+list.id+'-'
    assert.ok(out.includes('id="'+prefix+'tab-'+i+'" aria-controls="'+prefix+i+'"'))
    assert.ok(out.includes('id="'+prefix+i+'" aria-labelledby="'+prefix+'tab-'+i+'"'+(i?' hidden':'')+'>'))
  }
  assert.equal(out.match(/Template marker Product panel/g)?.length,2)
  assert.equal(out.match(/--columns:1/g)?.length,2)
  assert.match(out,/href="\/tools"/)
  assert.doesNotMatch(out,/Private roadmap|data-loop=/)
  list.offset=1
  assert.doesNotMatch(render(),/entry-tabs|href="\/tools"/)
})

test('search ranks titles first and retains a type filter in forms, templates and page links',()=>{
  const site=starter()
  site.types=[{slug:'recipe',name:'Recipes & menus'}]
  site.settings={postsPerPage:1}
  const search=block('search',{postType:'recipe'})
  site.pages[0].children=[search,block('image',{src:'/images/coast.webp',alt:'Fresh basil spaghetti'})]
  const base=site.pages.at(-1)!
  site.pages.push({...copy(base),type:'recipe',title:'Basil spaghetti',slug:'basil'},
    {...copy(base),type:'recipe',title:'Spaghetti',slug:'spaghetti'},
    {...copy(base),type:'recipe',title:'Spaghetti secrets',slug:'secret',draft:true})
  for(const custom of [false,true]) {
    if(custom) add(site,'search')
    validate(site,extensions)
    const live=compile(site)
    const field=/<input type="hidden" name="type" value="recipe">/
    assert.match(html(live,'/'),field)
    assert.deepEqual(live.matches(' SPAGHETTI ').map(p=>p.slug),['spaghetti','basil',''])
    assert.deepEqual(live.matches('spaghetti basil').map(p=>p.slug),['basil',''])
    const scoped=live.search(new URLSearchParams({q:'spaghetti',type:'recipe'}))
    assert.match(scoped,field)
    assert.match(scoped,/Recipes &amp; menus/)
    assert.match(scoped,/href="\/recipe\/spaghetti"/)
    assert.match(scoped,/href="\/search\?q=spaghetti&amp;type=recipe&amp;page=2"/)
    assert.doesNotMatch(scoped,/Spaghetti secrets|Page 1 of 3/)
    const second=live.search(new URLSearchParams({q:'spaghetti',type:'recipe',page:'2'}))
    assert.match(second,/href="\/recipe\/basil"/)
    assert.match(second,/Page 2 of 2/)
    assert.doesNotMatch(live.search(new URLSearchParams({q:'spaghetti',type:'page'})),/href="\/recipe\//)
    assert.doesNotMatch(live.search(new URLSearchParams({q:'spaghetti',type:'"><script>'})),/<script>|name="type"/)
  }
  search.postType='"x"'
  assert.throws(()=>validate(site,extensions),/valid content type for search/)
})

test('the posts index replaces the home page or a second page, paginates and restores the stored design',()=>{
  const site=starter()
  const article=site.pages.at(-1)!
  const journal=site.pages.find(p=>p.slug==='journal')!
  site.pages.push({...copy(article),slug:'a-second-post',title:'A second post',excerpt:'The newest work.',sticky:true})
  journal.children.push(text('Draft design under the posts index'))
  site.settings={homeMode:'static',postsPageId:journal.id,postsPerPage:1}
  validate(site,extensions)
  let live=compile(site)
  assert.match(html(live,'/'),/Spaces that/)
  assert.match(html(live,'/journal'),/A second post/)
  assert.doesNotMatch(html(live,'/journal'),/Designing for light|Draft design under/)
  assert.match(html(live,'/journal'),/href="\/journal\/page\/2"/)
  assert.match(html(live,'/journal/page/2'),/Designing for light/)
  assert.equal(live.matches('Draft design under').length,0)
  assert.throws(()=>validate({...site,settings:{postsPageId:site.pages[0].id}},extensions),/public posts page/)
  assert.throws(()=>validate({...site,settings:{postsPerPage:0}},extensions),/page or feed size/)
  add(site,'posts-index','Recent work')
  site.settings={homeMode:'latest',postsPerPage:1}
  live=compile(site)
  assert.match(html(live,'/'),/Template marker Recent work/)
  assert.match(html(live,'/'),/href="\/page\/2"/)
  assert.doesNotMatch(html(live,'/'),/Spaces that/)
  assert.match(html(live,'/page/2'),/href="\/"[^>]*>← Previous/)
  assert.match(html(live,'/page/2'),/rel="canonical" href="https:\/\/studio.test\/page\/2"/)
  assert.match(html(live,'/journal'),/Draft design under/)
  assert.doesNotMatch(html(live,'/archive'),/Template marker Recent work/)
  site.settings={homeMode:'static'}
  assert.match(html(compile(site),'/'),/Spaces that/)
})

test('individual designs take precedence over post format layouts, then fall back to the post design',()=>{
  const site=starter()
  const post=site.pages.find(p=>p.type==='post')!
  const standard=newLayout(site,'single-post','Default article')
  const image=newLayout(site,'format-image','Photograph')
  const custom=newLayout(site,'custom','Field visit')
  site.templates=[standard,image,custom]
  assert.equal(layoutFor(site,post),standard)
  post.postFormat='image'
  assert.equal(layoutFor(site,post),image)
  post.layoutId=custom.id
  assert.equal(layoutFor(site,post),custom)
  custom.enabled=image.enabled=false
  assert.equal(layoutFor(site,post),standard)
  post.layoutId='standalone'
  assert.equal(layoutFor(site,post),undefined)
})
