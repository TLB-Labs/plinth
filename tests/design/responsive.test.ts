import test from 'node:test'
import assert from 'node:assert/strict'
import {block,section,starter} from '../../public/blocks/model.ts'
import {renderPage} from '../../public/site/render.ts'
import {canvasSize,deviceHidden,deviceStyle,resizeValue,viewportSize} from '../../public/design/responsive.ts'
import {copyStyles,pasteStyles} from '../../public/editor/builder-tools.ts'
import {setInspectorValue} from '../../public/editor/inspector.ts'
import {newLayout} from '../../public/design/layouts.ts'
import {validate} from '../../server/content/content-store.ts'

test('Fit preserves the selected layout width and explicit zoom changes only the scale',()=>{
  assert.deepEqual(canvasSize(1280,'Desktop',0),{width:1280,scale:1})
  assert.deepEqual(canvasSize(720,'Desktop',0),{width:1000,scale:.72})
  assert.deepEqual(canvasSize(384,'Tablet',0),{width:768,scale:.5})
  assert.deepEqual(canvasSize(1100,'Mobile',0),{width:390,scale:1})
  assert.deepEqual(canvasSize(320,'Tablet',125),{width:768,scale:1.25})
})

test('custom canvas width uses the same breakpoints as the public container queries',()=>{
  for(const [raw,width,device] of [[-20,280,'Mobile'],[580,580,'Mobile'],[581,581,'Tablet'],[899.7,900,'Tablet'],
    [901,901,'Desktop'],[4000,2560,'Desktop']] as const) assert.deepEqual(viewportSize(raw),{width,device})
  assert.deepEqual(canvasSize(510,'Desktop',0,1020),{width:1020,scale:.5})
  assert.deepEqual(canvasSize(880,'Tablet',90,600),{width:600,scale:.9})
})

test('drag snapping supports precise and coarse adjustments with inspector limits',()=>{
  assert.equal(resizeValue('width',32),33)
  assert.equal(resizeValue('width',32,false,true),32)
  assert.equal(resizeValue('width',49),50)
  assert.equal(resizeValue('width',68,true),70)
  assert.equal(resizeValue('width',-10),1)
  assert.equal(resizeValue('width',104),100)
  assert.equal(resizeValue('minHeight',373),372)
  assert.equal(resizeValue('minHeight',373,true),368)
  assert.equal(resizeValue('minHeight',373,true,true),373)
  assert.equal(resizeValue('minHeight',3000),2000)
})

test('device styles cascade without changing content or carrying visibility to another device',()=>{
  const item=block('heading',{text:'Work',tracking:-1,size:60,hideDesktop:true,
    tablet:{size:45,tracking:0,hidden:true,text:'Ignored'},mobile:{size:32}})
  const mobile=deviceStyle(item,'Mobile')
  assert.equal(mobile.text,'Work')
  assert.equal(mobile.size,32)
  assert.equal(mobile.tracking,0)
  assert.equal(deviceStyle(item,'Tablet').size,45)
  assert.equal(deviceStyle(item,'Desktop').tracking,-1)
  assert.equal(deviceHidden(item,'Desktop'),true)
  assert.equal(deviceHidden(item,'Tablet'),true)
  assert.equal(deviceHidden(item,'Mobile'),false)
  item.hidden=true
  assert.equal(deviceHidden(item,'Mobile'),true)
})

test('public and canvas rules agree on breakpoints, visibility and spacing',()=>{
  const site=starter(), page=site.pages[0]
  const item=section('Feature',[block('heading',{text:'Studio',margin:[1,2,3,4]})],{
    margin:[8,-5,7,3],maxWidth:900,contentWidth:700,selfAlign:'center',hideDesktop:true,
    tablet:{borderWidth:[1,2,3,4],borderStyle:'dashed',borderColor:'#112233',shadow:'medium',hidden:true,tracking:-1},
    mobile:{tracking:0,shadow:'none',contentWidth:0,padding:[0,8,0,8]}
  })
  page.children=[item]
  const html=renderPage(site,page,{})
  assert.equal(renderPage(site,page,{},true).split('<style>')[1],html.split('<style>')[1])
  assert.match(html,/margin-block:0.8cqw 0.7cqw;--manual-left:0.3cqw;--manual-right:-0.5cqw/)
  assert.match(html,/margin:0.1cqw 0.2cqw 0.3cqw 0.4cqw/)
  assert.match(html,/--box-max:900px;.*--inset:max\(0px,.*700px.*--position-start:auto;--position-end:auto/)
  const [desktop,tablet,visibility,mobile]=html.split('@container ').slice(1)
  assert.match(desktop,/^\(width > 900px\).*display:none!important/)
  assert.match(tablet,/^\(max-width:900px\).*letter-spacing:-1px!important.*border-width:1px 2px 3px 4px!important.*border-style:dashed!important.*border-color:#112233!important/)
  assert.doesNotMatch(tablet,/display:none/)
  assert.match(visibility,/^\(580px < width <= 900px\).*display:none!important/)
  assert.match(mobile,/^\(max-width:580px\).*padding:0px max\(8px,var\(--inset\)\).*--inset:0px!important.*letter-spacing:0px!important.*box-shadow:none!important/)
  assert.doesNotMatch(mobile,/display:none/)
  item.hidden=true
  assert.doesNotMatch(renderPage(site,page,{}),/Studio|@container/)
})

test('responsive rule values cannot introduce arbitrary CSS or HTML',()=>{
  const site=starter(), page=site.pages[0]
  const attack='0;position:fixed}</style><script>attack()</script>'
  const styles={margin:[attack,0,0,0],borderWidth:[0,0,attack,0],tracking:attack,borderStyle:attack,
    borderColor:attack,selfAlign:attack,contentWidth:attack,shadow:'__proto__'}
  const item=block('heading',{id:attack,text:'Hello'})
  Object.assign(item,styles,{tablet:styles,mobile:styles})
  page.children=[item]
  const html=renderPage(site,page,{})
  assert.doesNotMatch(html,/position:fixed|<script>|\[object Object\]/)
  assert.equal(html.match(/<\/style>/g)?.length,1)
})

test('copy styles carries tablet and mobile appearance while preserving destination visibility',()=>{
  const source=section('One',[],{hideDesktop:true,borderStyle:'solid',tablet:{hidden:true,margin:[1,2,3,4]},
    mobile:{contentWidth:330,shadow:'soft'}})
  const target=section('Two',[],{mobile:{hidden:true}})
  pasteStyles(target,copyStyles(source))
  assert.equal(target.hideDesktop,undefined)
  assert.equal(target.borderStyle,'solid')
  assert.deepEqual(target.tablet,{margin:[1,2,3,4]})
  assert.deepEqual(target.mobile,{contentWidth:330,shadow:'soft',hidden:true})
  target.tablet.margin[0]=90
  assert.equal(source.tablet.margin[0],1)
})

test('sticky sections inherit the switch and offset independently, including explicit off and zero',()=>{
  const site=starter(),page=site.pages[0],header=page.children[0]
  const preview=()=>renderPage(site,page,{})
  assert.doesNotMatch(preview(),/position:sticky/)
  setInspectorValue(header,'stickToTop',true)
  setInspectorValue(header,'stickyOffset',48)
  header.tablet={stickyOffset:16}
  header.mobile={stickToTop:false}
  assert.equal(deviceStyle(header,'Tablet').stickToTop,true)
  assert.equal(deviceStyle(header,'Mobile').stickyOffset,16)
  assert.equal(deviceStyle(header,'Mobile').stickToTop,false)
  assert.doesNotMatch(renderPage(site,page,{},true),/position:sticky/)
  const html=preview()
  assert.match(html,/@container \(width > 900px\)\{[^}]*position:sticky;top:48px;z-index:10/)
  assert.match(html,/@container \(580px < width <= 900px\)\{[^}]*position:sticky;top:16px;z-index:10/)
  assert.equal(html.match(/position:sticky/g)?.length,2)
  setInspectorValue(header.mobile,'stickToTop',true)
  setInspectorValue(header.mobile,'stickyOffset',0)
  assert.match(preview(),/@container \(max-width:580px\)\{[^}]*position:sticky;top:0px/)
  setInspectorValue(header.mobile,'stickyOffset',null)
  assert.match(preview(),/@container \(max-width:580px\)\{[^}]*position:sticky;top:16px/)
  const target=section('Navigation',[])
  pasteStyles(target,copyStyles(header))
  assert.equal(target.stickToTop,true)
  assert.equal(target.stickyOffset,48)
  assert.deepEqual(target.tablet,{stickyOffset:16})
  assert.deepEqual(target.mobile,{stickToTop:true})
})

test('a mobile-only sticky section can move between roots, nested groups, templates and query cards',()=>{
  const site=starter(),page=site.pages[0]
  const header=section('Menu',[block('link',{url:'/contact',text:'Contact'})],{layoutMode:'row',mobile:{stickToTop:true}})
  page.children=[section('Group',[header]),block('paragraph',{text:'Body',stickToTop:true})]
  assert.doesNotMatch(renderPage(site,page,{}),/position:sticky/)
  page.children=[header]
  const html=renderPage(site,page,{})
  assert.match(html,/@container \(max-width:580px\)\{[^}]*position:sticky;top:0px/)
  assert.equal(html.match(/position:sticky/g)?.length,1)
  const layout=newLayout(site,'front-page','Home')
  page.children=[block('paragraph',{text:'Article'})]
  layout.children=[header,block('post-content')]
  assert.match(renderPage(site,layout,{}),/position:sticky/)
  layout.slug='query-card'
  layout.children=[header]
  assert.doesNotMatch(renderPage(site,layout,{}),/position:sticky/)
  assert.doesNotMatch(renderPage(site,page,{},false,{template:layout,card:true}),/position:sticky/)
})

test('sticky settings reject unsafe or out-of-range values at every breakpoint',()=>{
  const extensions={themes:{Forma:''},plugins:{Quote:{}}}
  const site=starter()
  const header=site.pages[0].children[0]
  header.tablet={}
  header.mobile={}
  for(const layer of [header,header.tablet,header.mobile]) {
    Object.assign(layer,{stickToTop:true,stickyOffset:500})
    validate(site,extensions)
    for(const stickyOffset of [-1,501,Infinity,'8;position:fixed}</style><script>']) {
      Object.assign(layer,{stickyOffset})
      assert.throws(()=>validate(site,extensions),/Invalid sticky offset/)
      assert.doesNotMatch(renderPage(site,site.pages[0],{}),/position:fixed|<script>|top:-1px|top:501px|Infinity/)
    }
    Object.assign(layer,{stickToTop:'true',stickyOffset:0})
    assert.throws(()=>validate(site,extensions),/Invalid sticky position/)
    layer.stickToTop=false
  }
})
