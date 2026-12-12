import test from 'node:test'
import assert from 'node:assert/strict'
import {wordpressTheme} from '../../public/extensions/wordpress-theme.ts'
import {packageCSS,validatePackage} from '../../public/extensions/extensions.ts'
import {withPackage} from '../../public/extensions/package-ui.ts'

function source(version=3) {
  return {
    version,title:'Café Studio',
    settings:{
      color:{
        palette:[{slug:'base',name:'Canvas',color:'#fff'},{slug:'contrast',color:'rgb(20, 32, 48)'},{slug:'primary',color:'#07f'}],
        duotone:[{slug:'night',colors:['var:preset|color|contrast','var(--wp--preset--color--base)']}]
      },
      typography:{
        fontFamilies:[{slug:'display',fontFamily:'"Unknown", Georgia, serif',fontFace:[{src:['https://invalid.example/font.woff2']}]}],
        fontSizes:[{slug:'wide',size:'3rem'}]
      },
      spacing:{spacingSizes:[{slug:'20',size:'.75rem'}]}
    },
    styles:{
      color:{background:'var:preset|color|base',text:'var( --wp--preset--color--contrast )'},
      typography:{fontFamily:'Verdana',fontSize:'18px',lineHeight:1.45},
      elements:{
        heading:{typography:{fontFamily:'var:preset|font-family|display',fontSize:'var(--wp--preset--font-size--wide)',letterSpacing:'-.025em',fontWeight:'700',fontStyle:'italic'}},
        button:{border:{radius:'8px'},color:{background:'var:preset|color|primary',text:'#fff'},spacing:{padding:'var:preset|spacing|20'}},
        link:{typography:{textDecoration:'underline'}}
      },
      blocks:{
        'core/paragraph':{typography:{fontSize:'20px'}},'core/button':{typography:{textTransform:'uppercase'}},
        'core/quote':{border:{color:'#333',style:'solid',width:'2px'}},'core/list':{typography:{fontWeight:'bold'}}
      }
    }
  }
}

for(const version of [2,3]) test('WordPress v'+version+' theme presets resolve to a validated, editable native package',()=>{
  const input=source(version)
  const copy=structuredClone(input)
  const {pkg,notes,skipped}=wordpressTheme(input)
  assert.deepEqual(input,copy)
  assert.deepEqual(wordpressTheme(input).pkg,pkg)
  assert.equal(pkg.id,'wp-cafe-studio')
  assert.equal(validatePackage(pkg),pkg)
  const s=pkg.styles
  assert.ok(s.elements)
  assert.deepEqual([s.heading,s.body,s.headingWeight,s.headingStyle,s.buttonRadius],['Georgia','Verdana',700,'italic',8])
  assert.deepEqual([s.paper,s.ink,s.accent],['#ffffff','#142030','#0077ff'])
  assert.deepEqual(s.duotones,[{id:'night',name:'night',shadows:'#142030',highlights:'#ffffff'}])
  assert.deepEqual(s.elements.paragraph,{size:20,leading:145})
  assert.deepEqual(s.elements.button,{bg:'#0077ff',color:'#ffffff',radius:8,padding:12,transform:'uppercase'})
  assert.deepEqual(s.elements.quote,{borderWidth:2,borderColor:'#333333'})
  assert.equal(s.elements.heading.spacing,-1.2)
  assert.equal(s.elements.list.weight,700)
  assert.equal(s.elements.link.decoration,'underline')
  assert.match(packageCSS(pkg),/font-family:Georgia;font-size:48px/)
  assert.ok(notes.some(n=>n.includes('Georgia')))
  assert.deepEqual(skipped,['Embedded font files and font URLs'])
  const site={name:'Site',pages:[],theme:'existing',plugins:[],packages:[]}
  assert.equal(withPackage(site,pkg,false).theme,'existing')
  assert.equal(withPackage(site,pkg,true).theme,pkg.id)
  assert.equal(site.packages.length,0)
})

test('only known font names can map to installed local font keys',()=>{
  const id='1'.repeat(32),key='pf-'+id
  const faces=[{id,key,family:'Studio Sans',src:'/fonts/'+id+'.woff2',size:100,style:'normal',min:400,max:400}]
  const input={version:3,styles:{typography:{fontFamily:"'Studio Sans', system-ui"},elements:{heading:{typography:{fontFamily:key}}}}}
  const {pkg,notes,skipped}=wordpressTheme(input,{faces,fileName:'Winter.json'})
  assert.equal(pkg.id,'wp-winter')
  assert.equal(pkg.styles.body,key)
  assert.ok(notes.some(n=>n.includes('installed local font')))
  assert.ok(skipped.some(n=>n.includes('heading.typography.fontFamily')))
  assert.equal(wordpressTheme(input).pkg.styles.body,'Inter')
})

test('unsafe CSS, malformed values, missing presets, templates and unsupported blocks never become styles',()=>{
  const input=source()
  Object.assign(input,{$schema:'https://invalid.example/schema.json',templateParts:[{name:'header'}]})
  Object.assign(input.styles,{css:'@import "https://invalid.example/a";'})
  Object.assign(input.styles.blocks,{'core/group':{css:'body{display:none}'}})
  input.styles.elements.heading.typography.fontFamily='url(https://invalid.example)'
  input.styles.elements.button.color.background='var:preset|color|missing'
  Object.assign(input.styles.elements.button.border,{radius:'700px',width:'3px',style:'dotted'})
  Object.assign(input.styles.elements.button.spacing,{padding:{top:'2px',right:'3px',bottom:'2px',left:'3px'}})
  input.styles.elements.link.typography.textDecoration='underline;}</style>'
  input.settings.color.palette.push({slug:'constructor',color:'#abc'},{slug:'__proto__',color:'#abc'},
    {slug:'alpha',color:'#00112233'},{slug:'base',color:'#000'},{slug:'url',color:'url(https://invalid.example)'})
  const {pkg,skipped}=wordpressTheme(input)
  assert.equal(pkg.styles.palette?.length,3)
  assert.deepEqual(pkg.styles.elements?.button,{color:'#ffffff',transform:'uppercase'})
  assert.ok(!pkg.styles.elements?.link)
  assert.doesNotMatch(JSON.stringify(pkg)+packageCSS(pkg),/invalid\.example|url\(|@import|<\/style>|constructor|__proto__/)
  for(const key of ['templateParts','styles.css','core/group','spacing.padding','missing preset','unsupported color','duplicate slug'])
    assert.ok(skipped.some(n=>n.includes(key)),key)
})

test('palette and duotone limits are explicit and uniform spacing maps from equivalent lengths',()=>{
  const input=source()
  input.settings.color.palette=Array.from({length:26},(_,i)=>({slug:'p'+i,color:'#456'}))
  input.settings.color.duotone=Array.from({length:15},(_,i)=>({slug:'d'+i,colors:['#000','#fff']}))
  Object.assign(input.styles.elements.button.spacing,{padding:{top:'12px',left:'var(--wp--preset--spacing--20)',bottom:12,right:'.75rem'}})
  const {pkg,skipped}=wordpressTheme(input)
  assert.equal(pkg.styles.palette?.length,24)
  assert.equal(pkg.styles.duotones?.length,12)
  assert.equal(pkg.styles.elements?.button.padding,12)
  assert.equal(skipped.filter(n=>n.includes('limit')).length,5)
})

test('wrong schema, bad structures and settings-only imports fail before review',()=>{
  for(const source of [null,{},[],{version:'2'},{version:1},{version:4},{version:3,kind:'plugin'}])
    assert.throws(()=>wordpressTheme(source),/version 2 or 3/)
  for(const source of [{version:3,settings:null},{version:3,styles:{blocks:[]}},
    {version:3,styles:{typography:'16px'}},{version:2,settings:{color:{palette:{}}}}])
    assert.throws(()=>wordpressTheme(source),/Expected/)
  for(const source of [{version:2},{version:3,styles:{css:'body{color:red}'}},{version:2,styles:{color:{text:'transparent'}}}])
    assert.throws(()=>wordpressTheme(source),/No supported theme styles/)
})
