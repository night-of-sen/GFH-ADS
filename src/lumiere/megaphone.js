// The Ads exhibit from the main site, in its own on-demand scene.
export function megaphone(kit) {
  const {T, group, add, box} = kit
  const {PI, sin, cos} = Math
  const root = new T.Group()
  group.add(root)
  function mount(parent, x=0, y=0, z=0) {
    const part = new T.Group()
    part.position.set(x,y,z)
    parent.add(part)
    return part
  }
  function coat(color, metalness, roughness, options={}) {
    return new T.MeshPhysicalMaterial({
      color, metalness, roughness, clearcoat:.65, clearcoatRoughness:.12, ...options
    })
  }
  const blue = coat(0x154cd8,.27,.215)
  const midnight = coat(0x0a245d,.44,.24)
  const pearl = coat(0xd6edff,.23,.23)
  const silver = coat(0xc9dcf6,.8,.16)
  const gold = coat(0xffa52b,.39,.2,{emissive:0xff6a05,emissiveIntensity:.24})
  // Radial profiles run along local +Y. Keep the two lips of a hollow part
  // in the same mesh for continuous specular highlights around the edge.
  function spin(parent, mat, profile, segments=112) {
    const path = profile.map(([r,h])=>new T.Vector2(r,h))
    return add(new T.LatheGeometry(path,segments),mat,0,0,0,parent)
  }
  function rim(parent, depth, radius, width, mat) {
    const ring = add(new T.TorusGeometry(radius,width,12,112),mat,0,depth,0,parent)
    ring.rotation.x = PI/2
  }
  function dot(parent, x, y, z, radius, mat) {
    return add(new T.SphereGeometry(radius,32,20),mat,x,y,z,parent)
  }

  // A forward-tilted horn with a rolled cobalt lip and a recessed driver.
  // The lathed exterior and inner reflector meet just under the rim.
  const axis = mount(root)
  axis.rotation.z=-PI/2
  const shell=mount(axis), lip=mount(axis), motor=mount(axis)
  spin(shell,pearl,[[0,-.65],[.455,-.65],[.465,-.6],[.477,-.5],[.50,-.35],
    [.553,-.13],[.622,.075],[.701,.269],[.81,.49],[.92,.68],[1.008,.808],
    [1.042,.854],[1.038,.884],[.97,.914],[.923,.834],[.842,.7],[.737,.494],
    [.639,.251],[.569,.039],[.507,-.22],[.438,-.432],[.32,-.47],[0,-.47]])
  spin(lip,blue,[[.957,.755],[1.01,.744],[1.073,.767],[1.111,.811],[1.126,.858],
    [1.126,.931],[1.113,.981],[1.071,1.02],[1.019,1.033],[.961,1.022],
    [.923,.994],[.913,.953],[.925,.898],[.957,.755]])
  rim(lip,.93,1.119,.023,silver)
  rim(lip,.796,1.054,.021,gold)
  rim(lip,1.019,.991,.016,'ice')
  spin(motor,midnight,[[0,-.37],[.377,-.37],[.35,-.17],[.296,.16],[.258,.459],[0,.459]],64)
  spin(motor,gold,[[.239,.369],[.27,.375],[.294,.401],[.305,.437],[.305,.493],
    [.29,.543],[.246,.573],[0,.573]],64)
  dot(motor,0,.563,0,.178,blue).scale.y=.29
  const tail=mount(axis)
  spin(tail,blue,[[0,-1.546],[.291,-1.546],[.394,-1.511],[.46,-1.444],[.513,-1.338],
    [.529,-1.209],[.529,-.731],[.512,-.635],[.445,-.6],[0,-.6]],88)
  rim(tail,-1.365,.473,.029,silver)
  rim(tail,-.733,.513,.033,midnight)
  rim(tail,-.653,.489,.043,gold)
  rim(tail,-.564,.465,.026,silver)
  const grip=mount(root,-.95,-.364)
  grip.rotation.z=.187
  box(.491,1.20,.433,.113,midnight,0,-.561,0,grip)
  box(.473,.877,.48,.102,blue,0,-.64,0,grip)
  box(.478,.102,.437,.05,gold,0,-1.088,0,grip)
  box(.199,.327,.29,.073,gold,.258,-.31,0,grip)
  for(const side of [-1,1]){
    const pin=dot(root,-1.033,0,side*.52,.127,silver)
    pin.scale.z=.34
    dot(root,-1.033,0,side*.56,.069,gold).scale.z=.39
  }
  const pulses=[.84,1.18,1.52].map((radius,i)=>{
    const wave=mount(root,.72,0,.23)
    const mat=[gold,blue,'ice'][i], half=.51, width=.061-.006*i
    const arc=add(new T.TorusGeometry(radius,width,12,36,half*2),mat,0,0,0,wave)
    arc.rotation.z=-half
    for(const s of [-1,1])dot(wave,radius*cos(half),s*radius*sin(half),0,width,mat)
    return wave
  })
  root.position.set(-.17,.122,-.12)
  return (t,focus=0,bloom=0)=>{
    root.rotation.set(.116+.035*sin(t*.64),-.588+.067*cos(t*.7)-.077*focus,.345+.043*sin(t*.91),'ZYX')
    lip.position.y=.44*bloom
    motor.position.y=.75*bloom
    tail.position.y=-.4*bloom
    grip.position.y=-.364-.55*bloom
    grip.position.x=-.95-.26*bloom
    pulses.forEach((wave,i)=>{
      const pulse=.5+.5*sin(t*3.9-i*1.13)
      wave.scale.setScalar(.959+.089*pulse+.04*focus)
      wave.position.x=.72+.077*pulse+.72*bloom
    })
  }
}
