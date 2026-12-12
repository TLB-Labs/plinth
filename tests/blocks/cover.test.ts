import test from 'node:test'
import assert from 'node:assert/strict'
import {block,images,section,starter} from '../../public/blocks/model.ts'
import {newLayout} from '../../public/design/layouts.ts'
import {imageInfo} from '../../public/site/responsive-image.ts'
import {coverImage,renderPage} from '../../public/site/render.ts'

const image=(src:string)=>imageInfo({src,width:1600,height:900,size:120000})
const movie=()=>section('Film',[block('heading',{text:'At sea'})],{
  coverSource:'video',coverVideo:'/uploads/sea.mp4',slides:images,photo:{focus:[12,85]},overlay:45
})

test('featured backgrounds resolve a single local image without changing ordinary slides',()=>{
  const site=starter(),page=site.pages[0],cover=page.children[1]
  page.children=[cover]
  page.featuredImage='/uploads/boat.jpg'
  const slides=renderPage({...site,image},page,{})
  cover.coverSource='images'
  assert.equal(renderPage({...site,image},page,{}),slides)
  assert.match(slides,/data-slide="1"/)
  cover.coverSource='featured'
  const selected=renderPage({...site,image},page,{})
  assert.match(selected,/<img class="cover-image" alt="" fetchpriority="high" src="\/uploads\/boat.jpg".*srcset="/)
  assert.doesNotMatch(selected,/data-slide|data-images|padding-bottom|coast.webp|courtyard.webp/)
  for(const featuredImage of [undefined,'/uploads/wrong.mp4','//host/path.jpg','/uploads/a.jpg" onload="bad']) {
    assert.equal(coverImage(cover,{featuredImage}),images[0])
    const fallback=renderPage(site,{...page,featuredImage},{},true)
    assert.match(fallback,/background-image:url\(\/images\/coast.webp\)/)
    assert.doesNotMatch(fallback,/data-slide|courtyard.webp|onload|host/)
  }
  cover.slides=[]
  assert.equal(coverImage(cover,{}),'')
  assert.equal(coverImage(cover,page),page.featuredImage)
})

test('cover candidates account for the cropped height and each slide’s own aspect ratio',()=>{
  const site=starter(),page=site.pages[0]
  site.image=src=>src===images[1]?imageInfo({src,width:900,height:1600,size:90000}):image(src)
  const cover=section('Panorama',[],{slides:images.slice(0,2),fullHeight:true})
  page.children=[cover]
  const full=renderPage(site,page,{})
  assert.match(full,/sizes="max\(100vw, 178svh\)"/)
  assert.match(full,/data-sizes="\[&quot;max\(100vw, 178svh\)&quot;,&quot;max\(100vw, 57svh\)&quot;\]"/)
  cover.tablet={fullHeight:false,minHeight:400}
  cover.mobile={fullHeight:true}
  assert.match(renderPage(site,page,{}),/sizes="\(max-width:580px\) max\(100vw, 178svh\), \(max-width:900px\) max\(100vw, 712px\), max\(100vw, 178svh\)"/)
  page.children=[section('Banner',[],{slides:[images[0]],minHeight:500})]
  assert.match(renderPage(site,page,{}),/sizes="max\(100vw, 703px\)"/)
  assert.match(renderPage(site,page,{},true,{coverSizes:'827px'}),/sizes="827px"/)
})

test('videos defer their source, retain a responsive poster, and stay static when editing',()=>{
  const site=starter(),page=site.pages[0],cover=movie()
  page.featuredImage='/uploads/ignored.jpg'
  page.children=[cover]
  const edit=renderPage({...site,image},page,{},true)
  assert.match(edit,/class="cover-image".*src="\/images\/coast.webp".*srcset=/)
  assert.match(edit,/background-position:12% 85%;object-position:12% 85%;--shade:0.45/)
  assert.doesNotMatch(edit,/<video|\.mp4|data-cover-toggle|data-slide|courtyard.webp|ignored.jpg/)
  for(const extension of ['webm','mp4']) {
    cover.coverVideo='/uploads/sea.'+extension
    const html=renderPage({...site,image},page,{})
    assert.match(html,/class="cover-image".*srcset=.*<video class="cover-video"/)
    assert.ok(html.includes('data-cover-video="'+cover.coverVideo+'"'))
    assert.match(html,/muted loop playsinline preload="none" aria-hidden="true"/)
    assert.match(html,/At sea.*data-cover-toggle.*aria-label="Play background video".*data-pause="Pause background video"/)
    assert.doesNotMatch(html,/<video[^>]*(?: src=| poster=|autoplay| controls)|data-slide|ignored.jpg|courtyard.webp/)
  }
  for(const bad of ['','/uploads/photo.jpg','/uploads/not.mp3','//outside.test/film.mp4','/images/../uploads/a.mp4','/uploads/a.mp4" autoplay="']) {
    cover.coverVideo=bad
    const html=renderPage(site,page,{})
    assert.match(html,/background-image:url\(\/images\/coast.webp\)/)
    assert.doesNotMatch(html,/<video|data-slide|data-cover-toggle|padding-bottom/)
  }
})

test('video controls use the visitor language and focal points work without a poster',()=>{
  const site=starter(),page=site.pages[0],cover=movie()
  cover.slides=[]
  page.children=[cover]
  for(const [language,play,pause] of [
    ['fr-FR','Lire la vidéo d’arrière-plan','Mettre la vidéo d’arrière-plan en pause'],
    ['es-MX','Reproducir vídeo de fondo','Pausar vídeo de fondo'],
    ['de-AT','Hintergrundvideo abspielen','Hintergrundvideo pausieren']
  ]) {
    const html=renderPage({...site,settings:{language}},page,{})
    assert.ok(html.includes('aria-label="'+play+'"'))
    assert.ok(html.includes('data-pause="'+pause+'"'))
    assert.match(html,/backdrop.*object-position:12% 85%;--shade:0.45/)
    assert.doesNotMatch(html,/cover-image|background-image:url/)
  }
})

test('template and query-card covers use the current entry and nested content respects edit mode',()=>{
  const site=starter(),page=site.pages[0],post=site.pages.at(-1)!
  const template=newLayout(site,'front-page','Home')
  const card=newLayout(site,'query-card','Article')
  const featured=()=>section('Photo',[],{coverSource:'featured',slides:images})
  site.templates=[template,card]
  template.children=[featured(),block('post-content')]
  card.children=[featured(),movie()]
  page.featuredImage='/uploads/home.jpg'
  post.featuredImage='/uploads/article.jpg'
  page.children=[movie(),block('posts',{cardId:card.id})]
  for(const edit of [true,false]) {
    const html=renderPage(site,edit?template:page,{},edit)
    assert.match(html,/background-image:url\(\/uploads\/home.jpg\)/)
    assert.match(html,/<article>.*background-image:url\(\/uploads\/article.jpg\)/)
    assert.equal(html.match(/data-cover-video=/g)?.length||0,edit?0:2)
    assert.doesNotMatch(html,/data-slide/)
  }
  assert.match(renderPage(site,card,{},true,{example:page.id}),/background-image:url\(\/uploads\/home.jpg\)/)
})

test('responsive full height is section-only and restores the inherited minimum in its original units',()=>{
  const site=starter(),page=site.pages[0]
  page.children=[section('Cover',[],{slides:images,minHeight:400,fullHeight:true,tablet:{fullHeight:false},mobile:{fullHeight:true}})]
  for(const edit of [false,true]) {
    const html=renderPage(site,page,{},edit)
    assert.match(html,/min-height:var\(--plinth-viewport-height,100svh\)/)
    assert.match(html,/max-width:900px.*min-height:max\(316px,40cqw\)!important/)
    assert.match(html,/max-width:580px.*min-height:var\(--plinth-viewport-height,100svh\)!important/)
  }
  page.children=[section('Group',[],{minHeight:300,tablet:{minHeight:186,fullHeight:true},mobile:{fullHeight:false}})]
  assert.match(renderPage(site,page,{}),/min-height:30cqw.*900px.*100svh.*580px.*min-height:186px!important/)
  page.children=[section('Group',[],{fullHeight:true,mobile:{fullHeight:false}})]
  assert.match(renderPage(site,page,{}),/580px.*min-height:auto!important/)
  page.children=[block('paragraph',{text:'Only text',fullHeight:true,tablet:{fullHeight:true}})]
  assert.doesNotMatch(renderPage(site,page,{}),/min-height|100svh/)
})
