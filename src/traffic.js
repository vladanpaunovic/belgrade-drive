import * as THREE from 'three';
import { sourcedCar } from './asset-models.js';
import { fleetVariants, segmentsFor, parkedPositions, makeGraph, lanePoint } from './traffic-routes.js';
import { vehicleCollider } from './collision-shapes.js';
import { addSerbianPlates, trafficRegistration } from './license-plates.js';
import { initialHeading, spawn } from './route.js';
import { addVehicleContact } from './road-surface.js';
import { makeTrafficPerson } from './traffic-people.js';
import { finishVehicle } from './vehicle-wear.js';
import { vehicleSpecs } from './vehicles.js';

export function buildFleet(scene, map, blocked, terrain, sourceModels, weather) {
  const roads = segmentsFor(map);
  const graph = makeGraph(roads, blocked);
  const prototypes = fleetVariants.map(([model, color, age, dirt], index) => {
    const { car, wheels } = sourcedCar(sourceModels[model], model, color);
    if (wheels.length) car.userData.rollingWheels = wheels.map(wheel => wheel.name);
    const spec = vehicleSpecs(model);
    finishVehicle(car, spec, { age, dirt, seed: index * 3.17 + 1 }, weather);
    addVehicleContact(car, spec.width, spec.length);
    return car;
  });
  const parked = parkedPositions(roads, blocked).map(({ x, z, angle }, index) => {
    const car = prototypes[index % prototypes.length].clone();
    addSerbianPlates(car, trafficRegistration(index));
    const axle = vehicleSpecs(car.userData.vehicle).wheelbase / 2;
    terrain.place(car, x, z, angle, axle);
    scene.add(car);
    return { car, axle, parkedAt: [x, z, angle] };
  });

  const entries = [...graph.values()].flat()
    .filter(edge => edge.length > 27 && graph.has(edge.b.join()));
  const headingX = Math.sin(initialHeading);
  const headingZ = Math.cos(initialHeading);
  const nearSpawn = entries.map(road => {
    const [x, z] = lanePoint(road, road.length * 0.44);
    const dx = x - spawn[0];
    const dz = z - spawn[1];
    return { road, ahead: dx * headingX + dz * headingZ, across: Math.abs(dx * headingZ - dz * headingX) };
  }).filter(({ ahead }) => ahead > 15 && ahead < 102);
  const visibility = ({ ahead, across }) => across * 2 + Math.abs(ahead - 30) * 0.22;
  const initial = nearSpawn.sort((a, b) => visibility(a) - visibility(b)).slice(0, 3).map(({ road }) => road);
  const routes = [...initial, ...entries.filter(edge => edge.width >= 8 && !initial.includes(edge))];
  const moving = [];
  for (const [i, road] of routes.entries()) {
    const along = road.length * 0.44;
    const [x, z] = lanePoint(road, along);
    const fromSpawn = Math.hypot(x - spawn[0], z - spawn[1]);
    if (fromSpawn < (i < initial.length ? 15 : 28) || fromSpawn > 465) continue;
    if (moving.some(({ car }) => Math.hypot(x - car.position.x, z - car.position.z) < 34)) continue;
    const car = prototypes[(moving.length * 5 + 2) % prototypes.length].clone();
    addSerbianPlates(car, trafficRegistration(parked.length + moving.length));
    const axle = vehicleSpecs(car.userData.vehicle).wheelbase / 2;
    terrain.place(car, x, z, Math.atan2(road.dx, road.dz), axle);
    scene.add(car);
    const wheels = (car.userData.rollingWheels ?? []).map(name => car.getObjectByName(name));
    const cruise = 6.1 + i % 4 * 0.55;
    const entry = { car, wheels, axle, cruise, road, along, speed: cruise, turns: i, start: { road, along, turns: i, speed: cruise } };
    renewDriver(entry);
    moving.push(entry);
    if (moving.length >= 12) break;
  }

  const displaced = new Set();
  const vehicles = [...parked, ...moving];
  for (const entry of vehicles) {
    const { car } = entry;
    const { width, length } = vehicleSpecs(car.userData.vehicle);
    const collider = vehicleCollider('vehicle', car, width, length);
    entry.collider = collider;
    entry.radius = width / 2;
    entry.overhang = Math.max(0, length / 2 - entry.radius);
    collider.driver = entry.parkedAt ? undefined : entry;
    collider.velocity = () => {
      const speed = entry.speed ?? 0;
      return [
        Math.sin(car.rotation.y) * speed + (entry.kickX ?? 0),
        Math.cos(car.rotation.y) * speed + (entry.kickZ ?? 0),
      ];
    };
    collider.push = (vx, vz, x, z) => {
      const forward = Math.sin(car.rotation.y) * vx + Math.cos(car.rotation.y) * vz;
      entry.kickX = THREE.MathUtils.clamp((entry.kickX ?? 0) + vx, -6, 6);
      entry.kickZ = THREE.MathUtils.clamp((entry.kickZ ?? 0) + vz, -6, 6);
      const torque = (z - car.position.z) * vx - (x - car.position.x) * vz;
      entry.spin = THREE.MathUtils.clamp((entry.spin ?? 0) + .36 * torque, -1.45, 1.45);
      if (collider.driver) {
        entry.speed = Math.max(0, entry.speed + Math.min(0, forward));
        entry.brakeTime = .8 + Math.min(.75, Math.hypot(vx, vz) * .12);
      }
      displaced.add(entry);
    };
  }

  const occupies = ({ car, collider }, x, z, radius) => car.visible && collider.distance(x, z) < radius;
  const colliderAt = (x, z, radius) => vehicles.find(entry => occupies(entry, x, z, radius))?.collider;

  function updateDisplaced(dt, blockedAt) {
    const damping = Math.exp(-dt * 6.5);
    for (const entry of displaced) {
      const { car, kickX, kickZ, spin, radius, overhang, axle } = entry;
      const yaw = car.rotation.y + spin * dt;
      const x = car.position.x + kickX * dt;
      const z = car.position.z + kickZ * dt;
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      const dx = sin * overhang, dz = cos * overhang;
      const stopped = !car.visible || [-1, 1].some(side => blockedAt(x + dx * side, z + dz * side, radius, entry));
      if (!stopped) terrain.place(car, x, z, yaw, axle, (kickX * sin + kickZ * cos) * .006,
        (kickZ * sin - kickX * cos) * .008);
      entry.kickX *= stopped ? .12 : damping;
      entry.kickZ *= stopped ? .12 : damping;
      entry.spin *= stopped ? .12 : damping;
      if (Math.hypot(entry.kickX, entry.kickZ, entry.spin) < .035) {
        terrain.place(car, car.position.x, car.position.z, car.rotation.y, axle);
        displaced.delete(entry);
      }
    }
  }
  function renewDriver(entry) {
    entry.speaker = Math.random() < .45 ? 'Vozačica' : 'Vozač';
    entry.traffic = makeTrafficPerson();
    entry.waiting = 0;
    entry.reported = false;
  }

  function resetPosition(entry) {
    const { car, start } = entry;
    const [x, z] = lanePoint(start.road, start.along);
    Object.assign(entry, start);
    entry.kickX = entry.kickZ = entry.spin = entry.brakeTime = 0;
    displaced.delete(entry);
    renewDriver(entry);
    terrain.place(car, x, z, Math.atan2(start.road.dx, start.road.dz), entry.axle);
    car.visible = true;
  }
  return {
    setVisible(visible) { for (const entry of vehicles) entry.car.visible=visible; },
    moving,
    colliderAt,
    blocked: (x, z, radius) => Boolean(colliderAt(x, z, radius)),
    nearbyDriver(position, range, visible) {
      let nearest;
      let distance = range;
      for (const entry of moving) {
        if (!entry.car.visible) continue;
        const target = entry.car.position;
        const gap = target.distanceTo(position);
        if (gap >= distance || !visible(position, target)) continue;
        nearest = entry;
        distance = gap;
      }
      return nearest;
    },
    reset() {
      for (const entry of parked) {
        terrain.place(entry.car, ...entry.parkedAt, entry.axle);
        entry.kickX = entry.kickZ = entry.spin = 0;
      }
      displaced.clear();
      moving.forEach(resetPosition);
    },
    update(dt, player, transitBlocked, playerSpeed, sceneryBlocked, playerCollider, crossingOccupied) {
      if (displaced.size) updateDisplaced(dt, (x, z, radius, entry) =>
        blocked(x, z, radius) || sceneryBlocked(x, z, radius) || transitBlocked(x, z, radius) ||
        playerCollider.distance(x, z) < radius ||
        vehicles.some(other => other !== entry && occupies(other, x, z, radius)));
      let waitingDriver;
      for (const entry of moving) {
        const { car, road, wheels } = entry;
        const { x, z } = car.position;
        if (!car.visible) {
          const [sx, sz] = lanePoint(entry.start.road, entry.start.along);
          if (Math.hypot(player.x - sx, player.z - sz) > 95) resetPosition(entry);
          continue;
        }

        const dx = Math.sin(car.rotation.y);
        const dz = Math.cos(car.rotation.y);
        const forward = (player.x - x) * dx + (player.z - z) * dz;
        const lateral = Math.abs((player.x - x) * dz - (player.z - z) * dx);
        const playerInLane = lateral < 2.05 && forward >= 0 && forward < 9;
        let target = playerInLane
          ? Math.min(entry.cruise, Math.max(0, (forward - entry.traffic.followingGap) * 1.35)) : entry.cruise;
        let heldByPlayer = playerSpeed !== null && playerInLane && target < 1.25 && Math.abs(playerSpeed) < 1;
        for (const distance of [3.25, 6.0, 8.75]) {
          const aheadX = x + dx * distance;
          const aheadZ = z + dz * distance;
          if (vehicles.some(other => other !== entry && occupies(other, aheadX, aheadZ, 1)) ||
              transitBlocked(aheadX, aheadZ, 0.96) || crossingOccupied(aheadX, aheadZ, .94)) {
            const limit = (distance - 3.25) * .85;
            if (distance < forward && limit <= target) heldByPlayer = false;
            target = Math.min(target, limit);
            break;
          }
        }
        if (entry.brakeTime > 0) {
          entry.brakeTime -= dt;
          target = 0;
          heldByPlayer = false;
        }
        entry.speed += THREE.MathUtils.clamp(target - entry.speed, -9.2 * dt, 3.3 * dt);
        if (heldByPlayer && entry.speed < 1.4) {
          entry.waiting += dt;
          if (!waitingDriver && !entry.reported && entry.waiting >= entry.traffic.patience) {
            waitingDriver = entry;
          }
        } else {
          entry.waiting = 0;
          entry.reported = false;
        }
        if (entry.speed < 0.03) continue;
        entry.along += entry.speed * dt;
        if (entry.along >= road.length) {
          const outgoing = graph.get(road.b.join()) ?? [];
          const onward = outgoing.filter(edge => edge.b.join() !== road.a.join());
          const next = onward.length ? onward : outgoing;
          if (!next.length) {
            car.visible = false;
            continue;
          }
          const straight = next.find(edge => road.dx * edge.dx + road.dz * edge.dz > 0.91);
          entry.road = straight && entry.turns % 4 !== 0 ? straight : next[entry.turns % next.length];
          entry.turns++;
          entry.along = Math.min(entry.along - road.length, entry.road.length * 0.5);
        }
        const [px, pz] = lanePoint(entry.road, entry.along);
        // Smooth the lane offset through junctions.
        const blend = 1 - Math.exp(-dt * 10);
        const yaw = Math.atan2(entry.road.dx, entry.road.dz);
        const delta = Math.atan2(Math.sin(yaw - car.rotation.y), Math.cos(yaw - car.rotation.y));
        terrain.place(
          car, THREE.MathUtils.lerp(x, px, blend), THREE.MathUtils.lerp(z, pz, blend),
          car.rotation.y + delta * blend, entry.axle,
        );
        for (const wheel of wheels) wheel.rotation.x += Math.hypot(car.position.x - x, car.position.z - z) / 0.3;
      }
      return waitingDriver;
    },
  };
}
