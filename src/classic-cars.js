import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { vehicleSpecs } from './vehicles.js';
import { badgeFace, flutedLens, tintBody } from './vehicle-finish.js';

const shapes = {
  fica: {
    base: [[-.5,.67,.37,.19],[-.46,.81,.46,.16],[-.38,.93,.535,.137],[-.25,.99,.569,.134],
      [.17,1,.574,.134],[.33,.974,.545,.135],[.43,.887,.491,.147],[.5,.70,.406,.193]],
    rear: [[-.365,.86,.505],[-.202,.72,.925]],
    front: [[.218,.87,.538],[.117,.76,.923]],
    sides: [0,.47,1], windowRound: .29, roofCrown: .065, roofSweep: .046,
    dash: 'cream', trim: .021, wheel: .252, track: 1.15, tire: .136, shoulder: .091, sideBow: .18,
    plate: [[.35,-.008],[.302,.018]],
  },
  stojadin: {
    base: [[-.5,.89,.481,.158],[-.465,.97,.526,.137],[-.386,1,.582,.133],
      [.245,1,.582,.13],[.443,.995,.551,.134],[.5,.931,.489,.159]],
    rear: [[-.398,.93,.546],[-.241,.826,.966]],
    front: [[.235,.948,.553],[.072,.828,.975]],
    sides: [0,.19,.50,1], solidRearPillar: true, windowRound: .11, roofCrown: .025, roofSweep: .016,
    dash: 'black', trim: .016, wheel: .277, track: 1.31, tire: .145, shoulder: .066, sideBow: .089,
    plate: [[.515,-.016],[.332,.029]],
  },
  florida: {
    base: [[-.5,.914,.544,.278],[-.471,.986,.600,.231],[-.411,1,.610,.181],[-.36,1,.610,.134],
      [.13,1,.569,.132],[.253,1,.551,.130],[.436,.980,.499,.181],[.486,.921,.476,.236],[.5,.872,.450,.279]],
    rear: [[-.458,.958,.586],[-.306,.846,.952]],
    front: [[.248,.955,.533],[.088,.826,.963]],
    sides: [0,.257,.571,1], windowRound: .12, roofCrown: .036, roofSweep: .018,
    dash: 'charcoal', wheel: .286, track: 1.4, tire: .165, shoulder: .042, sideBow: .067, endRound: .090,
    plate: [[.535,-.028],[.360,.076]],
  },
};
const box = new THREE.BoxGeometry(1,1,1);
const brushed = new THREE.MeshStandardMaterial({color:'#aba9a0',metalness:.7,roughness:.27});
const rubber = new THREE.MeshStandardMaterial({name:'Rubber trim',color:'#181817',roughness:.87});
const dark = new THREE.MeshStandardMaterial({color:'#222222',roughness:.75});
const cloth = new THREE.MeshStandardMaterial({color:'#514744',roughness:.94});
const vinyl = new THREE.MeshStandardMaterial({color:'#46342b',roughness:.72});
const fabric = new THREE.MeshStandardMaterial({color:'#33393b',roughness:.96});
const wood = new THREE.MeshStandardMaterial({color:'#65432e',roughness:.71});
const tuningGlass = new THREE.MeshStandardMaterial({color:'#354234',emissive:'#55765b',emissiveIntensity:.23,roughness:.33});
const hornRed = new THREE.MeshStandardMaterial({color:'#8e251b',roughness:.5});
const glass = new THREE.MeshPhysicalMaterial({name:'Cabin glazing',color:'#33474d',transparent:true,opacity:.46,roughness:.255,
  clearcoat:.32,clearcoatRoughness:.23,envMapIntensity:.58,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true});
const floridaGlass = glass.clone();
Object.assign(floridaGlass,{opacity:.33,roughness:.31,clearcoat:.24,envMapIntensity:.42});
const floridaBumper = new THREE.MeshStandardMaterial({name:'Plastic bumper trim',color:'#292e32',roughness:.80,vertexColors:true});
const floridaWheelCover = new THREE.MeshStandardMaterial({name:'Wheel cover',color:'#858a89',metalness:.34,roughness:.5});
const floridaWheelRecess = new THREE.MeshStandardMaterial({color:'#666b6a',metalness:.22,roughness:.62});
const floridaIntakeTrim = new THREE.MeshStandardMaterial({color:'#373a3c',roughness:.82});
const warm = flutedLens('#f2efda','headlamp',{emissive:'#c2ad8d',emissiveIntensity:.08});
const floridaHeadlamp = flutedLens('#c2c4b6','headlamp',{roughness:.35});
const red = flutedLens('#8a2624','signal',{emissive:'#e5221d'});
red.emissiveMap=red.map;
const amber = flutedLens('#cc7227','signal');
const reversing = flutedLens('#d2ccbe','signal');
const panelGap = new THREE.LineBasicMaterial({color:'#201d1a',transparent:true,opacity:.76});
const defroster = new THREE.LineBasicMaterial({color:'#a97c54',transparent:true,opacity:.14,depthWrite:false});
const meshes = new Map();
const pieces = [-1,-.94,-.78,-.52,0,.52,.78,.94,1];
const shoulderDrop = (shape,u) => Math.abs(u)**3*shape.shoulder;
const endInset = (shape,z,u) => (shape.endRound ?? 0)*THREE.MathUtils.smoothstep(Math.abs(z),.417,.5)*Math.abs(u)**4;

const lerp = THREE.MathUtils.lerp;

// Longitudinal slices store the width, shoulder and sill heights as fractions of the car's dimensions.
function section(slices, z) {
  const next=slices.findIndex((slice,i)=>i>0 && slice[0]>=z-.000001);
  const [a,...from]=slices[next-1], [b,...to]=slices[next];
  const before=slices[next-2], after=slices[next+1];
  const t=(z-a)/(b-a);
  const tangent=(neighbor,delta)=>neighbor*delta>0 ? 2*neighbor*delta/(neighbor+delta) : 0;
  return from.map((value,i)=>{
    const delta=(to[i]-value)/(b-a);
    const start=before ? tangent((value-before[i+1])/(a-before[0]),delta) : delta;
    const end=after ? tangent((after[i+1]-to[i])/(after[0]-b),delta) : delta;
    return lerp(value,to[i],t*t*(3-2*t))+(b-a)*t*(1-t)*(start*(1-t)-end*t);
  });
}

function sideWidth(shape, halfWidth, bottom, shoulder, y) {
  const f=THREE.MathUtils.clamp((y-bottom)/(shoulder-bottom),0,1);
  const crease=shape.endRound ? .006*(1-THREE.MathUtils.smoothstep(Math.abs(y-.57),0,.075)) : 0;
  return halfWidth*(1-shape.sideBow*((f-.62)/.62)**2)+crease;
}

function surface(shape,spec) {
  const samples=Math.ceil(spec.length/.035);
  const slices=Array.from({length:samples+1},(_,i)=>{
    const z=i/samples-.5;
    const [wide,high,low]=section(shape.base,z);
    const arch=shape.wheel+.027;
    const distance=Math.abs(Math.abs(z*spec.length)-spec.wheelbase/2);
    const skirt=distance<arch ? (shape.wheel+Math.sqrt(arch**2-distance**2))/spec.height : 0;
    return [z,wide,high,low,Math.min(high-(shape.shoulder+.022)/spec.height,Math.max(low,skirt))];
  });
  const points=[],indices=[];
  const sides=shape.endRound ? [.88,.74,.60,.46,.32,.16,0] : [.80,.56,.32,.10,0];
  for(const [fraction,wide,high,low,arch] of slices) {
    const halfWidth=spec.width*wide/2;
    const z=fraction*spec.length;
    const bottom=low*spec.height;
    const shoulder=high*spec.height-shape.shoulder;
    const topWidth=sideWidth(shape,halfWidth,bottom,shoulder,shoulder);
    for (const lateral of pieces) {
      points.push(lateral*topWidth,high*spec.height-shoulderDrop(shape,lateral),z-Math.sign(z)*endInset(shape,fraction,lateral));
    }
    const edge=arch*spec.height;
    for(const side of [1,-1]) {
      const bands=side===1?sides:[...sides].reverse();
      for(const band of bands) {
        const y=lerp(edge,shoulder,band);
        points.push(side*sideWidth(shape,halfWidth,bottom,shoulder,y),y,z-Math.sign(z)*endInset(shape,fraction,1));
      }
    }
  }
  const span=pieces.length+sides.length*2;
  const cabinBack=shape.rear[0][0]+.042;
  const cabinFront=shape.front[0][0]-.035;
  for(let i=1;i<slices.length;i++) {
    const z=(slices[i-1][0]+slices[i][0])/2;
    const cabin=z>cabinBack && z<cabinFront;
    for(let j=0;j<span;j++) {
      if(cabin && pieces[j]>=-.78 && pieces[j+1]<=.78) continue;
      const a=(i-1)*span+j,b=(i-1)*span+(j+1)%span;
      indices.push(a,a+span,b,b,a+span,b+span);
    }
  }
  const last=points.length/3-span;
  for(let i=1;i<span-1;i++) indices.push(0,i,i+1,last,last+i+1,last+i);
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
  mesh.castShadow=!material.transparent;
  mesh.receiveShadow=true;
  group.add(mesh);
  return mesh;
}

function rail(group, material, from, to, width, depth = width) {
  const bar=part(group,material,0,0,0,width,from.distanceTo(to),depth);
  bar.position.copy(from).lerp(to,.5);
  bar.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),to.clone().sub(from).normalize());
  return bar;
}

function batchParts(group) {
  const byMaterial=new Map();
  for(const mesh of group.children) {
    if(!mesh.isMesh || mesh.name || mesh.material.transparent) continue;
    if(!byMaterial.has(mesh.material)) byMaterial.set(mesh.material,[]);
    byMaterial.get(mesh.material).push(mesh);
  }
  // Keep glass depth-sorted and leave the named moving and emissive parts independent.
  for(const [first,...others] of byMaterial.values()) {
    if(!others.length) continue;
    const geometry=[first,...others].map(mesh=>{
      mesh.updateMatrix();
      const copy=mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      if(!mesh.material.map) copy.deleteAttribute('uv');
      return copy.applyMatrix4(mesh.matrix);
    });
    first.geometry=mergeGeometries(geometry);
    first.position.set(0,0,0);
    first.quaternion.identity();
    first.scale.set(1,1,1);
    group.remove(...others);
  }
}

function outline([left,right,bottom,top], corner = 0, segments = 48) {
  return Array.from({length:segments},(_,i)=>{
    const angle=i*2*Math.PI/segments;
    const x=Math.cos(angle), y=Math.sin(angle);
    let radius=1/Math.max(Math.abs(x),Math.abs(y));
    const inner=1-corner;
    if (corner && Math.min(Math.abs(x),Math.abs(y))*radius>inner) {
      const projection=inner*(Math.abs(x)+Math.abs(y));
      radius=projection+Math.sqrt(Math.max(0,corner**2-2*inner**2+projection**2));
    }
    return [lerp(left,right,(1+x*radius)/2),lerp(bottom,top,(1+y*radius)/2)];
  });
}

function panel(group, material, point, outer, inner, flipped) {
  const indices=[];
  const n=outer.length;
  const center=[outer.reduce((sum, [u])=>sum+u,0)/n,outer.reduce((sum, [,v])=>sum+v,0)/n];
  const second=inner ?? outer.map(([u,v])=>[lerp(center[0],u,.57),lerp(center[1],v,.57)]);
  const positions=[...outer,...second,...(inner?[]:[center])].map(([u,v])=>point(u,v));
  for(let i=0;i<n;i++) {
    const j=(i+1)%n;
    indices.push(i,j,n+i,j,n+j,n+i);
    if(!inner) indices.push(n+i,n+j,2*n);
  }
  if(flipped) for(let i=0;i<indices.length;i+=3) [indices[i],indices[i+1]]=[indices[i+1],indices[i]];
  const geometry=new THREE.BufferGeometry().setFromPoints(positions);
  if(material.map) {
    const limits=outer.reduce(([left,right,bottom,top],[u,v])=>
      [Math.min(left,u),Math.max(right,u),Math.min(bottom,v),Math.max(top,v)],[Infinity,-Infinity,Infinity,-Infinity]);
    const [left,right,bottom,top]=limits;
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute([...outer,...second,...(inner?[]:[center])]
      .flatMap(([u,v])=>[(u-left)/(right-left),(v-bottom)/(top-bottom)]),2));
  }
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return part(group,material,0,0,0,1,1,1,geometry);
}

function makeCabin(body, paint, shape, spec, model) {
  const {width:w,height:h,length:l}=spec;
  const shell=outline([0,1,0,1]);
  const edge=(end,v)=>shape[end][0].map((value,i)=>lerp(value,shape[end][1][i],v));
  const screen=(end,u,v)=>{
    const [z,width,y]=edge(end,v);
    const crown=1-(2*u-1)**2;
    return new THREE.Vector3((u-.5)*w*width,y*h+crown*lerp(.015,shape.roofCrown,v),
      z*l+(end==='rear'?-1:1)*.026*crown);
  };
  const window=(point, aperture, flipped, corner)=>{
    const border=outline(aperture,corner);
    const pane=outline([aperture[0]+.014,aperture[1]-.014,aperture[2]+.034,aperture[3]-.034],corner);
    panel(body,paint,point,shell,border,flipped);
    panel(body,rubber,point,border,pane,flipped);
    panel(body,model==='florida'?floridaGlass:glass,point,pane,null,flipped).renderOrder=2;
  };
  const roofSweep=t=>4*t*(1-t)*shape.roofSweep;
  panel(body,paint,(u,v)=>{
    const point=screen('rear',u,1).lerp(screen('front',u,1),v);
    point.y+=roofSweep(v);
    return point;
  },shell,null,true);
  for(const end of ['rear','front']) {
    const rear=end==='rear';
    const point=(u,v)=>screen(end,u,v);
    const bounds=model==='fica' && rear ? [.116,.884,.16,.86] :
      rear && model==='florida' ? [.042,.958,.061,.952] :
      rear ? [.065,.935,.112,.91] : [.041,.959,.067,.932];
    window(point,bounds,rear,shape.windowRound);
    const skinPoint=(u,v)=>point(u,v).add(new THREE.Vector3(0,0,rear ? -.009 : .009));
    if(!rear) {
      for(const u of [.23,.58]) {
        rail(body,dark,skinPoint(u,.076),skinPoint(u+.23,.16),.012,.009);
        rail(body,rubber,skinPoint(u+.095,.142),skinPoint(u+.29,.181),.013,.008);
      }
    } else if(model==='florida') {
      const spindle=skinPoint(.57,.158);
      part(body,dark,spindle.x,spindle.y,spindle.z,.064,.039,.021);
      rail(body,dark,spindle,skinPoint(.44,.32),.013,.011);
      rail(body,rubber,skinPoint(.47,.307),skinPoint(.12,.328),.012,.009);
      const lines=[];
      for(let i=0;i<8;i++) {
        const v=.24+i*.075;
        for(let j=0;j<10;j++) lines.push(skinPoint(.102+j*.079,v),skinPoint(.102+(j+1)*.079,v));
      }
      const heater=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines),defroster);
      heater.renderOrder=3;
      body.add(heater);
    }
  }
  for(const side of [-1,1]) for(let i=1;i<shape.sides.length;i++) {
    const point=(u,v)=>{
      const length=lerp(shape.sides[i-1],shape.sides[i],u);
      const p=screen('rear',(side+1)/2,v).lerp(screen('front',(side+1)/2,v),length);
      p.y+=roofSweep(length)*v;
      return p;
    };
    if(shape.solidRearPillar && i===1) panel(body,paint,point,shell,null,side>0);
    else window(point,i===1 && model==='florida' ? [.145,.939,.105,.902] : [.045,.955,.094,.889],side>0,shape.windowRound);
  }
}

function makeFloridaBumper(body, w, d, end) {
  const front=end>0;
  const top=front?.452:.422;
  const nose=d+(front?.058:.057);
  const corner=w*.401;
  const wing=w*.096;
  const profile=[[0,-.053],[0,-.012],[-.020,.002],[-.062,.008],[-.068,.004],
    [-.076,.008],[-.176,.004],[-.217,-.013],[-.237,-.049]];
  const stations=56;
  const positions=[], colors=[], indices=[];
  for(let i=0;i<=stations;i++) {
    const u=2*i/stations-1;
    const side=Math.sign(u), across=Math.abs(u);
    const face=Math.min(1,across/.66);
    const angle=THREE.MathUtils.clamp((across-.66)/.25,0,1)*Math.PI/2;
    const flank=Math.max(0,(across-.91)/.09);
    const x=face*corner+wing*Math.sin(angle)-.014*flank**3;
    const z=nose-.024*face**2-.144*(1-Math.cos(angle))-(front?.265:.259)*flank;
    for(const [drop,offset] of profile) {
      const y=top+drop+.015*face**2+.009*flank-.026*flank*drop/.237;
      positions.push(side*(x+offset*Math.sin(angle)*(1-flank)),y,end*(z+offset*Math.cos(angle)));
      const dirt=THREE.MathUtils.smoothstep(-drop,.05,.22)*(.12+.055*Math.sin(i*.56)**2);
      colors.push(1-dirt*.61,1-dirt*.84,1-dirt);
    }
    if(i===0) continue;
    for(let j=0;j<profile.length-1;j++) {
      const a=(i-1)*profile.length+j,b=a+profile.length;
      indices.push(...(front?[a,a+1,b,b,a+1,b+1]:[a,b,a+1,b,b+1,a+1]));
    }
  }
  const mesh=new THREE.BufferGeometry();
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  mesh.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  part(body,floridaBumper,0,0,0,1,1,1,mesh);
  if(!front) return;
  const bumperDetail=(material,bounds,offset=.003)=>{
    const point=(x,y)=>{
      const sweep=(x/corner)**2;
      const drop=y-top-.015*sweep;
      const upper=profile.findLastIndex(([height])=>height>drop);
      const [a,b]=profile.slice(upper,upper+2);
      const depth=lerp(a[1],b[1],(drop-a[0])/(b[0]-a[0]));
      return new THREE.Vector3(x,y,nose-.024*sweep+depth+offset);
    };
    panel(body,material,point,outline(bounds,.13),null,false).castShadow=false;
  };
  bumperDetail(dark,[-.657,.657,.232,.267]);
  for(const y of [.237,.246,.255]) bumperDetail(floridaIntakeTrim,[-.437,.437,y,y+.003],.005);
  bumperDetail(rubber,[-.277,.277,.295,.424],.007);
}

function makeFloridaFascias(body, paint, w, d, badge) {
  const faceZ=(x,y,end)=>{
    const corner=Math.abs(x)/(w*.48);
    return end*(d+.006-.124*corner**5-(end===1 ? .128*(y-.468) : .082*(y-.53)));
  };
  const fascia=(end,material,[left,right,bottom,top],offset=0,corner=.12)=>{
    const point=(x,y)=>new THREE.Vector3(x,y,faceZ(x,y,end)+end*offset);
    return panel(body,material,point,outline([left,right,bottom,top],corner),null,end<0);
  };
  const pair=(side,inner,outer,bottom,top)=>[Math.min(side*inner,side*outer),Math.max(side*inner,side*outer),bottom,top];
  makeFloridaBumper(body,w,d,1);
  makeFloridaBumper(body,w,d,-1);
  // The grille is two painted bars in the nose beneath the Y emblem.
  fascia(1,dark,[-.360,.360,.460,.523],.004);
  for(const y of [.466,.489]) fascia(1,paint,[-.356,.356,y,y+.012],.013);
  const logo=new THREE.Vector3(0,.559,faceZ(0,.559,1)+.014);
  const stroke=(x,y)=>logo.clone().add(new THREE.Vector3(x,y,0));
  rail(body,brushed,stroke(0,-.014),stroke(0,.006),.008,.004);
  for(const side of [-1,1]) rail(body,brushed,stroke(0,.003),stroke(side*.013,.019),.007,.004);
  for(const side of [-1,1]) {
    fascia(1,rubber,pair(side,.354,.755,.454,.616),.008);
    fascia(1,floridaHeadlamp,pair(side,.363,.658,.463,.603),.019,.11);
    fascia(1,amber,pair(side,.663,.752,.459,.600),.018,.13);
    fascia(-1,rubber,pair(side,.352,.780,.484,.685),.005,.17);
    fascia(-1,red,pair(side,.358,.772,.493,.586),.010).name='brake lamp';
    fascia(-1,amber,pair(side,.491,.772,.588,.673),.010);
    fascia(-1,reversing,pair(side,.359,.487,.589,.671),.011);
  }
  fascia(-1,rubber,[-.305,.305,.468,.608],.009,.07);
  fascia(-1,dark,[-.279,.279,.481,.592],.012,.07);
  // Painted cassette between the lamps. Its seams stop at the lower hatch skin.
  for(const side of [-1,1]) fascia(-1,paint,pair(side,.301,.351,.484,.672),.012,.04);
  part(body,brushed,0,.649,faceZ(0,.649,-1)-.005,.016,.016,.009,new THREE.SphereGeometry(.5,12,6));
  badge('YUGO',.507,.729,faceZ(.507,.729,-1)-.019,.156,.028,null);
  badge('Florida 1.4',-.536,.729,faceZ(-.536,.729,-1)-.019,.169,.027,null);
}

function template(model) {
  const spec=vehicleSpecs(model), shape=shapes[model];
  const {width:w,height:h,length:l,wheelbase}=spec;
  const d=l/2, lateral=w/2, radius=shape.wheel;
  const florida=model==='florida';
  const body=new THREE.Group();
  const paint=new THREE.MeshPhysicalMaterial({name:'Classic paint',color:spec.paint,roughness:florida?.42:.43,
    metalness:florida?.21:.15,clearcoat:.64,clearcoatRoughness:florida?.27:.24,envMapIntensity:.89,vertexColors:true});
  const trims=florida?dark:brushed;
  part(body,paint,0,0,0,1,1,1,surface(shape,spec));
  makeCabin(body,paint,shape,spec,model);
  const rounded=new RoundedBoxGeometry(1,1,1,2,.18);
  const roundWheel=new THREE.CylinderGeometry(1,1,1,32).rotateZ(Math.PI/2);
  const tire=new THREE.LatheGeometry([[.72,-.5],[.89,-.49],[.97,-.35],[1,-.17],[1,.17],[.97,.35],
    [.89,.49],[.72,.5],[.72,-.5]].map(([x,y])=>new THREE.Vector2(x,y)),32).rotateZ(Math.PI/2);
  const sidePoint=(side,z,y,offset=.005)=>{
    const [wide,high,low]=section(shape.base,z);
    const width=sideWidth(shape,lateral*wide,low*h,high*h-shape.shoulder,y*h);
    return new THREE.Vector3(side*(width+offset),y*h,z*l-Math.sign(z)*endInset(shape,z,1));
  };
  const line=(points,material=panelGap)=>body.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),material));
  const onBonnet=(u,z,offset=.005)=>{
    const [wide,high,low]=section(shape.base,z);
    const edge=Math.abs(u);
    const next=pieces.findIndex((point,i)=>i>0 && point>=edge);
    const [a,b]=pieces.slice(next-1,next+1);
    const drop=lerp(shoulderDrop(shape,a),shoulderDrop(shape,b),(edge-a)/(b-a));
    const shoulder=high*h-shape.shoulder;
    const width=sideWidth(shape,lateral*wide,low*h,shoulder,shoulder);
    return new THREE.Vector3(u*width,high*h-drop+offset,z*l-Math.sign(z)*endInset(shape,z,u));
  };
  const bonnetSeam=(from,to,z)=>line(Array.from({length:25},(_,i)=>onBonnet(lerp(from,to,i/24),z)));
  const [hoodNear,hoodFar]=model==='fica' ? [.228,.46] : florida ? [.253,.498] : [.275,.479];
  const hoodSegments=florida?17:11;
  for(const side of [-1,1]) {
    line(Array.from({length:hoodSegments+1},(_,i)=>onBonnet(side*(florida?.89:.82),lerp(hoodNear,hoodFar,i/hoodSegments))));
  }
  if(!florida) bonnetSeam(-.82,.82,hoodFar);
  for (const side of [-1,1]) {
    const skin=(z,y,offset)=>sidePoint(side,z,y,offset);
    const [front,rear]=[shape.front[0][0],shape.rear[0][0]];
    const divide=lerp(rear,front,shape.sides.at(-2));
    const tail=lerp(rear,front,shape.sides[1])-.017;
    const nose=front-.014;
    const belt=model==='florida'?.483:.508;
    const sill=.183;
    const leading=skin(nose,belt), trailing=skin(divide,belt);
    line([leading,skin(nose-.011,.34),skin(nose-.035,sill),skin(divide,sill),trailing]);
    if(model!=='fica') line([skin(divide,sill),skin(tail+.035,sill),skin(tail+.019,.30),skin(tail,belt)]);
    if(model==='fica') {
      const points=[-.222,-.08,.10,.22].map(z=>skin(z,.169,.01));
      for(let i=1;i<points.length;i++) rail(body,brushed,points[i-1],points[i],.014,shape.trim);
    }
    const addHandle=z=>{
      const p=skin(z,belt-.006,.012);
      part(body,model==='florida'?dark:brushed,p.x,p.y,p.z,.027,.030,model==='florida'?.104:.087,rounded);
    };
    addHandle(divide+.028);
    if(model!=='fica') addHandle(tail+.036);
    const mirrorZ=front-(model==='florida'?.034:.072);
    const mirrorX=side*lateral*(model==='fica'?1.07:1.045);
    const mirrorY=(model==='florida'?.59:.578)*h;
    rail(body,trims,skin(mirrorZ,.513),new THREE.Vector3(mirrorX,mirrorY,mirrorZ*l),.025);
    const mirror=part(body,trims,mirrorX,mirrorY,mirrorZ*l,model==='fica'?.09:.142,
      model==='fica'?.073:.077,model==='florida'?.090:.07,rounded);
    mirror.rotation.y=side*.13;
    part(body,brushed,mirrorX,mirrorY,mirrorZ*l-.037,model==='fica'?.065:.103,.049,.009,rounded);
    if(model==='florida') {
      const repeater=skin(.225,.425,.012);
      part(body,amber,repeater.x,repeater.y,repeater.z,.012,.021,.047,rounded);
      if(side<0) {
        const cap=skin(-.379,.436,.006);
        part(body,dark,cap.x,cap.y,cap.z,.008,.089,.096,rounded);
        part(body,paint,cap.x+side*.003,cap.y,cap.z,.009,.083,.090,rounded);
      }
    }
    for(const forward of [-1,1]) {
      const wheel=new THREE.Group();
      wheel.position.set(side*shape.track/2,radius,forward*wheelbase/2);
      wheel.name=`wheel-${forward>0?'front':'rear'}-${side>0?'left':'right'}`;
      body.add(wheel);
      const face=shape.tire/2-.003;
      part(wheel,rubber,0,0,0,shape.tire,radius,radius,tire);
      part(wheel,dark,0,0,0,shape.tire*.94,radius*.72,radius*.72,roundWheel);
      const steel=model==='florida'?floridaWheelCover:brushed;
      part(wheel,steel,side*(face-.004),0,0,.018,radius*.635,radius*.635,roundWheel);
      const rimProfile=model==='fica'
        ? [[0,.094],[.30,.09],[.42,.066],[.46,.035],[.50,.008],[.57,.007],[.64,.045],[.71,.034]]
        : model==='florida' ? [[0,.037],[.21,.037],[.25,.025],[.50,.030],[.58,.028],[.66,.046],[.71,.036]]
        : [[0,.047],[.19,.047],[.238,.032],[.30,.020],[.55,.012],[.61,.023],[.67,.055],[.72,.041]];
      const rim=new THREE.LatheGeometry(rimProfile.map(([x,y])=>new THREE.Vector2(x,y)),32).rotateZ(-side*Math.PI/2);
      part(wheel,steel,side*face,0,0,radius,radius,radius,rim);
      const holes=model==='fica'?0:model==='stojadin'?12:4;
      for(let i=0;i<holes;i++) {
        const angle=i*Math.PI*2/holes;
        const offset=radius*(model==='florida'?.61:.51);
        const vent=part(wheel,dark,side*(face+.012),Math.sin(angle)*offset,Math.cos(angle)*offset,.006,
          model==='florida'?.048:.016,model==='florida'?.022:.020,model==='florida'?rounded:roundWheel);
        vent.rotation.x=-angle;
      }
      if(model!=='fica') for(let i=0;i<4;i++) {
        const angle=(i+.5)*Math.PI/2;
        part(wheel,model==='florida'?floridaWheelRecess:brushed,side*(face+.012),Math.sin(angle)*radius*.31,Math.cos(angle)*radius*.31,
          .011,model==='florida'?.021:.011,model==='florida'?.021:.011,roundWheel);
      }
      batchParts(wheel);
    }
  }
  const roundLamp=new THREE.CylinderGeometry(.5,.5,1,24).rotateX(Math.PI/2);
  const compact=model==='fica';
  const bumperY=compact?.265:.277;
  const bumperHeight=.060;
  if(!florida) for(const end of [-1,1]) {
    const z=end*(d-(compact?.036:.030));
    const bumperWidth=w*(compact?.83:.96);
    const bumperDepth=compact?.090:.108;
    part(body,trims,0,bumperY,z,bumperWidth,bumperHeight,bumperDepth,rounded);
    if(!compact) part(body,rubber,0,bumperY+.017,z+end*bumperDepth/2,bumperWidth*.95,.025,.013,rounded);
    for(const side of [-1,1]) {
      const x=side*w*(compact?.364:.439);
      const wrap=part(body,trims,x,bumperY,z-end*.065,compact?.077:.119,bumperHeight,.209,rounded);
      wrap.rotation.y=end*side*.22;
      part(body,rubber,side*w*.236,bumperY+.024,z+end*.052,.054,
        compact?.127:.145,.050,rounded);
    }
  }
  const rear=-d;
  const front=d;
  const badge=(label,x,y,z,width,height,backing='#252824')=>{
    const material=badgeFace(label,backing);
    if(material) {
      const emblem=part(body,material,x,y,z,width,height,1,new THREE.PlaneGeometry(1,1));
      emblem.rotation.y=z<0?Math.PI:0;
      emblem.castShadow=false;
    }
  };
  if(florida) {
    makeFloridaFascias(body,paint,w,d,badge);
  } else if(!compact) {
    part(body,dark,0,.537,front-.013,w*.844,.168,.040,rounded);
    for(let i=0;i<6;i++) part(body,brushed,0,.473+i*.025,front+.014,w*.49,.008,.010);
    part(body,brushed,0,.54,front+.021,.061,.069,.024,rounded);
    for(const side of [-1,1]) {
      const x=side*w*.33;
      part(body,brushed,x,.542,front+.009,.219,.219,.046,roundLamp);
      part(body,warm,x,.542,front+.037,.183,.183,.024,roundLamp);
      part(body,amber,side*w*.422,.380,front+.002,.103,.051,.031,rounded);
      const taillight=side*w*.369;
      part(body,brushed,taillight,.522,rear+.001,.246,.151,.032,rounded);
      part(body,red,taillight,.553,rear-.018,.229,.075,.024,rounded).name='brake lamp';
      part(body,amber,taillight,.487,rear-.017,.222,.048,.023,rounded);
    }
    part(body,brushed,0,.645,rear+.012,.125,.024,.024,rounded);
    part(body,rubber,0,.501,rear-.007,.55,.113,.008,rounded);
    bonnetSeam(-.89,.89,-.477);
    badge('ZASTAVA 101',-w*.218,.415,rear-.004,.209,.032);
  } else {
    part(body,brushed,0,.496,front-.007,.066,.079,.024,roundLamp);
    const ventOutline=outline([0,1,0,1],.21,16);
    const fender=new THREE.SphereGeometry(.5,24,12);
    for(const side of [-1,1]) {
      const x=side*w*.320;
      const pod=part(body,paint,x,.545,front-.126,.279,.241,.211,fender);
      pod.rotation.y=side*.19;
      const ring=part(body,brushed,x,.566,front-.033,.189,.188,.047,roundLamp);
      ring.rotation.y=side*.16;
      const lens=part(body,warm,x,.566,front-.008,.164,.163,.029,roundLamp);
      lens.rotation.y=side*.16;
      part(body,amber,x,.408,front-.057,.065,.064,.023,roundLamp);
      const tail=side*w*.349;
      part(body,brushed,tail,.375,rear+.032,.080,.174,.043,rounded);
      part(body,red,tail,.351,rear+.004,.061,.091,.032,rounded).name='brake lamp';
      part(body,amber,tail,.424,rear+.003,.055,.051,.029,rounded);
      for(let i=0;i<11;i++) {
        const z=lerp(-.476,-.391,i/10);
        const from=side*lerp(.27,.105,i/10);
        const to=side*lerp(.53,.62,i/10);
        const vent=(u,v)=>onBonnet(lerp(from,to,u),z+(v-.5)*.003,.007);
        panel(body,dark,vent,ventOutline,null,side>0);
      }
      line(Array.from({length:9},(_,i)=>onBonnet(side*.74,lerp(-.485,-.369,i/8))));
    }
    bonnetSeam(-.74,.74,-.369);
    part(body,brushed,0,.511,rear+.126,.122,.039,.043,rounded).rotation.x=-.43;
    badge('ZASTAVA 750',-w*.205,.392,rear-.004,.189,.032);
  }
  if(florida) {
    const outlet=new THREE.CylinderGeometry(.023,.023,.126,16,1,true).rotateX(Math.PI/2);
    part(body,floridaWheelRecess,w*.244,.165,rear-.012,1,1,1,outlet);
    part(body,dark,w*.244,.165,rear+.044,.041,.041,.010,roundLamp);
  } else {
    const outlet=new THREE.CylinderGeometry(.025,.027,.105,12).rotateX(Math.PI/2);
    part(body,brushed,w*.28,.188,rear+.035,1,1,1,outlet);
  }
  const dash=new THREE.MeshStandardMaterial({color:shape.dash==='cream'?'#a99875':shape.dash==='black'?'#292424':'#3c4142', roughness:.72});
  part(body,dash,0,.73,.51,w*.87,.16,.23,rounded);
  const clusterX=w*.21;
  part(body,compact?brushed:dark,clusterX,.83,.45,compact?.204:.30,.108,.15,rounded);
  if(compact) {
    part(body,dark,clusterX,.835,.371,.086,.081,.01,roundLamp);
    for(const side of [-1,1]) part(body,dark,clusterX+side*.065,.831,.372,.025,.051,.012,rounded);
  } else {
    for(const side of [-1,1]) {
      const dialX=clusterX+side*.066;
      if(model==='stojadin') part(body,brushed,dialX,.835,.372,.102,.092,.012,roundLamp);
      part(body,dark,dialX,.835,.363,.083,.078,.011,roundLamp);
    }
  }
  const radioX=model==='stojadin'?-w*.18:0;
  const radioY=model==='stojadin'?.735:.663;
  part(body,model==='stojadin'?wood:compact?brushed:dash,radioX,radioY,.424,.214,.089,.075,rounded);
  part(body,dark,radioX,radioY,.38,.175,.057,.019,rounded);
  part(body,tuningGlass,radioX,radioY+.009,.365,.091,.020,.012,rounded);
  for(const side of [-1,1]) part(body,dark,radioX+side*.065,radioY,.365,.022,.023,.018,compact?roundLamp:rounded);
  part(body,dark,w*.22,.713,.363,.046,.048,.23);
  const steering=new THREE.Mesh(new THREE.TorusGeometry(.16,.016,7,24),dark);
  steering.name='steering-wheel';
  steering.position.set(w*.22,.80,.27);
  steering.rotation.x=-.31;
  steering.castShadow=true;
  body.add(steering);
  part(steering,brushed,0,0,0,.25,.023,.018,rounded);
  part(steering,model==='stojadin'?hornRed:dark,0,0,-.012,compact?.095:.074,.074,.029,roundLamp);
  const cabinFront=shape.front[0][0]*l-.078;
  const cabinRear=shape.rear[0][0]*l+.080;
  const cabinMiddle=(cabinFront+cabinRear)/2;
  const cabinLength=cabinFront-cabinRear;
  const upholstery=compact?vinyl:florida?fabric:cloth;
  part(body,rubber,0,.273,cabinMiddle,w*.80,.127,cabinLength,rounded);
  part(body,dark,0,.423,.038,.205,.151,.66,rounded);
  rail(body,brushed,new THREE.Vector3(.014,.424,.143),new THREE.Vector3(.014,.552,.152),.011);
  part(body,dark,.014,.556,.152,.054,.036,.053,rounded);
  for(const side of [-1,1]) {
    const x=side*w*.21;
    const cardX=side*w*.405;
    const cardY=florida?.58:.585;
    part(body,upholstery,cardX,cardY,cabinMiddle,.050,.289,cabinLength*.87,rounded);
    part(body,dark,cardX-side*.017,cardY+.039,.045,.079,.053,.268,rounded);
    part(body,brushed,cardX-side*.034,cardY+.087,.173,.023,.023,.063,rounded);
    part(body,upholstery,x,.395,-.13,.39,.17,.39,rounded);
    part(body,upholstery,x,.633,-.27,.37,.49,.12,rounded).rotation.x=-.12;
    if(florida) {
      for(const pin of [-1,1]) part(body,brushed,x+pin*.058,.864,-.296,.011,.095,.011,rounded);
      part(body,fabric,x,.926,-.303,.215,.099,.097,rounded);
    }
  }
  part(body,upholstery,0,.47,-.52,w*.76,.15,.36,rounded);
  const rearBack=part(body,upholstery,0,.622,-.70,w*.75,.30,.115,rounded);
  rearBack.rotation.x=-.19;
  const shelfZ=shape.rear[0][0]*l+.23;
  part(body,cloth,0,shape.rear[0][2]*h-.062,shelfZ,w*.73,.037,.46,rounded);
  batchParts(body);
  tintBody(body.children[0].geometry);
  return body;
}

export function buildClassicCar(model, color = vehicleSpecs(model).paint) {
  if(!meshes.has(model)) meshes.set(model,template(model));
  const spec=vehicleSpecs(model);
  const car=meshes.get(model).clone();
  car.name=spec.name;
  car.userData.vehicle=model;
  car.userData.driverSeat=[spec.width*.21,-.127,-.13];
  car.userData.plateMounts=shapes[model].plate.map(([y,offset],i)=>[y,(i===0?-1:1)*spec.length/2+offset]);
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
  return { car, wheels, wheelRadius: shapes[model].wheel,
    setBraking(on) { for (const light of brakeLights) light.emissiveIntensity = on ? 1.25 : .16; },
    dispose() {
      painted.dispose();
      for (const light of brakeLights) light.dispose();
    },
  };
}
