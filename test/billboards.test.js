import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createCityCollision, roadDistance } from '../server/multiplayer/map.js';
import { billboardArtwork, billboardPosts, billboardSites, postRadius } from '../src/billboard-sites.js';

const publicFile = file => readFileSync(new URL(`../public/${file}`, import.meta.url));

test('mapped billboard faces have bundled artwork in the physical panel aspect ratio', () => {
  const { tiles, tileSize } = JSON.parse(publicFile('data/city/manifest.json'));
  const assets = new Set();
  for (const site of billboardSites) {
    assert.ok(tiles.includes(site.point.map(value => Math.floor(value / tileSize)).join('_')), site.id);
    for (const ad of [...site.ads, ...(site.backAds ?? [])]) {
      const path = billboardArtwork(site, ad);
      if (assets.has(path)) continue;
      assets.add(path);
      const webp = publicFile(path);
      assert.equal(webp.toString('ascii', 8, 16), 'WEBPVP8 ', path);
      const width = webp.readUInt16LE(26) & 0x3fff;
      const height = webp.readUInt16LE(28) & 0x3fff;
      const aspect = site.size[0] / site.size[1];
      assert.ok(Math.abs(width - height * aspect) <= Math.max(1, aspect), path);
    }
  }
});

test('roadside posts collide in multiplayer and stay clear of driving lanes', () => {
  const city = createCityCollision();
  for (const site of billboardSites) {
    for (const [x, z] of billboardPosts(site)) {
      assert.equal(city.collide(x, z, .2)?.kind, 'street', site.id);
      for (const road of city.roadsAt(x, z)) {
        if (road.foot || road.bridge) continue;
        assert.ok(roadDistance(road, x, z) > road.width / 2 + postRadius(site), `${site.id} · ${road.name}`);
      }
    }
  }
});

test('billboard structures are unique and their ad slots follow the citywide mix', () => {
  assert.ok(billboardSites.length >= 100);
  assert.equal(new Set(billboardSites.map(site => site.id)).size, billboardSites.length);
  const counts = { resimo: 0, political: 0, commercial: 0 };
  for (const [index, site] of billboardSites.entries()) {
    for (const other of billboardSites.slice(0, index)) {
      assert.ok(Math.hypot(site.point[0] - other.point[0], site.point[1] - other.point[1]) >= 7,
        `${site.id} overlaps ${other.id}`);
    }
    for (const ads of [site.ads, site.backAds].filter(Boolean)) {
      assert.equal(new Set(ads).size, ads.length, site.id);
      for (const ad of ads) {
        const category = ad.startsWith('resimo-') ? 'resimo'
          : ad.startsWith('saicic') || ad.startsWith('ana-') || ad.startsWith('vucic-') ? 'political' : 'commercial';
        counts[category]++;
      }
    }
  }
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  assert.deepEqual(counts, { resimo: total * .3, political: total * .4, commercial: total * .3 });
});
