import {test} from 'node:test'
import assert from 'node:assert/strict'
import {existsSync,readFileSync,readdirSync} from 'node:fs'
import {unzipSync} from 'fflate'
import {guides,projects,type Topic} from './guides.ts'
import {indexTopics,matches,normalize} from './search.ts'

const output=new URL('../site/',import.meta.url)
const content=new URL('../content/',import.meta.url)
const pages=['index',...guides.map(guide=>guide.id)].map(id=>id+'.html')
const read=(name:string)=>readFileSync(new URL(name,output),'utf8')
const html=new Map(pages.map(page=>[page,read(page)]))
const search:Topic[]=JSON.parse(read('assets/search.js').slice('window.plinthTopics='.length))

test('search suggests six current guides and ranks operator tasks ahead of passing mentions',()=>{
  const topics=indexTopics(search)
  const suggestions=matches(topics,'')
  assert.equal(new Set(suggestions.map(row=>row.url)).size,6)
  for(const row of suggestions) assert.ok(html.has(row.url))
  for(const [query,url] of [
    ['backup','backup.html'],['restore','backup.html'],['503','troubleshooting.html#a-plugin-prevents-startup'],
    ['maintenance','troubleshooting.html#a-plugin-prevents-startup'],['2FA','accounts.html#two-step-sign-in'],
    ['two-step sign-in','accounts.html#two-step-sign-in'],['cookie banner','consent.html'],['GDPR','privacy.html'],
    ['safe mode','troubleshooting.html#when-safe-mode-helps'],['plugin API','plugin-api.html'],
    ['X-Real-IP','hosting.html#visitor-addresses-behind-a-proxy'],['rollback','hosting.html#rollback']
  ]) assert.equal(matches(topics,normalize(query))[0]?.url,url,query)
})

test('every page identifies the handbook edition and release kits pin the installer',()=>{
  const tag=process.env.PLINTH_DOCS_VERSION
  const download=tag?'download/'+tag:'latest/download'
  for(const [page,text] of html) {
    assert.ok(text.includes('class="edition" href="quickstart.html#choose-the-matching-handbook">'+(tag || 'Development')+'</a>'),page)
    if(tag) assert.ok(!text.includes('/plinth/releases/latest/download/'),page)
  }
  for(const id of ['quickstart','practice-site','tide-table','morrow','low-signal']) {
    assert.ok(read(id+'.html').includes('/plinth/releases/'+download+'/create-plinth-cms.tgz'),id)
  }
  for(const [,version,label] of read('quickstart.html').matchAll(/\/download\/(v[\d.]+)\/plinth-docs\.zip">([^<]+)<\/a>/g)) {
    assert.equal(label,version+' handbook')
  }
  if(tag) assert.ok(read('hosting.html').includes('/plinth/releases/download/'+tag+'/plinth-cms.tgz'))
})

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
    for(const [,attr,target] of text.matchAll(/\b(href|src|poster)="([^"]+)"/g)) {
      if(attr==='href' && /^(https?:|mailto:)/.test(target)) continue
      checkTarget(page,target)
    }
    for(const match of text.matchAll(/<img [^>]*>/g)) assert.match(match[0],/ alt="[^"]*"/,page)
  }
  for(const topic of search) checkTarget('search.js',topic.url)
  for(const [,asset] of read('assets/site.css').matchAll(/url\(([^)]+)\)/g)) checkTarget('site.css','assets/'+asset)
})

for(const [id,files] of Object.entries({
  'studio-chart':['StudioChart.ts','charts/plot.ts'],
  'studio-events':['StudioEvents.ts','StudioEvents.server.ts']
})) test(id+' contains the original project sources and their licence',()=>{
  assert.ok(read('plugin-api.html').includes('href="assets/'+id+'.zip"'))
  const zip=unzipSync(readFileSync(new URL('assets/'+id+'.zip',output)))
  assert.deepEqual(Object.keys(zip).sort(),['LICENSE.txt',...files.map(file=>'plugins/'+file)].sort())
  assert.deepEqual(Buffer.from(zip['LICENSE.txt']),readFileSync(new URL('../LICENSE',content)))
  for(const path of files) {
    assert.deepEqual(Buffer.from(zip['plugins/'+path]),readFileSync(new URL('examples/'+id+'/'+path,content)))
  }
})

test('project downloads carry the exact layouts, pictures and theme used by each tutorial',()=>{
  for(const {id} of projects) {
    const zip=unzipSync(readFileSync(new URL('assets/'+id+'.zip',output)))
    const folder=new URL('projects/'+id+'/',content)
    const files=readdirSync(folder,{recursive:true,encoding:'utf8'}).filter(name=>
      /\.(css|webp)$/.test(name) || (id!=='romy-park' && ['site.json','with-plugins.json'].includes(name)))
    assert.deepEqual(Object.keys(zip).sort(),[...files,'LICENSE.txt'].sort())
    for(const path of files) assert.deepEqual(Buffer.from(zip[path]),readFileSync(new URL(path,folder)))
    if(id==='romy-park') {
      assert.equal(files.length,3)
      assert.match(read(id+'.html'),/Download artwork/)
      assert.doesNotMatch(read(id+'.html'),/Copy layouts|<pre>|class="layouts"/)
    }
    const json=readFileSync(new URL(id==='romy-park'?'site.json':'with-plugins.json',folder),'utf8')
    const {site}:{site:{plugins:string[];pages:{slug:string;title:string}[]}}=JSON.parse(json)
    const mounted=new Set<string>()
    for(const [,path] of json.matchAll(/"(\/uploads\/[^"]+)"/g)) assert.ok(zip[path.slice(1)],path)
    for(const entry of site.pages) {
      const name='assets/previews/'+id+'/'+(entry.slug||'index')+'.html'
      const preview=read(name)
      assert.match(preview,/<div class="site" data-preview>/)
      assert.match(preview,/<main id="plinth-content" tabindex="-1">/)
      if(id==='tide-table' || id==='low-signal') assert.doesNotMatch(preview,/<img [^>]*alt=""/,name)
      if(id==='low-signal' && entry.slug==='privacy-policy') {
        assert.match(preview,/Cue Trace \(fictional\)/)
        assert.match(preview,/cue_demo/)
        assert.doesNotMatch(preview,/cookie-controls\.js|googletagmanager|cue-trace\.example/)
      }
      for(const [,plugin] of preview.matchAll(/data-plinth-mount="\.\/plugins\/(\w+)\.js"/g)) {
        mounted.add(plugin)
        assert.ok(existsSync(new URL('assets/previews/plugins/'+plugin+'.js',output)))
        if(plugin==='PlinthForms') assert.match(preview,/<form class="plinth-form"[^>]* data-preview(?: |>)/)
      }
      assert.equal(preview.match(/<h1[ >]/g)?.length,1,name)
      for(const [,url] of preview.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
        if(url.startsWith('mailto:')) continue
        const target=new URL(url,new URL(name,output))
        assert.ok(target.href.startsWith(new URL('assets/previews/',output).href),name+' → '+url)
        assert.ok(existsSync(target),name+' → '+url)
        if(target.hash) assert.ok(readFileSync(target,'utf8').includes(' id="'+target.hash.slice(1)+'"'),name+' → '+url)
      }
    }
    assert.deepEqual([...mounted].sort(),site.plugins.toSorted(),id)
  }
})

test('every recording has local captions, a poster and a transcript linked to the player',()=>{
  for(const name of readdirSync(new URL('videos/',content)).filter(f=>f.endsWith('.mp4'))) {
    const path='assets/videos/'+name.slice(0,-4)
    const page=[...html.values()].find(s=>s.includes('<source src="'+path+'.mp4"'))
    assert.ok(page?.includes('poster="'+path+'.jpg"'),name)
    assert.ok(page?.includes('<track src="'+path+'.vtt"'),name)
    const cues=read(path+'.vtt').trim().split(/\r?\n\r?\n/)
    assert.equal(cues.shift(),'WEBVTT')
    assert.ok(cues.length>0)
    let previous='00:00:00.000'
    for(const cue of cues) {
      const [range,text]=cue.split(/\r?\n/)
      const [start,end]=range.split(' --> ')
      assert.ok(start>=previous && start<end && text,name+' '+range)
      const [h,m,s]=start.split(':').map(Number)
      assert.ok(page?.includes('data-time="'+(h*3600+m*60+s)+'"'),range)
      previous=end
    }
  }
})

test('each screenshot is used by a guide',()=>{
  const all=[...html.values()].join('')
  for(const image of readdirSync(new URL('images/',content))) {
    if(image.endsWith('.jpg')) assert.ok(all.includes('src="assets/images/'+image+'"'),image)
  }
})
