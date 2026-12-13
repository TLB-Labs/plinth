import assert from 'node:assert/strict'
import test from 'node:test'
import PlinthCalculator from '../../plugins/official/PlinthCalculator.ts'
import {estimate,hundredths} from '../../plugins/official/calculator/estimate.ts'
import {blankStarter,block} from '../../public/blocks/model.ts'
import {renderPage} from '../../public/site/render.ts'
import {validatePluginBlock} from '../../public/extensions/extensions.ts'

function render(values:Record<string,string>,edit=false) {
  const site=blankStarter()
  site.plugins=['PlinthCalculator']
  site.pages[0].children=[block('plugin-PlinthCalculator',{values})]
  return renderPage(site,site.pages[0],{PlinthCalculator},edit)
}

test('an inserted calculator has valid defaults and renders a useful starting estimate without scripting',()=>{
  validatePluginBlock(PlinthCalculator.fields,PlinthCalculator.defaults)
  const html=render({})
  assert.match(html,/data-total>£150\.00/)
  assert.match(html,/Design consultation · 2 × £75\.00/)
  assert.match(html,/<fieldset disabled>/)
  assert.match(html,/Example using the starting values/)
  assert.doesNotMatch(html,/https?:\/\/|<form|<script/)
  const editor=render({mode:'materials'},true)
  assert.match(editor,/Packs needed<\/dt><dd>10/)
  assert.match(editor,/data-total>£480\.00/)
  assert.doesNotMatch(editor,/Design consultation|Optional extras|data-plinth-mount/)
})

test('service quotes multiply units, add selected extras and the fixed fee once, then round tax once',()=>{
  const html=render({currency:'USD',quantity:'3',fee:'5',tax:'7.5',
    services:JSON.stringify([{name:'Design',price:'12.10'}]),
    extras:JSON.stringify([{name:'Print',price:'1.30',selected:'true'},{name:'Rush',price:'10',selected:'false'}])})
  assert.match(html,/Subtotal<\/dt><dd>\$42\.60/)
  assert.match(html,/Tax \(7\.5%\)<\/dt><dd>\$3\.20/)
  assert.match(html,/data-total>\$45\.80/)
})

test('area with waste rounds up to whole packs only after applying the allowance',()=>{
  const calculate=(area:string,coverage:string,waste:string)=>estimate({
    choice:{name:'Tile',cost:1250},extras:[],amount:hundredths(area),fee:0,tax:0,
    material:{unit:'ft²',coverage:hundredths(coverage),waste:hundredths(waste)}
  },String)
  assert.equal(calculate('0.30','0.10','0')?.total,'3750')
  assert.equal(calculate('20.00','2.20','10')?.total,'12500')
  assert.equal(calculate('20.01','2.20','10')?.total,'13750')
  assert.equal(calculate('0.01','0.01','0.01')?.total,'2500')
  for(const bad of ['0','-1','NaN','0.001','1e6','']) assert.equal(calculate('20',bad,'10'),undefined)
  assert.equal(calculate('1','1','101'),undefined)
})

test('bad configuration gives editor guidance and cannot produce a misleading visitor result',()=>{
  const invalid:Record<string,string>[]=[{services:'[]'},{materials:'[',mode:'materials'},{tax:'-5'},{quantity:'0'},{extras:'null'},{fee:'1.007'}]
  for(const values of invalid) {
    assert.match(render(values),/estimate is currently unavailable/)
    assert.doesNotMatch(render(values,true),/estimate is currently unavailable|data-total>/)
  }
  const html=render({title:'Estimate <script>',panel:'blue;background:url(bad)',note:'<img src=x>',
    services:JSON.stringify([{name:'"><script>',price:'1'}])})
  assert.match(html,/Estimate &lt;script&gt;/)
  assert.doesNotMatch(html,/<script>|<img src=x>|url\(bad\)/)
})
