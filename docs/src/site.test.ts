import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync,readdirSync} from 'node:fs'
import {guides,type Topic} from './guides.ts'

const output=new URL('../site/',import.meta.url)
const content=new URL('../content/',import.meta.url)
const pages=['index',...guides.map(guide=>guide.id)].map(id=>id+'.html')
const read=(name:string)=>readFileSync(new URL(name,output),'utf8')
const html=new Map(pages.map(page=>[page,read(page)]))
const search:Topic[]=JSON.parse(read('assets/search.js').slice('window.plinthTopics='.length))

test('every Markdown guide has one entry, one page and a directory link',()=>{
  const sources=readdirSync(content,{recursive:true,encoding:'utf8'}).filter(name=>name.endsWith('.md'))
  assert.deepEqual(sources.sort(),guides.map(guide=>guide.section.id+'/'+guide.id+'.md').sort())
  assert.deepEqual(readdirSync(output).filter(name=>name.endsWith('.html')).sort(),pages.slice().sort())
  for(const guide of guides) {
    assert.ok(html.get('index.html')?.includes('href="'+guide.id+'.html"'),guide.id)
    assert.ok(search.some(topic=>topic.url===guide.id+'.html'),guide.id)
  }
})

function checkTarget(from:string,target:string) {
  const [file,anchor]=target.split('#')
  assert.match(file,/^(?:[a-z0-9-]+\.html|assets\/[\w./-]+)?$/,from+' → '+target)
  assert.ok(!file.includes('..'),from+' → '+target)
  if(file) assert.ok(existsSync(new URL(file,output)),from+' → '+target)
  if(anchor) assert.ok(html.get(file||from)?.includes(' id="'+anchor+'"'),from+' → '+target)
}

test('links, assets, search results and section anchors resolve inside the deployable folder',()=>{
  for(const [page,text] of html) {
    assert.equal(text.match(/<h1[ >]/g)?.length,1,page)
    const ids=[...text.matchAll(/\sid="([^"]+)"/g)].map(match=>match[1])
    assert.equal(ids.length,new Set(ids).size,'Repeated ID in '+page)
    for(const [,attr,target] of text.matchAll(/\b(href|src)="([^"]+)"/g)) {
      if(attr==='href' && /^(https?:|mailto:)/.test(target)) continue
      checkTarget(page,target)
    }
    for(const match of text.matchAll(/<img [^>]*>/g)) assert.match(match[0],/ alt="[^"]*"/,page)
  }
  for(const topic of search) checkTarget('search.js',topic.url)
  for(const [,asset] of read('assets/site.css').matchAll(/url\(([^)]+)\)/g)) checkTarget('site.css','assets/'+asset)
})

test('each screenshot is used by a guide',()=>{
  const all=[...html.values()].join('')
  for(const image of readdirSync(new URL('images/',content))) {
    if(image.endsWith('.jpg')) assert.ok(all.includes('src="assets/images/'+image+'"'),image)
  }
})
