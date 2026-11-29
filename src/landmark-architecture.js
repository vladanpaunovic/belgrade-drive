import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const tau = Math.PI * 2;
const up = new THREE.Vector3(0, 1, 0);

function masonry(textures, color, normalScale = 0.22) {
  return new THREE.MeshStandardMaterial({
    color, map: textures.stucco, normalMap: textures.stuccoNormal,
    normalScale: new THREE.Vector2(normalScale, normalScale), roughness: 0.94,
  });
}

function surface(color, roughness = 0.82, metalness = 0) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

export function architecture({instanceBoxes = false} = {}) {
  const batches = new Map();
  const boxes = new Map();
  const transform = new THREE.Object3D();
  function add(material, geometry, [x, y, z], yaw = 0, tile = 1) {
    if (yaw) geometry.rotateY(yaw);
    geometry.translate(x, y, z);
    if (tile > 1) {
      const uv = geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * tile, uv.getY(i) * tile);
    }
    if (!batches.has(material)) batches.set(material, []);
    batches.get(material).push(geometry);
  }
  return {
    add,
    box(material, at, width, height, depth, yaw, tile) {
      if (!instanceBoxes || tile>1) return add(material, new THREE.BoxGeometry(width, height, depth), at, yaw, tile);
      // On Genex the windows and balconies repeat thousands of times with the same UVs.
      if (!boxes.has(material)) boxes.set(material,[]);
      transform.position.fromArray(at);
      transform.rotation.y = yaw ?? 0;
      transform.scale.set(width,height,depth);
      transform.updateMatrix();
      boxes.get(material).push(transform.matrix.clone());
    },
    cylinder(material, at, bottom, top, height, sides = 32, yaw = 0, tile) {
      add(material, new THREE.CylinderGeometry(top, bottom, height, sides), at, yaw, tile);
    },
    beam(material, from, to, baseRadius, tipRadius = baseRadius, sides = 8, twist = 0) {
      const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
      const direction = b.clone().sub(a);
      const geometry = new THREE.CylinderGeometry(tipRadius, baseRadius, direction.length(), sides);
      geometry.rotateY(twist);
      geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, direction.normalize()));
      add(material, geometry, a.lerp(b, 0.5).toArray());
    },
    finish() {
      const group = new THREE.Group();
      const cube = instanceBoxes ? new THREE.BoxGeometry() : undefined;
      for (const [material,matrices] of boxes) {
        const mesh = new THREE.InstancedMesh(cube,material,matrices.length);
        matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
        mesh.computeBoundingSphere();
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
      }
      for (const [material, parts] of batches) {
        const triangles = parts.map(part => part.index ? part.toNonIndexed() : part);
        const mesh = new THREE.Mesh(mergeGeometries(triangles), material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
        for (const part of new Set([...parts, ...triangles])) part.dispose();
      }
      return group;
    },
  };
}

export function genexTower(textures) {
  const model = architecture({instanceBoxes:true});
  const concrete = masonry(textures, '#b8b3a7', 0.38);
  const pale = masonry(textures, '#c8c4b9');
  const shadow = surface('#686662');
  const pane = surface('#465254', 0.44, 0.28);
  const paneLight = surface('#788385', 0.49, 0.26);
  const steel = surface('#5c605e', 0.61, 0.36);

  // The floor slabs and the four circular service cores sit on the mapped tower axes.
  for (const { z, floors, width, length, height, residential } of [
    { z: -24, floors: 30, width: 21.2, length: 21.8, height: 104, residential: true },
    { z: 22, floors: 26, width: 21.5, length: 18.8, height: 88.7, residential: false },
  ]) {
    const base = 4.1;
    model.box(concrete, [0, (height - 2) / 2, z], width - 1.25, height + 2, length - 1.25, 0, 12);
    model.box(pale, [0, base * 0.42, z], width + 2.4, base * 0.84, length + 1.8, 0, 4);
    model.box(pale, [0, height - 0.65, z], width + 0.6, 1.65, length + 0.6, 0, 5);
    const spacing = (height - base - 1.35) / floors;
    for (let floor = 0; floor < floors; floor++) {
      const y = base + spacing * (floor + 0.49);
      for (let wall = 0; wall < 4; wall++) {
        const angle = wall * Math.PI / 2;
        const facade = wall % 2 === 0 ? width : length;
        const offset = (wall % 2 === 0 ? length : width) / 2;
        const front = (x, atY, depth) => [
          x * Math.cos(angle) + depth * Math.sin(angle), atY,
          z - x * Math.sin(angle) + depth * Math.cos(angle),
        ];
        model.box(concrete, front(0, y + spacing * 0.44, offset), facade, spacing * .2, 0.95, angle, 4);
        for (let bay = -3; bay <= 3; bay++) {
          const x = bay * facade / 7.9;
          const balcony = residential && wall % 2 === 0;
          const glazing = ((floor * 13 + bay * 7 + wall * 11) % 17 + 17) % 17 < 5 ? paneLight : pane;
          model.box(shadow, front(x, y, offset - 0.44), 2.32, spacing * .68, 0.14, angle);
          model.box(glazing, front(x, y + .035, offset - .35), balcony ? 1.88 : 2.13, spacing * .58, .12, angle);
          model.box(pale, front(x + 1.18, y, offset - .15), .42, spacing * .86, .73, angle);
          model.box(steel, front(x, y, offset - .24), .075, spacing * .58, .085, angle);
          if (balcony) {
            model.box(concrete, front(x, y - spacing * .36, offset + .56), 2.32, .2, 1.25, angle);
            model.box(shadow, front(x, y - spacing * .19, offset + 1.13), 2.27, .78, .13, angle);
          }
        }
      }
    }
    for (const side of [-1, 1]) {
      const inner = side === (residential ? 1 : -1);
      const coreHeight = inner ? 109 : height + 3.2;
      const x = inner ? 0 : residential ? 5 : -5;
      const shaft = z + side * length / 2;
      const radius = residential ? 4.2 : 4.3;
      model.cylinder(concrete, [x, (coreHeight - 2) / 2, shaft], radius, radius, coreHeight + 2, 32, 0, 10);
      model.cylinder(pale, [x, coreHeight + .22, shaft], radius + .23, radius + .19, .57);
      for (let y = 6; y < coreHeight - 1; y += 4.3) {
        model.cylinder(shadow, [x, y, shaft], radius + .028, radius + .028, .07);
        model.box(steel, [x, y + .6, shaft + side * radius], .45, 1.08, .26);
      }
    }
  }

  model.box(concrete, [0, 94.3, -1], 8.1, 6.5, 28.2, 0, 6);
  for (const side of [-1, 1]) {
    for (let bay = -5; bay <= 5; bay++) {
      model.box(pane, [4.07 * side, 94.2, bay * 2.15], .13, 3.18, 1.64);
      model.box(pale, [4.36 * side, 94.2, bay * 2.15 + .91], .45, 5.15, .28);
    }
    for (const y of [91.1, 96.9]) model.box(pale, [4 * side, y, -1], .61, .55, 27);
  }

  model.cylinder(pale, [0, 108.5, 12.6], 4.35, 4.35, 6.6);
  model.cylinder(concrete, [0, 111.4, 12.6], 4.25, 8.7, 2.5, 40);
  model.cylinder(pane, [0, 115.25, 12.6], 8.4, 8.7, 5.4, 48);
  for (let i = 0; i < 40; i++) {
    const angle = i / 40 * tau;
    model.box(pale, [8.58 * Math.sin(angle), 115.3, 12.6 + 8.58 * Math.cos(angle)], .18, 5.5, .17, angle);
  }
  model.cylinder(concrete, [0, 118.35, 12.6], 9.04, 8.45, 1.44, 48);
  model.cylinder(pale, [0, 119.55, 12.6], 4.7, 4.65, 1.0);
  model.beam(steel, [0, 119.9, 12.6], [0, 135, 12.6], .28, .065);
  const group = model.finish();
  group.rotation.y = -.55;
  return group;
}

function archGeometry(radius, spring, trim = 0) {
  const shape = new THREE.Shape();
  const arch = (path, r, bottom) => {
    path.moveTo(-r, bottom);
    path.lineTo(-r, spring);
    path.absarc(0, spring, r, Math.PI, 0, true);
    path.lineTo(r, bottom);
    path.closePath();
  };
  arch(shape, radius + trim, -trim);
  if (trim) {
    const hole = new THREE.Path();
    arch(hole, radius, 0);
    shape.holes.push(hole);
  }
  return new THREE.ShapeGeometry(shape, 20);
}

export function saintSava(textures) {
  const model = architecture();
  const marble = masonry(textures, '#e9e6db', .13);
  const trim = masonry(textures, '#d7cdbc', .10);
  const cornice = surface('#7e6251');
  const stone = masonry(textures, '#a9a497');
  const window = surface('#525b5d', .38, .26);
  const bronze = surface('#594b38', .71, .36);
  const copper = surface('#56857a', .79, .18);
  const seam = surface('#375a51', .8, .12);
  const gold = surface('#c7a140', .38, .54);

  function cross(x, y, z, height) {
    model.cylinder(gold, [x, y + height * .065, z], height * .095, height * .063, height * .13);
    model.box(gold, [x, y + height * .53, z], height * .05, height * .95, height * .047);
    for (const [h, w] of [[.82, .21], [.64, .39], [.36, .24]]) {
      model.box(gold, [x, y + height * h, z], height * w, height * .043, height * .048);
    }
  }

  function dome(x, y, z, radius, rise, ribs = 36) {
    const curve = Array.from({ length: 17 }, (_, i) => {
      const angle = Math.PI / 2 * i / 16;
      return new THREE.Vector2(radius * Math.cos(angle), rise * Math.sin(angle));
    });
    model.add(copper, new THREE.LatheGeometry(curve, 72), [x, y, z]);
    model.cylinder(seam, [x, y - .14, z], radius + .15, radius + .05, .34, 72);
    for (let i = 0; i < ribs; i++) {
      const angle = i / ribs * tau;
      const points = curve.slice(0, -1).map(({ x: r, y: h }) => new THREE.Vector3(
        x + (r + .037) * Math.sin(angle), y + h + .035, z + (r + .037) * Math.cos(angle),
      ));
      model.add(seam, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 16, .045, 4), [0, 0, 0]);
    }
  }

  model.box(stone, [0, -1, 0], 79.5, 3.0, 48.0, 0, 13);
  model.box(stone, [0, -1, 0], 48.3, 3.0, 79, 0, 13);
  model.box(marble, [0, 17.6, 0], 48, 36, 48, 0, 17);
  for (const [x, z] of [[23.3, 23.4], [-23.3, 23.4], [23.3, -23.4], [-23.3, -23.4]]) {
    model.box(marble, [x, 16.0, z], 13.5, 33.4, 13.5, 0, 4);
    model.box(trim, [x, 30.5, z], 14.1, .78, 14.1);
    model.box(trim, [x, 32.6, z], 13.8, .44, 13.8);
    model.box(marble, [x, 36.3, z], 11.2, 7.8, 11.2);
    for (let side = 0; side < 4; side++) {
      const yaw = side * Math.PI / 2;
      const at = [x + 5.63 * Math.sin(yaw), 33.5, z + 5.63 * Math.cos(yaw)];
      model.add(window, archGeometry(2.5, 3.35), at, yaw);
      model.add(trim, archGeometry(2.5, 3.35, .34), at, yaw);
    }
    model.cylinder(cornice, [x, 40.4, z], 6.45, 6.17, .64, 16);
    dome(x, 40.75, z, 6.25, 4.1, 16);
    cross(x, 44.6, z, 3.5);
  }

  for (let wing = 0; wing < 4; wing++) {
    const yaw = wing * Math.PI / 2;
    const aisle = wing % 2 === 1;
    const front = aisle ? 40.5 : wing === 2 ? 45.0 : 39.8;
    const at = (x, y, z) => [
      x * Math.cos(yaw) + z * Math.sin(yaw), y, -x * Math.sin(yaw) + z * Math.cos(yaw),
    ];
    model.box(marble, at(0, 10.5, 29), 38, 22, 18, yaw, 12);
    model.add(marble, archGeometry(19.25, 11), at(0, 20.5, 24.24), yaw);
    model.add(cornice, archGeometry(19.25, 11, .38), at(0, 20.5, 24.27), yaw);
    model.cylinder(marble, at(0, 25.8, 23.6), 14.4, 14.35, 16.3, 32, 0, 9);
    model.cylinder(cornice, at(0, 33.9, 23.6), 14.6, 14.7, .58, 48);
    dome(...at(0, 34.2, 23.6), 14.65, 9.2, 30);
    for (let i = -3; i <= 3; i++) {
      const offset = .285 * i;
      const position = at(14.44 * Math.sin(offset), 25.8, 23.6 + 14.44 * Math.cos(offset));
      model.add(window, archGeometry(1.04, 5.41), position, yaw + offset);
      model.add(trim, archGeometry(1.04, 5.41, .24), position, yaw + offset);
    }

    const gable = new THREE.Shape()
      .moveTo(-13, -.8).lineTo(-13, 17).lineTo(0, 22.4)
      .lineTo(13, 17).lineTo(13, -.8).closePath();
    model.add(marble, new THREE.ExtrudeGeometry(gable, { depth: 6.5, bevelEnabled: false }), at(0, 0, front - 6.5), yaw);
    for (const side of [-1, 1]) {
      model.beam(cornice, at(0, 22.45, front + .04), at(13.3 * side, 16.93, front + .04), .20, .20, 5);
      const x = 15.3 * side;
      model.box(marble, at(x, 10.5, front - 5.5), 7.55, 22, 7.55, yaw);
      model.box(cornice, at(x, 21.6, front - 5.5), 7.91, .41, 7.91, yaw);
      dome(...at(x, 21.8, front - 5.5), 3.9, 2.45, 16);
      cross(...at(x, 24.15, front - 5.5), 2.65);
      for (const offset of [-.64, .64]) model.add(window, archGeometry(.41, 3.0), at(x + offset, 16.3, front - 1.70), yaw);
    }
    model.add(trim, new THREE.CircleGeometry(2.04, 40), at(0, 16.45, front + .15), yaw);
    model.add(window, new THREE.CircleGeometry(1.52, 40), at(0, 16.45, front + .19), yaw);
    for (let spoke = 0; spoke < 8; spoke++) {
      const angle = spoke * tau / 8;
      model.beam(trim, at(0, 16.45, front + .24), at(1.42 * Math.cos(angle), 16.45 + 1.42 * Math.sin(angle), front + .24), .067);
    }
    for (const x of [-7.0, 0, 7.0]) {
      const radius = x === 0 ? 3.02 : 2.35;
      const spring = x === 0 ? 8.32 : 7.12;
      model.add(window, archGeometry(radius, spring), at(x, .37, front + .11), yaw);
      model.add(trim, archGeometry(radius, spring, .60), at(x, .37, front + .15), yaw);
      model.box(bronze, at(x, 2.75, front + .22), radius * 1.46, 4.75, .18, yaw);
      model.box(trim, at(x, 5.38, front + .26), radius * 1.96, .27, .23, yaw);
      model.box(cornice, at(x, 2.55, front + .33), .12, 4.4, .10, yaw);
    }
    for (let i = 0; i < 4; i++) {
      model.box(stone, at(0, i * .18 - .85, front + 2.75), 31.8 - i * .5, 1.05, 6.6 - i * .83, yaw);
    }
  }

  model.cylinder(marble, [0, 38.7, 0], 23.5, 19, 8.0, 24);
  model.cylinder(marble, [0, 45.2, 0], 18.7, 18.5, 9.1, 48);
  for (const y of [41.4, 43, 49.8]) model.cylinder(y > 49 ? cornice : trim, [0, y, 0], 18.96, 18.96, .48, 48);
  for (let i = 0; i < 24; i++) {
    const angle = i / 24 * tau;
    const at = y => [18.56 * Math.sin(angle), y, 18.56 * Math.cos(angle)];
    model.add(window, archGeometry(1.08, 4.2), at(43.65), angle);
    model.add(trim, archGeometry(1.08, 4.2, .21), at(43.65), angle);
    model.box(trim, at(45.9), .13, 4.5, .24, angle);
  }
  dome(0, 50, 0, 18.5, 15.0, 48);
  cross(0, 64.5, 0, 14.5);
  const group = model.finish();
  group.rotation.y = Math.PI / 2 + .164;
  return group;
}

export function avalaTower(textures) {
  const model = architecture();
  const concrete = masonry(textures, '#c6c2b7');
  const cladding = surface('#c9c7bb', .71, .13);
  const dark = surface('#777973');
  const glass = surface('#486169', .34, .35);
  const rails = surface('#a7aba6', .5, .52);
  const red = surface('#b74438', .7, .15);
  const white = surface('#e6e2d4', .67, .16);
  const beacon = new THREE.MeshStandardMaterial({ color: '#a2261a', emissive: '#da3420', emissiveIntensity: 1.4 });

  for (let leg = 0; leg < 3; leg++) {
    const angle = leg * tau / 3 + Math.PI / 7;
    const at = (r, y) => [Math.sin(angle) * r, y, Math.cos(angle) * r];
    model.cylinder(dark, at(6.75, -1.0), 3.2, 3.1, 2.5, 6, angle);
    model.beam(concrete, at(6.75, -.6), at(2.1, 28.5), 2.92, 2.15, 3, angle);
  }
  model.cylinder(concrete, [0, 19.3, 0], 4.1, 4.6, 2.25, 6);
  model.cylinder(glass, [0, 21.65, 0], 4.37, 4.37, 3.15, 6);
  model.cylinder(concrete, [0, 24.2, 0], 4.7, 3.85, 2, 6);
  model.cylinder(concrete, [0, 63.1, 0], 4.0, 2.42, 78.2, 3, Math.PI / 7, 12);
  model.cylinder(concrete, [0, 105.5, 0], 2.55, 7.7, 7.85, 6, 0, 3);
  model.cylinder(cladding, [0, 111.3, 0], 7.7, 9.15, 3.85, 6);
  model.cylinder(dark, [0, 115.3, 0], 9.15, 9.14, 4.2, 6);
  for (const [bottom, tall, radius] of [[117.8, 3.55, 9.14], [122.75, 4, 9.0]]) {
    model.cylinder(glass, [0, bottom + tall / 2, 0], radius, radius, tall, 6);
    for (let face = 0; face < 6; face++) {
      const yaw = (face + .5) * tau / 6;
      const edge = radius * Math.cos(Math.PI / 6) + .06;
      for (let pane = -3; pane <= 3; pane++) {
        const x = pane * radius / 7;
        model.box(rails, [Math.cos(yaw) * x + Math.sin(yaw) * edge, bottom + tall / 2,
          -Math.sin(yaw) * x + Math.cos(yaw) * edge], .12, tall, .15, yaw);
      }
    }
  }
  for (const [y, r] of [[117.65, 9.22], [121.65, 9.23], [122.34, 9.04], [127.18, 9.03], [129.4, 7.8], [132.7, 6.72]]) {
    model.cylinder(cladding, [0, y, 0], r, r, .61, 6);
  }
  model.cylinder(concrete, [0, 131.95, 0], 6.95, 4.5, 5.15, 6);
  model.cylinder(cladding, [0, 135.2, 0], 4.45, 3.5, 2.9, 6);
  const sections = [[136.65, 1.74], [145, 1.73], [154, 1.53], [163, 1.30], [172, 1.16],
    [182, .85], [190, .63], [197, .41], [204.2, .17]];
  for (let i = 1; i < sections.length; i++) {
    const [lower, base] = sections[i - 1], [upper, tip] = sections[i];
    model.cylinder(i % 2 === 1 ? red : white, [0, (lower + upper) / 2, 0], base, tip, upper - lower, 12);
    if (i < 5) model.cylinder(dark, [0, upper - .12, 0], tip * 1.52, tip * 1.52, .32, 12);
  }
  model.cylinder(beacon, [0, 204.4, 0], .22, .22, .5, 10);
  for (let i = 0; i < 6; i++) {
    const angle = i / 6 * tau;
    const r = 8.3;
    model.cylinder(beacon, [r * Math.sin(angle), 127.65, r * Math.cos(angle)], .16, .16, .38, 8);
  }
  return model.finish();
}

// Tašmajdan: stepped Gračanica-inspired masses, five drums and banded sandstone.
export function saintMark(textures) {
  const model = architecture();
  const red = masonry(textures,'#aa7865');
  const pale = masonry(textures,'#d5b495');
  const plinth = masonry(textures,'#a79985');
  const roof = surface('#405754',.66,.15);
  const glass = surface('#423c36');
  const door = surface('#544031');
  const metal = surface('#8e805e',.5,.28);
  function courses(x,z,width,depth,base,top) {
    model.box(red,[x,(base+top)/2,z],width,top-base,depth,0,3);
    for (let y=base+1.25;y<top-.3;y+=1.46) {
      model.box(pale,[x,y,z],width+.045,.16,depth+.045);
    }
    model.box(pale,[x,top-.12,z],width+.3,.24,depth+.3);
  }
  function cap(x,z,width,depth,y,rise) {
    const geometry = new THREE.CylinderGeometry(.06,1,rise,4,1,false,Math.PI/4);
    geometry.scale(width/Math.SQRT2,1,depth/Math.SQRT2);
    model.add(roof,geometry,[x,y+rise/2,z]);
  }
  function arch(x,y,z,rise,radius,yaw=0,material=glass) {
    model.add(pale,archGeometry(radius+.34,rise,.22),[x,y,z],yaw);
    model.add(material,archGeometry(radius,rise),[x-.017*Math.sin(yaw),y,z-.017*Math.cos(yaw)],yaw);
  }
  function drum(x,z,base,radius,height,capHeight) {
    model.cylinder(red,[x,base+height/2,z],radius,radius,height,8);
    for (let y=base+.55;y<base+height;y+=1.45) model.cylinder(pale,[x,y,z],radius+.07,radius+.07,.16,8);
    for (let i=0;i<8;i++) {
      const yaw = (i+.5)*tau/8;
      const r = radius*.927;
      model.add(glass,archGeometry(radius*.17,height*.52),
        [x+Math.sin(yaw)*r,base+height*.21,z+Math.cos(yaw)*r],yaw);
    }
    model.cylinder(pale,[x,base+height,z],radius*1.06,radius*1.06,.34,8);
    for (const [low,high,from,to] of [[0,.35,1.06,.92],[.35,.72,.92,.63],[.72,1,.63,.09]]) {
      model.cylinder(roof,[x,base+height+(low+high)*capHeight/2,z],radius*from,radius*to,(high-low)*capHeight,8);
    }
    const y = base+height+capHeight;
    model.box(metal,[x,y+1,z],.22,2.1,.22);
    model.box(metal,[x,y+1.32,z],1.25,.22,.22);
  }

  model.box(plinth,[0,.4,0],32,2.6,59);
  courses(0,1,29,51,1.25,19);
  courses(0,-1,43,23,1.25,21.5);
  cap(0,-1,44,24,21.5,6.8);
  cap(0,1,30,52,19,7.4);
  courses(0,-2,23,24,22.2,30.5);
  cap(0,-2,24,25,30.5,5.5);
  drum(0,-2,34,7.5,18,6.2);
  for (const x of [-10.65,10.65]) for (const z of [-14.4,15.5]) {
    courses(x,z,8,8,23,28.5);
    drum(x,z,28.5,3.25,8.4,3);
  }
  // Recessed three-bay porch on the west approach, with north and south arched windows.
  courses(0,25.6,30.5,7.6,1.2,14.1);
  cap(0,25.6,31,8.1,14.1,3.1);
  for (const x of [-10.5,0,10.5]) arch(x,1.28,29.49,x===0 ? 6 : 4.8,x===0 ? 2.37 : 1.82,0,door);
  for (const side of [-1,1]) {
    for (const z of [-8,0,8]) arch(side*21.53,6,z,6.7,1.17,side*Math.PI/2);
    for (const z of [-20,17]) arch(side*14.55,6.7,z,5.4,1.26,side*Math.PI/2);
    arch(side*11.53,23.9,-2,3.6,1.45,side*Math.PI/2);
  }
  for (let i=0;i<5;i++) model.box(plinth,[0,.03+i*.14,29.4-i*.31],31-i*.3,.14,2.8);
  return model.finish();
}

// The retail podium stays on its mapped footprint. The dark tower rises through it.
export function belgradePalace(textures) {
  const model = architecture({instanceBoxes:true});
  const cladding = masonry(textures,'#373534',.13);
  const trim = surface('#45423f',.66,.16);
  const opening = surface('#25282a');
  const glazing = ['#63737b','#76858a','#52636b','#8b8b80'].map(color=>surface(color,.38,.18));
  const width = 25.6, depth = 20.4, base = 15.5, shaft = 91.8, roof = 100.15;
  model.box(cladding,[0,(base+shaft)/2,0],width,shaft-base,depth);
  model.box(opening,[0,(shaft+roof)/2,0],width-3,roof-shaft,depth-3);
  model.box(trim,[0,99.65,0],width+.48,1.4,depth+.48);
  model.box(cladding,[0,100.40,0],width+.16,.23,depth+.16);
  model.box(trim,[3.3,100.96,1],8.2,.98,7.1);
  model.beam(trim,[-3,100,1],[-3,106.8,1],.21,.085,6);
  model.beam(trim,[1.2,101,-3],[1.2,104.4,-3],.15,.06,6);
  for (const [span,across,yaw,bays] of [[width,depth,0,12],[depth,width,Math.PI/2,9]]) {
    function at(x,y,z) { return [x*Math.cos(yaw)+z*Math.sin(yaw),y,z*Math.cos(yaw)-x*Math.sin(yaw)]; }
    for (const side of [-1,1]) {
      const face = side*across/2;
      const spacing = (span-1.9)/bays;
      for (const x of [-span/2+.44,span/2-.44]) model.box(cladding,at(x,(base+roof)/2,face),.93,roof-base,.33,yaw);
      model.box(trim,at(0,shaft-.22,face),span-1.8,.46,.25,yaw);
      model.box(glazing[2],at(0,shaft+1.1,face-side*.46),span-2,2.4,.32,yaw);
      for (let i=0;i<=bays;i++) {
        const x = (i-bays/2)*spacing;
        model.box(trim,at(x,(base+shaft)/2,face+side*.05),.24,shaft-base,.27,yaw);
        model.box(trim,at(x,(shaft+roof)/2,face),.24,roof-shaft,.47,yaw);
        if (i===bays) continue;
        for (let floor=0;floor<23;floor++) {
          const phase = (floor*13+i*7+bays*side+30)%23;
          const pane = glazing[phase<3 ? 3 : phase<7 ? 1 : phase<12 ? 2 : 0];
          const y = base+(shaft-base)/23*(floor+.54);
          model.box(pane,at(x+spacing*.5,y,face+side*.035),spacing-.24,2.17,.14,yaw);
        }
      }
    }
  }
  return model.finish();
}

export function rudo(textures) {
  const model = architecture({instanceBoxes:true});
  const concrete = masonry(textures,'#a19b8c',.36);
  const bands = surface('#c4bcae');
  const frame = surface('#e2ddd2');
  const glass = surface('#4f5d60',.50,.09);
  const blind = surface('#a1a9a4');
  const widths = [56,49,41,34,27,21,14];
  const depth = 18.4;
  for (const [tier,width] of widths.entries()) {
    const bottom = tier*12;
    const top = bottom+12;
    const base = tier === 0 ? -1.25 : bottom;
    model.box(concrete,[0,(base+top)/2,0],width,top-base,depth,0,3);
    model.box(bands,[0,top-.22,0],width+.28,.43,depth+.28);
    for (let side=0;side<4;side++) {
      const yaw = side*Math.PI/2;
      const span = side%2 ? depth : width;
      const edge = (side%2 ? width : depth)/2;
      const at = (x,y,offset=0) => [x*Math.cos(yaw)+(edge+offset)*Math.sin(yaw),y,
        (edge+offset)*Math.cos(yaw)-x*Math.sin(yaw)];
      const count = Math.floor((span-.55)/3.53);
      const spacing = (span-.62)/count;
      for (let floor=0;floor<4;floor++) {
        const y = bottom+floor*3+1.8;
        for (let i=0;i<count;i++) {
          const x = (i+.5-count/2)*spacing;
          if (side===0 && Math.abs(x)<1.7) continue;
          const phase = (i*7 + floor*11 + tier*5 + side*3)%17;
          const balcony = i%4===1 && side%2===0 || side%2===1 && i===1;
          model.box(phase<4 ? blind : glass,at(x,y,.05),spacing-.76,1.44,.16,yaw);
          model.box(frame,at(x-.34,y,.16),.15,1.45,.12,yaw);
          model.box(phase<7 ? frame : bands,at(x,y-.77,balcony ? .54 : .13),
            spacing-.65,balcony ? .50 : .18,balcony ? 1.27 : .24,yaw);
        }
      }
    }
  }
  model.box(concrete,[0,41.5,9.45],2.6,84,1.06);
  model.box(bands,[0,84.54,1.4],7.9,1.15,6.4);
  return model.finish();
}
