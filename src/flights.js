import * as THREE from 'three';
import { latitude, longitude } from './city-time.js';

const radius = 35 * 1852;
const refresh = 180_000;
const eastScale = 78830;
const southScale = 111130;
const radians = Math.PI / 180;
const maxAge = 3.25 * 60_000;
const airport = [(20.306944 - longitude) * eastScale, (latitude - 44.819444) * southScale];
const blue = '#9fe6ff';

function airplane() {
  const craft = new THREE.Group();
  // These meshes stand in for aircraft several kilometers away. Local street
  // fog would erase them at their projected depth, even against a clear sky.
  const white = new THREE.MeshStandardMaterial({ color: '#f4f4ed', roughness: 0.48, fog: false });
  const wing = new THREE.MeshStandardMaterial({ color: '#a5aeb7', roughness: 0.55, side: THREE.DoubleSide, fog: false });
  const profile = [[0, -19], [0.9, -18], [2.02, -13], [2.05, 11], [1.98, 15], [1.25, 18], [0, 20]];
  const fuselage = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 10);
  fuselage.rotateX(Math.PI / 2);
  craft.add(new THREE.Mesh(fuselage, white));
  for (const side of [-1, 1]) {
    const polygons = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([
      0, 0, 7, side * 18, 0.72, -3, side * 18, 0.72, -6,
      0, 0, 7, side * 18, 0.72, -6, 0, 0, -5,
      0, 0.52, -12, side * 6.5, 0.85, -16, side * 6.5, 0.85, -18,
      0, 0.52, -12, side * 6.5, 0.85, -18, 0, 0.52, -18,
    ], 3));
    polygons.computeVertexNormals();
    craft.add(new THREE.Mesh(polygons, wing));
    const engine = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), white);
    engine.scale.set(1.08, 1.08, 2.45);
    engine.position.set(5.35 * side, -1.03, 2.8);
    craft.add(engine);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.65, 6, 4),
      new THREE.MeshBasicMaterial({ color: side > 0 ? '#ff513e' : '#7dffba', fog: false, toneMapped: false }));
    lamp.position.set(side * 18, 0.72, -3.5);
    craft.add(lamp);
  }
  const tail = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0.9, -10, 0, 6.5, -16.5, 0, 6.5, -18.2,
    0, 0.9, -10, 0, 6.5, -18.2, 0, 0.8, -19,
  ], 3));
  tail.computeVertexNormals();
  craft.add(new THREE.Mesh(tail, wing));
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.25, 6, 4),
    new THREE.MeshBasicMaterial({ color: '#faf5e9', fog: false, toneMapped: false }));
  beacon.name = 'Aircraft strobe';
  beacon.position.set(0, -.94, -17.6);
  craft.add(beacon);
  craft.name = 'Airborne civil aircraft';
  craft.visible = false;
  return craft;
}

const trailShape = new THREE.CylinderGeometry(2.3, 0.62, 1, 6, 1, true);
const trailMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { strength: { value: 0 } },
  vertexShader: `
    varying float along;
    void main() {
      along = uv.y;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    varying float along;
    uniform float strength;
    void main() {
      float fade = smoothstep(0.0, 0.12, along) * (1.0 - smoothstep(0.17, 1.0, along));
      gl_FragColor = vec4(0.85, 0.89, 0.93, fade * strength);
    }`,
});

function flightModel(template) {
  const model = template.clone();
  const material = trailMaterial.clone();
  const trails = [-5.35, 5.35].map(x => {
    const trail = new THREE.Mesh(trailShape, material);
    trail.rotation.x = -Math.PI / 2;
    trail.position.set(x, -1.03, 0);
    model.add(trail);
    return trail;
  });
  return { model, trails, material, position: new THREE.Vector3(), beacon: model.getObjectByName('Aircraft strobe') };
}

export function createFlights(scene, originMeters, button, status, map) {
  const markers = [];
  const tracks = new Map();
  const template = airplane();
  const vector = new THREE.Vector3();
  let snapshot;
  let next = 0;
  let pending;
  let unavailable = false;
  let showMap = false;
  let statusAt = 0;

  async function fetchFlights() {
    if (pending || Date.now() < next) return;
    pending = true;
    next = Date.now() + refresh;
    try {
      const response = await fetch('/api/flights', { signal: AbortSignal.timeout(9000), cache: 'no-store' });
      const data = await response.json();
      if (Number.isFinite(data.nextRefreshAt)) next = Math.max(Date.now() + 1000, data.nextRefreshAt);
      if (!response.ok || !Array.isArray(data.aircraft) || !Number.isFinite(data.observedAt)) throw new Error('Flights unavailable');
      snapshot = data;
      unavailable = false;
    } catch {
      unavailable = true;
    } finally {
      pending = false;
      statusAt = 0;
    }
  }

  function setAirMap(value) {
    showMap = value;
    button.setAttribute('aria-pressed', String(showMap));
    button.textContent = showMap ? 'Street' : 'Air';
    map.setAttribute('aria-label', showMap ? 'Live civil aircraft near Belgrade' : 'Street map and courier route');
    if (showMap) draw();
  }
  button.addEventListener('click', () => setAirMap(!showMap));
  const services = button.closest('details');
  services.addEventListener('toggle', () => {
    if (!services.open && showMap) setAirMap(false);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void fetchFlights();
  });
  void fetchFlights();

  function update() {
    const now = Date.now();
    if (now >= next) void fetchFlights();
    const hasSnapshot = snapshot && now - snapshot.observedAt <= maxAge;
    markers.length = 0;
    const wanted = new Set();
    for (const flight of hasSnapshot ? snapshot.aircraft : []) {
      const { id, callsign, lat, lon, heading, knots, age, feet, climb } = flight;
      const seconds = THREE.MathUtils.clamp((now - snapshot.observedAt) / 1000 + age, 0, 195);
      const headingRadians = heading * radians;
      const run = seconds * knots * 0.514444;
      const x = (lon - longitude) * eastScale + Math.sin(headingRadians) * run;
      const z = (latitude - lat) * southScale - Math.cos(headingRadians) * run;
      const altitude = Math.max(80, (feet + climb * Math.min(seconds, 60) / 60) * 0.3048 - originMeters);
      if (Math.hypot(x, z) > radius) continue;
      wanted.add(id);
      let track = tracks.get(id);
      if (!track) {
        track = flightModel(template);
        tracks.set(id, track);
        scene.add(track.model);
      }
      track.position.set(x, altitude, z);
      track.callsign = callsign;
      track.heading = headingRadians;
      track.knots = knots;
      track.cruise = feet >= 28500;
      markers.push(track);
    }
    for (const [id, track] of tracks) {
      if (wanted.has(id)) continue;
      scene.remove(track.model);
      track.material.dispose();
      tracks.delete(id);
    }

    if (now >= statusAt) {
      statusAt = now + 1000;
      status.textContent = hasSnapshot
        ? (markers.length ? `${markers.length} ${markers.length === 1 ? 'flight' : 'flights'} nearby` : 'No flights in range')
        : unavailable || snapshot ? 'Flight feed unavailable' : 'Loading flights…';
      status.title = hasSnapshot ? 'ADS-B reports · position estimated between updates' : 'Live data from adsb.lol';
    }
  }

  function findInSky(observer) {
    let best;
    let elevation = 0;
    for (const track of markers) {
      vector.copy(track.position).sub(observer);
      if (vector.y < 20) continue;
      const rise = vector.y / vector.length();
      if (rise > elevation) {
        elevation = rise;
        best = track;
      }
    }
    return best;
  }

  function render(camera, darkness, wetness) {
    const seconds = Date.now() / 1000;
    for (const { position, model, heading, knots, cruise, trails, material, beacon } of markers) {
      vector.copy(position).sub(camera.position);
      model.visible = vector.y > 12;
      if (!model.visible) continue;
      const distance = vector.length();
      const depth = Math.min(distance, camera.far * .85);
      const projectionScale = depth / distance;
      // Preserve bearing and elevation, with a small angular size floor so
      // that high-altitude silhouettes survive normal display resolutions.
      const size = Math.max(projectionScale, depth * .00038);
      model.position.copy(camera.position).addScaledVector(vector, projectionScale);
      model.rotation.y = Math.PI - heading;
      model.scale.setScalar(size);
      beacon.visible = (seconds + heading) % 1.6 < .12;
      const strength = cruise ? (1 - darkness) * (1 - wetness * .82) * .64 : 0;
      material.uniforms.strength.value = strength;
      const length = knots * 2.8 * projectionScale / size;
      for (const trail of trails) {
        trail.visible = strength > .035;
        trail.scale.y = length;
        trail.position.z = -4 - length / 2;
      }
    }
  }

  function draw() {
    if (!showMap) return false;
    const ctx = map.getContext('2d');
    const w = map.width;
    const h = map.height;
    const cx = w / 2;
    const cy = h / 2 + 3;
    const r = h * 0.405;
    const scale = r / radius;
    ctx.fillStyle = '#142323';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#315154';
    ctx.lineWidth = 1;
    for (const fraction of [0.33, 0.66, 1]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r * fraction, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r);
    ctx.stroke();
    ctx.fillStyle = '#98b7b5';
    ctx.font = '12px monospace';
    ctx.fillText('N', cx - 3, cy - r - 5);
    ctx.fillText('35 NM', cx + r - 24, cy + r - 4);
    ctx.fillStyle = '#d8b781';
    ctx.fillRect(cx + airport[0] * scale - 3, cy + airport[1] * scale - 3, 6, 6);
    ctx.fillText('BEG', cx + airport[0] * scale - 14, cy + airport[1] * scale + 15);
    for (const flight of markers) {
      const x = cx + flight.position.x * scale;
      const y = cy + flight.position.z * scale;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(flight.heading);
      ctx.fillStyle = blue;
      ctx.beginPath();
      ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 4); ctx.lineTo(-6, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = blue;
      ctx.fillText(flight.callsign, x + 8, y - 7);
    }
    return true;
  }
  return { update, render, draw, findInSky, includes: track => markers.includes(track) };
}
