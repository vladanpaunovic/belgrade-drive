import * as THREE from 'three';
import { makePedestrian } from './actors.js';
import { cafePoint, cafeSeats, cafeTabletop, makeAshtray, makeCigarette, makeCoffeeCup, makeSaucer } from './cafe-props.js';

const { lerp, smoothstep } = THREE.MathUtils;
const drinkGrip = new THREE.Vector3(.36, .13, .92);
const cupToWrist = new THREE.Vector3(-.095, .012, -.054);
const restingGrip = new THREE.Vector3(.08, .28, .96);
const smokingGrip = new THREE.Vector3(-.77, .35, -.46);

function cafeSmoke(scene) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const pen = canvas.getContext('2d');
  const gradient = pen.createRadialGradient(32, 32, 0, 32, 32, 31);
  gradient.addColorStop(0, '#e4e5f0');
  gradient.addColorStop(.39, '#e4e5f088');
  gradient.addColorStop(1, '#e4e5f000');
  pen.fillStyle = gradient;
  pen.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const puffs = Array.from({ length: 24 }, () => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
    sprite.name = 'Cigarette smoke';
    sprite.visible = false;
    scene.add(sprite);
    return { sprite, velocity: new THREE.Vector3(), age: 0 };
  });
  let cursor = 0;
  return {
    emit(point, yaw, exhaled) {
      const puff = puffs[cursor++ % puffs.length];
      puff.age = 0;
      puff.life = exhaled ? 2.05 : 1.6;
      puff.size = exhaled ? .09 : .035;
      puff.density = exhaled ? .21 : .14;
      const along = exhaled ? .26 : .02;
      puff.velocity.set(Math.sin(yaw) * along, exhaled ? .14 : .23, Math.cos(yaw) * along);
      puff.sprite.position.copy(point);
      puff.sprite.scale.setScalar(puff.size);
      puff.sprite.material.opacity = 0;
      puff.sprite.visible = true;
    },
    update(dt, wind) {
      for (const puff of puffs) {
        const { sprite, velocity } = puff;
        if (!sprite.visible) continue;
        puff.age += dt;
        if (puff.age >= puff.life) {
          sprite.visible = false;
          continue;
        }
        const t = puff.age / puff.life;
        sprite.position.addScaledVector(velocity, dt);
        sprite.position.x += (wind.windX * .19 + Math.sin(t * 5) * .042) * dt;
        sprite.position.z += wind.windZ * .19 * dt;
        sprite.scale.setScalar(puff.size + t * (puff.size + .14));
        sprite.material.opacity = puff.density * smoothstep(t, 0, .12) * (1 - t) ** 1.4;
      }
    },
  };
}

function seatPatron(group, table, seatIndex, [asset, speaker], seed, tableSeed, smoker) {
  const actor = makePedestrian(group, asset);
  const { pedestrian, pose } = actor;
  const seat = cafeSeats[seatIndex];
  const seatPoint = cafePoint(table, seat.x, seat.y, seat.z);
  const scale = .90 + seed % 5 * .014;
  const thigh = pedestrian.getObjectByName('Bip01_R_Thigh');
  const jaw = pedestrian.getObjectByName('Bip01_MJaw');
  const thighHeight = thigh.getWorldPosition(new THREE.Vector3()).y;
  const mouth = new THREE.Vector3();
  const hand = new THREE.Vector3();
  pedestrian.name = 'Seated café patron';
  pedestrian.scale.setScalar(scale);
  pedestrian.rotation.y = table.yaw + seat.yaw;
  // The mesh hangs below the hip joint. Set the hip above the seat slats, then pose feet against the pavement.
  pedestrian.position.copy(seatPoint);
  pedestrian.position.y += (.115 - thighHeight) * scale;
  const seatedPosition = pedestrian.position.clone();
  const ankles = (table.y + .105 * scale - pedestrian.position.y) / scale;

  const side = seatIndex === 0 ? 1 : -1;
  const saucer = makeSaucer();
  saucer.position.copy(cafePoint(table, -.025 - side * .119, cafeTabletop, .026 - side * .18));
  group.add(saucer);
  const cup = makeCoffeeCup();
  cup.name = 'Patron’s coffee cup';
  pedestrian.add(cup);
  const cupOnTable = pedestrian.worldToLocal(saucer.position.clone()).add(new THREE.Vector3(0, .009, 0));
  cup.position.copy(cupOnTable);
  cup.rotation.y = Math.PI;
  const cigarette = smoker ? makeCigarette() : null;
  if (cigarette) {
    cigarette.name = 'Lit cigarette';
    pedestrian.add(cigarette);
  }
  const fingers = smoker ? pedestrian.getObjectByName('Bip01_L_Finger2') : undefined;
  const grip = new THREE.Vector3();
  const puffPoint = new THREE.Vector3();
  let lastSmoke = -Infinity;

  function update(time, smoke, paired, detail) {
    // Tablemates share the rhythm of a conversation, with individual delays for coffee and smoking.
    const conversation = (time + tableSeed % 3 + seatIndex * 4.5) % 9;
    const speaking = paired && conversation < 3.8;
    const cycle = (time + seed % 9 * .65 + seatIndex * 6.2) % (21 + seed % 4 * 2.5);
    const sipTime = cycle - 1.3;
    const sip = smoothstep(sipTime, .35, 1.10) * (1 - smoothstep(sipTime, 1.65, 2.40));
    const reaching = smoothstep(sipTime, -.20, .40) * (1 - smoothstep(sipTime, 2.35, 2.88));
    const dragTime = cycle - 9.5;
    const drag = smoker ? smoothstep(dragTime, 0, .8) * (1 - smoothstep(dragTime, 1.68, 2.35)) : 0;
    const exhale = smoker && dragTime > 2.22 && dragTime < 2.95;
    const gesture = speaking ? Math.sin(time * 5.7) * .045 : 0;

    actor.animate('idle', 0);
    pose.placeFoot('left', .14, ankles, .24 + (seed % 3) * .027, -.74);
    pose.placeFoot('right', -.14, ankles, .25 - (seed % 3) * .029, -.74);
    pose.lean(.075 + .026 * Math.sin(time * 1.3 + seed) + sip * .06);
    pose.tilt(.07 * Math.sin(time * .54 + seed));
    pose.look((seatIndex === 0 ? -.12 : .11) + Math.sin(time * .7 + seed) * .16);
    pose.nod(.14 * sip - .075 * drag + (speaking ? .037 * Math.sin(time * 6.2) : 0));
    pose.mouth(speaking && sip < .2 && drag < .3 ? .14 + .1 * Math.sin(time * 15) : exhale ? .18 : 0);

    if (reaching > .001) {
      jaw.getWorldPosition(mouth);
      pedestrian.worldToLocal(mouth);
      const x = lerp(cupOnTable.x, mouth.x + .012, sip) + cupToWrist.x;
      const y = lerp(cupOnTable.y, mouth.y - .036, sip) + cupToWrist.y;
      const z = lerp(cupOnTable.z, mouth.z + .155, sip) + cupToWrist.z;
      pose.grip('right', lerp(-.26, x, reaching), lerp(.88, y, reaching), lerp(.20, z, reaching), drinkGrip);
      pose.hand.getWorldPosition(hand);
      pedestrian.worldToLocal(hand).sub(cupToWrist);
      cup.position.copy(cupOnTable).lerp(hand,
        smoothstep(sipTime, .32, .40) * (1 - smoothstep(sipTime, 2.32, 2.4)));
      cup.rotation.x = -.32 * sip;
    } else {
      pose.reach('right', -.20, .90 + gesture, .24 + gesture, 1);
      cup.position.copy(cupOnTable);
      cup.rotation.x = 0;
    }

    if (!cigarette) {
      pose.reach('left', .21, .87, .27 + gesture, 1);
      return;
    }
    jaw.getWorldPosition(mouth);
    pedestrian.worldToLocal(mouth);
    grip.copy(restingGrip).lerp(smokingGrip, drag).normalize();
    pose.grip('left', lerp(.29, mouth.x + .102, drag), lerp(.96 + gesture, mouth.y - .024, drag),
      lerp(.33, mouth.z + .15, drag), grip);
    fingers.getWorldPosition(hand);
    cigarette.position.copy(pedestrian.worldToLocal(hand));
    cigarette.position.x -= .013;
    cigarette.position.y += .007;
    cigarette.position.z -= .016 * drag;
    cigarette.rotation.set(lerp(-.17, -.07, drag), lerp(.82, .16, drag), 0);
    if (detail && time - lastSmoke > (exhale ? .17 : 1.55)) {
      lastSmoke = time;
      if (exhale) {
        puffPoint.set(mouth.x, mouth.y + .02, mouth.z + .088);
        pedestrian.localToWorld(puffPoint);
      } else {
        cigarette.localToWorld(puffPoint.set(0, 0, .07));
      }
      smoke.emit(puffPoint, pedestrian.rotation.y, exhale);
    }
  }
  return { ...actor, table, speaker, update,
    stand() {
      pedestrian.position.y = table.y;
      cup.visible = false;
      if (cigarette) cigarette.visible = false;
    },
    sit() {
      pedestrian.position.copy(seatedPosition);
      pedestrian.rotation.set(0, table.yaw + seat.yaw, 0);
      cup.visible = true;
      if (cigarette) cigarette.visible = true;
    },
  };
}

export function createCafePatrons(scene, tables, assets) {
  const smoke = cafeSmoke(scene);
  const budget = window.innerWidth < 650 ? 3 : 5;
  const venues = tables.map((table, index) => ({
    table, index, seed: Math.abs(Math.round(table.x * 29 + table.z * 37)),
  })).filter(({ table, seed }) => table.terrace || seed % 4 === 0);
  let active = [];
  let patrons = [];
  let nextSelection = 0;

  function loadVenue(venue) {
    const { table, index, seed } = venue;
    const group = new THREE.Group();
    group.name = 'Café terrace table';
    const seats = table.terrace && seed % 5 !== 0 ? [0, 1] : [seed % 2];
    const smokers = (table.terrace || seed % 3 === 0) && seed % 5 !== 1;
    const seated = seats.map((seatIndex, i) =>
      seatPatron(group, table, seatIndex, assets[(index + i * 2 + seatIndex) % assets.length], seed + i, seed,
        smokers && i === seed % seats.length));
    if (smokers) {
      const ashtray = makeAshtray();
      ashtray.position.copy(cafePoint(table, .195, cafeTabletop, .054));
      group.add(ashtray);
    }
    venue.group = group;
    venue.patrons = seated;
  }

  function select(position) {
    const next = venues.map(venue => {
      const { table } = venue;
      const gap = Math.hypot(position.x - table.x, position.z - table.z);
      const fighting = venue.patrons?.some(patron => patron.fighting);
      return { venue, gap, fighting, priority: fighting ? -Infinity : gap - (venue.group?.parent ? 6 : 0) };
    }).filter(({ gap, fighting }) => fighting || gap < 71).sort((a, b) => a.priority - b.priority)
      .slice(0, budget).map(({ venue }) => venue);
    for (const venue of active) {
      if (!next.includes(venue)) venue.group.removeFromParent();
    }
    for (const venue of next) {
      if (!venue.group) loadVenue(venue);
      if (!venue.group.parent) scene.add(venue.group);
    }
    active = next;
    patrons = active.flatMap(venue => venue.patrons);
  }

  return {
    get patrons() { return patrons; },
    update(time, dt, position, wind) {
      if (time >= nextSelection) {
        select(position);
        nextSelection = time + .55;
      }
      for (const venue of active) {
        const near = Math.hypot(position.x - venue.table.x, position.z - venue.table.z) < 31;
        if (!near && time < venue.nextPose) continue;
        venue.nextPose = time + .12;
        for (const patron of venue.patrons) {
          if (!patron.fighting) patron.update(time, smoke, venue.patrons.some(other => other !== patron && !other.fighting), near);
        }
      }
      smoke.update(dt, wind);
    },
  };
}
