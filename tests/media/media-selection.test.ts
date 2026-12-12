import type {MediaItem} from '../../types/admin.ts'
import type {BlockItem} from '../../types/blocks.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { addMediaSelection } from '../../public/media/media.ts'
import { applyBlockMedia, validBlock } from '../../public/blocks/blocks.ts'
import { mediaURL } from '../../public/site/render.ts'

const file={size:1,width:null,height:null,animated:0,starter:0,trashed:0,name:'',title:'',mime:'',created:'',alt:'',caption:'',description:''}
const picture=(id:number):MediaItem=>({...file,id,kind:'image',src:'/uploads/photo-'+id+'.webp',alt:'Alternative '+id,caption:'Caption '+id})
const track=(id:number):MediaItem=>({...file,id,kind:'audio',src:'/uploads/track-'+id+'.wav',title:'Song '+id})

test('media selections preserve click order, add only matching active files and avoid duplicates across pages',()=>{
  const selected=addMediaSelection([], [picture(8),picture(2)],'image')
  const next=addMediaSelection(selected,[picture(2),track(1),{...picture(4),trashed:1},picture(1),picture(1)],'image')
  assert.deepEqual(next.map(item=>item.id),[8,2,1])
  assert.deepEqual(selected.map(item=>item.id),[8,2])
  const reselected=addMediaSelection(next.slice(1),[picture(8)],'image')
  assert.deepEqual(reselected.map(item=>item.id),[2,1,8])
  assert.deepEqual(addMediaSelection([], [picture(2),track(3),track(1)],'audio'),[track(3),track(1)])
})

test('a selection never grows past the media batch limit',()=>{
  const batch=Array.from({length:510},(_,i)=>picture(i+1))
  const chosen=addMediaSelection(batch.slice(0,490),batch.slice(488),'image')
  assert.equal(chosen.length,500)
  assert.equal(chosen.at(-1)!.id,500)
})

test('a gallery append creates one history entry and leaves original framing, text and order intact',()=>{
  const first={src:'/images/coast.webp',alt:'Coast',caption:'Original',photo:{focus:[25,75]}}
  const gallery={id:'gallery',type:'gallery',items:[structuredClone(first)]}
  const history:BlockItem[][]=[]
  const remember=()=>history.push(structuredClone(gallery.items))
  assert.equal(applyBlockMedia(gallery,[picture(5),picture(3)],undefined,remember),true)
  assert.deepEqual(history,[[first]])
  assert.deepEqual(gallery.items,[first,{src:picture(5).src,alt:'Alternative 5',caption:'Caption 5'},
    {src:picture(3).src,alt:'Alternative 3',caption:'Caption 3'}])
  assert.ok(validBlock(gallery,mediaURL))
  assert.ok(applyBlockMedia(gallery,picture(1),0,remember))
  assert.equal(gallery.items.length,3)
  assert.deepEqual(gallery.items[0].photo,first.photo)
})

test('playlist batches are atomic and single replacements keep artist credits',()=>{
  const list={id:'playlist',type:'playlist',items:new Array<BlockItem>()}
  let edits=0
  const choose=(selection:MediaItem|MediaItem[],index?:number)=>applyBlockMedia(list,selection,index,()=>edits++)
  assert.equal(choose([]),false)
  assert.equal(choose([track(1),picture(3)]),false)
  assert.equal(applyBlockMedia({id:'image',type:'image'},[picture(1)],undefined,()=>edits++),false)
  assert.equal(edits,0)
  assert.equal(list.items.length,0)
  assert.ok(choose([track(7),{...track(4),title:'',name:'Demo.wav'}]))
  assert.equal(edits,1)
  assert.deepEqual(list.items.map(i=>i.title),['Song 7','Demo.wav'])
  list.items[0].artist='Soloist'
  assert.ok(choose(track(8),0))
  assert.deepEqual(list.items[0],{src:track(8).src,title:'Song 8',artist:'Soloist'})
  assert.ok(validBlock(list,mediaURL))
})
