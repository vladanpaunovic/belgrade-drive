import { vehicleSeparation } from './collision-shapes.js';

const wheelbase = 2.15;
const axle = wheelbase / 2;
const collisionAxle = 0.94;
const halfWidth = 0.81;
const reverseSpeed = 5.5;
const gears = [7.5, 13, 20, 28.5];
const pullByGear = [8.2, 6, 4.2, 3.1];
const impactSurfaces = {
  building: { rebound: .12, drag: .26 },
  tree: { rebound: .20, drag: .49 },
  vehicle: { rebound: .09, drag: .15 },
  transit: { rebound: .07, drag: .23 },
  street: { rebound: .16, drag: .37 },
};
const roadHandling = {
  steeringLock: .69, steeringRate: 14, powerUndersteer: 0, cornerSlip: .009, liftOff: 0,
  lean: 1, suspensionRate: 12, brake: 8.8, redline: 6300, shiftTime: .22,
  torquePeakRpm: 3400, throttleRate: 6, tireGrip: 8.5, engineBrake: .78, aeroDrag: .00065,
};
const defaultDrive = { ...roadHandling, wheelbase, collisionAxle, halfWidth, reverseSpeed, gears, pullByGear,
  reverseGearLimit: reverseSpeed * 1.38, reversePull: 5.7,
  probes: [collisionAxle, -collisionAxle, 0] };

export function driveProfile(wheelbase, width, length, { ratios, reverseRatio, firstGearKph, firstGearPull, ...handling }) {
  const halfWidth = width * .52;
  const collisionAxle = length / 2 - halfWidth;
  // These speeds describe gearing at redline. Top speed emerges from wheel pull and road load.
  const gears = ratios.map(ratio => firstGearKph / 3.6 * ratios[0] / ratio);
  const pullByGear = ratios.map(ratio => firstGearPull * ratio / ratios[0]);
  return { ...roadHandling, wheelbase, collisionAxle, halfWidth, reverseSpeed: 5, gears, pullByGear,
    reverseGearLimit: gears[0] * ratios[0] / reverseRatio, reversePull: firstGearPull * reverseRatio / ratios[0],
    probes: [collisionAxle, -collisionAxle, 0], ...handling };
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

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function staticContact(colliderAt, x, z, heading, { probes, halfWidth }) {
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

function resolveImpact(state, contact, x, z, heading, direction, vx, vz, turnRate, impacts, halfWidth, impulseScale = 1) {
  const { collider, px, pz } = contact;
  const [nx, nz] = contact.nx === undefined ? surfaceNormal(contact, vx, vz, heading) : [contact.nx, contact.nz];
  const [otherX, otherZ] = collider.velocity?.() ?? [0, 0];
  const normalSpeed = vx * nx + vz * nz;
  const torque = (pz - z) * nx - (px - x) * nz;
  const approachSpeed = Math.max(0, otherX * nx + otherZ * nz - (normalSpeed + turnRate * torque));
  const { rebound, drag } = impactSurfaces[collider.kind];

  // Preserve travel along the face, losing more of it in a direct impact.
  const tangentX = vx - normalSpeed * nx, tangentZ = vz - normalSpeed * nz;
  const tangent = Math.hypot(tangentX, tangentZ);
  const retain = tangent > .001 ? Math.max(0, 1 - drag * approachSpeed / tangent) : 0;
  const impulse = approachSpeed * (approachSpeed > .65 ? 1 + rebound : 1) * impulseScale;
  const outgoingX = tangentX * retain + (normalSpeed + impulse) * nx;
  const outgoingZ = tangentZ * retain + (normalSpeed + impulse) * nz;
  const sin = Math.sin(direction), cos = Math.cos(direction);
  const forward = outgoingX * sin + outgoingZ * cos;
  state.speed = Math.sign(forward) === Math.sign(state.speed) ? forward : 0;
  state.kickX = outgoingX - state.speed * sin;
  state.kickZ = outgoingZ - state.speed * cos;

  const radius = contact.nx === undefined ? halfWidth : 0;
  const contactX = px - nx * radius, contactZ = pz - nz * radius;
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

export function impactFromTransit(car, collider, contact) {
  const { heading, x, z, dynamics: state } = car;
  const vx = Math.sin(heading) * state.speed + state.kickX;
  const vz = Math.cos(heading) * state.speed + state.kickZ;
  // The moving transit body supplied the closing velocity. Use a car-sized recoil.
  resolveImpact(state, { ...contact, collider }, x, z, heading, heading, vx, vz, state.spin, [], 0, .42);
}

export function resetDriving(state) {
  Object.assign(state, {
    speed: 0, steer: 0, slip: 0, pitch: 0, roll: 0, travel: 0, lift: 0,
    gear: 0, revs: 900, shift: 0, pedal: 0, engineLoad: 0, directionHold: 0, brakeLights: 0,
    kickX: 0, kickZ: 0, spin: 0,
    collisionPitch: 0, collisionRoll: 0, cameraJolt: 0, contacts: new Set(),
  });
}

function torqueAt(revs, { torquePeakRpm, redline }) {
  return clamp(1 - 1.65 * ((revs - torquePeakRpm) / redline) ** 2, .46, 1);
}

function updateGear(state, forward, roadLoad, grip, dt, profile) {
  const { gears, pullByGear, reverseGearLimit, redline, shiftTime } = profile;
  const speed = Math.abs(state.speed);
  const gear = state.gear;
  const upshiftAt = forward ? .73 + .23 * state.pedal : .99;
  const downshiftAt = .52 + state.pedal * .20;
  state.shift = Math.max(0, state.shift - dt);
  if (state.speed <= .05) {
    state.gear = state.shift = 0;
  } else if (!state.shift) {
    if (gear < gears.length - 1 && speed > gears[gear] * upshiftAt) {
      const nextRevs = redline * speed / gears[gear + 1];
      const nextPull = pullByGear[gear + 1] * torqueAt(nextRevs, profile) * state.pedal * grip;
      if (!forward || nextPull > roadLoad) state.gear++;
    } else if (gear > 0 && speed < gears[gear - 1] * downshiftAt) state.gear--;
    if (gear !== state.gear) state.shift = shiftTime;
  }
  const gearLimit = state.speed < 0 ? reverseGearLimit : gears[state.gear];
  const launch = 900 + state.pedal * 1250 * Math.max(0, 1 - speed / 3.4);
  const target = clamp(Math.max(launch, redline * speed / gearLimit), 900, redline);
  state.revs = damp(state.revs, target, state.shift ? 19 : state.pedal > .15 ? 10 : 6, dt);
}

export function driveVehicle(state, pose, { throttle, steering, handbrake, inputReceived = true, grip = 1, grade = 0, brakeStrength = 1, profile = defaultDrive }, colliderAt, dt, bodyContact) {
  const { wheelbase, collisionAxle, halfWidth, gears, pullByGear, reverseSpeed } = profile;
  const speed = state.speed;
  const direction = Math.sign(throttle);
  // An opposing press stays a brake until the player releases it.
  if (direction * speed < -.05) state.directionHold = direction;
  else if (inputReceived && direction !== state.directionHold) state.directionHold = 0;
  const serviceBrake = state.directionHold !== 0;
  const sliding = handbrake && Math.abs(speed) > 4;
  const braking = handbrake || serviceBrake;
  const demand = braking ? 0 : Math.abs(throttle);
  state.pedal = demand ? damp(state.pedal, demand, profile.throttleRate, dt) : damp(state.pedal, 0, 17, dt);
  const pace = Math.abs(speed);
  const steerLimit = profile.steeringLock / (1 + (pace / 9.5) ** 1.72);
  state.steer = damp(state.steer, steering * steerLimit, steering ? profile.steeringRate : profile.steeringRate * 6 / 7, dt);
  const wheelCurvature = Math.tan(state.steer) / wheelbase;
  const tireDemand = pace ** 2 * Math.abs(wheelCurvature) / (profile.tireGrip * grip);
  const longitudinalGrip = grip / Math.hypot(1, tireDemand * .60);
  const clutch = state.shift ? .12 + .88 * (1 - state.shift / profile.shiftTime) ** 2 : 1;
  const rpm = state.revs / profile.redline;
  const torque = torqueAt(state.revs, profile);
  const driveForce = direction < 0 ? profile.reversePull : pullByGear[state.gear];
  const drag = .18 + profile.aeroDrag * pace ** 2;
  const forwardLimit = gears[state.gear];
  const gearLimit = throttle < 0 ? reverseSpeed : forwardLimit;
  const limiter = clamp((gearLimit - pace) / (gearLimit * (throttle < 0 ? .055 : .03)), 0, 1);
  const coupledSpeed = speed < 0 ? profile.reverseGearLimit : forwardLimit;
  const engineDrag = profile.engineBrake * rpm * (gears[0] / coupledSpeed) ** .6 * clutch;
  // Downhill, the wheels can drive the engine past redline, increasing engine braking.
  const overrunDrag = engineDrag * Math.max(0, speed / forwardLimit - 1) * 12;
  const slopeForce = -9.81 * clamp(grade, -.22, .22);
  if (braking) {
    const force = serviceBrake ? profile.brake * brakeStrength : sliding && steering ? 5.4 : 7.2;
    state.speed = approach(speed, 0, Math.max(0, force * longitudinalGrip + drag - slopeForce * Math.sign(speed)) * dt);
  } else if (demand) {
    const pull = driveForce * state.pedal * clutch * torque * longitudinalGrip * limiter;
    const nextPace = Math.max(0, pace + (pull - drag - overrunDrag + slopeForce * direction) * dt);
    state.speed = direction * (direction < 0 ? Math.min(nextPace, Math.max(pace, reverseSpeed)) : nextPace);
  } else {
    // Static rolling resistance holds a stopped car during keyboard hill starts.
    state.speed = pace < .12 ? 0 : Math.sign(speed) * Math.max(0,
      pace + (slopeForce * Math.sign(speed) - drag - engineDrag - overrunDrag) * dt);
  }
  state.engineLoad = demand ? state.pedal * clutch : clamp(-pace / 13, -1, 0) * clutch;
  state.brakeLights = Number(serviceBrake);
  const push = profile.powerUndersteer * Math.max(0, state.engineLoad) * Math.min(1, pace / 13);
  const lift = !demand && speed > 0 ? profile.liftOff * Math.min(1, pace / 13) : 0;
  const lateralLoad = tireDemand / (1 + .55 * Number(sliding));
  const steeringGrip = (1 - push) / Math.hypot(1, lateralLoad * .74);
  const yawRate = state.speed * wheelCurvature * (sliding ? 1.38 : 1) * steeringGrip;
  const drift = Math.min(.54, pace * Math.abs(yawRate) * (sliding ? .081 : (profile.cornerSlip + lift) / grip));
  const aimVelocity = -Math.sign(yawRate) * drift;
  const priorSlip = state.slip;
  state.slip = damp(state.slip, aimVelocity, sliding ? 6 : 8 * grip, dt);
  let { x, z, heading } = pose;
  const hitAt = (x, z, heading) => staticContact(colliderAt, x, z, heading, profile) ?? bodyContact?.(x, z, heading);
  const gapAt = (collider, x, z, heading) => collider.body && bodyContact
    ? vehicleSeparation({ ...pose, x, z, heading }, collider.body).gap
    : clearance(collider, x, z, heading, profile);
  for (const collider of state.contacts) {
    if (gapAt(collider, x, z, heading) > .3) state.contacts.delete(collider);
  }
  const impulses = Math.hypot(state.kickX, state.kickZ) + Math.abs(state.spin) * collisionAxle;
  const steps = Math.max(1, Math.ceil((Math.abs(state.speed) + impulses + Math.abs(yawRate) * collisionAxle) * dt / .18));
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
    let contact = hitAt(x + dx, z + dz, nextHeading);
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
      const hit = hitAt(x + dx * fraction, z + dz * fraction, heading + turn * fraction);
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
    const depth = -gapAt(contact.collider, x, z, heading);
    if (depth > .003) {
      // Traffic can move into the previous pose between frames.
      const separation = Math.min(.48, depth + .006);
      const px = x + nx * separation, pz = z + nz * separation;
      const overlap = hitAt(px, pz, heading);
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
  if (!demand && Math.abs(state.speed) < .05) state.speed = 0;
  updateGear(state, throttle > 0 && demand > 0, drag - slopeForce, longitudinalGrip, dt, profile);
  const acceleration = dt > 0 ? (state.speed - speed) / dt : 0;
  const pitch = Math.max(-.045, Math.min(.085, -acceleration * .0048 * profile.lean));
  const roll = Math.max(-.095, Math.min(.095, yawRate * state.speed * .0085)) * profile.lean;
  state.pitch = damp(state.pitch, pitch + state.collisionPitch, profile.suspensionRate + 1, dt);
  state.roll = damp(state.roll, roll + state.collisionRoll, profile.suspensionRate, dt);
  state.collisionPitch *= reboundDecay;
  state.collisionRoll *= reboundDecay;
  return { x, z, heading, axle:profile===defaultDrive ? axle : wheelbase/2, brakeLights: braking, impacts };
}
