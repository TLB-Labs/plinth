import type {Block} from '../../types/blocks.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {validate} from '../../server/content/content-store.ts'
import {block,elements,section,starter} from '../../public/blocks/model.ts'
import {renderPage} from '../../public/site/render.ts'
import {deviceStyle,gridCellWidth} from '../../public/design/responsive.ts'
import {fitGridSpan,gridColumns,gridTracks,isGrid,presetStyle} from '../../public/blocks/grid.ts'
import {copyStyles,pasteStyles} from '../../public/editor/builder-tools.ts'

const extensions={plugins:{Quote:{}},themes:{Forma:''}}
const make=(key:string)=>elements[key][2]()
const render=(item:Block,edit=false)=>renderPage({name:'',theme:'',pages:[],plugins:[]},{title:'',children:[item]}, {},edit)

test('the starter keeps its legacy flex columns and new presets create independent sections',()=>{
  const site=starter()
  const original=renderPage(site,site.pages[0],{})
  assert.match(original,/class="node section row grid"/)
  assert.doesNotMatch(original,/has-layout|--flow-display|grid-template-columns/)
  const presets=['group','stack','row','grid','columns'].map(make)
  assert.deepEqual(presets.map(b=>b.layoutMode),['stack','stack','row','grid','grid'])
  assert.ok(presets.every(b=>b.type==='section' && b.children))
  assert.equal(presets[2].wrap,true)
  site.pages[0].children=presets
  validate(site,extensions)
  const another=make('grid')
  assert.notEqual(another.children![0].id,presets[3].children![0].id)
  assert.notEqual(another.mobile,presets[3].mobile)
})

test('track presets use fixed fractions and exclude arbitrary CSS',()=>{
  assert.deepEqual(presetStyle('2-1'),{gridColumns:2,gridPattern:'2-1'})
  assert.deepEqual(presetStyle('4'),{gridColumns:4,gridPattern:'equal'})
  assert.equal(gridTracks(3,'1-2-1'),'minmax(0,1fr) minmax(0,2fr) minmax(0,1fr)')
  assert.equal(gridTracks(2,'1-2-1'),'repeat(2,minmax(0,1fr))')
  assert.equal(gridTracks(12,'auto);position:fixed'),'repeat(12,minmax(0,1fr))')
  assert.equal(gridTracks('100%;display:none','equal'),'')
  const attack='0;position:fixed}</style><script>attack()</script>'
  const bad=section('A',[])
  Object.assign(bad,{layoutMode:attack,gridColumns:attack,mobile:{gridSpan:attack,gridRowSpan:attack,gridPattern:attack}})
  const html=render(bad)
  assert.doesNotMatch(html,/position:fixed|<script>/)
})

test('column spans are fitted to each parent without overwriting a nested grid or the saved spans',()=>{
  const parent=make('grid')
  const nested=section('Child',[],{layoutMode:'grid',gridSpan:4,gridColumns:6,gridRowSpan:2,mobile:{gap:9}})
  parent.children=[nested]
  const saved=structuredClone(parent)
  const result=fitGridSpan(nested,parent)
  assert.equal(result.gridSpan,3)
  assert.equal(result.tablet!.gridSpan,2)
  assert.deepEqual(result.mobile,{gap:9,gridSpan:1})
  assert.equal(result.gridColumns,6)
  const html=render(parent)
  assert.match(html,/grid-template-columns:repeat\(6,minmax\(0,1fr\)\);grid-column:span 3;grid-row:span 2/)
  assert.match(html,/@container \(max-width:900px\).*grid-column:span 2!important/)
  assert.match(html,/@container \(max-width:580px\).*grid-column:span 1!important/)
  assert.equal(html.split('<style>')[1],render(parent,true).split('<style>')[1])
  assert.deepEqual(parent,saved)
})

test('desktop, tablet and mobile switches retain their individual layout and wrapping choices',()=>{
  const row=make('row')
  row.tablet={layoutMode:'grid',gridColumns:2,gridPattern:'2-1',gap:15,rowGap:8}
  row.mobile={layoutMode:'stack',wrap:false}
  assert.equal(isGrid(row),false)
  assert.equal(isGrid(row,'Tablet'),true)
  assert.equal(isGrid(row,'Mobile'),false)
  const html=render(row)
  assert.match(html,/--flow-display:flex;flex-direction:row;flex-wrap:var\(--flow-wrap\);--flow-wrap:wrap/)
  assert.match(html,/@container \(max-width:900px\).*--flow-display:grid!important.*grid-template-columns:minmax\(0,2fr\) minmax\(0,1fr\)!important.*row-gap:8px!important/)
  assert.match(html,/@container \(max-width:580px\).*flex-direction:column!important;flex-wrap:nowrap!important/)
  const target=make('group')
  pasteStyles(target,copyStyles(row))
  assert.deepEqual(target.tablet,row.tablet)
  assert.equal(target.mobile!.wrap,false)
  assert.equal(target.children!.length,0)
  assert.equal(deviceStyle({...row,mobile:{gridColumns:2}},'Mobile').gridPattern,'equal')
  assert.deepEqual(['Desktop','Tablet','Mobile'].map(device=>gridColumns({},device)),[3,2,1])
})

test('a wider mobile override can restore spans after a tablet limit',()=>{
  const parent=section('A',[],{layoutMode:'grid',gridColumns:4,tablet:{gridColumns:1},mobile:{gridColumns:3}})
  const item=block('heading',{text:'Feature',gridSpan:3})
  const result=fitGridSpan(item,parent)
  assert.equal(result.gridSpan,3)
  assert.equal(result.tablet!.gridSpan,1)
  assert.equal(result.mobile!.gridSpan,3)
  assert.equal(item.tablet,undefined)
})

test('direct resizing measures the occupied grid cell at either edge and includes spanned gaps',()=>{
  const tracks=[200,400,200]
  assert.equal(gridCellWidth(tracks,20,1,0,0),200)
  assert.equal(gridCellWidth(tracks,20,1,420,.5),400)
  assert.equal(gridCellWidth(tracks,20,1,840,1),200)
  assert.equal(gridCellWidth(tracks,20,2,0,0),620)
  assert.equal(gridCellWidth(tracks,20,3,420,.5),840)
})

test('all levels reject malformed grid settings',()=>{
  for (const level of ['desktop','tablet','mobile']) {
    for (const invalid of [{layoutMode:'inline'},{gridColumns:0},{gridPattern:'3-1'},{gridSpan:13},{gridRowSpan:1.5},{wrap:'yes'},{rowGap:-1}]) {
      const site=starter()
      Object.assign(site.pages[0].children[0],level==='desktop'?invalid:{[level]:invalid})
      assert.throws(()=>validate(site,extensions),{status:400})
    }
  }
})
