import assert from 'node:assert/strict'
import test from 'node:test'
import PlinthCharts from '../../plugins/official/PlinthCharts.ts'
import {blankStarter,block} from '../../public/blocks/model.ts'
import {indexPublication} from '../../public/site/content.ts'
import {renderPage} from '../../public/site/render.ts'
import type {Entry} from '../../types/content.ts'

function render(values:Record<string,string>,entries:Entry[]=[]) {
  const site=blankStarter()
  site.plugins=['PlinthCharts']
  site.pages[0].children=[block('plugin-PlinthCharts',{values})]
  site.pages.push(...entries)
  indexPublication(site)
  return renderPage(site,site.pages[0],{PlinthCharts})
}
const points=JSON.stringify([
  {label:'East',value:'-4.5',second:'3'},{label:'West',value:'0',second:'0'},{label:'South',value:'4.5',second:'-2'}
])

test('bars cross the zero baseline correctly and lines retain both signed series and an accessible table',()=>{
  const chart={points,unit:'kg',series:'Current',comparison:'Prior',title:'Change by area'}
  const bars=render(chart)
  assert.match(bars,/aria-label="East · Current -4.5 kg · Prior 3 kg"/)
  assert.match(bars,/aria-label="West · Current 0 kg · Prior 0 kg"/)
  assert.match(bars,/scope="row">South<\/th><td>4.5 kg<\/td><td>-2 kg<\/td>/)
  const baseline=Number(bars.match(/<path d="M60 ([\d.]+)H\d+" stroke="currentColor" opacity=".6"/)?.[1])
  const rects=[...bars.matchAll(/<rect x="[^"]+" width="[^"]+" y="([\d.]+)" height="([\d.]+)"/g)]
  assert.equal(rects.length,6)
  assert.equal(+rects[0][1],baseline)
  assert.ok(+rects[0][2]>0)
  assert.equal(+rects[4][1]+ +rects[4][2],baseline)
  const line=render({...chart,kind:'line'})
  assert.equal(line.match(/<polyline/g)?.length,2)
  assert.equal(line.match(/<circle/g)?.length,6)
  for(const value of ['0','-2','.000001','9007199254740991']) {
    const single=render({kind:'line',points:JSON.stringify([{label:'Only',value,second:'0'}])})
    assert.match(single,/<circle/)
    assert.doesNotMatch(single,/NaN|Infinity|undefined/)
  }
})

test('circular charts use one non-negative series and keep the table when shares are undefined',()=>{
  const data=[{label:'Open',value:'3',second:'-1'},{label:'Closed',value:'1',second:'-1'}]
  for(const kind of ['donut','pie']) {
    const chart=render({kind,points:JSON.stringify(data),comparison:'Prior'})
    assert.match(chart,/stroke-dasharray="75 100"/)
    assert.match(chart,/stroke-dashoffset="-75"/)
    assert.match(chart,/75%/)
    assert.doesNotMatch(chart,/Prior|NaN|Infinity/)
    for(const invalid of [points,JSON.stringify([{...data[0],value:'0'}])]) {
      const html=render({kind,points:invalid})
      assert.match(html,/non-negative values/)
      assert.match(html,/<table/)
      assert.doesNotMatch(html,/<svg/)
    }
  }
})

test('entry charts skip hidden and non-numeric data before limiting rows and respect custom field privacy',()=>{
  function entry(title:string,value:string,extra:Partial<Entry>={}):Entry {
    return {id:title,title,slug:title,type:'post',categories:['news'],children:[],fields:{value,previous:'1',_private:'99'},...extra}
  }
  const rows=[entry('A','12kg'),entry('B','7',{draft:true}),entry('C','7',{visibility:'password'}),
    entry('D','7',{visibility:'private'}),entry('E','7',{publishAt:'2999-01-01'}),entry('F','7',{trashedAt:'2025-01-01'}),
    entry('G','7',{categories:['art']}),entry('H','-2.75'),entry('I','0'),entry('J','2')]
  const settings={source:'entries',category:'news',comparison:'Prior',sort:'title',limit:'2'}
  const html=render(settings,rows)
  assert.match(html,/scope="row">H<\/th><td>-2.75<\/td><td>1<\/td>/)
  assert.match(html,/scope="row">I<\/th><td>0<\/td>/)
  assert.doesNotMatch(html,/scope="row">[A-GJ]</)
  for(const field of ['_private','prototype','toString','missing','fields.value'])
    assert.match(render({...settings,field},rows),/No chart data available/)
})

test('escaped labels and validated colors keep authored content out of SVG and CSS',()=>{
  const label='</text><script>alert(1)</script>'
  const html=render({title:label,unit:label,series:label,color:'red" onload="alert(1)',secondColor:'url(https://example.org)',
    points:JSON.stringify([{label,value:'1',second:'0'}])})
  assert.match(html,/&lt;script&gt;/)
  assert.doesNotMatch(html,/<script|onload=|example.org/)
  for(const points of ['[]','[','[{"label":"A","value":"1px","second":"0"}]']) {
    const empty=render({points})
    assert.match(empty,/No chart data available/)
    assert.doesNotMatch(empty,/<svg|NaN|Infinity/)
  }
})
