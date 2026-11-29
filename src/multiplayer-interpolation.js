import { angleDelta } from './driving.js';
import { motionStep } from './multiplayer-motion.js';

const tickMs = motionStep * 1000;
export const nearbyPlaybackDelay = 100;
const playbackDelay = { nearby: nearbyPlaybackDelay, passenger: 165, distant: 540 };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const mix = (from, to, fraction) => from + (to - from) * fraction;

export function createSnapshotClock() {
  let offset;
  return {
    observe(tick, receivedAt) {
      const sample = receivedAt - tick * tickMs;
      // A late packet should move the clock slowly, not move every actor at once.
      offset = offset === undefined ? sample : offset + clamp((sample - offset) * .025, -1, 1);
    },
    tickAt(now, tier = 'nearby') {
      return (now - offset - playbackDelay[tier]) / tickMs;
    },
    reset() { offset = undefined; },
  };
}

export function appendMovement(entity, tick, row) {
  let samples = entity.samples ??= [];
  if (samples.length && tick <= samples.at(-1).tick) return;
  const epoch = entity.epochField;
  if (epoch !== undefined && entity.next && entity.next[epoch] !== row[epoch]) {
    samples = entity.samples = [];
    entity.renderTick = undefined;
  }
  entity.next = row;
  samples.push({ tick, row });
  if (samples.length > 24) samples.shift();
}

export function sampleMovement(entity, targetTick, dt) {
  const samples = entity.samples;
  const latest = samples.at(-1).tick;
  let tick = entity.renderTick;
  if (tick === undefined || targetTick - tick > 30) {
    tick = targetTick;
  } else {
    const step = dt / motionStep;
    // Change the playback rate gradually when an entity moves between update tiers.
    const rate = clamp(1 + (targetTick - tick - step) * .12, .5, 1.5);
    tick += step * rate;
  }
  entity.renderTick = tick = Math.min(tick, latest);

  while (samples.length > 2 && samples[1].tick <= tick) samples.shift();
  const [before, after = before] = samples;
  const fraction = after === before ? 0 : clamp((tick - before.tick) / (after.tick - before.tick), 0, 1);
  if (entity.deckField !== undefined) {
    entity.renderDeck = (fraction < .5 ? before : after).row[entity.deckField] ?? undefined;
  }
  const drive = before.row[10] ?? after.row[10];
  if (Array.isArray(drive)) {
    const nextDrive = after.row[10] ?? drive;
    entity.renderDrive = [
      mix(drive[0], nextDrive[0], fraction), fraction < 1 ? drive[1] : nextDrive[1],
      mix(drive[2], nextDrive[2], fraction), mix(drive[3], nextDrive[3], fraction),
    ];
  }
  const [, x, z, heading, speed] = before.row;
  const [, nextX, nextZ, nextHeading, nextSpeed] = after.row;
  const y = before.row[entity.heightField], nextY = after.row[entity.heightField];
  const result = [mix(x, nextX, fraction), mix(z, nextZ, fraction),
    heading + angleDelta(nextHeading, heading) * fraction, mix(speed, nextSpeed, fraction)];
  if (entity.heightField !== undefined) result.push(y === undefined ? nextY : mix(y, nextY ?? y, fraction));
  if (entity.bendField !== undefined) {
    const bend = entity.bendField;
    result.push(mix(before.row[bend] ?? 0, after.row[bend] ?? 0, fraction));
  }
  return result;
}

export function samplePredictedMotion(previous, current, elapsed, bias) {
  const fraction = clamp(elapsed / motionStep, 0, 1);
  return {
    x: mix(previous.x, current.x, fraction) + bias.x,
    z: mix(previous.z, current.z, fraction) + bias.z,
    heading: previous.heading + angleDelta(current.heading, previous.heading) * fraction + bias.heading,
    deck: fraction < .5 ? previous.deck : current.deck,
    ...(current.y === undefined ? {} : { y: mix(previous.y ?? current.y, current.y, fraction) }),
  };
}
