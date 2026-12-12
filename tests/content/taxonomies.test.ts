import type {Site,Taxonomy} from '../../types/content.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {validate} from '../../server/content/content-store.ts'
import {compilePublication} from '../../server/content/publication.ts'
import {starter,block,copy} from '../../public/blocks/model.ts'
import {newLayout} from '../../public/design/layouts.ts'
import {queryPosts} from '../../public/site/content.ts'
import {renameTerm,validTaxonomySlug} from '../../public/content/taxonomies.ts'
import Quote from '../../plugins/Quote.ts'

const options={themes:{Forma:''},plugins:{Quote},accounts:{byId:()=>({name:'Studio'})},origin:'https://plinth.test'}
const fixture=()=>{
  const site=starter()
  site.types=[{slug:'project',name:'Projects',singular:'Project'}]
  site.taxonomies=[{slug:'place',name:'Places',singular:'Place',hierarchical:true,types:['post','project'],
    terms:[{slug:'italy',name:'Italy'},{slug:'tuscany',name:'Tuscany',parent:'italy'},{slug:'florence',name:'Florence',parent:'tuscany'}]}]
  const post=site.pages.at(-1)!
  post.terms={place:['florence','tuscany']}
  post.children.push(block('entry-terms',{taxonomy:'place',showCounts:true}))
  site.pages.push({...copy(post),slug:'library',type:'project',title:'A public library',terms:{place:['florence']}})
  site.pages.push({...copy(post),slug:'confidential',title:'Secret project',visibility:'private'})
  site.pages[0].children.push(block('tag-cloud',{taxonomy:'place',showCounts:true}))
  return site
}

test('hierarchical term archives include multiple types and exclude private content consistently',()=>{
  const site=fixture()
  const design=newLayout(site,'taxonomy-place','City guide')
  design.children.push(block('paragraph',{text:'Explore by place'}))
  site.templates=[design]
  validate(site,options)
  const live=compilePublication(site,options)
  const html=(path:string)=>live.files.get(path)!.content.toString()
  for(const term of ['italy','tuscany','florence']) {
    const text=html('/taxonomy/place/'+term)
    assert.match(text,/Explore by place/)
    assert.match(text,/A public library/)
    assert.match(text,/Designing for light/)
    assert.doesNotMatch(text,/Secret project/)
  }
  assert.doesNotMatch(html('/archive'),/Explore by place/)
  assert.match(html('/'),/Italy <span>\(2\)<\/span>/)
  assert.match(html('/designing-for-light'),/href="\/taxonomy\/place\/florence"/)
  assert.deepEqual(queryPosts(live.site,{taxonomy:'place',term:'italy',postType:'project'}).map(p=>p.slug),['library'])
  assert.equal(queryPosts(live.site,{taxonomy:'place',term:'italy'}).length,1)
  assert.equal(live.matches('Florence').length,2)
})

test('renaming a term updates assignments, parent references and query filters throughout the design',()=>{
  const site=fixture()
  site.pages[0].children.push(block('posts',{taxonomy:'place',term:'tuscany'}))
  site.taxonomies![0].terms[1].slug='toscana'
  renameTerm(site,'place','tuscany','toscana')
  validate(site,options)
  assert.equal(site.taxonomies![0].terms[2].parent,'toscana')
  assert.equal(site.pages[0].children.at(-1)!.term,'toscana')
  assert.deepEqual(site.pages[4].terms!.place,['florence','toscana'])
  assert.equal(queryPosts(site,site.pages[0].children.at(-1)!).length,1)
})

test('taxonomy identifiers, content type attachments, parent cycles and term assignments are validated',()=>{
  for(const key of ['prototype','constructor','__proto__','tags','categories','a/b','admin']) assert.ok(!validTaxonomySlug(key))
  assert.ok(validTaxonomySlug('場所'))
  const changes:((taxonomy:Taxonomy,site:Site)=>unknown)[]=[
    t=>t.terms[0].parent='florence',t=>t.hierarchical=false,t=>t.types=['book'],t=>t.types=['post'],
    t=>t.terms.pop(),t=>t.terms.push(t.terms[0]),t=>t.slug='constructor',
    (_,site)=>site.pages[0].terms={place:['florence']},
    (_,site)=>site.pages[4].terms!.place.push('florence')
  ]
  for(const change of changes) {
    const site=fixture()
    change(site.taxonomies![0],site)
    assert.throws(()=>validate(site,options),{status:400})
  }
})
