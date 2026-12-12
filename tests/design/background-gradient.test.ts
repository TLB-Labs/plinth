import test from 'node:test'
import assert from 'node:assert/strict'
import {block,starter} from '../../public/blocks/model.ts'
import {backgroundEffects,backgroundGradient,textEffects} from '../../public/design/design.ts'
import {deviceStyle} from '../../public/design/responsive.ts'
import {copyStyles,pasteStyles} from '../../public/editor/builder-tools.ts'
import {renderPage} from '../../public/site/render.ts'
import {validate} from '../../server/content/content-store.ts'

const extensions={themes:{Forma:''},plugins:{Quote:{}},accounts:{byId:()=>({name:'Local'})}}
const fill={bgFill:'linear',bgStart:'#445566',bgStartRef:'ocean',bgEnd:'#fffbea',bgAngle:15}

test('backgrounds keep named colors, direct device overrides and solid fill independent',()=>{
  const button=block('button',{...fill,bg:'#112233',tablet:{bgStart:'#ddeeff',bgOpacity:30},mobile:{bgFill:'solid'}})
  const target=block('button',{text:'Read more'})
  pasteStyles(target,copyStyles(button))
  assert.equal(target.text,'Read more')
  assert.equal(target.bg,'#112233')
  assert.equal(backgroundGradient(target),'linear-gradient(15deg,var(--swatch-ocean,#445566),#fffbea)')
  const tablet=deviceStyle(target,'Tablet')
  assert.equal(tablet.bgStartRef,undefined)
  assert.equal(backgroundGradient(tablet),'linear-gradient(15deg,color-mix(in srgb,#ddeeff 30%,transparent),color-mix(in srgb,#fffbea 30%,transparent))')
  assert.deepEqual(backgroundEffects(target.mobile!,deviceStyle(target,'Mobile')),['background-image:none'])
  delete target.mobile!.bgFill
  assert.equal(backgroundGradient(deviceStyle(target,'Mobile')),backgroundGradient(tablet))
  assert.deepEqual(backgroundEffects({bg:'#123456'}),[])
})

test('text and background gradients stay independently clipped and can be turned off separately',()=>{
  const heading=block('heading',{...fill,textFill:'radial',textShadow:'strong',tablet:{bgFill:'solid'},mobile:{bgFill:'radial',textFill:'solid'}})
  const desktop=textEffects(heading)
  assert.ok(desktop.some(effect=>effect.startsWith('text-shadow:')))
  assert.ok(desktop.includes('background-image:radial-gradient(ellipse,#265cf6,#bf55c9),'+backgroundGradient(heading)))
  assert.ok(desktop.includes('background-clip:text,border-box'))
  const tablet=textEffects(heading.tablet,deviceStyle(heading,'Tablet'))
  assert.ok(tablet.includes('background-image:radial-gradient(ellipse,#265cf6,#bf55c9)'))
  assert.ok(tablet.includes('background-clip:text'))
  assert.deepEqual(textEffects(heading.mobile,deviceStyle(heading,'Mobile')),[
    'background-image:radial-gradient(ellipse,var(--swatch-ocean,#445566),#fffbea)',
    'background-clip:border-box','-webkit-text-fill-color:currentColor'
  ])
})

test('covers preserve both image paths, shade and focal point through responsive tint changes',()=>{
  const site=starter(),page=site.pages[0],cover=page.children[1]
  Object.assign(cover,{...fill,photo:{focus:[26,74]},overlay:24,tablet:{bgFill:'radial',bgStart:'#ddeeff',bgOpacity:30},mobile:{bgFill:'solid'}})
  page.children=[cover]
  validate(site,extensions)
  for(const image of [undefined,(src:string)=>({src,width:1200,height:800,variants:[]})]) {
    const html=renderPage({...site,image},page,{})
    assert.match(html,/--cover-gradient:linear-gradient\(15deg,color-mix\(in srgb,var\(--swatch-ocean,#445566\) 45%,transparent\)/)
    assert.match(html,/background-position:26% 74%;object-position:26% 74%;--shade:0.24/)
    assert.match(html,image?/<img class="cover-image"/:/background-image:url\(\/images\/coast.webp\)/)
    assert.match(html,/--cover-gradient:radial-gradient\(ellipse,color-mix\(in srgb,#ddeeff 30%/)
    assert.match(html,/--cover-gradient:none!important/)
    assert.doesNotMatch(html,/background-image:(?:none|radial-gradient|linear-gradient)/)
    assert.equal(renderPage({...site,image},page,{},true).split('<style>')[1],html.split('<style>')[1])
  }
})

test('validation rejects invalid colors, references, modes and numeric bounds on every device',()=>{
  const site=starter()
  for(const bad of [{bgStart:'url(test)'},{bgEnd:'#ffe'},{bgStartRef:'a);color:red'},{bgEndRef:'-- test'},
    {bgFill:'conic'},{bgAngle:-1},{bgAngle:361},{bgAngle:'12'},{bgOpacity:'0'},{bgOpacity:-1},{bgOpacity:101}]) {
    const invalid={...fill}
    Object.assign(invalid,bad)
    assert.doesNotMatch(backgroundGradient(invalid),/url|;|-- test|conic/)
    for(const style of [bad,{tablet:bad},{mobile:bad}]) {
      const item=block('paragraph',{text:'Example'})
      Object.assign(item,style)
      site.pages[0].children=[item]
      assert.throws(()=>validate(site,extensions),{status:400})
    }
  }
  site.pages[0].children=[block('paragraph',{...fill,bgOpacity:0,bgAngle:360,tablet:{bgOpacity:100,bgAngle:0}})]
  validate(site,extensions)
})
