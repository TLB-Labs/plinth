import type {Design} from '../../types/design.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {changedStyles,restoreStyles} from '../../public/design/style-history.ts'
import {draftPayload} from '../../public/editor/changes.ts'
import {themeCSS} from '../../public/site/render.ts'
import {starter} from '../../public/blocks/model.ts'
import {validate} from '../../server/content/content-store.ts'

const prior={
  paper:'#fff8ef',ink:'#261606',body:'Georgia',heading:'Verdana',
  palette:[{id:'sand',name:'Sand',value:'#fddeae'}],
  duotones:[{id:'clay',name:'Clay',shadows:'#341604',highlights:'#ffeac1'}],
  elements:{heading:{size:42}},customCSS:'.node.heading { color: blue }'
}

test('style revisions expose changed groups and a selective restore keeps newer content and other defaults intact',()=>{
  const site=starter()
  site.pages[0].title='Later edits'
  site.styles={paper:'#224466',accent:'#00ff00',heading:'Arial',elements:{button:{radius:10}},customCSS:'.node.button { padding: 8px }'}
  const saved=structuredClone(site)
  assert.deepEqual(changedStyles(site.styles,prior),['colors','typography','palette','duotones','elements','css'])
  const restored=restoreStyles(site,{...prior,theme:'Other',pages:[]},new Set(['colors','elements','palette','theme','pages']))
  const {styles,...metadata}=restored
  const {styles:old,...unchanged}=saved
  assert.deepEqual(metadata,unchanged)
  assert.deepEqual(styles,{ink:prior.ink,paper:prior.paper,palette:prior.palette,heading:old!.heading,elements:prior.elements,customCSS:old!.customCSS})
  assert.deepEqual(changedStyles(styles,prior),['typography','duotones','css'])
  assert.notEqual(styles.palette,prior.palette)
  assert.notEqual(styles.elements.heading,prior.elements.heading)
  assert.deepEqual(site,saved)
  assert.match(themeCSS(restored,''),/--swatch-sand:#fddeae/)
  assert.doesNotMatch(themeCSS(restored,''),/color: blue/)
})

test('restoring starting styles clears selected overrides, including CSS and palettes, without patching any pages',()=>{
  assert.deepEqual(changedStyles(undefined,{palette:[],duotones:[],elements:{},heading:'',customCSS:''}),[])
  const site={name:'',theme:'',plugins:[],styles:prior,pages:Array.from({length:12},(_,id)=>({id:String(id),type:'page',slug:'entry-'+id,title:'Entry '+id,children:[]}))}
  const sample=restoreStyles(site,{},new Set(['typography','css']))
  assert.deepEqual(changedStyles(sample.styles,prior),['typography','css'])
  const reset=restoreStyles(site,{},new Set(changedStyles(site.styles,{})))
  assert.deepEqual(draftPayload(site,reset),{patch:{entries:[],metadata:{name:'',theme:'',plugins:[],styles:{}}}})
  assert.deepEqual(restoreStyles(site,{},new Set()),site)
})

test('a partial restoration runs through normal design, CSS and font validation',()=>{
  const site=starter()
  const extensions={themes:{Forma:''},plugins:{Quote:{}},accounts:{byId:()=>({name:'Local'})}}
  const restore=(source:Design,...groups:string[])=>validate(restoreStyles(site,source,new Set(groups)),extensions)
  restore(prior,...changedStyles(site.styles,prior))
  const unverified={...prior,customCSS:'@import "x";'}
  restore(unverified,'colors')
  assert.throws(()=>restore(unverified,'css'),{status:400})
  assert.throws(()=>restore({...prior,paper:'url(x)'},'colors'),{status:400})
  assert.throws(()=>restore({...prior,body:'pf-'+'a'.repeat(32)},'typography'),/Install the selected font/)
})
