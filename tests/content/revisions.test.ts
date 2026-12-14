import type {TestContext} from 'node:test'
import type {Entry,Site} from '../../types/content.ts'
import type {Block} from '../../types/blocks.ts'
import type {EditorState} from '../../types/admin.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdtempSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {DatabaseSync} from 'node:sqlite'
import {createAccounts} from '../../server/admin/accounts.ts'
import {createCMS} from '../../server.ts'
import {compareEntries,compareReleases,compareText,changeRows,recoveryChanges} from '../../public/content/revisions.ts'

type Revision=Omit<Entry,'slug'>
const entry=():Revision=>({id:'home',type:'page',title:'A garden',updatedAt:'2026-11-14',children:[
  {id:'hero',type:'group',name:'Hero',children:[
    {id:'a',type:'heading',text:'Green garden',size:48},
    {id:'b',type:'paragraph',text:'A quiet space.'}
  ]},
  {id:'end',type:'section',children:[]}
]})

test('revision changes include entry fields, nested block settings and text, without shifts from insertion',()=>{
  const before=entry(),after=entry()
  after.updatedAt='2026-11-15'
  after.title='A new garden'
  after.children[0].children![0].size=42
  after.children[0].children![1].text='A peaceful space.'
  after.children[0].children!.unshift({id:'c',type:'paragraph',text:'Meet the designer.'})
  const changes=compareEntries(before,after)
  assert.deepEqual(changes.map(c=>c.name),['Entry · Title','Heading · Size','Paragraph · Text','Paragraph'])
  assert.deepEqual(changes.map(c=>c.kind),['Edited','Edited','Edited','Added'])
  assert.equal(changes[1].before,'48')
  assert.equal(changes[1].after,'42')
  assert.match(changes[3].after!,/Meet the designer/)
  assert.equal(compareEntries(after,before).at(-1)!.name,'Paragraph · Text')
  assert.equal(compareEntries(after,before).filter(c=>c.kind==='Removed').length,1)
})

test('nested moves, reordering and deletion preserve identities while password references stay hidden',()=>{
  const before=entry(),after=entry()
  after.children[1].children!.push(after.children[0].children!.pop()!)
  after.passwordId='internal-password-id'
  const changes=compareEntries(before,after)
  assert.equal(changes.length,2)
  assert.equal(changes.at(-1)!.kind,'Moved')
  assert.match(changes.at(-1)!.before!,/Hero/)
  assert.match(changes.at(-1)!.after!,/Section/)
  assert.doesNotMatch(changeRows(changes),/internal-password-id/)
  const reordered=entry()
  reordered.children.reverse()
  assert.deepEqual(compareEntries(before,reordered).map(c=>c.kind),['Moved','Moved'])
  assert.deepEqual(compareEntries(before,entry()),[])
})

test('word comparisons highlight edits, safely escape markup and bound long comparisons',()=>{
  assert.deepEqual(compareText('A quiet space.','A peaceful space.'),['A <del>quiet</del> space.','A <ins>peaceful</ins> space.'])
  assert.deepEqual(compareText('Café','Caffè'),['<del>Café</del>','<ins>Caffè</ins>'])
  const html=changeRows([{kind:'Added',name:'<script>',after:'<img src=x onerror=bad()>'}])
  assert.doesNotMatch(html,/<script|<img/)
  assert.match(html,/&lt;script&gt;/)
  assert.match(html,/&lt;img/)
  const long='word '.repeat(2500)
  assert.deepEqual(compareText(long,long+'end'),['<del>'+long+'</del>','<ins>'+long+'end</ins>'])
})

test('recovery compares templates and page order while keeping site configuration private',()=>{
  const current={pages:[entry(),{id:'two',title:'Second'}],templates:[{id:'layout',title:'Article',type:'template',children:[] as Block[]}],
    settings:{email:'old@example.test'}}
  const next=structuredClone(current)
  next.pages.reverse()
  next.templates[0].children.push({id:'label',type:'paragraph',text:'By the author'})
  next.settings.email='new@example.test'
  const rows=recoveryChanges(current,next)
  assert.equal(rows[0].name,'Pages · Order')
  assert.match(changeRows(rows),/By the author/)
  assert.match(changeRows(rows),/Site · Settings/)
  assert.doesNotMatch(JSON.stringify(rows),/example.test/)
})

test('whole-site comparison matches entries, templates and patterns by identity and skips timestamp noise',()=>{
  const before={pages:[entry(),{id:'post',type:'post',title:'First post',children:[]}] as Revision[],
    templates:[{id:'layout',type:'template',title:'Article',children:[] as Block[]}],
    patterns:[{id:'pattern',name:'Subscribe',children:[]}]}
  const after=structuredClone(before)
  after.pages[0].updatedAt='2026-11-18'
  after.pages[1].publishedAt='2026-11-18'
  assert.deepEqual(compareReleases(before,after),[])
  after.pages[0].title='In the garden'
  after.pages[0].children[0].children![1].text='More plants.'
  after.pages.reverse()
  after.pages.push({id:'new',type:'post',title:'A new post',children:[]})
  after.templates[0].children.push({id:'date',type:'heading',text:'New heading'})
  after.patterns=[]
  const sections=compareReleases(before,after)
  assert.deepEqual(sections.map(g=>[g.category,g.title,g.kind]),[
    ['Pages','Order','Moved'],['Pages','In the garden','Edited'],['Posts','A new post','Added'],
    ['Templates','Article','Edited'],['Patterns','Subscribe','Removed']])
  assert.equal(sections[0].changes()[0].before,'A garden → First post')
  assert.deepEqual(sections[1].changes().map(c=>c.after),['In the garden','More plants.'])
  assert.match(sections[3].changes()[0].after!,/New heading/)
  assert.equal(sections[4].changes()[0].before,'Subscribe')
})

test('release details show named references, design, settings and extension changes without private values',()=>{
  const before:{pages:Revision[],templates:{id:string,title:string}[],settings:object,styles:object,theme:string,plugins:string[],
    packages?:{kind:'plugin',id:string,title:string,version:string,settings:{url:string}}[],pluginSettings?:Record<string,Record<string,string>>}={pages:[entry()],templates:[{id:'internal-layout',title:'Story'}],
    settings:{discussion:{approval:true}},styles:{accent:'#999999'},theme:'Forma',plugins:[]}
  const after=structuredClone(before)
  Object.assign(after.pages[0],{authorId:'internal-user',layoutId:'internal-layout',passwordId:'internal-password',
    fields:{details:'private-field'}})
  after.pages[0].children.push({id:'internal-block',type:'plugin-internal-plugin',values:{token:'private-token'}},
    {id:'internal-link',type:'link',url:'https://example.test/?token=private-key'},
    {id:'internal-embed',type:'custom-html',html:'private-embed'})
  after.styles={accent:'#cc1122',elements:{heading:{size:50}},palette:[{id:'internal-palette',name:'Sky',value:'#aaddff'}]}
  after.settings={tagline:'Welcome',discussion:{approval:false,moderationKeywords:'private-words'},
    contact:'private-contact',privacyPageId:'home'}
  after.packages=[{id:'internal-plugin',kind:'plugin',title:'Byline',version:'1.2.3',settings:{url:'private-endpoint'}}]
  after.plugins=['internal-plugin']
  after.theme='Folio'
  after.pluginSettings={'internal-plugin':{url:'private-url'}}
  const groups=compareReleases(before,after,[{id:'internal-user',name:'Jules'}])
  const details=groups.map(g=>[g.title,g.changes()] as const)
  assert.deepEqual(details.map(([title])=>title),['A garden','Preferences','Global styles','Themes and plugins'])
  assert.equal(details[0][1].find(row=>row.kind==='Added')?.name,'Byline')
  const snapshot=JSON.stringify(details)
  for(const visible of ['Jules','Story','Welcome','Approval','Off','Sky','Size · 50','#cc1122','Byline · 1.2.3','Folio','Value hidden']) {
    assert.ok(snapshot.includes(visible),visible)
  }
  assert.doesNotMatch(snapshot,/private-|internal-/)
})

async function historySite(t:TestContext) {
  const dir=mkdtempSync(join(tmpdir(),'plinth-releases-'))
  const db=new DatabaseSync(join(dir,'plinth.sqlite'))
  let server:ReturnType<typeof createCMS>
  t.after(async()=>{
    if (server?.listening) await new Promise<void>(done=>server.close(()=>done()))
    db.close()
    rmSync(dir,{recursive:true})
  })
  createAccounts(db)
  for(const role of ['administrator','editor','author']) {
    db.prepare('INSERT INTO accounts(id,name,email,password,role,owner) VALUES(?,?,?,?,?,?)')
      .run(role,role,role+'@example.test','fake',role,Number(role==='administrator'))
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(createHash('sha256').update(role).digest('hex'),role,Date.now()+60000)
  }
  server=createCMS(dir)
  await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
  const address=server.address()
  assert.ok(address && typeof address==='object')
  const base='http://127.0.0.1:'+address.port+'/api/'
  const get=(path:string,role='administrator')=>fetch(base+path,{headers:{cookie:'plinth_administrator='+role}})
  const save=(site:Site,version:number)=>fetch(base+'draft',{method:'POST',headers:{origin:new URL(base).origin,'x-plinth':'editor',
    cookie:'plinth_administrator=administrator'},body:JSON.stringify({site,version,intent:'edit'})})
  return {db,get,save}
}

test('release history is administrator-only and pages past 30 without gaps when a newer release appears',async t=>{
  const {db,get}=await historySite(t)
  const state:EditorState=await (await get('site')).json()
  const add=db.prepare('INSERT INTO releases (created,content) VALUES (?,?)')
  const seed=(id:number)=>add.run(new Date(Date.UTC(2026,0,id)).toISOString(),JSON.stringify({...state.site,name:'Release '+id}))
  for(let i=1;i<=65;i++) seed(i)
  assert.equal((await get('releases','anonymous')).status,401)
  assert.equal((await get('releases','editor')).status,403)
  assert.equal((await get('releases','author')).status,403)
  assert.equal((await get('releases/1','author')).status,403)
  for (const cursor of ['','0','-2','1e2','9007199254740992']) {
    assert.equal((await get('releases?before='+cursor)).status,400)
  }
  type Batch={releases:EditorState['releases'],before:number|null}
  const first:Batch=await (await get('releases')).json()
  assert.deepEqual(Object.keys(first.releases[0]).sort(),['created','id'])
  assert.equal(first.before,36)
  seed(66)
  const second:Batch=await (await get('releases?before='+first.before)).json()
  assert.equal(second.before,6)
  const third:Batch=await (await get('releases?before='+second.before)).json()
  assert.equal(third.before,null)
  assert.deepEqual([...first.releases,...second.releases,...third.releases].map(r=>r.id),Array.from({length:65},(_,i)=>65-i))
  assert.equal((await (await get('releases/1')).json()).name,'Release 1')
  const current:EditorState=await (await get('site')).json()
  assert.equal(current.releases.length,30)
  assert.equal(current.releases[0].id,66)
  assert.deepEqual(current.site,state.site)
  assert.equal(current.version,state.version)
})

test('an administrator reviews a release against the current draft even when comparing two old releases',async t=>{
  const {db,get,save}=await historySite(t)
  const {site,version}:EditorState=await (await get('site')).json()
  const add=db.prepare('INSERT INTO releases (created,content) VALUES (?,?)')
  for(const name of ['One','Two']) add.run(new Date().toISOString(),JSON.stringify({...site,name}))
  site.pages[0].title='Changed since those versions'
  site.pages.push({id:'in-review',type:'post',slug:'notes',title:'Private draft',draft:true,authorId:'author',children:[]})
  assert.equal((await save(site,version)).status,200)
  for(const id of [1,2]) {
    const url='releases/'+id+'?review=1'
    assert.equal((await get(url,'editor')).status,403)
    const review=await (await get(url)).json()
    assert.equal(review.version,version+1)
    assert.ok(review.impact.bytes>0)
    assert.deepEqual([review.impact.removed,review.impact.overwritten,review.impact.unpublished],[1,1,2])
    assert.doesNotMatch(JSON.stringify(review),/Private draft|Changed since those versions/)
  }
})

test('style snapshots are administrator-only, transactional, bounded and independent of page edits',async t=>{
  const {db,get,save}=await historySite(t)
  const {site}:EditorState=await (await get('site')).json()
  const history=async()=>(await get('styles/history')).json()
  assert.equal((await get('styles/history','anonymous')).status,401)
  assert.equal((await get('styles/history','editor')).status,403)
  assert.equal((await get('styles/history','author')).status,403)
  assert.deepEqual(await history(),{version:0,revisions:[]})
  const original=site.styles||{}
  site.styles={accent:'#336699',customCSS:'.heading { color: blue }'}
  assert.equal((await save(site,0)).status,200)
  const saved=await history()
  assert.equal(saved.version,1)
  assert.equal(saved.revisions.length,2)
  const [current,baseline]=saved.revisions
  assert.equal(current.actor,'administrator')
  assert.ok(Date.parse(current.created))
  assert.deepEqual(current.styles,site.styles)
  assert.deepEqual(baseline,{id:baseline.id,theme:site.theme,created:null,actor:null,styles:original})
  site.pages[0].title='A new home'
  assert.equal((await save(site,1)).status,200)
  site.styles={accent:'invalid'}
  assert.equal((await save(site,2)).status,400)
  site.styles={accent:'#102030'}
  assert.equal((await save(site,1)).status,409)
  assert.deepEqual(await history(),{version:2,revisions:saved.revisions})
  for(let i=2;i<=32;i++) {
    site.styles={accent:'#0000'+String(i).padStart(2,'0')}
    assert.equal((await save(site,i)).status,200)
  }
  const recent=await history()
  assert.equal(recent.revisions.length,30)
  assert.equal(recent.revisions[0].styles.accent,'#000032')
  assert.equal(recent.revisions.at(-1)!.styles.accent,'#000003')
  assert.equal(db.prepare("SELECT COUNT(*) AS total FROM revisions WHERE pageId='@styles'").get()?.total,30)
  const rows=await (await get('revisions/'+site.pages[0].id)).json()
  assert.equal(rows.length,1)
  assert.equal((await get('revisions/@styles')).status,404)
})
