import test from 'node:test'
import assert from 'node:assert/strict'
import {starter,block} from '../../public/blocks/model.ts'
import {newLayout} from '../../public/design/layouts.ts'
import {setAdminLanguage} from '../../public/admin/admin-i18n.ts'
import {templateChoices,tr} from '../../public/design/template-i18n.ts'
import {templateRows,matchesTemplate} from '../../public/design/template-screen.ts'
import {previewRenderer} from '../../public/design/template-preview.ts'

test('saved designs show actual assignments and repeatable choices remain available',()=>{
  const site=starter()
  const home=newLayout(site,'front-page','Home')
  const custom=newLayout(site,'custom','Sketchbook')
  const card=newLayout(site,'query-card','Story')
  site.templates=[home,custom,card]
  site.pages[1].layoutId=site.pages[2].layoutId=custom.id
  site.pages[1].trashedAt='2025-01-01'
  const rows=templateRows(site)
  assert.equal(rows[0].detail,'Front page · 1 entry')
  assert.equal(rows[1].example,site.pages[2].id)
  assert.equal(rows[1].detail,'Individual entries · 1 entry')
  assert.equal(rows.filter(row=>row.slug==='front-page').length,1)
  for(const slug of ['query-card','custom']) assert.equal(rows.filter(row=>row.slug===slug).length,2)
  custom.enabled=false
  assert.equal(templateRows(site)[1].detail,'Individual entries · 0 entries')
})

test('search combines localized scope, title and status and finds incomplete designs',()=>{
  const site=starter()
  const archive=newLayout(site,'archive','Café Journal')
  const single=newLayout(site,'single-page','Studio')
  archive.enabled=false
  archive.children[1].children!.find(b=>b.type==='query-results')!.hidden=true
  single.children.push(block('post-content'))
  site.templates=[archive,single]
  const rows=templateRows(site)
  assert.equal(matchesTemplate(rows[0],'ARCHIVES cafe','inactive'),true)
  assert.equal(matchesTemplate(rows[0],'journal','active'),false)
  assert.equal(matchesTemplate(rows[1],'studio','saved'),true)
  assert.equal(matchesTemplate(rows[1],'studio','available'),false)
  assert.deepEqual(rows.filter(row=>matchesTemplate(row,'','issues')).map(row=>row.title),['Café Journal','Studio'])
  assert.match(rows[0].issue!,/Query results/)
  assert.match(rows[1].issue!,/Entry content/)
  assert.ok(rows.slice(2).every(row=>matchesTemplate(row,'','available')))
})

test('thumbnails render real draft designs, sample assignments and global styles without changing the draft',()=>{
  const site=starter()
  const design=newLayout(site,'custom','Work')
  site.templates=[design]
  site.pages[1].layoutId=design.id
  site.styles={paper:'#efe7e2',elements:{heading:{weight:800}}}
  const before=structuredClone(site)
  const render=previewRenderer({site,themes:{Forma:'.site{--ink:#142536}'}})
  const rows=templateRows(site)
  const first=render(rows[0])
  assert.ok(first)
  const {head,body}=first
  assert.match(head,/--ink:#142536/)
  assert.match(head,/--paper:#efe7e2/)
  assert.match(head,/font-weight:800/)
  assert.match(head,/default-src 'none'/)
  assert.match(head,/img-src 'self'/)
  assert.match(body,/Woodland Retreat/)
  assert.doesNotMatch(body,/Spaces that|data-id=/)
  for(const row of rows) {
    const snapshot=render(row)
    assert.ok(snapshot)
    const {head,body}=snapshot
    assert.match(body,/<main class="site"/)
    assert.doesNotMatch(head+body,/<script|<iframe|<object|<embed|src="https?:/)
  }
  const card=render(rows.find(row=>row.slug==='query-card')!)
  assert.ok(card)
  assert.match(card.body,/Designing for light/)
  const quote=render(rows.find(row=>row.slug==='format-quote')!)
  assert.ok(quote)
  assert.match(quote.body,/Entry content/)
  assert.deepEqual(site,before)
})

test('templates with missing content remain editable and untrusted HTML cannot create active thumbnails',()=>{
  const site=starter()
  const design=newLayout(site,'single-post','Article')
  design.children=[]
  site.templates=[design]
  const row=templateRows(site)[0]
  const render=previewRenderer({site,themes:{Forma:'</style><script>oops()</script>'}})
  assert.match(row.issue!,/Entry content/)
  assert.equal(render(row),'')
  design.children.push(block('custom-html',{html:'<script>test()</script><p>Stay</p><img src="https://example.invalid/pixel"><iframe src="/"></iframe>'}))
  design.children.push(block('embed',{source:'https://www.youtube.com/watch?v=V8-lk7Tv5gY'}))
  const snapshot=render(row)
  assert.ok(snapshot)
  const {head,body}=snapshot
  assert.match(body,/Stay/)
  assert.doesNotMatch(head+body,/<script|<iframe|<img|<object|src="https?:/)
})

test('localized locations preserve authored type names, taxonomy names and template titles',t=>{
  t.after(()=>setAdminLanguage('en'))
  const site=starter()
  site.types=[{name:'Pages',slug:'portfolio'}]
  site.taxonomies=[{name:'Activité',singular:'Sport',slug:'sport',hierarchical:false,types:['post'],terms:[]}]
  site.templates=[newLayout(site,'archive','All archives')]
  const descriptions=templateChoices(site).map(row=>row[2])
  for(const [locale,view] of [['fr','Vue en grille'],['es','Vista de cuadrícula'],['de','Rasteransicht']]) {
    setAdminLanguage(locale)
    const names=new Map(templateChoices(site).map(([slug,label])=>[slug,label]))
    assert.ok(templateChoices(site).every((row,i)=>row[2]!==descriptions[i]))
    assert.equal(tr('Grid view'),view)
    assert.notEqual(names.get('archive'),'All archives')
    assert.equal(names.get('single-portfolio'),'Pages')
    assert.match(names.get('taxonomy-sport')!,/Activité/)
    assert.match(names.get('type-portfolio')!,/Pages/)
    assert.equal(templateRows(site)[0].title,'All archives')
    assert.ok(![...names.values()].some(value=>value.includes('undefined')))
  }
})
