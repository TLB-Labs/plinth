import type {TestContext} from 'node:test'
import type {Request,Send,Site,User,Extensions} from '../../server/types.ts'
import type {ServerPlugin,ServerAbility} from '../../server/extensions/server-extensions.ts'
import {errorStatus,message} from '../../server/input.ts'
import {port} from '../helpers/http.ts'
import {object,rows,required,text,array} from '../helpers/values.ts'
import {item as detail,items as listing,reply} from './reply.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createAccounts } from '../../server/admin/accounts.ts'
import { createMedia } from '../../server/media/media.ts'
import { createDiscussion } from '../../server/content/discussion.ts'
import { createContentStore } from '../../server/content/content-store.ts'
import { compilePublication } from '../../server/content/publication.ts'
import { block,id } from '../../public/blocks/model.ts'
import { validBlock } from '../../public/blocks/blocks.ts'
import { createREST } from '../../server/api/rest.ts'
import {createServerExtensions} from '../../server/extensions/server-extensions.ts'
import {abilityCatalog} from '../../server/api/abilities.ts'
import ReadingTime from '../../plugins/ReadingTime.ts'
import readingServer from '../../plugins/ReadingTime.server.ts'

const hash = (s:string)=>createHash('sha256').update(s).digest('hex')
const bearer = (role:string)=>({authorization:'Bearer test-'+role})
async function setup(t:TestContext,configured=true,modules?:Record<string,ServerPlugin>) {
  const dir = mkdtempSync(join(tmpdir(),'plinth-rest-'))
  const db = new DatabaseSync(':memory:')
  const accounts = createAccounts(db)
  if (configured) {
    for (const role of ['administrator','editor','author','contributor','subscriber']) {
      db.prepare('INSERT INTO accounts(id,name,email,password,role,owner) VALUES(?,?,?,?,?,?)')
        .run(role,'Display '+role,role+'@example.test','unused',role,Number(role==='administrator'))
      db.prepare('INSERT INTO application_passwords VALUES(?,?,?,?,?)')
        .run(role,role,'Test',hash('test-'+role),new Date().toISOString())
    }
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash('session-test'),'administrator',Date.now()+60000)
  }
  const extensions:Extensions = {plugins:{Quote:{}},themes:{Forma:''},validateBlock:validBlock}
  if(modules) {
    extensions.plugins.ReadingTime=ReadingTime
    extensions.hooks=createServerExtensions(db,modules,extensions.plugins)
  }
  const media = createMedia(db,dir)
  const store = createContentStore(db,accounts,extensions,site=>compilePublication(site,{...extensions,accounts,origin:'http://localhost'}))
  const discussion = createDiscussion(db,accounts,()=>store.published()?.site)
  const rest = createREST({db,store,accounts,extensions,media,discussion})
  const admin = required(accounts.byId('local'))
  const publish = (change?:(site:Site)=>void)=>{
    const data = store.state(admin)
    change?.(data.site)
    return store.save(admin,data,true)
  }
  const server = createServer(async(req,res)=>{
    const send:Send = (status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
    async function body(request:Request) {
      const chunks=[]
      for await(const chunk of request) chunks.push(chunk)
      return Buffer.concat(chunks)
    }
    try { await rest(Object.assign(req,{url:required(req.url),method:required(req.method)}),res,send,body) }
    catch(error) {send(errorStatus(error),{error:message(error)})}
  })
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{
    await new Promise<void>(resolve=>server.close(()=>resolve()))
    store.close()
    db.close()
    rmSync(dir,{recursive:true})
  })
  const origin='http://127.0.0.1:'+port(server)
  async function call(path:string,method='GET',data?:unknown,headers:Record<string,string>={}) {
    const response = await fetch(origin+'/api/v1'+path,{method,headers,
      body:Buffer.isBuffer(data)?new Uint8Array(data):JSON.stringify(data)})
    return reply(response.status,await response.json())
  }
  const edit = (path:string,role='administrator')=>call(path+(path.includes('?')?'&':'?')+'context=edit','GET',undefined,bearer(role))
  const write = (path:string,data:unknown,role='administrator',method='POST')=>call(path,method,data,bearer(role))
  return {db,store,publish,call,edit,write,origin}
}

test('public REST projects only released content and visible authors, never private navigation or editor data',async t=>{
  const {store,publish,call,edit} = await setup(t)
  assert.equal((await call('/posts')).total,0)
  assert.ok(array((await call('')).routes).includes('/api/v1/posts'))
  const passwordId = store.addProtection('unused')
  publish(site=>{
    const post = required(site.pages.find(p=>p.type==='post'))
    post.fields={secret:'internal field'}
    post.categories=['news']
    site.categories=[{slug:'news',name:'News'},{slug:'secret',name:'Internal category'}]
    site.settings=Object.assign({tagline:'Headline'},{secret:'internal setting'})
    post.children.push(block('paragraph',{text:'hidden text',hidden:true}))
    for (const [slug,flags] of Object.entries({draft:{draft:true},future:{publishAt:'2099-01-01'},pending:{pending:true},
      trash:{trashedAt:'2024-01-01'},private:{visibility:'private'},locked:{visibility:'password',passwordId}} as const)) {
      site.pages.push({id:id(),type:'post',title:'Secret '+slug,slug,authorId:'author',children:[],...flags})
    }
    site.pages[0].children.push(block('nav',{children:[block('link',{url:'/private',text:'Secret nav'})]}))
  })
  const posts = await call('/posts?per_page=1&category=news')
  assert.equal(posts.total,1)
  assert.equal((await call('/posts?per_page=101')).status,400)
  const {item} = await call('/posts/'+listing(posts)[0].id)
  assert.match(text(object(item).content),/natural light|grain of the timber/)
  assert.doesNotMatch(JSON.stringify(item),/internal field|hidden text|passwordId|children/)
  const home = listing(await call('/pages?slug='))[0]
  assert.doesNotMatch(JSON.stringify(await call('/pages/'+home.id)),/Secret nav|private/)
  assert.equal((await call('/search?q=secret')).total,0)
  assert.equal((await call('/search?q=timber')).total,1)
  assert.equal((await call('/categories')).total,1)
  assert.equal(detail(await call('/settings')).secret,undefined)
  assert.deepEqual((await call('/users')).items,[{id:'local',name:'Display administrator'}])
  assert.equal((await edit('/posts?status=all')).total,7)
  assert.equal((await call('/posts?context=view','GET',undefined,bearer('administrator'))).total,1)
})

test('REST edit requires configured authentication and origin checks for sessions and applications',async t=>{
  const {call,origin} = await setup(t)
  const session = {cookie:'plinth_administrator=session-test','x-plinth':'editor'}
  assert.equal((await call('/posts?context=edit')).status,401)
  assert.equal((await call('/posts?context=edit','GET',undefined,session)).status,200)
  assert.equal((await call('/posts?context=edit','GET',undefined,{...session,'sec-fetch-site':'cross-site'})).status,403)
  assert.equal((await call('/posts','POST',{version:0,title:'Draft'},session)).status,403)
  assert.equal((await call('/posts','POST',{version:0,title:'Draft'},{...session,origin})).status,201)
  assert.equal((await call('/posts','POST',{version:1,title:'Wrong'},{...bearer('administrator'),origin:'http://elsewhere.test'})).status,403)
  assert.equal((await call('/posts?context=edit','GET',undefined,bearer('subscriber'))).status,403)
  const local = await setup(t,false)
  assert.equal((await local.call('/posts?context=edit','GET',undefined,{'x-plinth':'editor'})).status,401)
  assert.equal((await local.call('/posts','POST',{version:0,title:'Draft'},{origin:local.origin,'x-plinth':'editor'})).status,401)
})

test('ownership, contributor review, version conflicts, revisions, individual publishing and Trash',async t=>{
  const {publish,call,edit,write} = await setup(t)
  publish()
  const saved = await write('/posts',{version:1,title:'Other draft',pending:true},'contributor')
  assert.equal(saved.status,201,saved.error)
  assert.equal((await write('/posts/'+detail(saved).id+'/publish',{version:2},'contributor')).status,403)
  assert.equal((await write('/pages',{version:2,title:'No'},'author')).status,403)
  assert.equal((await write('/posts',{version:2,title:'Other',authorId:'editor'},'author')).status,403)
  const created = await write('/posts',{version:2,title:'Remote article',content:'Starting text'},'author')
  assert.equal(created.status,201,created.error)
  const path='/posts/'+detail(created).id
  assert.equal((await edit(path,'contributor')).status,404)
  assert.equal((await write(path,{version:2,title:'Old version'},'author','PATCH')).status,409)
  const updated = await write(path,{version:3,content:'Final text',fields:{key:'value'},publish:true},'author','PATCH')
  assert.equal(updated.status,200,updated.error)
  assert.equal(detail(await call(path)).content,'Final text')
  assert.equal((await call('/posts/'+detail(saved).id)).status,404)
  assert.equal((await edit('/posts','author')).total,1)
  const revisions = await edit(path+'/revisions','author')
  assert.equal(revisions.total,1)
  assert.match(JSON.stringify(await edit(path+'/revisions/'+listing(revisions)[0].id,'author')),/Starting text/)
  assert.equal((await call(path+'/revisions')).status,401)
  assert.equal((await write(path,{version:4,publish:true},'author','DELETE')).status,200)
  assert.equal((await call(path)).status,404)
  assert.equal((await edit('/posts?status=trash','author')).total,1)
  assert.equal(detail(await write(path+'/restore',{version:5},'author')).draft,true)
  assert.equal((await write(path,{version:6,force:true},'editor','DELETE')).status,409)
  await write(path,{version:6},'editor','DELETE')
  assert.equal(detail(await write(path,{version:7,force:true},'editor','DELETE')).deleted,true)
  assert.equal((await edit(path)).status,404)
  assert.deepEqual(detail(await edit('/draft-copies')).copies,[])
})

test('taxonomy, custom type, settings, media and comment routes share Plinth permissions',async t=>{
  const {db,call,edit,write,publish} = await setup(t)
  assert.equal((await write('/tags',{version:0,name:'New'},'author')).status,403)
  assert.equal((await write('/tags',{version:0,name:'New'},'editor')).status,201)
  assert.equal(detail(await write('/tags/new',{version:1,name:'Updated'},'editor','PATCH')).name,'Updated')
  assert.equal((await write('/types',{version:2,name:'Work',slug:'work',fields:['year']})).status,201)
  assert.equal((await write('/settings',{version:3,tagline:'New tagline'},'editor','PATCH')).status,403)
  for(const weekStarts of [-1,7,'6',2.5]) assert.equal((await write('/settings',{version:3,weekStarts},'administrator','PATCH')).status,400)
  assert.equal(detail(await write('/settings',{version:3,tagline:'New tagline',weekStarts:0},'administrator','PATCH')).weekStarts,0)
  const created = await write('/content/work',{version:4,title:'Sample',tags:['new'],draft:false},'editor')
  assert.equal(created.status,201,created.error)
  assert.equal((await write('/tags/new',{version:5},'editor','DELETE')).status,409)
  const bytes = readFileSync(new URL('../../public/images/coast.webp',import.meta.url))
  const upload = await write('/media?name=photo.webp',bytes,'author')
  assert.equal(upload.status,201,upload.error)
  assert.equal((await call('/media/'+upload.id)).status,404)
  assert.equal((await edit('/media/'+upload.id,'author')).src,upload.src)
  assert.equal((await edit('/media/'+upload.id+'/usage','author')).status,403)
  assert.equal((await edit('/media?unused=1','author')).status,403)
  assert.ok(listing(await edit('/media?unused=1','editor')).some(item=>item.id===upload.id))
  let pageId=''
  publish(site=>{
    const post=required(site.pages.find(p=>p.type==='post'))
    post.featuredImage=text(upload.src)
    pageId=post.id
  })
  assert.equal(detail(await call('/media/'+upload.id)).src,upload.src)
  assert.ok(rows((await edit('/media/'+upload.id+'/usage','editor')).entries).some(row=>row.id===pageId))
  assert.equal((await call('/media/'+upload.id+'/usage')).status,404)
  assert.ok(!listing(await edit('/media?unused=1')).some(item=>item.id===upload.id))
  assert.equal((await call('/content/work')).total,1)
  assert.equal(detail(await call('/settings')).tagline,'New tagline')
  for (const state of ['approved','pending']) db.prepare('INSERT INTO comments(id,pageId,name,email,text,created,status) VALUES(?,?,?,?,?,?,?)')
    .run(state,pageId,'Visitor','private@example.test','Message','2025-01-01',state)
  const result=await call('/comments?pageId='+pageId)
  assert.equal(result.total,1)
  assert.doesNotMatch(JSON.stringify(result.items),/pending|private@example.test/)
})

test('search overrides and publisher identity stay in edit context until published',async t=>{
  const {call,edit,write,publish}=await setup(t)
  await publish()
  const {items,version}=await edit('/posts')
  const path='/posts/'+rows(items)[0].id
  const canonicalUrl='https://new.example/first-story'
  for(const invalid of [{canonicalUrl:'//no-host'},{noFollow:'false'},{focusPhrase:'x'.repeat(121)},{socialTitle:1},{socialDescription:false}]) {
    assert.equal((await write(path,{version,...invalid},'editor','PATCH')).status,400)
  }
  const result=await write(path,{version,canonicalUrl,noIndex:false,noFollow:true,focusPhrase:'first story',socialTitle:'Open the book'},'editor','PATCH')
  assert.equal(result.status,200,result.error)
  assert.equal(detail(await edit(path)).canonicalUrl,canonicalUrl)
  assert.equal(detail(await edit(path)).noFollow,true)
  assert.equal(detail(await edit(path)).focusPhrase,'first story')
  assert.equal(detail(await edit(path)).socialTitle,'Open the book')
  assert.equal(detail(await call(path)).canonicalUrl,undefined)
  const identity={version:result.version,publisherType:'Person',publisherName:'Alex Lake',shareImage:'/images/coast.webp',shareImageAlt:'Harbour'}
  assert.equal((await write('/settings',identity,'editor','PATCH')).status,403)
  assert.equal((await write('/settings',identity,'administrator','PATCH')).status,200)
  assert.equal(detail(await call('/settings')).publisherName,undefined)
  assert.equal(detail(await call('/settings')).shareImage,undefined)
  await publish()
  assert.equal(detail(await call('/settings')).publisherName,'Alex Lake')
  assert.equal(detail(await call('/settings')).shareImage,identity.shareImage)
  assert.equal(detail(await call('/settings')).shareImageAlt,'Harbour')
  assert.equal(detail(await call(path)).noFollow,undefined)
  assert.equal(detail(await call(path)).focusPhrase,undefined)
})

test('page creation and edits use the parent for generated slugs and the entry ID for changes',async t=>{
  const {publish,call,edit,write}=await setup(t)
  await publish()
  const parents=listing(await edit('/pages'))
  const projects=required(parents.find(p=>p.slug==='projects')),studio=required(parents.find(p=>p.slug==='studio'))
  const first=await write('/pages',{version:1,parentId:projects.id,title:'Team',publish:true})
  const second=await write('/pages',{version:2,parentId:studio.id,title:'Team',publish:true})
  assert.equal(second.status,201,second.error)
  assert.equal(detail(second).slug,'team')
  assert.deepEqual(listing(await call('/pages?slug=team')).map(p=>p.url).sort(),['/projects/team','/studio/team'])
  const path='/pages/'+detail(second).id
  const conflict=await write(path,{version:3,parentId:projects.id},'editor','PATCH')
  assert.equal(conflict.status,400)
  assert.match(conflict.error || '',/Team.*URL slug “team”/)
  assert.equal((await write(path,{version:3,parentId:'',publish:true},'editor','PATCH')).status,200)
  assert.equal(detail(await call(path)).url,'/team')
  assert.equal(detail(await edit(path)).parentId,'')
  assert.equal(detail(await call('/pages/'+detail(first).id)).url,'/projects/team')
  assert.equal((await write('/posts',{version:4,slug:'team',title:'Flat collision'})).status,400)
})

test('REST entry and permalink updates relink existing menus and content in the draft',async t=>{
  const {publish,edit,write}=await setup(t)
  await publish(site=>{
    site.menus=[{id:'main',name:'Main',items:[{id:'link',text:'Read',url:'/designing-for-light#intro'}]}]
    site.primaryMenu='main'
    site.pages[0].children.push(block('link',{text:'Read',url:'/designing-for-light?q=1'}))
  })
  const {items,version}=await edit('/posts')
  const [post]=rows(items)
  const renamed=await write('/posts/'+post.id,{version,slug:'光と影'},'editor','PATCH')
  assert.equal(renamed.status,200)
  const change=await write('/settings',{version:renamed.version,permalink:'/journal/:slug'},'administrator','PATCH')
  assert.equal(change.status,200)
  const home=listing(await edit('/pages?slug='))[0]
  assert.equal(required(rows(home.children).at(-1)).url,'/journal/光と影?q=1')
})

test('taxonomies use administrator schemas, editorial term management and public release filtering',async t=>{
  const {edit,write,call,publish}=await setup(t)
  const definition={version:0,name:'Genres',singular:'Genre',hierarchical:true}
  assert.equal((await write('/taxonomies',definition,'editor')).status,403)
  assert.equal((await write('/taxonomies',definition)).status,201)
  assert.equal((await write('/taxonomies/genre/terms',{name:'Fiction',version:1},'author')).status,403)
  assert.equal((await write('/taxonomies/genre/terms',{name:'Fiction',version:1},'editor')).status,201)
  assert.equal((await write('/taxonomies/genre/terms',{name:'Mystery',parent:'fiction',version:2},'editor')).status,201)
  assert.equal((await write('/taxonomies/genre/terms',{name:'Unpublished',version:3})).status,201)
  assert.equal((await edit('/taxonomies/genre/terms')).total,3)
  const {items,version}=await edit('/posts')
  const [post]=rows(items)
  assert.equal((await write('/posts/'+post.id,{version,terms:{genre:['mystery']}},'editor','PATCH')).status,200)
  assert.equal((await call('/taxonomies')).total,0)
  await publish()
  assert.equal(listing(await call('/taxonomies'))[0].name,'Genres')
  assert.equal((await call('/taxonomies/genre/terms')).total,2)
  assert.equal((await call('/taxonomies/genre/terms/unpublished')).status,404)
  const posts=await call('/posts?taxonomy=genre&term=fiction')
  assert.equal(posts.total,1)
  assert.deepEqual(listing(posts)[0].terms,{genre:['mystery']})
  assert.equal((await write('/taxonomies/genre/terms/mystery',{version:6},'administrator','DELETE')).status,409)
  assert.equal((await write('/taxonomies/genre/terms/unpublished',{version:6},'administrator','DELETE')).status,200)
})

test('writing preferences feed new posts, format filtering and archive publication while preserving existing posts',async t=>{
  const {write,call,publish,store}=await setup(t)
  const category=await write('/categories',{name:'Dispatches',version:0})
  assert.equal(category.status,201,category.error)
  const preferences=await write('/settings',{version:1,defaultCategory:'dispatches',defaultFormat:'aside'},'administrator','PATCH')
  assert.equal(preferences.status,200,preferences.error)
  assert.equal((await write('/settings',{version:2,defaultFormat:'expense'},'administrator','PATCH')).status,400)
  assert.equal((await write('/settings',{version:2,defaultCategory:'missing'},'administrator','PATCH')).status,400)
  assert.equal((await write('/categories/dispatches',{version:2},'editor','DELETE')).status,400)
  assert.equal((await write('/pages',{version:2,title:'Page',postFormat:'aside'})).status,400)
  const fresh=await write('/posts',{version:2,title:'Margins',draft:false},'author')
  assert.equal(fresh.status,201,fresh.error)
  assert.equal(detail(fresh).postFormat,'aside')
  assert.deepEqual(detail(fresh).categories,['dispatches'])
  publish(site=>{
    const page=required(site.pages.find(p=>p.postFormat==='aside'))
    page.children.push({id:'show-post-format',type:'post-format',link:true})
  })
  const aside=await call('/posts?format=aside')
  assert.deepEqual(listing(aside).map(p=>p.slug),['margins'])
  const standard=await call('/posts?format=standard')
  assert.equal(listing(standard)[0].postFormat,'standard')
  assert.equal(standard.total,1)
  assert.equal((await call('/posts?format=unknown')).status,400)
  const live=required(store.published())
  assert.match(required(live.files.get('/margins')).content.toString(),/href="\/archive\/format\/aside">Aside/)
  assert.match(required(live.files.get('/archive/format/aside')).content.toString(),/Margins/)
  assert.doesNotMatch(required(live.files.get('/archive/format/standard')).content.toString(),/Margins/)
})

test('design REST requires explicit confirmation before downgrading a plugin or theme',async t=>{
  const {edit,write}=await setup(t)
  let version=0
  for(const [resource,id] of [['plugins','Testimonial'],['themes','Tidal']]) {
    const pkg=detail(await edit('/catalog/'+id))
    const path='/'+resource+'/'+id
    const patch=(data:object)=>write(path,{version,...data},'administrator','PATCH')
    const unsupported=await write('/'+resource,{version,package:{...pkg,apiVersion:2}})
    assert.equal(unsupported.status,400)
    assert.match(unsupported.error||'',/apiVersion.*1/)
    assert.equal((await write('/'+resource,{version,package:{...pkg,apiVersion:1}})).status,201)
    version++
    assert.equal((await patch({package:{...pkg,version:'1.10.0'}})).status,200)
    version++
    const older={...pkg,version:'1.9.0'}
    const blocked=await patch({package:older})
    assert.equal(blocked.status,409)
    assert.match(blocked.error||'',/allowDowngrade/)
    assert.equal((await patch({package:older,allowDowngrade:false})).status,409)
    assert.equal((await patch({package:older,allowDowngrade:'true'})).status,400)
    assert.equal(detail(await edit(path)).version,'1.10.0')
    const accepted=await patch({package:older,allowDowngrade:true})
    assert.equal(detail(accepted).version,'1.9.0')
    assert.equal(accepted.version,++version)
  }
})

test('the authenticated design REST API installs, previews, publishes and restores a release without leaking a draft',async t=>{
  const {call,edit,write,store}=await setup(t)
  for(const name of ['plugins','catalog','themes','templates','patterns','menus','styles','releases','draft-copies','publish']) {
    assert.equal((await call('/'+name)).status,401,name)
    assert.equal((await edit('/'+name,'editor')).status,403,name)
  }
  assert.equal((await write('/publish',{version:0},'editor')).status,403)
  assert.equal(listing(await edit('/catalog?kind=plugin&search=testimonial')).length,1)
  const testimonial=detail(await edit('/catalog/Testimonial'))
  const initial=await write('/plugins',{package:testimonial,active:true,version:0})
  assert.equal(initial.status,201,initial.error)
  assert.equal(detail(initial).active,true)
  assert.equal((await write('/plugins',{package:testimonial,version:1})).status,409)
  assert.equal((await write('/plugins/Testimonial',{version:1},'administrator','DELETE')).status,409)
  assert.equal((await write('/plugins/Quote',{version:1},'administrator','DELETE')).status,409)
  const theme=detail(await edit('/catalog/Tidal'))
  const applied=await write('/themes',{package:theme,active:true,version:1})
  assert.equal(applied.status,201,applied.error)
  assert.equal(detail(applied).active,true)
  assert.equal((await write('/themes/Tidal',{version:1},'administrator','DELETE')).status,409)
  assert.equal((await write('/styles',{version:2,paper:'red;}'},'administrator','PATCH')).status,400)
  assert.equal((await write('/styles',{version:2,customCSS:'@import "https://example.org/styles.css";'},'administrator','PATCH')).status,400)
  const styles=await write('/styles',{version:2,paper:'#110055',customCSS:'.card { color: var(--accent) }'},'administrator','PATCH')
  assert.equal(detail(styles).customCSS,'.card { color: var(--accent) }')
  assert.equal(detail(styles).paper,'#110055')
  const review=async()=>detail(await edit('/publish')).review
  const initialReview=detail(await edit('/publish'))
  assert.equal(initialReview.version,3)
  assert.ok(array(initialReview.shared).includes('Styles'))
  assert.equal((await write('/publish',{version:3})).status,409)
  assert.equal((await write('/publish',{version:3,review:'invalid'})).status,409)
  assert.equal((await edit('/releases')).total,0)
  const published=await write('/publish',{version:3,review:initialReview.review})
  assert.equal(published.version,4,published.error)
  const html=()=>required(required(store.published()).files.get('/')).content.toString()
  assert.match(html(),/--paper:#110055/)
  assert.equal((await edit('/releases')).total,1)
  const v2=await write('/plugins/Testimonial',{version:4,package:{...testimonial,version:'2.0.0'},active:false},'administrator','PATCH')
  assert.equal(detail(v2).version,'2.0.0')
  assert.equal(detail(v2).active,false)
  assert.equal((await write('/plugins/Testimonial',{version:5},'administrator','DELETE')).status,200)
  assert.equal(detail(await write('/styles',{version:6,paper:null},'administrator','PATCH')).paper,undefined)
  assert.equal((await write('/publish',{version:7,review:initialReview.review})).status,409)
  assert.equal((await write('/publish',{version:7,review:await review()})).version,8)
  assert.doesNotMatch(html(),/--paper:#110055/)
  assert.equal(object(detail(await edit('/releases/1')).styles).paper,'#110055')
  const logs:string[]=[]
  t.mock.method(console,'error',(line:string)=>logs.push(line))
  const originalStyles=detail(await edit('/styles'))
  const before=detail(await edit('/releases/1/restore'))
  assert.ok(array(object(before.impact).shared).includes('Styles'))
  const restore=await write('/releases/1/restore',{version:8,review:before.review})
  assert.equal(detail(restore).copyId,1)
  assert.equal(restore.version,9,restore.error)
  assert.equal((await write('/releases/1/restore',{version:8})).status,409)
  const events=logs.map(line=>JSON.parse(line)).filter(row=>row.operation==='REST release restore')
  assert.deepEqual(events.map(row=>[row.actorId,row.outcome]),[['administrator','saved'],['administrator','failed']])
  assert.doesNotMatch(logs.join(' '),/Testimonial|@example|#110055/)
  assert.doesNotMatch(html(),/--paper:#110055/)
  assert.equal(detail(await edit('/plugins/Testimonial')).version,'1.0.0')
  assert.equal(detail(await edit('/styles')).paper,'#110055')
  assert.equal((await write('/publish',{version:9,review:await review()})).status,200)
  assert.match(html(),/--paper:#110055/)
  const copies=detail(await edit('/draft-copies'))
  assert.equal(copies.before,null)
  assert.equal(object(array(copies.copies)[0]).source,'release')
  assert.equal((await edit('/draft-copies?before=bad')).status,400)
  const path='/draft-copies/1/restore'
  assert.equal((await call(path)).status,401)
  assert.equal((await edit(path,'editor')).status,403)
  const copy=detail(await edit(path))
  assert.deepEqual(object(copy.site).styles,originalStyles)
  const approval={version:10,review:copy.review}
  assert.equal((await write(path,approval,'editor')).status,403)
  assert.equal((await write(path,{version:10})).status,409)
  const recovered=await write(path,approval)
  assert.equal(recovered.version,11,recovered.error)
  assert.equal(detail(recovered).copyId,2)
  assert.deepEqual(detail(await edit('/styles')),originalStyles)
  assert.equal((await write(path,approval)).status,409)
  assert.match(html(),/--paper:#110055/)
  assert.equal((await edit('/releases')).total,3)
  assert.equal(object(array(detail(await edit('/draft-copies')).copies)[0]).source,'recovery')
  assert.doesNotMatch(logs.join(' '),/Testimonial|@example|#110055/)
})

test('template, pattern and navigation CRUD enforce valid block trees, update replicas and keep revision history',async t=>{
  const {edit,write,store}=await setup(t)
  const patch=(path:string,changes:unknown)=>write(path,changes,'administrator','PATCH')
  const remove=(path:string,version:number)=>write(path,{version},'administrator','DELETE')
  const template=await write('/templates',{title:'Story',slug:'single-post',version:0})
  assert.equal(template.status,201,template.error)
  const path='/templates/'+detail(template).id
  assert.equal(rows(detail(template).children)[1].type,'post-content')
  assert.equal((await write('/templates',{title:'Other',slug:'single-post',version:1})).status,400)
  assert.equal((await patch(path,{version:1,children:[{type:'script'}]})).status,400)
  assert.equal(detail(await patch(path,{version:1,title:'New story'})).title,'New story')
  const revision=listing(await edit(path+'/revisions'))[0]
  assert.equal(detail(await edit(path+'/revisions/'+revision.id)).title,'Story')
  const menu=await write('/menus',{version:2,name:'Main',primary:true,items:[{text:'Journal',url:'/journal'}]})
  assert.equal(detail(menu).primary,true,menu.error)
  assert.ok(rows(detail(menu).items)[0].id)
  assert.equal((await patch('/menus/'+detail(menu).id,{version:3,items:[{text:'Bad',url:'javascript:alert(1)'}]})).status,400)
  const pattern=await write('/patterns',{version:3,name:'Intro',kind:'synced',children:[{type:'paragraph',text:'Original'}]})
  assert.equal(pattern.status,201,pattern.error)
  const original=rows(detail(pattern).children)[0]
  const page=listing(await edit('/pages?slug=projects'))[0]
  const children=rows(page.children)
  const nav=required(rows(children[0].children).find(b=>b.type==='nav'))
  nav.menuId=detail(menu).id
  children.push({...original,id:'linked-copy',syncId:detail(pattern).id})
  const pagePath='/pages/'+page.id
  assert.equal((await patch(pagePath,{version:4,children:page.children})).status,200)
  const syncPath='/patterns/'+detail(pattern).id
  const changed=await patch(syncPath,{version:5,children:[{...original,text:'New intro'}]})
  assert.equal(changed.status,200,changed.error)
  assert.equal(required(rows(detail(await edit(pagePath)).children).at(-1)).text,'New intro')
  assert.equal((await remove(syncPath,6)).status,200)
  assert.equal((await remove('/menus/'+detail(menu).id,7)).status,200)
  const preserved=detail(await edit(pagePath))
  assert.equal(required(rows(preserved.children).at(-1)).syncId,undefined)
  assert.equal(required(rows(preserved.children).at(-1)).text,'New intro')
  assert.equal(required(rows(rows(preserved.children)[0].children).find(b=>b.type==='nav')).menuId,'local')
  assert.equal((await remove(path,8)).status,200)
  assert.equal((await edit(path)).status,404)
  assert.equal(store.published(),null)
})

test('REST builder discovery and dynamic server rendering are authenticated, validated and read only',async t=>{
  const {call,write,edit}=await setup(t)
  const routes=array((await call('')).routes)
  for(const route of ['block-types','statuses','block-renderer','menus','publish']) assert.ok(routes.includes('/api/v1/'+route))
  assert.equal(detail(await edit('/statuses/ready','contributor')).canPublish,false)
  assert.equal(detail(await edit('/statuses/ready','author')).canPublish,true)
  assert.equal((await call('/block-types')).status,401)
  const types=await edit('/block-types?per_page=100','author')
  assert.ok(listing(types).length>50,types.error)
  assert.ok(listing(types).every(t=>object(t.example).id && object(t.example).type))
  const entry=listing(await edit('/pages?slug=projects'))[0]
  const render=(block:unknown,role='editor')=>write('/block-renderer',{version:0,pageId:entry.id,block},role)
  const result=await render({type:'section',children:[{type:'post-title'},{type:'paragraph',text:'<Unsafe>'}]})
  assert.equal(result.status,200,result.error)
  assert.match(text(detail(result).html),/Projects/)
  assert.match(text(detail(result).html),/&lt;Unsafe&gt;/)
  assert.doesNotMatch(text(detail(result).html),/Forma|<Unsafe>/)
  assert.equal((await render({type:'paragraph'},'author')).status,403)
  assert.equal((await render({type:'file',src:'external'})).status,400)
  assert.equal((await render({type:'section',children:{}})).status,400)
  assert.equal((await render({type:'script'})).status,400)
  assert.equal((await edit('/posts')).version,0)
})

test('REST media includes only released video posters and text tracks that are in use',async t=>{
  const {call,write,publish}=await setup(t)
  const bytes=readFileSync(new URL('../../public/images/coast.webp',import.meta.url))
  const poster=await write('/media?name=poster.webp',bytes,'author')
  const cues=Buffer.from('WEBVTT\n\n00:00.000 --> 00:01.000\nSpeech')
  const track=await write('/media?name=english.vtt',cues,'author')
  const unused=await write('/media?name=unused.vtt',cues,'author')
  assert.equal(track.status,201)
  assert.equal((await call('/media/'+track.id)).status,404)
  const video=(src:unknown)=>block('video',{source:'/uploads/movie.webm',poster:text(poster.src),
    tracks:[{src:text(src),kind:'captions',language:'en',label:'English'}]})
  publish(site=>required(site.pages[0].children[0].children).push(video(track.src),{...video(unused.src),hidden:true}))
  assert.equal(detail(await call('/media/'+poster.id)).src,poster.src)
  assert.deepEqual(listing(await call('/media?kind=track')).map(i=>i.src),[track.src])
  assert.equal((await call('/media/'+unused.id)).status,404)
})

test('ability registration rejects reserved paths, ambiguous schemas and unrecognized permissions',()=>{
  const sample=required(readingServer.abilities)['estimate-time']
  const register=(overrides={},namespace='Example',key='test-action')=>abilityCatalog({
    abilities:[{namespace,key,ability:{...sample,...overrides}}]
  })
  assert.doesNotThrow(()=>register())
  for(const namespace of ['core','categories','Demo/run','']) {
    assert.throws(()=>register({},namespace),/ability namespace/)
  }
  for(const key of ['','other/test','Test','two words']) {
    assert.throws(()=>register({},'Example',key),/Invalid ability definition/)
  }
  for(const overrides of [{permission:'public'},{permission:'account'},{category:'other'},{readOnly:1},{handle:'run'},
    {inputSchema:{type:'object'}},{outputSchema:{type:'array'}}]) {
    assert.throws(()=>register(overrides),/Invalid ability definition/)
  }
  assert.throws(()=>register({inputSchema:{...sample.inputSchema,misspelledKeyword:true}}),/strict mode/)
  assert.throws(()=>register({outputSchema:{...sample.outputSchema,$async:true}}),/synchronous schemas/)
})

test('abilities expose only authorized schemas, categories and self information',async t=>{
  const {call,edit,write}=await setup(t)
  assert.ok(array((await call('')).routes).includes('/api/v1/abilities'))
  assert.equal((await call('/abilities')).status,401)
  assert.equal((await call('/abilities/categories')).status,401)
  const as=(role:string)=>(path:string)=>call('/abilities'+path,'GET',undefined,bearer(role))
  const me=as('subscriber')
  assert.deepEqual(listing(await me('')).map(a=>a.name),['core/get-user-info'])
  assert.deepEqual(listing(await me('/categories')).map(a=>a.slug),['user'])
  assert.equal((await me('/categories/site')).status,404)
  assert.equal((await me('/core/get-site-info/run')).status,404)
  assert.deepEqual(detail(await me('/core/get-user-info/run')),{id:'subscriber',name:'Display subscriber',role:'subscriber'})
  assert.equal((await edit('/abilities/core/get-designs','editor')).status,404)
  assert.deepEqual(detail(await edit('/abilities/core/get-designs/run')),{version:0,templates:[],patterns:[]})
  assert.equal(detail(await edit('/abilities/categories/design')).slug,'design')
  const content=await edit('/abilities?category=content&per_page=2&page=2')
  assert.equal(content.total,3)
  assert.equal(listing(content)[0].name,'core/create-draft')
  assert.equal(listing(content)[0].method,'POST')
  assert.equal(object(listing(content)[0].inputSchema).additionalProperties,false)
  assert.ok(!('handle' in listing(content)[0]))
  assert.equal((await write('/abilities/core/get-user-info/run',{input:{}})).status,405)
  assert.equal((await as('editor')('/core/create-draft/run')).status,405)
  for(const route of ['/core/get-user-info/extra','/core/get-user-info/run/extra','/categories/site/extra','/constructor/toString']) {
    assert.equal((await as('administrator')(route)).status,404)
  }
  for(const input of ['null','[]','{"limit":"3"}','{"limit":200}','{"unexpected":1}','{"__proto__":{}}','{"bad"']) {
    assert.equal((await as('author')('/core/find-entries/run?input='+encodeURIComponent(input))).status,400)
  }
  assert.equal((await as('author')('/core/get-user-info/run?input={}&input={}')).status,400)
})

test('draft abilities enforce role ownership, version checks and never publish',async t=>{
  const {call,edit,write,store}=await setup(t)
  const run='/abilities/core/create-draft/run'
  const input={version:0,title:'Season opening',content:'The studio opens on Friday.'}
  const draft=(role:string,patch={})=>write(run,{input:{...input,...patch}},role)
  assert.equal((await draft('subscriber')).status,404)
  assert.equal((await draft('author',{type:'page'})).status,403)
  for(const bad of [{version:'0'},{publish:true},{authorId:'editor'},{title:'   '},{title:3},{content:null}]) {
    assert.equal((await draft('editor',bad)).status,400)
  }
  assert.equal((await write(run,input)).status,400)
  const result=await draft('contributor')
  assert.equal(result.status,200,result.error)
  assert.equal(detail(result).status,'Draft')
  assert.equal(detail(result).version,1)
  const {id}=detail(result)
  const find='/abilities/core/find-entries/run?input='+encodeURIComponent(JSON.stringify({type:'post',query:'opening'}))
  assert.equal(rows(detail(await edit(find,'author')).entries).length,0)
  assert.deepEqual(rows(detail(await edit(find,'editor')).entries).map(e=>e.id),[id])
  const get='/abilities/core/get-entry/run?input='+encodeURIComponent(JSON.stringify({id}))
  assert.equal((await edit(get,'author')).status,404)
  assert.match(text(detail(await edit(get,'contributor')).content),/opens on Friday/)
  assert.equal(detail(await edit('/posts/'+id)).authorId,'contributor')
  assert.equal((await draft('administrator')).status,409)
  assert.equal(detail(await draft('editor',{type:'page',version:1})).version,2)
  assert.equal((await call('/posts/'+id)).status,404)
  assert.ok(!store.published())
})

test('native plugin abilities use published activation and settings, never draft or private entries',async t=>{
  const schema={type:'object',properties:{},additionalProperties:false}
  const field:ServerAbility={showInRest:true,readOnly:true,label:'Check posts',category:'content',permission:'write',description:'Count public posts.',
    inputSchema:schema,outputSchema:{...schema,properties:{count:{type:'integer'}},required:['count']},
    handle({entries,setOption}){ assert.equal(setOption,undefined);return {count:entries().length} }}
  const local={abilities:{count:field,internal:{...field,showInRest:false}}}
  const {edit,publish,store}=await setup(t,true,{ReadingTime:readingServer,Quote:local})
  const path='/abilities/ReadingTime/estimate-time/run?input='+encodeURIComponent(JSON.stringify({text:'a '.repeat(170)}))
  assert.equal((await edit(path)).status,404)
  await publish(site=>{site.plugins.push('ReadingTime');site.pluginSettings={ReadingTime:{speed:'100'}}})
  assert.equal(detail(await edit(path)).minutes,2)
  assert.equal(detail(await edit('/abilities/Quote/count/run')).count,1)
  assert.equal((await edit('/abilities/Quote/internal')).status,404)
  const admin:User={id:'administrator',name:'Admin',role:'administrator'}
  const draft=store.state(admin)
  required(draft.site.pluginSettings).ReadingTime.speed='400'
  required(draft.site.pages.at(-1)).visibility='private'
  await store.save(admin,draft)
  assert.equal(detail(await edit(path)).minutes,2)
  assert.equal(detail(await edit('/abilities/Quote/count/run')).count,1)
  await publish()
  assert.equal(detail(await edit(path)).minutes,1)
  assert.equal(detail(await edit('/abilities/Quote/count/run')).count,0)
  await publish(site=>site.plugins=[])
  assert.equal((await edit(path)).status,404)
  assert.equal((await edit('/abilities/Quote/count/run')).status,404)
})

test('ability writes commit together only after output validation and a final authorization check',async t=>{
  let revoke:()=>unknown
  const schema={type:'object',properties:{mode:{type:'string'}},required:['mode'],additionalProperties:false}
  const change:ServerAbility={showInRest:true,readOnly:false,label:'Store a note',description:'Save an option.',category:'plugins',permission:'admin',
    inputSchema:schema,outputSchema:schema,
    async handle({input:payload,getOption,setOption}) {
      assert.ok(setOption)
      const input=object(payload)
      setOption('value',input.mode)
      if(input.mode==='bad') return {unexpected:'no'}
      if(input.mode==='large') setOption('too-large','x'.repeat(300000))
      if(input.mode==='expired') await revoke()
      return {mode:getOption('value')}
    }}
  const {db,publish,write,edit}=await setup(t,true,{Quote:{abilities:{change}}})
  await publish()
  const path='/abilities/Quote/change/run'
  const run=(mode:string,role='administrator')=>write(path,{input:{mode}},role)
  const value=():unknown=>JSON.parse(text(required(db.prepare("SELECT value FROM plugin_options WHERE plugin='Quote' AND key='value'").get()).value))
  assert.equal((await edit('/abilities/Quote/change','editor')).status,404)
  assert.equal((await run('denied','editor')).status,404)
  assert.equal(detail(await run('saved')).mode,'saved')
  assert.equal(value(),'saved')
  assert.equal((await run('bad')).status,500)
  assert.equal(value(),'saved')
  assert.equal((await run('large')).status,413)
  assert.equal(value(),'saved')
  revoke=()=>publish(site=>site.plugins=[])
  assert.equal((await run('expired')).status,409)
  assert.equal(value(),'saved')
  await publish(site=>site.plugins.push('Quote'))
  revoke=()=>db.exec("DELETE FROM application_passwords WHERE id='administrator'")
  assert.equal((await run('expired')).status,401)
  assert.equal(value(),'saved')
})


const letter=(id='first',text='From the beach.\r\n\r\nSee you tomorrow.',headers='')=>Buffer.from(
  'From: Contributor <contributor@example.test>\r\nSubject: =?UTF-8?B?Q2Fmw6kgYXQgc3Vuc2V0?=\r\nMessage-ID: <'+id+'@local.test>\r\n'+headers+
  'MIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n'+text)
const delivery=(call:Awaited<ReturnType<typeof setup>>['call'],raw:Buffer,role='contributor',extra={})=>call('/mail','POST',raw,{...bearer(role),'Content-Type':'message/rfc822',...extra})

test('email intake requires a live opt-in and creates just one private review draft even on repeat delivery',async t=>{
  const {call,edit,db,publish,store}=await setup(t)
  const message=letter()
  assert.equal((await delivery(call,message)).status,404)
  const admin:User={id:'administrator',name:'Admin',role:'administrator'}
  const initial=store.state(admin)
  initial.site.settings={...initial.site.settings,postByEmail:true,defaultFormat:'aside',defaultCategory:'travel'}
  initial.site.categories=[{name:'Travel',slug:'travel'}]
  required(initial.site.pages.at(-1)).slug='cafe-at-sunset'
  store.save(admin,initial)
  assert.equal((await delivery(call,message)).status,404)
  publish()
  assert.equal((await call('/mail')).status,405)
  assert.equal((await call('/mail','POST',message,bearer('contributor'))).status,415)
  assert.equal((await delivery(call,message,'subscriber')).status,403)
  assert.equal((await delivery(call,message,'author')).status,403)
  assert.equal((await delivery(call,message,'contributor',{origin:'https://example.test'})).status,403)
  const results=await Promise.all([delivery(call,message),delivery(call,message)])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,201],JSON.stringify(results))
  const created=required(results.find(r=>r.status===201))
  assert.equal(created.pending,true)
  assert.equal(created.omittedAttachments,0)
  const draft=await edit('/posts/'+created.id,'contributor')
  assert.equal(detail(draft).title,'Café at sunset')
  assert.equal(detail(draft).slug,'cafe-at-sunset-2')
  assert.equal(detail(draft).authorId,'contributor')
  assert.ok(detail(draft).pending && detail(draft).draft)
  assert.deepEqual(detail(draft).categories,['travel'])
  assert.equal(detail(draft).postFormat,'aside')
  const body=rows(required(rows(detail(draft).children).find(b=>!b.kind)).children)
  assert.deepEqual(body.filter(b=>b.type==='paragraph').map(b=>b.text),['From the beach.','See you tomorrow.'])
  assert.equal((await call('/posts/'+created.id)).status,404)
  assert.equal((await edit('/posts/'+created.id,'author')).status,404)
  assert.equal((await delivery(call,letter('first','Changed body'))).status,409)
  assert.equal((await delivery(call,Buffer.concat([Buffer.from('Received: new route\r\n'),message]))).duplicate,true)
  assert.equal(required(db.prepare('SELECT count(*) AS n FROM inbound_messages').get()).n,1)
  assert.equal(store.state(admin).version,3)
  publish()
  assert.equal((await call('/posts/'+created.id)).status,404)
  db.exec("DELETE FROM application_passwords WHERE userId='contributor'")
  assert.equal((await delivery(call,message)).status,401)
})

test('mail parsing prefers plain text and handles HTML or files without storing markup or creating public attachments',async t=>{
  const {call,publish,edit,db}=await setup(t)
  publish(site=>site.settings={postByEmail:true})
  const total=()=>required(db.prepare('SELECT count(*) AS n FROM media').get()).n
  const before=total()
  const raw=Buffer.from(['From: contributor@example.test','Subject: Photo report','Message-ID: <mixed@local.test>',
    'Content-Type: multipart/mixed; boundary=m','',
    '--m','Content-Type: multipart/alternative; boundary=a','',
    '--a','Content-Type: text/plain; charset=utf-8','Content-Transfer-Encoding: quoted-printable','','Caf=C3=A9 in Paris.',
    '--a','Content-Type: text/html','','<script>secret()</script><b>Wrong alternative</b>','--a--',
    '--m','Content-Type: image/jpeg','Content-Disposition: attachment; filename="private.jpg"',
    'Content-Transfer-Encoding: base64','','cHJpdmF0ZQ==','--m--',''].join('\r\n'))
  const result=await delivery(call,raw)
  assert.equal(result.status,201,result.error)
  assert.equal(result.omittedAttachments,1)
  const draft=detail(await edit('/posts/'+result.id))
  assert.match(JSON.stringify(draft),/Café in Paris/)
  assert.doesNotMatch(JSON.stringify(draft),/secret|Wrong alternative|private|example.test/)
  assert.equal(total(),before)
  const html=Buffer.from(letter('html','<p>View &amp; sea</p><script>stop()</script><img src="https://example.test/pixel">').toString().replace('text/plain','text/html'))
  const item=await delivery(call,html)
  const clean=JSON.stringify(detail(await edit('/posts/'+item.id)))
  assert.match(clean,/View & sea/)
  assert.doesNotMatch(clean,/stop\(\)|example.test|<img/)
})

test('mail intake rejects ambiguous, oversized, automated and threaded messages',async t=>{
  const {call,publish,db}=await setup(t)
  publish(site=>site.settings={postByEmail:true})
  for(const header of ['From: someone@example.test','Subject: Duplicate','Message-ID: <other@local.test>',
    'List-ID: group.test','Auto-Submitted: auto-replied','In-Reply-To: <id@local.test>']) {
    const response=await delivery(call,letter('bad','Hello',header+'\r\n'))
    assert.equal(response.status,400,header)
  }
  const multiple=Buffer.from(letter().toString().replace('contributor@example.test>','contributor@example.test>, other@example.test'))
  assert.equal((await delivery(call,multiple)).status,403)
  assert.equal((await delivery(call,letter('empty','   '))).status,400)
  assert.equal((await delivery(call,Buffer.alloc(2*1024*1024+1))).status,413)
  assert.equal((await delivery(call,letter('long','y'.repeat(250001)))).status,413)
  assert.equal((await delivery(call,letter('headers','Hello','X-Comment: '+'a'.repeat(65536)+'\r\n'))).status,400)
  assert.equal(db.prepare('SELECT 1 FROM inbound_messages').get(),undefined)
})

test('the mail delivery command reads a raw message from stdin without logging the content or credential',async t=>{
  const {origin,publish}=await setup(t)
  publish(site=>site.settings={postByEmail:true})
  const run=(url:string,secret='test-contributor')=>new Promise<{code:number|null;log:string}>((resolve,reject)=>{
    const child=spawn(process.execPath,['scripts/mail-delivery.ts'],{env:{PLINTH_APP_PASSWORD:secret,PLINTH_ORIGIN:url}})
    let log=''
    child.stdout.on('data',chunk=>log+=chunk)
    child.stderr.on('data',chunk=>log+=chunk)
    child.on('error',reject)
    child.on('close',code=>resolve({code,log}))
    child.stdin.end(letter())
  })
  const first=await run(origin)
  assert.equal(first.code,0,first.log)
  assert.match(first.log,/review/)
  assert.match((await run(origin)).log,/Already delivered/)
  const failure=await run(origin,'some-other-credential')
  assert.equal(failure.code,65)
  assert.equal((await run('http://example.test')).code,78)
  assert.doesNotMatch(first.log+failure.log,/test-contributor|some-other-credential|beach|Contributor/)
})
