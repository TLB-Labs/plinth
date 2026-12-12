import test from 'node:test'
import assert from 'node:assert/strict'
import {block,starter,section} from '../../public/blocks/model.ts'
import {splitEntry,readShortcode} from '../../public/blocks/story.ts'
import {cleanHTML} from '../../public/site/html.ts'
import {excerpt,textContent} from '../../public/site/content.ts'
import {renderPage,escape,mediaURL,safeURL} from '../../public/site/render.ts'
import {compilePublication} from '../../server/content/publication.ts'
import {newLayout} from '../../public/design/layouts.ts'
import {validate} from '../../server/content/content-store.ts'
import Quote from '../../plugins/Quote.ts'

const extensions={plugins:{Quote},themes:{Forma:''},accounts:{byId:()=>({name:'Person'})},origin:'https://studio.test'}
const paragraph=(text:string)=>block('paragraph',{text})
const pageHTML=(live:Awaited<ReturnType<typeof compilePublication>>,path:string)=>live.files.get(path)!.content.toString()
test('classic and HTML blocks keep safe structure and turn untrusted input into text or discard it',()=>{
  const source='<article><h2>Story</h2><p style="position:fixed">A <strong>new</strong> day &amp; night.</p>'+
    '<img src="/uploads/first.png" alt="Door" onerror="bad()"><img src="https://other.test/track" alt="Remote">'+
    '<a href="java&#115;cript:bad()">Go</a><script>secret</script><svg>test</svg><iframe>private</iframe>'+
    '<table><tr><th colspan="2" onclick="bad()">Label</th></tr></table><a href="/studio?x=1&amp;y=2" target="_blank">Studio</a></article>'
  const html=cleanHTML(source,{escape,mediaURL,safeURL})
  assert.match(html,/<article><h2>Story<\/h2>/)
  assert.match(html,/A <strong>new<\/strong> day &amp; night/)
  assert.match(html,/colspan="2"/)
  assert.match(html,/href="\/studio\?x=1&amp;y=2" target="_blank" rel="noopener noreferrer"/)
  assert.doesNotMatch(html,/other.test|script|bad\(|style=|onerror|onclick|private|secret|svg/)
  const site=starter()
  site.pages[0].children=[block('classic',{html:source}),block('custom-html',{html:source})]
  validate(site,extensions)
  const body=textContent(site.pages[0])
  assert.match(body,/A new day & night/)
  assert.doesNotMatch(body,/private|secret|bad\(/)
  assert.equal(renderPage(site,site.pages[0],extensions.plugins).split('<article>').length,3)
})
test('shortcodes handle quoted fields, plugin activation and filtered post queries',()=>{
  assert.equal(readShortcode('[hello name="unclosed]'),undefined)
  assert.equal(readShortcode('[hello tag="1" tag="2"]'),undefined)
  assert.equal(readShortcode('[hello name="one two"] ')!.attrs.name,'one two')
  const site=starter()
  site.pages[0].children=['[site-title]','[Quote text="<bad>"]','[posts count="1"]','[unknown]'].map(shortcode=>block('shortcode',{shortcode}))
  const custom=renderPage(site,site.pages[0],extensions.plugins)
  assert.match(custom,/Forma Studio/)
  assert.match(custom,/&lt;bad&gt;/)
  assert.match(custom,/Designing for light/)
  assert.doesNotMatch(custom,/unknown|<bad>/)
  site.plugins=[]
  assert.doesNotMatch(renderPage(site,site.pages[0],extensions.plugins),/&lt;bad&gt;/)
})
test('nested page breaks, excerpts, private routes and templates agree with article navigation',()=>{
  const site=starter()
  const page=site.pages.at(-1)!
  page.children.splice(1,1,section('Article',[paragraph('Our lead'),block('more'),paragraph('First part'),
    block('page-break'),paragraph('Second part'),block('page-break'),paragraph('Third part')]))
  site.templates=[newLayout(site,'single-post','Article')]
  const parts=splitEntry(page)
  assert.equal(parts.length,3)
  assert.equal(excerpt(page),'Our lead')
  assert.match(textContent(page),/Third part/)
  validate(site,extensions)
  const live=compilePublication(site,extensions)
  const url='/'+page.slug
  assert.doesNotMatch(pageHTML(live,url),/Second part|Third part/)
  assert.match(pageHTML(live,url+'/page/2'),/Second part/)
  assert.match(pageHTML(live,url+'/page/2'),/Page 2 of 3/)
  assert.match(pageHTML(live,url+'/page/2'),/href="\/designing-for-light\/page\/3"/)
  assert.doesNotMatch(pageHTML(live,url+'/page/3'),/First part|Second part|Next →/)
  assert.match(pageHTML(live,url+'/page/3'),/Third part/)
  assert.match(pageHTML(live,'/feed.xml'),/Our lead/)
  assert.doesNotMatch(pageHTML(live,'/feed.xml'),/First part/)
  page.visibility='private'
  const guarded=compilePublication(site,extensions)
  assert.equal(guarded.files.get(url+'/page/3'),undefined)
  assert.equal(guarded.guarded.size,3)
  assert.equal(guarded.matches('Third part').length,0)
})
test('disabled plugins and hidden blocks stay out of public excerpts, feeds and search',()=>{
  const site=starter()
  const post=site.pages.at(-1)!
  post.children=[block('plugin-Quote',{text:'Concealed phrase'}),block('paragraph',{text:'Hidden phrase',hidden:true}),paragraph('Public text')]
  site.plugins=[]
  const live=compilePublication(site,extensions)
  assert.equal(live.matches('phrase').length,0)
  for(const path of ['/archive','/feed.xml','/'+post.slug]) assert.doesNotMatch(pageHTML(live,path),/phrase/)
  assert.equal(textContent(live.site.pages.at(-1)!),'Public text')
})
