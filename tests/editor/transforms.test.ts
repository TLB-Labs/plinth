import test from 'node:test'
import assert from 'node:assert/strict'
import type {Block} from '../../types/blocks.ts'
import type {Entry} from '../../types/content.ts'
import {block,section} from '../../public/blocks/model.ts'
import {validBlock} from '../../public/blocks/blocks.ts'
import {mediaURL} from '../../public/site/render.ts'
import {transformBlocks,transformTargets} from '../../public/editor/transforms.ts'
import {required} from '../helpers/values.ts'

function state(...items:Block[]) {
  const parent=section('Layout',items)
  const page:Entry={id:'test',title:'Test',type:'page',slug:'test',children:[parent]}
  return {page,items,parent,chain:[parent],canAdmin:true}
}
function convert(from:Block[],type:string,level?:number) {
  const result=required(transformBlocks(state(...from),type,level))
  for (const b of result) assert.ok(validBlock(b,mediaURL),b.type)
  return result
}

test('rich text transforms keep the layer, responsive styles, links and notes without modifying the original',()=>{
  const text=block('paragraph',{text:'New rooms',anchor:'rooms',name:'Lead',size:32,mobile:{size:20},marks:[
    {type:'link',start:0,end:3,href:'/new'},{type:'footnote',start:8,end:9,note:'Open today.'}
  ]})
  const original=structuredClone(text)
  assert.ok(!transformTargets(state(text)).includes('code'))
  const [title]=convert([text],'heading')
  assert.deepEqual(title,{...original,type:'heading',level:2})
  const [small]=convert([title],'heading',5)
  assert.equal(small.level,5)
  assert.deepEqual(convert([small],'paragraph'),[original])
  assert.equal(transformBlocks(state(title),'heading',2),undefined)
  assert.equal(transformBlocks(state(text),'heading',7),undefined)
  assert.equal(transformBlocks(state(text),'code'),undefined)
  assert.equal(transformBlocks(state(text),'plugin-Quote'),undefined)
  assert.deepEqual(text,original)
})

test('a disclosure summary or quote attribution becomes its own line and marks still point to the right word',()=>{
  const details=block('details',{summary:'When?',open:true,text:'Today',marks:[{type:'bold',start:0,end:5}]})
  const [quote]=convert([details],'pullquote')
  assert.equal(quote.text,'When?\nToday')
  assert.deepEqual(quote.marks,[{type:'bold',start:6,end:11}])
  assert.equal(quote.open,undefined)
  quote.citation='Studio'
  const [verse]=convert([quote],'verse')
  assert.equal(verse.text,'When?\nToday\nStudio')
  assert.equal(verse.citation,undefined)
  assert.ok(convert([block('paragraph',{text:'Example'})],'details')[0].summary)
  const [code]=convert([block('preformatted',{text:'<script>'})],'code')
  assert.equal(code.text,'<script>')
})

test('adjacent text layers form one list with formatting at the correct offsets and the first layer’s styles',()=>{
  const a=block('heading',{text:'🏡',level:3,size:24,anchor:'list'})
  const b=block('paragraph',{text:'Second\n  Nested',marks:[{type:'bold',start:0,end:6}]})
  const [list]=convert([a,b],'ordered-list')
  assert.equal(list.id,a.id)
  assert.equal(list.size,24)
  assert.equal(list.level,undefined)
  assert.equal(list.start,1)
  assert.equal(list.text,'🏡\nSecond\n  Nested')
  assert.deepEqual(list.marks,[{type:'bold',start:3,end:9}])
  assert.equal(list.anchor,'list')
  list.start=4
  const [bullets]=convert([list],'list')
  assert.equal(convert([bullets],'ordered-list')[0].start,4)
  const [paragraph]=convert([bullets],'paragraph')
  assert.equal(paragraph.text,list.text)
  assert.equal(paragraph.start,undefined)
  assert.deepEqual(paragraph.marks,list.marks)
})

test('gallery transforms keep per-picture captions, alt text, focal points and links with independent new layers',()=>{
  const first=block('image',{src:'/images/coast.webp',alt:'Coast',anchor:'ocean',mobile:{width:50},photo:{action:'expand',focus:[45,50]}})
  const second=block('image',{src:'/images/interior.webp',alt:'Inside',caption:'Desk',photo:{action:'url',url:'/desk'}})
  const [gallery]=convert([first,second],'gallery')
  assert.equal(gallery.src,undefined)
  assert.equal(gallery.photo,undefined)
  assert.equal(gallery.id,first.id)
  gallery.photo={look:'mono',action:'expand'}
  const [a,b]=convert([gallery],'image')
  assert.equal(a.id,first.id)
  assert.equal(a.anchor,first.anchor)
  assert.equal(b.anchor,undefined)
  assert.notEqual(b.id,a.id)
  assert.deepEqual(a.photo,{...first.photo,look:'mono'})
  assert.deepEqual(b.photo,{...second.photo,look:'mono'})
  assert.equal(b.alt,'Inside')
  assert.equal(b.caption,'Desk')
  assert.equal(b.items,undefined)
  required(b.mobile).width=25
  assert.equal(required(a.mobile).width,50)
  assert.equal(convert([first],'media-text')[0].source,first.src)
})

test('compatible interactive blocks keep destinations, titles and panel content',()=>{
  const button=block('button',{text:'Visit',url:'/studio',external:true,arrow:true})
  assert.deepEqual(convert([button],'link'),[{...button,type:'link'}])
  const faq=block('accordion',{active:-1,multiple:true,items:[{title:'When?',text:'Today'}]})
  const [tabs]=convert([faq],'tabs')
  assert.equal(tabs.active,0)
  assert.deepEqual(tabs.items,faq.items)
  assert.equal(convert([tabs],'accordion')[0].type,'accordion')
})

test('a transform never bypasses design protection, detaches bindings or consumes unrelated or anchored layers',()=>{
  const a=block('paragraph',{text:'A'}), b=block('paragraph',{text:'B'})
  for (const setting of [{locked:true},{contentOnly:true},{syncId:'lead'},{syncKey:'label'},{bindings:{text:'title'}}]) {
    assert.deepEqual(transformTargets(state({...a,...setting})),[])
  }
  for (const setting of [{syncId:'lead'},{contentOnly:true}]) {
    const s=state(a)
    Object.assign(s.parent,setting)
    assert.equal(transformBlocks(s,'heading'),undefined)
  }
  const nav=state(block('link',{url:'/',text:'Home'}))
  const menu=block('nav',{children:nav.items})
  assert.deepEqual(transformTargets({...nav,parent:menu,chain:[menu]}),[])
  const s=state(a,b)
  s.parent.children=[a,block('separator'),b]
  assert.equal(transformBlocks(s,'list'),undefined)
  assert.deepEqual(transformTargets(state(a,{...b,anchor:'here'})),[])
  assert.deepEqual(transformTargets(state(a,{...b,hidden:true})),[])
  assert.deepEqual(transformTargets(state({...a,text:'a'.repeat(1024*1024)},b)),[])
  assert.deepEqual(transformTargets(state(block('gallery',{items:[]}))),[])
})
