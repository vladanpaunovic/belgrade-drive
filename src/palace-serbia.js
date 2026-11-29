import * as THREE from 'three';
import { architecture } from './landmark-architecture.js';
import { palaceArcade, palaceColumns, palaceGalleries, palaceHall, palaceHeights, palacePavilions, palaceRamps,
  palaceRect, palaceWings } from './palace-serbia-site.js';

export function palaceSerbia() {
  const model = architecture({instanceBoxes:true});
  const finish = (color, roughness = .85) => new THREE.MeshStandardMaterial({color,roughness});
  const marble = finish('#d9d5c9');
  const lightStone = finish('#e0ddd3');
  const foundation = finish('#9c988c');
  const roof = finish('#82807b');
  const shadow = finish('#54514a');
  const glazing = finish('#4d6468',.35);
  const paleGlazing = finish('#677c7c',.42);
  const metal = finish('#959e98',.51);

  // Foundations extend below the coarse terrain where it falls away from the palace datum.
  const base = -3.4;
  function slab(material, ring, bottom, top) {
    const profile = new THREE.Shape(ring.map(([x,z]) => new THREE.Vector2(x,-z)));
    const geometry = new THREE.ExtrudeGeometry(profile,{depth:top-bottom,bevelEnabled:false}).rotateX(-Math.PI/2);
    model.add(material, geometry, [0,bottom,0]);
  }

  function walls(ring, levels, bay, windowHeight, windowRatio) {
    for (const [i,[x,z]] of ring.entries()) {
      const [endX,endZ] = ring[(i+1)%ring.length];
      const dx = endX-x, dz = endZ-z;
      const length = Math.hypot(dx,dz);
      const nx = dz/length, nz = -dx/length;
      const count = Math.max(1,Math.round(length/bay));
      const pitch = length/count;
      const yaw = Math.atan2(nx,nz);
      for (let j=0;j<count;j++) {
        const t = (j+.5)/count;
        const px = x+t*dx, pz = z+t*dz;
        for (const [floor,y] of levels.entries()) {
          const glass = (floor*5+j*7+i)%17 < 5 ? paleGlazing : glazing;
          model.box(glass,[px+nx*.04,y,pz+nz*.04],pitch*windowRatio,windowHeight,.11,yaw);
        }
      }
    }
  }

  slab(foundation,palaceWings,base,1.25);
  slab(marble,palaceWings,1.25,palaceHeights.wing-.5);
  slab(lightStone,palaceWings,palaceHeights.wing-.5,palaceHeights.wing);
  walls(palaceWings,[3.15,6.65,10.15,13.65,17.15,19.8],2.6,1.75,.66);

  for (const ring of palaceGalleries) {
    slab(shadow,ring,base,4.1);
    slab(marble,ring,4,palaceHeights.gallery);
    const [[west,back],[east,eastBack],[,front],[,westFront]] = ring;
    slab(lightStone,[[west,back],[east,eastBack],[east,front+4.4],[west,westFront+4.4]],4,4.5);
    walls(ring,[6.05],1.75,2.45,.79);
  }

  for (const [i,{core,canopy}] of palacePavilions.entries()) {
    slab(shadow,core,base,palaceHeights.pavilion);
    slab(lightStone,canopy,palaceHeights.pavilion,5.25);
    const x = i === 0 ? -153 : 151;
    for (let j=0;j<4;j++) model.box(roof,[x+j*11,5.29,34+j*2.2],7.1,.14,11);
  }

  slab(shadow,palaceHall,base,5.0);
  const chamber = palaceRect(-28,-18,61,45);
  slab(lightStone,chamber,4.8,12.35);
  const width = 84.6, bays = 47, pitch = width/bays;
  model.box(shadow,[16.5,8.1,45.06],width,4.15,.16);
  for (let i=0;i<bays;i++) {
    const x = 16.5-width/2+(i+.5)*pitch;
    model.box(i%8 === 4 ? paleGlazing : glazing,[x,8.1,45.16],pitch-.10,3.95,.10);
  }
  model.box(metal,[16.5,7.45,45.23],width,.085,.06);
  for (const side of [-1,1]) {
    const x = side === -1 ? -28 : 61;
    for (let i=0;i<13;i++) model.box(glazing,[x+side*.06,8.1,20+i*1.52],.13,3.7,1.23);
  }
  const clerestory = palaceRect(-19,-6,52,28);
  slab(shadow,clerestory,12.35,13.7);
  walls(clerestory,[13.04],2,1.05,.74);
  slab(roof,clerestory,13.7,14.25);
  const cupola = new THREE.SphereGeometry(1,32,8,0,Math.PI*2,0,Math.PI/2).scale(12,palaceHeights.hall-14.25,10.5);
  model.add(paleGlazing,cupola,[16.5,14.25,11]);

  for (const {x,z,width,top} of palaceColumns) {
    model.box(lightStone,[x,(base+top)/2,z],width,top-base,width);
  }

  // Shallow arches across the shaded vestibule, backed by a closed exterior wall.
  for (let i=1;i<palaceArcade.length;i++) {
    const {x:left,z,top} = palaceArcade[i-1], right = palaceArcade[i].x;
    const center = (left+right)/2, half = (right-left)/2;
    const spandrel = new THREE.Shape();
    spandrel.moveTo(-half,top+.1);
    spandrel.lineTo(-half,2.55);
    for (let j=0;j<=16;j++) {
      const angle = Math.PI*(1-j/16);
      spandrel.lineTo((half-.30)*Math.cos(angle),2.55+1.65*Math.sin(angle));
    }
    spandrel.lineTo(half,2.55);
    spandrel.lineTo(half,top+.1);
    spandrel.closePath();
    model.add(lightStone,new THREE.ExtrudeGeometry(spandrel,{depth:.36,bevelEnabled:false}),[center,0,z-.18]);
  }

  for (const {ring:[[west,back],[east],[,front]],riseEast} of palaceRamps) {
    const rise = palaceHeights.ramp;
    const slope = new THREE.Shape([new THREE.Vector2(west,base),new THREE.Vector2(east,base),
      new THREE.Vector2(east,riseEast ? rise : .1),new THREE.Vector2(west,riseEast ? .1 : rise)]);
    model.add(foundation,new THREE.ExtrudeGeometry(slope,{depth:front-back,bevelEnabled:false}),[0,0,back]);
  }
  return model.finish();
}
