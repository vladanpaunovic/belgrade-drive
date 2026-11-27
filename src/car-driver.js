import { Quaternion, Vector3 } from 'three';
import { damp } from './driving.js';

const scale = .82;
// Car-local anchors taken from the model. The rig origin is below the seat so its pelvis rests on the cushion.
const yugoSeat = [.329, -.127, -.149];
const shiftGrip = new Vector3(0, -.82, .57);

export function createCarDriver(car, { pedestrian, animate, pose }) {
  const classic = Boolean(car.userData.driverSeat);
  const seat = new Vector3().fromArray(car.userData.driverSeat ?? yugoSeat);
  const gearStick = new Vector3(.014, classic ? .51 : .608, .166);
  const leftPedal = classic ? .26 : .386;
  const rightPedal = classic ? .27 : .394;
  const wheel = car.getObjectByName('steering-wheel');
  const wheelCentre = car.worldToLocal(wheel.getWorldPosition(new Vector3()));
  const wheelRest = wheel.quaternion.clone();
  const wheelTurn = new Quaternion();
  const wheelAxis = wheel.userData.axis ? new Vector3().fromArray(wheel.userData.axis).normalize() :
    new Vector3(0, 0, 1).applyQuaternion(wheelRest);
  const up = new Vector3(0, 1, 0).addScaledVector(wheelAxis, -wheelAxis.y).normalize();
  const bag = pedestrian.getObjectByName('Courier bag');
  const target = new Vector3();
  const radial = new Vector3();
  const grip = new Vector3();
  let wheelAngle = 0;
  let gaze = 0;
  let pedal = 0;
  let shifted = 0;
  let gear = 0;

  function mount(inCar) {
    pedestrian.scale.setScalar(inCar ? scale : 1);
    if (bag) bag.visible = !inCar;
    if (inCar) {
      wheelAngle = gaze = pedal = shifted = gear = 0;
    } else {
      wheel.quaternion.copy(wheelRest);
      pose.reset();
      pedestrian.rotation.set(0, pedestrian.rotation.y, 0);
    }
  }

  function update(dt, state, passenger = false) {
    car.getWorldQuaternion(pedestrian.quaternion);
    pedestrian.position.copy(seat);
    if (passenger) pedestrian.position.x *= -1;
    car.localToWorld(pedestrian.position);
    animate('idle', dt);
    pose.lean(.208);
    if (passenger) {
      pose.placeFoot('left', .14, .46, .55, .08);
      pose.placeFoot('right', -.14, .46, .55, .08);
      pose.reach('left', .21, .70, .38, 1);
      pose.reach('right', -.21, .70, .38, 1);
      return;
    }

    wheelAngle = damp(wheelAngle, -state.steer * 1.80, 16, dt);
    wheel.quaternion.copy(wheelRest).premultiply(wheelTurn.setFromAxisAngle(wheelAxis, wheelAngle));
    gaze = damp(gaze, state.speed < -.3 ? -.45 : state.steer * .27, 6.5, dt);
    pose.look(gaze);
    pose.tilt(gaze * .11);

    if (gear !== state.gear && state.speed > 1) shifted = .56;
    gear = state.gear;
    shifted = Math.max(0, shifted - dt);
    const change = Math.sin(Math.PI * shifted / .56) ** 1.65;
    for (const [side, sign] of [['left', 1], ['right', -1]]) {
      radial.copy(up).multiplyScalar(.052);
      radial.x += sign * .168;
      radial.applyAxisAngle(wheelAxis, wheelAngle);
      target.copy(wheelCentre).addScaledVector(radial, 1.10).addScaledVector(wheelAxis, -.061);
      grip.copy(wheelAxis).addScaledVector(radial, -2.05).normalize();
      if (side === 'right') {
        target.lerp(gearStick, change);
        grip.lerp(shiftGrip, change).normalize();
      }
      target.sub(seat).divideScalar(scale);
      pose.grip(side, target.x, target.y, target.z, grip);
    }

    pedal = damp(pedal, state.brakeLights ? -1 : state.pedal, 10, dt);
    target.set(seat.x + .086, leftPedal, .374).sub(seat).divideScalar(scale);
    pose.placeFoot('left', target.x, target.y, target.z, .11);
    const press = Math.abs(pedal);
    target.set(seat.x - .079 - Math.min(0, pedal) * .061, rightPedal - press * .021, .377 + press * .029).sub(seat).divideScalar(scale);
    pose.placeFoot('right', target.x, target.y, target.z, .18 - press * .10);
  }

  return { mount, update };
}
