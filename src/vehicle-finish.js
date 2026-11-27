import * as THREE from 'three';

const clamp = THREE.MathUtils.clamp;
const mix = THREE.MathUtils.lerp;
const falloff = (value, start, end) => 1 - THREE.MathUtils.smoothstep(value, start, end);

export function tintBody(geometry) {
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const lower = falloff(y, .22, .65);
    const patches = .54 + .26 * Math.sin(z * 12.9 + x * 8.7) * Math.cos(y * 33 + z * 3.6);
    const film = lower * (.12 + .16 * patches);
    colors.set([1 - film * .64, 1 - film * .87, 1 - film], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

export function flutedLens(tint, kind, options = {}) {
  const width = 128, height = 48;
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = x / (width - 1), v = y / (height - 1);
    const flutes = (.5 + .5 * Math.cos(u * Math.PI * (kind === 'headlamp' ? 48 : 64))) ** .55;
    const ribs = .5 + .5 * Math.cos(v * Math.PI * (kind === 'headlamp' ? 5 : 14));
    const border = Math.min(u, 1-u, v, 1-v);
    const frame = 1 - falloff(border, .012, .064) * .51;
    const reflector = kind === 'headlamp'
      ? .80 + .20 * Math.cos(Math.PI * (u - .5)) ** 2 * Math.sin(v * Math.PI)
      : .89 + .11 * Math.sin(v * Math.PI);
    const tone = Math.round(255 * clamp(frame * reflector * mix(.58, 1, .73 * flutes + .27 * ribs), 0, 1));
    pixels.set([tone, tone, tone, 255], (y * width + x) * 4);
  }
  const map = new THREE.DataTexture(pixels, width, height);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.needsUpdate = true;
  return new THREE.MeshPhysicalMaterial({
    color: tint, map, roughness: .29, metalness: .17, clearcoat: .65, clearcoatRoughness: .19, ...options,
  });
}

const badges = new Map();

export function badgeFace(label, backing) {
  if (typeof document === 'undefined') return;
  const key = label + backing;
  if (badges.has(key)) return badges.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (backing) {
    ctx.fillStyle = backing;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#636963';
    ctx.lineWidth = 3;
    ctx.strokeRect(3, 3, 250, 58);
  }
  ctx.font = backing ? '700 37px Arial, sans-serif' : '700 54px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const metallic = ctx.createLinearGradient(0, 13, 0, 48);
  metallic.addColorStop(0, '#f4f4e8');
  metallic.addColorStop(.42, '#c8c8b8');
  metallic.addColorStop(.54, '#92958d');
  metallic.addColorStop(1, '#dfded4');
  ctx.fillStyle = metallic;
  ctx.fillText(label, 128, 34, 229);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({map, alphaTest: backing ? 0 : .40, roughness: .56, metalness: .12});
  badges.set(key, material);
  return material;
}
