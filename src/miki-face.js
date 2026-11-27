import { Matrix3, Quaternion, Vector3 } from 'three';
import { damp } from './driving.js';

const profiles = {
  rest: { browL: .19, browR: -.03, squint: .025, cornerR: .28, purse: .03, tilt: -.015 },
  amused: { browL: .29, squint: .25, cornerL: .52, cornerR: 1.15, spread: .69, cheek: .85, pitch: -.038, tilt: -.082 },
  skeptical: { browL: .87, browR: -.21, pinch: .16, squint: .24, cornerR: .40, purse: .30, glance: -.65, pitch: -.037, tilt: .086 },
  worried: { browL: .46, browR: .38, pinch: .63, squint: .16, cornerL: -.4, cornerR: -.57, purse: .28, pitch: .062 },
  annoyed: { browL: -.52, browR: -.67, pinch: .85, squint: .50, cornerL: -.38, cornerR: -.48, purse: .5, nose: .48, pitch: .059 },
  startled: { browL: .86, browR: .75, squint: -.9, cornerL: -.24, cornerR: -.4, jaw: .37, pitch: -.112 },
  pained: { browL: -.36, browR: -.7, pinch: .85, squint: .96, cornerL: -.62, cornerR: -.84, nose: .77, jaw: .19, pitch: .082, tilt: -.115 },
  softened: { browL: .24, browR: .29, pinch: .31, squint: .18, cornerL: .24, cornerR: .49, cheek: .24, pitch: .047, tilt: .039 },
};
const channels = ['browL', 'browR', 'pinch', 'squint', 'cornerL', 'cornerR', 'spread', 'purse', 'cheek', 'nose', 'jaw', 'glance', 'pitch', 'tilt'];
const blinkIntervals = [3.7, 2.6, 4.9, 3.3, 5.1, 2.9];
const xAxis = new Vector3(1, 0, 0);
const yAxis = new Vector3(0, 1, 0);

export function createMikiFace(pedestrian) {
  // The imported rig measures bone offsets in centimetres. Convert from
  // character-space metres once, keeping the motion aligned as the head turns.
  pedestrian.updateMatrixWorld(true);
  const joint = name => {
    const bone = pedestrian.getObjectByName(`Bip01_${name}`);
    const basis = new Matrix3().setFromMatrix4(bone.parent.matrixWorld).invert();
    return { bone, basis, position: bone.position.clone(), rotation: bone.quaternion.clone() };
  };
  const eyes = ['L', 'R'].map(side => ({
    eye: joint(`${side}Eye`),
    upper: joint(`${side}EyeBlinkTop`),
    lower: joint(`${side}EyeBlinkBottom`),
    inner: joint(`${side}InnerEyebrow`),
    outer: joint(`${side}OuterEyebrow`),
    corner: joint(`${side}MouthCorner`),
    upperLip: joint(`${side}Upperlip`),
    lowerLip: joint(`${side}MouthBottom`),
    cheek: joint(`${side}Cheek`),
  }));
  const brow = joint('MMiddleEyebrow');
  const nose = joint('MNose');
  const jaw = joint('MJaw');
  const upperLip = joint('MUpperLip');
  const lowerLip = joint('MBottomLip');
  const tongue = joint('MTongue');
  const toothpick = pedestrian.getObjectByName('miki-toothpick');
  const toothpickRest = toothpick?.position.clone();
  const toothpickBasis = toothpick && new Matrix3().setFromMatrix4(toothpick.parent.matrixWorld).invert();
  const vector = new Vector3();
  const rotation = new Quaternion();
  const weights = Object.fromEntries(channels.map(channel => [channel, profiles.rest[channel] ?? 0]));
  let expression;
  let spoken = 0;
  let voice = 0;
  let blinkAt = 1.8;
  let blinkCount = 0;
  let time = 0;

  function shift(j, x, y, z) {
    j.bone.position.copy(j.position).add(vector.set(x, y, z).applyMatrix3(j.basis));
  }

  function rotate(j, axis, amount) {
    vector.copy(axis).applyMatrix3(j.basis).normalize();
    j.bone.quaternion.copy(j.rotation).premultiply(rotation.setFromAxisAngle(vector, amount));
  }

  function update(dt, speed = 0) {
    time += dt;
    if (expression && expression.until <= time) expression = undefined;
    const target = profiles[expression?.name ?? 'rest'];
    const strength = expression?.strength ?? 1;
    for (const name of channels) {
      const value = (target[name] ?? 0) * strength;
      weights[name] = damp(weights[name], value, expression ? 13 : 6.5, dt);
    }
    voice = damp(voice, spoken, spoken > voice ? 29 : 16, dt);
    const blinkAge = time - blinkAt;
    const blink = blinkAge < 0 || blinkAge > .16 ? 0
      : blinkAge < .057 ? 1 - (1 - blinkAge / .057) ** 2 : ((.16 - blinkAge) / .103) ** 1.65;
    if (blinkAge > .16) blinkAt += blinkIntervals[blinkCount++ % blinkIntervals.length];
    const idleGlance = Math.sin(time * .83) * .033 + Math.sin(time * .31) * .027;
    const { browL, browR, pinch, squint, cornerL, cornerR, spread, purse, cheek, jaw: jawOpen, glance } = weights;
    const breathing = speed > 3.6 ? .018 + .012 * Math.sin(time * 16) : 0;
    rotate(jaw, xAxis, Math.max(0, voice * .126 + jawOpen * .125 + breathing - purse * .015));
    shift(upperLip, 0, .0018 * voice, .0015 * purse);
    shift(lowerLip, 0, -.0014 * voice, .0012 * purse);
    shift(tongue, 0, -.006 * voice, -.007 * voice);
    shift(brow, 0, (browL + browR) * .0027 - pinch * .0039, pinch * .0015);
    shift(nose, 0, weights.nose * .0028, weights.nose * .0016);
    for (const [i, side] of eyes.entries()) {
      const sign = i === 0 ? 1 : -1;
      const height = i === 0 ? browL : browR;
      const corner = i === 0 ? cornerL : cornerR;
      rotate(side.eye, yAxis, glance * .12 + idleGlance);
      const close = squint * (1 - blink);
      shift(side.upper, 0, -.0101 * blink - .0039 * close, .0017 * blink);
      shift(side.lower, 0, .0033 * blink + .0024 * close + .00135 * cheek, .0010 * blink);
      shift(side.inner, -sign * pinch * .0029, height * .0069 - pinch * .0025, pinch * .0011);
      shift(side.outer, sign * height * .0009, height * .0082, 0);
      shift(side.corner, sign * (.0044 * spread - .0031 * purse + .0019 * voice),
        corner * .0090 - voice * .0012, -.0023 * spread + .0022 * purse);
      shift(side.upperLip, sign * spread * .0015, corner * .00255, purse * .0018);
      shift(side.lowerLip, sign * spread * .001, corner * .0019, purse * .0014);
      shift(side.cheek, sign * cheek * .0018, cheek * .0046 + Math.max(0, corner) * .0018, cheek * .0025);
    }
    if (toothpick) toothpick.position.copy(toothpickRest).add(vector.set(-.0027 * spread + .0019 * purse,
      .0049 * cornerR - .0032 * voice, -.0031 * spread + .0022 * purse).applyMatrix3(toothpickBasis));
  }

  return {
    update,
    posture(pose) {
      pose.nod(weights.pitch);
      pose.tilt(weights.tilt);
    },
    mouth(open) { spoken = open; },
    emote(name, seconds, strength = 1) {
      if (profiles[name]) expression = { name, until: time + seconds, strength };
    },
  };
}
