// Both the upload path and the viewer accept this static, self-contained subset of GLB 2.0.
export const maxModelBytes=16*1024*1024
type Item=Record<string,unknown>
function check(ok:unknown):asserts ok {
  if(!ok) throw Error('Unsupported GLB')
}
function item(value:unknown):value is Item {
  return !!value && typeof value==='object' && !Array.isArray(value)
}
function rows(value:unknown,max:number) {
  check(Array.isArray(value) && value.length<=max && value.every(item))
  return value
}
function integer(value:unknown,max:number,min=0) {
  check(typeof value==='number' && Number.isInteger(value) && value>=min && value<=max)
  return value
}
function at<T>(list:T[],index:unknown) {
  return list[integer(index,list.length-1)]
}

const unsupported=new Set(['uri','extensions','extensionsUsed','extensionsRequired','sparse','skin','skins',
  'animations','targets','weights','camera','cameras','__proto__','constructor','prototype'])
function localTree(value:unknown,depth=0) {
  check(depth<=32)
  if(typeof value==='string') check(!/(?:\/\/|data:|blob:|file:)/i.test(value))
  if(typeof value==='number') check(Number.isFinite(value))
  if(value && typeof value==='object') for(const [key,child] of Object.entries(value)) {
    check(!unsupported.has(key))
    localTree(child,depth+1)
  }
}

function pixels(image:DataView,mime:unknown) {
  function area(w:number,h:number) {
    check(w>0 && w<=4096 && h>0 && h<=4096)
    return w*h
  }
  if(mime==='image/png') {
    check(image.getUint32(0)===0x89504e47 && image.getUint32(4)===0x0d0a1a0a &&
      image.getUint32(8)===13 && image.getUint32(12)===0x49484452)
    let data=false
    for(let i=33;i<image.byteLength;i+=12+image.getUint32(i)) {
      const type=image.getUint32(i+4)
      check(type!==0x6163544c) // Animated PNG
      if(type===0x49444154) data=true
      if(type===0x49454e44 && data && image.getUint32(i)===0 && i+12===image.byteLength) return area(image.getUint32(16),image.getUint32(20))
    }
  } else if(mime==='image/jpeg') {
    check(image.getUint16(0)===0xffd8 && image.getUint16(image.byteLength-2)===0xffd9)
    for(let i=2;i<image.byteLength;) {
      check(image.getUint8(i++)===0xff)
      while(image.getUint8(i)===0xff) i++
      const marker=image.getUint8(i++),length=image.getUint16(i)
      check(length>=2 && i+length<=image.byteLength && marker!==0xda)
      if(marker===0xc0 || marker===0xc1 || marker===0xc2) {
        check(length>=8)
        return area(image.getUint16(i+5),image.getUint16(i+3))
      }
      i+=length
    }
  }
  throw Error('Unsupported texture')
}

function validate(data:Uint8Array) {
  check(data.length<=maxModelBytes)
  const file=new DataView(data.buffer,data.byteOffset,data.byteLength)
  const uint=(offset:number)=>file.getUint32(offset,true)
  check(uint(0)===0x46546c67 && uint(4)===2 && uint(8)===data.length && uint(16)===0x4e4f534a)
  const length=uint(12),binary=28+length
  check(length<=1024*1024 && length%4===0 && uint(binary-4)===0x004e4942)
  const bytes=uint(binary-8)
  check(bytes%4===0 && binary+bytes===data.length)
  const doc:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data.subarray(20,binary-8)))
  check(item(doc) && item(doc.asset) && doc.asset.version==='2.0')
  localTree(doc)
  const buffer=rows(doc.buffers,1)[0]
  const size=integer(buffer.byteLength,bytes,Math.max(1,bytes-3))
  // Each view can cause a copy of its byte range, including when other views overlap.
  let allocated=0
  const views=rows(doc.bufferViews,2048).map(v=>{
    const offset=integer(v.byteOffset??0,size),length=integer(v.byteLength,size-offset,1)
    allocated+=length
    check(v.buffer===0 && allocated<=maxModelBytes*2)
    const stride=v.byteStride===undefined?0:integer(v.byteStride,252,4)
    check(stride%4===0)
    return {offset:binary+offset,length,stride}
  })
  let samples=0
  const accessors=rows(doc.accessors,2048).map(a=>{
    const view=at(views,a.bufferView)
    const count=integer(a.count,1500000,1),offset=integer(a.byteOffset??0,view.length)
    const type=a.componentType
    check(type===5121 || type===5123 || type===5125 || type===5126)
    const width=type===5121?1:type===5123?2:4
    const n=a.type==='SCALAR'?1:a.type==='VEC2'?2:a.type==='VEC3'?3:a.type==='VEC4'?4:0
    const stride=view.stride||width*n,start=view.offset+offset
    samples+=count*n
    check(n && samples<=8000000 && stride>=width*n && offset%width===0 && start%width===0 &&
      offset+(count-1)*stride+width*n<=view.length &&
      (!view.stride || (offset%stride+width*n<=stride && offset-offset%stride+count*stride<=view.length)))
    let max=-1
    if(n===1) {
      check(type!==5126 && !view.stride && !a.normalized)
      for(let i=0,p=start;i<count;i++,p+=stride) {
        max=Math.max(max,width===1?file.getUint8(p):width===2?file.getUint16(p,true):uint(p))
      }
    } else if(type===5126) {
      check(!a.normalized)
      for(let i=0,p=start;i<count;i++,p+=stride) {
        for(let j=0;j<n;j++) check(Number.isFinite(file.getFloat32(p+j*4,true)))
      }
    } else check(type!==5125 && a.normalized===true)
    return {count,type,n,max}
  })

  let decoded=0
  const images=rows(doc.images??[],8).map(image=>{
    const view=at(views,image.bufferView)
    const area=pixels(new DataView(data.buffer,data.byteOffset+view.offset,view.length),image.mimeType)
    decoded+=area
    check(decoded<=4096*4096)
    return area
  })
  const samplers=rows(doc.samplers??[],32)
  const textures=rows(doc.textures??[],16).map(texture=>{
    if(texture.sampler!==undefined) at(samplers,texture.sampler)
    return at(images,texture.source)
  })
  // Separate samplers can turn one large embedded image into several GPU textures.
  check(textures.reduce((sum,area)=>sum+area,0)<=4096*4096)
  const materials=rows(doc.materials??[],128)
  for(const material of materials) {
    const pbr=material.pbrMetallicRoughness??{}
    check(item(pbr))
    for(const map of [pbr.baseColorTexture,pbr.metallicRoughnessTexture,material.normalTexture,material.occlusionTexture,material.emissiveTexture]) {
      if(map===undefined) continue
      check(item(map))
      at(textures,map.index)
      integer(map.texCoord??0,1)
    }
  }

  const meshes=rows(doc.meshes,256).map(mesh=>{
    const parts=rows(mesh.primitives,256)
    check(parts.length)
    let vertices=0,indices=0
    for(const part of parts) {
      check((part.mode??4)===4 && item(part.attributes))
      if(part.material!==undefined) at(materials,part.material)
      const position=at(accessors,part.attributes.POSITION)
      for(const [name,index] of Object.entries(part.attributes)) {
        const attribute=at(accessors,index)
        check(position.count===attribute.count)
        if(name==='POSITION' || name==='NORMAL' || name==='TANGENT') {
          check(attribute.type===5126 && attribute.n===(name==='TANGENT'?4:3))
        } else if(name==='COLOR_0') check(attribute.n===3 || attribute.n===4)
        else check((name==='TEXCOORD_0' || name==='TEXCOORD_1') && attribute.n===2)
      }
      const order=part.indices===undefined?undefined:at(accessors,part.indices)
      if(order) check(order.n===1 && order.max<position.count)
      const count=order?.count??position.count
      check(count%3===0)
      vertices+=position.count
      indices+=count
    }
    return {vertices,indices,draws:parts.length}
  })
  const nodes=rows(doc.nodes,512),seen=new Set<Item>()
  let vertices=0,indices=0,draws=0
  function visit(ids:unknown,depth:number) {
    check(Array.isArray(ids) && depth<=32)
    for(const id of ids) {
      const node=at(nodes,id)
      check(!seen.has(node))
      seen.add(node)
      for(const [key,n] of Object.entries({translation:3,rotation:4,scale:3,matrix:16})) {
        const value=node[key]
        if(value!==undefined) check(Array.isArray(value) && value.length===n && value.every(Number.isFinite))
      }
      if(node.mesh!==undefined) {
        const mesh=at(meshes,node.mesh)
        vertices+=mesh.vertices
        indices+=mesh.indices
        draws+=mesh.draws
        check(vertices<=500000 && indices<=1500000 && draws<=256)
      }
      if(node.children!==undefined) visit(node.children,depth+1)
    }
  }
  const scene=at(rows(doc.scenes,1),doc.scene??0)
  visit(scene.nodes,1)
  check(draws>0 && seen.size===nodes.length)
}

export function validModel(data:Uint8Array) {
  try {
    validate(data)
    return true
  } catch {
    return false
  }
}
