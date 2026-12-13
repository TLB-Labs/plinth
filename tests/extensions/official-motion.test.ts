import assert from 'node:assert/strict'
import test from 'node:test'
import PlinthMotion from '../../plugins/official/PlinthMotion.ts'
import {maxModelBytes,validModel} from '../../plugins/official/glb.ts'
import {block,starter} from '../../public/blocks/model.ts'
import {renderPage} from '../../public/site/render.ts'

function render(values:Record<string,string>,edit=false) {
  const site=starter()
  site.plugins=['PlinthMotion']
  const model=block('plugin-PlinthMotion',{values,mobile:{values:{height:'280',background:'#303030'}}})
  return renderPage(site,{title:'Object',children:[model]},{PlinthMotion},edit)
}

test('Motion publishes a static, accessible poster and keeps model downloads out of the markup',()=>{
  const html=render({model:'/uploads/studio.glb',poster:'/images/coast.webp',description:'Glass & "steel"'})
  assert.match(html,/aria-label="Glass &amp; &quot;steel&quot;"/)
  assert.match(html,/loading="lazy" src="\/images\/coast.webp"/)
  assert.match(html,/data-plinth-mount="\/plugins\/PlinthMotion.js"/)
  assert.match(html,/&quot;model&quot;:&quot;\/uploads\/studio.glb&quot;/)
  assert.doesNotMatch(html,/(src|href)="[^"]*\.glb"|<canvas|<button/)
  assert.match(html,/--plinth-field-height:280px/)
  assert.match(html,/--plinth-field-background:#303030/)
  const editor=render({shape:'coil'},true)
  assert.match(editor,/aria-label="Twisted coil"/)
  assert.match(editor,/<ellipse/)
  assert.doesNotMatch(editor,/data-plinth-mount/)
})

test('Motion ignores remote and invalid shortcode values and escapes the model description',()=>{
  const html=render({model:'/uploads/../escape.glb',poster:'https://outside.test/photo.png',
    color:'red;background:url(https://outside.test)',height:'0px;',description:'"><script>alert(1)</script>'})
  assert.doesNotMatch(html,/outside\.test|escape\.glb|<script>|<img/)
  assert.match(html,/--motion-height:460px/)
  assert.match(html,/&lt;script&gt;/)
  assert.match(render({model:'https://outside.test/file.glb'}),/aria-label="Orbital rings"/)
})

// One indexed, textured triangle with a parent transform, as in a static Blender export.
const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')
const geometry=Buffer.from(new Float32Array([
  -1,-1,0,1,-1,0,0,1,0, 0,0,1,0,0,1,0,0,1, 0,0,1,0,.5,1
]).buffer)
const binary=Buffer.concat([geometry,Buffer.from([0,0,1,0,2,0,0,0]),image])
const primitive={attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2},indices:3,material:0}
const doc={
  asset:{version:'2.0',generator:'Blender export fixture'},scene:0,scenes:[{nodes:[0]}],
  nodes:[{name:'Root',children:[1],translation:[0,1,0]},{mesh:0,name:'Triangle'}],
  meshes:[{primitives:[primitive]}],buffers:[{byteLength:binary.length}],
  bufferViews:[{buffer:0,byteLength:36,target:34962},{buffer:0,byteOffset:36,byteLength:36,target:34962},
    {buffer:0,byteOffset:72,byteLength:24,target:34962},{buffer:0,byteOffset:96,byteLength:6,target:34963},
    {buffer:0,byteOffset:104,byteLength:image.length}],
  accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3',min:[-1,-1,0],max:[1,1,0]},
    {bufferView:1,componentType:5126,count:3,type:'VEC3'},{bufferView:2,componentType:5126,count:3,type:'VEC2'},
    {bufferView:3,componentType:5123,count:3,type:'SCALAR'}],
  images:[{bufferView:4,mimeType:'image/png'}],textures:[{source:0,sampler:0}],samplers:[{magFilter:9729}],
  materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0},metallicFactor:0,roughnessFactor:.6}}]
}

function glb(overrides:Record<string,unknown>={},bin=binary) {
  const json=JSON.stringify({...doc,...overrides})
  const chunk=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4))
  const file=Buffer.alloc(28+chunk.length+Math.ceil(bin.length/4)*4)
  file.write('glTF')
  file.writeUInt32LE(2,4)
  file.writeUInt32LE(file.length,8)
  file.writeUInt32LE(chunk.length,12)
  file.write('JSON',16)
  chunk.copy(file,20)
  file.writeUInt32LE(file.length-28-chunk.length,20+chunk.length)
  file.write('BIN\0',24+chunk.length)
  bin.copy(file,28+chunk.length)
  return file
}

test('GLB accepts a local static scene and rejects resource references and malformed chunks',()=>{
  const model=glb()
  assert.equal(validModel(model),true)
  assert.equal(validModel(model.subarray(0,-1)),false)
  assert.equal(validModel(Buffer.alloc(maxModelBytes+1)),false)
  for(const bad of [
    {asset:{version:'1.0'}},{buffers:[{byteLength:binary.length,uri:'part.bin'}]},
    {images:[{uri:'https://outside.test/texture.png'}]},{extras:{source:'https://outside.test/source'}},
    {images:[{uri:'data:image/png;base64,AAAA'}]},{extensionsUsed:['KHR_draco_mesh_compression']},
    {animations:[{}]},{skins:[{}]},{textures:[{source:7}]},{materials:[{normalTexture:{index:7}}]},
    {images:[{bufferView:4,mimeType:'image/jpeg'}]},{bufferViews:[{buffer:0,byteLength:9000},...doc.bufferViews.slice(1)]}
  ]) assert.equal(validModel(glb(bad)),false,JSON.stringify(bad))
})

test('GLB bounds decoded textures, graph expansion, draw calls and binary geometry',()=>{
  const tooWide=Buffer.from(binary)
  tooWide.writeUInt32BE(4097,104+16)
  assert.equal(validModel(glb({},tooWide)),false)
  const index=Buffer.from(binary)
  index.writeUInt16LE(3,96)
  assert.equal(validModel(glb({},index)),false)
  const nonFinite=Buffer.from(binary)
  nonFinite.writeFloatLE(Infinity,0)
  assert.equal(validModel(glb({},nonFinite)),false)
  for(const nodes of [
    [{children:[0]}],[{children:[1,1]},{mesh:0}],[{children:[2]},{mesh:0}],
    Array.from({length:33},(_,i)=>i===32?{mesh:0}:{children:[i+1]}),
    [{children:[1,2]},{mesh:0},{children:[1]}]
  ]) assert.equal(validModel(glb({nodes})),false)
  const many={nodes:[{children:[1,2]},{mesh:0},{mesh:0}],meshes:[{primitives:Array(129).fill(primitive)}]}
  assert.equal(validModel(glb(many)),false)
  for(const field of [{sparse:{}},{count:9000000},{bufferView:9},{byteOffset:1},{count:4}]) {
    assert.equal(validModel(glb({accessors:[{...doc.accessors[0],...field},...doc.accessors.slice(1)]})),false)
  }
})
