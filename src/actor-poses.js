import * as THREE from 'three';

const { clamp, smoothstep } = THREE.MathUtils;

export function gestureWeight(elapsed, duration) {
  return smoothstep(elapsed, 0, .24) * (1 - smoothstep(elapsed, duration - .3, duration));
}

export function actorPose(pedestrian, face, body, rig) {
  const bone = name => pedestrian.getObjectByName(`Bip01_${name}`);
  const arms = {
    left: [bone('L_UpperArm'), bone('L_Forearm'), bone('L_Hand')],
    right: [bone('R_UpperArm'), bone('R_Forearm'), bone('R_Hand')],
  };
  const legs = {
    left: [bone('L_Thigh'), bone('L_Calf'), bone('L_Foot')],
    right: [bone('R_Thigh'), bone('R_Calf'), bone('R_Foot')],
  };
  const fingertips = { left: bone('L_Finger2'), right: bone('R_Finger2') };
  const toes = { left: bone('L_Toe0'), right: bone('R_Toe0') };
  const spine = bone('Spine1');
  const head = bone('Head');
  const jaw = bone('MJaw');
  const rightFingers = bone('R_Finger1');
  const start = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const wrist = new THREE.Vector3();
  const target = new THREE.Vector3();
  const direction = new THREE.Vector3();
  const bend = new THREE.Vector3();
  const desiredElbow = new THREE.Vector3();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const parentRotation = new THREE.Quaternion();
  const rotation = new THREE.Quaternion();
  const neutral = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  const bodyRest = new THREE.Vector3();
  let shifted = false;
  let tipped = false;
  const animatedBones = [spine, head, jaw, ...arms.left, ...arms.right, ...legs.left, ...legs.right].filter(Boolean);
  const rest = new Map(animatedBones.map(joint => [joint, joint.quaternion.clone()]));
  const changed = new Set();

  function rotateWorld(joint, delta) {
    if (!changed.has(joint)) {
      rest.get(joint).copy(joint.quaternion);
      changed.add(joint);
    }
    joint.parent.getWorldQuaternion(parentRotation).invert();
    rotation.copy(delta).premultiply(parentRotation).multiply(parentRotation.invert());
    joint.quaternion.premultiply(rotation);
  }

  function aim(joint, current, desired, pivot) {
    from.copy(current).sub(pivot).normalize();
    to.copy(desired).sub(pivot).normalize();
    rotateWorld(joint, rotation.setFromUnitVectors(from, to));
  }

  function reachLimb([first, second, end], x, y, z, weight, bendX, bendY, bendZ) {
    first.getWorldPosition(start);
    second.getWorldPosition(elbow);
    end.getWorldPosition(wrist);
    const upper = start.distanceTo(elbow);
    const lower = elbow.distanceTo(wrist);
    target.set(x, y, z);
    pedestrian.localToWorld(target).lerp(wrist, 1 - weight);
    direction.copy(target).sub(start);
    const distance = clamp(direction.length(), Math.abs(upper - lower) + .005, upper + lower - .005);
    direction.normalize();
    const forward = (upper * upper - lower * lower + distance * distance) / (2 * distance);
    const offset = Math.sqrt(Math.max(0, upper * upper - forward * forward));
    bend.set(bendX, bendY, bendZ).applyQuaternion(pedestrian.quaternion);
    bend.addScaledVector(direction, -bend.dot(direction)).normalize();
    desiredElbow.copy(start).addScaledVector(direction, forward).addScaledVector(bend, offset);
    aim(first, elbow, desiredElbow, start);
    second.getWorldPosition(elbow);
    end.getWorldPosition(wrist);
    aim(second, wrist, target, elbow);
  }

  function aimEnd(joint, tip, x, y, z) {
    joint.getWorldPosition(wrist);
    tip.getWorldPosition(start);
    target.set(x, y, z).applyQuaternion(pedestrian.quaternion).add(wrist);
    aim(joint, start, target, wrist);
  }

  return {
    reset() {
      for (const joint of changed) joint.quaternion.copy(rest.get(joint));
      changed.clear();
      if (shifted) body.position.copy(bodyRest);
      shifted = false;
      if (tipped) {
        rig.quaternion.identity();
        rig.position.y = 0;
        tipped = false;
      }
    },
    fall(x, z, lift) {
      tipped = true;
      rig.position.y = lift;
      const angle = Math.hypot(x, z);
      const heading = pedestrian.rotation.y;
      axis.set(z * Math.cos(heading) + x * Math.sin(heading), 0,
        z * Math.sin(heading) - x * Math.cos(heading)).normalize();
      if (angle) rig.quaternion.setFromAxisAngle(axis, angle);
    },
    lean(radians) {
      axis.set(1, 0, 0).applyQuaternion(pedestrian.quaternion);
      rotateWorld(spine, rotation.setFromAxisAngle(axis, radians));
    },
    bank(radians) {
      axis.set(0, 0, 1).applyQuaternion(pedestrian.quaternion);
      rotateWorld(spine, rotation.setFromAxisAngle(axis, radians));
    },
    nod(radians) {
      axis.set(1, 0, 0).applyQuaternion(pedestrian.quaternion);
      rotateWorld(head, rotation.setFromAxisAngle(axis, radians));
    },
    tilt(radians) {
      axis.set(0, 0, 1).applyQuaternion(pedestrian.quaternion);
      rotateWorld(head, rotation.setFromAxisAngle(axis, radians));
    },
    look(radians) {
      axis.set(0, 1, 0).applyQuaternion(pedestrian.quaternion);
      rotateWorld(head, rotation.setFromAxisAngle(axis, radians));
    },
    mouth(open) {
      if (face) {
        face.mouth(open);
        return;
      }
      if (!jaw) return;
      if (changed.delete(jaw)) jaw.quaternion.copy(rest.get(jaw));
      if (open < .015) return;
      axis.set(1, 0, 0).applyQuaternion(pedestrian.quaternion);
      rotateWorld(jaw, rotation.setFromAxisAngle(axis, open * .23));
    },
    emote: face?.emote,
    reach(side, x, y, z, weight, outward = 1) {
      // Keep elbows low during reaches and outward when the hands are raised.
      reachLimb(arms[side], x, y, z, weight, (side === 'left' ? 1 : -1) * outward, -.78, -.28);
    },
    grip(side, x, y, z, direction) {
      this.reach(side, x, y, z, 1, .58);
      aimEnd(arms[side][2], fingertips[side], direction.x, direction.y, direction.z);
    },
    placeFoot(side, x, y, z, pitch = 0) {
      reachLimb(legs[side], x, y, z, 1, side === 'left' ? .12 : -.12, 1, .67);
      aimEnd(legs[side][2], toes[side], 0, pitch, 1);
    },
    brace(x, y, z, width, step, weight) {
      if (weight <= 0) return;
      if (!shifted) bodyRest.copy(body.position);
      shifted = true;
      body.position.set(bodyRest.x + x, bodyRest.y + y, bodyRest.z + z);
      reachLimb(legs.left, width, .08, step, weight, .12, 1, .67);
      reachLimb(legs.right, -width, .08, -step, weight, -.12, 1, .67);
    },
    wave(elapsed, duration) {
      const weight = gestureWeight(elapsed, duration);
      this.reach('right', -.42 + Math.sin(elapsed * 19) * .075, 1.51, .22, weight);
      const hand = arms.right[2];
      hand.getWorldPosition(wrist);
      rightFingers.getWorldPosition(from).sub(wrist).normalize();
      to.set(Math.sin(elapsed * 19) * .24, 1, .2).normalize().applyQuaternion(pedestrian.quaternion);
      rotation.setFromUnitVectors(from, to).slerp(neutral, 1 - weight * .76);
      rotateWorld(hand, rotation);
      this.nod(Math.sin(elapsed * 7) * .10 * weight);
    },
    hand: arms.right[2],
  };
}
