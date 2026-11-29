import { angleDelta, damp, driveVehicle, resetDriving } from './driving.js';
import { heavyPace, meleeStyle, pushMelee, slideOnFoot, stepMeleePush } from './melee.js';

export const motionStep = 1 / 30;
export const idleInput = [0, 0, 0, 0, 0, 0];
export function replayPendingInputs(pending, ack, simulate) {
  const unacknowledged = pending.filter(({ command }) => command[0] > ack);
  for (const input of unacknowledged) simulate(input);
  return unacknowledged;
}

const driveFields = ['speed', 'steer', 'slip', 'pitch', 'roll', 'gear', 'revs', 'shift', 'kickX', 'kickZ', 'spin',
  'collisionPitch', 'collisionRoll', 'pedal', 'engineLoad', 'directionHold', 'brakeLights', 'cameraJolt'];
export const packDrive = state => driveFields.map(field => +state[field].toFixed(4));

export function makeDriveState(values) {
  const state = {};
  resetDriving(state);
  if (values) driveFields.forEach((field, i) => {
    if (Number.isFinite(values[i])) state[field] = values[i];
  });
  return state;
}

export function simulateDrive(body, state, command, collide, profile, grade = 0, bodyContact) {
  const [, throttle, steering, brake] = command ?? idleInput;
  const next = driveVehicle(state, body,
    { throttle, steering, handbrake: Boolean(brake), inputReceived: Boolean(command), grade, profile }, collide, motionStep, bodyContact);
  Object.assign(body, { x: next.x, z: next.z, heading: angleDelta(next.heading, 0) });
  return next;
}

export function simulateWalk(body, command, collide, stunned = false, guardHeading, strikeHeading, heavy, npcHit) {
  if (npcHit) pushMelee(body, npcHit.heading, meleeStyle('npc', npcHit.kind !== 'quick').force, npcHit.down);
  stepMeleePush(body, motionStep, collide);
  if (stunned || npcHit) {
    body.vx = body.vz = body.speed = 0;
    return;
  }
  const [, , , sprint, dx, dz] = command;
  const pace = strikeHeading !== undefined ? (heavy ? heavyPace : .95) : guardHeading !== undefined ? 1.45 : sprint ? 5.6 : 2.35;
  const response = dx || dz ? pace > 3.5 ? 10 : 17 : 23;
  body.vx = damp(body.vx, dx * pace, response, motionStep);
  body.vz = damp(body.vz, dz * pace, response, motionStep);
  const stepX = body.vx * motionStep, stepZ = body.vz * motionStep;
  const { x, z } = body;
  slideOnFoot(body, stepX, stepZ, collide);
  const deltaX = body.x - x, deltaZ = body.z - z;
  if (!deltaX) body.vx = 0;
  if (!deltaZ) body.vz = 0;
  const paceNow = Math.hypot(deltaX, deltaZ) / motionStep;
  body.speed = paceNow;
  const facing = strikeHeading ?? guardHeading;
  if (facing !== undefined) {
    body.heading = facing;
  } else if (paceNow > .13) {
    body.heading = angleDelta(body.heading + damp(0, angleDelta(Math.atan2(deltaX, deltaZ), body.heading), 18, motionStep), 0);
  }
}
