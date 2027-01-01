// A neutral studio reflected in the instruments. The HDR softboxes have small dark flags between them.
export function studio(T,getRenderer,scene){
 function environment(){
  if(scene.environment)return
  const W=512,H=256,data=new Float32Array(W*H*4)
  for(let x=0;x<W;x++){
   const a=x/W*2*Math.PI,base=Math.cos(3*a),cool=base*.13+.17
   const left=Math.cos(a*4+.4)>.84,right=Math.cos(a*4+.095)>.987,top=Math.sin(a*6+.6)>.984
   for(let y=0;y<H;y++){
    const h=y/H*2-1,j=4*(y*W+x)
    let v=.26+.34*h+.11*base
    if(h<-.05)v=.13+.68*(-h)
    if(h>.38)v=1.44
    if(Math.abs(h-.05)<.055)v=.035
    if(left&&h>-.73)v=2.9
    if(right&&h>-.4&&h<.66)v=.04
    if(top&&h>.0)v=4.
    if(h<-.25&&h>-.48)v=.095
    if(h<-.65)v=1.4
    data[j]=v*(.93-cool);data[j+1]=v*(.99-cool*.3);data[j+2]=v*1.09;data[j+3]=1
   }
  }
  const env=new T.DataTexture(data,W,H,T.RGBAFormat,T.FloatType);env.mapping=T.EquirectangularReflectionMapping;env.needsUpdate=true
  const gen=new T.PMREMGenerator(getRenderer())
  const target=gen.fromEquirectangular(env);scene.environment=target.texture;gen.dispose();env.dispose()
  return target
 }
 function gem(name){return materials[name]}
 const sun=(color,x,y,z,intensity)=>{
  const l=new T.DirectionalLight(color,intensity);l.position.set(x,y,z);scene.add(l)
 }
 sun(0xfff6ec,-4,7,4,1.79);sun(0xddeaff,4,1,2,.78);sun(0xffe3bc,-3,1,-6,2.1)
 const mat=(color,metalness,roughness,envMapIntensity=1,props={})=>new T.MeshStandardMaterial({color,metalness,roughness,envMapIntensity,...props})
 const materials={
  blue:mat(0x094ad7,.39,.24,.72),silver:mat(0xe9f2ff,.96,.145,1.04),
  ice:mat(0x92c6ff,.34,.22,.7),paper:mat(0xfffdf7,.045,.52,.57),
  ink:mat(0x122855,.46,.32,.56),amber:mat(0xff7713,.32,.24,.69),
  glass:mat(0x93ccfd,.36,.1,1.5,{transparent:true,opacity:.35,depthWrite:false}),
  titanium:mat(0x8897b2,.93,.22,.95), enamel:mat(0xf7fbff,.52,.19,.79),
  sapphire:mat(0x0f5df3,.77,.139,1.26),brass:mat(0xffba73,.88,.18,1)
 }
 function kit(group){
  function add(g,m,x=0,y=0,z=0,parent=group){
   const obj=new T.Mesh(g,typeof m==='string'?materials[m]:m)
   parent.add(obj);obj.position.set(x,y,z);return obj
  }
  function box(w,h,d,r,m,x=0,y=0,z=0,parent=group){
   r=Math.min(r,w*.499,h*.499,d*.499)
   if(!r)return add(new T.BoxGeometry(w,h,d),m,x,y,z,parent)
   const g=new T.BoxGeometry(w,h,d,11,11,11),p=g.attributes.position,n=g.attributes.normal
   const half=new T.Vector3(w/2,h/2,d/2),q=new T.Vector3(),b=q.clone()
   for(let i=0;i<p.count;i++){
    q.fromBufferAttribute(p,i)
    for(let k of ['x','y','z']){
     let a=Math.sign(q[k]),l=Math.abs(q[k])/half[k];b[k]=a*(half[k]-r);q[k]=a*Math.max(0,(11*l-1)/10)
    }
    q.normalize();n.setXYZ(i,q.x,q.y,q.z);q.multiplyScalar(r).add(b);p.setXYZ(i,q.x,q.y,q.z)
   }
   return add(g,m,x,y,z,parent)
  }
  return {T,group,add,box,materials,gem}
 }
 return {kit,materials,environment}
}
