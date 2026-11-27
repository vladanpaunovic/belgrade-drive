import * as THREE from 'three';
import { batch } from './city.js';

// OSM way 537834774 traces the remaining walls, including all four corner towers.
// Keep the path through the southern wall open at the mapped crossing.
const lines = [
  [
    [-3821.0, -3433.8], [-3822.1, -3435.7], [-3823.4, -3436.7], [-3825.0, -3437.1],
    [-3826.8, -3436.9], [-3828.7, -3435.7], [-3829.8, -3433.8], [-3829.8, -3431.4],
    [-3828.6, -3429.4], [-3826.2, -3428.1], [-3824.4, -3428.1], [-3822.7, -3429.0],
    [-3811.8, -3405.1], [-3814.1, -3404.1], [-3815.5, -3402.0], [-3815.4, -3399.0],
    [-3813.6, -3396.8], [-3810.5, -3396.2], [-3807.8, -3397.8], [-3807.0, -3399.3],
    [-3807.0, -3402.2], [-3798.5, -3406.2],
  ],
  [
    [-3794.5, -3408.0], [-3783.6, -3413.2], [-3782.6, -3412.3], [-3781.4, -3411.1],
    [-3780.0, -3410.5], [-3778.1, -3410.5], [-3776.1, -3411.6], [-3775.1, -3413.2],
    [-3775.0, -3415.5], [-3776.0, -3417.4], [-3777.8, -3418.6], [-3780.5, -3418.5],
    [-3782.4, -3417.9], [-3793.7, -3442.9], [-3791.8, -3444.0], [-3790.7, -3445.8],
    [-3790.6, -3448.3], [-3792.7, -3450.9], [-3794.7, -3451.5], [-3797.6, -3450.5],
    [-3799.1, -3448.2], [-3799.1, -3446.1], [-3798.4, -3444.5],
  ],
];

export const zemunFortressPoint = lines[0][0];
export const zemunWallFootprints = lines.flatMap(line => line.slice(1).map(([bx, bz], i) => {
  const [ax, az] = line[i];
  const length = Math.hypot(bx - ax, bz - az);
  const nx = (az - bz) / length * .55;
  const nz = (bx - ax) / length * .55;
  return [[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]];
}));

export function addZemunFortress(group, height, materials) {
  const walls = batch(3.1);
  const courtyard = batch(2.5, height);
  const stone = new THREE.Color('#a59a87');
  const cap = new THREE.Color('#8b7e6c');
  const paving = new THREE.Color('#b5a894');

  for (const ring of zemunWallFootprints) {
    const base = ring.map(([x, z]) => [x, height(x, z) - .32, z]);
    const length = Math.hypot(ring[1][0] - ring[0][0], ring[1][1] - ring[0][1]);
    const crest = length < 4 ? 2.4 : 1.82;
    const top = base.map(([x, y, z]) => [x, y + crest + Math.sin(x * 4.9 + z * 1.7) * .13, z]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      walls.quad(base[i], top[i], top[j], base[j], stone);
    }
    walls.quad(top[0], top[1], top[2], top[3], cap);
  }
  const outline = [...lines[0], ...lines[1]];
  const polygon = outline.map(([x, z]) => new THREE.Vector2(x, z));
  for (const triangle of THREE.ShapeUtils.triangulateShape(polygon, [])) {
    const [a, b, c] = triangle.map(i => [outline[i][0], .045, outline[i][1]]);
    courtyard.tri(a, c, b, paving);
  }
  courtyard.addTo(group, materials.setts);
  walls.addTo(group, materials.fortressStone, { shadow: true });
}
