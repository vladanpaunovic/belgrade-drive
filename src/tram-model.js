import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// GSP Q.29.97.100 and CAF general arrangement Q.29.00.401 (see public/data/CREDITS.txt).
const moduleLengths = [6.8505, 6.07, 3.825, 6.07, 6.8505];
const gangway = .675;
import { transitDimensions } from './transit-dimensions.js';

export const tramSize = transitDimensions(0);
const halfLength = tramSize.length / 2;
const roofHeight = tramSize.height;
// Front of the vehicle is +Z. The destination display follows the rake of the upper glass.
export const tramDisplay = { height: 2.945, z: halfLength - .716, pitch: -.42 };
const contactHeight = 5.5; // Height above railhead in the city's contact-wire mesh.

export function buildTram() {
  const tram = new THREE.Group();
  const material = (color, roughness, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .16 });
  const glazing = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .22, metalness: .25 });
  const red = [paint, new THREE.Color('#cf232c')];
  const blue = [paint, new THREE.Color('#1d305a')];
  const white = [paint, new THREE.Color('#eeede7')];
  const glass = [glazing, new THREE.Color('#263c44')];
  const cabGlass = [glazing, new THREE.Color('#2d5059')];
  const trim = material('#202429', .72);
  const rubber = material('#333638', .89);
  const steel = material('#747c7e', .46, .45);
  const lens = (color, emissiveIntensity) =>
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity, roughness: .28 });
  const headlight = lens('#fff1d4', .45);
  const tailLight = lens('#e3262c', .45);
  const amber = lens('#e4992e', .28);

  // Merge the materials once. The transit pool clones only the mesh nodes.
  const parts = new Map();
  function collect(geometry, finish) {
    const [base, tint] = Array.isArray(finish) ? finish : [finish];
    if (tint) {
      const colors = new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3);
      for (let i = 0; i < colors.count; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
      geometry.setAttribute('color', colors);
    }
    if (!parts.has(base)) parts.set(base, []);
    geometry.deleteAttribute('uv');
    parts.get(base).push(geometry);
  }
  const pose = new THREE.Object3D();
  function solid(geometry, finish, x, y, z, rx = 0, rz = 0) {
    pose.position.set(x, y, z);
    pose.rotation.set(rx, 0, rz);
    pose.updateMatrix();
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    if (part !== geometry) geometry.dispose();
    collect(part.applyMatrix4(pose.matrix), finish);
  }
  const box = (w, h, l, finish, x, y, z) =>
    solid(new THREE.BoxGeometry(w, h, l), finish, x, y, z);
  function bar(a, b, width, finish) {
    const start = new THREE.Vector3(...a);
    const end = new THREE.Vector3(...b);
    const direction = end.clone().sub(start);
    const geometry = new THREE.BoxGeometry(width, direction.length(), width);
    pose.position.copy(start.lerp(end, .5));
    pose.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
    pose.updateMatrix();
    collect(geometry.toNonIndexed().applyMatrix4(pose.matrix), finish);
    geometry.dispose();
  }

  // Keep smooth normals across the paint bands and around the swept cab corners.
  function skin(rows, finishAt, reverse = false) {
    const columns = rows[0].length;
    const indices = [];
    const bands = new Map();
    for (let row = 0; row < rows.length - 1; row++) {
      for (let column = 0; column < columns - 1; column++) {
        const a = row * columns + column;
        const b = a + 1;
        const c = a + columns;
        const d = c + 1;
        const face = reverse ? [a, c, b, b, c, d] : [a, b, c, b, d, c];
        indices.push(...face);
        const finish = finishAt(row, column);
        if (!bands.has(finish)) bands.set(finish, []);
        bands.get(finish).push(...face);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    for (const [finish, faces] of bands) {
      geometry.setIndex(faces);
      collect(geometry.toNonIndexed(), finish);
    }
    geometry.dispose();
  }

  const shellProfile = [
    [.16, 1.02, blue], [.26, 1.09, blue], [.64, 1.14, red],
    [1.22, 1.146, trim], [2.63, 1.146, red], [2.94, 1.14, white],
    [3.13, 1.10, white], [3.25, 1.01, white], [3.34, .84, white],
    [roofHeight, .57],
  ];
  function saloon(back, front) {
    const rows = shellProfile.map(([y, x]) => [[x, y, front], [x, y, back], [-x, y, back], [-x, y, front]]);
    // Each open end is closed by a gangway or cab.
    for (const column of [0, 2]) skin(rows.map(row => row.slice(column, column + 2)), i => shellProfile[i][2]);
    skin([rows.at(-1).slice(0, 2), rows.at(-1).slice(2).reverse()], () => white);
    skin([rows[0].slice(0, 2), rows[0].slice(2).reverse()], () => blue, true);
  }

  function windows(side, from, to, count) {
    const span = (to - from) / count;
    for (let i = 0; i < count; i++) {
      const z = from + span * (i + .5);
      box(.008, 1.32, span - .06, glass, side * 1.146, 1.91, z);
    }
  }

  // The four double doors are in the two suspended cars. The end cars each have one narrow door.
  function door(z, width, double) {
    const x = -1.14;
    box(.016, 2.318, width + .08, trim, x, 1.459, z);
    const leaves = double ? [-1, 1] : [0];
    const leaf = width / leaves.length;
    for (const edge of leaves) {
      const middle = z + edge * leaf / 2;
      box(.004, 2.22, leaf - .044, glass, x - .008, 1.46, middle);
    }
    box(.008, .045, width, steel, x - .006, .318, z);
    box(.006, .073, .048, amber, x - .007, 1.15, z + width / 2 + .02);
  }

  let start = -halfLength;
  for (const [index, length] of moduleLengths.entries()) {
    const end = start + length;
    const center = (start + end) / 2;
    const cabStart = halfLength - 2.135;
    const back = Math.max(start, -cabStart);
    const front = Math.min(end, cabStart);
    saloon(back, front);
    if (index === 1 || index === 3) {
      windows(1, back + .14, front - .14, 3);
      windows(-1, center - .97, center + .97, 1);
      door(back + .96, 1.3, true);
      door(front - .96, 1.3, true);
      box(1.41, .06, 2.66, trim, 0, 3.366, center);
    } else if (index === 2) {
      for (const side of [-1, 1]) windows(side, back + .13, front - .13, 2);
    } else {
      const sign = index === 0 ? -1 : 1;
      const doorCenter = sign * 13.32;
      const wideWindows = [sign * 9.49, sign * 12.87].sort((a, b) => a - b);
      for (const side of [-1, 1]) windows(side, ...wideWindows, 2);
      windows(1, doorCenter - .42, doorCenter + .42, 1);
      door(doorCenter, .8, false);
    }
    for (const side of [-1, 1]) {
      for (const y of [2.99, 3.025, 3.06]) {
        const x = side * (1.143 - (y - 2.94) * .21);
        for (const offset of [-1.04, 0, 1.04]) {
          const vent = new THREE.PlaneGeometry(.34, .014);
          vent.rotateY(side * Math.PI / 2);
          solid(vent, steel, x, y, center + offset, 0, side * .207);
        }
      }
    }
    // The dark bellows are recessed between white roof skirts.
    if (index < moduleLengths.length - 1) {
      box(1.97, 3.02, gangway, rubber, 0, 1.7, end + gangway / 2);
      for (let rib = 0; rib < 7; rib++) {
        const z = end + .075 + rib * .088;
        for (const side of [-1, 1]) {
          box(.064, 2.85, .039, trim, side * 1.035, 1.61, z);
          bar([side * 1.035, 3.03, z], [side * .86, 3.18, z], .05, trim);
        }
        box(1.72, .05, .039, trim, 0, 3.18, z);
      }
    }
    start = end + gangway;
  }

  // The white pillars wrap around the windscreen. The navy sill sweeps down into the red nose.
  const cabProfile = [
    [.16, 1.02, .19, blue], [.26, 1.09, .09, red], [.46, 1.114, 0, red],
    [.64, 1.14, .016, red], [.88, 1.143, .045, red], [1.16, 1.146, .096, trim],
    [1.22, 1.146, .11, trim], [1.48, 1.146, .192, cabGlass], [2.63, 1.146, .586, cabGlass],
    [2.82, 1.142, .668, trim], [2.94, 1.14, .722, trim], [3.10, 1.111, .799, trim],
    [3.25, 1.01, .89, trim], [3.34, .84, 1.014, white], [roofHeight, .57, 1.12],
  ];
  for (const end of [-1, 1]) {
    const rows = cabProfile.map(([y, width, setback]) => {
      const tip = halfLength - setback;
      const edge = halfLength - 2.135;
      const corner = .64 + .08 * (y / roofHeight);
      const side = [
        [width, y, edge],
        [width * .93, y, tip - .75],
        [width * (corner + .1), y, tip - .16],
        [width * corner, y, tip - .045],
      ];
      const cross = [...side.map(([x, h, z]) => [-x, h, z]), [0, y, tip], ...side.reverse()];
      // The red nose interrupts the continuous navy band near the bottom of the cab side.
      if (y === .64) for (const i of [1, 7]) cross[i][1] = .297;
      if (y === .46) for (const i of [1, 7]) cross[i][1] = .28;
      return cross.map(([x, h, z]) => [x, h, end * z]);
    });
    skin(rows, (row, column) => {
      const outside = column === 0 || column === 7;
      const pillar = column === 1 || column === 6;
      if (outside) {
        if (row < 3) return blue;
        if (row < 6) return red;
        if (row < 9) return cabGlass;
        if (row < 10) return red;
        return white;
      }
      if (pillar && row >= 6) return white;
      return cabProfile[row][3];
    }, end < 0);
    const roof = rows.at(-1).slice(1, -1);
    skin([roof, roof.map(([x, y]) => [x, y, end * (halfLength - 2.135)])], () => white, end < 0);

    // Vertical lamp pods at the cab corners and the lower fairing seam.
    for (const side of [-1, 1]) {
      solid(new RoundedBoxGeometry(.218, .545, .086, 1, .042), trim,
        side * .775, 1.28, end * 15.985, end * -.34, side * -.21);
      const lights = end > 0
        ? [[1.46, headlight], [1.28, headlight], [1.09, amber]]
        : [[1.46, tailLight], [1.09, tailLight]];
      for (const [y, finish] of lights) {
        const x = side * (.775 + (y - 1.28) * .21);
        const z = 16.026 - (y - 1.28) * .35;
        solid(new THREE.CylinderGeometry(.047, .047, .027, 10), finish,
          x, y, end * z, end * (Math.PI / 2 - .34));
      }
    }
    box(1.16, .018, .018, trim, 0, .86, end * (halfLength - .037));
    for (const side of [-1, 1]) {
      solid(new THREE.CylinderGeometry(.034, .034, .019, 8), steel,
        side * .56, .62, end * (halfLength - .022), Math.PI / 2);
    }
    if (end > 0) {
      bar([-.58, 1.5, 16], [.27, 2.46, 15.694], .035, trim);
      bar([.27, 2.46, 15.694], [.44, 2.64, 15.607], .022, trim);
    }
  }

  for (const bogie of [-11.245, 0, 11.245]) {
    box(1.41, .31, 2.48, trim, 0, .27, bogie);
    for (const side of [-1, 1]) {
      box(.026, .35, 2.84, trim, side * 1.113, .39, bogie);
      box(.018, .291, 2.75, blue, side * 1.124, .37, bogie);
      for (const axle of [-.9, .9]) {
        solid(new THREE.CylinderGeometry(.295, .295, .09, 12), steel,
          side * .534, .295, bogie + axle, 0, Math.PI / 2);
        solid(new THREE.CylinderGeometry(.21, .21, .1, 12), trim,
          side * .534, .295, bogie + axle, 0, Math.PI / 2);
      }
    }
  }

  // A single lower arm, triangular upper frame and two carbon collector strips.
  box(1.24, .145, 1.48, trim, 0, 3.38, 11.12);
  const base = [0, 3.45, 11.52];
  const elbow = [0, 4.46, 9.79];
  bar(base, elbow, .093, trim);
  bar([0, 3.48, 10.66], [0, 4.29, 10.07], .046, steel);
  for (const side of [-1, 1]) {
    bar(elbow, [side * .56, 5.42, 11.64], .053, trim);
    for (const z of [11.49, 11.79]) {
      bar([side * .57, 5.475, z], [side * .85, 5.34, z], .038, steel);
    }
  }
  for (const z of [11.49, 11.79]) box(1.14, .035, .055, trim, 0, contactHeight - .0175, z);
  for (const [finish, geometries] of parts) {
    tram.add(new THREE.Mesh(mergeGeometries(geometries), finish));
    for (const geometry of geometries) geometry.dispose();
  }
  return tram;
}
