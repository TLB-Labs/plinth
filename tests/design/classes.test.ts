import test from 'node:test'
import assert from 'node:assert/strict'
import {starter,block} from '../../public/blocks/model.ts'
import {validClasses} from '../../public/design/design.ts'
import {renderPage} from '../../public/site/render.ts'
import {validate} from '../../server/content/content-store.ts'
import {wpBlock,wpStyle} from '../../server/transfer/wordpress-blocks.ts'

const extensions={themes:{Forma:''},plugins:{Quote:{}}}
const classes='feature-card _custom2 tw:font-bold hover:text-teal-500 tw:md:px-6 focus-visible:ring-2 sm:hover:w-1/2 -mt-2 '+
  'tracking-[0.125em] bg-[#254dcc] md:grid-cols-2 @md:gap-6 w-1/2 text-sm/6 opacity-50!'

test('simple names and bounded utility classes survive editor, reader and block markup',()=>{
  const site=starter(),page=site.pages[0],item=block('paragraph',{text:'Test',cssClass:classes})
  page.children=[item]
  validate(site,extensions)
  for(const edit of [false,true]) assert.ok(renderPage(site,page,{},edit).includes('class="node paragraph '+classes+'"'))
  const wp=wpBlock('paragraph','<p>Test</p>',{},item)
  assert.ok(wp.includes('<p class="'+classes+'">Test</p>'))
  assert.equal(wpStyle({attribs:{class:classes}}).cssClass,classes)
})

test('the existing class length limits include variants, brackets and suffixes',()=>{
  const longest=['x'.repeat(64),...Array(3).fill('y'.repeat(62)),'z'].join(' ')
  assert.equal(longest.length,255)
  for(const value of ['',longest,' one  title--large _two3 ','tw:@container @max-md:gap-1.5 2xl:dark:hover:bg-[#fff]/40!',
    'group-hover:scale-105 motion-safe:-translate-x-1/2 text-[1.25rem]/6 leading-[1.2] w-[95%] tracking-[-.05em]']) {
    assert.equal(validClasses(value),true,value)
  }
  for(const value of [longest+'z','x'.repeat(65),'hover:'+'x'.repeat(59),'bg-['+'0'.repeat(61)+']',null,{},true]) {
    assert.equal(validClasses(value),false,String(value))
  }
})

test('partial variants, markup, CSS functions, URLs and arbitrary selectors do not reach the draft or renderer',()=>{
  const site=starter(),page=site.pages[0],item=block('paragraph',{text:'Test'})
  page.children=[item]
  for(const token of ['md:','tw::text-sm',':hover','hover:tw:font-bold','bg-[','w-[2rem','x[]','x-[]','x-[13qq]',
    'bg-[#12345]','opacity-50!!','foo.bar','.card','1bad','w-1//2','text-sm/','foo" onclick="alert(1)','</div>',
    'x;display:none','bg-[url(/admin)]','bg-[https://example.org]','bg-[var(--color)]','text-[expression(x)]',
    'h-[calc(100%-2rem)]','[color:red]','[&>a]:block','group-[.active]:block','bg-\\[red\\]','javascript:alert']) {
    item.cssClass='start '+token
    assert.equal(validClasses(item.cssClass),false,token)
    assert.throws(()=>validate(site,extensions),{status:400},token)
    assert.doesNotMatch(renderPage(site,page,{}),/start/,token)
  }
  const exported=wpBlock('paragraph','<p>Test</p>',{},{cssClass:'ok bg-[url(/admin)] "broken"'})
  assert.ok(exported.includes('<p class="ok">Test</p>'))
  assert.doesNotMatch(exported,/admin|broken/)
})
