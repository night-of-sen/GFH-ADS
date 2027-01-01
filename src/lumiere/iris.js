// The iris is made of overlapping, curved vanes. Shape and reflections evolve together.
export function makeIris(T, group, shared, k, lightDevice) {
 const TAU=2*Math.PI
 const mineral=new T.Color()
 const tint=[0x81b9ff,0x6884ff,0x23badf,0x19c9b2,0xffad58,0x8e7bfc,0xff9272,0x5e98f0]
 const uniforms={...shared,mineral:{value:mineral}, bloom:{value:0}, lift:{value:0}, phase:{value:0}, tick:{value:0}, chapter:{value:0}}
 const carrier=new T.Group()
 group.add(carrier)
 const head=`
 uniform vec3 mineral;uniform float tick,bloom,lift,phase,chapter;
 varying vec3 n,eye,pos;
 varying vec2 uv0;
 varying float angle;
 `
 const optics=`
 float sq(float x){return x*x;}
 float peak(float x,float w){return exp(-sq(x/w));}
 float light(float a,float f){return pow(max(cos(a),.0),f);}
 vec3 film(float a) {
  vec3 colors=mix(vec3(.009,.038,.48),vec3(.021,.47,1.),.5+.5*sin(a*2.+.25));
  colors=mix(colors,vec3(.24,.14,.98),smoothstep(.05,1.,sin(a*3.+.15)));
  colors=mix(colors,vec3(1.,.49,.31),light(a*2.-2.7,5.));
  return mix(colors,mineral*(.67+.33*cos(a*3.)),step(.5,chapter)*(.36+.2*cos(a*2.)));
 }
 float cover(float d,float w){
  float aa=max(fwidth(d)*.6,.0001);
  return (1.-smoothstep(w-aa,w+aa,abs(d)))*min(1.,w/aa);
 }
 `
 const count=52
 const geometry=new T.PlaneGeometry(1,1,lightDevice?28:42,lightDevice?6:10)
 const vanes=new T.InstancedMesh(geometry,new T.ShaderMaterial({
  uniforms,side:T.DoubleSide,
  vertexShader:head+`
  attribute float blade;
  vec3 surface(float start,vec2 st){
   float s=st.x,f=st.y;
   float swirl=start+phase*.55;
   float a=start+(.83+.094*sin(swirl*3.)-.73*bloom)*(s-.5)+(.158-.065*bloom)*f+lift*(s-.5)*.24;
   float wave=sin(3.*swirl+.7)+.35*sin(4.*swirl-1.4);
   float span=.944+.158*wave+.085*sin(swirl*2.+tick*.25);
   float r=2.53+span*s+.032*cos(3.*swirl)+.04*sin(3.14159*f)*s;
   float z=.41*sin(s*3.14159)+.128*cos(3.*swirl)+.18*sin(2.*swirl+2.*s);
   z+=.155*(1.-f)+.043*sin(3.14159*f)+.053*s;
   z+=lift*(.85*sin(4.*swirl)+.4-f);
   r+=bloom*(s*(.63+.24*sin(swirl*5.))+.035);
   z+=bloom*(-.36+cos(swirl*5.)*.48*s+.45*(1.-f));
   r+=lift*(.17+.21*s);
   return vec3(r*cos(a),r*sin(a),z);
  }
  void main(){
   vec3 here=surface(blade,uv),d1=surface(blade,uv+vec2(.0007,0.)),d2=surface(blade,uv+vec2(0.,.0007));
   n=normalMatrix*normalize(cross(d1-here,d2-here));
   pos=here;uv0=uv;angle=blade;
   vec4 mv=modelViewMatrix*vec4(here,1.);
   eye=-mv.xyz; gl_Position=projectionMatrix*mv;
  }`,
  fragmentShader:head+optics+`
  void main(){
   float f=uv0.y,s=uv0.x;
   float a=angle+.67*s+tick*.10+.22*chapter;
   vec3 N=normalize(n),V=normalize(eye);
   vec3 R=reflect(-V,N);
   float nv=abs(dot(N,V));
   float wave=R.y*.37+R.z*.47+R.x*.71;
   float v=.5+.5*sin(a*3.-2.15*s+.42);
   float edge=1.-nv;
   float t=.54*wave+.73*s+.14*v+.05*f;
   vec3 base=film(a-.3+R.z*.41);
   vec3 c=mix(base*.10,base, .32+.72*smoothstep(.04,.92,s));
   c=mix(c,vec3(.89,.95,1.),.012+.17*v+.03*s);
   c*=.31+.68*(1.-smoothstep(.0,.79,f));
   c+=vec3(.19,.41,.64)*peak(t-.51,.12);
   c+=vec3(.63,.74,.84)*peak(t-.041,.041);
   c+=vec3(.91,.92,.96)*peak(t-.72,.034);
   c*=1.-.61*peak(t-.40,.045);
   c*=1.-.49*peak(s-.09,.074);
   c+=.31*peak(s-.18,.024);
   c+=.34*peak(s-.78,.15)*light(3.*a-.7,4.);
   c=mix(c,vec3(.53,.83,1.),.32*edge*edge);
   c*=1.-.22*peak(f-.085,.053);
   c=mix(c,vec3(1.,1.,1.),.83*cover(f,.042)+.32*cover(f-.11,.013));
   c=mix(c,vec3(.24,.48,.97),.45*cover(s-.975,.013));
   c+=.41*cover(s-1.,.025)+.21*peak(s-.9,.033)+.025*peak(f-.18,.18);
   c*=mix(vec3(.14,.47,.76),vec3(1.),smoothstep(.08,.53,abs(sin(a*1.5+.18))));
   c+=vec3(.89,.77,.49)*light(3.*a-2.13,12.)*peak(s-.4,.14);
   gl_FragColor=vec4(max(c,vec3(0.)),1.);
   #include <colorspace_fragment>
  }`
 }),count)
 geometry.setAttribute('blade',new T.InstancedBufferAttribute(Float32Array.from({length:count},(_,i)=>i*TAU/count),1))
 vanes.frustumCulled=false;carrier.add(vanes)
 // A polished continuous interior under the articulated surfaces.
 function rib(r,radius,depth,kind,oblate=1){
  const material=new T.ShaderMaterial({uniforms:{...uniforms,ribKind:{value:kind}},
   vertexShader:head+`
    void main(){
     uv0=uv;n=normalMatrix*normal;
     vec4 p=modelViewMatrix*vec4(position,1.);
     eye=-p.xyz;pos=position;gl_Position=projectionMatrix*p;
    }`,
   fragmentShader:head+optics+`
   uniform float ribKind;
   void main(){
    vec3 N=normalize(n),V=normalize(eye),R=reflect(-V,N);
    float edge=1.-abs(dot(N,V));
    float a=uv0.x*6.283185+tick*.11;
    float w=R.y*.53+R.z*.39+R.x*.16;
    float detail=1.-smoothstep(.017,.16,fwidth(w));
    vec3 ink=film(a+.85+R.y*.39);
    vec3 c=mix(ink*.31,vec3(.48,.69,1.),.5+.46*sin(6.*w+.51));
    c=mix(c,ink*.18,.64+.20*cos(w*4.));
    c+=vec3(.71,.89,1.)*(.92*peak(w+.32,.13)+.88*peak(w-.58,.067)+.87*peak(w+.62,.079)+.92*peak(w-.1,.056));
    c+=vec3(.12,.47,.83)*peak(w+.04,.14);
    c+=.77*pow(edge,2.8);
    if(ribKind>.5)c=mix(c,vec3(.86,.93,1.),.28);
    if(ribKind>1.5)c=mix(c,ink,.59);
    c=mix(mix(ink,vec3(.62,.85,1.),.53),c,detail);
    c+=light(a*3.+w*.37,12.)*.24;
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
   }`
  })
  let ring=k.add(new T.TorusGeometry(r,radius,lightDevice?12:32,lightDevice?208:336),material,0,0,depth)
  ring.scale.z=oblate
  return ring
 }
 rib(2.823,.342,-.105,0,1.34)
 rib(2.476,.038,.088,1,1.35)
 rib(2.427,.020,.034,2)
 rib(2.547,.039,.23,1,1.6)
 const wire=rib(3.618,.014,.01,1)
 const wire2=rib(3.781,.012,.06,2)
 const sphere=new T.SphereGeometry(1,40,24)
 let planets=[]
 for(let [a,r,size,tone,z] of [[.48,3.86,.136,'sapphire',.35],[.63,3.99,.054,'silver',.06],[2.41,3.72,.089,'silver',.4],[3.39,3.9,.155,'sapphire',.51],[3.6,3.9,.06,'brass',.48],[5.6,3.92,.091,'silver',.5],[1.03,3.7,.061,'brass',-.04],[2.94,4.23,.042,'silver',.3]]){
  const orb=k.add(sphere,k.gem(tone));orb.scale.setScalar(size)
  planets.push({a,r,z,orb})
 }
 const flares=[]
 for(let j=0;j<4;j++){
  const plane=new T.PlaneGeometry(1,1)
  const glint=new T.Mesh(plane,new T.ShaderMaterial({
   transparent:true,depthWrite:false,blending:T.AdditiveBlending,
   vertexShader:`varying vec2 p;void main(){
    p=position.xy*2.;
    vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);
    mv.xy+=position.xy*length(modelViewMatrix[0].xyz);gl_Position=projectionMatrix*mv;
   }`,
   fragmentShader:`varying vec2 p;void main(){
    vec2 a=abs(p);float d=length(a);
    float f=exp(-d*5.5)+exp(-d*3.6)*(exp(-121.*a.x)+exp(-125.*a.y))*2.;
    gl_FragColor=vec4(.84,.89,1.,f);
   }`
  }))
  glint.renderOrder=3;group.add(glint);flares.push(glint)
 }
 return (t,i,burst,focus,px,py,bloom=0)=>{
  uniforms.bloom.value=bloom
  uniforms.lift.value=burst*.95+focus*.18
  mineral.set(tint[i]);uniforms.tick.value=t;uniforms.chapter.value=i;uniforms.phase.value=t*.34+i*.65
  group.rotation.x=.044+.087*Math.cos(t*.49)-.093*py+.18*burst
  group.rotation.y=.215+.105*Math.sin(t*.39)+.17*px-.37*burst
  carrier.rotation.z=-.048*t-.45*i-.31*burst+.7*bloom
  wire.rotation.set(.015+.063*Math.sin(t*.26),.09,.2)
  wire2.rotation.set(.018+.11*Math.cos(t*.41),-.53-.13*Math.cos(t*.23),-.3)
  planets.forEach(({a,r,z,orb},j)=>{
   a+=t*.067+.055*Math.sin(t*.62+j*1.7)+burst*.82
   orb.position.set(r*Math.cos(a),r*Math.sin(a),z+.36*Math.sin(t*.64+j*.95))
  })
  flares.forEach((obj,j)=>{
   const a=j*1.68+.58+t*.19+i,r=2.585+.3*(j%2)
   obj.position.set(r*Math.cos(a),r*Math.sin(a),.86)
   obj.scale.setScalar(.5+1.65*Math.pow(.5+.5*Math.sin(t*2.1+4.7*j),4))
  })
 }
}
