import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import test,{type TestContext} from 'node:test'
import {openDatabase} from '../../server/sqlite.ts'
import {createContentStore} from '../../server/content/content-store.ts'
import {compilePublication} from '../../server/content/publication.ts'
import {createPluginRecovery} from '../../server/extensions/plugin-recovery.ts'
import type {User} from '../../types/admin.ts'
import type {Plugins} from '../../types/extensions.ts'
import {block} from '../../public/blocks/model.ts'
import {newLayout} from '../../public/design/layouts.ts'
import {gallery} from '../../public/extensions/catalog.ts'
import Quote from '../../plugins/Quote.ts'

const admin:User={id:'local',role:'administrator',name:'Admin'}
const author:User={id:'writer',role:'author',name:'Writer'}
const accounts={byId:(id:string)=>[admin,author].find(user=>user.id===id)}
const verify=()=>{}

function fixture(t:TestContext) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-draft-copies-'))
  let close=()=>{}
  t.after(()=>{close();rmSync(dir,{recursive:true})})
  return function open(plugins:Plugins={Quote}) {
    close()
    const db=openDatabase(join(dir,'plinth.sqlite'))
    const recovery=createPluginRecovery(db,plugins,{},new Map(),false)
    const extensions={plugins,themes:{Forma:''},recovery}
    const store=createContentStore(db,accounts,extensions,(site,mode)=>compilePublication(site,{...extensions,...mode,accounts}),{starter:'blank'})
    close=()=>{store.close();db.close()}
    return {db,store}
  }
}

test('a release restore preserves the complete saved draft across restart, and recovering it protects the displaced draft',async t=>{
  const open=fixture(t)
  const {store,db}=open()
  const initial=store.state(admin)
  initial.site.packages=gallery.filter(pkg=>['Letterpress','Notice'].includes(pkg.id)).map(pkg=>({...pkg,version:'1.9.0'}))
  await store.save(admin,initial,true)
  const live=store.published()!.files.get('/')!.content
  const design=store.state(admin)
  const {site}=design
  site.name='Café notes'
  site.pages[0].title='Unpublished home'
  site.settings={tagline:'New tagline',timezone:'Europe/London',language:'fr'}
  site.menus=[{id:'main',name:'Main',items:[{id:'home',text:'Start here',url:'/'}]}]
  site.primaryMenu='main'
  site.styles={accent:'#734b32'}
  site.templates=[newLayout(site,'not-found','Missing page')]
  site.patterns=[{id:'note',kind:'pattern',name:'Editorial note',children:[block('paragraph',{text:'A reusable note'})]}]
  site.plugins=['Notice']
  site.pluginSettings={Notice:{message:'Draft only'}}
  site.categories=[{slug:'fieldwork',name:'Field work'}]
  for(const pkg of site.packages!) pkg.version='1.10.0'
  store.save(admin,design)

  const passwordId=store.addProtection('stored-hash')
  const first=store.state(author)
  first.site.pages.push({id:'edited',type:'post',authorId:author.id,title:'First pass',slug:'edited',children:[],
    visibility:'password',passwordId,categories:['fieldwork']})
  store.save(author,first)
  const second=store.state(author)
  second.site.pages[0].title='Second pass'
  store.save(author,second)
  const last=store.state(author)
  last.site.pages[0].title='Final pass'
  last.site.pages.push({id:'once',type:'post',authorId:author.id,title:'Saved once',slug:'once',draft:true,
    fields:{credit:'Other author'},seoTitle:'Unpublished title',children:[block('paragraph',{text:'Private draft body'})]})
  store.save(author,last)
  assert.equal(store.revisions(author,'once').length,0)
  assert.equal(store.revisions(author,'edited').length,2)

  const saved=store.state(admin)
  const draft=db.prepare('SELECT draft FROM site').get()!.draft
  assert.ok(typeof draft==='string')
  const review=store.reviewRestore(admin,'release',1)
  const {impact}=review
  assert.equal(impact.removed,2)
  assert.equal(impact.overwritten,1)
  assert.equal(impact.unpublished,3)
  assert.equal(impact.bytes,Buffer.byteLength(draft))
  assert.deepEqual(impact.shared,['Site details','Settings','Styles','Plugins','Packages','Navigation','Patterns','Taxonomies'])
  assert.deepEqual(impact.templates,['Missing page'])
  assert.deepEqual(impact.downgrades,[
    {kind:'theme',id:'Letterpress',from:'1.10.0',to:'1.9.0'},
    {kind:'plugin',id:'Notice',from:'1.10.0',to:'1.9.0'}
  ])
  assert.throws(()=>store.restore(author,'release',1,review,verify),{status:403})
  const replaced=store.restore(admin,'release',1,review,verify)
  assert.equal(replaced.version,saved.version+1)
  assert.equal(db.prepare('SELECT content FROM draft_copies WHERE id=?').get(replaced.copyId)?.content,draft)
  assert.deepEqual(store.state(admin).site,store.release(admin,1))
  assert.equal(store.published()!.files.get('/')!.content,live)

  const {store:restarted,db:reopened}=open()
  const displaced=restarted.state(admin)
  const priorReview=restarted.reviewPublication(admin,displaced)
  assert.throws(()=>restarted.draftCopies(author),{status:403})
  assert.throws(()=>restarted.reviewRestore(author,'recovery',replaced.copyId),{status:403})
  const {copies}=restarted.draftCopies(admin)
  assert.equal(copies.length,1)
  assert.deepEqual({...copies[0]},{created:copies[0].created,id:replaced.copyId,version:saved.version,source:'release',bytes:impact.bytes})
  const recovery=restarted.reviewRestore(admin,'recovery',replaced.copyId)
  assert.deepEqual(recovery.site,saved.site)
  assert.deepEqual(recovery.impact.downgrades,[])
  const recovered=restarted.restore(admin,'recovery',replaced.copyId,recovery,verify)
  assert.deepEqual(restarted.state(admin).site,saved.site)
  assert.equal(reopened.prepare('SELECT draft FROM site').get()?.draft,draft)
  assert.deepEqual(restarted.state(author).site.pages,last.site.pages)
  assert.equal(restarted.protection(passwordId),'stored-hash')
  assert.deepEqual(restarted.reviewRestore(admin,'recovery',recovered.copyId).site,displaced.site)
  assert.deepEqual(restarted.draftCopies(admin).copies.map(row=>row.source),['recovery','release'])
  assert.equal(restarted.state(admin).releases.length,1)
  assert.deepEqual(restarted.published()!.files.get('/')!.content,live)
  const current=restarted.state(admin)
  assert.throws(()=>restarted.publish(admin,current,priorReview.review,verify),{status:409})
  const publication=restarted.reviewPublication(admin,current)
  assert.ok(publication.entries.some(row=>row.id==='edited' && row.kind==='restricted'))
  assert.ok(!publication.entries.some(row=>row.id==='once'))
  await restarted.publish(admin,current,publication.review,verify)
  assert.match(restarted.published()!.files.get('/')!.content.toString(),/Unpublished home/)
})

test('a failed copy, incorrect saved bytes or failed final verification rolls back the entire replacement',async t=>{
  const open=fixture(t)
  const {db,store}=open()
  await store.save(admin,store.state(admin),true)
  const next=store.state(admin)
  next.site.styles={accent:'#457382'}
  next.site.pages[0].title='Must survive'
  store.save(admin,next)
  const before=store.state(admin),live=store.published(),history=store.styleHistory(admin)
  const review=store.reviewRestore(admin,'release',1)
  const restore=(check=verify)=>store.restore(admin,'release',1,review,check)
  function unchanged() {
    assert.deepEqual(store.state(admin),before)
    assert.equal(db.prepare('SELECT draft FROM site').get()?.draft,JSON.stringify(before.site))
    assert.deepEqual(store.draftCopies(admin).copies,[])
    assert.deepEqual(store.styleHistory(admin),history)
    assert.equal(store.published(),live)
  }
  db.exec("CREATE TRIGGER reject_copy BEFORE INSERT ON draft_copies BEGIN SELECT RAISE(ABORT,'copy failed'); END")
  assert.throws(()=>restore(),/copy failed/)
  unchanged()
  db.exec(`DROP TRIGGER reject_copy;
    CREATE TRIGGER corrupt_copy AFTER INSERT ON draft_copies BEGIN UPDATE draft_copies SET content='{}' WHERE id=new.id; END`)
  assert.throws(()=>restore(),{status:500,message:/verify the recovery copy/})
  unchanged()
  db.exec('DROP TRIGGER corrupt_copy')
  assert.throws(()=>restore(()=>{
    if(db.prepare('SELECT 1 FROM draft_copies').get()) throw Error('Verification failed after write')
  }),/Verification failed after write/)
  unchanged()
  assert.deepEqual(open().store.state(admin),before)
})

test('a recovery copy from Replace stays available when its project plugin or page protection is missing',async t=>{
  const open=fixture(t)
  const {store}=open()
  await store.save(admin,store.state(admin),true)
  const draft=store.state(admin)
  const passwordId=store.addProtection('test-hash')
  draft.site.plugins=['Quote']
  draft.site.pages.push({id:'protected',type:'page',title:'Protected',slug:'protected',visibility:'password',passwordId,
    children:[block('plugin-Quote',{text:'Saved quotation'})]})
  const {version}=store.save(admin,draft)
  const {copyId}=store.replaceImport(admin,store.release(admin,1),version,verify)
  const replaced=store.state(admin)
  const withoutPlugin=open({}).store
  const review=withoutPlugin.reviewRestore(admin,'recovery',copyId)
  assert.throws(()=>withoutPlugin.restore(admin,'recovery',copyId,review,verify),/installed plugin/i)
  assert.deepEqual(withoutPlugin.state(admin),replaced)
  assert.deepEqual(withoutPlugin.draftCopies(admin).copies.map(row=>row.source),['import'])
  const {store:restarted,db}=open()
  const retry=restarted.reviewRestore(admin,'recovery',copyId)
  assert.deepEqual(retry.site,draft.site)
  db.prepare('DELETE FROM protections WHERE id=?').run(passwordId)
  assert.throws(()=>restarted.restore(admin,'recovery',copyId,retry,verify),{status:409,message:/password/})
  assert.deepEqual(restarted.state(admin),replaced)
  assert.equal(restarted.draftCopies(admin).copies.length,1)
  assert.equal(restarted.published()!.guarded.size,0)
})
