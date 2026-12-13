import assert from 'node:assert/strict'
import test from 'node:test'
import PlinthMaps from '../../plugins/official/PlinthMaps.ts'
import {blankStarter,block,id} from '../../public/blocks/model.ts'
import {renderPage} from '../../public/site/render.ts'
import {validatePluginBlock} from '../../public/extensions/extensions.ts'

const stop={label:'Studio',description:'Follow the path.',x:'12.5',y:'80',url:'',linkLabel:''}
function render(values:Record<string,string>={},edit=false) {
  const site=blankStarter()
  site.plugins=['PlinthMaps']
  const home=site.pages[0]
  for(const slug of ['public','draft','private','scheduled','pending','password','trashed']) {
    site.pages.push({...home,id:id(),title:'Page title for '+slug,slug,draft:slug==='draft',pending:slug==='pending',
      visibility:slug==='private'?'private':slug==='password'?'password':'public',
      publishAt:slug==='scheduled'?'2099-04-01T00:00:00Z':undefined,trashedAt:slug==='trashed'?'2026-01-01T00:00:00Z':undefined})
  }
  home.children=[block('plugin-PlinthMaps',{values})]
  return renderPage(site,home,{PlinthMaps},edit)
}

test('a new map has a self-contained plan, a numbered route and directions without a script',()=>{
  validatePluginBlock(PlinthMaps.fields,PlinthMaps.defaults)
  const html=render()
  assert.match(html,/viewBox="0 0 960 640"/)
  assert.match(html,/points="15,75 30,35 50,52 72,28 82,70"/)
  assert.equal(html.match(/disabled data-pin /g)?.length,5)
  assert.equal(html.match(/data-stop disabled/g)?.length,5)
  assert.match(html,/Start at the gatehouse/)
  assert.match(html,/Lakeside café/)
  assert.doesNotMatch(html,/<script|<iframe|<img|href=/)
})

test('only current public Plinth paths are linked, with no private targets in the markup',()=>{
  const urls=['/public#visit','/draft','/private','/scheduled','/pending','/password','/trashed','/missing',
    '//example.org','/\\example.org','https://example.org','javascript:alert(1)']
  const html=render({stops:JSON.stringify(urls.map((url,i)=>({...stop,url,linkLabel:'Visit '+i})))})
  assert.equal(html.match(/<a /g)?.length,1)
  assert.match(html,/<a href="\/public#visit">Visit 0<\/a>/)
  assert.doesNotMatch(html,/Page title for|Visit [1-9]|example.org|javascript:|\/private|\/draft|\/password/)
})

test('local plans keep their proportions and route coordinates follow row order',()=>{
  const rows=[{...stop,label:'From <here>',x:'100',y:'0'},stop]
  const html=render({image:'/uploads/floor.webp',alt:'Plan "A"',route:'false',stops:JSON.stringify(rows)})
  assert.match(html,/<img loading="lazy" draggable="false" src="\/uploads\/floor.webp" alt="Plan &quot;A&quot;"/)
  assert.match(html,/data-route[^>]+ hidden>/)
  assert.match(html,/points="100,0 12.5,80"/)
  assert.match(html,/From &lt;here&gt;/)
  assert.doesNotMatch(html,/viewBox="0 0 960 640"/)
  assert.doesNotMatch(render({stops:JSON.stringify([stop])}),/<svg data-route|data-toggle aria-pressed/)
})

test('invalid map input cannot turn into attributes, untrusted images or script',()=>{
  const html=render({title:'<img>',alt:'$&" onload="bad',image:'https://example.org/plan.png',pin:'red;background:url(bad)',
    stops:JSON.stringify([{...stop,x:'1;display:none'},{...stop,x:'-5'},stop])})
  assert.doesNotMatch(html,/example.org|<img|url\(bad\)|1;display:none|" onload="/)
  assert.equal(html.match(/disabled data-pin /g)?.length,1)
  assert.doesNotMatch(render({stops:'{'}),/data-plinth-mount|data-pin|data-route/)
  assert.match(render({stops:'[]'},true),/Add a named stop/)
})
