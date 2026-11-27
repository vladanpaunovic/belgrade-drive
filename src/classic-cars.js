import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { vehicleSpecs } from './vehicles.js';

const shapes = {
  fica: {
    base: [[-.5,.73,.07,.36],[-.43,.94,.05,.50],[-.28,1,0,.55],[.20,1,0,.54],[.39,.91,.05,.49],[.5,.72,.10,.36]],
    glass: [[-.34,.72,.91,.53],[-.19,.86,1,.54],[.06,.87,1,.54],[.23,.72,.70,.54]],
    roof: [[-.22,.65,.93,.89],[-.17,.77,1,.94],[.045,.78,1,.95],[.12,.70,.93,.88]],
    headlamp:'round', dash:'cream', trim:.033, wheel:.245, paint:'#bfa77a',
  },
  stojadin: {
    base: [[-.5,.88,.09,.46],[-.40,1,.018,.57],[.25,1,0,.57],[.44,.985,.025,.52],[.5,.90,.05,.45]],
    glass: [[-.40,.87,.58,.54],[-.23,.84,.97,.55],[.07,.82,.97,.55],[.255,.97,.56,.54]],
    roof: [[-.255,.83,.935,.88],[-.209,.84,1,.95],[.065,.81,1,.94],[.116,.79,.94,.864]],
    headlamp:'round', dash:'black', trim:.024, wheel:.28, paint:'#777b47',
  },
  florida: {
    base: [[-.5,.88,.10,.50],[-.40,.99,.035,.58],[.04,1,0,.57],[.28,1,0,.53],[.44,.97,.04,.47],[.5,.84,.08,.41]],
    glass: [[-.45,.89,.54,.53],[-.22,.86,.945,.55],[.055,.83,.95,.53],[.29,.99,.49,.49]],
    roof: [[-.259,.79,.90,.84],[-.204,.83,.995,.92],[.054,.8,1,.935],[.125,.765,.91,.84]],
    headlamp:'wedge', dash:'charcoal', trim:.052, wheel:.285, paint:'#486775',
  },
};
const box = new THREE.BoxGeometry(1,1,1);
const brushed = new THREE.MeshStandardMaterial({color:'#aba9a0',metalness:.7,roughness:.27});
const rubber = new THREE.MeshStandardMaterial({color:'#181817',roughness:.87});
const dark = new THREE.MeshStandardMaterial({color:'#222222',roughness:.75});
const cloth = new THREE.MeshStandardMaterial({color:'#514744',roughness:.94});
const glass = new THREE.MeshPhysicalMaterial({color:'#92a3a5',transparent:true,opacity:.25,roughness:.19,metalness:.12,
  depthWrite:false,side:THREE.DoubleSide});
const warm = new THREE.MeshStandardMaterial({color:'#fff2cf',metalness:.19,roughness:.2,emissive:'#e2b47f',emissiveIntensity:.11});
const red = new THREE.MeshStandardMaterial({color:'#9b2926',roughness:.29,emissive:'#ff301d'});
const amber = new THREE.MeshStandardMaterial({color:'#bf701f',roughness:.35});
const meshes = new Map();
const pieces = [-1,-.78,0,.78,1];

function surface(slices,spec,upper,wheelRadius) {
  if (wheelRadius) {
    const original=slices;
    const first=original[0][0], last=original.at(-1)[0];
    const samples=Math.ceil((last-first)*spec.length/.035);
    slices=Array.from({length:samples+1},(_,i)=>{
      const z=first+(last-first)*i/samples;
      const next=original.findIndex((slice,j)=>j>0 && slice[0]>=z-.000001);
      const [a,w1,h1,l1]=original[next-1], [b,w2,h2,l2]=original[next];
      const t=(z-a)/(b-a);
      const arch=wheelRadius+.035;
      const distance=Math.abs(Math.abs(z*spec.length)-spec.wheelbase/2);
      const skirt=distance<arch ? (wheelRadius+Math.sqrt(arch**2-distance**2))/spec.height : 0;
      const wide=THREE.MathUtils.lerp(w1,w2,t), high=THREE.MathUtils.lerp(h1,h2,t);
      return [z,wide,high,Math.min(high-.065,Math.max(THREE.MathUtils.lerp(l1,l2,t),skirt))];
    });
  }
  const points=[],indices=[];
  for(const [fraction,wide,high,low] of slices) {
    for (const lateral of pieces) {
      const taper=upper ? .028 : .063;
      const x=lateral * spec.width * wide/2;
      points.push(x, high*spec.height-Math.abs(lateral)**3*taper,fraction*spec.length);
    }
    points.push(spec.width*wide/2,low*spec.height,fraction*spec.length,
      -spec.width*wide/2,low*spec.height,fraction*spec.length);
  }
  const span=pieces.length+2;
  for(let i=1;i<slices.length;i++) for(let j=0;j<span;j++) {
    const a=(i-1)*span+j,b=(i-1)*span+(j+1)%span;
    indices.push(a,b,a+span,b,b+span,a+span);
  }
  for(let i=1;i<span-1;i++) indices.push(0,i+1,i,points.length/3-span,points.length/3-span+i,points.length/3-span+i+1);
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function part(group,material,x,y,z,w,h,d,geometry=box) {
  const mesh=new THREE.Mesh(geometry,material);
  mesh.position.set(x,y,z);
  mesh.scale.set(w,h,d);
  mesh.castShadow=material!==glass;
  mesh.receiveShadow=true;
  group.add(mesh);
  return mesh;
}

function template(model) {
  const spec=vehicleSpecs(model), shape=shapes[model];
  const {width:w,height:h,length:l,wheelbase}=spec;
  const d=l/2, lateral=w/2, radius=shape.wheel;
  const body=new THREE.Group();
  const paint=new THREE.MeshStandardMaterial({name:'Classic paint',color:shape.paint,roughness:.40,metalness:.39,side:THREE.DoubleSide});
  const trims=shape.dash==='cream'?brushed:dark;
  part(body,paint,0,0,0,1,1,1,surface(shape.base,spec,false,radius));
  part(body,glass,0,0,0,1,1,1,surface(shape.glass,spec,true)).renderOrder=2;
  part(body,paint,0,0,0,1,1,1,surface(shape.roof,spec,true));
  const back= model==='fica'? .18*l : .16*l;
  const front= model==='fica'? .16*l : .19*l;
  for (const side of [-1,1]) {
    const x=side*lateral*.87;
    for (const [zFront,zRoof,yFront] of [[front,.08*l,.53*h],[-back,-.20*l,.54*h]]) {
      const from=new THREE.Vector3(x,yFront,zFront),to=new THREE.Vector3(x*.84,.91*h,zRoof);
      const strut=part(body,paint,0,0,0,.037,from.distanceTo(to),.036);
      strut.position.copy(from).lerp(to,.5);
      strut.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),to.sub(from).normalize());
    }
    if(model!=='fica') part(body,trims,x*.95,.735*h,-.055*l,.035,.34*h,.055);
    part(body,rubber,side*lateral,.42*h,-.03*l,.022,shape.trim,l*.65);
    part(body,brushed,side*lateral,.50*h,-.043*l,.027,.027,.11);
    if(model!=='fica') part(body,brushed,side*lateral,.50*h,-.19*l,.027,.027,.11);
    const mirror=part(body,trims,side*lateral*1.04,.65*h,.118*l,.13,.064,.082,new RoundedBoxGeometry(1,1,1,2,.18));
    mirror.rotation.y=side*.13;
    for(const forward of [-1,1]) {
      const wheel=new THREE.Group();
      wheel.position.set(side*lateral*.91,radius,forward*wheelbase/2);
      wheel.name=`wheel-${forward>0?'front':'rear'}-${side>0?'left':'right'}`;
      body.add(wheel);
      const round=new THREE.CylinderGeometry(1,1,1,20).rotateZ(Math.PI/2);
      part(wheel,rubber,0,0,0,.14,radius,radius,round);
      part(wheel,dark,side*.07,0,0,.023,radius*.73,radius*.73,round);
      part(wheel,brushed,side*.082,0,0,.023,radius*.48,radius*.48,round).name='hubcap';
      for(let i=0;i<5;i++) {
        const angle=i*Math.PI*2/5;
        part(wheel,dark,side*.096,Math.sin(angle)*radius*.32,Math.cos(angle)*radius*.32,.007,.024,.024,round);
      }
    }
  }
  const roundLamp=new THREE.CylinderGeometry(.5,.5,1,18).rotateX(Math.PI/2);
  const rounded=new RoundedBoxGeometry(1,1,1,2,.18);
  for(const end of [-1,1]) {
    const z=end*(d-.038);
    const wide=w*(model==='fica'?.80:.96);
    part(body,trims,0,.25,z,wide,model==='florida'?.138:.085,.095,rounded);
    part(body,rubber,0,.254,z+end*.053,wide*.85,.028,.023,rounded);
    for(const side of [-1,1]) {
      const x=side*w*.342;
      if (end===1) {
        const round=shape.headlamp==='round';
        part(body,trims,x,.47,z-.005,round?.224:.32,round?.22:.158,.052,round?roundLamp:rounded);
        part(body,warm,x,.47,z+.027,round?.183:.285,round?.181:.125,.027,round?roundLamp:rounded);
        if(!round) part(body,amber,x+side*.13,.46,z+.036,.06,.12,.027,rounded);
      } else {
        part(body,red,x,.45,z-.033,model==='fica'?.075:.254,model==='fica'?.19:.106,.028,rounded).name='brake lamp';
        part(body,amber,x+side*.03,.43,z-.051,.061,.041,.01,rounded);
      }
    }
  }
  if(model!=='fica') {
    part(body,dark,0,.467,d-.012,w*.49,.135,.024,rounded);
    for(let i=0;i<5;i++) part(body,trims,0,.416+i*.022,d+.005,w*.47,.009,.01);
  } else {
    for(let i=0;i<9;i++) part(body,dark,0,.52+i*.015,-d+.035,w*.36,.006,.019);
    part(body,brushed,0,.46,d-.005,.085,.052,.021,rounded);
  }
  const dash=new THREE.MeshStandardMaterial({color:shape.dash==='cream'?'#a99875':shape.dash==='black'?'#292424':'#3c4142', roughness:.72});
  part(body,dash,0,.73,.51,w*.87,.16,.23,rounded);
  part(body,dark,w*.21,.83,.45,.25,.10,.15,rounded);
  for(let dial=0;dial<2;dial++) part(body,brushed,w*.21+(dial-.5)*.106,.835,.371,.075,.068,.01,roundLamp);
  part(body,dark,w*.22,.713,.363,.046,.048,.23);
  const steering=new THREE.Mesh(new THREE.TorusGeometry(.16,.016,7,24),dark);
  steering.name='steering-wheel';
  steering.position.set(w*.22,.80,.27);
  steering.rotation.x=-.31;
  steering.castShadow=true;
  body.add(steering);
  part(steering,brushed,0,0,0,.25,.023,.018,rounded);
  for(const side of [-1,1]) {
    const x=side*w*.21;
    part(body,cloth,x,.395,-.13,.39,.17,.39,rounded);
    part(body,cloth,x,.633,-.27,.37,.49,.12,rounded).rotation.x=-.12;
    if(model==='florida') part(body,dark,x,.89,-.29,.23,.10,.115,rounded);
  }
  part(body,cloth,0,.45,-.52,w*.8,.12,.33,rounded);
  return body;
}

export const classicPaint = model => shapes[model]?.paint;

export function buildClassicCar(model, color = classicPaint(model)) {
  if(!meshes.has(model)) meshes.set(model,template(model));
  const spec=vehicleSpecs(model);
  const car=meshes.get(model).clone();
  car.name=spec.name;
  car.userData.driverSeat=[spec.width*.21,-.127,-.13];
  car.userData.plateMounts=[[.334,-spec.length/2-.057],[.334,spec.length/2+.029]];
  const wheels=[], brakeLights=[];
  const painted=car.children[0].material.clone();
  painted.color.set(color);
  car.traverse(object=>{
    if (object.name.startsWith('wheel-')) wheels.push(object);
    if (object.material?.name==='Classic paint') object.material=painted;
    if (object.name==='brake lamp') {
      object.material=object.material.clone();
      brakeLights.push(object.material);
    }
  });
  return { car,wheels,wheelRadius:shapes[model].wheel,setBraking(on){for(const light of brakeLights) light.emissiveIntensity=on?1.25:.16;} };
}
