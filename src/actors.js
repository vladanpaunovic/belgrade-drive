import * as THREE from 'three';

import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { actorPose, gestureWeight } from './actor-poses.js';
import { angleDelta, damp } from './driving.js';
import { createMikiFace } from './miki-face.js';
import { advanceFootRoute, makeFootRoute, nearestFootPoint, onCrossing, startFootRoute } from './pedestrian-route.js';
import { makeTrafficPerson } from './traffic-people.js';

export function makePedestrian(scene, asset, { expressive = false } = {}) {
  const pedestrian = new THREE.Group();
  const body = clone(asset.scene);
  body.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
  });
  const rig = new THREE.Group();
  rig.add(body);
  pedestrian.add(rig);
  scene.add(pedestrian);

  const mixer = new THREE.AnimationMixer(body);
  const actions = new Map(asset.clips.map(clip => [clip.name.toLowerCase(), mixer.clipAction(clip)]));
  const face = expressive ? createMikiFace(pedestrian) : undefined;
  const pose = actorPose(pedestrian, face, body, rig);
  let active;
  function animate(name, dt, speed) {
    pose.reset();
    const next = actions.get(name);
    if (!next) return;
    if (next !== active) {
      next.reset().setEffectiveWeight(1).play();
      if (active) next.crossFadeFrom(active, 0.18, false);
      active = next;
    }
    if (asset.gait?.[name] && Number.isFinite(speed)) {
      next.timeScale = (speed < 0 ? -1 : 1) * THREE.MathUtils.clamp(Math.abs(speed) / asset.gait[name], 0.58, 1.7);
    }
    mixer.update(dt);
    face?.posture(pose);
  }
  animate('idle', 0.001);
  return { pedestrian, animate, pose, face };
}

export function addSidewalkTraffic(scene, paths, sources, terrain, ground, blocked, trafficAt) {
  const walkerCount = window.innerWidth < 650 ? 6 : 12;
  const routes = paths.map(makeFootRoute).filter(Boolean);
  const walkers = Array.from({ length: walkerCount }, (_, index) => {
    const [asset, speaker] = sources[index % sources.length];
    const actor = makePedestrian(scene, asset);
    actor.pedestrian.visible = false;
    return { ...actor, speaker, route: null, pace: .89 + (index * 7 % 11) * .021, bank: 0 };
  });
  let nextSelection = 0;
  const floor = (route, x, z) => route.level === undefined ? ground(x, z) : terrain.height(x, z) + route.level;

  function selectRoutes(player) {
    const occupied = new Map(walkers.filter(actor => actor.route).map(actor => [actor.route, actor]));
    const candidates = routes.map(route => {
      const nearest = nearestFootPoint(route, player.x, player.z);
      const actor = occupied.get(route);
      const point = actor?.pedestrian.position;
      const retained = point && Math.hypot(point.x - player.x, point.z - player.z) <
        (actor.walk.phase === 'crossing' ? 56 : 31);
      const bias = (actor ? 13 : 0) + (route.crossing ? 23 : 0) + (route.destination ? 13 : 0);
      return { route, nearest, priority: retained ? -100 : nearest.distance - bias };
    }).filter(({ nearest }) => nearest.distance < 93)
      .sort((a, b) => a.priority - b.priority);
    const selected = new Map(walkers.filter(actor => actor.fighting).map(actor => [actor.route, actor.walk]));
    let crossings = 0;
    for (const { route, nearest } of candidates) {
      if (selected.size === walkerCount) break;
      if (selected.has(route)) continue;
      if (route.crossing && crossings >= (walkerCount < 6 ? 2 : 3)) continue;
      const walk = occupied.get(route)?.walk ?? startFootRoute(route, nearest, (x, z, radius) =>
        blocked(x, z, radius) || Math.hypot(x - player.x, z - player.z) < 3.0 ||
        Array.from(selected.values()).some(candidate => Math.hypot(x - candidate.x, z - candidate.z) < .9));
      if (!walk) continue;
      selected.set(route, walk);
      crossings += Number(Boolean(route.crossing));
    }
    for (const actor of walkers) {
      if (selected.has(actor.route)) {
        selected.delete(actor.route);
        continue;
      }
      actor.route = null;
      actor.reaction = undefined;
      actor.pedestrian.visible = false;
    }
    for (const [route, walk] of selected) {
      const actor = walkers.find(actor => !actor.route);
      const { x, z, direction, index } = walk;
      const leg = route.legs[index];
      actor.route = route;
      actor.walk = walk;
      walk.pace = actor.pace;
      actor.bank = 0;
      actor.traffic = makeTrafficPerson();
      actor.pedestrian.position.set(x, floor(route, x, z), z);
      actor.pedestrian.rotation.y = Math.atan2(leg.dx * direction, leg.dz * direction);
      actor.pedestrian.visible = true;
    }
  }

  function yieldToCar(point, car, speed, time) {
    if (Math.abs(speed) < 3.5 || Math.abs(point.y - car.position.y) > 1.4) return null;
    const yaw = car.rotation.y + (speed < 0 ? Math.PI : 0);
    const vx = Math.sin(yaw), vz = Math.cos(yaw);
    const dx = point.x - car.position.x, dz = point.z - car.position.z;
    const ahead = dx * vx + dz * vz;
    const across = dx * vz - dz * vx;
    if (ahead < .9 || ahead > 2.1 + Math.abs(speed) * .48 || Math.abs(across) > 1.75) return null;
    const side = Math.sign(across) || 1;
    const stepX = vz * side * .92;
    const stepZ = -vx * side * .92;
    const room = [0.45, 1].every(t => !blocked(point.x + stepX * t, point.z + stepZ * t, .28));
    return {
      x: car.position.x, z: car.position.z, kind: 'traffic', start: time, until: time + 1.48,
      step: room ? { x: point.x, z: point.z, dx: stepX, dz: stepZ } : null,
    };
  }

  function update(time, dt, player, car, carSpeed) {
    if (time >= nextSelection) {
      nextSelection = time + 0.8;
      selectRoutes(player);
    }
    let closeCall;
    for (const actor of walkers) {
      const { pedestrian, animate, pose, route, walk } = actor;
      if (!route || actor.fighting) continue;
      if (!actor.reaction && walk.phase !== 'crossing') {
        actor.reaction = yieldToCar(pedestrian.position, car, carSpeed, time);
        if (actor.reaction && !closeCall) closeCall = actor;
      }
      const reaction = actor.reaction;
      if (reaction && time < reaction.until) {
        const elapsed = time - reaction.start;
        let yaw = Math.atan2(reaction.x - pedestrian.position.x, reaction.z - pedestrian.position.z);
        let speed = 0;
        if (reaction.step) {
          const { x, z, dx, dz } = reaction.step;
          const step = THREE.MathUtils.smoothstep(elapsed, 0, .48) * (1 - THREE.MathUtils.smoothstep(elapsed, 1, 1.48));
          const px = x + dx * step;
          const pz = z + dz * step;
          const sx = px - pedestrian.position.x;
          const sz = pz - pedestrian.position.z;
          speed = dt > 0 ? Math.hypot(sx, sz) / dt : 0;
          if (speed > .17) yaw = Math.atan2(sx, sz);
          pedestrian.position.set(px, floor(route, px, pz), pz);
        }
        pedestrian.rotation.y += damp(0, angleDelta(yaw, pedestrian.rotation.y), 13, dt);
        animate(speed > .17 ? 'walk' : 'idle', dt, speed);
        if (reaction.kind === 'greet' && elapsed > .28) pose.wave(elapsed - .28, reaction.until - reaction.start - .28);
        if (reaction.kind === 'protest') {
          const weight = gestureWeight(elapsed, reaction.until - reaction.start);
          pose.reach('right', -.46, 1.35 + Math.sin(elapsed * 9) * .075, .45, weight);
          pose.nod(Math.sin(elapsed * 8) * .14 * weight);
        }
        if (reaction.kind === 'traffic' && !reaction.step) pose.lean(-.16 * (1 - THREE.MathUtils.smoothstep(elapsed, 0, .62)));
        continue;
      }
      actor.reaction = undefined;
      const point = pedestrian.position;
      walk.x = point.x;
      walk.z = point.z;
      const canStep = (x, z) => !blocked(x, z, .26) &&
        (Math.abs(point.y - player.y) > 1.4 || Math.hypot(x - player.x, z - player.z) > .65 ||
          Math.hypot(x - player.x, z - player.z) > Math.hypot(point.x - player.x, point.z - player.z)) &&
        !walkers.some(other => other !== actor && other.route &&
          Math.hypot(x - other.pedestrian.position.x, z - other.pedestrian.position.z) < .52 &&
          Math.hypot(x - other.pedestrian.position.x, z - other.pedestrian.position.z) <
            Math.hypot(point.x - other.pedestrian.position.x, point.z - other.pedestrian.position.z));
      const speed = advanceFootRoute(route, walk, point, dt, canStep, trafficAt);
      const studying = route.destination && walk.direction > 0 && walk.phase === 'at-destination';
      const leg = route.legs[walk.index];
      let yaw = speed > .07 ? Math.atan2(walk.x - point.x, walk.z - point.z)
        : Math.atan2(leg.dx * walk.direction, leg.dz * walk.direction);
      if (studying) yaw = Math.atan2(route.destination[0] - point.x, route.destination[1] - point.z);
      if (walk.phase === 'at-destination' && !studying) yaw = pedestrian.rotation.y;
      const turn = angleDelta(yaw, pedestrian.rotation.y);
      pedestrian.rotation.y += damp(0, turn, 8.5, dt);
      actor.bank = damp(actor.bank, THREE.MathUtils.clamp(-turn * speed * .072, -.085, .085), 8, dt);
      point.set(walk.x, damp(point.y, floor(route, walk.x, walk.z), 22, dt), walk.z);
      animate(speed > .12 ? 'walk' : 'idle', dt, speed);
      if (Math.abs(actor.bank) > .002) pose.bank(actor.bank);
      if (studying) {
        pose.nod(route.window ? .05 + Math.sin(time * 1.35 + route.offset * 5) * .05 : .08);
        if (route.window) pose.look(Math.sin(time * .92) * .17);
      }
      if (walk.phase === 'at-kerb') {
        const scan = [0, -.64, .65, .17][Math.floor((time + route.offset * 4) / 1.2) % 4];
        actor.scan = damp(actor.scan ?? 0, scan, 6, dt);
        pose.look(actor.scan);
        pose.nod(-.028);
      } else actor.scan = 0;
    }
    return closeCall;
  }

  return {
    update,
    walkers,
    crossingOccupied(x, z, radius) {
      return walkers.some(({ route, walk }) => route?.crossing && walk.phase === 'crossing' &&
        onCrossing(route.crossing, x, z, radius + .55));
    },
    nearby(position, limit, visible) {
      let nearest;
      let distance = limit;
      for (const actor of walkers) {
        if (!actor.route || actor.fighting || actor.reaction || actor.walk.phase === 'crossing') continue;
        const point = actor.pedestrian.position;
        const gap = Math.hypot(position.x - point.x, position.z - point.z);
        if (gap >= distance || !visible(position, point)) continue;
        nearest = actor;
        distance = gap;
      }
      return nearest;
    },
    react(actor, { x, z }, time, kind, duration) {
      actor.reaction = { x, z, kind, start: time, until: time + duration };
    },
  };
}

export function makeCheckpoint(scene, groundHeight) {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({
    color: '#ffc16b',
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
  });
  const ground = new THREE.Mesh(new THREE.BufferGeometry(), material);
  group.add(ground);
  scene.add(group);
  return {
    group,
    place(x, z, onFoot) {
      const radius = onFoot ? 1.25 : 2.55;
      const positions = [];
      function point(angle, distance) {
        const px = x + Math.cos(angle) * distance;
        const pz = z + Math.sin(angle) * distance;
        return [px, groundHeight(px, pz) + 0.034, pz];
      }
      for (let arc = 0; arc < 4; arc++) {
        for (let step = 0; step < 8; step++) {
          const a = arc * Math.PI / 2 + 0.25 + step * 0.125;
          const b = a + 0.125;
          const p = point(a, radius), q = point(b, radius);
          const r = point(b, radius + 0.095), s = point(a, radius + 0.095);
          positions.push(...p, ...q, ...r, ...p, ...r, ...s);
        }
      }
      ground.geometry.dispose();
      ground.geometry = new THREE.BufferGeometry();
      ground.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    },
  };
}
