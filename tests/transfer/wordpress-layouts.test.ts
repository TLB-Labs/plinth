import type {Site} from '../../types/content.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {convertWPLayouts} from '../../server/transfer/wordpress-layouts.ts'
import {starter} from '../../public/blocks/model.ts'
import {validate} from '../../server/content/content-store.ts'
import {validBlock} from '../../public/blocks/blocks.ts'
import {renderPage} from '../../public/site/render.ts'
import {missingSlot} from '../../public/design/layouts.ts'
import {addDesigns} from '../../public/extensions/theme-designs.ts'
import {detachUnmatched} from '../../public/design/patterns.ts'
import {withPackage} from '../../public/extensions/package-ui.ts'
import {htmlBlocks} from '../../server/transfer/html-blocks.ts'
import Quote from '../../plugins/Quote.ts'

const extensions={themes:{Forma:''},plugins:{Quote},validateBlock:validBlock}
const use=(slug:string)=>'<!-- wp:template-part {"slug":"'+slug+'"} /-->'
const entry='<!-- wp:post-content {"layout":{"type":"constrained"}} /-->'
const group=(body:string)=>'<!-- wp:group --><main class="wp-block-group">'+body+'</main><!-- /wp:group -->'
const query=`<!-- wp:query {"query":{"inherit":true}} --><div class="wp-block-query">
  <!-- wp:post-template --><!-- wp:post-featured-image /--><!-- wp:post-title /--><!-- wp:post-date /-->
  <!-- wp:post-content /--><!-- /wp:post-template -->
  <!-- wp:query-pagination --><!-- wp:query-pagination-next /--><!-- /wp:query-pagination -->
  <!-- wp:query-no-results --><p>Not found</p><!-- /wp:query-no-results -->
</div><!-- /wp:query -->`
// A WordPress reference longer than any group of hex digits in a generated UUID.
const menuReference=9281200000001
const layoutFiles={
  'parts/header.html':group(`<!-- wp:site-logo /--><!-- wp:site-title /--><!-- wp:navigation {"ref":${menuReference}} /-->`),
  'parts/footer.html':'<p>Copyright <strong>information</strong></p>',
  'templates/single.html':use('header')+group(`<!-- wp:post-title {"level":2,"style":{"typography":{"fontSize":"35px"}}} /-->
    <!-- wp:post-author-name /--><!-- wp:post-date {"displayType":"modified"} /-->
    <!-- wp:post-terms {"term":"category"} /--><!-- wp:post-featured-image /-->${entry}
    <!-- wp:comments --><div><!-- wp:comment-template /--></div><!-- /wp:comments -->`)+use('footer'),
  'templates/page.html':use('header')+entry,
  'templates/archive.html':group('<!-- wp:query-title /--><!-- wp:term-description /-->'+query),
  'templates/search.html':'<!-- wp:search {"placeholder":"Find a story"} /-->'+query,
  'templates/404.html':use('header')+group('<h1>Page missing</h1><!-- wp:search /-->')
}

function installed(site:Site,{templates,patterns}:ReturnType<typeof convertWPLayouts>) {
  const pkg={id:'Converted',title:'Converted',version:'1.0.0',kind:'theme' as const,
    styles:{paper:'#ffffff',ink:'#111111',accent:'#0000cc',body:'Arial',heading:'Georgia'},templates,patterns}
  const installed=withPackage(site,pkg,false)
  validate(installed,extensions)
  const next=addDesigns(installed,pkg,new Set([...patterns,...templates].map(item=>item.id)))
  validate(next,extensions)
  detachUnmatched(next)
  return {next,installed,pkg}
}

test('static WordPress parts are linked across native templates and survive a validated package copy',()=>{
  const site=starter(),before=structuredClone(site)
  const result=convertWPLayouts(site,layoutFiles)
  assert.deepEqual(result.skipped,[])
  assert.equal(result.templates.length,5)
  assert.equal(result.patterns.length,2)
  assert.ok(result.templates.every(t=>!missingSlot(t)))
  assert.match(result.notes.join(' '),/primary menu/)
  assert.doesNotMatch(JSON.stringify(result),new RegExp(menuReference+'|comment-template'))
  const {next,installed:theme,pkg}=installed(site,result)
  const header=next.patterns?.find(p=>p.name==='Header')
  assert.ok(header)
  assert.equal(header.kind,'synced')
  assert.equal(header.children[0].kind,'header')
  assert.deepEqual(header.children[0].children?.map(b=>b.type),['site-logo','site-title','nav'])
  const post=next.templates?.find(t=>t.slug==='single-post')
  const page=next.templates?.find(t=>t.slug==='single-page')
  assert.ok(post && page)
  assert.equal(post.children[0].syncId,header.id)
  assert.equal(page.children[0].syncId,header.id)
  assert.notEqual(post.children[0].id,page.children[0].id)
  const body=post.children[1].children
  assert.ok(body)
  assert.deepEqual(body.map(b=>b.type),['post-title','post-author','post-date','entry-terms','featured-image','post-content','comments'])
  assert.equal(body[0].size,35)
  assert.equal(body[0].level,2)
  assert.equal(body[2].dateKind,'modified')
  assert.equal(body[3].taxonomy,'categories')
  assert.equal(body[5].locked,true)
  const published=renderPage(next,next.pages.at(-1)!,extensions.plugins,false,{template:post})
  assert.match(published,/Designing for light/)
  assert.match(published,/We begin with the path of the sun/)
  assert.match(published,/Copyright/)
  const article=pkg.templates.find(t=>t.slug==='single-post')
  assert.ok(article)
  const separate=addDesigns(theme,pkg,new Set([article.id]))
  assert.equal(separate.templates![0].children[0].syncId,undefined)
  assert.equal(separate.templates![0].children[0].children![0].type,'site-logo')
  assert.deepEqual(site,before)
})

test('inherited query cards become scoped results, with no accidental title or entry slot from card internals',()=>{
  const {templates,notes}=convertWPLayouts(starter(),layoutFiles)
  const archive=templates.find(t=>t.slug==='archive')?.children[0].children
  assert.ok(archive)
  assert.deepEqual(archive.map(b=>b.type),['post-title','archive-description','query-results','query-pagination'])
  assert.equal(archive[2].showImage,true)
  assert.equal(archive[2].showDate,true)
  assert.equal(archive[2].showExcerpt,false)
  assert.match(notes.join(' '),/standard result layout/)
  assert.equal(templates.find(t=>t.slug==='search')?.children[0].placeholder,'Find a story')
  assert.equal(templates.find(t=>t.slug==='not-found')?.children[1].children?.[0].text,'Page missing')
  assert.deepEqual(htmlBlocks(entry),[])
})

test('missing, duplicate, wrong-scope and custom query slots do not create active substitutes',()=>{
  const result=convertWPLayouts(starter(),{
    'templates/single.html':entry+entry,
    'templates/page.html':'<p>No entry content</p>',
    'templates/home.html':query.replace('"inherit":true','"inherit":false'),
    'templates/archive.html':query+query,
    'templates/search.html':entry,
    'templates/front-page.html':query,
    'templates/404.html':entry,
    'templates/tag.html':'<!-- wp:query --><p>Unclosed loop</p>',
    'parts/content.html':entry,
    'templates/other.html':entry
  })
  assert.deepEqual(result.templates,[])
  assert.deepEqual(result.patterns,[])
  assert.equal(result.skipped.length,10)
  assert.match(result.skipped.join(' '),/exactly one visible Entry content/)
  assert.match(result.skipped.join(' '),/exactly one visible Query results/)
  assert.match(result.skipped.join(' '),/Unclosed query/)
})

test('an edge-only 404 or unclosed query card does not qualify as a replacement layout',()=>{
  const result=convertWPLayouts(starter(),{
    'parts/site-header.html':'<!-- wp:site-title /-->',
    'templates/404.html':use('site-header')+'<!-- wp:pattern {"slug":"theme/404"} /-->',
    'templates/archive.html':query.replace('<!-- /wp:post-template -->','')
  })
  assert.equal(result.templates.length,0)
  assert.equal(result.skipped.length,2)
  assert.equal(result.patterns[0].children[0].kind,'header')
})

test('local part recursion is bounded, external IDs and scripts inert, unsupported media never becomes a live source',()=>{
  const site=starter()
  const result=convertWPLayouts(site,{
    'parts/header.html':use('footer')+'<p>Start</p>',
    'parts/footer.html':use('header')+'<p>End</p>',
    'templates/single.html':use('header')+use('../../bad')+entry+
      '<script>bad()</script><iframe src="https://bad.example/frame"></iframe><p><a href="javascript:bad()">Text</a></p>'+
      '<img src="https://outside.example/image.jpg" alt="Image"><img src="https://outside.example/photo.png?token=secret">'+
      '<!-- wp:navigation --><!-- wp:navigation-link {"label":"Index","url":"/"} /-->'+
      '<!-- wp:navigation-link {"label":"Unsafe","url":"javascript:bad()"} /--><!-- /wp:navigation -->',
    'templates/page.html':entry+'<?php echo "secret"; ?>',
    'parts/../oops.html':'<p>Unsafe</p>'
  })
  assert.equal(result.patterns.length,2)
  assert.equal(result.templates.length,1)
  assert.equal(result.skipped.length,2)
  assert.match(result.notes.join(' '),/Nested part/)
  assert.match(result.notes.join(' '),/unavailable/)
  const {next}=installed(site,result)
  assert.doesNotMatch(JSON.stringify(next.templates),/javascript|bad\(|secret|Unsafe|"src":|iframe|<script/)
  const nav=next.templates?.[0].children.at(-1)
  assert.ok(nav?.children)
  assert.equal(nav.menuId,'local')
  assert.equal(nav.children.length,1)
  assert.equal(nav.children[0].url,'/')
})

test('specific scopes take precedence, custom types require registration, and expanded copies stay under 384 KiB',()=>{
  const site=starter()
  site.types=[{slug:'book',name:'Books',singular:'Book'}]
  const result=convertWPLayouts(site,{'templates/single.html':entry,'templates/single-post.html':entry,
    'templates/author.html':query,'templates/single-book.html':entry,'templates/archive-book.html':query,
    'templates/index.html':query,'templates/single-unknown.html':entry,
    'parts/banner.html':'<p>'+'x'.repeat(100000)+'</p>','templates/page.html':use('banner').repeat(8)+entry})
  assert.deepEqual(result.templates.map(t=>t.slug).sort(),['archive','author','single-book','single-post','type-book'])
  assert.ok(result.skipped.some(s=>s.includes('384 KiB')))
  assert.ok(Buffer.byteLength(JSON.stringify({templates:result.templates,patterns:result.patterns}))<=384*1024)
})
