import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {block,section,images} from '../../public/blocks/model.ts'
import {applyImages,checkImage,mediaFiles,mediaPlan} from '../../public/editor/drop-media.ts'

const uploaded=(name:string)=>({kind:'image',src:'/uploads/'+name+'.gif',alt:name,caption:'Caption '+name})
function fixture() {
  const image=block('image',{src:images[0],alt:'Before',photo:{fit:'contain'}})
  const gallery=block('gallery',{items:[{src:images[1],alt:'One'}],columns:3})
  const group=section('Project',[image,gallery])
  const page={type:'page',slug:'',children:[group,section('Footer',[])]}
  const state={page,canUpload:true}
  return {state,page,group,image,gallery}
}

test('files take precedence over duplicate clipboard items and text-only transfers are left alone',()=>{
  const file=new File(['x'],'a.png')
  const items=[{kind:'string'},{kind:'file',getAsFile:()=>file}]
  assert.deepEqual(mediaFiles({files:[file],items}),[file])
  assert.deepEqual(mediaFiles({files:[],items}),[file])
  assert.deepEqual(mediaFiles({items:[{kind:'string'}]}),[])
  assert.deepEqual(mediaFiles(null),[])
})

test('the original upload path checks PNG, JPEG, WebP, GIF and still AVIF and rejects invalid or oversized input',async()=>{
  const sample=sharp({create:{width:5,height:3,channels:3,background:'#123456'}})
  for (const ext of ['png','jpeg','webp','gif','avif'] as const) {
    const bytes=await sample[ext]().toBuffer()
    await checkImage(new File([new Uint8Array(bytes)],'sample.'+ext,{type:'image/'+ext}))
    if (ext==='avif') {
      bytes.write('avis',8)
      await assert.rejects(checkImage(new File([new Uint8Array(bytes)],'sequence.avif')),/still AVIF/)
    }
  }
  await assert.rejects(checkImage(Object.defineProperty(new File([],'large.png'),'size',{value:8*1024*1024+1})),/8 MiB/)
  await assert.rejects(checkImage(new File(['<svg>'],'test.svg',{type:'image/svg+xml'})),/still AVIF/)
  await assert.rejects(checkImage(new File(['bad'],'test.png',{type:'image/png'})),/header/)
  await assert.rejects(checkImage(null),/still AVIF/)
})

test('paste and edge drops insert without replacing content and a gallery records a single edit',()=>{
  const {state,page,group,image,gallery}=fixture()
  assert.deepEqual(mediaPlan(state,group,[],1),{parent:group,index:2,type:'image',action:'in'})
  assert.deepEqual(mediaPlan({...state,afterSelection:true},group,[],1),{parent:page,index:1,type:'image',action:'bottom'})
  assert.deepEqual(mediaPlan(state,null,[],1),{parent:page,index:1,type:'image',action:'in'})
  assert.equal(mediaPlan(state,image,[group],1,.08)?.index,0)
  assert.equal(mediaPlan(state,gallery,[group],1,.99)?.index,2)
  const plan=mediaPlan(state,image,[group],2)
  assert.deepEqual(plan,{parent:group,index:1,type:'gallery',action:'bottom'})
  const history:(typeof page)[]=[]
  const inserted=applyImages(plan,[uploaded('first'),uploaded('second')],()=>history.push(structuredClone(page)))
  assert.equal(history.length,1)
  assert.equal(history[0].children[0].children.length,2)
  assert.ok(inserted?.items)
  assert.equal(inserted.columns,2)
  assert.deepEqual(inserted.items.map(item=>item.alt),['first','second'])
  assert.deepEqual(group.children,[image,inserted,gallery])
  assert.equal(mediaPlan(state,image,[group],2,.52)?.type,'gallery')
})

test('a direct drop replaces only the image content or appends to a gallery in file order',()=>{
  const {state,group,image,gallery}=fixture()
  let edits=0
  const remember=()=>edits++
  const initial=structuredClone(image)
  const replace=mediaPlan(state,image,[group],1,.45)
  assert.ok(replace)
  assert.equal(replace.action,'replace')
  assert.equal(applyImages(replace,[uploaded('new')],remember),image)
  assert.deepEqual(image,{...initial,src:'/uploads/new.gif',alt:'new',caption:'Caption new'})
  const append=mediaPlan(state,gallery,[group],2,.6)
  assert.ok(append)
  assert.equal(append.action,'append')
  assert.equal(applyImages(append,[uploaded('two'),uploaded('three')],remember),gallery)
  assert.deepEqual(gallery.items.map(item=>item.alt),['One','two','three'])
  assert.equal(edits,2)
})

test('a failed batch cannot make a partial edit, store unsafe data or add an undo step',()=>{
  const {state,group,gallery}=fixture()
  const before=structuredClone(group)
  for (const bad of [null,{kind:'audio'},{trashed:true},{alt:{}},{src:'https://other.example/a.png'},
    {src:'/uploads/../secret.jpg'},{src:'/uploads/recording.mp4'},{src:'/images/coast.webp'}]) {
    const plan=mediaPlan(state,gallery,[group],2,.5)
    assert.ok(plan)
    assert.equal(applyImages(plan,[uploaded('first'),bad && {...uploaded('bad'),...bad}],assert.fail),undefined)
  }
  assert.deepEqual(group,before)
})

test('drop plans enforce editing permissions, bindings, locks, depth, user preferences and pattern fields',()=>{
  const {state,page,group,image}=fixture()
  const plan=(changes:Partial<Parameters<typeof mediaPlan>[0]>={})=>mediaPlan({...state,...changes},image,[group],1,.5)
  for (const changes of [{canUpload:false},{preview:true},{choosing:true},{picked:new Set([1,2])}]) assert.equal(plan(changes),undefined)
  const template={...page,type:'template',slug:'query-card'}
  assert.equal(plan({page:template}),undefined)
  assert.equal(plan({page:template,canAdmin:true})?.action,'replace')
  assert.equal(mediaPlan({...state,preferences:{hidden:new Set(['image'])}},image,[group],1),undefined)
  assert.equal(mediaPlan(state,group,Array(30).fill({}),1),undefined)
  group.locked=true
  assert.equal(plan(),undefined)
  delete group.locked
  image.locked=true
  assert.equal(plan(),undefined)
  delete image.locked
  image.bindings={src:'featuredImage'}
  assert.equal(plan(),undefined)
  delete image.bindings
  group.syncId='test'
  assert.equal(plan(),undefined)
  image.syncFields=['image']
  assert.equal(plan()?.action,'replace')
  assert.equal(mediaPlan(state,image,[group],1,.95),undefined)
  assert.equal(mediaPlan(state,group,[],1),undefined)
})
