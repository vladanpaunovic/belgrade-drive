import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const metal = new THREE.MeshStandardMaterial({ color: '#525953', metalness: .48, roughness: .63 });
const iron = new THREE.MeshStandardMaterial({ color: '#2b3432', metalness: .51, roughness: .69 });
const wood = new THREE.MeshStandardMaterial({ color: '#816249', roughness: .85 });
const paper = new THREE.MeshStandardMaterial({ color: '#b7a185', roughness: .95 });
const rubber = new THREE.MeshStandardMaterial({ color: '#242727', roughness: .94 });
const paint = new THREE.MeshStandardMaterial({ color: '#6e8a76', metalness: .34, roughness: .55 });
const chrome = new THREE.MeshStandardMaterial({ color: '#86928c', metalness: .66, roughness: .35 });

function build(radius, make) {
  const parts = new Map();
  const shape = (geometry, material, x, y, z, pitch = 0, yaw = 0) => {
    geometry.rotateX(pitch).rotateY(yaw).translate(x, y, z);
    if (!parts.has(material)) parts.set(material, []);
    parts.get(material).push(geometry);
  };
  const box = (m, x, y, z, w, h, d, pitch = 0) => shape(new THREE.BoxGeometry(w, h, d), m, x, y, z, pitch);
  const line = (m, a, b, radius) => {
    const start = new THREE.Vector3(...a);
    const vector = new THREE.Vector3(...b).sub(start);
    const rotation = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), vector.clone().normalize());
    const geometry = new THREE.CylinderGeometry(radius, radius, vector.length(), 7);
    geometry.applyQuaternion(rotation);
    shape(geometry, m, ...start.addScaledVector(vector, .5).toArray());
  };
  make(box, line, shape);
  const pieces = Array.from(parts, ([material, geometries]) => {
    const geometry = mergeGeometries(geometries);
    geometries.forEach(item => item.dispose());
    return { material, geometry, offset: new THREE.Matrix4() };
  });
  return { pieces, radius };
}

function menuPaper() {
  const canvas = document.createElement('canvas');
  canvas.width = 240;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#e0d3b6';
  ctx.fillRect(0, 0, 240, 320);
  ctx.fillStyle = '#313b36';
  ctx.fillRect(9, 9, 222, 302);
  ctx.fillStyle = '#e0d3b6';
  ctx.font = 'bold 34px Georgia';
  ctx.textAlign = 'center';
  ctx.fillText('Dnevni meni', 120, 64, 194);
  ctx.font = '20px Georgia';
  ['Domaća kafa', 'Doručak', 'Kolači'].forEach((text, row) => {
    ctx.fillText(text, 120, 119 + row * 55);
    ctx.fillRect(49, 127 + row * 55, 142, 1);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map, roughness: .89 });
}

export function streetFurniture() {
  return {
    menu: build(.29, (box, _line, shape) => {
      for (const sign of [-1, 1]) box(wood, 0, .39, sign * .105, .47, .76, .039, sign * .27);
      for (const x of [-.18, .18]) box(iron, x, .06, 0, .04, .026, .35);
      shape(new THREE.PlaneGeometry(.408, .635), menuPaper(), 0, .391, .128, .27);
    }),
    cartons: build(.37, box => {
      box(wood, 0, .045, 0, .63, .082, .48);
      box(paper, -.129, .209, 0, .34, .244, .38);
      box(paper, .163, .164, -.045, .236, .154, .31);
      box(paper, -.166, .401, -.052, .249, .149, .23);
      for (const [x, y, z, d] of [[-.13,.337,0,.38],[.16,.246,-.045,.31],[-.166,.477,-.052,.23]]) {
        box(wood, x, y, z, .027, .004, d);
      }
    }),
    cabinet: build(.335, box => {
      box(wood, 0, .042, 0, .60, .084, .36);
      box(metal, 0, .459, 0, .528, .80, .321);
      box(paint, 0, .48, .166, .489, .709, .019);
      box(iron, .186, .542, .183, .045, .025, .020);
      for (let i = 0; i < 4; i++) box(iron, -.074, .64 + .037 * i, .177, .149, .009, .008);
    }),
    bollard: build(.15, (_box, _line, shape) => {
      shape(new THREE.CylinderGeometry(.103,.115,.054,10), iron, 0,.031,0);
      shape(new THREE.CylinderGeometry(.061,.064,.61,10), metal, 0,.33,0);
      shape(new THREE.CylinderGeometry(.065,.065,.056,10), chrome, 0,.571,0);
      shape(new THREE.CylinderGeometry(.035,.067,.058,10), iron, 0,.655,0);
    }),
    bicycle: build(.83, (box, line, shape) => {
      for (const z of [-.539,.539]) {
        shape(new THREE.TorusGeometry(.288,.024,5,20), rubber, 0,.324,z,0,Math.PI/2);
        shape(new THREE.TorusGeometry(.273,.009,5,20), chrome, 0,.324,z,0,Math.PI/2);
        for (let i = 0; i < 10; i++) {
          const a = i * Math.PI / 5;
          line(chrome, [0,.324,z], [0,.324 + Math.cos(a) * .269,z + Math.sin(a) * .269], .0025);
        }
      }
      const crank = [0,.369,-.143], seat = [0,.801,-.276], stem = [0,.76,.33];
      for (const [a, b] of [[crank,seat],[seat,stem],[stem,crank],[crank,[0,.325,-.539]],[seat,[0,.325,-.539]],[stem,[0,.324,.539]]]) {
        line(paint,a,b,.019);
      }
      line(chrome, seat,[0,.883,-.298],.013);
      line(chrome, stem,[0,.924,.251],.014);
      line(iron,[-.192,.924,.251],[.192,.924,.251],.013);
      box(rubber,0,.894,-.304,.143,.035,.205);
      line(iron,crank,[.145,.021,-.09],.008);
      box(iron,0,.595,-.59,.174,.018,.29);
    }),
  };
}
