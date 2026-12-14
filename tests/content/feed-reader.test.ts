import type {TestContext} from 'node:test'
import type {Input,Site,User} from '../../server/types.ts'
import type {EditorState} from '../../types/admin.ts'
import {port,publishSite} from '../helpers/http.ts'
import {object,required,text} from '../helpers/values.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import https from 'node:https'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {createCMS} from '../../server.ts'
import {readFeed,sourceURL,publicAddress,fetchFeed} from '../../server/connections/remote-feed.ts'
import {createFeedReader} from '../../server/connections/feed-reader.ts'
import {widgetElements,validWidget} from '../../public/blocks/widgets.ts'
import {block} from '../../public/blocks/model.ts'

const rss=`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>Architecture today</title>
<item><title>Opening the courtyard</title><link>https://example.test/courtyard</link><dc:creator>Hannah Lee</dc:creator><pubDate>Tue, 20 Oct 2026 08:00:00 GMT</pubDate><description><![CDATA[<p>A new public space in Bristol brings together visiting artists and the local community.</p>]]></description></item>
<item><title>Design for winter</title><link>https://example.test/winter</link><dc:creator>Finn Patel</dc:creator><pubDate>Sat, 17 Oct 2026 08:00:00 GMT</pubDate><description>How three projects use the angle of the sun to warm their interiors.</description></item>
</channel></rss>`
const url='https://news.example.test/feed.xml'
const example=()=>widgetElements(block)['rss-reader'][2]()
const owner:User={id:'local',name:'Owner',role:'administrator'}

test('RSS, RDF and Atom extract safe unique items, dates, authors and reduced HTML',()=>{
  const result=readFeed(rss)
  assert.equal(result.title,'Architecture today')
  assert.equal(result.entries.length,2)
  assert.equal(result.entries[0].author,'Hannah Lee')
  assert.equal(result.entries[0].date,'2026-10-20T08:00:00.000Z')
  const atom=readFeed(`<feed xmlns="http://www.w3.org/2005/Atom"><title>Design &amp; landscape</title>
    <entry><title>First</title><author><name>Jane</name><email>hidden@example.com</email></author>
      <link rel="self" href="/self"/><link href="/first"/><summary type="html"><![CDATA[<script>bad()</script>Open <b>now</b>]]></summary></entry>
    <entry><link href="/first"/><title>Duplicate</title></entry>
    <entry><link href="javascript:alert(1)"/><title>Invalid address</title></entry></feed>`,url)
  assert.equal(atom.title,'Design & landscape')
  assert.deepEqual(atom.entries,[{title:'First',author:'Jane',url:'https://news.example.test/first',date:'',excerpt:'Open now'}])
  const rdf=readFeed(`<rdf:RDF xmlns:rdf="urn:rdf"><channel><title>RDF</title></channel>
    <item><title>Another story</title><link>https://example.org/</link><author>reader@example.org</author></item></rdf:RDF>`)
  assert.equal(rdf.entries[0].author,'')
  assert.equal(rdf.title,'RDF')
  for(const xml of ['<rss></feed>','<!DOCTYPE feed><feed/>','<feed><entry><title>Lost</title></entry></feed>','x'.repeat(1024*1024+1)]) assert.throws(()=>readFeed(xml))
  assert.ok(validWidget(example()))
  for(const changes of [{feedCount:'200'},{feedColumns:'auto'},{feedId:{}},{feedWords:'NaN'},{feedAuthor:1}]) {
    assert.ok(!validWidget({...example(),...changes}))
  }
})

test('feed requests use HTTPS with public destinations, no credentials or nonstandard ports',()=>{
  assert.equal(sourceURL(url),url)
  for(const value of ['http://example.test/', 'https://user:pass@example.test/','https://example.test:8090/','https://localhost/','https://192.0.2.1/','https://[::1]/','https://a.local/','file:///missing']) {
    assert.throws(()=>sourceURL(value))
  }
  for(const ip of ['192.0.2.1','127.0.0.1','169.254.1.1','10.2.3.4','192.168.0.1','::1','::ffff:127.0.0.1','2001:db8::1','fc00::1','invalid']) assert.equal(publicAddress(ip),false,ip)
  for(const ip of ['1.1.1.1','2606:4700:4700::1111']) assert.equal(publicAddress(ip),true)
})

function fakeServer(t:TestContext) {
  const server={data:rss,status:200,calls:0}
  t.mock.method(https,'get',(address:string,options:https.RequestOptions,callback:(res:object)=>void)=>{
    assert.equal(address,url)
    assert.equal(options.agent,false)
    assert.equal(typeof options.lookup,'function')
    assert.equal(object(options.headers).Authorization,undefined)
    server.calls++
    callback({statusCode:server.status,headers:{},destroy(){},async *[Symbol.asyncIterator](){yield Buffer.from(server.data)}})
    return {on(){}}
  })
  return server
}
test('redirects, malformed responses and oversized bodies never become a source',async t=>{
  const server=fakeServer(t)
  server.status=301
  await assert.rejects(fetchFeed(url),{status:502})
  assert.equal(server.calls,1)
  server.status=200
  server.data='<not-a-feed/>'
  await assert.rejects(fetchFeed(url),{status:400})
  server.data='x'.repeat(1024*1024+1)
  await assert.rejects(fetchFeed(url),{status:413})
})

test('refresh is opt-in, respects published references, permission changes and the last successful cache',async t=>{
  const remote=fakeServer(t)
  const db=new DatabaseSync(':memory:')
  db.exec("CREATE TABLE site (id INTEGER, draft TEXT); INSERT INTO site VALUES(1,'{}'); CREATE TABLE releases(id INTEGER PRIMARY KEY,content TEXT)")
  let feed:ReturnType<typeof createFeedReader>,actor=owner,live:{site:Site}|undefined,builds=0
  const start=(safe=false)=>{
    feed?.close()
    return createFeedReader(db,{byId:()=>actor},()=>({published:()=>live,refresh:()=>builds++}),safe)
  }
  feed=start()
  t.after(()=>{feed.close();db.close()})
  const manage=(payload:Input)=>feed.handle(payload,()=>owner)
  const run=async()=>{
    db.exec('UPDATE feed_sources SET checked=0')
    feed=start()
    for(let i=0;i<60;i++) {
      const row=required(db.prepare('SELECT checked,actor FROM feed_sources').get())
      if(row.checked || !row.actor) return
      await new Promise(resolve=>setTimeout(resolve,5))
    }
    assert.fail('Background refresh did not complete')
  }
  await assert.rejects(feed.handle({action:'add',url},()=>({...owner,role:'editor'})),{status:403})
  assert.equal(remote.calls,0)
  const {id}=await manage({action:'add',url})
  assert.equal(feed.sources()[0].automatic,false)
  await manage({action:'automatic',id,enabled:true})
  await run()
  assert.equal(remote.calls,1)
  live={site:{name:'Feed',theme:'Forma',plugins:[],pages:[{id:'home',title:'Home',slug:'',type:'page',children:[{...example(),feedId:id}]}]}}
  db.prepare('INSERT INTO releases(content) VALUES(?)').run(JSON.stringify(live))
  remote.data=rss.replace('Opening the courtyard','Second edition')
  await run()
  assert.equal(feed.sources()[0].entries[0].title,'Second edition')
  assert.equal(builds,1)
  remote.status=503
  await run()
  assert.ok(feed.sources()[0].failed)
  assert.equal(feed.sources()[0].entries[0].title,'Second edition')
  assert.equal(builds,1)
  feed=start(true)
  await assert.rejects(manage({action:'refresh',id}))
  await assert.rejects(manage({action:'remove',id}),{status:409})
  actor={...owner,disabled:true}
  await run()
  assert.equal(feed.sources()[0].automatic,false)
  assert.equal(remote.calls,3)
})

test('importing XML creates a shared editor source, publishes static HTML and survives restart',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'plinth-feed-'))
  let server:ReturnType<typeof createCMS>,origin:string
  async function restart(){
    if(server) await new Promise<void>(resolve=>server.close(()=>resolve()))
    server=createCMS(dir)
    await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
    origin='http://127.0.0.1:'+port(server)
  }
  t.after(async()=>{
    if(server?.listening) await new Promise<void>(resolve=>server.close(()=>resolve()))
    rmSync(dir,{recursive:true})
  })
  await restart()
  const headers={'x-plinth':'editor',...(process.env.PLINTH_PASSWORD?{Authorization:'Basic '+Buffer.from('admin:'+process.env.PLINTH_PASSWORD).toString('base64')}:{})}
  const get=(path:string)=>fetch(origin+path,{headers})
  const post=(path:string,data:object)=>path==='publish'?publishSite(origin,data,headers):
    fetch(origin+'/api/'+path,{headers:{...headers,origin},method:'POST',body:JSON.stringify(data)})
  const id=text(object(await (await post('feeds',{action:'add',xml:rss})).json()).id)
  assert.ok(id)
  const {site,version,feedSources}:EditorState=await (await get('/api/site')).json()
  assert.equal(required(feedSources)[0].title,'Architecture today')
  assert.equal(object(site).feedSources,undefined)
  site.pages[0].children.push({...example(),feedId:id,feedAuthor:true,feedColumns:'2',feedDate:true,feedWords:'10',feedExcerpt:true})
  assert.equal((await post('publish',{site,version})).status,200)
  assert.equal((await post('feeds',{action:'remove',id})).status,409)
  const html=await (await get('/')).text()
  assert.match(html,/class="feed-entries" style="--feed-columns:2"/)
  assert.match(html,/Hannah Lee/)
  assert.match(html,/visiting artists…/)
  await restart()
  assert.match(await (await get('/')).text(),/Opening the courtyard/)
})
