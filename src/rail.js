import * as THREE from 'three';
import { belgradeTime } from './city-time.js';
import { addSavaRailBridge } from './rail-bridge.js';
import { buildRailConsist, railModels } from './rail-models.js';
import { buildRailServices, railMotion, railPosition, runsOn } from './rail-schedule.js';

const viewRange = 1150;
const chunkSize = 384;
const trackMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .87, metalness: .09 });
const trackColors = ['#696558', '#99948b', '#777e86', '#473e37', '#434b49'].map(color => new THREE.Color(color));

function buildTracks(legs) {
  const sections = new Map();
  const seen = new Set();
  for (const leg of legs) {
    for (let i = 1; i < leg.length; i++) {
      const a = leg[i - 1], b = leg[i];
      const key = [`${a[0]},${a[1]}`, `${b[0]},${b[1]}`].sort().join('/');
      if ((a[2] & 1) || seen.has(key)) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const length = Math.hypot(dx, dz);
      if (length < .01) continue;
      seen.add(key);
      const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
      const column = Math.floor(x / chunkSize), row = Math.floor(z / chunkSize);
      const id = `${column},${row}`;
      if (!sections.has(id)) sections.set(id, { edges: [], x: (column + .5) * chunkSize, z: (row + .5) * chunkSize });
      sections.get(id).edges.push({ a, b, dx, dz, length });
    }
  }
  return [...sections.values()];
}

function trackMesh(scene, { edges }) {
  const position = [], labels = [];
  for (const { a, b, dx, dz, length } of edges) {
    const px = dz / length, pz = -dx / length;
    function quad(from, to, left, right, y, color) {
      const p1 = [from[0] + px * left, from[3] + y, from[1] + pz * left];
      const p2 = [from[0] + px * right, from[3] + y, from[1] + pz * right];
      const p3 = [to[0] + px * left, to[3] + y, to[1] + pz * left];
      const p4 = [to[0] + px * right, to[3] + y, to[1] + pz * right];
      position.push(...p1, ...p3, ...p2, ...p2, ...p3, ...p4);
      for (let vertex = 0; vertex < 6; vertex++) labels.push(color.r, color.g, color.b);
    }
    const bridge = a[2] & 2;
    quad(a, b, bridge ? -2.25 : -1.64, bridge ? 2.25 : 1.64, -.17, trackColors[bridge ? 1 : 0]);
    if (bridge) {
      for (const side of [-1, 1]) {
        const edge = side * 2.25;
        const near = [a[0] + px * edge, a[3] - .17, a[1] + pz * edge];
        const far = [b[0] + px * edge, b[3] - .17, b[1] + pz * edge];
        const below = ([x, y, z]) => [x, y - 1.18, z];
        const [first, last] = side === 1 ? [near, far] : [far, near];
        position.push(...first, ...below(first), ...last, ...last, ...below(first), ...below(last));
        for (let vertex = 0; vertex < 6; vertex++) trackColors[1].toArray(labels, labels.length);
      }
    }
    for (const center of [-.7175, .7175]) quad(a, b, center - .036, center + .036, .022, trackColors[2]);
    const along = t => [a[0] + dx * t, a[1] + dz * t, 0, a[3] + (b[3] - a[3]) * t];
    for (let offset = .32; offset + .17 < length; offset += .66) {
      quad(along((offset - .12) / length), along((offset + .12) / length), -1.13, 1.13, -.05, trackColors[3]);
    }
    quad(a, b, -.018, .018, 5.54, trackColors[4]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(labels, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, trackMaterial);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function nextDepartures(services, stations, clock, player) {
  let station;
  let gap = 330;
  for (const [id, [, x, z]] of Object.entries(stations)) {
    const distance = Math.hypot(x - player.x, z - player.z);
    if (distance >= gap) continue;
    station = id;
    gap = distance;
  }
  if (!station) return '';
  const next = [];
  for (const trip of services) {
    if (!runsOn(trip, clock.weekday)) continue;
    const index = trip.stations.indexOf(station);
    if (index < 0 || index === trip.stations.length - 1) continue;
    const wait = trip.calls[index][1] - clock.seconds;
    if (wait >= 0 && wait <= 5400) next.push({ number: trip.number, wait, destination: trip.stations[index + 1] });
  }
  next.sort((a, b) => a.wait - b.wait);
  const details = next.slice(0, 2).map(({ number, wait, destination }) =>
    `${number} via ${stations[destination][0]} · ${Math.ceil(wait / 60)} min`).join(' / ');
  return `${stations[station][0]} · ${details || 'No scheduled departures in 90 min'}`;
}

export function createRail(scene, status, loadData) {
  const markers = [];
  const pool = new Map();
  const templates = new Map();
  let data, tracks, services;
  let nextLabel = 0;
  let nextCheck = 0;
  let clockAt = 0;
  let selected = [];
  let clock;
  const description = status.querySelector('span');
  const board = status.querySelector('small');

  const ready = loadData('rail.json').then(schedule => {
    data = schedule;
    tracks = buildTracks(data.legs);
    services = buildRailServices(data);
    addSavaRailBridge(scene, data.legs);
  }).catch(() => {
    description.textContent = 'Timetable unavailable';
  });

  function takeConsist(trip) {
    if (!templates.has(trip.stock)) templates.set(trip.stock, buildRailConsist(trip.stock));
    const source = templates.get(trip.stock);
    const cars = source.cars.map((template, index) => {
      const car = new THREE.Group();
      car.name = `Train ${trip.number} · car ${index + 1}`;
      car.rotation.order = 'YXZ';
      car.add(template.clone());
      scene.add(car);
      return car;
    });
    return { cars, offsets: source.offsets };
  }

  function update(player, now = Date.now()) {
    if (!services) return;
    if (now >= nextCheck) {
      nextCheck = now + 200;
      clock = belgradeTime(now);
      clockAt = now - now % 1000;
      selected = services.filter(({ bounds: [west, east, north, south] }) =>
        player.x >= west - viewRange && player.x <= east + viewRange &&
        player.z >= north - viewRange && player.z <= south + viewRange);
      for (const track of tracks) {
        const gap = Math.max(Math.abs(track.x - player.x), Math.abs(track.z - player.z));
        if (!track.mesh && gap < viewRange + chunkSize) track.mesh = trackMesh(scene, track);
        if (!track.mesh) continue;
        track.mesh.visible = gap < viewRange + chunkSize;
        if (gap > viewRange + chunkSize * 3) {
          scene.remove(track.mesh);
          track.mesh.geometry.dispose();
          track.mesh = undefined;
        }
      }
    }
    markers.length = 0;
    const active = new Set();
    for (const trip of selected) {
      const motion = railMotion(trip, clock, Math.max(0, now - clockAt) / 1000, data.start, data.end);
      if (!motion) continue;
      const leading = railPosition(trip.path, motion.distance);
      if (Math.hypot(leading.x - player.x, leading.z - player.z) > viewRange) continue;
      if (leading.underground && railPosition(trip.path, motion.distance - 115).underground) continue;
      active.add(trip);
      if (!pool.has(trip)) pool.set(trip, takeConsist(trip));
      const { cars, offsets } = pool.get(trip);
      for (const [index, car] of cars.entries()) {
        const distance = motion.distance + offsets[index];
        const pose = index === 0 ? leading : railPosition(trip.path, distance);
        car.visible = !pose.underground;
        if (!car.visible) continue;
        const front = railPosition(trip.path, distance + 6), back = railPosition(trip.path, distance - 6);
        car.position.set(pose.x, pose.y, pose.z);
        car.rotation.set(-Math.atan2(front.y - back.y, Math.hypot(front.x - back.x, front.z - back.z)),
          Math.atan2(front.x - back.x, front.z - back.z), 0);
      }
      if (!leading.underground) markers.push({ ...leading, type: 2, line: trip.number, model: railModels[trip.stock].label });
    }
    for (const [trip, { cars }] of pool) {
      if (active.has(trip)) continue;
      for (const car of cars) scene.remove(car);
      pool.delete(trip);
    }
    if (now < nextLabel) return;
    nextLabel = now + 2000;
    const current = clock.date >= data.start && clock.date <= data.end;
    description.textContent = current ? `${markers.length} nearby` : 'Timetable out of date';
    description.hidden = current && !markers.length;
    const departures = current ? nextDepartures(services, data.stations, clock, player) : '';
    board.textContent = departures;
    board.hidden = !departures;
    status.hidden = current && !markers.length && !departures;
  }

  return { markers, update, ready,
    get places() {
      const ids = ['beograd centar', 'tosin bunar', 'pancevacki most', 'zemun'];
      return ids.flatMap(id => data?.stations[id] ? [[`${data.stations[id][0]} · railway station`, ...data.stations[id].slice(1)]] : []);
    },
  };
}
