import test from 'node:test'
import assert from 'node:assert/strict'
import { centeredCrop, dragCrop, cropSelection } from '../../public/media/media-crop.ts'
import { setAdminLanguage } from '../../public/admin/admin-i18n.ts'
import { mt } from '../../public/media/media-i18n.ts'

test('presets fit a centered selection into landscape and portrait originals',()=>{
  assert.deepEqual(centeredCrop(1200,800,1),{x:200,y:0,w:800,h:800})
  assert.deepEqual(centeredCrop(800,1200,16/9),{x:0,y:375,w:800,h:450})
  assert.deepEqual(centeredCrop(1200,800,9/16),{x:375,y:0,w:450,h:800})
  assert.deepEqual(centeredCrop(1231,357,1231/357),{x:0,y:0,w:1231,h:357})
})

test('free drags keep the opposite edges fixed and clamp motion to integer source pixels',()=>{
  const start={x:20,y:40,w:120,h:100}
  const move=(edge:string,dx:number,dy:number)=>dragCrop(start,edge,dx,dy,300,160,0)
  assert.deepEqual(move('',200,-222),{x:180,y:0,w:120,h:100})
  assert.deepEqual(move('nw',-30,7.6),{x:0,y:48,w:140,h:92})
  assert.deepEqual(move('se',400,44),{x:20,y:40,w:280,h:120})
  assert.deepEqual(move('w',200,42),{x:139,y:40,w:1,h:100})
  assert.deepEqual(move('s',40,-140),{x:20,y:40,w:120,h:1})
})

test('locked corners anchor the opposite corner, side drags resize about the other axis',()=>{
  const rect={x:50,y:30,w:100,h:50}
  assert.deepEqual(dragCrop(rect,'nw',30,15,200,100,2),{x:80,y:45,w:70,h:35})
  assert.deepEqual(dragCrop(rect,'e',20,0,200,100,2),{x:50,y:25,w:120,h:60})
  for(const ratio of [1,16/9,9/16,4/5,3/2]) {
    const initial=centeredCrop(1024,713,ratio)
    for(const edge of ['n','ne','e','se','s','sw','w','nw']) {
      for(const dx of [-1500,-43,14,1700]) for(const dy of [-1000,-79,47,1800]) {
        const {x,y,w,h}=dragCrop(initial,edge,dx,dy,1024,713,ratio)
        assert.ok([x,y,w,h].every(Number.isInteger))
        assert.ok(x>=0 && y>=0 && w>=1 && h>=1 && x+w<=1024 && y+h<=713)
        assert.ok(Math.abs(w-h*ratio)<=Math.max(1,ratio))
      }
    }
  }
})

test('touch drags use source scale, release on cancellation, and keyboard changes work at portrait ratios',ctx=>{
  let current={x:10,y:12,w:90,h:160}
  class Box {
    style:{height?:string}={}
    focus() {}
    setPointerCapture() {}
    parentElement={getBoundingClientRect:()=>({width:200,height:100})}
  }
  const box=new Box()
  const previous=Object.getOwnPropertyDescriptor(globalThis,'HTMLElement')
  Object.defineProperty(globalThis,'HTMLElement',{value:Box,configurable:true})
  ctx.after(()=>previous?Object.defineProperty(globalThis,'HTMLElement',previous):Reflect.deleteProperty(globalThis,'HTMLElement'))
  const element:unknown=box
  assert.ok(element instanceof HTMLElement)
  function send(type:string,event:object) {
    const handler:unknown=Reflect.get(box,type)
    assert.equal(typeof handler,'function')
    if(typeof handler==='function') handler(event)
  }
  const update=cropSelection(element,400,200,()=>9/16,rect=>{current=rect;update(rect)})
  update(current)
  const pointer={pointerId:1,isPrimary:true,button:0,target:{dataset:{}},clientX:40,clientY:50,preventDefault(){}}
  send('onpointerdown',pointer)
  send('onpointermove',{...pointer,clientX:65,clientY:51})
  assert.deepEqual(current,{x:60,y:14,w:90,h:160})
  send('onpointercancel',pointer)
  send('onpointermove',{...pointer,clientX:110})
  assert.equal(current.x,60)
  send('onkeydown',{key:'ArrowRight',preventDefault(){}})
  assert.equal(current.x,61)
  send('onkeydown',{key:'ArrowUp',shiftKey:true,preventDefault(){}})
  assert.equal(current.h,159)
  assert.equal(box.style.height,'79.5%')
})

test('crop instructions and accessible coordinate updates follow dashboard language',()=>{
  for(const [language,label,left] of [['fr','Proportions','Gauche'],['de','Seitenverhältnis','Links'],['es','Relación de aspecto','Izquierda'],['en','Aspect ratio','Left']]) {
    setAdminLanguage(language)
    assert.equal(mt('Aspect ratio'),label)
    const position=mt('Left {x}, top {y}, {w} × {h} px',{x:12,y:15,w:340,h:180})
    assert.ok(position.startsWith(left+' 12') && position.endsWith('340 × 180 px'))
  }
})
