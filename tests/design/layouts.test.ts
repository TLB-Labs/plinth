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
