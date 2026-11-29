import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTransitNotices } from '../server/city-events.js';
import { createRouteFinder } from '../src/navigation-route.js';
import { activeRoadworks, roadworkBlocker } from '../src/roadworks.js';
import { createTraffic } from '../server/multiplayer/traffic.js';

const path = [[200, 0], [400, 0]];

test('a full closure requires a published work zone and overlapping notice dates', () => {
  const notice = {
    id: 1119,
    tip_izmene_id: 1,
    tekst: '<p>Током радова у периоду од 30.09. до 13.12.2026. године. ' +
      'Радови се изводе на коловозу у улици Теодора Херцла, на делу од раскрснице А до раскрснице Б, ' +
      'при чему ће предметна деоница бити затворена за саобраћај.</p>',
    zona_radova: JSON.stringify({ coordinates: [{ lat: 44.8414, lng: 20.4042 }, { lat: 44.8414, lng: 20.3976 }] }),
  };
  const parse = (detail, dates = '30/09/2026 - 13/12/2026') => parseTransitNotices(
    `<table><tr class="aktuelne_izmene"><td><a href="/linije/aktuelne-izmene/1119">Радови у улици Теодора Херцла</a></td>
    <td></td><td>${dates}</td></tr></table><script>let izmene = ${JSON.stringify([detail])};</script>`,
  );
  const events = parse(notice);
  assert.equal(events[0].roadwork.street, 'Teodora Hercla');
  assert.equal(activeRoadworks(events, Date.parse('2026-12-13T22:59:00Z')).length, 1);
  assert.equal(activeRoadworks(events, Date.parse('2026-12-13T23:00:00Z')).length, 0);
  assert.equal(parse(notice, '01/09/2026 - 20/09/2026')[0].roadwork, undefined);
  assert.equal(parse({ ...notice, zona_radova: null })[0].roadwork, undefined);
  assert.equal(parse({ ...notice, tekst: notice.tekst.replace('затворена', 'отворена') })[0].roadwork, undefined);
  assert.equal(parse({ ...notice, tekst: notice.tekst.replace('Радови се', 'У фази 2. Радови се') })[0].roadwork, undefined);
});

test('the same closure blocks both directions without blocking adjacent or crossing streets', () => {
  const blocked = roadworkBlocker([{ street: 'Teodora Hercla', path }]);
  assert.equal(blocked('teodora hercla', ...path), true);
  assert.equal(blocked('teodora hercla', ...path.toReversed()), true);
  assert.equal(blocked('teodora hercla', [180, 0], path[0]), false);
  assert.equal(blocked('teodora hercla', [300, -15], [300, 15]), false);
  assert.equal(blocked('tosin bunar', ...path), false);
});

test('GPS uses the detour while the section is closed and restores the direct route when it reopens', () => {
  const find = createRouteFinder({
    names: ['Main', 'Detour'],
    nodes: [[0, 0], [200, 0], [400, 0], [600, 0], [200, 100], [400, 100]],
    ways: [[0, 0, 100, [0, 1, 2, 3]], [1, 0, 100, [1, 4, 5, 2]]],
  });
  const start = { x: 20, z: 0 }, end = { x: 580, z: 0 };
  assert.equal(find(start, end).streets.includes('Detour'), false);
  assert.equal(find(start, end, [{ street: 'Main', path }]).streets.includes('Detour'), true);
  assert.equal(find(start, end).streets.includes('Detour'), false);
});

test('shared traffic takes the open turn when a closure removes its straight road', () => {
  const traffic = createTraffic({
    collide: () => undefined,
    center: { roads: [
      { name: 'Main', points: [[0, 0], [200, 0], [400, 0]], width: 9, surface: 'asphalt', noParking: true },
      { name: 'Detour', points: [[200, 0], [200, 100]], width: 9, surface: 'asphalt', noParking: true },
    ] },
  });
  const car = traffic.cars[0];
  traffic.setRoadworks([{ street: 'Main', path }]);
  for (let frame = 0; frame < 800 && car.road.name === 'Main'; frame++) traffic.update(() => false, []);
  assert.equal(car.road.name, 'Detour');
});
