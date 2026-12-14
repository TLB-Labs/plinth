import type {Block,Photo,RenderOptions} from '../../types/blocks.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyBlockMedia, blockInspector, renderBlock, validBlock } from '../../public/blocks/blocks.ts'
import { block, elements, images, section, starter } from '../../public/blocks/model.ts'
import {swipeStep} from '../../public/site/photo.ts'
import { coverPosition, photoStyle, validPhoto } from '../../public/blocks/photo-block.ts'
import { escape, mediaURL, renderPage, safeURL } from '../../public/site/render.ts'
import { imageInfo } from '../../public/site/responsive-image.ts'

const render=(b:Block,options:Partial<RenderOptions>={})=>renderBlock(b,{escape,mediaURL,safeURL,...options})!
const image=(src:string)=>imageInfo({src,width:1600,height:900,size:123456})
const photo=(options:Photo)=>block('image',{src:images[0],alt:'Coast & house',photo:options})

test('a site logo uses its rendered width for responsive selection in a theme or the editor',()=>{
  const site=starter(),page=site.pages[0]
  site.settings={logo:'/uploads/masthead.webp'}
  page.children=[block('site-logo')]
  for(const edit of [false,true]) {
    const html=renderPage({...site,image},page,{},edit)
    assert.match(html,/<a href="\/"><img loading="lazy" src="\/uploads\/masthead.webp" alt="Forma Studio".*srcset=".*768w, .*" sizes="auto, 100vw">/)
  }
})

test('a header logo loads eagerly and only the lead photo takes high priority, even inside a nested grid',()=>{
  const site=starter(),page=site.pages[0]
  site.settings={logo:'/uploads/logo.webp'}
  page.children=[
    section('Header',[block('site-logo',{maxWidth:120})],{kind:'header'}),
    section('Gallery',[section('Left',[photo({})]),block('featured-image')],{layoutMode:'grid',gridColumns:2,mobile:{gridColumns:1}}),
    section('Later',[],{slides:images})
  ]
  page.featuredImage=images[1]
  const html=renderPage({...site,image},page,{})
  assert.match(html,/<img loading="eager" src="\/uploads\/logo.webp"[^>]*sizes="min\(100vw, 120px\)"/)
  assert.equal(html.match(/fetchpriority="high"/g)?.length,1)
  assert.match(html,/<img fetchpriority="high"[^>]*sizes="\(max-width:580px\) 100vw, 50vw"/)
  assert.match(html,/<img loading="lazy"[^>]*sizes="auto, \(max-width:580px\) 100vw, 50vw"/)
  assert.match(html,/class="cover-image" alt="" loading="lazy"/)
})

test('framing keeps responsive sources, captions and the original uncropped image',()=>{
  const b=photo({fit:'cover',ratio:'4:5',focus:[26,80],radius:20,look:'mono',action:'expand'})
  b.caption='<Coast>'
  assert.ok(validBlock(b,mediaURL))
  const html=render(b,{image})
  assert.match(html,/<figure><button type="button" data-expand-photo aria-label="Expand image, Coast &amp; house">/)
  assert.match(html,/src="\/images\/coast.webp" alt="Coast &amp; house" width="1600" height="900" srcset=".*768w, .*" sizes="auto, 100vw"/)
  assert.match(html,/aspect-ratio:4\/5;object-fit:cover;object-position:26% 80%;border-radius:20px;filter:grayscale\(1\)/)
  assert.match(html,/<\/button><figcaption>&lt;Coast&gt;<\/figcaption><\/figure>/)
  const edit=render(b,{edit:true})
  assert.doesNotMatch(edit,/data-expand-photo/)
  assert.match(edit,/data-block-text="caption"/)
  assert.equal(photoStyle({fit:'native',ratio:'1:1'}),'')
  assert.match(photoStyle({fit:'contain'}),/aspect-ratio:1\/1;object-fit:contain/)
})

test('gallery frames, links and replacements preserve individual choices and legacy square crops',()=>{
  const gallery=elements.gallery[2]()
  assert.match(render(gallery),/class="gallery-grid crop"/)
  gallery.photo={ratio:'16:9',look:'mono',action:'file',external:true}
  gallery.items![0].photo={focus:[10,75],action:'url',url:'/studio'}
  gallery.items![1].photo={action:'none'}
  gallery.items![2].photo={focus:[90,20]}
  const html=render(gallery)
  assert.equal(html.match(/aspect-ratio:16\/9;object-fit:cover/g)?.length,3)
  assert.equal(html.match(/filter:grayscale/g)?.length,3)
  assert.equal(html.match(/<a /g)?.length,2)
  assert.equal(html.match(/target="_blank"/g)?.length,1)
  assert.match(html,/href="\/studio"[^>]*><img [^>]+object-position:10% 75%/)
  assert.match(html,/href="\/images\/interior.webp"[^>]+target="_blank" rel="noopener noreferrer"/)
  gallery.photo.fit='native'
  gallery.photo.action='expand'
  assert.equal(render(gallery).match(/data-expand-photo/g)?.length,1)
  assert.doesNotMatch(render(gallery),/gallery-grid crop|aspect-ratio/)
  const saved=structuredClone(gallery.items![0].photo)
  assert.ok(applyBlockMedia(gallery,{kind:'image',src:images[1],alt:'Updated'},0,()=>{}))
  assert.deepEqual(gallery.items![0],{src:images[1],alt:'Updated',caption:'',photo:saved})
})

test('photo links track public permalinks and suppress unsafe and unavailable destinations',()=>{
  const site=starter(), page=site.pages[1], b=photo({action:'page',pageId:page.id,label:'View "work"'})
  assert.match(render(b,{site}),/href="\/projects" aria-label="View &quot;work&quot;"/)
  page.slug='portfolio'
  assert.match(render(b,{site}),/href="\/portfolio"/)
  page.visibility='private'
  assert.doesNotMatch(render(b,{site}),/<a /)
  assert.doesNotMatch(render(b,{site:{...site,pages:[]}}),/<a /)
  b.photo={action:'url',external:true,url:'/portfolio?lang=en&sort=asc'}
  assert.match(render(b),/href="\/portfolio\?lang=en&amp;sort=asc".*rel="noopener noreferrer"/)
  for (const url of ['javascript:alert(1)','//example.com','data:text/html,hello','/\\host','']) {
    b.photo.url=url
    assert.doesNotMatch(render(b),/<a /)
  }
})

test('hero focal points work with both responsive covers and background fallback',()=>{
  const site=starter(), page=site.pages[0], hero=page.children.find(b=>b.slides)!
  const base=renderPage(site,page,{})
  assert.doesNotMatch(base,/object-position:/)
  hero.photo={focus:[0,100]}
  const fallback=renderPage(site,page,{})
  assert.match(fallback,/background-position:0% 100%;object-position:0% 100%;[^"]*background-image:url\(\/images\/coast.webp\)/)
  const cover=renderPage({...site,image},page,{})
  assert.match(cover,/background-position:0% 100%;object-position:0% 100%/)
  assert.match(cover,/class="cover-image"[^>]+srcset=/)
  assert.match(cover,/data-sources=/)
})

test('unsafe styles and malformed settings are rejected for images, gallery items and sections',()=>{
  const gallery=elements.gallery[2]()
  for (const options of [null,[],{focus:[1,101]},{focus:[0,0.1]},{focus:['0%;color:red',0]},
    {ratio:'4/5'},{look:'url(...)'},{look:'constructor'},{fit:'cover" onclick="'},{radius:501},
    {radius:'1px;position:absolute'},{action:'script'},{url:'x'.repeat(4097)},{external:1},{css:'display:none'}]) {
    assert.equal(validPhoto(options),false)
    assert.equal(validBlock({...photo({}),photo:options},mediaURL),false)
    assert.equal(validBlock({type:'section',photo:options},mediaURL),false)
    Object.assign(gallery.items![0],{photo:options})
    assert.equal(validBlock(gallery,mediaURL),false)
    assert.deepEqual(coverPosition(options),[])
    assert.equal(photoStyle(options),'')
  }
})

test('gallery swipes follow direction with a bounded distance threshold for each viewport',()=>{
  assert.equal(swipeStep(-72,5,400,390),1)
  assert.equal(swipeStep(72,-20,400,390),-1)
  assert.equal(swipeStep(72,0,400,1024),0)
  assert.equal(swipeStep(112,0,400,1024),-1)
  assert.equal(swipeStep(-47,0,400,200),0)
})

test('short flicks can advance but taps, slow drags and diagonal scrolling stay put',()=>{
  assert.equal(swipeStep(-40,10,60,390),1)
  assert.equal(swipeStep(40,10,60,390),-1)
  assert.equal(swipeStep(-40,10,180,390),0)
  assert.equal(swipeStep(23,0,16,390),0)
  assert.equal(swipeStep(0,0,0,390),0)
  assert.equal(swipeStep(-140,100,60,390),0)
  assert.equal(swipeStep(35,-170,40,390),0)
})

test('duotone keeps a shared filter per color pair and falls back when the named preset is removed',()=>{
  const site=starter(), page=site.pages[0]
  const tone={id:'sand',shadows:'#000000',highlights:'#ffffff'}
  const options={look:'duotone',duotone:tone}
  const gallery=elements.gallery[2]()
  gallery.photo=options
  page.children=[photo(options),gallery]
  site.styles={duotones:[{...tone,name:'Sand',shadows:'#451111'}]}
  const linked=renderPage(site,page,{})
  assert.equal(linked.match(/filter:url\(#plinth-tone-451111ffffff\)/g)?.length,4)
  assert.equal(linked.match(/<filter id="plinth-tone-/g)?.length,1)
  assert.doesNotMatch(linked,/plinth-tone-000000ffffff/)
  site.styles={}
  const fallback=renderPage(site,page,{})
  assert.equal(fallback.match(/filter:url\(#plinth-tone-000000ffffff\)/g)?.length,4)
  const values=fallback.match(/feColorMatrix type="matrix" values="([^"]+)"/)![1].split(' ').map(Number)
  const luminance=[.2126,.7152,.0722,0,0]
  assert.deepEqual(values,[...luminance,...luminance,...luminance,0,0,0,1,0])
  options.look='none'
  assert.doesNotMatch(renderPage(site,page,{}),/<filter |<feColorMatrix/)
  for(const duotone of [null,{...tone,id:'" style="'},{...tone,shadows:'url(/image)'},{...tone,highlights:'#abcd'},{}]) {
    assert.equal(validPhoto({look:'duotone',duotone}),false)
  }
})

test('gallery supports fixed columns, flexible rows and an auto-fit grid with validated sizes',()=>{
  const gallery=elements.gallery[2]()
  Object.assign(gallery,{galleryMode:'rows',tabletColumns:'3',mobileColumns:'1'})
  assert.ok(validBlock(gallery,mediaURL))
  assert.match(render(gallery),/class="gallery-grid gallery-rows crop".*--tablet-columns:3;--mobile-columns:1/)
  Object.assign(gallery,{galleryMode:'auto',minTileWidth:325})
  assert.ok(validBlock(gallery,mediaURL))
  assert.match(render(gallery),/class="gallery-grid gallery-auto crop".*--tile-size:325px/)
  for(const bad of [{galleryMode:'flex'},{minTileWidth:1201},{minTileWidth:'1;display:none'},
    {mobileColumns:'12'},{tabletColumns:'0'},{tabletColumns:3}]) assert.ok(!validBlock({...gallery,...bad},mediaURL))
})

test('gallery spans retain captions, links, focal points and lightbox order on the original photos',()=>{
  const gallery=elements.gallery[2]()
  const items=gallery.items!
  gallery.photo={action:'expand',fit:'cover',ratio:'4:3'}
  Object.assign(items[0],{gridSpan:2,gridRowSpan:2,alt:'Shore',caption:'Sun & sea',photo:{focus:[12,80]}})
  items[1].photo={action:'url',url:'/projects'}
  items[2].alt='Living room'
  assert.ok(validBlock(gallery,mediaURL))
  const html=render(gallery,{image})
  assert.match(html,/class="gallery-grid gallery-spans".*--cell-aspect:0\.75/)
  assert.match(html,/class="gallery-cells"><figure style="--photo-columns:2;--photo-rows:2">/)
  assert.match(html,/object-fit:cover;object-position:12% 80%.*<figcaption>Sun &amp; sea<\/figcaption>/)
  assert.match(html,/Expand image, Shore.*href="\/projects".*Expand image, Living room/)
  assert.equal(html.match(/srcset=/g)?.length,3)
  const edit=render(gallery,{edit:true})
  assert.match(edit,/data-block-text="galleryCaption:0"/)
  assert.doesNotMatch(edit,/data-expand-photo/)
  assert.ok(applyBlockMedia(gallery,{kind:'image',src:images[1],alt:'New view'},0,()=>{}))
  assert.deepEqual(items[0],{src:images[1],alt:'New view',caption:'',gridSpan:2,gridRowSpan:2,photo:{focus:[12,80]}})
  items.push(items.shift()!)
  assert.match(render(gallery),/Living room.*--photo-columns:2;--photo-rows:2.*New view/)
  gallery.photo.fit='contain'
  assert.match(render(gallery),/--cell-aspect:0\.75.*object-fit:contain/)
  gallery.photo.fit='native'
  assert.match(render(gallery),/--cell-aspect:1/)
  assert.doesNotMatch(render(gallery),/object-fit:cover|aspect-ratio:/)
})

test('only fixed grids expose spans, leaving other layouts and unspanned markup intact',()=>{
  const gallery=elements.gallery[2]()
  const inspect=(contentOnly=false)=>blockInspector(gallery,{escape,mediaURL,group:(_,html)=>html,field:(_,html)=>html,icon:()=>'',contentOnly})!
  const original=render(gallery)
  const first=gallery.items![0]
  first.gridSpan=first.gridRowSpan=1
  assert.equal(render(gallery),original)
  first.gridSpan=3
  first.gridRowSpan=4
  const html=inspect()
  assert.match(html,/aria-label="Image 1, Column span" data-block-field="gallerySpan:0:gridSpan".*value="3" selected/)
  assert.match(html,/aria-label="Image 1, Row span" data-block-field="gallerySpan:0:gridRowSpan".*value="4" selected/)
  assert.doesNotMatch(inspect(true),/gallerySpan:/)
  for(const galleryMode of ['auto','rows']) {
    gallery.galleryMode=galleryMode
    assert.doesNotMatch(inspect(),/gallerySpan:/)
    assert.equal(render(gallery),render({...elements.gallery[2](),galleryMode}))
  }
  gallery.galleryMode='grid'
  assert.match(render(gallery),/--photo-columns:3;--photo-rows:4/)
})

test('gallery tracks stay bounded by available tiles and reject untrusted span data',()=>{
  const gallery=elements.gallery[2]()
  gallery.items=[{src:images[0],gridSpan:2,gridRowSpan:2}]
  Object.assign(gallery,{columns:6,tabletColumns:'4',mobileColumns:'1'})
  assert.match(render(gallery),/--columns:2;.*--tablet-columns:2;--mobile-columns:1/)
  assert.equal(gallery.columns,6)
  for(const bad of [{gridSpan:0},{gridSpan:7},{gridSpan:1.5},{gridRowSpan:5},{gridRowSpan:null},
    {gridRowSpan:'1" onclick="attack()'},{gridSpan:'2;position:fixed'},{gridSpan:Infinity}]) {
    const item=Object.assign({src:images[1]},bad)
    assert.equal(validBlock({...gallery,items:[item]},mediaURL),false)
    Object.assign(gallery.items[0],bad)
    assert.doesNotMatch(render(gallery),/attack|position:fixed|Infinity/)
  }
})
