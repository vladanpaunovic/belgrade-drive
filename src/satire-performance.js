import { gestureWeight } from './actor-poses.js';

const performances = {
  vucicevic(pose, t, weight) {
    const beat = Math.sin(t * 11);
    pose.lean(.14 * weight);
    pose.nod(.12 * beat * weight);
    pose.reach('right', -.24, 1.43 + beat * .08, .40, weight);
    pose.reach('left', .32, 1.19, .31, weight * .72);
  },
  brnabic(pose, t, weight) {
    const count = Math.sin(t * 4.3);
    pose.nod(.085 * count * weight);
    pose.reach('right', -.33 + count * .075, 1.16, .32, weight, .74);
    pose.reach('left', .22, 1.10, .20, weight * .7);
  },
  vucic(pose, t, weight) {
    const emphasis = Math.sin(t * 3.4);
    pose.nod((-.045 + emphasis * .08) * weight);
    pose.lean(.045 * weight);
    pose.reach('right', -.24, 1.44 + emphasis * .055, .32, weight);
  },
  bakarec(pose, t, weight) {
    const sweep = Math.sin(t * 3.8);
    pose.look(sweep * .19 * weight);
    pose.reach('left', .45 + sweep * .07, 1.30, .34, weight);
  },
  jovanov(pose, t, weight) {
    pose.tilt(-.13 * weight);
    pose.lean(.075 * weight);
    pose.reach('right', -.30, 1.28 + Math.sin(t * 7) * .10, .39, weight);
  },
  radeta(pose, t, weight) {
    pose.nod((.12 + Math.sin(t * 3.3) * .042) * weight);
    pose.reach('right', -.20, 1.27, .32, weight);
    pose.reach('left', .19, 1.05, .24, weight * .8);
  },
  seselj(pose, t, weight) {
    const beat = Math.sin(t * 3.7);
    pose.bank(.064 * weight);
    pose.tilt(.092 * weight);
    pose.reach('right', -.47, 1.15 + beat * .09, .24, weight);
    pose.reach('left', .38, 1.08, .21, weight * .63);
  },
};

export function performSatireLine(id, pose, elapsed, duration) {
  if (elapsed >= duration) return;
  performances[id](pose, elapsed, gestureWeight(elapsed, duration));
}
