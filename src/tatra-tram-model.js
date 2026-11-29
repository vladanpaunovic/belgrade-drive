import * as THREE from 'three';
import { tramBatch, tramGlass, tramLens } from './tram-geometry.js';
import { TATRA_KT4, transitDimensions } from './transit-dimensions.js';

// GSP's KT 4-YUB body, bogie and coupler dimensions (see public/data/CREDITS.txt).
const size = transitDimensions(0, TATRA_KT4);
const tip = size.bodyLength / 2;
const joint = .28;
export function buildTatraTram() {
  const tram = new THREE.Group();
  tram.userData.display = { height: 2.685, z: tip - .18, pitch: -.20 };
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .65, metalness: .1 });
  const finish = color => [paint, new THREE.Color(color)];
  const red = finish('#bc292d');
  const navy = finish('#29384d');
  const roof = finish('#b2ac9e');
  const trim = finish('#252628');
  const rubber = finish('#38383b');
  const metal = finish('#6d6b61');
  const cream = finish('#c3bca2');
  const glass = tramGlass();
  const headlamp = tramLens('#fce4a4', .55);
  const tailLamp = tramLens('#d63832', .42);

  for (const end of [-1, 1]) {
    const section = new THREE.Group();
    tram.add(section);
    const { solid, box, bar, skin, finish: merge } = tramBatch(section);
    const block = (w, h, length, surface, x, y, z) => box(w, h, length, surface, x, y, end * z);
    const rod = (a, b, width, surface) => bar([a[0], a[1], end * a[2]], [b[0], b[1], end * b[2]], width, surface);

    const profile = [
      [.47, 1.02, .20, navy], [.73, 1.09, .055, navy], [.99, 1.096, .03, red],
      [1.48, 1.1, .025, trim], [2.85, 1.1, .29, red],
      [2.99, 1.07, .39, red], [3.07, .96, .46, roof], [size.bodyHeight, .78, .49, roof],
    ];
    const shoulders = profile.map(([y, x, inset]) => [x, y, tip - inset - .36]);
    for (const side of [-1, 1]) {
      const rows = shoulders.map(([x, y, z]) => [[side * x, y, end * z], [side * x, y, end * joint]]);
      skin(rows, i => i === 3 ? null : profile[i][3], side !== end);
      const mullion = z => solid(new THREE.PlaneGeometry(.065, 1.37).rotateY(side * Math.PI / 2),
        trim, side * 1.1, 2.165, end * z);
      let from = joint;
      for (const [center, width, door] of [
        [1.11, 1.14, side < 0], [2.62, 1.56, false], [4.42, 1.67, false],
        [6.15, 1.55, false], [7.66, 1.15, side < 0],
      ]) {
        const left = center - width / 2;
        block(.009, 1.37, left - from, red, side * 1.095, 2.165, (left + from) / 2);
        from = center + width / 2;
        block(.009, .055, width, trim, side * 1.095, 1.5075, center);
        block(.009, .08, width, trim, side * 1.095, 2.81, center);
        const leaves = door ? 4 : 1;
        const span = width / leaves;
        for (let i = 0; i < leaves; i++) {
          const z = center - width / 2 + (i + .5) * span;
          const pane = new THREE.PlaneGeometry(span - .065, 1.25).rotateY(side * Math.PI / 2);
          solid(pane, glass, side * 1.1, 2.165, end * z);
          mullion(z - span / 2);
          if (door) {
            block(.014, .90, span - .026, red, side * 1.093, 1.04, z);
            block(.012, .52, span - .108, trim, side * 1.094, 1.12, z);
          }
        }
        mullion(from);
        if (door) block(.025, .055, width, metal, side * 1.087, .59, center);
        else {
          block(.012, .036, width, trim, side * 1.093, 2.46, center);
          block(.37, .46, .095, cream, side * .79, 1.49, center - .25);
          block(.04, 1.48, .04, metal, side * .59, 2.16, center + .28);
        }
      }
      const edge = shoulders[4][2];
      skin([
        [[side * 1.1, 1.48, end * shoulders[3][2]], [side * 1.1, 1.48, end * from]],
        [[side * 1.1, 2.85, end * edge], [side * 1.1, 2.85, end * from]],
      ], () => red, side !== end);
    }
    const rows = profile.map(([y, x, inset], i) => {
      const z = end * (tip - inset);
      const cheek = end * shoulders[i][2];
      return [[-x, y, cheek], [-.86 * x, y, z], [-.77 * x, y, z], [.77 * x, y, z], [.86 * x, y, z], [x, y, cheek]];
    });
    skin(rows, (i, j) => i === 3 ? (j % 2 === 0 ? glass : trim) : profile[i][3], end < 0);
    const roofEnd = shoulders.at(-1)[2];
    skin([rows.at(-1), rows.at(-1).map(([x, y]) => [x, y, end * roofEnd])], () => roof, end < 0);
    block(1.56, .035, roofEnd - joint, roof, 0, size.bodyHeight - .0175, (roofEnd + joint) / 2);
    block(2.0, .1, roofEnd - joint, trim, 0, .85, (roofEnd + joint) / 2);
    block(1.9, .08, roofEnd - joint, cream, 0, 2.93, (roofEnd + joint) / 2);
    block(1.62, .2, .5, trim, 0, 1.61, tip - .39);
    block(.46, .49, .1, cream, 0, 1.65, tip - .91);
    block(1.94, .105, .165, red, 0, .76, tip - .09);
    block(.28, .16, size.length / 2 - tip + .23, metal, 0, .46, (tip + size.length / 2 - .23) / 2);
    for (const x of [-.66, .66]) {
      block(.26, .25, .064, trim, x, 1.17, tip - .015);
      block(.161, .111, .026, end > 0 ? headlamp : tailLamp, x, 1.17, tip + .023);
      if (end > 0) rod([x * .84, 1.55, tip - .006], [x * .60, 2.34, tip - .17], .027, trim);
    }

    block(1.7, .28, 2.5, trim, 0, .46, size.halfAxle);
    for (const side of [-1, 1]) {
      for (const axle of [-.95, .95]) {
        solid(new THREE.CylinderGeometry(.35, .35, .095, 12), rubber,
          side * .527, .35, end * (size.halfAxle + axle), 0, Math.PI / 2);
        solid(new THREE.CylinderGeometry(.19, .19, .12, 12), metal,
          side * .527, .35, end * (size.halfAxle + axle), 0, Math.PI / 2);
      }
      block(.052, .18, 1.0, metal, side * .66, .43, size.halfAxle);
    }
    block(1.15, .29, 1.48, roof, 0, 3.255, 4.10);
    if (end > 0) {
      for (const side of [-1, 1]) {
        rod([side * .35, 3.39, 5.06], [side * .30, 4.39, 2.6], .064, red);
        rod([side * .30, 4.39, 2.6], [side * .48, 5.44, 4.57], .052, red);
      }
      block(1.37, .04, .18, trim, 0, 5.48, 4.57);
    }
    merge();
  }

  // The folds overlap both rigid shells so the outside edge stays covered on bends.
  const { box, finish: merge } = tramBatch(tram);
  box(1.89, 2.39, 1.06, rubber, 0, 1.74, 0);
  for (let i = -5; i <= 5; i++) {
    const z = i * .09;
    for (const x of [-.95, .95]) box(.065, 2.42, .039, trim, x, 1.74, z);
    box(1.97, .052, .039, trim, 0, 2.95, z);
  }
  merge();
  return tram;
}
