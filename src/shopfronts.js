import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const material = (color, options) => new THREE.MeshStandardMaterial({ color, roughness: .76, ...options });
const metal = material('#302f2b', { roughness: .55, metalness: .44 });
const stone = material('#787163', { roughness: .92 });
const tile = material('#b49e83', { roughness: .86 });
const timber = material('#7a5234');
const back = material('#52453a', { emissive: '#70523e', emissiveIntensity: .21 });
const trim = material('#b3956f', { emissive: '#67452a', emissiveIntensity: .15 });
const brass = material('#b79a67', { roughness: .41, metalness: .63 });
const light = material('#ffdfa6', { emissive: '#ffc982', emissiveIntensity: 1.42 });
const glass = material('#88a7ab', {
  transparent: true, opacity: .17, depthWrite: false, roughness: .14, metalness: .58,
});
const packages = ['#a64d36', '#c8a658', '#a9a691', '#416c62', '#7b474b', '#657e94']
  .map(color => material(color, { emissive: color, emissiveIntensity: .065 }));

function roomFloor(width, depth) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 384;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#716759';
  ctx.fillRect(0, 0, 384, 384);
  const tones = ['#8b7f6b', '#837764', '#938571', '#807461', '#8d816c'];
  const rows = Math.round(depth / .28);
  const cols = Math.round(width / .28);
  const w = 384 / cols;
  const h = 384 / rows;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = tones[(row * 19 + col * 7 + row % 2) % tones.length];
      ctx.fillRect(col * w + .8, row * h + .8, w - 1.6, h - 1.6);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return material('#ffffff', { map, roughness: .77 });
}

function atelier() {
  const parts = new Map();
  function solid(geometry, mat, x, y, z, rx = 0, ry = 0) {
    geometry.rotateX(rx).rotateY(ry).translate(x, y, z);
    if (!parts.has(mat)) parts.set(mat, []);
    parts.get(mat).push(geometry);
  }
  return {
    box: (mat, x, y, z, w, h, d, rx = 0) => solid(new THREE.BoxGeometry(w, h, d), mat, x, y, z, rx),
    pane: (mat, x, y, z, w, h, ry = 0, rx = 0) => solid(new THREE.PlaneGeometry(w, h), mat, x, y, z, rx, ry),
    tube: (mat, x, y, z, radius, height) => solid(new THREE.CylinderGeometry(radius, radius * .78, height, 10), mat, x, y, z),
    addTo(group) {
      for (const [mat, geometries] of parts) {
        const mesh = new THREE.Mesh(mergeGeometries(geometries), mat);
        mesh.receiveShadow = true;
        mesh.castShadow = !mat.transparent && mat !== light;
        if (mat === glass) mesh.renderOrder = 2;
        group.add(mesh);
        geometries.forEach(geometry => geometry.dispose());
      }
    },
  };
}

function signMaterial(text, paint, lettering, serif) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, 512, 112);
  ctx.strokeStyle = lettering;
  ctx.globalAlpha = .48;
  ctx.strokeRect(10, 8, 492, 96);
  ctx.globalAlpha = 1;
  ctx.fillStyle = lettering;
  ctx.font = `bold ${text.length > 12 ? 42 : 58}px ${serif ? 'Georgia' : 'Arial'}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 56, 463);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return material('#ffffff', { map });
}

function merchandise(box, w, depth, kind) {
  const z = -depth + .28;
  box(timber, 0, 1.24, z, w - .27, 2.25, .09);
  for (let level = 0; level < 4; level++) {
    const y = .36 + level * .49;
    box(trim, 0, y, z + .13, w - .32, .039, .32);
    const book = kind === 'books';
    let left = -w / 2 + .30;
    for (let col = 0; left + .12 < w / 2 - .27; col++) {
      const color = packages[(col * 3 + level * 7 + col % 4) % packages.length];
      const stack = (col * 5 + level * 3) % 6;
      const height = book ? .175 + stack * .028 : .09 + stack * .022;
      const width = book ? .043 + stack * .012 : .095 + stack * .006;
      const x = left + width * .5;
      box(color, x, y + height / 2, z + .285, width, height, book ? .14 : .102);
      if (col % 4 !== 0) box(trim, x, y + height * .77, z + (book ? .356 : .338), width * .57, .008, .004);
      left += width + (col % 7 === 5 ? .071 : .007);
    }
  }
}

function buildWindow(details, fitting, width, kind, accent) {
  const { box, pane } = fitting;
  const frontZ = .113;
  const depth = kind === 'books' ? 3.09 : 2.69;
  const half = width / 2;
  const door = width > 3.7 ? width * .13 : 0;
  const doorWidth = Math.min(.95, width * .32);
  const jambs = [-half + .043, door - doorWidth / 2, door + doorWidth / 2, half - .043];
  // The wall opening is wider than the glass and the floor rises to a stone sill.
  box(tile, 0, -.007, (frontZ - depth) * .5, width, .088, depth + frontZ);
  pane(roomFloor(width, depth), 0, .039, (frontZ - depth) * .5, width, depth + frontZ, 0, -Math.PI / 2);
  box(back, 0, 1.46, -depth, width, 2.95, .09);
  box(back, 0, 2.86, -depth / 2, width, .17, depth + .16);
  for (const side of [-1, 1]) {
    box(back, side * half, 1.44, -depth / 2, .135, 2.92, depth + .43);
    box(stone, side * (half + .031), 1.44, .088, .116, 2.96, .31);
  }
  box(stone, 0, .016, .208, width + .055, .079, .28);
  box(stone, 0, 2.85, .098, width + .17, .18, .32);
  box(metal, 0, 2.29, frontZ, width, .049, .065);
  for (const x of jambs) box(metal, x, 1.5, frontZ, .058, 2.75, .088);
  for (let bay = 0; bay < jambs.length - 1; bay++) {
    const [left, right] = jambs.slice(bay, bay + 2);
    const x = (left + right) * .5;
    const sill = bay === 1 ? .084 : .284;
    pane(glass, x, (sill + 2.834) * .5, frontZ - .022, right - left, 2.834 - sill);
    if (bay !== 1) box(accent, x, .27, frontZ, right - left, .25, .072);
  }
  box(brass, door + doorWidth * .32, 1.135, .179, .028, .25, .042);
  box(metal, door, .073, .143, doorWidth, .048, .051);
  for (const x of [-width * .25, width * .25]) {
    box(light, x, 2.754, -depth * .52, .38, .021, .17);
  }
  if (kind === 'books' || kind === 'sweets') {
    merchandise(details.box, width, depth, kind);
    details.box(timber, -width * .28, .78, -.80, width * .35, .096, .48);
    details.box(accent, -width * .28, .37, -.80, width * .32, .72, .42);
    for (let i = 0; i < 4; i++) {
      details.box(packages[i], -width * .41 + i * .13, .925, -.69, .105, .23, .063, -.18);
    }
    return;
  }
  details.box(timber, 0, .93, -depth + .59, width - .42, .15, .52);
  details.box(accent, 0, .47, -depth + .56, width - .55, .9, .48);
  details.box(metal, -.35, 1.15, -depth + .55, .57, .29, .33);
  details.box(brass, -.35, 1.225, -depth + .742, .47, .06, .063);
  details.box(metal, -.35, 1.283, -depth + .552, .51, .024, .30);
  for (const x of [-.49, -.21]) {
    details.tube(brass, x, 1.169, -depth + .771, .031, .039);
    details.tube(trim, x, 1.316, -depth + .55, .043, .064);
  }
  for (let i = 0; i < 5; i++) {
    details.tube(trim, width * .12 + i * .092, 1.07, -depth + .58, .034, .14);
  }
  const shelfWidth = Math.min(width * .47, 1.42);
  for (const height of [1.53, 1.91]) {
    details.box(timber, -width * .20, height, -depth + .155, shelfWidth, .037, .26);
    for (let i = 0; i < 5; i++) {
      const x = -width * .20 + (i - 2) * shelfWidth / 5.6;
      const size = .062 + (i % 3) * .019;
      details.tube(i % 3 ? trim : packages[3], x, height + size * .6, -depth + .19, .032 + .01 * (i % 3), size);
    }
  }
  const board = signMaterial('KAFA · ČAJ', '#343c32', '#d8c6a2', true);
  details.box(timber, width * .22, 1.93, -depth + .08, shelfWidth * .8, .37, .05);
  details.pane(board, width * .22, 1.93, -depth + .108, shelfWidth * .74, .31);
  for (const x of [-half + .41, half - .42]) {
    details.box(timber, x, .72, -.73, .57, .055, .45);
    details.box(metal, x, .40, -.73, .054, .63, .054);
    details.box(stone, x, .17, -.73, .25, .06, .26);
    details.tube(trim, x + .12, .769, -.77, .031, .032);
    const chairX = x - Math.sign(x) * .36;
    details.box(timber, chairX, .442, -.41, .31, .05, .29);
    details.box(timber, chairX, .683, -.247, .31, .092, .043);
    for (const side of [-1, 1]) {
      details.box(metal, chairX + side * .126, .22, -.516, .022, .43, .022);
      details.box(metal, chairX + side * .126, .375, -.267, .022, .74, .022);
    }
  }
}

export function addStorefronts(scene, sites) {
  for (const site of sites) {
    if (site.mount === 'photo') continue;
    const { x, y, z, nx, nz, width, mount, address, name, display, paint, lettering, serif, opening, interior } = site;
    const shop = new THREE.Group();
    shop.position.set(x, y, z);
    shop.rotation.y = Math.atan2(nx, nz);
    shop.name = `Storefront: ${name} · ${address}`;
    shop.userData.address = address;
    const accent = material(paint);
    const sign = signMaterial(display, paint, lettering, serif);
    const fitting = atelier();
    const { box, pane } = fitting;
    if (mount === 'blade') {
      const height = 3.20;
      box(metal, 0, height + .28, .32 + width / 2, .055, .055, width + .26);
      box(accent, 0, height, .43 + width / 2, .072, .48, width);
      for (const side of [-1, 1]) {
        pane(sign, side * .037, height, .43 + width / 2, width - .04, .43, side * Math.PI / 2);
      }
    } else {
      if (opening) {
        const details = atelier();
        buildWindow(details, fitting, width, interior, accent);
        const stock = new THREE.Group();
        stock.name = 'Shop interior';
        details.addTo(stock);
        const detail = new THREE.LOD();
        detail.addLevel(stock, 0);
        detail.addLevel(new THREE.Group(), 55);
        shop.add(detail);
      }
      const projection = opening ? .181 : .262;
      box(accent, 0, 3.073, projection, width + .13, .408, .12);
      pane(sign, 0, 3.073, projection + .061, width, .348);
      if (mount === 'awning') {
        box(accent, 0, 2.90, .686, width + .28, .035, 1.02, .28);
        box(accent, 0, 2.694, 1.181, width + .28, .137, .039);
        for (const side of [-1, 1]) box(metal, side * width * .465, 2.742, .676, .025, .026, 1.0, .073);
      }
    }
    fitting.addTo(shop);
    scene.add(shop);
  }
}
