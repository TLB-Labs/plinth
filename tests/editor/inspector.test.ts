import test from 'node:test'
import assert from 'node:assert/strict'
import {deviceStyle} from '../../public/design/responsive.ts'
import {focalEditor} from '../../public/blocks/photo-block.ts'
import {inheritDefaults,reviewDefaults,setInspectorValue,styleGroup} from '../../public/editor/inspector.ts'
import {block as makeBlock,starter,elements} from '../../public/blocks/model.ts'
import {designCSS,validDesign} from '../../public/design/design.ts'
import type {Block} from '../../types/blocks.ts'

test('inspector controls keep number, flag and string fields distinct and clear inherited values',()=>{
  const block:Block={type:'posts',id:'stories',font:'Georgia',weight:600}
  setInspectorValue(block,'columns','3')
  setInspectorValue(block,'perPage',6)
  setInspectorValue(block,'showImage',false)
  setInspectorValue(block,'font','')
  setInspectorValue(block,'weight',null)
  setInspectorValue(block,'taxonomy','places')
  assert.deepEqual(block,{type:'posts',id:'stories',columns:'3',perPage:6,showImage:false,taxonomy:'places'})
})

test('inspector keys cannot change block identity, structure or unrelated fields',()=>{
  const block:Block={id:'hero',type:'section',children:[],size:48,locked:true}
  const before=structuredClone(block)
  for(const key of ['type','id','children','__proto__','size','locked','values']) setInspectorValue(block,key,'unexpected')
  setInspectorValue(block,'locked',false)
  setInspectorValue(block,'color',10)
  assert.deepEqual(block,before)
})


test('section source changes preserve inactive media, focal point and responsive height overrides',()=>{
  const b:Block={id:'cover',type:'section',children:[],slides:['/images/one.webp','/images/two.webp'],
    coverVideo:'/uploads/clip.mp4',minHeight:360,photo:{focus:[30,70]}}
  const before=structuredClone(b)
  for(const source of ['featured','video'] as const) {
    setInspectorValue(b,'coverSource',source)
    assert.deepEqual(b,{...before,coverSource:source})
    setInspectorValue(b,'coverSource','unsupported')
    assert.equal(b.coverSource,source)
  }
  setInspectorValue(b,'coverSource','images')
  assert.deepEqual(b,before)
  setInspectorValue(b,'fullHeight',true)
  b.tablet={}
  setInspectorValue(b.tablet,'fullHeight',false)
  assert.equal(deviceStyle(b,'Desktop').fullHeight,true)
  assert.equal(deviceStyle(b,'Mobile').fullHeight,false)
  assert.equal(deviceStyle(b,'Tablet').minHeight,360)
  const image:Block={id:'image',type:'image'}
  setInspectorValue(image,'coverSource','video')
  assert.equal(image.coverSource,undefined)
})

test('cover focal controls preview the active photo and never load a background video',()=>{
  const args={escape:String,mediaURL:(src:unknown)=>typeof src==='string'?src:''}
  const b:Block={id:'banner',type:'section',slides:['/images/a.webp','/images/b.webp']}
  assert.match(focalEditor(b,args),/Shared by all slides/)
  b.coverSource='featured'
  const featured=focalEditor(b,{...args,cover:'/uploads/current.webp'})
  assert.match(featured,/current.webp/)
  assert.doesNotMatch(featured,/a.webp|replace:0|Shared by all slides/)
  b.coverSource='video'
  b.coverVideo='/uploads/movie.webm'
  assert.match(focalEditor(b,args),/a.webp/)
  delete b.slides
  const blank=focalEditor(b,args)
  assert.match(blank,/data-photo-map/)
  assert.doesNotMatch(blank,/movie.webm|<video|<img/)
})

test('applying only the checked styles moves those overrides to the draft and leaves device styles local',()=>{
  const site=starter()
  site.styles={paper:'#eeeeee',elements:{heading:{size:32,weight:500,italic:'italic'},button:{radius:12}}}
  const source=makeBlock('post-title',{size:48,weight:500,tracking:-.4,padding:[5,5,5,5],color:'#224466',mobile:{size:20}})
  const copy=structuredClone(source)
  const review=reviewDefaults(site,source)!
  assert.equal(review.name,'Headings')
  assert.deepEqual(review.changes.map(row=>[row.key,row.before,row.value]),[
    ['size',32,48],['spacing',undefined,-.4],['color',undefined,'#224466'],['padding',undefined,5]])
  assert.deepEqual(source,copy)
  review.apply(new Set(['size','spacing','padding','backgroundImage']))
  assert.deepEqual(site.styles,{paper:'#eeeeee',elements:{
    heading:{size:48,weight:500,italic:'italic',spacing:-.4,padding:5},button:{radius:12}}})
  assert.equal(validDesign(site.styles),true)
  assert.match(designCSS(site.styles),/font-size:48px.*letter-spacing:-0.4px.*padding:5px/)
  assert.deepEqual(source.mobile,{size:20})
  assert.equal(source.color,'#224466')
  assert.equal(source.weight,500)
  assert.equal(source.size,undefined)
  assert.equal(source.tracking,undefined)
  assert.equal(source.padding,undefined)
  assert.deepEqual(reviewDefaults(site,source)?.changes.map(row=>row.key),['color'])
})

test('nonuniform edges, special fills, named colors and unsupported values remain on the layer',()=>{
  const site=starter()
  const source=makeBlock('paragraph',{leading:35,color:'#123456',colorRef:'primary',size:250,bg:'#ffffff',bgFill:'linear',
    padding:[10,20,10,20],borderStyle:'dashed',borderWidth:[3,3,3,3],margin:[2,2,2,2]})
  const before=structuredClone(source)
  const review=reviewDefaults(site,source)!
  assert.deepEqual(review.changes,[])
  review.apply(new Set(['size','padding','color','bg','__proto__']))
  assert.deepEqual(source,before)
  assert.equal(site.styles,undefined)
  assert.equal(styleGroup('ordered-list'),'list')
  assert.equal(styleGroup('preformatted'),'code')
  assert.equal(styleGroup('constructor'),undefined)
  assert.equal(reviewDefaults(site,makeBlock('section')),undefined)
})

test('new individual blocks follow explicit defaults without losing authored preset layouts',()=>{
  const site=starter()
  const next=elements.button[2]()
  const unstyled=structuredClone(next)
  inheritDefaults(next,site)
  assert.deepEqual(next,unstyled)
  site.styles={elements:{button:{radius:0,bg:'#323232'},heading:{size:60}}}
  inheritDefaults(next,site)
  assert.equal(next.radius,undefined)
  assert.equal(next.bg,undefined)
  assert.equal(next.color,unstyled.color)
  assert.equal(next.url,unstyled.url)
  const section=elements.grid[2](), original=structuredClone(section)
  inheritDefaults(section,site)
  assert.deepEqual(section,original)
})
