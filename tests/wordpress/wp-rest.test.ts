import type {TestContext} from 'node:test'
import type {Site,Entry} from '../../server/types.ts'
import type {EditorState} from '../../types/admin.ts'
import {body,port,request,response} from '../helpers/http.ts'
import {array,object,rows,required,text} from '../helpers/values.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createAccounts} from '../../server/admin/accounts.ts'
import {createContentStore} from '../../server/content/content-store.ts'
import {createDiscussion} from '../../server/content/discussion.ts'
import {createMedia} from '../../server/media/media.ts'
import {compilePublication} from '../../server/content/publication.ts'
import {validBlock} from '../../public/blocks/blocks.ts'
import {block,starter,id} from '../../public/blocks/model.ts'
import {createWPRest} from '../../server/wordpress/rest/wp-rest.ts'
import {createXMLRPC} from '../../server/wordpress/xmlrpc/xmlrpc.ts'
import {encodeValue,parseResponse} from '../../server/wordpress/xmlrpc/xmlrpc-codec.ts'
import {createCMS} from '../../server.ts'

const origin='https://public.example.test'
const image='/uploads/coast.jpg'
const hidden='/uploads/confidential.png'
function setup(t:TestContext) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-wpread-'))
  const db=new DatabaseSync(':memory:')
  const accounts=createAccounts(db)
  const admin=required(accounts.byId('local'))
  const extensions={themes:{Forma:''},plugins:{Quote:{}},validateBlock:validBlock}
  const media=createMedia(db,dir)
  const store=createContentStore(db,accounts,extensions,site=>compilePublication(site,{...extensions,accounts,origin}))
  t.after(()=>{store.close();db.close();rmSync(dir,{recursive:true})})
  const discussion=createDiscussion(db,accounts,()=>store.published()?.site,()=>assert.fail('Unexpected notification'))
  const reader=createWPRest({db,store,discussion})
  for(const src of [image,hidden]) {
    db.prepare(`INSERT INTO media(src,name,kind,mime,size,width,height,created,starter,title,caption,description,alt)
      VALUES (?,?,'image','image/jpeg',3000,1200,800,'2026-01-12T15:45:00Z',0,'secret title','secret caption','secret metadata','secret alt')`)
      .run(src,'secret-client-file.jpg')
  }
  const articleID=required(store.state(admin).site.pages.find(p=>p.type==='post')).id
  function save(change?:(site:Site,article:Entry)=>void,publish=true) {
    const {site,version}=store.state(admin)
    change?.(site,required(site.pages.find(p=>p.id===articleID)))
    return store.save(admin,{site,version},publish)
  }
  const publish=()=>save((site,article)=>{
    site.settings={timezone:'Europe/Paris',xmlRpc:true,tagline:'A little journal',discussion:{moderationKeywords:'secret keyword'}}
    site.categories=[{name:'Arts',slug:'arts'},{name:'Books',slug:'books',parent:'arts'},{name:'Secret category',slug:'internal'}]
    site.tags=[{name:'Light',slug:'light'}]
    site.taxonomies=[{name:'Rooms',singular:'Room',slug:'rooms',hierarchical:false,types:['page','post'],
      terms:[{name:'Green',slug:'green'},{name:'Secret room',slug:'hidden'}]}]
    Object.assign(article,{title:'Light & shade',fields:{private:'secret field'},categories:['books'],tags:['light'],terms:{rooms:['green']},
      publishAt:'2025-07-03T15:46:21.000Z',sticky:true,featuredImage:image,imageAlt:'Public image'})
    article.children.push(block('paragraph',{text:'secret body',hidden:true}),
      block('paragraph',{text:'secret bound fallback',bindings:{text:'title'}}),
      block('section',{hidden:true,children:[block('image',{src:hidden})]}),
      block('paragraph',{text:'Fish <b> & chips'}))
    site.pages[0].children.push(block('nav',{children:[block('link',{url:'/hidden',text:'secret menu'})]}))
    const passwordId=store.addProtection('unused')
    for(const [slug,flags] of Object.entries({draft:{draft:true},pending:{pending:true},protected:{visibility:'password',passwordId},
      private:{visibility:'private'},future:{publishAt:'2099-09-09'},trash:{trashedAt:'2025-01-01'}} as const)) {
      site.pages.push({id:id(),type:'post',slug,title:'Secret '+slug,categories:['internal'],terms:{rooms:['hidden']},featuredImage:hidden,children:[],...flags})
    }
  })
  function read(path:string,method='GET',host=origin) {
    const url=path.startsWith('/wp-json')?path:'/wp-json/wp/v2'+path
    const req=request({url,method,plinthOrigin:host,headers:{authorization:'Bearer ignored'}})
    const res=response(req)
    const reply=reader(req,res,(status,data)=>({status,data}))
    assert.ok(!(reply instanceof Promise))
    const headers=Object.fromEntries(res.getHeaderNames().map(key=>[key,String(res.getHeader(key))]))
    return {...reply,headers}
  }
  const actor={...admin,local:false,application:true,email:'reader@example.test'}
  const rpc=createXMLRPC(db,store,{applicationUser:()=>actor},media,discussion)
  async function xml(method:string,...params:unknown[]) {
    const xml=Buffer.from('<methodCall><methodName>wp.'+method+'</methodName><params>'+
      [1,actor.email,'token',...params].map(p=>'<param>'+encodeValue(p)+'</param>').join('')+'</params></methodCall>')
    const req=request({method:'POST',headers:{'content-type':'text/xml'},plinthOrigin:origin})
    return rpc(req,(status,data)=>{
      const response=parseResponse(Buffer.from(text(data)))
      assert.ok('result' in response)
      return response.result
    },body(xml))
  }
  return {db,save,publish,read,xml,articleID}
}

test('discovery and public requests cannot opt into edit context or allocate persistent IDs',t=>{
  const {read,publish,db}=setup(t)
  assert.equal(read('/wp-json/').status,404)
  publish()
  const before=required(db.prepare('SELECT total_changes() AS n').get()).n
  const index=object(read('/wp-json/').data)
  assert.equal(index.description,'A little journal')
  assert.ok(object(index.routes)['/wp/v2/posts'])
  assert.equal(object(read('/wp-json/wp/v2/').data).namespace,'wp/v2')
  for(const path of ['/users/me','/posts/999999','/media/0','/posts/nonsense','/posts/123/extra','/settings','/rooms/9999']) {
    const response=read(path)
    assert.equal(response.status,404,path)
    assert.equal(object(object(response.data).data).status,404)
  }
  for(const method of ['POST','PATCH','DELETE','PUT']) assert.equal(read('/posts',method).status,405)
  for(const path of ['/posts','/users','/comments','/media']) assert.equal(read(path+'?context=edit').status,401)
  for(const path of ['/posts?per_page=101','/posts?status=draft','/posts?author=abc','/pages?page=0','/pages?order=drop',
    '/pages?after=invalid','/categories?hide_empty=perhaps','/comments?status=hold','/pages?_method=DELETE']) assert.equal(read(path).status,400,path)
  assert.equal(rows(read('/posts?include=9999&_embed=1').data).length,0)
  assert.equal(read('/posts','OPTIONS').headers['access-control-allow-origin'],'*')
  assert.equal(read('/posts','GET','http://127.0.0.1:0').headers['access-control-allow-origin'],undefined)
  assert.equal(required(db.prepare('SELECT total_changes() AS n').get()).n,before)
})

test('post HTML, discovery, search and embeds use public release fields and the visible term tree',t=>{
  const {read,publish,save}=setup(t)
  publish()
  save((site,article)=>{article.title='Secret working copy'},false)
  const {data:items,headers}=read('/posts?_embed')
  const data=rows(items)
  assert.equal(headers['x-wp-total'],'1')
  assert.equal(data.length,1)
  const [post]=data
  assert.ok(Number.isInteger(post.id))
  assert.equal(post.date,'2025-07-03T17:46:21')
  assert.equal(post.date_gmt,'2025-07-03T15:46:21')
  assert.equal(object(post.title).rendered,'Light &amp; shade')
  assert.match(text(object(post.content).rendered),/Fish &lt;b&gt; &amp; chips/)
  assert.match(text(object(post.content).rendered),/Light &amp; shade/)
  assert.doesNotMatch(text(object(post.content).rendered),/<(?:style|script|nav|form)\b/)
  const embed=object(post._embedded),terms=array(embed['wp:term'])
  assert.equal(rows(embed.author)[0].id,post.author)
  assert.equal(rows(embed['wp:featuredmedia'])[0].id,post.featured_media)
  assert.equal(rows(terms[0])[0].id,array(post.categories)[0])
  assert.equal(rows(terms[1])[0].id,array(post.tags)[0])
  assert.equal(rows(terms[2])[0].id,array(post.rooms)[0])
  assert.equal(object(read('/rooms/'+array(post.rooms)[0]).data).name,'Green')
  assert.equal(object(read('/taxonomies/rooms').data).rest_base,'rooms')
  assert.deepEqual(object(read('/types/post').data).taxonomies,['category','post_tag','rooms'])
  assert.equal(object(read('/users/'+post.author).data).name,rows(embed.author)[0].name)
  assert.equal(rows(read('/categories').data).length,2)
  assert.equal(rows(read('/categories?hide_empty=true').data).length,1)
  const main=object(read('/categories/'+array(post.categories)[0]+'?_embed=up').data)
  assert.equal(rows(object(main._embedded).up)[0].name,'Arts')
  assert.equal(rows(read('/categories?post='+post.id).data).length,1)
  assert.deepEqual(read('/posts?tags='+array(post.tags)[0]+'&categories='+array(post.categories)[0]+'&rooms='+array(post.rooms)[0]+'&_fields=id').data,[{id:post.id}])
  assert.deepEqual(read('/posts?categories_exclude='+array(post.categories)[0]).data,[])
  assert.deepEqual(read('/search?search=secret').data,[])
  assert.equal(rows(read('/search?search=fish').data)[0].id,post.id)
  assert.equal(rows(read('/search?type=term&subtype=category&search=books').data)[0].id,main.id)
  for(const path of ['/posts?_embed','/pages?_embed=author','/users','/categories','/tags','/media','/search','/types','/rooms']) {
    const r=read(path)
    assert.equal(r.status,200,path)
    assert.doesNotMatch(JSON.stringify(r.data),/secret|confidential|passwordId|authorId|@example|\.studio@|children|guestHash/i,path)
  }
})

test('nested fields, slug and author filters, include order, paging and bounded public attachments',t=>{
  const {read,publish,db}=setup(t)
  publish()
  const {data:items,headers}=read('/pages?per_page=2&_fields=id,title.rendered&page=2&orderby=id&order=asc')
  const data=rows(items)
  assert.equal(headers['x-wp-total'],'4')
  assert.equal(headers['x-wp-totalpages'],'2')
  assert.match(headers.link,/page=1.*rel="prev"/)
  assert.deepEqual(Object.keys(data[0]),['id','title'])
  assert.deepEqual(Object.keys(object(data[0].title)),['rendered'])
  assert.equal(read('/pages?page=9').status,400)
  const order=[data[1].id,data[0].id]
  assert.deepEqual(rows(read('/pages?include[]='+order[0]+'&include[]='+order[1]+'&orderby=include&_fields[]=id').data).map(r=>r.id),order)
  const [article]=rows(read('/posts?slug=designing-for-light&_embed=author&_fields=id,author,_embedded.author.name').data)
  assert.deepEqual(Object.keys(rows(object(article._embedded).author)[0]),['name'])
  assert.equal(rows(read('/posts?sticky=1&author='+article.author+'&after=2025-01-01&before=2026-01-01').data).length,1)
  assert.deepEqual(read('/posts?author_exclude='+article.author).data,[])
  const attachment=rows(read('/media?media_type=image&search=Public').data)[0]
  assert.equal(attachment.source_url,origin+image)
  assert.equal(attachment.alt_text,'Public image')
  assert.equal(object(object(object(attachment.media_details).sizes).full).width,1200)
  assert.equal(object(read('/media/'+attachment.id).data).id,attachment.id)
  const privateID=required(db.prepare('SELECT id FROM media WHERE src=?').get(hidden)).id
  assert.equal(read('/media/'+privateID).status,404)
  db.prepare('UPDATE media SET trashed=1 WHERE src=?').run(image)
  assert.equal(read('/media/'+attachment.id).status,404)
  assert.equal(object(read('/posts/'+article.id).data).featured_media,0)
})

test('comment singles, pagination and embedded replies honor active thread visibility without leaking identities or source URLs',async t=>{
  const {publish,db,articleID,read,xml,save}=setup(t)
  publish()
  const [post]=rows(read('/posts').data)
  const insert=db.prepare(`INSERT INTO comments(id,pageId,parentId,name,email,text,created,status,guestHash,trackback)
    VALUES (?,?,?,'Reader','secret@example.test',?,?,?,'secret-hash',?)`)
  function add(id:number,status='approved',parent:string|null=null,text='secret text',page=articleID,trackback:string|null=null) {
    insert.run('c'+id,page,parent,text,'2026-01-0'+id+'T00:00:00.000Z',status,trackback)
  }
  add(1,'approved',null,'Nice <script>alert(1)</script>')
  add(2,'approved','c1','Agreed')
  add(3,'pending')
  add(4,'approved','c3')
  add(5,'spam')
  add(6,'approved',null,'Article reference',articleID,'https://secret.example.test/source')
  add(7,'approved',null,'secret text','other-entry')
  const {data:items,headers}=read('/comments?post='+post.id+'&order=asc&per_page=2')
  const data=rows(items)
  assert.equal(headers['x-wp-total'],'3')
  assert.equal(headers['x-wp-totalpages'],'2')
  const [root,reply]=data
  assert.equal(reply.parent,root.id)
  assert.equal(reply.post,post.id)
  assert.match(text(object(root.content).rendered),/&lt;script&gt;/)
  assert.equal(object((await xml('getComment',reply.id))).comment_id,String(reply.id))
  assert.equal(rows(object(object(read('/comments/'+reply.id+'?_embed').data)._embedded).up)[0].id,post.id)
  assert.equal(rows(read('/comments?parent='+root.id).data)[0].id,reply.id)
  assert.equal(rows(read('/comments?type=trackback').data)[0].type,'trackback')
  db.prepare("UPDATE comments SET pingback=1 WHERE id='c6'").run()
  assert.equal(rows(read('/comments?type=pingback').data)[0].type,'pingback')
  assert.deepEqual(read('/comments?type=trackback').data,[])
  assert.equal(rows(read('/comments?search=secret').data).length,0)
  const embedded=rows(array(object(object(read('/posts/'+post.id+'?_embed=replies').data)._embedded).replies)[0])
  assert.equal(embedded.length,3)
  assert.doesNotMatch(JSON.stringify(embedded),/secret|guestHash|email|metadata|<script/i)
  db.prepare("UPDATE comments SET status='trash' WHERE id='c1'").run()
  assert.equal(read('/comments/'+reply.id).status,404)
  assert.equal(rows(read('/comments').data).length,1)
  db.prepare("UPDATE comments SET status='approved',text='Reviewed' WHERE id='c3'").run()
  assert.equal(rows(read('/comments?search=Reviewed').data).length,1)
  save((site,article)=>{article.comments=false})
  assert.equal(rows(read('/comments').data).length,0)
  assert.equal(object(object(read('/posts/'+post.id+'?_embed').data)._embedded).replies,undefined)
})

test('XML-RPC and reader IDs match through draft-only renames and the next release',async t=>{
  const {publish,read,save,xml,db}=setup(t)
  publish()
  const [post]=rows(read('/posts').data)
  const remote=object(await xml('getPost',post.id))
  assert.equal(remote.post_id,String(post.id))
  assert.equal(remote.post_author,String(post.author))
  assert.equal(remote.post_thumbnail,post.featured_media)
  assert.equal(object((await xml('getMediaItem',post.featured_media))).attachment_id,post.featured_media)
  const book=array(post.categories)[0]
  assert.equal(object((await xml('getTerm','category',book))).slug,'books')
  assert.equal(await xml('editTerm',book,{taxonomy:'category',slug:'reviews'}),true)
  const replacement=await xml('newTerm',{taxonomy:'category',name:'Books'})
  assert.notEqual(Number(replacement),book)
  assert.equal(object(read('/categories/'+book).data).slug,'books')
  assert.equal(read('/categories/'+replacement).status,404)
  assert.equal(object((await xml('getTerm','category',book))).slug,'reviews')
  save()
  assert.equal(object(read('/categories/'+book).data).slug,'reviews')
  assert.equal(array(object(read('/posts/'+post.id).data).categories)[0],book)
  assert.equal(read('/categories/'+replacement).status,404)
  const total=required(db.prepare('SELECT total_changes() AS count').get()).count
  for(const url of ['/posts?_embed=1','/comments','/categories?post=123','/users/11','/tags/100','/search?type=term']) read(url)
  assert.equal(required(db.prepare('SELECT total_changes() AS count').get()).count,total)
})

test('HTTP reader shares the published site and keeps integer IDs across restarts',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-wphttp-'))
  let server:ReturnType<typeof createCMS>,base=''
  function close() {
    if(server?.listening) return new Promise<void>(done=>server.close(()=>done()))
  }
  async function start() {
    server=createCMS(dir)
    await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
    base='http://127.0.0.1:'+port(server)
  }
  t.after(async()=>{await close();rmSync(dir,{recursive:true})})
  await start()
  const call=(path:string,opts?:RequestInit)=>fetch(base+'/wp-json'+path,opts)
  assert.equal((await call('/')).status,404)
  const {site,version}:EditorState=await (await fetch(base+'/api/site')).json()
  site.categories=[{name:'Art',slug:'art'}]
  required(site.pages.find(p=>p.type==='post')).categories=['art']
  const publish=await fetch(base+'/api/publish',{method:'POST',headers:{origin:base,'X-Plinth':'editor'},body:JSON.stringify({site,version})})
  assert.equal(publish.status,200)
  const index=object(await (await call('/')).json())
  assert.equal(index.home,base)
  const endpoint='/wp/v2/posts'
  const [post]=rows(await (await call(endpoint+'/?_fields=id,link,categories')).json())
  assert.ok(text(post.link).startsWith(base+'/'))
  assert.equal((await call(endpoint,{method:'DELETE'})).status,405)
  const head=await call('/wp/v2/pages?per_page=1',{method:'HEAD'})
  assert.equal(head.headers.get('X-WP-Total'),'4')
  assert.match(required(head.headers.get('link')),/page=2/)
  assert.equal(await head.text(),'')
  assert.equal((await call('/wp/v2/posts?context=edit')).status,401)
  await close()
  await start()
  const again=object(await (await call(endpoint+'/'+post.id)).json())
  assert.equal(again.id,post.id)
  assert.deepEqual(again.categories,post.categories)
  assert.equal((await call('/wp/v2/categories/'+array(post.categories)[0])).status,200)
})

test('custom routes and taxonomy fields cannot overwrite core response keys or shadow the media collection',t=>{
  const {publish,save,read}=setup(t)
  publish()
  save((site,article)=>{
    site.types=[{name:'Attachments',slug:'attachment'}]
    site.pages.push({id:id(),type:'attachment',title:'Portfolio',slug:'studio-work',children:[]})
    for(const slug of ['id','content','posts']) {
      required(site.taxonomies).push({name:'Extra '+slug,singular:'Extra',slug,hierarchical:false,types:['post'],terms:[{name:'Travel',slug:'travel'}]})
      required(article.terms)[slug]=['travel']
    }
  })
  const [article]=rows(read('/posts').data)
  assert.ok(Number.isInteger(article.id))
  assert.ok(text(object(article.content).rendered))
  for(const slug of ['id','content','posts']) {
    const base=text(object(read('/taxonomies/'+slug).data).rest_base)
    assert.equal(base,'taxonomy-'+slug)
    assert.equal(object(read('/'+base+'/'+array(article[base])[0]).data).name,'Travel')
  }
  assert.equal(object(read('/types/attachment').data).rest_base,'media')
  const extra=object(read('/types/type-attachment').data)
  assert.equal(rows(read('/'+extra.rest_base).data)[0].slug,'studio-work')
  assert.equal(rows(read('/pages?slug=').data).length,1)
  assert.equal(rows(read('/pages?slug=').data)[0].link,origin+'/')
})

test('upgrading a published site backfills approved comments and scheduled IDs while preserving existing XML-RPC mappings',t=>{
  const db=new DatabaseSync(':memory:')
  const accounts=createAccounts(db)
  const site=starter()
  const post=required(site.pages.find(p=>p.type==='post'))
  const scheduled={id:id(),type:'post',title:'Future',slug:'future',authorId:'local',publishAt:'2099-01-01',children:[]}
  site.pages.push(scheduled)
  site.categories=[{slug:'news',name:'News'}]
  post.categories=['news']
  db.exec(`CREATE TABLE site(id INTEGER PRIMARY KEY,version INTEGER,draft TEXT);
    CREATE TABLE releases(id INTEGER PRIMARY KEY,created TEXT,content TEXT);
    CREATE TABLE wordpress_ids(external INTEGER PRIMARY KEY,kind TEXT,local TEXT,UNIQUE(kind,local));`)
  db.prepare("INSERT INTO wordpress_ids VALUES(77,'post',?),(82,'term:category','news')").run(post.id)
  db.prepare('INSERT INTO site VALUES(1,2,?)').run(JSON.stringify(site))
  db.prepare("INSERT INTO releases VALUES(1,'2026-01-01',?)").run(JSON.stringify(site))
  const store=createContentStore(db,accounts,{themes:{Forma:''},plugins:{Quote:{}}},site=>({site}))
  t.after(()=>{store.close();db.close()})
  const discussion=createDiscussion(db,accounts,()=>store.published()?.site)
  db.prepare("INSERT INTO comments(id,pageId,name,email,text,status,created) VALUES('existing',?,'Reader','','Public text','approved','2026-01-01')").run(post.id)
  const read=createWPRest({db,store,discussion})
  const get=(path:string)=>{
    const req=request({url:'/wp-json/wp/v2/'+path,plinthOrigin:origin})
    const reply=read(req,response(req),(status,data)=>({status,data}))
    assert.ok(!(reply instanceof Promise))
    return reply.data
  }
  const count=required(db.prepare('SELECT total_changes() AS n').get()).n
  assert.equal(object(get('posts/77')).id,77)
  assert.equal(object(get('categories/82')).name,'News')
  assert.equal(rows(get('comments'))[0].post,77)
  const future=required(db.prepare("SELECT external FROM wordpress_ids WHERE kind='post' AND local=?").get(scheduled.id))
  assert.ok(future.external)
  assert.equal(object(object(get('posts/'+future.external)).data).status,404)
  assert.equal(required(db.prepare('SELECT total_changes() AS n').get()).n,count)
})
