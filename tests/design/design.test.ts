import test from 'node:test'
import assert from 'node:assert/strict'
import {validDesign,designCSS,textEffects} from '../../public/design/design.ts'
import {themeCSS,renderPage} from '../../public/site/render.ts'
import {deviceStyle} from '../../public/design/responsive.ts'
import {starter,block} from '../../public/blocks/model.ts'
import {validate} from '../../server/content/content-store.ts'
import {compilePublication} from '../../server/content/publication.ts'

const extensions={themes:{Forma:'.site{--ink:#111111}'},plugins:{Quote:{}},accounts:{byId:()=>({name:'Local'})}}
const design=()=>({palette:[{id:'swatch-1',name:'Pacific',value:'#265cf6'}],elements:{
  formField:{radius:16,bg:'#f5e6cc',padding:12},submit:{color:'#ffffff',bg:'#211e1f'},
  heading:{weight:700,spacing:-1,leading:120,italic:'normal',font:'Georgia'},
  dropdown:{borderWidth:1,borderColor:'#161714'},link:{decoration:'none'}
}})

test('site-wide typography, form styles and palette values apply to the working design and published documents',()=>{
  const site=starter()
  site.styles=design()
  validate(site,extensions)
  const css=themeCSS(site,extensions.themes.Forma)
  assert.match(css,/--swatch-swatch-1:#265cf6/)
  assert.match(css,/\.site \.node.heading\{font-weight:700;letter-spacing:-1px;line-height:120%;font-style:normal;font-family:Georgia\}/)
  assert.match(css,/\.site form select\{border-width:1px;border-color:#161714;border-style:solid\}/)
  assert.match(css,/textarea\)\{border-radius:16px;background-color:#f5e6cc;padding:12px\}/)
  const live=compilePublication(site,extensions)
  assert.ok(live.files.get('/')!.content.toString().includes(css))
  assert.ok(live.search(new URLSearchParams('q=test')).includes(css))
})

test('block colors remain linked across a palette change, with saved fallback and independent responsive text effects',()=>{
  const site=starter()
  site.styles=design()
  const p=block('heading',{text:'Linked',color:'#123456',colorRef:'swatch-1',textFill:'linear',fillAngle:45,fillStart:'#333333',fillStartRef:'swatch-1',textShadow:'strong',
    tablet:{textFill:'radial',fillStart:'#ffffff'},mobile:{textFill:'solid',textShadow:'none'}})
  site.pages[0].children=[p]
  validate(site,extensions)
  const html=renderPage(site,site.pages[0],{})
  assert.match(html,/color:var\(--swatch-swatch-1,#123456\)/)
  assert.match(html,/linear-gradient\(45deg,var\(--swatch-swatch-1,#333333\),#bf55c9\)/)
  assert.match(html,/radial-gradient\(ellipse,#ffffff,#bf55c9\)!important/)
  assert.match(html,/text-shadow:none!important;background-image:none!important/)
  assert.equal(deviceStyle(p,'Tablet').fillStartRef,undefined)
  site.styles.palette![0].value='#996655'
  assert.match(designCSS(site.styles),/#996655/)
  site.styles.palette=[]
  assert.doesNotMatch(designCSS(site.styles),/--swatch-/)
  assert.deepEqual(textEffects({}),[])
})

test('the server restricts design values, installed fonts and palette identifiers',()=>{
  const site=starter()
  for(const data of [
    {elements:{evil:{}}},{elements:{heading:{font:'url(test)'}}},{elements:{button:{color:'#000000;float:left'}}},
    {palette:[{id:'red}',value:'#112233',name:'Invalid'}]},{palette:[...design().palette,...design().palette]},
    {elements:{submit:{padding:-6}}},{elements:{formField:{font:'</style><script>'}}}
  ]) {
    assert.equal(validDesign(data),false)
    assert.equal(designCSS(data),'')
    const malformed=structuredClone(site)
    Object.assign(malformed,{styles:data})
    assert.throws(()=>validate(malformed,extensions),{status:400})
  }
  assert.throws(()=>validate({...site,styles:{elements:{caption:{font:'pf-'+'a'.repeat(32)}}}},extensions),/Install the selected font/)
  for(const bad of [{fillAngle:361},{fillStart:'url(example)'},{colorRef:'a;}body{'},{textFill:'bad'},{textShadow:'constructor'}]) {
    site.pages[0].children=[block('heading',{text:'Example',mobile:bad})]
    assert.throws(()=>validate(site,extensions),{status:400})
  }
})

test('additional CSS uses a site scope and supports local classes, named variables and responsive rules',async()=>{
  const {validateCSS}=await import('../../server/extensions/additional-css.ts')
  const site=starter()
  const css='/* Draft layout */\n:scope .feature-card > .node.heading:hover { color: var(--accent) !important; }\n'+
    '@container (max-width: 580px) { .feature-card { border-radius: 16px; padding: clamp(10px,3vw,32px); } }\n'+
    '@media (prefers-reduced-motion: reduce) { .feature-card { transition:none } }'
  validateCSS(css)
  site.styles={customCSS:css}
  site.pages[0].children[1].cssClass='feature-card coastal'
  validate(site,extensions)
  const published=compilePublication(site,extensions)
  const html=published.files.get('/')!.content.toString()
  assert.ok(html.includes('@scope (.site) {\n'+css+'\n}'))
  assert.match(html,/class="node section[^"]* feature-card coastal"/)
  for(const value of ['.feature-card','class" onclick="','x;display:none','bad\n<id>','c'.repeat(65),5]) {
    Object.assign(site.pages[0].children[1],{cssClass:value})
    assert.throws(()=>validate(site,extensions),{status:400})
  }
})

test('additional CSS rejects outside loads, hidden imports and unbalanced, unsafe or unsupported rules',async()=>{
  const {validateCSS}=await import('../../server/extensions/additional-css.ts')
  const errors=[
    '@import "https://example.org/file.css";','@font-face{font-family:x;src:url(x)}',
    '@supports(display:grid){p{color:red}}','@media (max-width:600px){@import "x"}',
    '@media (max-width:600px){p{background:url(/admin)}}',
    'p { background:var(--paper), url(x); }', 'p { background-image:image-set("x" 2x) }',
    '.test { color: var(--x) }','a[href^=foo] { display:none }',':has(a) { color:red }',
    '.node {--accent: red;}', 'body {position:fixed}', '.x { background: u\\72l("x") }',
    'p{ color:red; } } body{ color:red }','p {color:red', 'p { color: ; }','p {padding:auto}','p {display:block} /*',
    '/* </style><script> */p {color:#123456}','p'.repeat(16385),[1],{toString:4}
  ]
  for(const value of errors) assert.throws(()=>validateCSS(value),{status:400},JSON.stringify(value).slice(0,55))
  assert.throws(()=>validateCSS('p {color:blue;}\nh1 { width: nonsense }'),/Line 2/)
  assert.throws(()=>validateCSS('\n  @import url(x.css);'),/Line 2, column 3\. Unsupported rule @import\. Only @media and @container/)
  assert.throws(()=>validateCSS('@supports(display:grid){p{color:red}}'),/Unsupported rule @supports/)
  assert.throws(()=>validateCSS('@media (max-width:600px){@container (min-width:400px){p{color:red}}}'),/Move @container outside/)
  const site=starter()
  site.styles={customCSS:'p {background:url(https://example.org)}'}
  assert.throws(()=>validate(site,extensions),{status:400})
  assert.doesNotMatch(themeCSS({styles:{customCSS:'</style>'}},''),/<\/style>/)
})
