import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makePedestrian } from './actors.js';
import { playerCharacters } from './player-identity.js';

let caciPieces;
let notebookPieces;

function makeNotebook() {
  const face = document.createElement('canvas');
  face.width = 168;
  face.height = 216;
  const ink = face.getContext('2d');
  ink.fillStyle = '#bac5ad';
  ink.fillRect(0, 0, 168, 216);
  ink.fillStyle = '#334a42';
  ink.fillRect(0, 0, 168, 60);
  ink.fillStyle = '#ffeed7';
  ink.font = 'bold 22px sans-serif';
  ink.textAlign = 'center';
  ink.fillText('PLENUM', 84, 38);
  ink.fillStyle = '#23372d';
  ink.font = 'bold 20px sans-serif';
  ink.fillText('BELEŠKE', 84, 98);
  ink.fillStyle = '#66726a';
  for (const [index, width] of [112, 99, 118].entries()) ink.fillRect(24, 120 + index * 16, width, 3);
  const map = new THREE.CanvasTexture(face);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 2;

  const binding = new THREE.Mesh(new RoundedBoxGeometry(.109, .141, .014, 2, .004),
    new THREE.MeshStandardMaterial({ color: '#404d42', roughness: .88 }));
  const cover = new THREE.Mesh(new THREE.PlaneGeometry(.100, .132),
    new THREE.MeshStandardMaterial({ map, roughness: .83 }));
  cover.position.z = .0075;
  const book = new THREE.Group();
  book.name = 'Plenum notebook';
  book.add(binding, cover);
  book.rotation.set(-.09, -.12, -.15);
  book.visible = false;
  return book;
}

function clothRings(rings, pointFor) {
  const columns = 40;
  const positions = [];
  const uv = [];
  const indices = [];
  for (const [row, ring] of rings.entries()) {
    for (let column = 0; column <= columns; column++) {
      const fraction = column / columns;
      positions.push(...pointFor(ring, fraction));
      uv.push(fraction, row / (rings.length - 1));
      if (row === 0 || column === 0) continue;
      const i = row * (columns + 1) + column;
      const previous = i - columns - 1;
      indices.push(previous - 1, previous, i, previous - 1, i, i - 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Profile dimensions are in metres relative to the Rocketbox tracksuit rig.
const maskRings = [
  [1.49, .073, -.056, .093, 0], [1.536, .077, -.077, .106, 0],
  [1.567, .091, -.091, .140, 0], [1.604, .103, -.107, .158, 0],
  [1.641, .107, -.112, .179, 0], [1.657, .105, -.114, .169, .34],
  [1.667, .104, -.114, .155, .71], [1.687, .103, -.115, .150, .78],
  [1.703, .102, -.114, .149, .67], [1.713, .101, -.111, .147, .38],
  [1.721, .100, -.109, .145, 0], [1.750, .095, -.102, .139, 0],
  [1.780, .085, -.103, .126, 0], [1.810, .067, -.088, .107, 0],
  [1.831, .040, -.061, .066, 0], [1.844, .0005, .001, .002, 0],
];

function maskPoint([y, width, back, front, opening], fraction) {
  const angle = opening + fraction * (2 * Math.PI - 2 * opening);
  return [width * Math.sin(angle), y, (front + back + (front - back) * Math.cos(angle)) * .5];
}

const hoodRings = [
  [.118, .125, 1.665, .173, .187, .053],
  [.094, .139, 1.668, .187, .187, .038],
  [.049, .140, 1.670, .191, .182, .025],
  [-.013, .133, 1.674, .186, .176, .005],
  [-.071, .119, 1.676, .168, .152, -.005],
  [-.115, .091, 1.682, .130, .112, -.009],
  [-.141, .057, 1.688, .082, .062, -.011],
  [-.156, .0005, 1.689, .001, .001, 0],
];

function hoodPoint([z, width, center, crown, hem, tilt], fraction) {
  const angle = fraction * 2 * Math.PI;
  const height = Math.cos(angle);
  const crease = Math.sin(angle * 3) * .002 + Math.sin(angle * 5) * .001;
  return [width * Math.sin(angle), center + height * (height > 0 ? crown : hem), z + tilt * height + crease];
}

function createCaciHeadwear() {
  const fabric = document.createElement('canvas');
  fabric.width = fabric.height = 32;
  const ink = fabric.getContext('2d');
  ink.fillStyle = '#888';
  ink.fillRect(0, 0, 32, 32);
  ink.fillStyle = '#a6a6a6';
  for (let x = 0; x < 32; x += 4) {
    for (let y = 0; y < 32; y += 4) ink.fillRect(x + (y % 8) / 4, y, 2, 3);
  }
  const weave = new THREE.CanvasTexture(fabric);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(13, 10);
  const mask = new THREE.Mesh(clothRings(maskRings, maskPoint),
    new THREE.MeshStandardMaterial({ color: '#15171a', roughness: .98, side: THREE.DoubleSide, bumpMap: weave, bumpScale: .0007 }));
  mask.name = 'Knit balaclava';
  const hood = new THREE.Mesh(clothRings(hoodRings, hoodPoint),
    new THREE.MeshStandardMaterial({ color: '#24282e', roughness: .95, side: THREE.DoubleSide }));
  hood.name = 'Raised tracksuit hood';

  const edge = new THREE.CatmullRomCurve3(Array.from({ length: 28 }, (_, i) =>
    new THREE.Vector3(...hoodPoint(hoodRings[0], i / 28))), true);
  const hem = new THREE.Mesh(new THREE.TubeGeometry(edge, 56, .0027, 5, true),
    new THREE.MeshStandardMaterial({ color: '#303339', roughness: .92 }));
  hem.name = 'Hood binding';

  const headwear = new THREE.Group();
  headwear.add(mask, hood, hem);
  for (const piece of headwear.children) {
    piece.castShadow = true;
    piece.receiveShadow = true;
  }
  return headwear;
}

function attachToBone(body, item, name) {
  body.add(item);
  body.getObjectByName(name).attach(item);
}

export function makePlayerAvatar(scene, assets, character, expressive = false) {
  const avatar = makePedestrian(scene, assets[playerCharacters[character].asset], { expressive });
  const body = avatar.pedestrian;
  body.userData.character = character;
  if (character === 'caci') {
    body.traverse(node => { if (node.isMesh && node.material.name === 'm024_opacity') node.visible = false; });
    caciPieces ??= createCaciHeadwear();
    attachToBone(body, caciPieces.clone(), 'Bip01_Head');
  } else if (character === 'student') {
    notebookPieces ??= makeNotebook();
    const book = notebookPieces.clone();
    const hand = body.getObjectByName('Bip01_R_Hand');
    book.position.copy(body.worldToLocal(hand.getWorldPosition(new THREE.Vector3()))).add(new THREE.Vector3(.03, -.058, .014));
    attachToBone(body, book, hand.name);
  }
  return avatar;
}
