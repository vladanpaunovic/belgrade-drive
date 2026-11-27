import expansion from './billboard-expansion.json' with { type: 'json' };
import { circleCollider } from './collision-shapes.js';

// Points are city-map metres. Facing is the front normal, clockwise from +z.
// Each source lists the real structure. The creative assignments are a 27 Nov 2026 snapshot.
const printed = 'https://bilbordi.rs/bilbordi/beograd/bg-';
const led = 'https://www.ledmrezasrbije.rs/beograd-';

export const billboardSites = [
  {
    id: 'decanska', name: 'Dečanska', point: [383.35, 415], facing: 105, size: [12, 3], bottom: 4.4,
    mount: 'wall', ads: ['faf-wide', 'resimo-wide', 'galerija-wide', 'ana-cale'], source: led + 'decanska-ulica-smer-skupstina/',
  },
  {
    id: 'usce', name: 'Ušće · Bulevar Mihajla Pupina', point: [-1688, 364], facing: 77, size: [12, 5], bottom: 4.7,
    posts: [-3.4, 3.4], ads: ['resimo-usce'], source: printed + '321a',
  },
  {
    id: 'sava-centar', name: 'Sava Centar · Milentija Popovića', point: [-2041, 620], facing: 146, size: [5, 3], bottom: 2.6,
    posts: [0], mount: 'led', ads: ['resimo-online', 'usce-knjige'], backAds: ['galerija', 'faf', 'saicic'],
    source: led + 'ispred-sava-centra/',
  },
  {
    id: 'tresnjin-cvet', name: 'Bulevar Nikole Tesle · Trešnjinog cveta', point: [-2966, -949], facing: 203, size: [4, 3], bottom: 2.35,
    posts: [-1.5, 1.5], ads: ['usce-knjige'], source: printed + '223',
  },
  {
    id: 'arena', name: 'Arena · Bulevar Zorana Đinđića', point: [-2830, 196], facing: 240, size: [5, 2.5], bottom: 2.25,
    posts: [-1.65, 1.65], ads: ['frikom'], source: printed + '231',
  },
  {
    id: 'cvijiceva', name: 'Cvijićeva · Ivankovačka', point: [1821.5, 952], facing: 82, size: [4, 3], bottom: 2.2,
    posts: [-1.15, 1.15], ads: ['resimo-cvijiceva'], source: printed + '397',
  },
  {
    id: 'ada-mall', name: 'Ada Mall · Radnička', point: [-3305.5, 3425], facing: 47, size: [6, 3], bottom: 4.6,
    mount: 'roof', ads: ['ada-mall', 'galerija', 'ana-skoro'], source: led + 'ada-mall/',
  },
  {
    id: 'autobuska', name: 'Autobuska stanica · Jurija Gagarina', point: [-3508, 1527], facing: 282, size: [5, 3], bottom: 2.8,
    posts: [0], mount: 'led', ads: ['ada-mall', 'usce-knjige', 'saicic'], source: led + 'jurija-gagarina-glavna-autobuska-stanica/',
  },
  {
    id: 'bogoslovija', name: 'Bogoslovija · Mije Kovačevića', point: [2685.5, 263.5], facing: 351, size: [10, 5], bottom: 4.25,
    posts: [0], mount: 'led', ads: ['frikom', 'faf', 'ana-razumem'], source: led + 'bogoslovija/',
  },
  {
    id: 'vojislava-ilica', name: 'Vojislava Ilića · Gospodara Vučića', point: [3181.5, 3049], facing: 145, size: [4, 3], bottom: 2.5,
    posts: [0], ads: ['frikom'], source: printed + '466',
  },
  {
    id: 'borca', name: 'Borča · Zrenjaninski put', point: [252.5, -7724.5], facing: 31, size: [4, 3], bottom: 2.35,
    posts: [0], ads: ['frikom'], source: printed + '422',
  },
  {
    id: 'zarkovo', name: 'Žarkovo · Trgovačka', point: [-3528, 5926], facing: 153, size: [4, 3], bottom: 2.55,
    posts: [0], ads: ['ada-mall'], source: printed + '461',
  },
  ...expansion,
];

export function billboardArtwork({ size: [width, height] }, ad) {
  const format = width === 2 * height ? '2x1' : `${width}x${height}`;
  return `textures/billboards/${ad}-${format}.webp`;
}

export const postRadius = site => site.size[0] > 8 ? .29 : site.posts.length === 1 ? .23 : .12;
export function billboardPosts(site) {
  const angle = site.facing * Math.PI / 180;
  const [x, z] = site.point;
  return (site.posts ?? []).map(offset => [x + Math.cos(angle) * offset, z - Math.sin(angle) * offset]);
}

export const billboardColliders = billboardSites.flatMap(site =>
  billboardPosts(site).map(([x, z]) => ({
    points: [[x, z]], collider: circleCollider('street', x, z, postRadius(site) + .05),
  })),
);
