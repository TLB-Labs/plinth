import type {Block} from '../../types/blocks.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {validate} from '../../server/content/content-store.ts'
import {compilePublication} from '../../server/content/publication.ts'
import {bindingInspector,resolveBindings,validBindings} from '../../public/blocks/bindings.ts'
import {newLayout} from '../../public/design/layouts.ts'
import {block,copy,images,starter} from '../../public/blocks/model.ts'
import {escape,mediaURL,renderPage,safeURL} from '../../public/site/render.ts'
import Quote from '../../plugins/Quote.ts'

const extensions={themes:{Forma:''},plugins:{Quote}}
const options={escape,mediaURL,safeURL,group:(_:string,body:string)=>body,icon:()=>''}
const heading=()=>block('heading',{text:'Static title',marks:[{type:'bold',start:0,end:6}],bindings:{text:'title'}})
const button=()=>block('button',{text:'Learn more',url:'/studio',bindings:{text:'field:location',url:'permalink'}})
const image=()=>block('image',{src:images[1],alt:'Original',bindings:{src:'featuredImage',alt:'imageAlt'}})

test('only supported source and target combinations can be stored or evaluated',()=>{
  const site=starter(), root=heading()
  site.pages[0].children=[root]
  validate(site,extensions)
  for (const bindings of [null,{},[],true,{text:'passwordId'},{url:'permalink'},{text:'field:'},
    {text:'field:_secret'},{text:'field:constructor'},{text:'field:__proto__'},{text:'field:toString'},
    {text:'field:user.password'},{text:'title',html:'title'},{text:{source:'title'}}]) {
    Object.assign(root,{bindings})
    assert.equal(validBindings(root),false)
    assert.equal(resolveBindings(site,site.pages[0],root,options),root)
    assert.throws(()=>validate(site,extensions),/Invalid block binding/)
  }
  assert.equal(validBindings({type:'section',bindings:{text:'title'}}),false)
  assert.equal(validBindings({type:'image',bindings:{src:'permalink'}}),false)
  assert.equal(validBindings({type:'link',bindings:{url:'excerpt'}}),false)
  assert.equal(validBindings({type:'button',bindings:{url:'field:cta-link',text:'field:project_2'}}),true)
})

test('resolved text is escaped and leaves rich fallback marks intact when missing or unlinked',()=>{
  const site=starter(), page=site.pages[0], title=heading()
  const original=structuredClone(title)
  page.title='<a onmouseover="trap">Home</a>'
  page.children=[title]
  const html=renderPage(site,page,{},true)
  assert.match(html,/&lt;a onmouseover=&quot;trap&quot;&gt;Home/)
  assert.doesNotMatch(html,/<strong>|<a onmouseover|data-binding/)
  assert.deepEqual(title,original)
  title.bindings.text='field:summary'
  page.fields=Object.create({summary:'Inherited'})
  assert.equal(resolveBindings(site,page,title,options),title)
  for (const value of ['',null,'  ',['Data'],{}]) {
    Object.assign(page.fields!,{summary:value})
    assert.match(renderPage(site,page,{}),/<strong>Static<\/strong> title/)
  }
  page.fields!.summary='0'
  assert.equal(resolveBindings(site,page,title,options).text,'0')
  const unlinked:Block=title
  delete unlinked.bindings
  assert.match(renderPage(site,page,{}),/<strong>Static<\/strong> title/)
})

test('URLs and image sources fall back independently and escape once through the standard renderer',()=>{
  const site=starter(), page=site.pages[0], link=button(), photo=image()
  page.children=[link,photo]
  link.bindings.url='field:destination'
  photo.bindings.src='field:picture'
  page.fields={location:'A & B',destination:'/studio?q=1&view=2',picture:images[2]}
  page.imageAlt='"><img src=x onerror=trap>'
  const html=renderPage(site,page,{})
  assert.match(html,/href="\/studio\?q=1&amp;view=2"/)
  assert.match(html,/A &amp; B/)
  assert.match(html,/src="\/images\/interior.webp" alt="&quot;&gt;&lt;img/)
  assert.doesNotMatch(html,/&amp;amp;|<img src=x/)
  for (const bad of ['javascript:alert(1)','//unsafe.test','/\\unsafe','data:text/html,script','https:\n//bad']) {
    page.fields.destination=bad
    assert.equal(resolveBindings(site,page,link,options).url,link.url)
  }
  for (const bad of ['/uploads/private.pdf','/images/../example.jpg','https://outside.test/a.jpg','/uploads/clip.mp4']) {
    page.fields.picture=bad
    assert.equal(resolveBindings(site,page,photo,options).src,photo.src)
  }
})

test('the inspector shows only keys for the selected entry and its type, retaining a missing binding',()=>{
  const site=starter(), card=newLayout(site,'query-card','Card'), post=site.pages.at(-1)!, title=heading()
  post.fields={location:'Public',_internal:'Protected',constructor:'Blocked'}
  site.pages[0].fields={unrelated:'Hidden'}
  site.types=[{name:'Post',slug:'post',fields:['declared']}]
  title.bindings.text='field:missing'
  const html=bindingInspector(site,card,title,post.id,options)
  assert.match(html,/field:location/)
  assert.match(html,/field:declared/)
  assert.match(html,/value="field:missing" selected/)
  assert.match(html,/Using fallback/)
  assert.doesNotMatch(html,/unrelated|_internal|constructor|Protected|Blocked/)
})

test('live single templates and repeated query cards resolve each entry separately without exposing guarded data',()=>{
  const site=starter(), post=site.pages.at(-1)!
  const card=newLayout(site,'query-card','Card'), layout=newLayout(site,'single-post','Story')
  site.templates=[card,layout]
  site.settings={permalink:'/news/:slug'}
  card.children=[heading(),block('paragraph',{text:'No excerpt',bindings:{text:'excerpt'}}),button(),image()]
  layout.children=[button(),block('post-content')]
  post.children=[heading()]
  Object.assign(post,{title:'The courtyard',excerpt:'Open to the sky',featuredImage:images[0],imageAlt:'Blue sea',fields:{location:'Big Sur'}})
  site.pages.push({...copy(post),slug:'city',title:'City house',excerpt:'',fields:{location:'Tacoma'}})
  for (const [slug,flags] of [['hidden',{visibility:'private'}],['future',{draft:true}],['protected',{visibility:'password',passwordId:'guard'}]] as const) {
    site.pages.push({...copy(post),slug,...flags,fields:{location:'Sensitive place'}})
  }
  site.pages[3].children=[block('posts',{cardId:card.id})]
  validate(site,extensions)
  const preview=renderPage(site,card,{},true,{example:site.pages[5].id})
  assert.match(preview,/City house/)
  assert.doesNotMatch(preview,/Big Sur|Sensitive place/)
  const live=compilePublication(site,{...extensions,accounts:{byId:()=>({name:'Editor'})},origin:'https://studio.test'})
  const list=live.files.get('/journal')!.content.toString()
  assert.match(list,/href="\/news\/designing-for-light"><span class="copy">Big Sur/)
  assert.match(list,/href="\/news\/city"><span class="copy">Tacoma/)
  assert.match(list,/Open to the sky/)
  assert.match(list,/No excerpt/)
  assert.match(list,/alt="Blue sea"/)
  assert.doesNotMatch(list,/Sensitive place|field:location|Static title|Learn more/)
  const story=live.files.get('/news/city')!.content.toString()
  assert.match(story,/href="\/news\/city"><span class="copy">Tacoma/)
  assert.match(story,/<span class="copy">City house<\/span>/)
  assert.doesNotMatch(story,/Sensitive place|Big Sur/)
})
