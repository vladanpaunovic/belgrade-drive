import { angleDelta, damp, driveVehicle, resetDriving } from './driving.js';
import { stepMeleePush } from './melee.js';

export const motionStep = 1 / 30;
export const idleInput = [0, 0, 0, 0, 0, 0];
const driveFields = ['speed', 'steer', 'slip', 'pitch', 'roll', 'gear', 'revs', 'shift', 'kickX', 'kickZ', 'spin',
  'collisionPitch', 'collisionRoll', 'pedal', 'engineLoad', 'directionHold', 'brakeLights'];
export const packDrive = state => driveFields.map(field => +state[field].toFixed(4));

export function makeDriveState(values) {
  const state = {};
  resetDriving(state);
  if (values) driveFields.forEach((field, i) => {
    if (Number.isFinite(values[i])) state[field] = values[i];
  });
  return state;
}

export function simulateDrive(body, state, command, collide, profile, grade = 0) {
  const [, throttle, steering, brake] = command ?? idleInput;
  const next = driveVehicle(state, body,
    { throttle, steering, handbrake: Boolean(brake), inputReceived: Boolean(command), grade, profile }, collide, motionStep);
  Object.assign(body, { x: next.x, z: next.z, heading: angleDelta(next.heading, 0) });
  return next;
}

export function simulateWalk(body, command, collide, stunned = false, guardHeading) {
  stepMeleePush(body, motionStep, collide);
  if (stunned) {
    body.vx = body.vz = body.speed = 0;
    return;
  }
  const [, , , sprint, dx, dz] = command;
  const pace = guardHeading !== undefined ? 1.2 : sprint ? 5.6 : 2.35;
  const response = dx || dz ? sprint ? 10 : 17 : 23;
  body.vx = damp(body.vx, dx * pace, response, motionStep);
  body.vz = damp(body.vz, dz * pace, response, motionStep);
  const stepX = body.vx * motionStep, stepZ = body.vz * motionStep;
  const clear = (x,z) => !collide(x,z,.34);
  const { x, z } = body;
  if (clear(x + stepX, z + stepZ)) {
    body.x += stepX;
    body.z += stepZ;
  } else if (Math.abs(stepX) >= Math.abs(stepZ) && clear(x + stepX, z)) {
    body.x += stepX;
  } else if (clear(x, z + stepZ)) {
    body.z += stepZ;
  } else if (clear(x + stepX, z)) {
    body.x += stepX;
  }
  const deltaX = body.x - x, deltaZ = body.z - z;
  const paceNow = Math.hypot(deltaX, deltaZ) / motionStep;
  body.speed = paceNow;
  if (guardHeading !== undefined) {
    body.heading = guardHeading;
  } else if (paceNow > .13) {
    body.heading = angleDelta(body.heading + damp(0, angleDelta(Math.atan2(deltaX, deltaZ), body.heading), 18, motionStep), 0);
  }
}
