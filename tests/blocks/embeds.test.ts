import type {BlockOptions} from '../../types/blocks.ts'
import type {Site,Entry} from '../../types/content.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {embedURL,embedSource,embedStatus,embedDisplaySource,validEmbed} from '../../public/blocks/embed-block.ts'
import {blockInspector,renderBlock} from '../../public/blocks/blocks.ts'
import {escape,mediaURL,safeURL} from '../../public/site/render.ts'
import {htmlBlocks} from '../../server/transfer/html-blocks.ts'

const id='AbcDeFg_1-2', spotify='0123456789abcdefghijkl'
const entry:Entry={children:[],id:'target',title:'<Books>',type:'post',slug:'books',excerpt:'Read & share',
  featuredImage:'/uploads/books.jpg',imageAlt:'<Cover>'}
const site:Site={plugins:[],theme:'',name:'Example',settings:{url:'https://site.test'},pages:[entry]}
const render=(source:string,edit=false,props:BlockOptions={},context=site)=>renderBlock({type:'embed',source,...props},{site:context,edit,escape,mediaURL,safeURL})!

test('provider links and iframe addresses reduce to canonical IDs without player flags or sharing tokens',()=>{
  const pairs=[
    ['https://youtu.be/'+id+'?si=private','https://www.youtube-nocookie.com/embed/'+id],
    ['https://www.youtube.com/shorts/'+id,'https://www.youtube-nocookie.com/embed/'+id],
    ['https://m.youtube.com/watch?feature=share&v='+id,'https://www.youtube-nocookie.com/embed/'+id],
    ['https://vimeo.com/123456789?play=1','https://player.vimeo.com/video/123456789'],
    ['https://ted.com/talks/a_talk?language=fr','https://embed.ted.com/talks/a_talk'],
    ['https://videopress.com/v/1vQSNgvT?autoPlay=1','https://videopress.com/embed/1vQSNgvT'],
    ['https://www.tiktok.com/@some.one/video/6718335390845095173?share=private','https://www.tiktok.com/player/v1/6718335390845095173'],
    ['https://geo.dailymotion.com/player/x8lr5.html?autoplay=1&video=x84qh53','https://geo.dailymotion.com/player/x8lr5.html?video=x84qh53'],
    ['https://mixcloud.com/Music/new-record/?utm_source=test','https://www.mixcloud.com/widget/iframe/?feed=%2FMusic%2Fnew-record%2F'],
    ['https://www.mixcloud.com/widget/iframe/?feed=https%3A%2F%2Fwww.mixcloud.com%2FMusic%2Fnew-record%2F&autoplay=1',
      'https://www.mixcloud.com/widget/iframe/?feed=%2FMusic%2Fnew-record%2F'],
    ['https://open.spotify.com/intl-us/album/'+spotify+'?si=private','https://open.spotify.com/embed/album/'+spotify],
    ['https://open.spotify.com/episode/'+spotify,'https://open.spotify.com/embed/episode/'+spotify],
    ['https://soundcloud.com/writer/new-track?utm_source=test','https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fwriter%2Fnew-track'],
    ['https://soundcloud.com/writer/sets/songs','https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fwriter%2Fsets%2Fsongs'],
    ['https://w.soundcloud.com/player/?url=https%3A//api.soundcloud.com/tracks/123&auto_play=true',
      'https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F123']
  ]
  for(const [value,expected] of pairs) {
    assert.equal(embedURL(value),expected,value)
    assert.equal(embedURL(expected),expected)
    assert.equal(embedURL(embedSource(value)),expected)
    assert.doesNotMatch(embedSource(value),/private|auto_play|utm_source/)
  }
})

test('unsupported addresses and arbitrary markup cannot produce frames, cards or provider requests',()=>{
  for(const url of ['https://youtu.be.bad.test/'+id,'https://www.youtube.com@bad.test/watch?v='+id,
    'https://bad.test@youtube.com/watch?v='+id,'https://vimeo.com:8000/123','https://vimeo.com/%31',
    'https://vimeo.com/abc/../123','https://vimeo.com/123/unlisted','https://vimeo.com/1#\nscript',
    'https://www.youtube.com/watch?v='+id+'&v='+id,'https://youtube.com/watch?v=%22onload%3Dx',
    'https://open.spotify.com/track/x','https://open.spotify.com/fake/'+spotify,
    'https://embed.ted.com/talks/../talk','https://www.ted.com/talks/a_talk/other',
    'https://videopress.com/v/abc','https://videopress.com.evil/embed/1vQSNgvT',
    'https://www.tiktok.com/@creator/video/12','https://www.tiktok.com/@creator/video/6718335390845095173/abc',
    'https://www.tiktok.com/player/v1/0000000000000000000','https://vm.tiktok.com/secret',
    'https://www.dailymotion.com/video/x84qh53','https://geo.dailymotion.com/player.html?video=x84qh53',
    'https://geo.dailymotion.com/player/x8lr5.html?video=x84qh53&video=x84qh53',
    'https://geo.dailymotion.com/player/x8lr5.html?video=x84qh53%26secret',
    'https://mixcloud.com/widget/iframe/?feed=https://bad.test/user/show/',
    'https://mixcloud.com/widget/iframe/?feed=/a/b&feed=/c/d','https://mixcloud.com/widget/iframe/?feed=/widget/iframe/',
    'https://soundcloud.com/artist/private/s-secret','https://w.soundcloud.com/player/?url=https://bad.test/tracks/12',
    'https://w.soundcloud.com/player/?url=https://soundcloud.com@evil.example/track/1',
    'https://www.soundcloud.com.evil/artist/track','//other.test/books','javascript:alert(1)','<iframe src="https://vimeo.com/123">',null,{}]) {
    assert.equal(embedSource(url,site),'',String(url))
    const invalid:BlockOptions={}
    Object.assign(invalid,{source:url})
    assert.equal(render('',false,invalid),'')
    assert.equal(embedURL(url),'')
  }
  assert.equal(validEmbed({source:'',ratio:'wide'}),true)
  for(const bad of [{source:[]},{caption:4},{source:'x'.repeat(4097)},{title:true},{ratio:'wide" style="color: red'}]) {
    assert.equal(validEmbed(bad),false)
  }
})

test('publication and editor use escaped inert cards with responsive shapes and no third-party markup',()=>{
  const link='https://youtu.be/'+id+'?si=private'
  const opts={caption:'<img onerror="x">',title:'" onfocus="foo<script>',ratio:'portrait'}
  const html=render(link,false,opts)
  assert.match(html,/embed-portrait/)
  assert.match(html,/Load YouTube video/)
  assert.match(html,/Loading connects to YouTube/)
  assert.match(html,/data-embed-load=/)
  assert.match(html,/<figcaption>&lt;img/)
  assert.doesNotMatch(html,/<iframe|<img|<script| src=| href=|private|data-block-/)
  assert.doesNotMatch(render(link,true,opts),/data-embed-load|<button|<iframe|https:/)
  assert.match(render('https://soundcloud.com/artist/record'),/embed-compact/)
  assert.match(render('https://open.spotify.com/playlist/'+spotify),/embed-collection/)
  assert.match(render('https://mixcloud.com/artist/show/'),/embed-compact/)
  const post='https://www.tiktok.com/@author/video/6718335390845095173'
  assert.match(render(post),/embed-portrait/)
  assert.match(render(post,false,{ratio:'wide'}),/embed-wide/)
  assert.match(embedStatus('https://vimeo.com/123'),/Vimeo/)
})

test('additional WordPress embeds import without external markup or untrusted player flags',()=>{
  const sources=['https://www.tiktok.com/@author/video/6718335390845095173','https://www.ted.com/talks/a_talk',
    'https://videopress.com/v/1vQSNgvT','https://geo.dailymotion.com/player/x8lr5.html?video=x84qh53',
    'https://www.mixcloud.com/artist/show/']
  const blocks=htmlBlocks(sources.map(url=>'<iframe src="'+embedURL(url)+(embedURL(url).includes('?')?'&amp;':'?')+
    'autoplay=1" onload="run()"></iframe>').join(''))
  assert.deepEqual(blocks.map(b=>embedURL(b.source)),sources.map(embedURL))
  for(const source of sources) {
    assert.doesNotMatch(render(source,true),/data-embed-load|<iframe|https:/)
    assert.match(render(source),/Loading connects to/)
    assert.doesNotMatch(render(source),/<iframe|<script| src=/)
  }
  assert.doesNotMatch(JSON.stringify(blocks),/onload|autoplay|run\(/)
})

test('local embeds use stable public entry IDs and hide all content if the entry becomes restricted',()=>{
  for(const link of ['/books/','https://site.test/books?mode=preview','entry:target','http://localhost:4321/books']) {
    assert.equal(embedSource(link,site,'http://localhost:4321'),'entry:target')
  }
  assert.equal(embedSource('https://site.test.bad.test/books',site),'')
  assert.equal(embedDisplaySource('entry:target',site),'/books')
  const card=render('entry:target')
  assert.match(card,/href="\/books"/)
  assert.match(card,/&lt;Books&gt;/)
  assert.match(card,/Read &amp; share/)
  assert.match(card,/src="\/uploads\/books.jpg"/)
  assert.doesNotMatch(render('/books',true),/href=|data-embed-load/)
  for(const state of [{draft:true},{pending:true},{trashedAt:'yesterday'},{visibility:'private'},
    {visibility:'password'},{publishAt:'2999-01-01T00:00:00Z'}] as const) {
    const restricted={...site,pages:[{...entry,...state}]}
    assert.equal(render('entry:target',false,{caption:'secret'},restricted),'')
    assert.equal(render('/books',false,{},restricted),'')
    assert.doesNotMatch(render('/books',true,{},restricted),/Books|Read|uploads|secret/)
    assert.equal(embedSource('entry:target',restricted),'')
  }
  const renamed={...site,pages:[{...entry,slug:'library'}]}
  assert.match(render('entry:target',false,{},renamed),/href="\/library"/)
  const inspector=blockInspector({type:'embed',source:'entry:target'},{site:{...site,pages:[entry,{...entry,title:'Confidential',draft:true}]},
    mediaURL,escape,icon:()=>'',group:(key,html)=>html,field:(key,html)=>html})
  assert.match(inspector,/option value="\/books">&lt;Books&gt;/)
  assert.match(inspector,/data-block-field="ratio"/)
  assert.doesNotMatch(inspector,/Confidential|<Books>|entry:target/)
})

test('WordPress figures, URL paragraphs, shortcodes and trusted iframe sources become editable blocks',()=>{
  const html=`<!-- wp:embed {"providerNameSlug":"youtube"} -->
    <figure class="wp-block-embed"><div class="wp-block-embed__wrapper">
      https://youtu.be/${id}?si=private
    </div><figcaption>Song &amp; <b>story</b></figcaption></figure>
    <!-- /wp:embed --><p>[embed width="500"]https://vimeo.com/123[/embed]</p>
    <p><iframe src="https://open.spotify.com/embed/track/${spotify}?si=private" title="My song" onload="danger"></iframe></p>
    <p>https://soundcloud.com/artist/track</p>
    <p>A normal <a href="https://vimeo.com/123" target="_blank">link</a>.</p>
    <iframe srcdoc="unsafe" src="https://vimeo.com/123"></iframe><iframe src="https://bad.test/"></iframe>
    <p>https://old.test/entry</p>`
  const report={removed:0,unsupportedBlocks:0,malformedBlocks:0,layouts:0}
  const blocks=htmlBlocks(html,{report,resolve:(url,embed)=>embed && url==='https://old.test/entry'?'entry:target':url})
  assert.deepEqual(blocks.map(b=>b.type),['embed','embed','embed','embed','paragraph','embed'])
  assert.equal(blocks[0].caption,'Song & story')
  assert.equal(blocks[1].source,'https://vimeo.com/123')
  assert.equal(blocks[2].title,'My song')
  assert.equal(blocks[4].marks![0].href,'https://vimeo.com/123')
  assert.equal(blocks[4].marks![0].external,true)
  assert.equal(blocks[5].source,'entry:target')
  assert.equal(report.removed,2)
  assert.doesNotMatch(JSON.stringify(blocks),/iframe|unsafe|private|onload|danger|bad.test/)
})
