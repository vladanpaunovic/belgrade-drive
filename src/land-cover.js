import { Color, MathUtils } from 'three';

const CELL = 24;
const crop = new Color('#d9b979');
const greenCrop = new Color('#8e9e52');
const open = new Color('#91a676');
const wood = new Color('#627a51');
const decode = data => Uint8Array.from(atob(data), char => char.charCodeAt(0));
const category = (bytes, i) => (bytes[i >> 2] >> ((i & 3) * 2)) & 3;
const jitter = (x, z) => {
  const seed = Math.imul(x, 73856093) ^ Math.imul(z, 19349663);
  return Math.imul(seed ^ (seed >>> 16), 0x45d9f3b) >>> 0;
};

export function groundCover({cover, left, top}, size) {
  if (!cover) return;
  const bytes = decode(cover[0]);
  const stride = size / CELL + 2;
  const land = index => category(bytes, index);
  const field = new Color(), shade = new Color(), below = new Color();
  const palette = [null, field, open, wood];
  const sample = { shade, crop: 0 };
  return (x, z, base) => {
    const u = (x - left) / CELL + .5, v = (z - top) / CELL + .5;
    const column = Math.floor(u), row = Math.floor(v);
    const first = row * stride + column;
    // World metres keep the crop colour variation continuous across tile boundaries.
    const variation = Math.sin(x * .021 + z * .014) * .5 + Math.sin(x * .043 - z * .028) * .5;
    field.lerpColors(greenCrop, crop, MathUtils.smoothstep(variation, -.63, .45));
    palette[0] = base;
    const t = u - column, s = v - row;
    const a = land(first), b = land(first + 1), c = land(first + stride), d = land(first + stride + 1);
    shade.lerpColors(palette[a], palette[b], t);
    below.lerpColors(palette[c], palette[d], t);
    shade.lerp(below, s);
    const cropTop = MathUtils.lerp(a === 1, b === 1, t);
    const cropBottom = MathUtils.lerp(c === 1, d === 1, t);
    sample.crop = MathUtils.lerp(cropTop, cropBottom, s);
    return sample;
  };
}

export function woodlandTrees({cover, left, top}, size) {
  if (!cover?.[1]) return [];
  const bytes = decode(cover[1]);
  const stride = size / CELL;
  const positions = [];
  for (let i = 0; i < stride * stride; i++) {
    if (!(bytes[i >> 3] & (1 << (i & 7)))) continue;
    const x = left + (i % stride) * CELL;
    const z = top + Math.floor(i / stride) * CELL;
    // The importer tests this same jittered point against the 10 m pixels and OSM geometry.
    const hash = jitter(x, z);
    positions.push([x + 3 + hash % 19, z + 3 + (hash >>> 8) % 19]);
  }
  return positions;
}

export function* canopyCells({cover, left, top}, size) {
  if (!cover?.[2]) return;
  const bytes = decode(cover[2]);
  const stride = size / CELL;
  for (let i = 0; i < stride * stride; i++) {
    const tier = category(bytes, i);
    if (!tier) continue;
    const x = left + (i % stride) * CELL;
    const z = top + Math.floor(i / stride) * CELL;
    const hash = jitter(x, z);
    yield [x + 8 + hash % 9, z + 8 + (hash >>> 8) % 9, tier, hash >>> 25];
  }
}

export function addCropSurface(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      attribute float cropCover;
      varying vec3 vField;
    `)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vField = vec3(position.xz, cropCover);
    `);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vField;
    `)
    .replace('#include <map_fragment>', `#include <map_fragment>
      // Modelled furrows fade before their spacing becomes smaller than a pixel.
      float across = dot(vField.xy, vec2(.37, .93)) * .62;
      float detail = 1.0 - smoothstep(.18, .52, fwidth(across));
      float furrow = .5 + .5 * cos(across * 6.2831853);
      diffuseColor.rgb *= 1.0 - vField.z * detail * .30 * furrow;
    `);
}
