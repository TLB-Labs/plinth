import type {User} from '../../types/admin.ts'
import type {Entry,Site,SiteSettings} from '../../types/content.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {createAccounts} from '../../server/admin/accounts.ts'
import {createContentStore} from '../../server/content/content-store.ts'
import {copy} from '../../public/blocks/model.ts'
import {draftPayload} from '../../public/editor/changes.ts'
import {bulkChanges,listGroups,listPreferences,selectableEntry} from '../../public/content/entry-list.ts'

const user:User={name:'Owner',id:'local',role:'administrator'}
const authors:User[]=[user,{id:'writer',name:'Writer',role:'author'},{id:'editor',name:'Editor',role:'editor'},{id:'helper',name:'Helper',role:'contributor'}]
const terms=(names:string[])=>names.map(slug=>({slug,name:slug.toUpperCase()}))
function sample() {
  const site:Site & {settings:SiteSettings}={name:'Example',theme:'Forma',plugins:[],settings:{postsPageId:'index'},categories:terms(['one','two','three']),tags:terms(['news','people']),
    taxonomies:[{slug:'genre',hierarchical:false,name:'Genres',types:['post','book'],terms:terms(['fiction','classic'])},
      {slug:'region',hierarchical:false,name:'Regions',types:['page'],terms:terms(['west'])}],
    pages:([
      {id:'home',type:'page',slug:''},{id:'index',type:'page',slug:'blog'},{id:'page',type:'page',slug:'page-a'},
      {id:'a',type:'post',slug:'article',categories:['one','two'],tags:['people'],terms:{genre:['fiction']},authorId:'writer',comments:false},
      {id:'b',type:'post',slug:'draft',authorId:'writer',draft:true,pending:true},
      {id:'work',type:'book',slug:'book',authorId:'editor'},
      {id:'private',type:'post',slug:'protected',visibility:'password',passwordId:'token',publishAt:'2099-05-01T12:00:00Z'},
      {id:'gone',type:'post',slug:'trash',trashedAt:'2026-01-01'}] satisfies Omit<Entry,'children'|'title'>[]).map(p=>({...p,children:[],title:p.id}))}
  return {site,user,authors}
}
test('one bulk edit preserves unrelated entries, privacy, schedules and previously assigned terms',()=>{
  const current=sample(), before=structuredClone(current)
  const {next,count}=bulkChanges(current,['a','b','private'],{workflow:'pending',authorId:'editor',sticky:'pin',
    comments:'default','term:categories:one':'remove','term:categories:three':'add','term:tags:news':'add',
    'term:genre:fiction':'remove','term:genre:classic':'add'})
  assert.deepEqual(current,before)
  assert.equal(count,3)
  const post=next.pages[3], locked=next.pages[6]
  assert.deepEqual(post.categories,['two','three'])
  assert.deepEqual(post.tags,['people','news'])
  assert.deepEqual(post.terms,{genre:['classic']})
  assert.equal(post.authorId,'editor')
  assert.equal(post.sticky,true)
  assert.equal('comments' in post,false)
  assert.ok(post.draft && post.pending)
  assert.equal(locked.visibility,'password')
  assert.equal(locked.passwordId,'token')
  assert.equal(locked.publishAt,'2099-05-01T12:00:00Z')
  assert.equal(next.pages[5],current.site.pages[5])
  assert.equal(next.tags,current.site.tags)
})

test('mixed selections apply comments, sticky posts and terms only to supporting types',()=>{
  const current=sample()
  assert.deepEqual(listGroups(current.site,'page').map(g=>g.slug),['region'])
  const {next}=bulkChanges(current,['page','work','a'],{comments:'open',sticky:'pin','term:tags:news':'add',
    'term:genre:classic':'add','term:region:west':'add'})
  const page=next.pages[2],post=next.pages[3],book=next.pages[5]
  assert.deepEqual(page.terms,{region:['west']})
  assert.equal(page.comments,true)
  assert.ok(!('sticky' in page) && !('tags' in page))
  assert.deepEqual(post.terms,{genre:['fiction','classic']})
  assert.equal(post.sticky,true)
  assert.equal(post.comments,true)
  assert.deepEqual(book.tags,['news'])
  assert.deepEqual(book.terms,{genre:['classic']})
  assert.ok(!('sticky' in book) && !('comments' in book))
  assert.throws(()=>bulkChanges(current,['work'],{comments:'open'}))
  assert.throws(()=>bulkChanges(current,['page'],{'term:genre:fiction':'add'}))
})

test('invalid or stale selections cannot partially change the draft',()=>{
  const current=sample(), before=structuredClone(current)
  for(const id of ['gone','home','index','missing']) assert.throws(()=>bulkChanges(current,['a',id],{workflow:'draft'}))
  const invalid:Record<string,string>[]=[{},{'term:categories:one':'add'},{workflow:'publish'}, {comments:'yes'}, {sticky:'yes'},
    {'term:tags:missing':'add'}, {'term:constructor:test':'add'}, {authorId:'unknown'}, {authorId:'helper'}]
  for(const values of invalid) {
    assert.throws(()=>bulkChanges(current,['a'],values))
  }
  assert.deepEqual(current,before)
})

test('contributors can submit their own eligible drafts, only reviewers can reassign or bulk pin',()=>{
  const current=sample()
  const writer={...current,user:authors[1]}, helper={...current,user:{...authors[3],id:'writer'}}
  assert.equal(selectableEntry(current.site,helper.user,current.site.pages[3]),false)
  assert.equal(selectableEntry(current.site,helper.user,current.site.pages[4]),true)
  assert.throws(()=>bulkChanges(helper,['b'],{workflow:'ready'}))
  assert.throws(()=>bulkChanges(writer,['b'],{authorId:'editor'}))
  assert.throws(()=>bulkChanges(writer,['a'],{sticky:'pin'}))
  assert.throws(()=>bulkChanges(writer,['private'],{workflow:'draft'}))
  assert.throws(()=>bulkChanges(current,['work'],{authorId:'writer'}))
  const {next}=bulkChanges(helper,['b'],{workflow:'pending','term:tags:people':'add'})
  assert.equal(next.pages[4].pending,true)
  assert.deepEqual(next.pages[4].tags,['people'])
  assert.equal(bulkChanges(writer,['b'],{workflow:'ready'}).next.pages[4].draft,false)
  assert.equal(bulkChanges(current,['a'],{workflow:'draft',authorId:'helper'}).next.pages[3].authorId,'helper')
})

test('permalink-changing assignments update internal links without mutating the previous snapshot',()=>{
  const current=sample()
  current.site.settings.permalink='/:category/:author/:slug'
  current.site.menus=[{id:'menu',name:'Menu',items:[{id:'link',text:'Article',url:'/one/writer/article?from=nav'}]}]
  const {next}=bulkChanges(current,['a'],{authorId:'editor','term:categories:one':'remove'})
  assert.equal(next.menus![0].items[0].url,'/two/editor/article?from=nav')
  assert.equal(current.site.menus[0].items[0].url,'/one/writer/article?from=nav')
})

test('two draft updates use one compact SQLite save and never publish or overwrite a concurrent edit',t=>{
  const db=new DatabaseSync(':memory:')
  const store=createContentStore(db,createAccounts(db),{plugins:{Quote:{}},themes:{Forma:''}},site=>({site}))
  t.after(()=>{store.close();db.close()})
  const initial=store.state(user).site
  const original=initial.pages[4]
  for(let i=0;i<8;i++) initial.pages.push({...copy(original),slug:'post-'+i})
  store.save(user,{site:initial,version:0},true)
  const {site,version}=store.state(user)
  const ids=[site.pages[4].id,site.pages.at(-1)!.id]
  const {next}=bulkChanges({site,user,authors},ids,{workflow:'pending',comments:'closed'})
  const payload={version,...draftPayload(site,next)}
  assert.equal(payload.patch?.entries?.length,2)
  store.save(user,payload,false)
  assert.equal(store.state(user).version,version+1)
  assert.equal(store.state(user).site.pages.filter(p=>p.pending).length,2)
  assert.equal(store.published()!.site.pages.some(p=>p.pending),false)
  assert.throws(()=>store.save(user,payload,false),{status:409})
})

test('screen options are scoped by list and account with safe defaults for damaged storage',t=>{
  const store=new Map([['plinth:entry-list:local:post','{"size":35,"columns":["author","term:genre"]}'],
    ['plinth:entry-list:local:page','{"size":999,"columns":true}'],['plinth:entry-list:writer:post','{']])
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(key:string)=>store.get(key)??null}})
  t.after(()=>{Reflect.deleteProperty(globalThis,'localStorage')})
  assert.deepEqual(listPreferences(user,'post'),{size:35,columns:['author','term:genre']})
  assert.equal(listPreferences(user,'page').size,20)
  assert.equal(listPreferences(authors[1],'post').size,20)
})
