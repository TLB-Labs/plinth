import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { inspectPhoto, photoDimensions } from '../../public/media/media.ts'

const fixture=()=>sharp({create:{width:320,height:180,channels:4,background:{r:80,g:70,b:120,alpha:0.5}}})
const inspect=(bytes:Buffer|string)=>inspectPhoto(new File([typeof bytes==='string'?bytes:new Uint8Array(bytes)],'untrusted.jpg',{type:'image/jpeg'}))

test('bounded photo inspection identifies still formats from bytes, independently of filename and MIME',async()=>{
  for(const [format,data] of [
    ['JPEG',await fixture().jpeg({progressive:true}).toBuffer()],
    ['PNG',await fixture().png().toBuffer()],
    ['WebP',await fixture().webp().toBuffer()],
    ['WebP',await fixture().webp({lossless:true}).toBuffer()],
    ['WebP',await fixture().removeAlpha().webp().toBuffer()]
  ] as const) {
    assert.deepEqual(await inspect(data),{type:format,width:320,height:180,reason:'',original:true})
  }
})

test('animated and potentially animated sources never enter the still-photo conversion path',async()=>{
  const webp=await fixture().webp().toBuffer()
  webp[20]|=2
  const png=await fixture().png().toBuffer()
  const acTL=Buffer.alloc(20)
  acTL.writeUInt32BE(8)
  acTL.write('acTL',4)
  assert.match((await inspect(Buffer.concat([png.subarray(0,33),acTL,png.subarray(33)]))).reason,/Animated PNG/)
  assert.match((await inspect(webp)).reason,/Animated WebP/)
  assert.match((await inspect(await fixture().gif().toBuffer())).reason,/may be animated/)
  await assert.rejects(inspect(await fixture().avif().toBuffer()),/still AVIF/)
})

test('oversized, unknown and truncated inputs fail before decoding and byte reads are bounded',async()=>{
  const png=await fixture().png().toBuffer()
  const file={size:9*1024*1024,slice:(start?:number,end?:number)=>{
    assert.equal(start,0)
    assert.equal(end,512*1024)
    return new Blob([new Uint8Array(png)])
  }}
  assert.equal((await inspectPhoto(file)).original,false)
  await assert.rejects(inspectPhoto({size:33*1024*1024,slice(){throw Error('Unexpected read')}}),/32 MiB/)
  png.writeUInt32BE(15000,16)
  assert.match((await inspect(png)).reason,/12,000 px/)
  png.writeUInt32BE(2400,20)
  assert.match((await inspect(png)).reason,/32 megapixels/)
  png.writeUInt32BE(10000,20)
  await assert.rejects(inspect(png),/64 megapixels/)
  await assert.rejects(inspect(png.subarray(0,33)),/incomplete/)
  await assert.rejects(inspect('<svg></svg>'),/Unrecognized/)
})

test('preparation limits dimensions and area while preserving aspect ratio without enlargement',()=>{
  assert.deepEqual(photoDimensions(800,400,2048),{width:800,height:400})
  assert.deepEqual(photoDimensions(4000,3000,1920),{width:1920,height:1440})
  assert.deepEqual(photoDimensions(3000,4000,1000),{width:1000,height:1333})
  assert.deepEqual(photoDimensions(8000,10,32),{width:32,height:1})
  assert.throws(()=>photoDimensions(4000,4000,4000),/12 megapixels/)
  assert.throws(()=>photoDimensions(160,9600,160),/8,192 px/)
})
