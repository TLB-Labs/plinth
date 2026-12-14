import type {TestContext} from 'node:test'
import type {User,Site,Send,Pattern,MenuItem,Block} from '../../server/types.ts'
import type {ImportReport,ExportReport,Options} from '../../types/transfer.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { createServer } from 'node:http'
import { createContentStore } from '../../server/content/content-store.ts'
import { validBlock } from '../../public/blocks/blocks.ts'
import { createTransfer } from '../../server/transfer/transfer.ts'
import { htmlBlocks } from '../../server/transfer/html-blocks.ts'
import { createDiscussion } from '../../server/content/discussion.ts'
import { matchOriginals } from '../../public/admin/transfer.ts'

const wxr = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:wp="http://wordpress.org/export/1.2/" xmlns:content="http://purl.org/rss/1.0/modules/content/"
 xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:excerpt="http://wordpress.org/export/1.2/excerpt/">
<channel><wp:wxr_version>1.2</wp:wxr_version><wp:base_blog_url>https://old.test</wp:base_blog_url>
<wp:author><wp:author_login>joy</wp:author_login><wp:author_display_name>Joy &amp; Sam</wp:author_display_name></wp:author>
<item><title><![CDATA[A <title>]]></title><wp:post_id>123</wp:post_id>
<wp:post_type>post</wp:post_type><wp:post_name>first-story</wp:post_name><wp:status>publish</wp:status>
<wp:post_date_gmt>2020-03-02 04:05:06</wp:post_date_gmt><wp:is_sticky>1</wp:is_sticky>
<dc:creator>joy</dc:creator><category domain="category" nicename="news">News</category>
<category domain="post_tag" nicename="reviews">Reviews</category>
<excerpt:encoded><![CDATA[<b>A short excerpt</b>]]></excerpt:encoded>
<content:encoded><![CDATA[<!-- wp:paragraph --><p>Hello <strong><em>world</em></strong>, <a href="https://example.org/">link</a>.</p>
<h2>Second</h2><ul><li>One</li><li>Two</li></ul><p><a href="javascript:alert(1)">Harmless</a></p>
<script>alert(1)</script><img src="https://example.org/photo.jpg" alt="Photo">]]></content:encoded>
<wp:postmeta><wp:meta_key>ignored</wp:meta_key><wp:meta_value>ignored</wp:meta_value></wp:postmeta></item>
<item><title>Parent</title><wp:post_type>page</wp:post_type><wp:post_id>1</wp:post_id><wp:status>private</wp:status></item>
<item><title>Child</title><wp:post_type>page</wp:post_type><wp:post_parent>1</wp:post_parent><wp:post_id>2</wp:post_id><wp:status>draft</wp:status></item>
<item><title>Secret</title><wp:post_id>3</wp:post_id><wp:post_type>post</wp:post_type><wp:status>publish</wp:status><wp:post_password>plaintext</wp:post_password></item>
<item><wp:post_type>attachment</wp:post_type></item>
</channel></rss>`

type Target=Awaited<ReturnType<typeof setup>>
type Preview=ImportReport & {token:string}
type PatternResult={pattern:Pattern,report:Pick<ImportReport,'matched'|'unmatched'|'unsupportedBlocks'>,error?:string}
type WPPatternResult=Omit<PatternResult,'pattern'> & {pattern:{title:string,content:string,__file:'wp_block',syncStatus:string}}
async function setup(t:TestContext,starter:'blank'|'studio'='blank') {
  const db = new DatabaseSync(':memory:')
  const user:User = {id:'local',role:'administrator',name:'Owner'}
  const users:User[]=[user,{id:'jules',name:'Jules',role:'author'}]
  const accounts = {byId:(id?:string)=>{
    const person=users.find(u=>u.id===id)
    return person?{...person,email:'',avatar:'',bio:'',url:''}:null
  },listAuthors:()=>users}
  const extensions = {plugins:{Quote:{}},themes:{Forma:''},validateBlock:validBlock}
  const store = createContentStore(db,accounts,extensions,site=>({site}),{starter})
  createDiscussion(db,{},()=>store.published()?.site)
  db.exec('CREATE TABLE media(src TEXT PRIMARY KEY,name TEXT,kind TEXT,trashed INTEGER,starter INTEGER)')
  const transfer = createTransfer(store,accounts,extensions,db)
  const server = createServer(async (req,res)=>{
    const send:Send = (status,data,mime='application/json')=>{
      res.writeHead(status,{'Content-Type':mime})
      res.end(mime==='application/json'?JSON.stringify(data):data)
    }
    const {url,method}=req
    assert.ok(url && method)
    const role=req.headers.role || user.role
    assert.ok(role==='editor' || role==='author' || role==='administrator')
    try { await transfer(Object.assign(req,{url,method}),res,send,{...user,role}) }
    catch(error) { send(error instanceof Error && 'status' in error && typeof error.status==='number'?error.status:500,{error:error instanceof Error?error.message:String(error)}) }
  })
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(async()=>{
    await new Promise<void>(resolve=>server.close(()=>resolve()))
    store.close()
    db.close()
  })
  const address=server.address()
  assert.ok(address && typeof address==='object')
  const call = (path:string,body?:BodyInit|null,headers:Record<string,string>={})=>fetch('http://127.0.0.1:'+address.port+'/api/transfer/'+path,
    {method:body?'POST':'GET',body,headers})
  const preview = async (body:string,mode='merge',options:Options={}):Promise<Preview>=>(await call('preview?mode='+mode,body,{'x-transfer-options':JSON.stringify(options)})).json()
  const apply = (body:string,token:string,mode='merge',options:Options={})=>call('import?mode='+mode,body,{'X-Transfer-Preview':token,'X-Transfer-Confirm':mode,'x-transfer-options':JSON.stringify(options)})
  return {call,preview,apply,state:()=>store.state(user),save:(site:Site)=>store.save(user,{site,version:store.state(user).version},false),publish:()=>store.save(user,store.state(user),true),db,users}
}

test('WXR preview, editable text ranges, attribution, taxonomy, hierarchy, privacy and repeat merge',async t=>{
  const {preview,apply,state,call} = await setup(t)
  const before = state()
  const result = await preview(wxr)
  assert.equal(result.added,4,result.error)
  assert.equal(result.skipped,0)
  assert.equal(result.unsupported,1)
  assert.equal(result.protected,1)
  assert.deepEqual(state(),before)
  assert.equal((await apply(wxr,result.token)).status,200)
  const {site,version,hasRelease} = state()
  assert.equal(version,1)
  assert.equal(hasRelease,false)
  assert.deepEqual(site.pages.slice(0,before.site.pages.length),before.site.pages)
  const [post,parent,child,secret] = site.pages.slice(-4)
  assert.equal(post.fields?.wordpress_author,'Joy & Sam')
  assert.equal(post.publishedAt,'2020-03-02T04:05:06.000Z')
  assert.equal(post.excerpt,'A short excerpt')
  assert.equal(post.sticky,true)
  assert.deepEqual(site.categories,[{slug:'news',name:'News'}])
  assert.deepEqual(post.tags,['reviews'])
  assert.equal(parent.visibility,'private')
  assert.equal(child.parentId,parent.id)
  assert.equal(child.draft,true)
  assert.equal(secret.draft,true)
  assert.equal(secret.visibility,'private')
  assert.doesNotMatch(JSON.stringify(site),/javascript:|alert\(1\)|plaintext|<script>/)
  const blocks = post.children[0].children
  assert.ok(blocks)
  const paragraph = blocks.find(b=>b.type==='paragraph')
  assert.ok(paragraph?.marks)
  assert.equal(paragraph.text,'Hello world, link.')
  assert.deepEqual(paragraph.marks.map(m=>[m.type,m.start,m.end]),[['italic',6,11],['bold',6,11],['link',13,17]])
  assert.equal(blocks.find(b=>b.type==='list')?.text,'One\nTwo')
  assert.equal(blocks.find(b=>b.type==='link')?.url,'https://example.org/photo.jpg')
  const repeat=await preview(wxr)
  assert.equal(repeat.added,0)
  assert.equal(repeat.skipped,4)
  const xml = await (await call('wxr')).text()
  assert.match(xml,/wp:wxr_version>1.2/)
  assert.match(xml,/Joy &amp; Sam|Joy & Sam/)
  assert.match(xml,/<strong><em>world<\/em><\/strong>/)
  const other = await setup(t)
  const roundTrip = await other.preview(xml)
  assert.ok(roundTrip.added>=4,roundTrip.error)
  assert.equal((await other.apply(xml,roundTrip.token)).status,200)
  assert.equal(other.state().site.pages.find(p=>p.slug==='first-story')?.fields?.wordpress_author,'Joy & Sam')
})

test('strict XML and administrator checks, preview binding and stale draft rejection',async t=>{
  const {call,preview,apply,state} = await setup(t)
  for (const file of ['<rss><channel>', '<rss><channel/></rss>', '<!DOCTYPE rss [<!ENTITY test SYSTEM "file:///tmp/missing">]><rss>&test;</rss>', '{"site":{}}']) {
    assert.equal((await call('preview',file)).status,400)
  }
  assert.equal((await call('wxr',null,{role:'editor'})).status,403)
  assert.equal((await call('preview',wxr,{role:'author'})).status,403)
  assert.equal((await call('preview?mode=replace',wxr)).status,400)
  const {token} = await preview(wxr)
  assert.equal((await call('import',wxr,{'X-Transfer-Preview':token})).status,409)
  assert.equal((await apply(wxr.replace('Parent','Changed'),token)).status,409)
  assert.equal(state().version,0)
  assert.equal((await apply(wxr,token)).status,200)
  assert.equal((await apply(wxr,token)).status,409)
  assert.equal(state().version,1)
})

test('native draft merge and confirmed replacement preserve live content and downgrade missing permissions',async t=>{
  const {call,preview,apply,state,publish,db} = await setup(t,'studio')
  publish()
  const live = db.prepare('SELECT * FROM releases').all()
  const data:{site:Site} = await (await call('json')).json()
  const initial = state()
  data.site.name = 'Restored'
  data.site.settings={...data.site.settings,pageCounts:true,consent:{mode:'advanced',container:'GTM-DEMO1',title:'Cookie choices',notice:'Review our services.',
    categories:[{key:'necessary',label:'Necessary',description:'Remember my choices.',services:[]}]}}
  data.site.pages[1].visibility='password'
  data.site.pages[1].passwordId='missing'
  data.site.pages[2].authorId='unknown'
  data.site.pages.push({type:'page',title:'New',id:'new-page',slug:'new-page',children:[],authorId:'local'})
  const file = JSON.stringify(data)
  const merge = await preview(file)
  assert.equal(merge.added,1,merge.error)
  assert.equal((await apply(file,merge.token,'replace')).status,409)
  assert.equal((await apply(file,merge.token)).status,200)
  assert.equal(state().site.name,initial.site.name)
  const replace = await preview(file,'replace')
  assert.equal(replace.replaced,initial.site.pages.length+1)
  assert.equal(replace.protected,1)
  assert.equal(replace.reassigned,1)
  assert.equal((await apply(file,replace.token,'replace')).status,200)
  const {site,hasRelease} = state()
  assert.equal(hasRelease,true)
  assert.deepEqual(db.prepare('SELECT * FROM releases').all(),live)
  assert.equal(site.name,'Restored')
  assert.equal(site.settings?.pageCounts,undefined)
  assert.equal(site.settings?.consent?.mode,'off')
  assert.equal(site.settings?.consent?.container,undefined)
  assert.equal(site.settings?.consent?.title,'Cookie choices')
  assert.equal(site.pages[1].visibility,'private')
  assert.equal(site.pages[1].draft,true)
  assert.equal(site.pages[2].authorId,'local')
  assert.equal(site.pages[2].draft,true)
})

test('native merge keeps existing parents matched by Plinth ID or slug when adding children',async t=>{
  const {call,preview,apply,state}=await setup(t,'studio')
  const data:{site:Site}=await (await call('json')).json()
  const [projects,studio]=data.site.pages.slice(1,3)
  const ids=[projects.id,studio.id]
  projects.slug='new-projects'
  studio.id='imported-studio'
  data.site.pages.push(...[projects,studio].map((parent,i)=>({
    id:'child-'+i,type:'page',title:'Child '+i,slug:'child-'+i,parentId:parent.id,children:[]
  })))
  const file=JSON.stringify(data)
  const plan=await preview(file)
  assert.equal(plan.added,2,plan.error)
  assert.equal((await apply(file,plan.token)).status,200)
  assert.deepEqual(state().site.pages.slice(-2).map(p=>p.parentId),ids)
})

test('native merge resolves repeated child slugs through their own parents even when children arrive first',async t=>{
  const {preview,apply,state,save}=await setup(t)
  const {site}=state()
  const page=(id:string,slug:string,parentId='')=>({id,slug,parentId,type:'page',title:id,authorId:'local',children:[]})
  site.pages.push(page('about','about'),page('about-team','team','about'),page('jobs','careers'))
  save(site)
  const file=JSON.stringify({format:'plinth-draft',version:1,site:{pages:[
    page('openings','openings','source-jobs-team'),page('people','people','source-about-team'),
    page('source-jobs-team','team','source-jobs'),page('source-about-team','team','source-about'),
    page('source-about','about'),page('source-jobs','careers')
  ]}})
  const plan=await preview(file)
  assert.equal(plan.added,3,plan.error)
  assert.deepEqual(plan.entries.map(p=>p.url),['/careers/team/openings','/about/team/people','/careers/team'])
  assert.equal((await apply(file,plan.token)).status,200)
  assert.deepEqual(state().site.pages.slice(-3).map(p=>p.parentId),['source-jobs-team','about-team','jobs'])
  const again=await preview(file)
  assert.equal(again.skipped,6,again.error)
})

test('invalid draft and a failing SQLite write leave the previous state intact',async t=>{
  const {call,preview,apply,state,db} = await setup(t,'studio')
  const before = state()
  const data:{site:Site} = await (await call('json')).json()
  data.site.pages[1].slug='admin'
  assert.equal((await call('preview?mode=replace',JSON.stringify(data))).status,400)
  const {token} = await preview(wxr)
  db.exec("CREATE TRIGGER fail BEFORE UPDATE ON site BEGIN SELECT RAISE(ABORT,'test failure'); END")
  assert.equal((await apply(wxr,token)).status,500)
  assert.deepEqual(state(),before)
  assert.equal(db.prepare('SELECT version FROM site').get()!.version,0)
})

const migration = `<rss><channel><wp:wxr_version>1.2</wp:wxr_version><wp:base_blog_url>https://old.test</wp:base_blog_url>
<wp:author><wp:author_login>writer</wp:author_login><wp:author_display_name>Writer One</wp:author_display_name>
<wp:author_email>private@example.test</wp:author_email></wp:author>
<wp:category><wp:category_nicename>news</wp:category_nicename><wp:cat_name>News</wp:cat_name></wp:category>
<wp:category><wp:category_nicename>daily</wp:category_nicename><wp:cat_name>Daily</wp:cat_name><wp:category_parent>news</wp:category_parent></wp:category>
<item><wp:post_type>post</wp:post_type><wp:post_id>20</wp:post_id><title>Interview</title>
<wp:status>publish</wp:status><dc:creator>writer</dc:creator><link>https://old.test/2024/interview/</link>
<wp:post_date_gmt>2024-09-10 12:00:00</wp:post_date_gmt>
<category domain="category" nicename="daily">Daily</category>
<wp:postmeta><wp:meta_key>_thumbnail_id</wp:meta_key><wp:meta_value>18</wp:meta_value></wp:postmeta>
<content:encoded><![CDATA[<p><a href="https://old.test/books/novel/#chapter">Book</a> <a href="/?page_id=22#more">Read</a></p>
<figure class="wp-block-gallery columns-2 is-cropped">
 <figure><img class="wp-image-18" src="https://old.test/library/a-200x100.jpg"><figcaption>Front <em>cover</em></figcaption></figure>
 <figure><a href="#"><img alt="" src="/uploads/back.jpg"></a></figure>
</figure><figure><img class="wp-image-18" src="https://old.test/library/a.jpg"></figure>
<p><img src="https://elsewhere.test/missing.png?token=secret"></p>]]></content:encoded>
<wp:comment><wp:comment_id>1</wp:comment_id><wp:comment_approved>1</wp:comment_approved>
<wp:comment_author>Private Name</wp:comment_author><wp:comment_author_email>private@example.test</wp:comment_author_email>
<wp:comment_content><![CDATA[Great <strong>writing</strong>]]></wp:comment_content></wp:comment>
<wp:comment><wp:comment_id>2</wp:comment_id><wp:comment_parent>1</wp:comment_parent><wp:comment_approved>0</wp:comment_approved>
<wp:comment_content>A reply</wp:comment_content></wp:comment>
<wp:comment><wp:comment_id>3</wp:comment_id><wp:comment_parent>2</wp:comment_parent><wp:comment_approved>1</wp:comment_approved>
<wp:comment_content>A deeper reply</wp:comment_content></wp:comment>
<wp:comment><wp:comment_id>4</wp:comment_id><wp:comment_approved>spam</wp:comment_approved><wp:comment_content>Spam</wp:comment_content></wp:comment></item>
<item><wp:post_type>book</wp:post_type><wp:post_id>21</wp:post_id><title>Novel</title><wp:status>publish</wp:status><link>https://old.test/books/novel/</link>
<category domain="genre" nicename="classic">Classic</category>
<wp:postmeta><wp:meta_key>edition</wp:meta_key><wp:meta_value>Illustrated</wp:meta_value></wp:postmeta>
<wp:postmeta><wp:meta_key>secret_key</wp:meta_key><wp:meta_value>private-key</wp:meta_value></wp:postmeta>
<wp:postmeta><wp:meta_key>note</wp:meta_key><wp:meta_value>a:1:{s:3:"key";}</wp:meta_value></wp:postmeta>
<content:encoded><![CDATA[<h2 id="chapter">Chapter one</h2><p><a href="../">Browse</a> <a href="#chapter">Again</a></p>]]></content:encoded></item>
<item><wp:post_type>page</wp:post_type><wp:post_id>22</wp:post_id><title>Studio</title><link>https://old.test/about/</link></item>
<item><wp:post_type>page</wp:post_type><wp:post_id>23</wp:post_id><wp:post_parent>22</wp:post_parent><title>Team</title></item>
<item><wp:post_type>attachment</wp:post_type><wp:post_id>18</wp:post_id><wp:status>inherit</wp:status>
<wp:attachment_url>https://old.test/library/a.jpg</wp:attachment_url>
<wp:postmeta><wp:meta_key>_wp_attachment_image_alt</wp:meta_key><wp:meta_value>Book cover</wp:meta_value></wp:postmeta>
<excerpt:encoded>Library caption</excerpt:encoded></item></channel></rss>`
const choices={authors:{0:'jules'},types:{book:':create'},taxonomies:{genre:'tags'},fields:['edition'],comments:true,filenames:true}
function seed(db:DatabaseSync) {
  db.exec("INSERT INTO media VALUES('/uploads/front.jpg','a.jpg','image',0,0),('/uploads/back.jpg','back.jpg','image',0,0)")
}

test('WordPress preview binds mappings, resolves local attachments, preserves source links and merges without duplicates',async t=>{
  const {db,preview,apply,state}=await setup(t)
  seed(db)
  const initial=await preview(migration)
  assert.equal(initial.added,3,initial.error)
  assert.equal(initial.comments,0)
  assert.deepEqual(initial.mapping?.authors,['Writer One'])
  assert.deepEqual(initial.mapping?.fields,['edition'])
  assert.deepEqual(initial.mapping?.types,['book'])
  assert.deepEqual(initial.mapping?.taxonomies,['genre'])
  const plan=await preview(migration,'merge',choices)
  assert.equal(plan.added,4,plan.error)
  assert.equal(plan.customFields,1)
  assert.equal(plan.held,1)
  assert.equal(plan.rewritten,2)
  assert.equal(plan.attachments,1)
  assert.equal(plan.matched,4)
  assert.equal(plan.comments,3)
  assert.equal(plan.flattened,0)
  assert.equal((await apply(migration,initial.token,'merge',choices)).status,409)
  assert.equal(db.prepare('SELECT count(*) AS n FROM comments').get()!.n,0)
  assert.equal((await apply(migration,plan.token,'merge',choices)).status,200)
  const {site}=state()
  const [post,book,studio,team]=site.pages.slice(-4)
  assert.equal(post.authorId,'jules')
  assert.equal(post.featuredImage,'/uploads/front.jpg')
  assert.equal(post.imageAlt,'Book cover')
  assert.equal(team.parentId,studio.id)
  assert.equal(book.fields?.edition,'Illustrated')
  assert.equal(book.draft,true)
  assert.deepEqual(book.tags,['genre-classic'])
  assert.deepEqual(site.types,[{slug:'book',name:'Book',fields:['edition']}])
  assert.equal(site.categories?.find(c=>c.slug==='daily')?.parent,'news')
  const body=post.children[0].children
  assert.ok(body)
  const gallery=body.find(b=>b.type==='gallery')
  assert.ok(gallery)
  assert.equal(gallery.columns,2)
  assert.deepEqual(gallery.items,[{src:'/uploads/front.jpg',alt:'Book cover',caption:'Front cover'},{src:'/uploads/back.jpg',alt:'',caption:''}])
  assert.equal(body.find(b=>b.type==='image')?.caption,'Library caption')
  assert.deepEqual(body.find(b=>b.type==='paragraph')?.marks?.map(mark=>mark.href),['/book/novel#chapter','/studio#more'])
  assert.equal(book.children[0].children?.find(b=>b.type==='heading')?.anchor,'chapter')
  const comments=db.prepare('SELECT * FROM comments').all()
  assert.deepEqual(comments.map(c=>c.parentId),[null,comments[0].id,comments[1].id])
  assert.ok(comments.every(c=>c.email==='' && c.status==='pending' && c.name==='Guest' && !c.userId))
  assert.equal(comments[0].text,'Great writing')
  assert.doesNotMatch(JSON.stringify([comments,site,plan]),/private@example|Private Name|private-key|token=secret|secret_key/)
  const again=await preview(migration.replace('Interview','Renamed'),'merge',{...choices,types:{book:'book'}})
  assert.equal(again.added,0,again.error)
  assert.equal(again.comments,0)
})

test('failed comment writes roll back draft and queue, stale media and invalid users block import',async t=>{
  const {db,preview,apply,state,call}=await setup(t)
  seed(db)
  const before=state()
  const plan=await preview(migration,'merge',choices)
  const headers={'x-transfer-options':JSON.stringify({...choices,authors:{0:'stranger'}})}
  assert.equal((await call('preview',migration,headers)).status,400)
  db.exec("INSERT INTO media VALUES('/uploads/other.jpg','a.jpg','image',0,0)")
  assert.equal((await apply(migration,plan.token,'merge',choices)).status,409)
  const duplicate=await preview(migration,'merge',choices)
  assert.equal(duplicate.matched,1)
  db.exec("CREATE TRIGGER fail BEFORE INSERT ON comments WHEN NEW.parentId IS NOT NULL BEGIN SELECT RAISE(ABORT,'stop'); END")
  assert.equal((await apply(migration,duplicate.token,'merge',choices)).status,500)
  assert.deepEqual(state(),before)
  assert.equal(db.prepare('SELECT count(*) AS n FROM comments').get()!.n,0)
  assert.equal(db.prepare('SELECT version FROM site').get()!.version,0)
})

test('standalone editor HTML conversion preserves anchors without WordPress import state',()=>{
  const blocks=htmlBlocks('<h2 id="intro">Hello</h2><p>Follow <a href="#intro">this</a>!</p>')
  assert.equal(blocks[0].anchor,'intro')
  assert.equal(blocks[1].marks?.[0].href,'#intro')
})

test('classic gallery IDs and WordPress document, audio and video blocks reuse only active local records',async t=>{
  const {db,preview,apply,state}=await setup(t)
  seed(db)
  db.exec(`INSERT INTO media VALUES('/uploads/p.pdf','sheet.pdf','document',0,0),
    ('/uploads/a.mp3','intro.mp3','audio',0,0),('/uploads/v.mp4','show.mp4','video',0,0),
    ('/uploads/gone.jpg','deleted.jpg','image',1,0)`)
  const file=migration.replace('<p><a href="https://old.test/books/',`
    <p>[gallery ids="18" columns="2"]</p>
    <div class="wp-block-file"><a href="https://old.test/media/sheet.pdf">Information sheet</a></div>
    <figure><audio><source src="/uploads/a.mp3"/></audio><figcaption>Listen</figcaption></figure>
    <video src="https://old.test/media/show.mp4"></video>
    <img src="https://old.test/media/deleted.jpg" alt="Deleted">
    <p><a href="https://old.test/books/`)
  const options={filenames:true}
  const plan=await preview(file,'merge',options)
  assert.equal(plan.added,3,plan.error)
  assert.equal((await apply(file,plan.token,'merge',options)).status,200)
  const content=state().site.pages.find(p=>p.slug==='interview')?.children[0].children
  assert.ok(content)
  assert.equal(content.find(b=>b.type==='gallery')?.items?.[0].alt,'Book cover')
  assert.equal(content.find(b=>b.type==='file')?.source,'/uploads/p.pdf')
  assert.equal(content.find(b=>b.type==='audio')?.caption,'Listen')
  assert.equal(content.find(b=>b.type==='video')?.source,'/uploads/v.mp4')
  assert.doesNotMatch(JSON.stringify(content),/gone\.jpg/)
})

test('protected entries omit private taxonomy labels and anonymous comments, login names stay private',async t=>{
  const {preview,apply,state}=await setup(t)
  const file=migration.replace('Writer One','private@example.test')
    .replace('<wp:status>publish</wp:status>','<wp:status>private</wp:status>')
    .replace('writer</dc:creator>','private-login</dc:creator>')
  const plan=await preview(file,'merge',{comments:true})
  assert.equal(plan.comments,0,plan.error)
  assert.equal((await apply(file,plan.token,'merge',{comments:true})).status,200)
  assert.doesNotMatch(JSON.stringify([state().site,plan]),/private-login|private@example|Daily/)
})

const library=migration.replace('<item>',`<wp:term><wp:term_taxonomy>genre</wp:term_taxonomy>
<wp:term_slug>fiction</wp:term_slug><wp:term_name>Fiction</wp:term_name></wp:term>
<wp:term><wp:term_taxonomy>genre</wp:term_taxonomy><wp:term_slug>classic</wp:term_slug>
<wp:term_name>Classics</wp:term_name><wp:term_parent>fiction</wp:term_parent>
<wp:term_description>Longstanding favourites</wp:term_description></wp:term><item>`)
const native={...choices,taxonomies:{genre:':create'}}
async function importLibrary(target:Target) {
  const {db,preview,apply}=target
  seed(db)
  const plan=await preview(library,'merge',native)
  assert.deepEqual(plan.createdTaxonomies,['genre'],plan.error)
  assert.equal((await apply(library,plan.token,'merge',native)).status,200)
}

test('native custom taxonomy mappings preserve parents, support existing definitions and reject unsafe targets',async t=>{
  const target=await setup(t)
  await importLibrary(target)
  const {site}=target.state()
  assert.ok(site.taxonomies)
  const [group]=site.taxonomies
  assert.deepEqual(group,{slug:'genre',name:'Genre',singular:'Genre',hierarchical:true,types:['book'],
    terms:[{slug:'fiction',name:'Fiction'},{slug:'classic',name:'Classics',parent:'fiction',description:'Longstanding favourites'}]})
  assert.deepEqual(site.pages.find(p=>p.type==='book')?.terms,{genre:['classic']})
  const file=library.replace('>21</wp:post_id>','>31</wp:post_id>').replace('Novel','Novella').replace('Classics','Replacement')
  const mapped={types:{book:'book'},taxonomies:{genre:'genre'}}
  const plan=await target.preview(file,'merge',mapped)
  assert.equal(plan.added,1,plan.error)
  assert.equal((await target.apply(file,plan.token,'merge',mapped)).status,200)
  assert.deepEqual(target.state().site.taxonomies,site.taxonomies)
  assert.deepEqual(target.state().site.pages.at(-1)!.terms,{genre:['classic']})
  const incompatible=await target.preview(file.replaceAll('31','32').replace('Novella','Longer'), 'merge',
    {types:{book:'post'},taxonomies:{genre:'genre'}})
  assert.equal(incompatible.skippedTaxonomies,1,incompatible.error)
  assert.match((await target.preview(file,'merge',{taxonomies:{constructor:':create'}})).error!,/mapping/)
  assert.match((await target.preview(file.replaceAll('31','33').replace('Novella','Unsafe'),'merge',
    {...mapped,taxonomies:{genre:'prototype'}})).error!,/taxonomy/)
})

test('WXR selection filters dates in site time, exports only assigned taxonomy ancestors, custom types and safe selected fields',async t=>{
  const target=await setup(t)
  await importLibrary(target)
  const {site}=target.state()
  site.settings={...site.settings,timezone:'Pacific/Kiritimati',url:'https://plinth.test'}
  site.taxonomies![0].terms.push({slug:'unrelated',name:'Unused term'})
  Object.assign(site.pages.find(p=>p.type==='book')!.fields!,{data:'serialized?',_credit:'private-meta',password:'draft-pass',
    contact:'a@example.com',account:'a:1:{s:3:"key";}',genre:'[1,2]'})
  target.save(site)
  const url='?type=book&status=draft&taxonomies=1&field=edition&field=password&field=contact&field=_credit&field=account&field=genre'
  const report:ExportReport=await (await target.call('wxr-preview'+url)).json()
  assert.equal(report.entries,1,report.error)
  assert.equal(report.fields,1)
  assert.equal(report.terms,2)
  assert.deepEqual(report.options.fields,['edition','data'].sort())
  const xml=await (await target.call('wxr'+url)).text()
  assert.match(xml,/<wp:post_type>book<\/wp:post_type>/)
  assert.match(xml,/wp:term_parent><!\[CDATA\[fiction\]\]>/)
  assert.match(xml,/Longstanding favourites/)
  assert.match(xml,/id="chapter"/)
  assert.match(xml,/Illustrated/)
  assert.doesNotMatch(xml,/Unused term|private-meta|draft-pass|serialized\?|example.com|Interview|wp:comment>/)
  const fresh=await setup(t)
  const imported=await fresh.preview(xml,'merge',native)
  assert.equal(imported.added,1,imported.error)
  assert.equal((await fresh.apply(xml,imported.token,'merge',native)).status,200)
  assert.deepEqual(fresh.state().site.pages.at(-1)!.terms,{genre:['classic']})
  assert.equal(fresh.state().site.taxonomies![0].terms[1].parent,'fiction')
  const base='wxr-preview?type=post&author=jules&category=news&status=publish&from=2024-09-10&to='
  assert.equal((await (await target.call(base+'2024-09-10')).json()).entries,0)
  assert.equal((await (await target.call(base.replace('jules','local')+'2024-09-11')).json()).entries,0)
  assert.equal((await (await target.call(base.replace('09-10','09-11')+'2024-09-11')).json()).entries,1)
  assert.equal((await target.call(base+'2024-02-30')).status,400)
  assert.equal((await target.call(base+'2024-09-09')).status,400)
  assert.equal((await target.call(base+'2024-09-10',null,{role:'editor'})).status,403)
  const standard=await (await target.call('wxr')).text()
  assert.doesNotMatch(standard,/<wp:post_type>book|<wp:term>|<wp:attachment_url>|\/uploads\/front|<wp:comment>/)
})

test('media and approved public replies export by opt-in without file contents or personal metadata',async t=>{
  const target=await setup(t)
  await importLibrary(target)
  const {db,call}=target
  db.exec(`ALTER TABLE media ADD COLUMN title TEXT;
    ALTER TABLE media ADD COLUMN alt TEXT;
    ALTER TABLE media ADD COLUMN caption TEXT;
    ALTER TABLE media ADD COLUMN description TEXT;
    UPDATE media SET title='Book image',alt='Cover art',caption='Cover caption',description='A description' WHERE src='/uploads/front.jpg';
    INSERT INTO media(src,name,kind,trashed,starter) VALUES('/uploads/off.jpg','not-selected.jpg','image',0,0);
    UPDATE comments SET status='approved',name='Secret Name',email='secret@example.org',userId='secret-id' WHERE text!='A deeper reply';
    UPDATE comments SET text='Good contact@example.org' WHERE text='Great writing';`)
  const query='?attachments=1&comments=1&type=post&category=news&taxonomies=1'
  assert.equal((await (await call('wxr-preview'+query)).json()).comments,0)
  target.publish()
  const summary:ExportReport=await (await call('wxr-preview'+query)).json()
  assert.equal(summary.attachments,2,summary.error)
  assert.equal(summary.comments,2)
  assert.equal(summary.terms,2)
  const xml=await (await call('wxr'+query)).text()
  assert.match(xml,/wp:attachment_url>http:\/\/127\.0\.0\.1:\d+\/uploads\/front.jpg/)
  assert.match(xml,/<img loading="lazy" src="http:\/\/127\.0\.0\.1:\d+\/uploads\/front.jpg"/)
  assert.match(xml,/_thumbnail_id/)
  for(const value of ['Book image','Cover art','Cover caption','A description','Good','A reply']) assert.ok(xml.includes(value),value)
  assert.doesNotMatch(xml,/@|Secret Name|secret-id|A deeper reply|not-selected|uploads\/off|comment_author_email/)
  const fresh=await setup(t)
  seed(fresh.db)
  const plan=await fresh.preview(xml,'merge',choices)
  assert.equal(plan.comments,2,plan.error)
  assert.equal((await fresh.apply(xml,plan.token,'merge',choices)).status,200)
  const post=fresh.state().site.pages.at(-1)
  assert.ok(post)
  assert.equal(post.featuredImage,'/uploads/front.jpg')
  assert.equal(post.imageAlt,'Cover art')
  assert.equal(post.children[0].children?.find(b=>b.type==='gallery')?.items?.length,2)
  const thread=fresh.db.prepare('SELECT * FROM comments').all()
  assert.equal(thread[1].parentId,thread[0].id)
  db.exec("UPDATE media SET trashed=1 WHERE src='/uploads/front.jpg'; UPDATE comments SET erased=1 WHERE parentId IS NULL")
  const changed:ExportReport=await (await call('wxr-preview'+query)).json()
  assert.equal(changed.comments,0)
  assert.equal(changed.missing,1)
  assert.equal(changed.attachments,1)
  assert.doesNotMatch(await (await call('wxr'+query)).text(),/uploads\/front|Good|A reply/)
})

test('JSON merge adds non-conflicting fields, taxonomies and terms while retaining destination definitions',async t=>{
  const target=await setup(t)
  await importLibrary(target)
  const data:{site:Site}=await (await target.call('json')).json()
  const {site}=data
  site.types![0].fields!.push('number')
  site.types![0].name='Rename attempt'
  site.taxonomies![0].terms[1].name='Replace old term'
  site.taxonomies![0].terms.push({slug:'modern',name:'Modern',parent:'fiction'})
  site.taxonomies![0].types.push('post')
  site.taxonomies!.push({slug:'stage',name:'Stages',singular:'Stage',types:['book'],hierarchical:false,terms:[{slug:'early',name:'Early'}]})
  site.pages.push({id:'another',title:'Another',slug:'another',type:'book',authorId:'local',children:[],terms:{genre:['modern'],stage:['early']}})
  const file=JSON.stringify(data)
  const plan=await target.preview(file)
  assert.equal(plan.added,1,plan.error)
  assert.equal((await target.apply(file,plan.token)).status,200)
  const after=target.state().site
  assert.deepEqual(after.types,[{slug:'book',name:'Book',fields:['edition','number']}])
  assert.equal(after.taxonomies![0].terms[1].name,'Classics')
  assert.deepEqual(after.taxonomies![0].types,['book','post'])
  assert.equal(after.taxonomies![0].terms.at(-1)!.slug,'modern')
  assert.deepEqual(after.pages.at(-1)!.terms,{genre:['modern'],stage:['early']})
  site.taxonomies![0].hierarchical=false
  site.taxonomies![0].terms.forEach(t=>delete t.parent)
  Object.assign(site.pages.at(-1)!,{id:'later',slug:'later'})
  const second=JSON.stringify(data), conflict=await target.preview(second)
  assert.deepEqual(conflict.conflicts,['genre'],conflict.error)
  assert.equal((await target.apply(second,conflict.token)).status,200)
  assert.deepEqual(target.state().site.pages.at(-1)!.terms,{stage:['early']})
  for(const key of ['constructor','__proto__','prototype']) {
    site.taxonomies![0].slug=key
    assert.equal((await target.call('preview',JSON.stringify(data))).status,400)
  }
})

test('WXR keeps reply chains through ten levels, detaches missing and cyclic parents, and excludes hidden branches from export',async t=>{
  const target=await setup(t)
  const {db,preview,apply,call}=target
  const comments=Array.from({length:14},(_,i)=>{
    const id=i+1,parent=id===12?100:id===13?14:id===14?13:i
    return '<wp:comment><wp:comment_id>'+id+'</wp:comment_id><wp:comment_parent>'+parent+'</wp:comment_parent>'+
      '<wp:comment_approved>1</wp:comment_approved><wp:comment_content>Level '+id+'</wp:comment_content></wp:comment>'
  }).reverse().join('')
  const file=wxr.replace('</wp:postmeta></item>','</wp:postmeta>'+comments+'</item>')
  const options={comments:true}
  const plan=await preview(file,'merge',options)
  assert.equal(plan.comments,14,plan.error)
  assert.equal(plan.flattened,4)
  assert.equal((await apply(file,plan.token,'merge',options)).status,200)
  const items=db.prepare('SELECT * FROM comments ORDER BY rowid DESC').all()
  assert.ok(items.every(c=>c.status==='pending'))
  for(let i=1;i<10;i++) assert.equal(items[i].parentId,items[i-1].id)
  assert.deepEqual(items.slice(10).map(c=>c.parentId),[null,null,null,null])
  db.exec("UPDATE comments SET status='approved'")
  target.publish()
  const xml=async()=>await (await call('wxr?comments=1')).text()
  assert.match(await xml(),/Level 10/)
  db.prepare("UPDATE comments SET status='pending' WHERE id=?").run(items[4].id)
  assert.doesNotMatch(await xml(),/Level 10/)
  db.prepare("UPDATE comments SET status='approved',erased=1 WHERE id=?").run(items[4].id)
  assert.doesNotMatch(await xml(),/Level 10/)
})

test('the WordPress post_format term survives import, export and import into another site',async t=>{
  const source=await setup(t)
  const file=wxr.replace('<wp:post_name>first-story</wp:post_name>',
    '<wp:post_name>first-story</wp:post_name><category domain="post_format" nicename="post-format-quote">Quote</category>')
  const preview=await source.preview(file)
  assert.equal((await source.apply(file,preview.token)).status,200,preview.error)
  assert.equal(source.state().site.pages.find(p=>p.slug==='first-story')?.postFormat,'quote')
  const xml=await (await source.call('wxr')).text()
  assert.match(xml,/domain="post_format" nicename="post-format-quote"/)
  const target=await setup(t)
  const copy=await target.preview(xml)
  assert.equal((await target.apply(xml,copy.token)).status,200,copy.error)
  assert.equal(target.state().site.pages.find(p=>p.slug==='first-story')?.postFormat,'quote')
})

function children(block:Block) {
  assert.ok(block.children,'Expected child blocks in '+block.type)
  return block.children
}
const wpBody=(html:string)=>wxr.replace(/<content:encoded>[\s\S]*?<\/content:encoded>/,()=>'<content:encoded><![CDATA['+html+']]></content:encoded>')
const importedBody=(target:Target)=>target.state().site.pages.find(p=>p.slug==='first-story')!.children[0].children!

test('footnotes stay editable in JSON and export linked references in WordPress content without interpreting arbitrary HTML',async t=>{
  const source=await setup(t,'studio')
  const {site}=source.state()
  const post=site.pages.find(p=>p.type==='post')
  assert.ok(post)
  post.children=[
    {type:'paragraph',id:'footnote-text',text:'Word',marks:[{type:'footnote',start:3,end:4,note:'An <example>',url:'https://example.org/paper'}]},
    {type:'list',id:'footnote-list',text:'Parent\n  Child',marks:[{type:'footnote',start:13,end:14,note:'Nested source'}]},
    {type:'footnotes',id:'notes-block'}]
  source.save(site)
  const backup:{site:Site}=await (await source.call('json')).json()
  assert.deepEqual(backup.site.pages.find(p=>p.id===post.id)?.children,post.children)
  const xml=await (await source.call('wxr?type=post')).text()
  assert.equal(xml.match(/role="doc-noteref"/g)?.length,2)
  assert.equal(xml.match(/role="doc-backlink"/g)?.length,2)
  assert.match(xml,/An &lt;example&gt;/)
  assert.match(xml,/href="https:\/\/example.org\/paper">Source/)
  assert.match(xml,/Nested source/)
  const [b]=htmlBlocks('<p>Plain <sup data-footnote="secret">1</sup></p>')
  assert.equal(b.marks,undefined)
})

test('nested Gutenberg lists round-trip inline links, child levels, soft breaks and starting numbers',async t=>{
  const source=await setup(t), target=await setup(t)
  const body=wpBody('<ol start="7"><li>  <strong>Plan</strong>  <ol><li><em>Garden 🌿</em><br>Next</li>'+
    '<li><a href="https://example.org/studio" target="_blank">Studio</a><ol><li><code>Wood</code></li></ol></li></ol></li>'+
    '<li><a href="javascript:alert(1)">Done</a></li></ol><ul><li>Start<ul><li>More</li></ul></li></ul>')
  const first=await source.preview(body)
  assert.equal((await source.apply(body,first.token)).status,200)
  const [numbered,bullets]=importedBody(source).slice(-2)
  assert.equal(numbered.text,'Plan\n  Garden 🌿\u2028Next\n  Studio\n    Wood\nDone')
  assert.equal(numbered.start,7)
  assert.equal(numbered.marks?.length,4)
  assert.equal(bullets.text,'Start\n  More')
  const xml=await (await source.call('wxr?type=post')).text()
  assert.match(xml,/<li><strong>Plan<\/strong><!-- wp:list /)
  assert.match(xml,/<li><em>Garden 🌿<\/em><br>Next<\/li>/)
  assert.match(xml,/<li><a href="https:\/\/example\.org\/studio" target="_blank" rel="noopener noreferrer">Studio<\/a><!-- wp:list /)
  assert.doesNotMatch(xml,/javascript:alert/)
  const plan=await target.preview(xml)
  assert.equal(plan.malformedBlocks,0)
  assert.equal((await target.apply(xml,plan.token)).status,200)
  const [copy,other]=importedBody(target).slice(-2)
  assert.deepEqual([copy.type,copy.start,copy.text,copy.marks],[numbered.type,7,numbered.text,numbered.marks])
  assert.deepEqual([other.type,other.text],['list',bullets.text])
})

const layoutMarkup=`<!-- wp:group {"style":{"spacing":{"padding":{"top":"24px","right":"10px","bottom":"24px","left":"10px"},"blockGap":"16px"}}} -->
<div class="wp-block-group" id="portfolio">
<!-- wp:heading {"level":3,"textAlign":"center","style":{"typography":{"fontSize":"36px","fontWeight":"700","lineHeight":"1.2","letterSpacing":"-1px"}}} -->
<h3 class="wp-block-heading has-text-align-center" id="work">Recent <em>work</em></h3>
<!-- /wp:heading -->
<!-- wp:columns --><div class="wp-block-columns">
<!-- wp:column {"width":"66.67%"} --><div class="wp-block-column" style="flex-basis:66.67%">
<!-- wp:paragraph --><p style="margin:0 8px;color:#123456">An <a target="_blank" href="#work">example</a>.</p><!-- /wp:paragraph -->
<!-- wp:buttons --><div class="wp-block-buttons">
<!-- wp:button --><div class="wp-block-button"><a class="wp-block-button__link wp-element-button" href="#work" target="_blank">See work</a></div><!-- /wp:button -->
</div><!-- /wp:buttons -->
</div><!-- /wp:column -->
<!-- wp:column --><div class="wp-block-column" style="flex-basis:33.33%">
<!-- wp:cover {"url":"https://old.example/uploads/front.jpg","dimRatio":30,"minHeight":320} -->
<div class="wp-block-cover"><span class="wp-block-cover__background"></span><img class="wp-block-cover__image-background" src="https://old.example/uploads/front.jpg" alt="">
<div class="wp-block-cover__inner-container"><!-- wp:paragraph --><p>Front cover</p><!-- /wp:paragraph --></div></div><!-- /wp:cover -->
</div><!-- /wp:column -->
</div><!-- /wp:columns -->
</div><!-- /wp:group -->
<!-- wp:more --><!--more--><!-- /wp:more -->
<!-- wp:list {"ordered":true} --><ol start="4" class="wp-block-list">
<!-- wp:list-item --><li>First</li><!-- /wp:list-item --><!-- wp:list-item --><li>Second</li><!-- /wp:list-item --></ol><!-- /wp:list -->
<!-- wp:details --><details class="wp-block-details" open><summary>FAQ</summary>
<!-- wp:paragraph --><p>Read <strong>this</strong></p><!-- /wp:paragraph --><p>And this</p></details><!-- /wp:details -->
<!-- wp:separator --><hr class="wp-block-separator has-alpha-channel-opacity"/><!-- /wp:separator -->
<!-- wp:spacer {"height":"72px"} --><div style="height:72px" aria-hidden="true" class="wp-block-spacer"></div><!-- /wp:spacer -->
<!-- wp:nextpage --><!--nextpage--><!-- /wp:nextpage -->
<!-- wp:table --><figure class="wp-block-table"><table class="has-fixed-layout"><thead><tr><th>Size</th><th>Price</th></tr></thead>
<tbody><tr><td>Small</td><td>&lt;50</td></tr></tbody></table><figcaption class="wp-element-caption">2026</figcaption></figure><!-- /wp:table -->`

test('core block import preserves editable groups, ratios, local covers, button links and structured content',async t=>{
  const target=await setup(t)
  seed(target.db)
  const body=wpBody(layoutMarkup)
  const report=await target.preview(body)
  assert.equal(report.layouts,6,report.error)
  assert.equal(report.matched,1)
  assert.equal(report.unsupportedBlocks,0)
  assert.equal(report.malformedBlocks,0)
  assert.equal((await target.apply(body,report.token)).status,200)
  const blocks=importedBody(target).slice(2)
  assert.deepEqual(blocks.map(b=>b.type),['section','more','ordered-list','details','separator','spacer','page-break','table'])
  const [group,,list,details,,spacer,,table]=blocks
  const [heading,columns]=children(group)
  assert.equal(group.anchor,'portfolio')
  assert.deepEqual(group.padding,[24,10,24,10])
  assert.equal(group.gap,16)
  assert.deepEqual([heading.level,heading.size,heading.weight,heading.leading,heading.tracking,heading.anchor,heading.textAlign],
    [3,36,700,120,-1,'work','center'])
  assert.equal(heading.marks?.[0].type,'italic')
  assert.deepEqual([columns.layoutMode,columns.gridColumns,columns.gridPattern,columns.mobile?.gridColumns],['grid',2,'2-1',1])
  const [left,right]=children(columns), [paragraph,buttons]=children(left)
  assert.deepEqual(paragraph.margin,[0,8,0,8])
  assert.equal(paragraph.color,'#123456')
  assert.equal(paragraph.marks?.[0].external,true)
  const [button]=children(buttons)
  assert.equal(buttons.layoutMode,'row')
  assert.deepEqual([button.type,button.text,button.url,button.external],['button','See work','#work',true])
  const [cover]=children(right)
  assert.deepEqual(cover.slides,['/uploads/front.jpg'])
  assert.deepEqual([cover.minHeight,cover.overlay,children(cover)[0].text],[320,30,'Front cover'])
  assert.deepEqual([list.start,list.text],[4,'First\nSecond'])
  assert.deepEqual([details.summary,details.open,details.text],['FAQ',true,'Read this\nAnd this'])
  assert.deepEqual(details.marks,[{type:'bold',start:5,end:9}])
  assert.equal(spacer.height,72)
  assert.deepEqual(table.rows,[['Size','Price'],['Small','<50']])
  assert.equal(table.caption,'2026')
  assert.equal(table.headerRow,true)
})

test('imported tables preserve a single footer, equal widths and supported column alignment',()=>{
  const [table]=htmlBlocks('<figure class="wp-block-table is-style-stripes"><table class="has-fixed-layout">'+
    '<thead><tr><th>Project</th><th class="has-text-align-right">Cost</th></tr></thead>'+
    '<tbody><tr><td data-align="center">Studio</td><td>200</td></tr></tbody>'+
    '<tfoot><tr><td>Total</td><td>200</td></tr></tfoot></table></figure>')
  assert.deepEqual(table.rows,[['Project','Cost'],['Studio','200'],['Total','200']])
  assert.ok(table.headerRow && table.footerRow && table.fixedLayout && table.striped)
  assert.deepEqual(table.columnAlignments,['center','right'])
  assert.equal(validBlock(table,()=>''),true)
  const [simple]=htmlBlocks('<table><tr><td data-align="unsupported">Simple</td></tr></table>')
  assert.equal(simple.columnAlignments,undefined)
  assert.equal(simple.footerRow,undefined)
  assert.equal(simple.fixedLayout,undefined)
})

test('Gutenberg export balances nested core delimiters and round-trips into another isolated draft',async t=>{
  const source=await setup(t), target=await setup(t)
  seed(source.db)
  seed(target.db)
  const body=wpBody(layoutMarkup)
  const plan=await source.preview(body)
  assert.equal((await source.apply(body,plan.token)).status,200)
  const disabled=await (await source.call('wxr')).text()
  assert.doesNotMatch(disabled,/front\.jpg/)
  const xml=await (await source.call('wxr?attachments=1&type=post')).text()
  const content=xml.match(/<content:encoded><!\[CDATA\[([\s\S]*?Recent[\s\S]*?)\]\]><\/content:encoded>/)?.[1]
  assert.ok(content)
  const stack:string[]=[], names=new Set<string>()
  for(const match of content.matchAll(/<!-- (\/?)wp:([\w-]+)(?: (\{[^\n]*\}))? -->/g)) {
    const [,closing,name,attrs]=match
    if(closing) assert.equal(stack.pop(),name)
    else {
      if(attrs) assert.doesNotThrow(()=>JSON.parse(attrs))
      stack.push(name)
      names.add(name)
    }
  }
  assert.deepEqual(stack,[])
  for (const name of ['group','columns','column','buttons','button','heading','paragraph','cover','list','list-item',
    'details','table','more','nextpage','separator','spacer']) assert.ok(names.has(name),name)
  assert.match(content,/<div class="wp-block-column" style="flex-basis:66\.67%">/)
  assert.match(content,/<h3 class="wp-block-heading has-text-align-center" id="work" style="font-size:36px;/)
  assert.match(content,/<!-- wp:separator -->\n<hr class="wp-block-separator has-alpha-channel-opacity"\/>/)
  assert.match(content,/<figure class="wp-block-table"><table class="has-fixed-layout"><thead>/)
  assert.match(content,/<img class="wp-block-cover__image-background" alt="" src="[^"]*front\.jpg" data-object-fit="cover"/)
  assert.match(content,/<!-- wp:cover \{[^\n]*"minHeight":320/)
  assert.match(content,/<!-- wp:list \{"ordered":true,"start":4\} -->/)
  assert.doesNotMatch(content,/onerror|javascript:/)
  const preview=await target.preview(xml)
  assert.equal(preview.malformedBlocks,0,preview.error)
  assert.equal((await target.apply(xml,preview.token)).status,200)
  const blocks=importedBody(target).slice(2)
  assert.deepEqual(blocks.map(b=>b.type),['section','more','ordered-list','details','separator','spacer','page-break','table'])
  const [heading,columns]=children(blocks[0])
  assert.deepEqual([heading.anchor,heading.weight,heading.leading,heading.size],['work',700,120,36])
  assert.equal(columns.gridPattern,'2-1')
  assert.equal(columns.children?.[0].children?.[1].children?.[0].external,true)
  const cover=children(children(columns)[1])[0]
  assert.deepEqual(cover.slides,['/uploads/front.jpg'])
  assert.equal(cover.minHeight,320)
  assert.equal(cover.overlay,30)
  assert.equal(children(cover)[0].text,'Front cover')
  assert.equal(blocks[3].text,'Read this\nAnd this')
  assert.equal(blocks[7].rows?.[1][1],'<50')
  assert.equal(target.state().hasRelease,false)
})

test('featured and local video covers round-trip as editable covers with poster, focal point and height',async t=>{
  const source=await setup(t),target=await setup(t)
  for(const {db} of [source,target]) {
    seed(db)
    db.exec("INSERT INTO media VALUES('/uploads/clip.webm','clip.webm','video',0,0)")
  }
  const markup=`<!-- wp:cover {"backgroundType":"video","url":"/uploads/clip.webm","style":{"dimensions":{"minHeight":"100vh"}},"dimRatio":40,"focalPoint":{"x":0.75,"y":0.2}} -->
    <div class="wp-block-cover"><video muted loop src="/uploads/clip.webm" poster="/uploads/front.jpg"></video>
    <div class="wp-block-cover__inner-container"><p>Showreel</p></div></div><!-- /wp:cover -->
    <!-- wp:cover {"useFeaturedImage":true} --><div class="wp-block-cover">
    <div class="wp-block-cover__inner-container"><h2>Featured</h2></div></div><!-- /wp:cover -->`
  const body=wpBody(markup)
  const report=await source.preview(body)
  assert.equal(report.matched,2)
  assert.equal((await source.apply(body,report.token)).status,200)
  const excluded=await (await source.call('wxr?type=post')).text()
  assert.doesNotMatch(excluded,/clip\.webm|front\.jpg/)
  const xml=await (await source.call('wxr?attachments=1&type=post')).text()
  assert.match(xml,/"useFeaturedImage":true/)
  assert.match(xml,/"backgroundType":"video"/)
  assert.match(xml,/wp-block-cover__video-background/)
  assert.match(xml,/min-height:100vh/)
  assert.match(xml,/"minHeight":100,"minHeightUnit":"vh"/)
  assert.match(xml,/data-object-fit="cover" data-object-position="75% 20%"/)
  const plan=await target.preview(xml)
  assert.equal((await target.apply(xml,plan.token)).status,200)
  for(const cms of [source,target]) {
    const [movie,featured]=importedBody(cms).slice(-2)
    assert.equal(movie.coverSource,'video')
    assert.equal(movie.coverVideo,'/uploads/clip.webm')
    assert.equal(movie.fullHeight,true)
    assert.deepEqual(movie.slides,['/uploads/front.jpg'])
    assert.equal(movie.overlay,40)
    assert.deepEqual(movie.photo?.focus,[75,20])
    assert.equal(children(movie)[0].text,'Showreel')
    assert.equal(featured.coverSource,'featured')
    assert.equal(children(featured)[0].text,'Featured')
  }
})

test('malformed, unsafe and dynamic block settings never become executable code, styles or remote media',async t=>{
  const target=await setup(t)
  const body=wpBody(`<!-- wp:group {bad-json} --><div class="wp-block-group"><p>Still readable</p>
    <!-- wp:plugin/secret {"code":"secret value"} /-->
    <!-- wp:heading {"style":{"typography":{"fontSize":"url(data:evil)","letterSpacing":"999px"}},"__proto__":{"unsafe":true}} -->
    <h2 id="bad&quot;&gt;" style="background:url(https://remote.test);font-size:calc(1px);padding:10000px">Safe <strong>label</strong></h2>
    <div class="wp-block-button"><a href="javascript:alert(1)">Plain text</a></div>
    <div class="wp-block-cover"><img src="https://remote.test/background.png"><div class="wp-block-cover__inner-container"><p>Local text</p></div></div>
    <table><tr><td>A</td></tr><tr><td>B</td><td>C</td></tr></table>
    <script>alert('unsafe')</script></div><!-- /wp:paragraph -->`)
  const plan=await target.preview(body)
  assert.equal(plan.malformedBlocks,1,plan.error)
  assert.equal(plan.unsupportedBlocks,2)
  assert.equal(plan.unmatched,1)
  assert.equal((await target.apply(body,plan.token)).status,200)
  const group=importedBody(target).at(-1)
  assert.ok(group?.children)
  assert.equal(group.children[0].text,'Still readable')
  assert.equal(group.children[1].size,32)
  assert.equal(group.children[1].marks?.[0].type,'bold')
  assert.equal(group.children[2].text,'Plain text')
  assert.equal(group.children[3].children?.[0].text,'Local text')
  assert.equal(group.children[4].text,'A\nB · C')
  assert.doesNotMatch(JSON.stringify(group),/secret value|alert|remote\.test|javascript:|data:evil|__proto__|unsafe|999px/)
  assert.equal(Reflect.get({},'unsafe'),undefined)
  assert.throws(()=>htmlBlocks('<div>'.repeat(70)+'Too deep'+'</div>'.repeat(70)),/nesting/)
  assert.deepEqual(htmlBlocks('<p>A</p><!--more--><p>B</p><!--nextpage--><p>C</p>').map(b=>b.type),
    ['paragraph','more','paragraph','page-break','paragraph'])
})

test('image IDs in core delimiters use only matched media and unsupported panels export readable text',async t=>{
  const target=await setup(t)
  seed(target.db)
  const data=migration.replace(/<figure class="wp-block-gallery/, `<!-- wp:image {"id":18} --><figure class="wp-block-image">
    <img src="https://elsewhere.test/unmatched-thumbnail.jpg"></figure><!-- /wp:image -->
    <figure class="wp-block-gallery`)
  const report=await target.preview(data,'merge',choices)
  assert.equal((await target.apply(data,report.token,'merge',choices)).status,200)
  const {site}=target.state(), post=site.pages.find(p=>p.slug==='interview')
  assert.ok(post)
  const image=post.children[0].children?.find(b=>b.type==='image')
  assert.ok(image)
  assert.equal(image.src,'/uploads/front.jpg')
  assert.equal(image.alt,'Book cover')
  post.children.push({type:'tabs',id:'tabs',active:0,items:[{title:'First',text:'Visible'},{title:'Second',text:'Other <panel>'}]},
    {type:'custom-html',id:'html',html:'<script>hidden()</script><p>Keep <b>this</b></p>'})
  target.save(site)
  const xml=await (await target.call('wxr?category=news')).text()
  assert.match(xml,/<summary>Second<\/summary>.*Other &lt;panel&gt;/s)
  assert.match(xml,/Keep <strong>this<\/strong>/)
  assert.doesNotMatch(xml,/hidden\(\)|role="tab"|<script>|unmatched-thumbnail/)
})

const originalsXML=`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:wp="http://wordpress.org/export/1.2/" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:excerpt="http://wordpress.org/export/1.2/excerpt/">
<channel><wp:wxr_version>1.2</wp:wxr_version><wp:base_blog_url>https://old.test</wp:base_blog_url>
<item><wp:post_type>post</wp:post_type><wp:post_id>77</wp:post_id><wp:post_name>years</wp:post_name><wp:status>publish</wp:status><title>Two years</title>
<wp:postmeta><wp:meta_key>_thumbnail_id</wp:meta_key><wp:meta_value>12</wp:meta_value></wp:postmeta>
<content:encoded><![CDATA[<figure class="wp-block-gallery columns-2"><img class="wp-image-11" src="https://old.test/small-one.jpg"><img class="wp-image-12" src="https://old.test/small-two.jpg"></figure>
<img src="https://old.test/wp-content/uploads/2025/04/caf%C3%A9.jpeg">
<img class="wp-image-16" src="https://old.test/x.svg">
<img class="wp-image-17" src="https://old.test/y.jpg">]]></content:encoded></item>
<item><wp:post_type>post</wp:post_type><wp:post_id>78</wp:post_id><wp:post_name>restricted</wp:post_name><wp:status>private</wp:status><title>Restricted</title>
<content:encoded><![CDATA[<img class="wp-image-14" src="https://old.test/private.jpg">]]></content:encoded></item>
<item><wp:post_type>attachment</wp:post_type><wp:status>inherit</wp:status><wp:post_id>11</wp:post_id>
<wp:attachment_url>https://cdn.test/a/photo.jpg?ver=123</wp:attachment_url><title>First year</title>
<wp:postmeta><wp:meta_key>_wp_attached_file</wp:meta_key><wp:meta_value>2023/03/photo.jpg</wp:meta_value></wp:postmeta>
<wp:postmeta><wp:meta_key>_wp_attachment_image_alt</wp:meta_key><wp:meta_value>First alt</wp:meta_value></wp:postmeta>
<excerpt:encoded><![CDATA[<em>Spring</em>]]></excerpt:encoded><content:encoded><![CDATA[<p>First photo</p><script>alert(1)</script>]]></content:encoded></item>
<item><wp:post_type>attachment</wp:post_type><wp:status>inherit</wp:status><wp:post_id>12</wp:post_id>
<wp:attachment_url>https://old.test/wp-content/uploads/2024/05/photo.jpg</wp:attachment_url><title>Second year</title>
<wp:postmeta><wp:meta_key>_wp_attachment_image_alt</wp:meta_key><wp:meta_value>Second alt</wp:meta_value></wp:postmeta></item>
<item><wp:post_type>attachment</wp:post_type><wp:status>inherit</wp:status><wp:post_id>13</wp:post_id><wp:attachment_url>https://old.test/wp-content/uploads/2025/04/caf%C3%A9.jpeg</wp:attachment_url></item>
<item><wp:post_type>attachment</wp:post_type><wp:status>inherit</wp:status><wp:post_id>14</wp:post_id><wp:attachment_url>https://old.test/private.jpg</wp:attachment_url></item>
<item><wp:post_type>attachment</wp:post_type><wp:status>inherit</wp:status><wp:post_id>15</wp:post_id><wp:attachment_url>https://old.test/unreferenced.jpg</wp:attachment_url></item>
<item><wp:post_type>attachment</wp:post_type><wp:status>inherit</wp:status><wp:post_id>16</wp:post_id><wp:attachment_url>https://old.test/x.svg</wp:attachment_url></item>
<item><wp:post_type>attachment</wp:post_type><wp:status>inherit</wp:status><wp:post_id>17</wp:post_id><wp:attachment_url>https://old.test/y.jpg</wp:attachment_url>
<wp:postmeta><wp:meta_key>_wp_attached_file</wp:meta_key><wp:meta_value>../y.jpg</wp:meta_value></wp:postmeta></item>
</channel></rss>`

test('preview offers only eligible referenced originals, keeping path collisions and metadata explicit',async t=>{
  const {preview,state,db}=await setup(t)
  const before=state()
  const result=await preview(originalsXML)
  assert.equal(result.added,2,result.error)
  assert.ok(result.originals)
  assert.deepEqual(result.originals.map(record=>record.path),['2024/05/photo.jpg','2023/03/photo.jpg','2025/04/café.jpeg'])
  assert.deepEqual(result.originals[1],{id:'11',path:'2023/03/photo.jpg',kind:'image',unique:false,title:'First year',
    alt:'First alt',caption:'Spring',description:'First photo'})
  assert.doesNotMatch(JSON.stringify(result.originals),/cdn\.test|old\.test|alert|private\.jpg|unreferenced|x\.svg|y\.jpg/)
  assert.deepEqual(state(),before)
  assert.equal(db.prepare('SELECT count(*) AS n FROM media').get()!.n,0)
  const file=(path:string,size=100)=>({name:path.split('/').pop()!,size,webkitRelativePath:path.includes('/')?path:''})
  const directory=[file('uploads/2023/03/photo.jpg'),file('uploads/2024/05/photo.jpg'),file('uploads/2025/04/cafe\u0301.jpeg'),
    file('uploads/2024/08/photo.jpg'),file('uploads/private.jpg'),file('uploads/unreferenced.jpg'),file('uploads/x.svg')]
  const exact=matchOriginals(result.originals,directory)
  assert.deepEqual(exact.map(row=>row.file),[directory[1],directory[0],directory[2]])
  const loose=matchOriginals(result.originals,[file('photo.jpg'),file('café.jpeg')])
  assert.match(loose[0].reason!,/Ambiguous/)
  assert.match(loose[1].reason!,/Ambiguous/)
  assert.equal(loose[2].via,'Unique filename')
  assert.equal(matchOriginals(result.originals,[file('uploads/2020/01/photo.jpg')])[0].file,undefined)
  assert.match(matchOriginals(result.originals,[file('café.jpeg',9*1024*1024)])[2].reason!,/8 MiB/)
  assert.match(matchOriginals(result.originals,[{...file('café.jpeg'),type:'video/mp4'}])[2].reason!,/Different file type/)
  assert.match(matchOriginals(result.originals,[file('café.jpeg'),file('café.jpeg')])[2].reason!,/Ambiguous/)
  const relative=originalsXML.replace('https://old.test/wp-content/uploads/2025/04/caf%C3%A9.jpeg','/wp-content/uploads/2025/04/caf%C3%A9.jpeg?v=2')
  assert.deepEqual((await preview(relative)).originals,result.originals)
})

test('browser options prefix binds exact uploaded URLs to attachment IDs across retries and a confirmed import',async t=>{
  const {db,call,state,preview}=await setup(t)
  db.exec(`INSERT INTO media VALUES('/uploads/a.jpg','photo.jpg','image',0,0),('/uploads/b.jpg','photo.jpg','image',0,0),
    ('/uploads/bad.mp4','wrong.mp4','video',0,0)`)
  const initial=await preview(originalsXML,'merge',{filenames:true})
  assert.equal(initial.originals?.length,3)
  const options={originals:{11:'/uploads/a.jpg',12:'/uploads/b.jpg'},fields:['café']}
  const post=(data:object,token?:string)=>{
    const settings=Buffer.from(JSON.stringify(data))
    const headers={'x-transfer-options-length':String(settings.length)}
    if(token) Object.assign(headers,{'x-transfer-preview':token,'x-transfer-confirm':'merge'})
    return call(token?'import':'preview',Buffer.concat([settings,Buffer.from(originalsXML)]),headers)
  }
  const plan:Preview=await (await post(options)).json()
  assert.equal(plan.matched,3,plan.error)
  assert.deepEqual(plan.originals?.map(item=>item.id),['13'])
  assert.equal((await (await post(options)).json()).token,plan.token)
  assert.equal((await post({originals:{11:'/uploads/b.jpg',12:'/uploads/a.jpg'}},plan.token)).status,409)
  for(const originals of [{11:'https://old.test/x.jpg'},{12:'/images/coast.webp'}, {123:'/uploads/a.jpg'}, {17:'/uploads/a.jpg'}])
    assert.equal((await post({originals})).status,400)
  assert.equal((await post({originals:{12:'/uploads/bad.mp4'}})).status,409)
  assert.equal((await call('preview',originalsXML,{'x-transfer-options-length':'1048577'})).status,400)
  db.exec("UPDATE media SET trashed=1 WHERE src='/uploads/a.jpg'")
  assert.equal((await post(options,plan.token)).status,409)
  assert.equal(state().version,0)
  db.exec('UPDATE media SET trashed=0')
  assert.equal((await post(options,plan.token)).status,200)
  const page=state().site.pages.find(p=>p.slug==='years')
  assert.ok(page)
  assert.equal(page.featuredImage,'/uploads/b.jpg')
  assert.equal(page.imageAlt,'Second alt')
  const gallery=page.children[0].children?.find(b=>b.type==='gallery')
  assert.ok(gallery?.items)
  assert.deepEqual(gallery.items.map(item=>item.src),['/uploads/a.jpg','/uploads/b.jpg'])
  assert.equal(gallery.items[0].caption,'Spring')
  assert.equal(state().hasRelease,false)
  assert.equal((await preview(originalsXML)).originals?.length,0)
})

const menuItem=(id:number,order:number,parent:number,title:string,kind:string,object:string,target:number,url='',extra:Record<string,string>={})=>{
  const metadata={type:kind,object,object_id:target,menu_item_parent:parent,url,...extra}
  return `<item><title>${title}</title><wp:post_type>nav_menu_item</wp:post_type><wp:post_id>${id}</wp:post_id>
    <wp:menu_order>${order}</wp:menu_order><wp:status>publish</wp:status><category domain="nav_menu" nicename="main">Main</category>
    ${Object.entries(metadata).map(([key,value])=>'<wp:postmeta><wp:meta_key>_menu_item_'+key+'</wp:meta_key><wp:meta_value><![CDATA['+value+']]></wp:meta_value></wp:postmeta>').join('')}</item>`
}
const customItem=(id:number,parent:number,url:string,label='Visit')=>menuItem(id,id,parent,label,'custom','custom',id,url)
const menuFile=(rows:string)=>`<rss><channel><wp:wxr_version>1.2</wp:wxr_version><wp:base_blog_url>https://old.test</wp:base_blog_url>
  <wp:term><wp:term_id>20</wp:term_id><wp:term_taxonomy>nav_menu</wp:term_taxonomy><wp:term_slug>main</wp:term_slug><wp:term_name>Studio menu</wp:term_name></wp:term>
  ${rows}</channel></rss>`

const wpPage=(id:number,title:string,path:string,parent=0,body='')=>`<item><title>${title}</title>
  <wp:post_type>page</wp:post_type><wp:post_id>${id}</wp:post_id><wp:post_parent>${parent}</wp:post_parent>
  <wp:status>publish</wp:status><wp:post_name>${path.split('/').at(-1)}</wp:post_name>
  <link>https://old.test/${path}/</link><content:encoded><![CDATA[${body}]]></content:encoded></item>`
const teamPages=wpPage(1,'Services','services')+wpPage(2,'Careers','careers')+
  wpPage(3,'Services team','services/team',1)+wpPage(4,'Careers team','careers/team',2)+
  wpPage(5,'Openings','careers/team/openings',4)+wpPage(6,'Directory','directory',0,'<p><a href="/careers/team/">Team</a></p>')

test('WXR blocks distinct Team pages before a child or link can be redirected to the wrong parent',async t=>{
  const {preview,apply,state,db}=await setup(t)
  const before=state()
  const file=menuFile(teamPages)
  const plan=await preview(file)
  assert.equal(plan.added,0,JSON.stringify(plan.entries))
  assert.equal(plan.token,undefined)
  assert.match(JSON.stringify(plan.blocked),/Services team.*services\/team.*Careers team.*careers\/team/)
  assert.match(JSON.stringify(plan.blocked?.children),/Openings/)
  assert.match(JSON.stringify(plan.blocked?.links),/Directory/)
  const response=await apply(file,'direct')
  assert.equal(response.status,409)
  assert.match((await response.json()).error,/conflict/i)
  assert.deepEqual(state(),before)
  assert.deepEqual(db.prepare('SELECT * FROM comments').all(),[])
})

test('all conflicting WXR sources, descendants, links and menus appear before media or confirmation',async t=>{
  const {preview,apply,state,db}=await setup(t)
  const before=state()
  const first=Array.from({length:21},(_,i)=>wpPage(100+i,'Page '+i,'page-'+i)).join('')
  const extra=wpPage(7,'Job details','careers/team/openings/details',5,
    '<p><a href="/?page_id=3">Services</a> <a href="/?p=4">Careers</a></p><img class="wp-image-40" src="/photo.jpg">')
    .replace('</item>','<wp:comment><wp:comment_approved>1</wp:comment_approved><wp:comment_content>Comment</wp:comment_content>'+
      '<wp:comment_date_gmt>2024-01-01 12:00:00</wp:comment_date_gmt></wp:comment></item>')
  const file=menuFile(first+extra+teamPages+wpPage(8,'News page','news')+
    wpPage(9,'News post','2024/news').replace('>page<','>post<')+
    menuItem(10,1,0,'Services menu','post_type','page',3)+customItem(11,0,'/careers/team/','Careers menu')+
    navigationRecord(12,navigationLink({kind:'post-type',type:'page',id:4,label:'Team block link'})+
      navigationLink({url:'/careers/team/openings/',label:'Openings block link'}))+
    '<item><wp:post_type>attachment</wp:post_type><wp:status>inherit</wp:status><wp:post_id>40</wp:post_id>'+
    '<wp:attachment_url>https://old.test/photo.jpg</wp:attachment_url></item>')
  const opts={menus:true,comments:true}
  const plan=await preview(file,'merge',opts)
  assert.ok(plan.blocked)
  assert.equal(plan.blocked.conflicts.length,2)
  assert.match(JSON.stringify(plan.blocked.conflicts[1]),/News page.*News post/)
  assert.match(plan.blocked.children.join(' '),/Openings.*Job details/)
  assert.match(plan.blocked.links.join(' '),/Job details.*#3.*Job details.*#4.*Directory.*careers\/team/)
  assert.match(plan.blocked.menus.join(' '),/Services menu.*Careers menu.*Team block link.*Openings block link/)
  assert.deepEqual((await preview(file)).blocked,plan.blocked)
  assert.deepEqual(plan.originals,[])
  assert.equal(plan.token,undefined)
  assert.equal((await apply(file,'direct','merge',opts)).status,409)
  assert.deepEqual(state(),before)
  assert.deepEqual(db.prepare('SELECT * FROM comments').all(),[])
})

test('a repeat uses its source and ID after a rename, while unverified matches block the merge',async t=>{
  const {preview,apply,state,save}=await setup(t,'studio')
  const row=wpPage(4,'Careers team','careers/team')
  const file=menuFile(row)
  assert.equal((await apply(file,(await preview(file)).token)).status,200)
  const {site}=state(),team=site.pages.at(-1)!
  team.slug='our-team'
  save(site)
  const repeat=menuFile(row+wpPage(5,'Openings','careers/team/openings',4,'<p><a href="/careers/team/">Our team</a></p>'))
  const plan=await preview(repeat)
  assert.equal(plan.skipped,1)
  assert.equal(plan.added,1)
  assert.equal((await apply(repeat,plan.token)).status,200)
  const child=state().site.pages.at(-1)!
  assert.equal(child.parentId,team.id)
  assert.equal(child.children[0].children?.at(-1)?.marks?.[0].href,'/our-team')
  const occupied=menuFile(wpPage(4,'Other team','our-team'))
  for(const source of [occupied.replaceAll('old.test','other.test'),occupied.replace('>4</wp:post_id>','>0</wp:post_id>'),
    occupied.replace('<wp:base_blog_url>https://old.test</wp:base_blog_url>',''),
    occupied.replace('>4</wp:post_id>','>7</wp:post_id>'),
    occupied.replace('<wp:post_id>4</wp:post_id>','')]) {
    const blocked=await preview(source)
    assert.match(JSON.stringify(blocked.blocked),/Careers team.*Other team/)
    assert.equal(blocked.token,undefined)
  }
  const existing=await preview(menuFile(wpPage(6,'WordPress studio','studio')))
  assert.match(JSON.stringify(existing.blocked),/Studio.*WordPress studio/)
  assert.equal((await preview(repeat)).skipped,2)
})

test('ambiguous WordPress destinations and reserved slugs cannot accept an import',async t=>{
  const {preview,apply,state,save}=await setup(t)
  const row=wpPage(4,'Team','team')
  const file=menuFile(row)
  assert.equal((await apply(file,(await preview(file)).token)).status,200)
  const {site}=state()
  site.pages.push({type:'page',slug:'team-copy',title:'Other team',id:'copy',wordpressId:site.pages.at(-1)!.wordpressId,children:[]})
  save(site)
  assert.match((await preview(file)).blocked!.conflicts[0].reason,/Multiple draft entries/)
  assert.match((await preview(menuFile(wpPage(5,'Admin','admin')))).blocked!.conflicts[0].reason,/reserved/)
  const duplicate=menuFile(wpPage(6,'One','one')+wpPage(7,'Two','two').replace('/two/','/one/'))
  assert.match((await preview(duplicate)).blocked!.conflicts[0].reason,/Repeated source URL/)
})

const menusFixture=menuFile(`
  <wp:category><wp:term_id>5</wp:term_id><wp:category_nicename>updates</wp:category_nicename><wp:cat_name>Updates</wp:cat_name></wp:category>
  <wp:term><wp:term_id>7</wp:term_id><wp:term_taxonomy>genre</wp:term_taxonomy><wp:term_slug>modern</wp:term_slug><wp:term_name>Modern</wp:term_name></wp:term>
  <item><wp:post_id>1</wp:post_id><wp:post_type>post</wp:post_type><title>Entry</title><link>https://old.test/2020/story/</link>
  <wp:status>publish</wp:status><category domain="category" nicename="updates">Updates</category><category domain="genre" nicename="modern">Modern</category></item>
  <item><wp:post_id>2</wp:post_id><wp:post_type>page</wp:post_type><title>Locked</title><link>https://old.test/locked</link><wp:status>private</wp:status></item>
  <item><wp:post_id>3</wp:post_id><wp:post_type>page</wp:post_type><title>Studio</title><wp:status>draft</wp:status></item>
  <item><wp:post_id>4</wp:post_id><wp:post_type>wp_navigation</wp:post_type><title>Unsupported</title></item>
  <item><wp:post_id>8</wp:post_id><wp:post_type>page</wp:post_type><title>Read me</title><wp:status>publish</wp:status></item>
  ${menuItem(12,2,11,'','taxonomy','category',5)}
  ${menuItem(13,3,12,'','taxonomy','genre',7)}
  ${menuItem(14,4,0,'Outside','custom','custom',14,'https://example.org/visit?a=1&b=2',{target:'_blank',xfn:'friend nofollow'})
    .replace('</title>','</title><excerpt:encoded>Hint</excerpt:encoded><content:encoded>Read on</content:encoded>')}
  ${menuItem(11,1,0,'','post_type','post',1)}
  ${menuItem(15,5,0,'Secret label','post_type','page',2)}
  ${menuItem(16,6,0,'Conflict label','post_type','page',3)}
  ${customItem(17,15,'https://example.org/hidden')}
  ${customItem(18,0,'https://old.test/2020/story/#section','Chapter')}
  ${customItem(19,0,'https://old.test/locked')}
  ${customItem(20,0,'javascript:alert(1)')}
  ${customItem(21,0,'https://user:secret@example.org/')}
  ${customItem(22,0,'https://example.org/?access_%74oken=secret')}
  ${customItem(23,0,'//example.org/')}
  ${menuItem(24,24,0,'','post_type','page',8)}
`)

test('classic menu import is opt-in, resolves public entries and mapped archives, and preserves active navigation',async t=>{
  const {preview,apply,state,save}=await setup(t)
  const {site}=state()
  const saved={id:'old',name:'Keep',items:[{id:'untouched',text:'Home',url:'/'}]}
  site.menus=[saved]
  site.primaryMenu=saved.id
  save(site)
  const initial=await preview(menusFixture)
  assert.equal(initial.blockMenus,1)
  assert.equal(initial.mapping?.menuCount,14)
  assert.equal(initial.menuLinks,0)
  const options={menus:true,taxonomies:{genre:':create'}}
  assert.equal((await apply(menusFixture,initial.token,'merge',options)).status,409)
  const plan=await preview(menusFixture,'merge',options)
  assert.deepEqual(plan.menus,['Studio menu'],plan.error)
  assert.equal(plan.skippedLinks,8)
  assert.equal((await apply(menusFixture,plan.token,'merge',options)).status,200)
  const next=state().site
  assert.equal(next.primaryMenu,'old')
  assert.deepEqual(next.menus![0],saved)
  const links=next.menus![1].items
  assert.deepEqual(links.map(i=>[i.depth,i.text,i.url]),[
    [0,'Entry','/entry'],[1,'Updates','/category/updates'],[2,'Modern','/taxonomy/genre/modern'],
    [0,'Outside','https://example.org/visit?a=1&b=2'],[0,'Chapter','/entry#section'],[0,'Read me','/read-me']])
  assert.equal(links[0].entryId,next.pages.find(p=>p.title==='Entry')?.id)
  assert.equal(links[4].entryId,links[0].entryId)
  assert.deepEqual([links[3].external,links[3].title,links[3].description,links[3].rel],[true,'Hint','Read on','friend nofollow'])
  const repeat=await preview(menusFixture,'merge',{menus:true})
  assert.equal(repeat.existingMenus,1)
  assert.equal(repeat.menuLinks,0)
})

test('classic menu-only imports skip duplicate IDs, siblings, cycles, missing parents and seventh-level items',async t=>{
  const {preview,apply,state}=await setup(t)
  const body=menuFile(Array.from({length:7},(_,i)=>customItem(i+1,i,'#level-'+i)).join('')+
    customItem(8,9,'#cycle')+customItem(9,8,'#cycle')+customItem(10,20,'#orphan')+
    customItem(11,0,'#level-0')+customItem(12,0,'#duplicate')+customItem(12,0,'#also-duplicate'))
  const opts={menus:true}
  const plan=await preview(body,'merge',opts)
  assert.equal(plan.added,0)
  assert.equal(plan.menuLinks,6,plan.error)
  assert.equal((await apply(body,plan.token,'merge',opts)).status,200)
  assert.deepEqual(state().site.menus![0].items.map(i=>i.depth),[0,1,2,3,4,5])
  assert.ok(!state().site.primaryMenu)
  assert.equal((await preview(body,'merge',opts)).menuLinks,0)
  const ambiguous=menusFixture.replace('<wp:post_id>2</wp:post_id>','<wp:post_id>1</wp:post_id>')
    .replace('Studio menu','Ambiguous')
  const result=await preview(ambiguous,'merge',opts)
  assert.match(result.blocked!.conflicts[0].reason,/WordPress ID 1/)
  const conflict=menusFixture.replace('<title>Locked</title>','<title>Entry</title>').replace('Studio menu','Conflicting')
  const hidden=await preview(conflict,'merge',opts)
  assert.match(hidden.blocked!.conflicts[0].reason,/slug .entry/)
})

test('WXR classic menus round-trip through stable WordPress relations and respect export filters',async t=>{
  const source=await setup(t), target=await setup(t)
  const opts={menus:true,taxonomies:{genre:':create'}}
  const plan=await source.preview(menusFixture,'merge',opts)
  assert.equal((await source.apply(menusFixture,plan.token,'merge',opts)).status,200)
  const {site}=source.state()
  site.menus![0].items.push({id:'hidden',entryId:site.pages.find(p=>p.title==='Locked')?.id,url:'/locked',text:'Confidential'},
    {id:'child',url:'https://example.org/hidden',text:'Hidden child',depth:1},
    {id:'sensitive',url:'https://example.org/?token=secret',text:'Token'})
  source.save(site)
  assert.doesNotMatch(await (await source.call('wxr')).text(),/nav_menu|_menu_item/)
  const limited:ExportReport=await (await source.call('wxr-preview?menus=1&type=page')).json()
  assert.equal(limited.menuLinks,2)
  assert.equal(limited.skippedLinks,7)
  const query='?menus=1&taxonomies=1&status=publish'
  const exported:ExportReport=await (await source.call('wxr-preview'+query)).json()
  assert.deepEqual(exported.menus,['Studio menu'])
  assert.equal(exported.menuLinks,6)
  const body=await (await source.call('wxr'+query)).text()
  assert.doesNotMatch(body,/Confidential|Hidden child|\?token=secret/)
  assert.equal(body.match(/<wp:post_type>nav_menu_item/g)?.length,6)
  assert.match(body,/_menu_item_menu_item_parent/)
  const round=await target.preview(body,'merge',opts)
  assert.equal(round.menuLinks,6,round.error)
  assert.equal((await target.apply(body,round.token,'merge',opts)).status,200)
  const links=(items:MenuItem[])=>items.map(({id,entryId,...item})=>item)
  assert.deepEqual(links(target.state().site.menus![0].items),links(site.menus![0].items.slice(0,6)))
})

test('Gutenberg class names round-trip without editor classes or malformed CSS tokens',async t=>{
  const source=await setup(t), target=await setup(t)
  const body=wpBody(layoutMarkup.replace('wp-block-group"','wp-block-group is-layout-flow project-shell alignwide"')
    .replace('"level":3','"level":3,"className":"heading--intro heading--intro custom_2 1bad x>y wp-block-heading has-text-align-center is-style-wide"')
    .replace('<p style="margin','<p class="lede" style="margin')
    .replace('wp-block-button"','wp-block-button cta"').replace('wp-block-table"','wp-block-table price-table"'))
  const plan=await source.preview(body)
  assert.equal((await source.apply(body,plan.token)).status,200)
  const xml=await (await source.call('wxr?type=post')).text()
  assert.match(xml,/class="wp-block-heading has-text-align-center heading--intro custom_2"/)
  assert.match(xml,/"className":"project-shell"/)
  assert.doesNotMatch(xml,/1bad|is-layout-flow|is-style-wide|alignwide|x>y/)
  const round=await target.preview(xml)
  assert.equal((await target.apply(xml,round.token)).status,200)
  const blocks=importedBody(target), group=blocks.find(b=>b.name==='Group')
  assert.ok(group)
  const [heading,columns]=children(group), [lede,buttons]=children(children(columns)[0])
  assert.deepEqual([group,heading,lede,children(buttons)[0],blocks.at(-1)!].map(b=>b.cssClass),
    ['project-shell','heading--intro custom_2','lede','cta','price-table'])
})


const reusableFile=(rows:string)=>`<rss><channel><wp:wxr_version>1.2</wp:wxr_version><wp:base_blog_url>https://old.test</wp:base_blog_url>${rows}</channel></rss>`
const reusableItem=(id:number,body:string,type='wp_block',status='publish',extra='')=>`<item><title>Design ${id}</title>
  <wp:post_type>${type}</wp:post_type><wp:post_id>${id}</wp:post_id><wp:status>${status}</wp:status>${extra}
  <content:encoded><![CDATA[${body}]]></content:encoded></item>`
const ref=(id:number)=>'<!-- wp:block {"ref":'+id+'} /-->'

test('WXR reusable blocks import editable synced designs, local media and rewritten links with unique copies',async t=>{
  const {db,preview,apply,state}=await setup(t)
  seed(db)
  const rows=reusableItem(101,'<p>Start</p><div class="wp-block-group">'+ref(11)+'</div>'+ref(11),'page')+
    reusableItem(11,'<p><a href="https://old.test/?page_id=101#here">Go</a></p><img src="/uploads/front.jpg" alt="A cover">')
  const source=reusableFile(rows)
  const initial=state(), plan=await preview(source)
  assert.equal(plan.patterns,1,plan.error)
  assert.equal(plan.linkedPatterns,2)
  assert.equal(plan.rewritten,1)
  assert.equal(plan.matched,1)
  assert.deepEqual(initial,state())
  assert.equal((await apply(source,plan.token)).status,200)
  const {site,hasRelease}=state(), pattern=site.patterns!.at(-1)
  assert.ok(pattern?.wordpressId)
  assert.equal(hasRelease,false)
  assert.equal(pattern.kind,'synced')
  assert.match(pattern.wordpressId,/^[a-f0-9]{24}:11$/)
  const [,start,group,last]=site.pages.at(-1)!.children[0].children!
  assert.equal(start.text,'Start')
  assert.ok(group.children && last.children)
  assert.equal(group.children[0].syncId,pattern.id)
  assert.equal(last.syncId,pattern.id)
  assert.notEqual(children(group.children[0])[0].id,last.children[0].id)
  assert.equal(last.children[0].marks?.[0].href,'/design-101#here')
  assert.equal(last.children[1].src,'/uploads/front.jpg')
  const repeat=await preview(source)
  assert.equal(repeat.patterns,0)
  assert.equal(repeat.keptPatterns,1)
  assert.equal(repeat.added,0)
  const more=reusableFile(rows+reusableItem(102,ref(11),'page'))
  const next=await preview(more)
  assert.equal(next.linkedPatterns,1)
  assert.equal((await apply(more,next.token)).status,200)
  assert.equal(state().site.pages.at(-1)!.children[0].children?.[1].syncId,pattern.id)
})

test('WXR pattern-only imports survive local edits and never reuse missing or altered definitions by ID',async t=>{
  const {preview,apply,state,save}=await setup(t)
  const row=reusableItem(11,'<p>Original</p>')
  const source=reusableFile(row), plan=await preview(source)
  assert.equal(plan.added,0)
  assert.equal((await apply(source,plan.token)).status,200)
  const {site}=state()
  site.patterns!.at(-1)!.children[0].text='Private changes'
  save(site)
  const more=reusableFile(row+reusableItem(101,ref(11)+ref(12),'page'))
  const next=await preview(more)
  assert.equal(next.keptPatterns,1)
  assert.equal(next.detachedPatterns,1)
  assert.equal(next.missingPatterns,1)
  assert.equal((await apply(more,next.token)).status,200)
  const after=state().site
  assert.equal(after.patterns!.at(-1)!.children[0].text,'Private changes')
  const [,copy]=after.pages.at(-1)!.children[0].children!
  assert.equal(copy.text,'Original')
  assert.equal(copy.syncId,undefined)
  const missing=await preview(reusableFile(reusableItem(102,ref(11),'page')))
  assert.equal(missing.missingPatterns,1)
})

test('WXR ignores protected, duplicate and overridden references, breaks cycles and detaches nested or unsynced copies',async t=>{
  const {preview,apply,state}=await setup(t)
  const body=[11,12,13,14,15,16,17].map(ref).join('')+
    '<!-- wp:block {"ref":16,"content":{"headline":"Secret override"}} /--><!-- wp:block {bad} /-->'
  const source=reusableFile(reusableItem(101,body,'page')+
    reusableItem(11,'Secret draft','wp_block','draft')+
    reusableItem(12,'Secret password','wp_block','publish','<wp:post_password>Secret</wp:post_password>')+
    reusableItem(13,'Secret private','wp_block','private')+reusableItem(14,'Secret A')+reusableItem(14,'Secret B')+
    reusableItem(15,'<p>Outer</p>'+ref(16)+ref(15))+
    reusableItem(16,'<p>Inner</p>')+
    reusableItem(17,'<p>Static</p>','wp_block','publish','<wp:postmeta><wp:meta_key>wp_pattern_sync_status</wp:meta_key><wp:meta_value>unsynced</wp:meta_value></wp:postmeta>'))
  const plan=await preview(source)
  assert.equal(plan.patterns,3,plan.error)
  assert.equal(plan.skippedPatterns,5)
  assert.equal(plan.localPatterns,1)
  assert.equal(plan.detachedPatterns,2)
  assert.equal(plan.missingPatterns,6)
  assert.equal(plan.malformedBlocks,1)
  assert.equal((await apply(source,plan.token)).status,200)
  const {site}=state()
  assert.doesNotMatch(JSON.stringify([plan,site]),/Secret/)
  const [,outer,inner,local]=site.pages.at(-1)!.children[0].children!
  assert.ok(outer.syncId && inner.syncId)
  assert.ok(outer.children)
  assert.equal(outer.children[1].text,'Inner')
  assert.equal(outer.children[1].syncId,undefined)
  assert.equal(local.syncId,undefined)
  assert.equal(local.text,'Static')
})

test('nested and high-fanout WXR pattern limits are checked in preview before saving',async t=>{
  const {preview,state}=await setup(t)
  const before=state()
  const chain=Array.from({length:9},(_,i)=>reusableItem(i+1,i?ref(i):'Hello'))
  for(const rows of [chain.join(''),chain.reverse().join('')]) {
    assert.match((await preview(reusableFile(rows))).error!,/eight levels/)
  }
  const large=reusableFile(reusableItem(1,'<p>'+'x'.repeat(128*1024)+'</p>')+reusableItem(2,ref(1).repeat(65),'page'))
  assert.match((await preview(large)).error!,/8 MiB/)
  assert.deepEqual(state(),before)
})

const patternJSON=(content:unknown,extra:object={})=>JSON.stringify({__file:'wp_block',title:'My pattern',content,syncStatus:'',...extra})

test('WordPress pattern conversion previews an inert, validated local design without changing the library',async t=>{
  const {call,state,db}=await setup(t)
  seed(db)
  const before=state()
  const input=patternJSON(`<!-- wp:group {"layout":{"type":"flex"}} --><div class="wp-block-group">
    <h2 id="greeting">Hi <em>there</em></h2>
    <p><a href="javascript:unsafe()">No</a> <a href="/learn">Learn</a></p>
    <img src="/uploads/front.jpg" alt="Library">
    <img src="https://outside.test/uploads/back.jpg" alt="Remote">
    <img src="https://user:secret@outside.test/image.png">
    <script>unsafe()</script><iframe src="https://outside.test/iframe"></iframe>
    <!-- wp:block {"ref":1} /--></div><!-- /wp:group -->`,{id:'existing',syncId:'existing',name:'Override'})
  const response=await call('pattern-preview',input)
  const {pattern,report,error}:PatternResult=await response.json()
  assert.equal(response.status,200,error)
  assert.equal(pattern.kind,'synced')
  assert.notEqual(pattern.id,'existing')
  assert.equal(pattern.name,'My pattern')
  assert.equal(report.matched,1)
  assert.equal(report.unmatched,2)
  assert.equal(report.unsupportedBlocks,1)
  const root=pattern.children[0]
  assert.ok(root.children)
  assert.equal(root.layoutMode,'row')
  assert.equal(root.children[0].anchor,'greeting')
  assert.equal(root.children[1].marks?.[0].href,'/learn')
  assert.equal(root.children[2].src,'/uploads/front.jpg')
  assert.equal(root.children[3].type,'link')
  assert.doesNotMatch(JSON.stringify(pattern),/secret|unsafe|iframe|javascript|script>|"syncId"|existing/)
  assert.deepEqual(state(),before)
  const second:PatternResult=await (await call('pattern-preview',input)).json()
  assert.notEqual(second.pattern.id,pattern.id)
  assert.notEqual(second.pattern.children[0].id,root.id)
})

test('WordPress pattern JSON and its export are administrator only, bounded and reject unsupported data',async t=>{
  const {call,state}=await setup(t)
  const before=state()
  const basic=patternJSON('<p>Example</p>')
  assert.equal((await call('pattern-preview',basic,{role:'editor'})).status,403)
  assert.equal((await call('pattern?id=test&version=0',undefined,{role:'editor'})).status,403)
  for(const source of ['bad json','[]','{}',patternJSON('<p>Example</p>',{__file:'other'}),
    patternJSON('<p>Example</p>',{syncStatus:'surprise'}),patternJSON('<script>alert(1)</script>'),
    patternJSON('<!-- wp:block {"ref":42} /-->'),patternJSON({}),patternJSON('text',{title:{}})]) {
    assert.equal((await call('pattern-preview',source)).status,400,source)
  }
  assert.equal((await call('pattern-preview',patternJSON('a'.repeat(1024*1024+1)))).status,413)
  assert.equal((await call('pattern?id=unknown&version=0')).status,404)
  assert.equal((await call('pattern?id=unknown&version=5')).status,409)
  assert.deepEqual(state(),before)
})

test('WordPress pattern export preserves sync modes, grouped blocks and opt-in active media while omitting unsupported content',async t=>{
  const {call,db,state,save}=await setup(t)
  seed(db)
  db.exec("UPDATE media SET trashed=1 WHERE src='/uploads/back.jpg'")
  for(const mode of ['','unsynced','partial']) {
    const source=patternJSON('<h2>First</h2><p>Two <strong>bold</strong></p><img src="/uploads/front.jpg">',{syncStatus:mode})
    const {pattern}:PatternResult=await (await call('pattern-preview',source)).json()
    assert.equal(pattern.kind,mode?'pattern':'synced')
    const {site}=state()
    pattern.children[0].children!.push({type:'paragraph',text:'Hidden',hidden:true,id:'hidden'+mode},
      {type:'image',src:'/uploads/back.jpg',id:'back'+mode},{type:'post-title',id:'title'+mode})
    site.patterns ||= []
    site.patterns.push(pattern)
    save(site)
    const {version}=state()
    const path='pattern?id='+pattern.id+'&version='+version
    const noMedia:WPPatternResult=await (await call(path)).json()
    assert.equal(noMedia.pattern.__file,'wp_block',noMedia.error)
    assert.equal(noMedia.pattern.syncStatus,mode?'unsynced':'')
    assert.equal(noMedia.pattern.title,pattern.name)
    assert.equal(noMedia.report.unsupportedBlocks,2)
    assert.doesNotMatch(noMedia.pattern.content,/uploads|Hidden|post-title|syncKey/)
    const exported:WPPatternResult=await (await call(path+'&media=1')).json()
    assert.match(exported.pattern.content,/<!-- wp:group/)
    assert.match(exported.pattern.content,/<!-- wp:heading/)
    assert.match(exported.pattern.content,/<strong>bold<\/strong>/)
    assert.match(exported.pattern.content,/uploads\/front.jpg/)
    assert.doesNotMatch(exported.pattern.content,/back.jpg|Hidden|post-title/)
    assert.equal(exported.report.unmatched,1)
    const converted:PatternResult=await (await call('pattern-preview',JSON.stringify(exported.pattern))).json()
    assert.equal(converted.report.matched,1)
    assert.equal(converted.pattern.kind,pattern.kind)
    assert.notEqual(converted.pattern.id,pattern.id)
    assert.equal(state().version,version)
  }
})

const navigationRecord=(id:number,body:string,status='publish',extra='')=>reusableItem(id,body,'wp_navigation',status,extra)
const navigationRef=(id:number)=>'<!-- wp:navigation {"ref":'+id+',"overlayMenu":"always"} /-->'
const navigationLink=(attrs:object)=>'<!-- wp:navigation-link '+JSON.stringify(attrs)+' /-->'
const submenu=(attrs:object,body:string)=>'<!-- wp:navigation-submenu '+JSON.stringify(attrs)+' -->'+body+'<!-- /wp:navigation-submenu -->'

test('block-theme navigation imports on opt-in with safe nested links and references on newly imported entries',async t=>{
  const {state,save,preview,apply}=await setup(t)
  const {site}=state()
  site.menus=[{id:'original',name:'Primary',items:[]}]
  site.primaryMenu='original'
  save(site)
  const before=state(), opts={menus:true}
  const source=reusableFile(`<wp:category><wp:term_id>52</wp:term_id><wp:category_nicename>books</wp:category_nicename><wp:cat_name>Books</wp:cat_name></wp:category>`+
    navigationRecord(51,'<!-- wp:home-link /-->'+submenu({kind:'post-type',type:'post',id:101,label:'<b>Journal</b>'},
      submenu({kind:'taxonomy',type:'category',id:52},navigationLink({label:'Info',url:'https://example.org/info',kind:'custom',
        rel:'me nofollow',title:'Details',description:'Read <i>more</i>',opensInNewTab:true})))+
      '<!-- wp:core/navigation-link {"label":"Chapter","url":"https://old.test/story/#start"} --><!-- /wp:core/navigation-link -->')+
    reusableItem(101,'<p>Top</p><div class="wp-block-group">'+navigationRef(51)+'</div><p>End</p>','post','publish',
      '<link>https://old.test/story/</link><category domain="category" nicename="books">Books</category>'))
  const disabled=await preview(source)
  assert.equal(disabled.mapping?.blockMenus,1)
  assert.deepEqual(disabled.menus,[])
  assert.equal(disabled.menuReferences,0)
  assert.equal((await apply(source,disabled.token,'merge',opts)).status,409)
  const plan=await preview(source,'merge',opts)
  assert.deepEqual(plan.menus,['Design 51'],plan.error)
  assert.equal(plan.menuLinks,5)
  assert.equal(plan.skippedLinks,0)
  assert.equal(plan.menuReferences,1)
  assert.deepEqual(state(),before)
  assert.equal((await apply(source,plan.token,'merge',opts)).status,200)
  const next=state().site,menu=next.menus![1],entry=next.pages.at(-1)
  assert.ok(entry)
  assert.equal(next.primaryMenu,'original')
  assert.deepEqual(next.menus![0],site.menus![0])
  assert.deepEqual(menu.items.map(item=>[item.depth,item.text,item.url]),[
    [0,'Home','/'],[0,'Journal','/design-101'],[1,'Books','/category/books'],[2,'Info','https://example.org/info'],[0,'Chapter','/design-101#start']])
  assert.equal(menu.items[1].entryId,entry.id)
  assert.equal(menu.items[4].entryId,entry.id)
  assert.deepEqual([menu.items[3].external,menu.items[3].rel,menu.items[3].title,menu.items[3].description],[true,'me nofollow','Details','Read more'])
  const nav=children(children(entry.children[0])[2])[0]
  assert.equal(nav.menuId,menu.id)
  assert.equal(nav.type,'nav')
  assert.equal(nav.collapse,'always')
  const repeat=await preview(source.replace('</channel>',reusableItem(102,navigationRef(51),'page')+'</channel>'),'merge',opts)
  assert.equal(repeat.existingMenus,1)
  assert.equal(repeat.menuReferences,0)
  assert.equal(repeat.missingMenuReferences,1)
})

test('protected navigation, skipped destinations, ambiguous records and missing references cannot attach to local menus',async t=>{
  const {preview,apply,state}=await setup(t)
  const previous=reusableFile(reusableItem(16,'','page','publish','<wp:post_name>studio</wp:post_name>'))
  assert.equal((await apply(previous,(await preview(previous)).token)).status,200)
  const opts={menus:true},hidden=navigationLink({url:'https://secret.example/hidden',label:'Sensitive'})
  const menu=submenu({kind:'post-type',type:'page',id:15,url:'https://example.org',label:'Sensitive'},hidden)+
    navigationLink({kind:'post-type',type:'page',id:16,url:'https://example.org'})+
    navigationLink({label:'Unsafe',url:'javascript:bad()'})+navigationLink({url:'https://user:password@site.test/'})+
    navigationLink({url:'https://example.org/?access_token=secret'})+'<!-- wp:page-list /--><!-- wp:search /-->'+
    '<!-- wp:navigation-link {bad} /-->'+navigationLink({url:'#safe',label:'Safe',rel:'opener'})
  const source=reusableFile(navigationRecord(1,menu)+navigationRecord(2,hidden,'private')+
    navigationRecord(3,hidden,'publish','<wp:post_password>secret</wp:post_password>')+
    navigationRecord(4,hidden)+navigationRecord(4,hidden)+navigationRecord(5,'<!-- wp:navigation-submenu -->'+hidden)+
    reusableItem(15,'','page','private')+reusableItem(16,'','page','publish','<wp:post_name>studio</wp:post_name>')+
    reusableItem(21,[2,3,4,5,6].map(navigationRef).join('')+
      '<!-- wp:navigation {"ref":88} --><p>Sensitive fallback</p><!-- /wp:navigation --><p>After</p>','page'))
  const report=await preview(source,'merge',opts)
  assert.equal(report.skippedBlockMenus,5,report.error)
  assert.equal(report.missingMenuReferences,6)
  assert.equal(report.menuLinks,1)
  assert.equal(report.skippedLinks,11)
  assert.equal((await apply(source,report.token,'merge',opts)).status,200)
  const {site}=state()
  assert.equal(site.menus![0].items[0].rel,undefined)
  assert.equal(site.pages.at(-1)!.children[0].children?.at(-1)!.text,'After')
  assert.doesNotMatch(JSON.stringify([site.menus,site.pages.at(-1),report]),/Sensitive|secret|password|Unsafe|fallback|menuId/)
})

test('block menu-only imports promote label-only submenus in order, retaining the six-level source bound',async t=>{
  const {preview,state,apply}=await setup(t)
  const opts={menus:true}
  const link=(index:number)=>navigationLink({label:'Item '+index,url:'#item-'+index})
  let deep=link(7)
  for(let n=6;n>1;n--) deep=submenu({label:'Level '+n},link(n)+deep)
  const source=reusableFile(navigationRecord(51,link(1)+submenu({label:'Group'},link(1)+deep)+link(8)))
  const plan=await preview(source,'merge',opts)
  assert.equal(plan.added,0)
  assert.equal(plan.promotedSubmenus,6)
  assert.equal(plan.menuLinks,6,plan.error)
  assert.equal((await apply(source,plan.token,'merge',opts)).status,200)
  const {site}=state()
  assert.deepEqual(site.menus![0].items.map(i=>i.text),[1,2,3,4,5,8].map(n=>'Item '+n))
  assert.ok(site.menus![0].items.every(i=>i.depth===0))
  assert.ok(!site.primaryMenu)
})

test('classic and block menus share the name check and no stale ID or partial import is used on overflow',async t=>{
  const {state,preview,apply}=await setup(t)
  const opts={menus:true}, link=(n:number)=>navigationLink({url:'#item-'+n,label:'Item '+n})
  const collision=menuFile(navigationRecord(11,link(1)).replace('Design 11','Studio menu')+
    customItem(12,0,'#classic','Classic')+reusableItem(15,navigationRef(11),'page'))
  const both=await preview(collision,'merge',opts)
  assert.equal(both.existingMenus,1)
  assert.equal(both.menuLinks,1)
  assert.equal(both.missingMenuReferences,1)
  const before=state()
  const tooMany=reusableFile(navigationRecord(11,link(1).repeat(10001)))
  const tooManyReferences=reusableFile(navigationRecord(11,Array.from({length:101},(_,i)=>link(i)).join(''))+
    reusableItem(12,navigationRef(11).repeat(100),'post'))
  assert.match((await preview(tooMany,'merge',opts)).error!,/10,000 WordPress menu items/)
  assert.match((await preview(tooManyReferences,'merge',opts)).error!,/repeat more than 10,000/)
  assert.deepEqual(state(),before)
  const disabled=await preview(tooManyReferences)
  assert.equal((await apply(tooManyReferences,disabled.token)).status,200)
  assert.equal(state().site.menus,undefined)
  assert.doesNotMatch(JSON.stringify(state().site.pages.at(-1)),/menuId/)
})
