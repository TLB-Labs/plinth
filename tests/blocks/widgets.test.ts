import type {BlockOptions} from '../../types/blocks.ts'
import type {Site,Entry} from '../../types/content.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { block, starter } from '../../public/blocks/model.ts'
import { escape, mediaURL, renderPage, safeURL } from '../../public/site/render.ts'
import { localDate, utcDate } from '../../public/content/entry.ts'
import { blockChoices, searchBlocks } from '../../public/editor/inserter.ts'
import { setInspectorValue } from '../../public/editor/inspector.ts'
import { sourceBlocks } from '../../server/content/block-source.ts'
import { newLayout } from '../../public/design/layouts.ts'
import { validWidget, widgetContent, widgetElements, widgetInspector } from '../../public/blocks/widgets.ts'
import { compilePublication } from '../../server/content/publication.ts'

const elements=widgetElements(block)
const options={escape,mediaURL,safeURL}
const view=(site:Site,page:Entry,type:string,settings:BlockOptions={},context:{rows?:Entry[]}={})=>widgetContent(site,page,{type,...settings},{...options,...context})!
function example() {
  const site=starter()
  site.plugins=[]
  site.settings={language:'en-GB',timezone:'America/Los_Angeles',postsPerPage:1}
  site.categories=[{slug:'art',name:'Art'},{slug:'prints',name:'Prints',parent:'art'},{slug:'empty',name:'Unused'}]
  site.tags=[{slug:'studio',name:'In & out'},{slug:'hidden',name:'Unreleased'}]
  const profile={id:'p1',name:'Jo Lee',bio:'Writer <b>text</b>',url:'https://example.test/?a=1&b=2'}
  site.authors=[profile]
  const post=site.pages.at(-1)!
  Object.assign(post,{authorId:profile.id,categories:['art','prints'],tags:['studio'],
    publishedAt:'2024-03-01T01:10:00.000Z',updatedAt:'2024-03-02T01:10:00.000Z'})
  const older={...post,id:'earlier',title:'Earlier',slug:'earlier',children:[],categories:['prints'],publishedAt:'2024-02-01T01:10:00.000Z'}
  site.pages.push(older)
  const states=[{draft:true},{pending:true},{trashedAt:'2024-03-03T12:00:00Z'},{visibility:'private'},{visibility:'password'},{publishAt:'2100-01-01T00:00:00Z'}] as const
  for(const [index,state] of states.entries()) {
    const id='secret-'+index
    site.pages.push({...post,...state,id,title:id,slug:id,children:[],tags:['hidden'],publishedAt:'2024-04-02T01:10:00.000Z'})
  }
  return {site,post,older,profile}
}

test('widget defaults and compact inspector choices are valid and unrelated blocks pass through',()=>{
  const {site,post}=example()
  for(const [key,[,,create]] of Object.entries(elements)) {
    const b=create()
    assert.equal(b.type,key)
    assert.equal(validWidget(b),true)
    assert.equal(typeof widgetContent(site,post,b,{...options,edit:true}),'string')
    const control=(prop:string)=>{assert.ok(Object.hasOwn(b,prop));return prop}
    const panel=widgetInspector(b,{group:(_,html)=>html,check:control,dropdown:control,textInput:control})
    if(!['word-count','query-count'].includes(key)) assert.ok(panel)
  }
  assert.equal(validWidget({type:'reading-time',speed:'0'}),false)
  assert.equal(validWidget({type:'calendar',showMonths:1}),false)
  assert.equal(validWidget({type:'tag-cloud',taxonomy:'pages'}),false)
  assert.equal(validWidget({type:'post-link',linkLabel:'x'.repeat(251)}),false)
  assert.equal(validWidget({type:'heading'}),true)
  assert.equal(widgetContent(site,post,{type:'heading'},options),undefined)
})

test('calendar uses the site time zone across leap day and links only public periods',()=>{
  const {site,post,older}=example()
  const html=view(site,post,'calendar')
  assert.match(html,/href="\/archive\/2024\/02">February 2024/)
  assert.match(html,/href="\/designing-for-light" aria-label="29 · Designing for light">29/)
  assert.match(html,/rel="prev" href="\/archive\/2024\/01"/)
  assert.doesNotMatch(html,/secret|2024\/04|2100/)
  assert.match(html,/<thead><tr><th scope="col" abbr="Monday">/)
  site.settings!.weekStarts=6
  assert.match(view(site,post,'calendar'),/<thead><tr><th scope="col" abbr="Saturday">/)
  assert.match(view(site,post,'calendar',{weekStarts:'monday'}),/<thead><tr><th scope="col" abbr="Monday">/)
  assert.match(view(site,post,'calendar',{weekStarts:'wednesday'}),/<thead><tr><th scope="col" abbr="Wednesday">/)
  assert.equal(validWidget({type:'calendar',weekStarts:'yesterday'}),false)
  site.settings!.weekStarts=0
  assert.match(view(site,post,'calendar',elements.calendar[2]()),/<thead><tr><th scope="col" abbr="Sunday">/)
  assert.match(view(site,older,'calendar',{monthSource:'entry',weekStarts:'sunday'}),/abbr="Sunday">Sun.*rel="next" href="\/archive\/2024\/02"/s)
  site.pages.push({...post,id:'another',slug:'another'})
  assert.match(view(site,post,'calendar'),/href="\/archive\/2024\/02" aria-label="29 · 2 posts/)
  assert.match(view(site,post,'post-date'),/>29 Feb 2024</)
  assert.match(view(site,post,'post-date',{dateKind:'modified',showTime:true}),/1 Mar 2024.*17:10/)
})

test('custom dates keep the selected instant across time zones, calendar boundaries and copies',()=>{
  const {site,post,older}=example()
  assert.equal(localDate(0,'UTC'),'1970-01-01T00:00')
  assert.equal(utcDate('1970-01-01T00:00','UTC'),'1970-01-01T00:00:00.000Z')
  assert.throws(()=>utcDate('2024-03-10T02:30','America/Los_Angeles'),/does not exist/)
  const date=elements.date[2]()
  const when=utcDate('2024-02-29T23:45','America/Los_Angeles')
  assert.equal(when,'2024-03-01T07:45:00.000Z')
  setInspectorValue(date,'customDate',when)
  setInspectorValue(date,'dateFormat','full')
  setInspectorValue(date,'showTime',true)
  setInspectorValue(date,'link',true)
  const [copy]=sourceBlocks(structuredClone([date]),[])
  assert.deepEqual(copy,date)
  assert.ok(validWidget(copy))
  assert.match(view(site,post,'date',copy),/href="\/designing-for-light"><time datetime="2024-03-01T07:45:00.000Z">Thursday, 29 February 2024.*23:45/)
  assert.match(view(site,older,'date',copy),/href="\/earlier"><time .*Thursday, 29 February 2024/)
  site.settings={language:'en-GB',timezone:'Pacific/Kiritimati',dateStyle:'long'}
  assert.equal(localDate(when,site.settings.timezone),'2024-03-01T21:45')
  assert.match(view(site,post,'date',date),/Friday, 1 March 2024.*21:45/)
  date.showTime=false
  date.dateFormat='site'
  assert.match(view(site,post,'date',date),/>1 March 2024<\/time>/)
  assert.equal(date.customDate,when)
})

test('date and type label blocks are searchable, use valid fields and do not publish malformed dates',()=>{
  const {site,post}=example()
  const choices=blockChoices({site,page:post,user:{role:'administrator'}})
  for(const [term,key] of [['date','date'],['custom date','date'],['last modified','post-date'],['post type label','post-type-label']]) {
    assert.equal(searchBlocks(choices,term)[0]?.key,key)
  }
  for(const customDate of [undefined,'','2025-02-29T20:00Z','2024-04-31T08:00Z','2024-06-01T00:00','<script>']) {
    assert.equal(validWidget({type:'date',customDate}),false)
    assert.equal(view(site,post,'date',{customDate}),'')
  }
  const date=elements.date[2]()
  assert.equal(validWidget({...date,dateFormat:'custom'}),false)
  assert.equal(validWidget({...date,showTime:1}),false)
  assert.equal(validWidget({type:'post-type-label',link:'yes'}),false)
  assert.throws(()=>sourceBlocks([{type:'date',customDate:42}],[]),/customDate/)
})

test('entry type labels use visitor language, preserve registered names and resolve per query result',()=>{
  const {site,post}=example()
  const home=site.pages[0]
  for(const [language,pageName,postName] of [['en','Page','Post'],['fr','Page','Article'],['es','Página','Entrada'],['de','Seite','Beitrag']]) {
    site.settings={language}
    assert.equal(view(site,home,'post-type-label'),pageName)
    assert.equal(view(site,post,'post-type-label'),postName)
  }
  site.types=[{slug:'work',name:'Projects',singular:'Sketch & <design>'}]
  const project={...post,type:'work',id:'p99',slug:'atrium'}
  assert.equal(view(site,project,'post-type-label'),'Sketch &amp; &lt;design&gt;')
  delete site.types[0].singular
  assert.equal(view(site,project,'post-type-label'),'Projects')
  assert.equal(view(site,{...post,type:'missing'},'post-type-label'),'')
  assert.equal(view(site,{...post,visibility:'private'},'post-type-label',{link:true}),'Beitrag')
  const card=newLayout(site,'query-card','Type label')
  card.children=[block('post-type-label',{link:true})]
  site.templates=[card]
  home.children=[block('query-results',{cardId:card.id})]
  const html=renderPage(site,home,{},false,{rows:[post,home,project]})
  assert.match(html,/href="\/designing-for-light">Beitrag<\/a>.*href="\/">Seite<\/a>.*>Projects<\/a>/)
})

test('term counts match archive membership and entry terms omit unassigned tags',()=>{
  const {site,post}=example()
  const list=view(site,post,'term-list')
  assert.match(list,/Art <span>\(2\)/)
  assert.match(list,/Prints <span>\(2\)/)
  assert.doesNotMatch(list,/Unused/)
  assert.match(view(site,post,'term-list',{showEmpty:true}),/Unused <span>\(0\)/)
  const cloud=view(site,post,'tag-cloud',{showCounts:true})
  assert.match(cloud,/href="\/tag\/studio">In &amp; out <span>\(2\)/)
  assert.doesNotMatch(cloud,/Unreleased/)
  assert.match(view(site,post,'entry-terms'),/In &amp; out/)
  assert.equal(view(site,site.pages[0],'entry-terms'),'')
})

test('profile, links and breadcrumbs escape values and suppress unavailable destinations',()=>{
  const {site,post,older,profile}=example()
  const card=view(site,post,'author-profile')
  assert.match(card,/JL<\/span>/)
  assert.match(card,/href="\/author\/p1">Jo Lee/)
  assert.match(card,/Writer &lt;b&gt;text&lt;\/b&gt;/)
  assert.match(card,/example.test\/\?a=1&amp;b=2/)
  profile.url='javascript:alert(1)'
  assert.doesNotMatch(view(site,post,'author-profile'),/javascript:|Website/)
  assert.match(view(site,post,'avatar'),/aria-label="Jo Lee"/)
  assert.match(view(site,post,'post-link',{direction:'previous'}),/rel="prev" href="\/earlier"/)
  assert.equal(view(site,older,'post-link',{direction:'previous'}),'')
  assert.match(view(site,older,'post-link',{direction:'next'}),/rel="next" href="\/designing-for-light"/)
  const child=site.pages[2],parent=site.pages[1]
  child.parentId=parent.id
  assert.match(view(site,child,'breadcrumbs'),/href="\/">Home.*href="\/projects">Projects.*aria-current="page">Studio/)
  parent.visibility='private'
  assert.doesNotMatch(view(site,child,'breadcrumbs'),/Projects/)
  assert.match(view(site,post,'account-link'),/href="\/admin\/people"/)
  assert.match(view(site,post,'account-link',{destination:'login'}),/href="\/admin\/login"/)
  assert.match(view(site,post,'feed-link',{linkLabel:'<RSS>'}),/href="\/feed.xml".*&lt;RSS&gt;/)
})

test('word counts exclude hidden text, navigation and punctuation, and results count the displayed slice',()=>{
  const {site,post}=example()
  post.children=[post.children[0],block('paragraph',{text:'One, two — three!'}),block('paragraph',{text:'hidden',hidden:true}),post.children.at(-1)!]
  assert.equal(view(site,post,'word-count'),'3 words')
  post.children.push(block('paragraph',{text:'word '.repeat(200)}))
  assert.equal(view(site,post,'reading-time'),'1 min read')
  assert.equal(view(site,post,'reading-time',{speed:'175'}),'2 min read')
  assert.equal(view(site,post,'query-count',{},{rows:[post]}),'1 result')
  assert.equal(view(site,post,'query-count',{},{rows:[]}),'0 results')
})

test('compiled widgets use working release routes, paginated query rows and public authors',()=>{
  const {site,post,profile}=example()
  post.children.push(...['calendar','entry-terms','tag-cloud','author-profile','feed-link'].map(type=>elements[type][2]()))
  const archive=newLayout(site,'archive','Collections')
  archive.children.unshift(elements['query-count'][2]())
  site.templates=[archive]
  const live=compilePublication(site,{plugins:{},themes:{Forma:''},accounts:{publicProfile:(id:string)=>id===profile.id?profile:null,byId:()=>null}})
  const html=(path:string)=>live.files.get(path)!.content.toString()
  const page=html('/designing-for-light')
  for(const path of ['/archive/2024/02','/archive/2024/01','/tag/studio','/author/p1','/feed.xml']) {
    assert.ok(page.includes('href="'+path+'"'),path)
    assert.ok(live.files.has(path),path)
  }
  assert.doesNotMatch(page,/secret-|Unreleased/)
  assert.match(html('/archive/page/2'),/>1 result</)
})
