import type {TestContext} from 'node:test'
import type {IncomingHttpHeaders,OutgoingHttpHeaders} from 'node:http'
import type {Site,User} from '../../server/types.ts'
import type {EditorState} from '../../types/admin.ts'
import {port,request as mockRequest,response} from '../helpers/http.ts'
import {object,rows,required,text} from '../helpers/values.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {request} from 'node:http'
import {createAccounts} from '../../server/admin/accounts.ts'
import {createContentStore} from '../../server/content/content-store.ts'
import {createDiscussion} from '../../server/content/discussion.ts'
import {createWPRest} from '../../server/wordpress/rest/wp-rest.ts'
import {createCMS} from '../../server.ts'

const origin='https://publishing.example.test'
const hash=(s:string)=>createHash('sha256').update(s).digest('hex')
const auth=(role:string,token='app-'+role)=>'Basic '+Buffer.from(role+'@example.test:'+token).toString('base64')
async function fixture(t:TestContext) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-wpedit-'))
  const db=new DatabaseSync(join(dir,'plinth.sqlite'))
  createAccounts(db)
  for(const role of ['administrator','editor','author','contributor','subscriber']) {
    db.prepare('INSERT INTO accounts (id,name,email,password,role,owner) VALUES(?,?,?,?,?,?)')
      .run(role,role,role+'@example.test','interactive',role,Number(role==='administrator'))
    db.prepare('INSERT INTO application_passwords VALUES(?,?,?,?,?)').run(role,role,'Test',hash('app-'+role),new Date().toISOString())
  }
  db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash('admin-session'),'administrator',Date.now()+60000)
  const server=createCMS(dir,{origin,mail:null})
  t.after(async()=>{
    if(server.listening) await new Promise<void>(done=>server.close(()=>done()))
    db.close()
    rmSync(dir,{recursive:true})
  })
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const session={origin,cookie:'plinth_administrator=admin-session','x-plinth':'editor'}
  function call(path:string,method='GET',data?:unknown,headers:OutgoingHttpHeaders={}) {
    const body=data===undefined?'':typeof data==='string'?data:JSON.stringify(data)
    return new Promise<{status:number,headers:IncomingHttpHeaders,data:unknown,raw:string}>((resolve,reject)=>{
      const req=request({host:'127.0.0.1',port:port(server),method,path:path.startsWith('/api/')?path:'/wp-json/wp/v2'+path,
        headers:{host:new URL(origin).host,'content-type':'application/json','content-length':Buffer.byteLength(body),...headers}},async res=>{
        let raw=''
        for await(const chunk of res) raw+=chunk
        resolve({raw,status:required(res.statusCode),headers:res.headers,data:raw?JSON.parse(raw):null})
      })
      req.on('error',reject)
      req.end(body)
    })
  }
  const as=(role:string)=>(path:string,method='GET',data?:unknown,more?:OutgoingHttpHeaders)=>call(path,method,data,{authorization:auth(role),...more})
  async function state() {
    const snapshot=await call('/api/site','GET',undefined,session)
    assert.equal(snapshot.status,200)
    const state:EditorState=JSON.parse(snapshot.raw)
    return state
  }
  async function save(edit:(site:Site)=>void,publish=true) {
    const {site,version}=await state()
    edit(site)
    const response=await call(publish?'/api/publish':'/api/draft','POST',{site,version},session)
    assert.equal(response.status,200,JSON.stringify(response.data))
  }
  const enable=(on=true,publish=true)=>save(site=>{
    site.settings={...site.settings,wpRestEditing:on,xmlRpc:false,timezone:'Europe/Paris'}
    site.categories=[{name:'Arts',slug:'arts'}]
    required(site.pages.find(p=>p.type==='post')).categories=['arts']
  },publish)
  return {db,call,as,enable,state,save,session}
}

test('only a published opt-in and a server client with matching Basic application credentials enable editing',async t=>{
  const {call,enable,as,db,session}=await fixture(t)
  const editor=as('editor')
  await enable(false)
  await enable(true,false)
  assert.equal((await editor('/posts?context=edit')).status,401)
  assert.equal((await editor('/posts','POST',{title:'No'})).status,405)
  await enable()
  assert.deepEqual(object((await call('/posts','OPTIONS')).data).methods,['GET','POST'])
  assert.equal((await call('/posts?context=edit')).status,401)
  for(const authorization of ['Bearer app-editor',auth('editor','interactive'),auth('editor','app-author'),'Basic !!!']) {
    assert.equal((await call('/posts?context=edit','GET',undefined,{authorization})).status,401)
  }
  for(const headers of [{origin},{cookie:session.cookie},{'sec-fetch-site':'same-origin'},{'sec-fetch-mode':'cors'}]) {
    const denied=await editor('/posts?context=edit','GET',undefined,headers)
    assert.equal(denied.status,403)
    assert.equal(denied.headers['access-control-allow-origin'],undefined)
  }
  assert.equal((await as('subscriber')('/posts?context=edit')).status,403)
  assert.equal((await editor('/comments','POST',{})).status,405)
  assert.equal((await editor('/posts','POST',{title:'Wrong type'},{'content-type':'text/plain'})).status,415)
  assert.equal((await editor('/posts','POST','{')).status,400)
  assert.equal((await editor('/posts?context=unknown','POST',{title:'Wrong'})).status,400)
  const response=await editor('/posts?context=edit')
  assert.equal(response.status,200)
  assert.equal(response.headers['access-control-allow-origin'],undefined)
  assert.equal((await call('/posts')).headers['access-control-allow-origin'],'*')
  db.prepare("DELETE FROM application_passwords WHERE userId='editor'").run()
  assert.equal((await editor('/posts?context=edit')).status,401)
  await enable(false)
  assert.equal((await as('administrator')('/posts?context=edit')).status,401)
})

test('draft and pending edits, scoped author reads, stale versions, publication and non-permanent trash',async t=>{
  const {call,as,enable,state}=await fixture(t)
  await enable()
  const author=as('author'),contributor=as('contributor'),editor=as('editor')
  const pending=await contributor('/posts','POST',{title:'A pending article',status:'pending'})
  assert.equal(pending.status,201)
  assert.equal((await contributor('/posts/'+object(pending.data).id,'PATCH',{status:'publish'})).status,403)
  assert.equal((await author('/posts/'+object(pending.data).id+'?context=edit')).status,404)
  assert.equal((await author('/pages?context=edit')).status,403)
  assert.equal(rows((await author('/posts?context=edit')).data).length,0)
  const category=rows((await call('/categories')).data)[0]
  const created=await author('/posts','POST',{title:'Sun & sea',excerpt:'Short intro',content:'<p>Hi <strong>there</strong>.</p>',categories:[category.id]})
  assert.equal(created.status,201,JSON.stringify(created.data))
  const id=object(created.data).id,path='/posts/'+id
  assert.equal(created.headers.location,origin+'/wp-json/wp/v2'+path)
  assert.equal(object(created.data).status,'draft')
  assert.equal(object(object(created.data).title).rendered,'Sun &amp; sea')
  assert.match(text(object(object(created.data).content).raw),/strong/)
  assert.equal((await call(path)).status,404)
  assert.equal(rows((await author('/posts?context=edit&status=draft&slug=sun-sea&_fields=id')).data)[0].id,id)
  assert.equal((await contributor(path,'POST',{title:'No'})).status,404)
  assert.equal((await author(path,'POST',{sticky:true})).status,403)
  assert.equal((await author(path,'PATCH',{author:1})).status,400)
  const edited=await author(path,'PATCH',{title:{raw:'Sunrise'}},{'if-match':created.headers.etag})
  assert.equal(edited.status,200)
  assert.equal(object(object(edited.data).content).raw,object(object(created.data).content).raw)
  assert.equal((await author(path,'POST',{title:'Stale',plinth_version:object(created.data).plinth_version})).status,409)
  assert.equal((await author(path,'POST',{title:'Stale'},{'if-match':created.headers.etag})).status,412)
  assert.equal((await author(path,'POST',{status:'publish',plinth_version:object(edited.data).plinth_version})).status,200)
  assert.equal(object(object((await call(path)).data).title).rendered,'Sunrise')
  assert.equal((await author(path+'?force=true','DELETE')).status,403)
  assert.equal((await editor(path,'DELETE',{force:true})).status,400)
  const trashed=await author(path,'DELETE')
  assert.equal(object(trashed.data).status,'trash')
  assert.equal((await call(path)).status,404)
  assert.ok(required((await state()).site.pages.find(p=>p.title==='Sunrise')).trashedAt)
})

test('simple post updates preserve layout and image fields and never overwrite an unsupported designer body',async t=>{
  const {as,call,enable,state,db,save}=await fixture(t)
  await enable()
  const editor=as('editor')
  const [post]=rows((await editor('/posts?context=edit')).data)
  const path='/posts/'+post.id
  const before=required((await state()).site.pages.find(p=>p.type==='post'))
  assert.equal((await editor(path,'POST',{content:'<p>Replace everything</p>'})).status,409)
  assert.equal((await editor(path,'POST',{content:{raw:object(post.content).raw},excerpt:'Updated only'})).status,200)
  assert.deepEqual(required((await state()).site.pages.find(p=>p.type==='post')).children,before.children)
  const media=db.prepare(`INSERT INTO media(src,name,kind,mime,alt,size,width,height,created,starter)
    VALUES('/uploads/cover.jpg','cover.jpg','image','image/jpeg','Cover',90,600,400,'2026-01-01',0)`).run().lastInsertRowid
  const draft=await editor('/posts','POST',{title:'Managed',content:'<p>Before</p>',featured_media:media})
  assert.equal(object(draft.data).featured_media,media)
  const entry='/posts/'+object(draft.data).id
  assert.equal((await editor(entry,'PATCH',{content:'<script>alert(1)</script>'})).status,400)
  assert.equal((await editor(entry,'PATCH',{content:'<img src="https://example.test/a.png">'})).status,400)
  assert.equal((await editor(entry,'PATCH',{featured_media:999999})).status,400)
  assert.equal((await editor(entry,'PUT',{content:'<p>After</p>',status:'publish'})).status,200)
  assert.equal(object((await call(entry)).data).featured_media,media)
  await save(site=>{required(site.pages.find(p=>p.title==='Managed')).excerpt='Designer draft'},false)
  assert.equal((await editor(entry,'POST',{title:'A new draft title'})).status,200)
  assert.equal(object(object((await call(entry)).data).title).rendered,'Managed')
  assert.equal(object(object((await editor(entry+'?context=edit')).data).excerpt).raw,'Designer draft')
})

test('page parent and type checks, schedules, private posts and invalid local times',async t=>{
  const {as,call,enable}=await fixture(t)
  await enable()
  const editor=as('editor')
  const pages=rows((await editor('/pages?context=edit')).data)
  const home=required(pages.find(p=>!p.slug))
  const parent=required(pages.find(p=>p.slug==='studio'))
  assert.equal((await editor('/pages/'+home.id,'DELETE')).status,409)
  const page=await editor('/pages','POST',{title:'Our team',parent:parent.id,status:'publish'})
  assert.equal(page.status,201,JSON.stringify(page.data))
  assert.equal(object(page.data).parent,parent.id)
  assert.equal(object(page.data).link,origin+'/studio/our-team')
  assert.equal((await editor('/posts/'+object(page.data).id,'PATCH',{title:'No'})).status,404)
  assert.equal((await editor('/pages/'+parent.id,'POST',{parent:object(page.data).id})).status,400)
  const future=await editor('/posts','POST',{title:'Later',status:'future',date:'2099-07-01T15:42:11'})
  assert.equal(object(future.data).date_gmt,'2099-07-01T13:42:11')
  assert.equal(object(future.data).status,'future')
  assert.equal((await call('/posts/'+object(future.data).id)).status,404)
  const secret=await editor('/posts','POST',{title:'Internal only',status:'private'})
  assert.equal(object(secret.data).status,'private')
  assert.equal((await call('/posts/'+object(secret.data).id)).status,404)
  for(const date of ['2027-02-30T10:10:00','2027-03-28T02:30:00','invalid'])
    assert.equal((await editor('/posts','POST',{title:'Incorrect date',date})).status,400)
})

test('term access requires its own published setting, a server client and scoped application credentials',async t=>{
  const {as,enable,call,save,session,state}=await fixture(t)
  const editor=as('editor')
  await enable()
  assert.equal((await editor('/tags?context=edit')).status,401)
  assert.equal((await editor('/categories','POST',{name:'Forbidden'})).status,405)
  const invalid=await state()
  Object.assign(required(invalid.site.settings),{wpRestTerms:'yes'})
  assert.equal((await call('/api/draft','POST',invalid,session)).status,400)
  await save(site=>{
    site.settings={...site.settings,wpRestTerms:true,wpRestEditing:false}
    site.categories?.push({name:'Internal',slug:'internal'})
  },false)
  assert.deepEqual(object((await call('/categories','OPTIONS')).data).methods,['GET'])
  await save(()=>{})
  const routes=object(object((await call('/')).data).routes)
  assert.deepEqual(object(routes['/wp/v2/categories']).methods,['GET','POST'])
  assert.deepEqual(object((await call('/tags/42','OPTIONS')).data).methods,['GET','POST','PUT','PATCH','DELETE'])
  assert.deepEqual(object(routes['/wp/v2/posts']).methods,['GET'])
  assert.equal((await editor('/posts','POST',{title:'Forbidden'})).status,405)
  assert.equal((await editor('/pages?context=edit')).status,401)
  assert.equal((await editor('/categories','DELETE')).status,405)
  assert.equal((await call('/categories?context=edit')).status,401)
  assert.equal((await call('/tags','POST',{name:'Fake'},{authorization:auth('editor','app-author')})).status,401)
  for(const headers of [{origin},{cookie:session.cookie},{'sec-fetch-site':'same-origin'}]) {
    assert.equal((await editor('/tags','POST',{name:'No'},headers)).status,403)
  }
  assert.equal((await as('subscriber')('/tags?context=edit')).status,403)
  const [post]=rows((await call('/posts')).data)
  const [arts]=rows((await editor('/categories?context=edit&post='+post.id)).data)
  assert.equal(arts.count,1)
  assert.equal(arts.slug,'arts')
  const path='/categories/'+arts.id
  for(const role of ['author','contributor']) {
    const writer=as(role)
    assert.equal((await writer('/tags','POST',{name:'No'})).status,403)
    assert.equal((await writer(path,'PATCH',{name:'No'})).status,403)
    assert.equal((await writer(path+'?force=true','DELETE')).status,403)
    const terms=await writer('/categories?context=edit&per_page=1&page=2&_fields=name,count')
    assert.equal(terms.headers['x-wp-total'],'2')
    assert.equal(terms.headers['access-control-allow-origin'],undefined)
    assert.deepEqual(terms.data,[{name:'Internal',count:0}])
    assert.equal(object((await writer(path+'?context=edit')).data).count,0)
    assert.deepEqual((await writer('/categories?context=edit&post='+post.id)).data,[])
    assert.deepEqual((await writer('/categories?context=edit&hide_empty=1')).data,[])
  }
  assert.equal(rows((await editor('/categories')).data).length,1)
  await save(site=>{required(site.settings).wpRestTerms=false})
  assert.equal((await editor('/categories?context=edit')).status,401)
})

test('category edits retain IDs, assignments, parents and release isolation while rejecting stale or invalid changes',async t=>{
  const {as,call,enable,save,state,db}=await fixture(t)
  const editor=as('editor'),admin=as('administrator')
  await enable()
  await save(site=>{site.settings={...site.settings,wpRestTerms:true,permalink:'/:category/:slug'}})
  const [original]=rows((await call('/categories')).data)
  const path='/categories/'+original.id
  const initial=await editor(path+'?context=edit')
  const created=await editor('/categories','POST',{name:'Art & Film',parent:original.id,description:'New series'},
    {'if-match':initial.headers.etag})
  assert.equal(created.status,201,created.raw)
  const child=object(created.data),nested='/categories/'+child.id
  assert.equal(created.headers.location,origin+'/wp-json/wp/v2'+nested)
  assert.equal(child.parent,original.id)
  assert.equal(child.taxonomy,'category')
  assert.equal(child.slug,'art-film')
  assert.equal(child.count,0)
  assert.equal((await call(nested)).status,404)
  assert.deepEqual((await editor('/categories?context=edit&parent='+original.id+'&search=film&_fields=id')).data,[{id:child.id}])
  assert.equal((await editor(path,'PATCH',{slug:'old'},{'if-match':initial.headers.etag})).status,412)
  assert.equal((await editor(path,'PATCH',{slug:'old',plinth_version:object(initial.data).plinth_version})).status,409)
  assert.equal((await editor('/categories','POST',{name:'Already used',slug:'arts'})).status,409)
  assert.equal((await editor(path,'PATCH',{parent:child.id})).status,400)
  assert.equal((await editor(nested,'PATCH',{parent:999999})).status,404)
  assert.equal((await editor(nested,'PATCH',{meta:{secret:'no'}})).status,400)
  assert.equal((await editor(nested,'PATCH',{parent:'0'})).status,400)
  const edit=await editor(path,'PATCH',{slug:'culture',name:'Culture',plinth_version:child.plinth_version})
  assert.equal(edit.status,200,edit.raw)
  assert.equal(object(edit.data).id,original.id)
  assert.equal(object(edit.data).count,1)
  assert.equal(object((await editor(nested+'?context=edit')).data).parent,original.id)
  assert.equal(object((await call(path)).data).slug,'arts')
  const draft=await state()
  assert.equal(draft.site.categories?.find(t=>t.slug==='art-film')?.parent,'culture')
  assert.deepEqual(draft.site.pages.find(p=>p.type==='post')?.categories,['culture'])
  assert.equal(required(db.prepare("SELECT external FROM wordpress_ids WHERE kind='term:category' AND local='culture'").get()).external,original.id)
  await save(site=>{required(site.settings).defaultCategory='art-film'})
  assert.equal(object((await call(path)).data).slug,'culture')
  assert.equal((await editor(nested,'PUT',{slug:'photos'})).status,403)
  assert.equal((await admin(nested+'?force=true','DELETE')).status,409)
  assert.equal((await admin(nested,'POST',{slug:'photos',parent:0})).status,200)
  const latest=await state()
  assert.equal(latest.site.settings?.defaultCategory,'photos')
  assert.equal(latest.site.categories?.find(t=>t.slug==='photos')?.description,'New series')
  assert.equal((await editor(path+'?force=true','DELETE')).status,409)
})

test('tags can be assigned by number, deleted only when unused and explicitly confirmed, and recreated under a fresh ID',async t=>{
  const {as,call,enable,save}=await fixture(t)
  const editor=as('editor')
  await enable()
  await save(site=>{required(site.settings).wpRestTerms=true})
  const [category]=rows((await call('/categories')).data)
  for(const bad of [{slug:'blank'},{name:'Bad',parent:0},{name:'Tag',meta:{}},{name:'Tag',slug:'Invalid!'}])
    assert.equal((await editor('/tags','POST',bad)).status,400)
  const tag=object((await editor('/tags','POST',{name:'Summer'})).data)
  assert.equal(tag.taxonomy,'post_tag')
  assert.equal(tag.parent,undefined)
  const path='/tags/'+tag.id
  assert.equal((await editor('/tags/'+category.id+'?context=edit')).status,404)
  assert.equal((await editor('/categories','POST',{name:'Child',parent:tag.id})).status,404)
  assert.equal(object((await editor(path,'PUT',{name:'Summer break'})).data).slug,'summer')
  const post=await editor('/posts','POST',{title:'Holidays',tags:[tag.id]})
  assert.equal(post.status,201,post.raw)
  assert.equal((await editor(path+'?force=true','DELETE')).status,409)
  assert.equal((await editor('/posts/'+object(post.data).id,'PATCH',{tags:[]})).status,200)
  const held=await editor(path,'DELETE')
  assert.equal(held.status,501)
  assert.equal(object(held.data).code,'rest_trash_not_supported')
  assert.equal((await editor(path+'?force=true','DELETE',{force:false})).status,400)
  assert.equal((await editor(path+'?force=true','DELETE',{plinth_version:tag.plinth_version})).status,409)
  assert.equal((await editor(path+'?force=true&plinth_version='+tag.plinth_version,'DELETE')).status,409)
  const removed=await editor(path+'?force=true','DELETE')
  assert.equal(removed.status,200,removed.raw)
  assert.equal(object(removed.data).deleted,true)
  assert.equal(object(object(removed.data).previous).id,tag.id)
  const replacement=await editor('/tags','POST',{name:'Summer'})
  assert.notEqual(object(replacement.data).id,tag.id)
  assert.equal((await editor(path+'?context=edit')).status,404)
  assert.equal((await editor('/tags/'+object(replacement.data).id,'DELETE',{force:true})).status,200)
})

test('a delayed request cannot consume another edit or continue after credentials are revoked',async t=>{
  const db=new DatabaseSync(':memory:')
  db.exec('CREATE TABLE media(id,src,alt,caption,kind,trashed)')
  const user:User={id:'administrator',name:'Admin',role:'administrator',email:'administrator@example.test',application:true}
  let active=true
  const accounts={byId:()=>user,applicationUser:()=>active?user:null}
  const store=createContentStore(db,accounts,{themes:{Forma:''},plugins:{Quote:{}}},site=>({site}))
  t.after(()=>{store.close();db.close()})
  const discussion=createDiscussion(db,{},()=>store.published()?.site)
  const wp=createWPRest({db,store,discussion,accounts})
  const draft=store.state(user)
  draft.site.settings={wpRestEditing:true,wpRestTerms:true}
  store.save(user,draft,true)
  const headers={authorization:auth('administrator'),'content-type':'application/json'}
  const call=(ref:string,body:()=>Promise<Buffer>|Buffer,base='posts')=>{
    const req=mockRequest({method:'POST',url:'/wp-json/wp/v2/'+base+ref,plinthOrigin:origin,headers})
    return wp(req,response(req),(status,data)=>({status,data}),async()=>body())
  }
  const json=(title:string)=>Buffer.from(JSON.stringify({title}))
  const post=await call('',()=>json('Initial'))
  const ref='/'+object(post.data).id
  const delayed=await call(ref,async()=>{
    assert.equal((await call(ref,()=>json('Winning edit'))).status,200)
    return json('Older edit')
  })
  assert.equal(delayed.status,409)
  const add=(name:string)=>Buffer.from(JSON.stringify({name}))
  const staleTerm=await call('',async()=>{
    assert.equal((await call('',()=>add('Accepted'),'tags')).status,201)
    return add('Stale')
  },'tags')
  assert.equal(staleTerm.status,409)
  const revokedTerm=await call('',()=>{active=false;return add('Denied')},'tags')
  assert.equal(revokedTerm.status,401)
  assert.deepEqual(store.state(user).site.tags?.map(t=>t.name),['Accepted'])
  active=true
  const revoked=await call(ref,async()=>{
    active=false
    return json('After revocation')
  })
  assert.equal(revoked.status,401)
  assert.equal(required(store.state(user).site.pages.at(-1)).title,'Winning edit')
})
