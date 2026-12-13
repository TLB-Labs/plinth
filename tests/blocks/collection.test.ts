import assert from 'node:assert/strict'
import test from 'node:test'
import {block,newPage,starter} from '../../public/blocks/model.ts'
import {validLoop} from '../../public/blocks/loop.ts'
import {renderPage} from '../../public/site/render.ts'

test('only rendered public rows contribute titles, dates, terms and their parents to a collection',()=>{
  const site=starter()
  site.settings={language:'fr'}
  site.taxonomies=[{slug:'region',name:'Région',singular:'Région',types:['post'],hierarchical:true,terms:[
    {slug:'france',name:'France'},{slug:'paris',name:'Paris & alentours',parent:'france'},
    {slug:'london',name:'London'}
  ]}]
  const home=site.pages[0]
  home.children=[block('posts',{visitorFilter:'region',sort:'title',offset:1,limit:1})]
  const post=(title:string,key:string)=>({...newPage(title,key,[],'post'),terms:{region:[key]}})
  site.pages.push(post('A skipped entry','london'),post('B "Paris" <guide>','paris'),
    {...post('B private','london'),visibility:'private'})
  const render=()=>renderPage(site,home,{})
  const out=render()
  assert.match(out,/Rechercher dans les titres/)
  assert.match(out,/<option value="france">France<\/option>/)
  assert.match(out,/<option value="paris">Paris &amp; alentours<\/option>/)
  assert.match(out,/1 résultat/)
  assert.doesNotMatch(out,/private|London|A skipped entry|Designing for light|<guide>/)
  assert.match(out,/data-collection="[^"]+&quot;paris&quot;,&quot;france&quot;/)
  home.children[0].pager='tabs'
  assert.doesNotMatch(render(),/data-collection|collection-tools/)
  assert.equal(validLoop(block('posts',{visitorFilter:'<unknown>'})),false)
  assert.equal(validLoop(block('query-results',{visitorFilter:'search'})),false)
  assert.ok(validLoop(block('posts',{visitorFilter:'region'})))
})
