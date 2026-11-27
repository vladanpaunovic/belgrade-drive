const wheelbase = 2.15;
const topSpeed = 28.5;
const axle = wheelbase / 2;
const collisionAxle = 0.94;
const halfWidth = 0.81;
const reverseSpeed = 5.5;
const gears = [7.5, 13, 20, topSpeed];
const pullByGear = [8.2, 6, 4.2, 3.1];
const impactSurfaces = {
  building: { rebound: .12, drag: .26 },
  tree: { rebound: .20, drag: .49 },
  vehicle: { rebound: .09, drag: .15 },
  transit: { rebound: .07, drag: .23 },
  street: { rebound: .16, drag: .37 },
};
const defaultDrive = { wheelbase, collisionAxle, halfWidth, reverseSpeed, gears, pullByGear, probes: [collisionAxle, -collisionAxle, 0] };

export function driveProfile(wheelbase, width, length, gears, pullByGear) {
  const collisionAxle=length*.27;
  return { wheelbase, collisionAxle, halfWidth:width*.52, reverseSpeed:5, gears, pullByGear,
    probes:[collisionAxle,-collisionAxle,0] };
}

export function damp(current, target, rate, dt) {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

export function angleDelta(target, current) {
  const difference = target - current;
  return Math.atan2(Math.sin(difference), Math.cos(difference));
}

function approach(value, target, step) {
  return value + Math.max(-step, Math.min(step, target - value));
}

function vehicleContact(colliderAt, x, z, heading, { probes, halfWidth }) {
  const sin = Math.sin(heading), cos = Math.cos(heading);
  for (const offset of probes) {
    const px = x + sin * offset, pz = z + cos * offset;
    const collider = colliderAt(px, pz, halfWidth);
    if (collider) return { collider, px, pz };
  }
}

function clearance(collider, x, z, heading, { probes, halfWidth }) {
  const sin = Math.sin(heading), cos = Math.cos(heading);
  return Math.min(...probes.map(offset => collider.distance(x + sin * offset, z + cos * offset))) - halfWidth;
}

function surfaceNormal({ collider, px, pz }, vx, vz, heading) {
  const sample = .04;
  const dx = collider.distance(px + sample, pz) - collider.distance(px - sample, pz);
  const dz = collider.distance(px, pz + sample) - collider.distance(px, pz - sample);
  const gradient = Math.hypot(dx, dz);
  if (gradient > 1e-5 && Number.isFinite(gradient)) return [dx / gradient, dz / gradient];
  const speed = Math.hypot(vx, vz);
  return speed > .001 ? [-vx / speed, -vz / speed] : [-Math.sin(heading), -Math.cos(heading)];
}

function resolveImpact(state, contact, x, z, heading, direction, vx, vz, turnRate, impacts, halfWidth) {
  const { collider, px, pz } = contact;
  const [nx, nz] = surfaceNormal(contact, vx, vz, heading);
  const [otherX, otherZ] = collider.velocity?.() ?? [0, 0];
  const normalSpeed = vx * nx + vz * nz;
  const torque = (pz - z) * nx - (px - x) * nz;
  const approachSpeed = Math.max(0, otherX * nx + otherZ * nz - (normalSpeed + turnRate * torque));
  const { rebound, drag } = impactSurfaces[collider.kind];

  // Preserve travel along the face, losing more of it in a direct impact.
  const tangentX = vx - normalSpeed * nx, tangentZ = vz - normalSpeed * nz;
  const tangent = Math.hypot(tangentX, tangentZ);
  const retain = tangent > .001 ? Math.max(0, 1 - drag * approachSpeed / tangent) : 0;
  const impulse = approachSpeed + (approachSpeed > .65 ? rebound * approachSpeed : 0);
  const outgoingX = tangentX * retain + (normalSpeed + impulse) * nx;
  const outgoingZ = tangentZ * retain + (normalSpeed + impulse) * nz;
  const sin = Math.sin(direction), cos = Math.cos(direction);
  const forward = outgoingX * sin + outgoingZ * cos;
  state.speed = Math.sign(forward) === Math.sign(state.speed) ? forward : 0;
  state.kickX = outgoingX - state.speed * sin;
  state.kickZ = outgoingZ - state.speed * cos;

  const contactX = px - nx * halfWidth, contactZ = pz - nz * halfWidth;
  state.spin = Math.max(-2.35, Math.min(2.35, state.spin + torque * impulse * .24));
  if (approachSpeed < .001 || state.contacts.has(collider)) return [nx, nz];
  state.contacts.add(collider);

  const fore = nx * Math.sin(heading) + nz * Math.cos(heading);
  const side = nx * Math.cos(heading) - nz * Math.sin(heading);
  state.collisionPitch = Math.max(-.19, Math.min(.19, -fore * impulse * .013));
  state.collisionRoll = Math.max(-.17, Math.min(.17, side * impulse * .012));
  state.cameraJolt = Math.max(state.cameraJolt, Math.min(.23, impulse * .019));
  collider.push?.(-nx * impulse * .42, -nz * impulse * .42, contactX, contactZ);
  impacts.push({ collider, speed: approachSpeed, side });
  return [nx, nz];
}

export function resetDriving(state) {
  Object.assign(state, {
    speed: 0, steer: 0, slip: 0, pitch: 0, roll: 0, travel: 0, lift: 0,
    gear: 0, revs: 900, shift: 0, kickX: 0, kickZ: 0, spin: 0,
    collisionPitch: 0, collisionRoll: 0, cameraJolt: 0, contacts: new Set(),
  });
}

function updateGear(state, accelerating, dt, { gears, reverseSpeed }) {
  const speed = Math.abs(state.speed);
  const gear = state.gear;
  if (state.speed < 0) state.gear = 0;
  else if (gear < gears.length - 1 && speed > gears[gear] * .96) state.gear++;
  else if (gear > 0 && speed < gears[gear - 1] * .75) state.gear--;
  state.shift = gear !== state.gear && state.speed > 0 ? .17 : Math.max(0, state.shift - dt);
  const redline = state.speed < 0 ? reverseSpeed : gears[state.gear];
  const target = Math.max(900, Math.min(6300, 500 + speed / redline * 5600 + (accelerating ? 340 : 0)));
  state.revs = damp(state.revs, target, state.shift ? 16 : 8, dt);
}

export function driveYugo(state, pose, { throttle, steering, handbrake, grip, brakeStrength = 1, profile = defaultDrive }, colliderAt, dt) {
  const { wheelbase, collisionAxle, halfWidth, gears, pullByGear, reverseSpeed } = profile;
  const speed = state.speed;
  const switching = throttle * speed < -.22;
  const sliding = handbrake && Math.abs(speed) > 4;
  const stop = handbrake || switching;
  const target = throttle * (throttle > 0 ? gears.at(-1) : reverseSpeed);
  const brakeForce = switching ? 19 * brakeStrength : sliding && steering ? 7 : 13;
  const driveForce = throttle > 0 ? pullByGear[state.gear] * (state.shift ? .35 : 1) : 5.2;
  const coastingDrag = .72 + Math.abs(speed) * .085;
  const pull = stop ? brakeForce * grip : throttle ? driveForce * grip : coastingDrag;
  state.speed = approach(speed, stop ? 0 : target, pull * dt);

  const steerLimit = .69 / (1 + (Math.abs(state.speed) / 9) ** 1.75);
  state.steer = damp(state.steer, steering * steerLimit, steering ? 14 : 12, dt);
  const yawRate = state.speed * Math.tan(state.steer) / wheelbase * (sliding ? 1.37 : .55 + grip * .45);
  const drift = Math.min(.53, Math.abs(yawRate) * Math.abs(speed) * (sliding ? .055 : .009 / grip));
  const aimVelocity = -Math.sign(yawRate) * drift;
  const priorSlip = state.slip;
  state.slip = damp(state.slip, aimVelocity, sliding ? 6 : 8 * grip, dt);
  let { x, z, heading } = pose;
  for (const collider of state.contacts) {
    if (clearance(collider, x, z, heading, profile) > .3) state.contacts.delete(collider);
  }
  const impulses = Math.hypot(state.kickX, state.kickZ) + Math.abs(state.spin) * collisionAxle;
  const steps = Math.max(1, Math.ceil((Math.abs(state.speed) + impulses) * dt / .18));
  const stepTime = dt / steps;
  const impacts = [];
  state.travel = 0;
  for (let step = 0; step < steps; step++) {
    const turnRate = yawRate + state.spin;
    const nextHeading = heading + turnRate * stepTime;
    const slip = priorSlip + (state.slip - priorSlip) * (step + .5) / steps;
    const direction = (heading + nextHeading) * .5 + slip;
    const vx = Math.sin(direction) * state.speed + state.kickX;
    const vz = Math.cos(direction) * state.speed + state.kickZ;
    const dx = vx * stepTime, dz = vz * stepTime;
    const turn = nextHeading - heading;
    let contact = vehicleContact(colliderAt, x + dx, z + dz, nextHeading, profile);
    if (!contact) {
      x += dx;
      z += dz;
      heading = nextHeading;
      state.travel += state.speed * stepTime;
      continue;
    }
    // Find the last clear pose along the sweep, including the rotation of both bumpers.
    let free = 0, blocked = 1;
    for (let sample = 0; sample < 6; sample++) {
      const fraction = (free + blocked) * .5;
      const hit = vehicleContact(colliderAt, x + dx * fraction, z + dz * fraction, heading + turn * fraction, profile);
      if (hit) {
        blocked = fraction;
        contact = hit;
      } else free = fraction;
    }
    x += dx * free;
    z += dz * free;
    heading += turn * free;
    state.travel += state.speed * stepTime * free;
    const [nx, nz] = resolveImpact(state, contact, x, z, heading, direction, vx, vz, turnRate, impacts, halfWidth);
    const depth = -clearance(contact.collider, x, z, heading, profile);
    if (depth > .003) {
      // Traffic can move into the previous pose between frames.
      const separation = Math.min(.48, depth + .006);
      const px = x + nx * separation, pz = z + nz * separation;
      const overlap = vehicleContact(colliderAt, px, pz, heading, profile);
      if (!overlap || overlap.collider === contact.collider) {
        x = px;
        z = pz;
      }
    }
  }
  const reboundDecay = Math.exp(-dt * 6.5);
  state.kickX *= reboundDecay;
  state.kickZ *= reboundDecay;
  state.spin *= Math.exp(-dt * 7.5);
  state.cameraJolt *= reboundDecay;
  if ((!throttle || stop) && Math.abs(state.speed) < .05) state.speed = 0;
  updateGear(state, !stop && throttle !== 0, dt, profile);
  const acceleration = dt > 0 ? (state.speed - speed) / dt : 0;
  const pitch = Math.max(-.045, Math.min(.085, -acceleration * .0048));
  const roll = Math.max(-.095, Math.min(.095, yawRate * state.speed * .0085));
  state.pitch = damp(state.pitch, pitch + state.collisionPitch, 13, dt);
  state.roll = damp(state.roll, roll + state.collisionRoll, 12, dt);
  state.collisionPitch *= reboundDecay;
  state.collisionRoll *= reboundDecay;
  return { x, z, heading, axle:profile===defaultDrive ? axle : wheelbase/2, brakeLights: stop, impacts };
}
