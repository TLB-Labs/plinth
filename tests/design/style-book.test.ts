import test from 'node:test'
import assert from 'node:assert/strict'
import {bookGroups,bookSamples,colorSamples} from '../../public/design/style-book.ts'
import {elementRules} from '../../public/design/design.ts'
import {starter} from '../../public/blocks/model.ts'

test('style book covers every shared default with a keyboard accessible, inert example',()=>{
  const keys=new Set<string>()
  const draft=starter()
  for(const group of bookGroups) {
    const html=bookSamples(group,draft)
    assert.match(html,/class="sb-content" inert/)
    for(const [,key] of html.matchAll(/<button type="button" class="sb-target" data-edit="([^"]+)" aria-pressed="false" aria-label="Edit /g)) {
      assert.ok(Object.hasOwn(elementRules,key))
      keys.add(key)
    }
  }
  assert.deepEqual(keys,new Set(Object.keys(elementRules)))
  const forms=bookSamples('Forms',draft)
  assert.match(forms,/class="site-search"/)
  assert.match(forms,/<form><select/)
  assert.match(forms,/<button type="submit">/)
})

test('examples use responsive block markup and local sample entries, leaving the site untouched',()=>{
  const draft=starter()
  draft.pages[0].title='Private project title'
  draft.pages.at(-1)!.title='Restricted story'
  draft.templates=[{id:'private',title:'Private template',type:'template',slug:'single-post',enabled:true,children:[{id:'body',type:'paragraph',text:'Private template'}]}]
  draft.primaryMenu='staff'
  draft.menus=[{id:'staff',name:'Staff',items:[{id:'entry',text:'Restricted link',url:'/secret'}]}]
  const before=structuredClone(draft)
  const groups=Object.fromEntries(bookGroups.map(name=>[name,bookSamples(name,draft)]))
  assert.match(groups.Design,/grid-template-columns:repeat\(3,/)
  assert.match(groups.Design,/@container \(max-width:900px\)/)
  assert.match(groups.Design,/@container \(max-width:580px\)/)
  assert.match(groups.Media,/gallery-grid crop/)
  assert.match(groups.Media,/class="media-pair"/)
  assert.match(groups.Posts,/A garden enclosed/)
  assert.match(groups.Posts,/src="\/images\//)
  assert.doesNotMatch(Object.values(groups).join(''),/Restricted|Private|\/secret|https?:\/\/|<script|data-id=/)
  assert.deepEqual(draft,before)
})

test('the overview combines theme and unsaved swatches and safely labels site overrides',()=>{
  const site={theme:'Draft',packages:[{kind:'theme' as const,id:'Draft',title:'Draft',version:'1.0.0',styles:{palette:[
    {id:'a',name:'Original',value:'#123456'},{id:'b',name:'Inherited',value:'#aabbcc'}
  ]}}],styles:{palette:[{id:'a',name:'Coast & <bay>',value:'#445566'}]}}
  const html=colorSamples(site)
  assert.equal((html.match(/data-base=/g)||[]).length,3)
  assert.equal((html.match(/data-color="a"/g)||[]).length,1)
  assert.doesNotMatch(html,/Original|<bay>/)
  assert.match(html,/Coast &amp; &lt;bay&gt;/)
  assert.match(html,/Inherited/)
  assert.match(html,/var\(--swatch-a\)/)
  site.styles.palette=[]
  assert.match(bookSamples('Overview',site),/Original/)
  site.theme='Other'
  assert.doesNotMatch(colorSamples(site),/Inherited|Original/)
})
