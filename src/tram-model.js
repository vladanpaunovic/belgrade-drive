import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { tramBatch, tramGlass, tramLens as lens, tramMaterial as material } from './tram-geometry.js';
import { transitDimensions } from './transit-dimensions.js';

// GSP Q.29.97.100 and CAF general arrangement Q.29.00.401 (see public/data/CREDITS.txt).
const moduleLengths = [6.8505, 6.07, 3.825, 6.07, 6.8505];
const gangway = .675;

export const tramSize = transitDimensions(0);
const halfLength = tramSize.length / 2;
const roofHeight = tramSize.height;
// Front of the vehicle is +Z. The destination display follows the rake of the upper glass.
export const tramDisplay = { height: 2.945, z: halfLength - .716, pitch: -.42 };
const contactHeight = 5.5; // Height above railhead in the city's contact-wire mesh.

export function buildTram() {
  const tram = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .16 });
  const glazing = tramGlass(true);
  const red = [paint, new THREE.Color('#cf232c')];
  const blue = [paint, new THREE.Color('#1d305a')];
  const white = [paint, new THREE.Color('#eeede7')];
  const glass = [glazing, new THREE.Color('#263c44')];
  const cabGlass = [glazing, new THREE.Color('#2d5059')];
  const liner = [paint, new THREE.Color('#bebdb0')];
  const seat = [paint, new THREE.Color('#555b60')];
  const trim = material('#202429', .72);
  const rubber = material('#333638', .89);
  const steel = material('#747c7e', .46, .45);
  const headlight = lens('#fff1d4', .45);
  const tailLight = lens('#e3262c', .45);
  const amber = lens('#e4992e', .28);

  const { solid, box, bar, skin, finish } = tramBatch(tram);

  const shellProfile = [
    [.16, 1.02, blue], [.26, 1.09, blue], [.64, 1.14, red],
    [1.22, 1.146, trim], [2.63, 1.146, red], [2.94, 1.14, white],
    [3.13, 1.10, white], [3.25, 1.01, white], [3.34, .84, white],
    [roofHeight, .57],
  ];
  const openings = new Map([[-1, []], [1, []]]);
  function panel(side, z, width, bottom, top, finish) {
    const geometry = new THREE.PlaneGeometry(width, top - bottom).rotateY(side * Math.PI / 2);
    solid(geometry, finish, side * 1.15, (bottom + top) / 2, z);
  }

  function pane(side, z, width, bottom, top) {
    openings.get(side).push([z - width / 2, z + width / 2]);
    panel(side, z, width, bottom, top, glass);
  }

  function saloon(back, front) {
    const rows = shellProfile.map(([y, x]) => [[x, y, front], [x, y, back], [-x, y, back], [-x, y, front]]);
    for (const [column, side] of [[0, 1], [2, -1]]) {
      skin(rows.map(row => row.slice(column, column + 2)), i => i === 3 ? null : shellProfile[i][2]);
      let z = back;
      for (const [from, to] of openings.get(side).sort((a, b) => a[0] - b[0])) {
        if (from > z) panel(side, (z + from) / 2, from - z, 1.22, 2.63, trim);
        panel(side, (from + to) / 2, to - from, 1.22, 1.28, trim);
        panel(side, (from + to) / 2, to - from, 2.57, 2.63, trim);
        z = to;
      }
      if (front > z) panel(side, (z + front) / 2, front - z, 1.22, 2.63, trim);
      openings.get(side).length = 0;
    }
    skin([rows.at(-1).slice(0, 2), rows.at(-1).slice(2).reverse()], () => white);
    skin([rows[0].slice(0, 2), rows[0].slice(2).reverse()], () => blue, true);
    const center = (front + back) / 2;
    box(2.2, .06, front - back, liner, 0, .35, center);
    box(2.12, .06, front - back, liner, 0, 2.87, center);
    for (const side of [-1, 1]) {
      box(.052, .026, front - back - .10, headlight, side * .56, 2.824, center);
    }
  }

  function windows(side, from, to, count) {
    const span = (to - from) / count;
    for (let i = 0; i < count; i++) {
      const z = from + span * (i + .5);
      pane(side, z, span - .12, 1.28, 2.57);
      box(.015, .042, span - .12, trim, side * 1.141, 2.31, z);
      box(.42, .06, .54, liner, side * .86, .88, z);
      box(.42, .55, .09, seat, side * .86, 1.14, z - .25);
      box(.035, 1.93, .035, red, side * .58, 1.84, z + .28);
    }
  }

  // The four double doors are in the two suspended cars. The end cars each have one narrow door.
  function door(z, width, double) {
    const x = -1.14;
    box(.016, .92, width + .08, trim, x, .76, z);
    box(.016, .035, width + .08, trim, x - .002, 2.65, z);
    const leaves = double ? [-1, 1] : [0];
    const leaf = width / leaves.length;
    for (const edge of leaves) {
      const middle = z + edge * leaf / 2;
      pane(-1, middle, leaf - .044, 1.28, 2.57);
      box(.008, .78, leaf - .044, seat, x - .006, .79, middle);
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
    saloon(back, front);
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
        const contour = [[1.067, .185], [1.067, 3.03], [.86, 3.205],
          [-.86, 3.205], [-1.067, 3.03], [-1.067, .185]];
        skin([z - .0195, z + .0195].map(edge => contour.map(([x, y]) => [x, y, edge])), () => trim);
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
    box(1.73, .19, .55, seat, 0, 1.61, end * 15.54);
    box(.51, .5, .13, seat, 0, 1.65, end * 14.75);
    box(.51, .10, .46, liner, 0, 1.38, end * 14.94);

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
        solid(new THREE.CircleGeometry(.21, 12).rotateY(side * Math.PI / 2), trim,
          side * .584, .295, bogie + axle);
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
  finish();
  return tram;
}
