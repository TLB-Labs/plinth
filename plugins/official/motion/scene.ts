import {
  Box3,DirectionalLight,Group,LoadingManager,Mesh,MeshStandardMaterial,PerspectiveCamera,
  PMREMGenerator,Scene,SphereGeometry,Texture,TorusGeometry,TorusKnotGeometry,Vector3,WebGLRenderer
} from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {validModel,maxModelBytes} from '../glb.ts'

async function localModel(path:string,signal:AbortSignal) {
  if(!/^\/uploads\/[\w-]+\.glb$/.test(path)) throw Error('Choose a local GLB.')
  const response=await fetch(path,{signal,mode:'same-origin',redirect:'error'})
  if(!response.ok || Number(response.headers.get('content-length'))>maxModelBytes) throw Error('Cannot load model.')
  const bytes=await response.arrayBuffer()
  if(!validModel(new Uint8Array(bytes))) throw Error('Unsupported GLB.')
  const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js')
  signal.throwIfAborted()
  const manager=new LoadingManager()
  // The loader creates object URLs for textures stored inside the binary chunk.
  manager.setURLModifier(url=>{
    if(!url.startsWith('blob:')) throw Error('External model resources are disabled.')
    return url
  })
  return (await new GLTFLoader(manager).parseAsync(bytes,'')).scene
}

function sculpture({shape,color,finish}:Record<string,string>) {
  const material=new MeshStandardMaterial({
    color,metalness:finish==='metal'?0.91:finish==='clay'?0:0.32,roughness:finish==='metal'?0.18:finish==='clay'?0.87:0.31
  })
  const group=new Group()
  if(shape==='knot') {
    group.add(new Mesh(new TorusKnotGeometry(.84,.26,224,36),material))
  } else if(shape==='coil') {
    const ring=new TorusGeometry(1,.072,18,96)
    for(let i=0;i<11;i++) {
      const loop=new Mesh(ring,material)
      loop.scale.y=.55
      loop.rotation.set(Math.PI/2,0,i*.24)
      loop.position.y=(i-5)*.157
      group.add(loop)
    }
    group.rotation.set(.35,-.2,-.32)
  } else {
    const accent=new MeshStandardMaterial({color:0xf4c799,metalness:.8,roughness:.22})
    group.add(new Mesh(new SphereGeometry(.49,64,40),material))
    for(let i=0;i<3;i++) {
      const radius=.74+i*.21
      const ring=new Mesh(new TorusGeometry(radius,i===1?0.025:0.055,24,128),i===1?accent:material)
      ring.rotation.set(.77-i*.72,.26+i*.52,i*.58)
      const bead=new Mesh(new SphereGeometry(i===1?0.13:0.09,32,24),accent)
      bead.position.set(Math.cos(i*2.6)*radius,Math.sin(i*2.6)*radius,0)
      ring.add(bead)
      group.add(ring)
    }
    group.rotation.z=-.52
  }
  return group
}

export async function createScene(canvas:HTMLCanvasElement,options:Record<string,string>,signal:AbortSignal) {
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'})
  if(!context) throw Error('WebGL unavailable.')
  const renderer=new WebGLRenderer({canvas,context,alpha:true,antialias:true})
  const scene=new Scene()
  const camera=new PerspectiveCamera(34,1,.05,30)
  const pivot=new Group()
  scene.add(pivot)
  let lighting:ReturnType<PMREMGenerator['fromScene']>|undefined
  function dispose() {
    pivot.traverse(node=>{
      if(!(node instanceof Mesh)) return
      node.geometry.dispose()
      for(const material of Array.isArray(node.material)?node.material:[node.material]) {
        for(const value of Object.values(material)) if(value instanceof Texture) {
          value.dispose()
          if(typeof ImageBitmap!=='undefined' && value.image instanceof ImageBitmap) value.image.close()
        }
        material.dispose()
      }
    })
    lighting?.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
  try {
    const model=options.model?await localModel(options.model,signal):sculpture(options)
    pivot.add(model)
    signal.throwIfAborted()
    const bounds=new Box3().setFromObject(model,true)
    const size=bounds.getSize(new Vector3())
    const width=Math.max(size.x,size.y,size.z)
    if(!Number.isFinite(width) || width<=0) throw Error('Empty model.')
    model.position.sub(bounds.getCenter(new Vector3()))
    pivot.scale.setScalar(2/width)
    const studio=new RoomEnvironment()
    const generator=new PMREMGenerator(renderer)
    try {
      lighting=generator.fromScene(studio,.04)
      scene.environment=lighting.texture
    } finally {
      studio.dispose()
      generator.dispose()
    }
    const key=new DirectionalLight(0xfff6ef,1.65)
    key.position.set(-3,5,4)
    scene.add(key)
    function resize() {
      const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight)
      renderer.setPixelRatio(Math.min(devicePixelRatio,2,2048/Math.max(w,h)))
      renderer.setSize(w,h,false)
      camera.aspect=w/h
      camera.position.z=4.45/Math.min(1,camera.aspect)
      camera.updateProjectionMatrix()
    }
    function draw(yaw:number,tilt:number,zoom:number) {
      pivot.rotation.set(tilt,yaw,0)
      camera.zoom=zoom
      camera.updateProjectionMatrix()
      renderer.render(scene,camera)
    }
    return {resize,draw,dispose}
  } catch(error) {
    dispose()
    throw error
  }
}
