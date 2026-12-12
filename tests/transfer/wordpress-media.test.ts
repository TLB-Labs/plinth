import assert from 'node:assert/strict'
import test from 'node:test'
import {validBlock} from '../../public/blocks/blocks.ts'
import {mediaURL} from '../../public/site/render.ts'
import {htmlBlocks} from '../../server/transfer/html-blocks.ts'
import type {ResolveMedia} from '../../server/transfer/wordpress-blocks.ts'

const origin='https://example.test'
const media:ResolveMedia=url=>{
  const resolved=new URL(url,origin)
  if (resolved.origin===origin && mediaURL(resolved.pathname)) return {src:resolved.pathname}
}
const images=`<!-- wp:image {"sizeSlug":"full","style":{"layout":{"columnSpan":2,"rowSpan":3}}} -->
  <figure class="wp-block-image size-full"><img src="/images/coast.webp" alt="Front &amp; &quot;left&quot;"/>
  <figcaption class="wp-element-caption">The &lt;sea&gt;</figcaption></figure><!-- /wp:image -->
  <!-- wp:image --><figure class="wp-block-image"><img src="/uploads/second.png" alt=""/></figure><!-- /wp:image -->`

test('import a WordPress grid gallery with spans, spacing, caption and crop',()=>{
  const [b]=htmlBlocks(`<!-- wp:gallery {"columns":3,"aspectRatio":"4/3","style":{"spacing":{"blockGap":"12px"}},"layout":{"type":"grid","columnCount":3}} -->
    <figure class="wp-block-gallery has-nested-images feature" id="work">${images}</figure><!-- /wp:gallery -->`,{media})
  assert.ok(validBlock(b,mediaURL))
  assert.equal(b.type,'gallery')
  assert.equal(b.galleryMode,'grid')
  assert.equal(b.columns,3)
  assert.equal(b.gutter,12)
  assert.equal(b.crop,true)
  assert.equal(b.photo?.ratio,'4:3')
  assert.equal(b.anchor,'work')
  assert.equal(b.cssClass,'feature')
  assert.deepEqual(b.items,[{src:'/images/coast.webp',alt:'Front & "left"',caption:'The <sea>',gridSpan:2,gridRowSpan:3},
    {src:'/uploads/second.png',alt:'',caption:''}])
})

test('auto grid and flexible rows ignore inactive spans and invalid layout values',()=>{
  const [a]=htmlBlocks(`<!-- wp:gallery {"imageCrop":false,"layout":{"type":"grid","minimumColumnWidth":"160px"},"style":{"spacing":{"blockGap":"0px"}}} -->
    <figure class="wp-block-gallery has-nested-images">${images}</figure><!-- /wp:gallery -->`,{media})
  assert.equal(a.galleryMode,'auto')
  assert.equal(a.minTileWidth,160)
  assert.equal(a.crop,false)
  assert.equal(a.gutter,0)
  assert.equal(a.items?.[0].gridSpan,undefined)
  const [b]=htmlBlocks(`<!-- wp:gallery {"columns":4,"layout":{"type":"flex","flexWrap":"wrap"}} -->
    <figure class="wp-block-gallery has-nested-images columns-4 is-cropped">${images}</figure><!-- /wp:gallery -->`,{media})
  assert.equal(b.galleryMode,'rows')
  assert.equal(b.columns,4)
  assert.equal(b.crop,true)
  assert.equal(b.items?.[0].gridRowSpan,undefined)
  const invalid=images.replace('"columnSpan":2','"columnSpan":-4').replace('"rowSpan":3','"rowSpan":50')
  const [safe]=htmlBlocks(`<!-- wp:gallery {"layout":{"type":"grid"},"style":{"spacing":{"blockGap":"url(https://foreign.test)"}}} -->
    <figure class="wp-block-gallery has-nested-images">${invalid}</figure><!-- /wp:gallery -->`,{media})
  assert.ok(validBlock(safe,mediaURL))
  assert.equal(safe.items?.[0].gridSpan,undefined)
  assert.equal(safe.items?.[0].gridRowSpan,undefined)
  assert.equal(safe.gutter,16)
})

test('import local audio, video and PDF playback settings, posters and download choices',()=>{
  const blocks=htmlBlocks(`<!-- wp:audio --><figure class="wp-block-audio"><audio controls src="/uploads/intro.mp3" loop preload="none"></audio><figcaption class="wp-element-caption">Hello</figcaption></figure><!-- /wp:audio -->
    <!-- wp:video --><figure class="wp-block-video"><video controls loop muted poster="/images/coast.webp" src="/uploads/tour.webm" playsinline></video><figcaption class="wp-element-caption">Tour</figcaption></figure><!-- /wp:video -->
    <!-- wp:file {"displayPreview":false} --><div class="wp-block-file"><a href="/uploads/guide.pdf">Read</a><a href="/uploads/guide.pdf" download>Download</a></div><!-- /wp:file -->
    <!-- wp:file {"showDownloadButton":false,"displayPreview":false} --><div class="wp-block-file"><a href="/uploads/guide.pdf">Read &amp; learn</a></div><!-- /wp:file -->`,{media})
  for (const b of blocks) assert.ok(validBlock(b,mediaURL))
  const [a,v,download,link]=blocks
  assert.deepEqual([a.type,a.preload,a.loop,a.caption],['audio','none',true,'Hello'])
  assert.deepEqual([v.type,v.preload,v.poster,v.loop,v.muted,v.playsInline,v.caption],['video','metadata','/images/coast.webp',true,true,true,'Tour'])
  assert.deepEqual([download.download,link.download,link.fileLabel],[true,false,'Read & learn'])
  const [unsafe]=htmlBlocks('<video autoplay src="/uploads/movie.mp4" aria-label="Film" poster="https://foreign.test/image.jpg" preload="unsupported"></video>',{media})
  assert.equal(unsafe.poster,undefined)
  assert.equal(unsafe.preload,undefined)
  assert.equal(unsafe.mediaLabel,'Film')
  assert.ok(!Object.hasOwn(unsafe,'autoplay'))
})
