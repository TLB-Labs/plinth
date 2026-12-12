import type {TestContext} from 'node:test'
import {request,body} from '../helpers/http.ts'
import {object,rows,required,text} from '../helpers/values.ts'
import {isRole} from '../../server/sqlite.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createContentStore} from '../../server/content/content-store.ts'
import {createXMLRPC} from '../../server/wordpress/xmlrpc/xmlrpc.ts'
import {encodeValue,parseResponse} from '../../server/wordpress/xmlrpc/xmlrpc-codec.ts'

function actor(role:string) {
  assert.ok(isRole(role))
  return {id:role,name:role,role,email:role+'@example.test',application:true}
}
function setup(t:TestContext) {
  const db=new DatabaseSync(':memory:')
  db.exec('CREATE TABLE media (src,alt,caption,kind,trashed)')
  let revoke=false
  const accounts={byId:actor,applicationUser:(role:string)=>revoke && db.isTransaction?null:actor(role)}
  const store=createContentStore(db,accounts,{themes:{Forma:''},plugins:{Quote:{}}},site=>({site}))
  t.after(()=>{store.close();db.close()})
  const admin=actor('administrator')
  const state=()=>store.state(admin)
  const {site,version}=state()
  site.settings={xmlRpc:true,permalink:'/:category/:slug',defaultCategory:'general'}
  site.categories=[{slug:'general',name:'General'},{slug:'art',name:'Art'},{slug:'film',name:'Film',parent:'art'}]
  site.taxonomies=[{slug:'rooms',name:'Rooms',singular:'Room',types:['page'],hierarchical:true,terms:[]}]
  const article=site.pages.find(p=>p.type==='post')
  assert.ok(article)
  article.categories=['art']
  required(required(site.pages[0].children[0].children)[1].children)[0].url='/art/'+article.slug+'#light'
  required(site.pages.find(p=>p.slug==='journal')?.children[1].children)[1].category='art'
  store.save(admin,{site,version},true)
  const run=createXMLRPC(db,store,accounts)
  const req=request({method:'POST',headers:{'content-type':'text/xml'},plinthOrigin:'https://studio.example.test'})
  const as=(role:string)=>async(method:string,...params:unknown[])=>{
    const raw=Buffer.from('<methodCall><methodName>wp.'+method+'</methodName><params>'+
      [1,actor(role).email,role,...params].map(p=>'<param>'+encodeValue(p)+'</param>').join('')+'</params></methodCall>')
    const reply=await run(req,(_,data)=>parseResponse(Buffer.from(text(data))),body(raw))
    return reply.faultCode?reply:reply.result
  }
  return {state,store,as,editor:as('editor'),admin:as('administrator'),revoke:()=>{revoke=true}}
}

test('writers discover terms and attached taxonomies with counts limited to editable content',async t=>{
  const {as,editor}=setup(t)
  const author=as('author')
  const info=rows(await author('getTaxonomies',{hierarchical:true},['labels','object_type']))
  assert.deepEqual(info.map(v=>v.name),['category','rooms'])
  assert.deepEqual(info[1].object_type,['page'])
  assert.equal(object(info[1].labels).singular_name,'Room')
  assert.equal(info[1]._builtin,false)
  assert.equal(info[0].cap,undefined)
  const tag=object(await editor('getTaxonomy','post_tag'))
  assert.equal(object(tag.cap).edit_terms,'manage_categories')
  assert.equal(tag._builtin,true)
  assert.equal(object(await author('getTaxonomy','constructor')).faultCode,400)
  assert.deepEqual(await author('getTerms','category',{hide_empty:true}),[])
  const visible=rows(await editor('getTerms','category',{hide_empty:true}))
  assert.equal(visible.length,1)
  assert.equal(visible[0].count,1)
  assert.equal(visible[0].name,'Art')
  assert.equal(rows(await editor('getTerms','category',{order:'DESC',offset:1,number:1}))[0].name,'Film')
  assert.equal(object(await editor('getTerms','category',{number:101})).faultCode,400)
  assert.equal(object(await editor('getTerm','post_tag',visible[0].term_id)).faultCode,404)
  assert.equal(object(await as('subscriber')('getTerms','category')).faultCode,403)
})

test('term renames preserve IDs, hierarchy, filters, assignments and permalink links only in the working site',async t=>{
  const {state,store,editor,admin}=setup(t)
  const [art,film,general]=rows(await editor('getTerms','category'))
  assert.equal(film.parent,art.term_id)
  const old=required(store.published()).site
  assert.equal(await editor('editTerm',art.term_id,{taxonomy:'category',name:'Design',slug:'design',plinth_version:art.plinth_version}),true)
  const {site}=state()
  assert.equal(site.pages.find(p=>p.type==='post')?.categories?.[0],'design')
  assert.equal(site.pages.find(p=>p.slug==='journal')?.children[1].children?.[1].category,'design')
  assert.equal(site.pages[0].children[0].children?.[1].children?.[0].url,'/design/designing-for-light#light')
  assert.equal(object(await editor('getTerm','category',art.term_id)).slug,'design')
  assert.equal(object(await editor('getTerm','category',film.term_id)).parent,art.term_id)
  assert.equal(old.pages.find(p=>p.type==='post')?.categories?.[0],'art')
  assert.equal(state().releases.length,1)
  assert.equal(object(await editor('editTerm',general.term_id,{taxonomy:'category',slug:'main'})).faultCode,403)
  assert.equal(await admin('editTerm',general.term_id,{taxonomy:'category',slug:'main'}),true)
  assert.equal(state().site.settings?.defaultCategory,'main')
  assert.equal(object(await admin('deleteTerm','category',general.term_id)).faultCode,409)
  assert.equal(object(await admin('deleteTerm','category',art.term_id)).faultCode,409)
})

test('stale, circular, invalid and unauthorized term changes never alter the draft or reassign IDs',async t=>{
  const {as,editor,state,revoke}=setup(t)
  const [art,film]=rows(await editor('getTerms','category'))
  const version=state().version
  const data={taxonomy:'category',name:'Portraits'}
  for(const role of ['author','contributor']) {
    assert.equal(object(await as(role)('newTerm',data)).faultCode,403)
    assert.equal(object(await as(role)('editTerm',art.term_id,data)).faultCode,403)
    assert.equal(object(await as(role)('deleteTerm','category',film.term_id)).faultCode,403)
  }
  for(const action of [['newTerm',{...data,plinth_version:0}],['editTerm',art.term_id,{...data,plinth_version:0}],
    ['deleteTerm','category',film.term_id,{plinth_version:0}],['newTerm',{...data,slug:'art'}]] as const) {
    assert.equal(object(await editor(action[0],...action.slice(1))).faultCode,409)
  }
  for(const action of [['newTerm',{...data,taxonomy:'post_tag',parent:art.term_id}],['editTerm',art.term_id,{...data,parent:film.term_id}],
    ['editTerm',film.term_id,{...data,parent:film.term_id,slug:'new'}],['newTerm',{...data,slug:'Invalid!'}],
    ['newTerm',{...data,publish:true}],['newTerm',{...data,description:42}]] as const) {
    assert.equal(object(await editor(action[0],...action.slice(1))).faultCode,400)
  }
  revoke()
  assert.equal(object(await editor('editTerm',art.term_id,{...data,slug:'portraits'})).faultCode,403)
  assert.equal(state().version,version)
  assert.equal(object(await editor('getTerm','category',art.term_id)).slug,'art')
})

test('custom terms attach to supported types and retired IDs cannot target recreated slugs',async t=>{
  const {as,editor,state,store}=setup(t)
  const taxonomy='rooms'
  const id=await editor('newTerm',{taxonomy,name:'Café & Bar'})
  assert.match(text(id),/^\d+$/)
  assert.equal(object(await editor('getTerm',taxonomy,id)).slug,'cafe-bar')
  const terms={rooms:[id]}
  assert.equal(object(await as('author')('newPost',{post_title:'Post',terms})).faultCode,400)
  const page=await editor('newPost',{post_type:'page',post_title:'Room',terms})
  assert.equal(object(await editor('deleteTerm',taxonomy,id)).faultCode,409)
  assert.equal(await editor('editTerm',id,{taxonomy,slug:'front-room'}),true)
  const [term]=rows(object(await editor('getPost',page)).terms)
  assert.equal(term.term_id,id)
  assert.equal(term.slug,'front-room')
  assert.equal(await editor('editPost',page,{terms:{rooms:[]}}),true)
  assert.equal(await editor('deleteTerm',taxonomy,id),true)
  const second=await editor('newTerm',{taxonomy,name:'Front room'})
  assert.notEqual(second,id)
  assert.equal(object(await editor('getTerm',taxonomy,id)).faultCode,404)
  const {site,version}=state()
  required(site.taxonomies)[0].terms[0].slug='new-room'
  store.save(actor('administrator'),{site,version})
  const third=await editor('newTerm',{taxonomy,name:'Front room'})
  assert.notEqual(third,second)
  assert.equal(object(await editor('getTerm',taxonomy,second)).faultCode,404)
})
