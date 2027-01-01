// Use the same studio lighting and 52 moving glass vanes as the main Ads exhibit.
// Keep this module behind the directory's dynamic import.
import {
  AdditiveBlending, BoxGeometry, Color, DataTexture, DirectionalLight, DoubleSide,
  EquirectangularReflectionMapping, FloatType, Group, InstancedBufferAttribute, InstancedMesh,
  LatheGeometry, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, PMREMGenerator,
  RGBAFormat, ShaderMaterial, SphereGeometry, TorusGeometry, Vector2, Vector3,
  WebGLRenderer, PerspectiveCamera, Scene
} from 'three'
import { studio } from './studio.js'
import { makeIris } from './iris.js'
import { megaphone } from './megaphone.js'

const T = {
  AdditiveBlending, BoxGeometry, Color, DataTexture, DirectionalLight, DoubleSide,
  EquirectangularReflectionMapping, FloatType, Group, InstancedBufferAttribute, InstancedMesh,
  LatheGeometry, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, PMREMGenerator,
  RGBAFormat, ShaderMaterial, SphereGeometry, TorusGeometry, Vector2, Vector3
}

export function mountScene(canvas, context) {
  const renderer = new WebGLRenderer({canvas, context, alpha:true, antialias:true})
  const scene = new Scene(), lens = new PerspectiveCamera(47.5, 1, .2, 40)
  const ring = new Group(), body = new Group()
  const compact = matchMedia('(pointer:coarse)').matches
  lens.position.set(0,.05,10)
  scene.add(ring,body)
  const atelier = studio(T,()=>renderer,scene)
  const environment = atelier.environment()
  const horn = megaphone(atelier.kit(body))
  const blades = makeIris(T,ring,{},atelier.kit(ring),compact)
  body.scale.setScalar(1.03)
  body.position.set(0,0,.1)
  let raf=0,last=0,time=.75,spin=0,open=false,running=false,disposed=false
  let spread=0,turn=0
  function draw() {
    body.rotation.y = turn + Math.cos(time*.46)*.1
    body.position.y = .042*Math.sin(time*1.2)
    blades(time,4,0,0,Math.sin(turn)*.7,0,spread*.65)
    ring.rotation.z = turn*.14
    horn(time,0,spread*.66)
    renderer.render(scene,lens)
  }
  function resize(){
    const n=Math.min(compact?760:1152,Math.round(canvas.clientWidth*Math.min(2.6,Math.max(1.7,devicePixelRatio))))
    if(n<=0||disposed)return
    if(canvas.width!==n)renderer.setSize(n,n,false)
    draw()
  }
  function tick(now){
    if(disposed||!running)return
    raf=requestAnimationFrame(tick)
    if(now-last < (compact?31:22))return
    const dt=Math.min(.06,(now-last)/1000)
    last=now
    time+=dt
    turn+=(spin-turn)*(1-Math.exp(-10*dt))
    spread+=(Number(open)-spread)*(1-Math.exp(-4*dt))
    draw()
  }
  const observer=new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  function pause(){
    cancelAnimationFrame(raf)
    running=false
  }
  return {
    animate(enabled){
      if(!enabled)pause()
      else if(!running){running=true;last=performance.now();raf=requestAnimationFrame(tick)}
    },
    rotate(by){
      spin+=by
      if(!running){turn=spin;draw()}
    },
    expand(on){
      open=on
      if(!running){spread=Number(open);draw()}
    },
    dispose(){
      disposed=true
      pause()
      observer.disconnect()
      const assets=new Set()
      scene.traverse(node=>{
        if(node.geometry)assets.add(node.geometry)
        if(node.material)assets.add(node.material)
        if(node.isInstancedMesh)node.dispose()
      })
      for(const asset of assets)asset.dispose()
      environment?.dispose()
      renderer.dispose()
    }
  }
}
