import assert from 'node:assert/strict'
import test from 'node:test'
import {renderBlock,validBlock} from '../../public/blocks/blocks.ts'
import {blankStarter,block,elements} from '../../public/blocks/model.ts'
import {readingCSS} from '../../public/blocks/reading-preferences.ts'
import {escape,mediaURL,renderPage,safeURL} from '../../public/site/render.ts'

test('reading preferences use a plain label and expose four keyboard buttons and opt-in memory',()=>{
  const type='reading-preferences'
  const fresh=elements[type][2]()
  assert.equal(fresh.type,type)
  assert.equal(validBlock(fresh,mediaURL),true)
  assert.equal(validBlock({...fresh,label:42},mediaURL),false)
  const options={escape,mediaURL,safeURL}
  const html=renderBlock({...fresh,label:'Read "this" <article>'},options)!
  assert.match(html,/data-reading-controls role="group" aria-label="Read &quot;this&quot; &lt;article&gt;" hidden/)
  assert.equal(html.match(/data-reading-size=/g)?.length,4)
  assert.match(html,/data-reading-size="100" aria-pressed="true"/)
  assert.equal(html.match(/aria-pressed="true"/g)?.length,1)
  assert.match(html,/data-reading-high>Higher contrast/)
  assert.match(html,/data-reading-remember>Remember on this device/)
  assert.match(html,/data-reading-reset>Reset/)
  assert.doesNotMatch(html,/checked|localStorage|<script|<article>/)
  assert.match(renderBlock(fresh,{...options,edit:true})!,/aria-label="Reading preferences" inert/)
  const site={...blankStarter(),settings:{language:'fr'}}
  assert.match(renderBlock(fresh,{...options,site})!,/Préférences de lecture/)
  assert.match(renderBlock({...fresh,label:'My reading tools'},{...options,site})!,/My reading tools/)
})

test('reading styles are included once on pages that use the block',()=>{
  const site=blankStarter(),page=site.pages[0]
  assert.equal(renderPage(site,page,{}).includes(readingCSS),false)
  page.children=[block('reading-preferences'),block('reading-preferences',{label:'More options'})]
  const html=renderPage(site,page,{})
  assert.equal(html.split(readingCSS).length,2)
  assert.equal(html.match(/<div data-reading-controls/g)?.length,2)
})
