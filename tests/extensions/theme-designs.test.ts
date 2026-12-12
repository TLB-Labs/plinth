import type {ThemePackage} from '../../types/extensions.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {starter,block} from '../../public/blocks/model.ts'
import {validBlock} from '../../public/blocks/blocks.ts'
import {paletteFor} from '../../public/design/design.ts'
import {withPackage,withoutPackage} from '../../public/extensions/package-ui.ts'
import {gallery} from '../../public/extensions/catalog.ts'
import {variation,addDesigns,designChoices} from '../../public/extensions/theme-designs.ts'
import {resolveExtensions,validatePackage} from '../../public/extensions/extensions.ts'
import {newLayout} from '../../public/design/layouts.ts'
import {savePattern,syncPatterns} from '../../public/design/patterns.ts'
import {validate} from '../../server/content/content-store.ts'
import {compilePublication} from '../../server/content/publication.ts'
import Quote from '../../plugins/Quote.ts'
import ReadingTime from '../../plugins/ReadingTime.ts'

const themes=Object.fromEntries(['Forma','Midnight','Folio'].map(key=>[key,readFileSync(new URL('../../themes/'+key+'.css',import.meta.url),'utf8')]))
const builtins={plugins:{Quote,ReadingTime},themes,validateBlock:validBlock}
const tidal=gallery.find(p=>p.id==='Tidal')
assert.ok(tidal?.kind==='theme' && tidal.templates && tidal.patterns)
const all=(pkg:ThemePackage)=>new Set([...(pkg.templates||[]),...(pkg.patterns||[])].map(t=>t.id))

test('a variation from the default theme captures shorthand colors and only includes explicitly selected designs',()=>{
  const site=starter()
  site.templates=[newLayout(site,'front-page','Home layout')]
  const theme=variation(site,themes,{title:'Open Space'})
  assert.equal(theme.styles.paper,'#ffffff')
  assert.equal(theme.styles.ink,'#161714')
  assert.equal(theme.styles.heading,'Inter')
  assert.equal(theme.templates,undefined)
  assert.equal(theme.patterns,undefined)
  assert.equal(theme.id,'OpenSpace')
  assert.throws(()=>variation(site,themes,{title:'Forma'}),/unique/)
  site.theme='Folio'
  assert.equal(variation(site,themes,{title:'Book'}).styles.headingStyle,'italic')
  site.theme='Midnight'
  const dark=variation(site,themes,{title:'Evening'})
  assert.equal(dark.styles.headingWeight,650)
  assert.equal(dark.styles.buttonRadius,9)
})

test('a theme carries mixed element defaults and palette references with independent site overrides',()=>{
  const site=withPackage(starter(),tidal,true)
  site.styles={elements:{caption:{color:'#123456'}},accent:'#1188bb',palette:[{id:'tidal-blue',name:'Lake',value:'#003344'}]}
  const {themes}=resolveExtensions(site,builtins)
  const theme=variation(site,themes,{title:'Lakeside'})
  assert.equal(theme.styles.accent,'#1188bb')
  assert.deepEqual(theme.styles.palette!.map(c=>c.name),['Lake','Mist'])
  assert.equal(paletteFor(site)[0].value,'#003344')
  assert.deepEqual(theme.styles.elements!.caption,{size:14,italic:'italic',color:'#123456'})
  const fresh=withPackage(starter(),JSON.parse(JSON.stringify(theme)),true)
  validate(fresh,builtins)
  const css=resolveExtensions(fresh,builtins).themes.Lakeside
  assert.match(css,/--swatch-tidal-blue:#003344/)
  assert.match(css,/font-size:14px;font-style:italic;color:#123456/)
  assert.equal(tidal.styles.elements!.caption.color,undefined)
  assert.throws(()=>validatePackage({...theme,styles:{...theme.styles,elements:{heading:{font:'</style>'}}}}),{status:400})
})

test('gallery templates copy selectively, relink cards, preserve older designs and survive theme removal',()=>{
  const site=withPackage(starter(),tidal,true)
  assert.equal(site.templates?.length||0,0)
  const draft=addDesigns(site,tidal,all(tidal))
  validate(draft,builtins)
  const [card,archive]=draft.templates!
  assert.notEqual(card.id,tidal.templates![0].id)
  assert.equal(archive.children[2].children![0].cardId,card.id)
  assert.ok(designChoices(draft,tidal).every(c=>c.exists))
  assert.throws(()=>addDesigns(draft,tidal,all(tidal)),/Select/)
  const publication=compilePublication(draft,{...builtins,origin:'http://localhost',accounts:{byId:()=>null}})
  assert.match(publication.files.get('/archive')!.content.toString(),/entry-grid/)
  draft.theme='Forma'
  const result=withoutPackage(draft,'theme',tidal.id)
  validate(result,builtins)
  assert.equal(result.patterns![0].name,'Tidal introduction')
  const one=addDesigns(site,tidal,new Set(['index']))
  assert.ok(one.templates)
  assert.equal(one.templates[0].children[2].children![0].cardId,undefined)
  const later=addDesigns(one,tidal,all(tidal))
  assert.ok(later.templates)
  assert.equal(later.templates.length,2)
  assert.equal(later.templates[0].id,one.templates[0].id)
})

test('theme copies remap selected sync references and remove omitted design and menu references',()=>{
  const site=starter()
  const layout=newLayout(site,'single-post','Posts')
  layout.children[0].children!.push(block('nav',{menuId:'private-menu',children:[]}))
  site.templates=[layout]
  savePattern(site,layout.children[0],'Header','synced')
  const theme=variation(site,themes,{title:'Gazette',templates:true,patterns:true})
  assert.ok(theme.templates && theme.patterns)
  assert.notEqual(theme.templates[0].id,layout.id)
  assert.equal(theme.templates[0].children[0].children!.at(-1)!.menuId,undefined)
  assert.equal(theme.templates[0].children[0].syncId,theme.patterns[0].id)
  const target=addDesigns(withPackage(starter(),theme,false),theme,all(theme))
  validate(target,builtins)
  assert.ok(target.templates && target.patterns)
  const header=target.templates[0].children[0]
  assert.equal(header.syncId,target.patterns[0].id)
  header.name='Changed'
  syncPatterns(target,target.templates[0],true)
  assert.equal(target.patterns[0].children[0].name,'Changed')
  assert.equal(theme.patterns[0].children[0].name,'Header')
  const standalone=variation(site,themes,{title:'Capsule',templates:true})
  assert.equal(standalone.templates![0].children[0].syncId,undefined)
})

test('the server validates inactive package designs with the installed block and template rules',()=>{
  for(const edit of [
    (t:ThemePackage)=>t.templates![0].children[0].type='script',
    (t:ThemePackage)=>t.patterns![0].children[0].bg='#fff;}</style>',
    (t:ThemePackage)=>t.patterns![0].children[0].id=t.templates![0].id,
    (t:ThemePackage)=>t.templates![0].children[0].children!.push(block('post-content')),
    (t:ThemePackage)=>t.patterns![0].children[0].children!.push(block('image',{src:'https://example.test/picture.jpg'}))
  ]) {
    const theme=structuredClone(tidal)
    edit(theme)
    assert.throws(()=>validate(withPackage(starter(),theme,false),builtins),{status:400})
  }
})

test('portable duotones keep theme and site overrides and validate named color pairs',()=>{
  const ocean={id:'sea',shadows:'#142837',highlights:'#8bffee',name:'Sea'}
  const preset={id:'morning',shadows:'#ce711a',highlights:'#fff4de',name:'Morning'}
  const pkg={...tidal,styles:{...tidal.styles,duotones:[ocean,preset]}}
  const site=withPackage(starter(),pkg,true)
  const replacement={...ocean,name:'Teal',shadows:'#053b3b'}
  site.styles={duotones:[replacement],customCSS:'h2 { color: red }'}
  const theme=variation(site,resolveExtensions(site,builtins).themes,{title:'Sea Light'})
  assert.deepEqual(theme.styles.duotones,[replacement,preset])
  assert.ok(!Object.hasOwn(theme.styles,'customCSS'))
  theme.styles.duotones[0].name='Teal Haze'
  assert.equal(replacement.name,'Teal')
  validate(withPackage(starter(),JSON.parse(JSON.stringify(theme)),true),builtins)
  for(const duotones of [[ocean,ocean],[{...ocean,name:'  '}],[{...ocean,highlights:'red'}],
    Array.from({length:13},(_,i)=>({...ocean,id:'sea-'+i}))]) {
    assert.throws(()=>validatePackage({...theme,styles:{...theme.styles,duotones}}),{status:400})
    assert.throws(()=>validate({...site,styles:{duotones}},builtins))
  }
})
