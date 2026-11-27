import * as THREE from 'three';
import { makeCoffeeCup } from './cafe-props.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { gestureWeight } from './actor-poses.js';
import { mikiStoryClip, mikiStoryCoffee } from './miki-story.js';
import { characterClip, characterLines, playerLineFor, voiceClipFor } from './player-dialogue.js';
import sites from './landmark-sites.json';
import durations from './voice-durations.json';
import { trafficLine } from './traffic-people.js';
import { mikiLines, neighborLines, streetClip } from './voice-lines.js';

const actions = {
  horn: ['Horn', 'Horn'],
  coffee: ['Domaća kafa', 'Kafa'],
  greet: ['Greet neighbor', 'Ćao'],
  check: ['Check Yugo', 'Yugo'],
  shrug: ['Shrug', 'Eh'],
  view: ['Take in the view', 'View'],
};

const lookouts = sites.filter(site => mikiLines[`view-${site.id}`]);

function courierBag(pedestrian, character) {
  const bag = new THREE.Group();
  const [canvasColor, trimColor, metalColor] = {
    miki: ['#546048', '#313730', '#6d6659'],
    caci: ['#24262a', '#17191d', '#45484c'],
    student: ['#887655', '#5c4d37', '#8a7755'],
  }[character];
  const canvas = new THREE.MeshStandardMaterial({ color: canvasColor, roughness: .95 });
  const trim = new THREE.MeshStandardMaterial({ color: trimColor, roughness: .9 });
  const hardware = new THREE.MeshStandardMaterial({ color: metalColor, roughness: .5, metalness: .44 });
  function box(material, width, height, depth, x, y, z, rounding) {
    const mesh = new THREE.Mesh(new RoundedBoxGeometry(width, height, depth, 2, rounding), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    bag.add(mesh);
    return mesh;
  }
  box(canvas, .256, .211, .100, .105, 1.067, -.174, .022).rotation.z = -.13;
  box(trim, .239, .082, .019, .099, 1.116, -.224, .008).rotation.z = -.13;
  box(hardware, .041, .019, .009, .102, 1.097, -.235, .004).rotation.z = -.13;

  // Follow the torso from the satchel, over the shoulder, and around the front.
  const points = [
    [.104, 1.14, -.220], [.06, 1.194, -.158], [-.005, 1.28, -.157], [-.06, 1.374, -.152],
    [-.142, 1.463, -.110], [-.156, 1.502, -.066], [-.156, 1.503, .019], [-.142, 1.466, .071],
    [-.135, 1.402, .125], [-.08, 1.343, .178], [-.017, 1.275, .206], [.046, 1.201, .222],
    [.11, 1.13, .220], [.172, 1.104, .188], [.217, 1.095, .133], [.255, 1.089, .043],
    [.237, 1.087, -.047], [.211, 1.091, -.104], [.204, 1.092, -.164],
  ].map(point => new THREE.Vector3(...point));
  const curve = new THREE.CatmullRomCurve3(points);
  const positions = [], indices = [];
  for (let step = 0; step <= 44; step++) {
    const t = step / 44;
    const p = curve.getPoint(t);
    const normal = new THREE.Vector3(p.x * .8, Math.max(0, p.y - 1.438) * 3.5, p.z);
    const across = normal.cross(curve.getTangent(t)).normalize().multiplyScalar(.016);
    positions.push(...p.clone().sub(across), ...p.add(across));
    if (step > 0) {
      const i = step * 2;
      indices.push(i - 2, i, i - 1, i - 1, i, i + 1);
    }
  }
  const ribbon = new THREE.BufferGeometry();
  ribbon.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  ribbon.setIndex(indices);
  ribbon.computeVertexNormals();
  const strap = new THREE.Mesh(ribbon, new THREE.MeshStandardMaterial({
    color: trimColor, roughness: .92, side: THREE.DoubleSide,
  }));
  strap.castShadow = true;
  strap.receiveShadow = true;
  bag.add(strap);
  bag.name = 'Courier bag';
  if (character === 'caci') bag.scale.set(.92, 1, .73);
  if (character === 'student') bag.scale.set(.83, .96, .66);
  pedestrian.add(bag);
  pedestrian.getObjectByName('Bip01_Spine1').attach(bag);
}

export function createStreetCharacter({ pedestrian, pose, car, fleet, sidewalk, cafes, worldBlocked, groundHeight, subtitle, speaker, caption, sound, profile, storyPhase }) {
  courierBag(pedestrian, profile.character);
  const cup = makeCoffeeCup();
  cup.name = 'Coffee cup';
  cup.visible = false;
  pedestrian.add(cup);
  const toothpick = pedestrian.getObjectByName('miki-toothpick');
  const notebook = pedestrian.getObjectByName('Plenum notebook');
  const carPoint = new THREE.Vector3();
  const handPoint = new THREE.Vector3();
  const delivered = new Map();
  const heardStory = new Set();
  const impacts = [];
  let effect;
  let reply;
  let captionUntil = 0;
  let hornAt = -100;
  let lastHornLine = -100;
  let impactUntil = 0;
  let nextAmbientLine = 0;
  let heardLookout;
  const character = characterLines[profile.character];
  const idleAction = { caci: ['Rehearse statement', 'Izjava'], student: ['Check notes', 'Beleške'] }[profile.character];
  const recording = (speaker, kind, index) => speaker === 'miki' && character?.[kind]
    ? characterClip(profile.character, kind)
    : voiceClipFor(profile.character, speaker, streetClip(kind, index, speaker));
  sound.preloadSpeech(['coffee', 'greet', 'check', 'shrug', 'horn'].map(kind => recording('miki', kind, 0)));
  sound.preloadSpeech(Object.entries(mikiLines).filter(([key]) => key.startsWith('impact-'))
    .flatMap(([key, lines]) => lines.map((_, index) => recording('miki', key, index))));

  function say(who, key, time, mouth, origin, channel = 'street', story) {
    const female = who === 'Komšinica' || who === 'Vozačica';
    const voice = who === 'miki' ? 'miki' : female ? 'komsinica' : 'komsija';
    const options = (voice === 'miki' ? mikiLines : neighborLines)[key];
    const counter = `${voice}/${key}`;
    const index = delivered.get(counter) ?? 0;
    delivered.set(counter, index + 1);
    const variation = index % options.length;
    const roleLine = voice === 'miki' && character?.[key];
    const clip = story ? mikiStoryClip('coffee', story) : recording(voice, key, variation);
    const line = roleLine || (story ? mikiStoryCoffee[story] :
      playerLineFor(profile.character, streetClip(key, variation, voice), options[variation]));
    const seconds = durations[clip] ?? Math.max(2.75, line.length / 15);
    speaker.textContent = voice === 'miki' ? profile.name : who;
    caption.textContent = line;
    subtitle.hidden = false;
    captionUntil = time + Math.max(2.75, seconds + .55);
    if (voice === 'miki') {
      const expression = channel === 'impact' || key === 'horn' ? 'annoyed'
        : key.startsWith('dashboard-') || key === 'check' ? 'worried'
        : key === 'shrug' ? 'skeptical'
        : key === 'greet' || key === 'coffee' ? 'amused' : 'softened';
      pose.emote(expression, seconds + .5);
    }
    if (durations[clip]) sound.speak(clip, channel, voice === 'miki' ? pose.mouth : mouth, origin);
    return seconds;
  }

  function visibleFrom(from, to) {
    const dx = to.x - from.x, dz = to.z - from.z;
    return [.25, .5, .75].every(t => !worldBlocked(from.x + dx * t, from.z + dz * t, .06));
  }

  function queueReply(actor, key, time, delay) {
    reply = { actor, person: actor.traffic, key, at: time + delay };
    actor.traffic.nextLine = time + delay + 10;
  }

  function playImpact(time) {
    if (time < impactUntil || !impacts.length) return;
    const { kind, driver } = impacts.shift();
    sound.stopSpeech('street');
    reply = undefined;
    const spoken = say('miki', `impact-${kind}`, time, undefined, undefined, 'impact');
    impactUntil = time + spoken + .1;
    const key = driver && trafficLine(driver.traffic, 'impact', time);
    if (key) queueReply(driver, key, time, captionUntil - time + .12);
  }

  function traffic(actor, event, time) {
    if (!actor) return false;
    const ambient = event === 'blocked' || event === 'close-pass';
    if (reply || time < captionUntil || (ambient && time < nextAmbientLine)) {
      if (event === 'horn') actor.traffic.lastHorn = time;
      return false;
    }
    const key = trafficLine(actor.traffic, event, time);
    if (!key) return true;
    const position = (actor.pedestrian ?? actor.car).position;
    if (!visibleFrom(car.position, position)) return false;
    if (actor.pedestrian && event === 'horn') {
      sidewalk.react(actor, car.position, time, key === 'traffic-angry-horn' ? 'protest' : 'look', 2.2);
    }
    queueReply(actor, key, time, event === 'horn' ? .46 : .17);
    return true;
  }

  function action(driving) {
    if (driving) return { kind: 'horn' };
    const origin = pedestrian.position;
    if (Math.hypot(origin.x - car.position.x, origin.z - car.position.z) < 2.7) {
      carPoint.copy(origin);
      car.worldToLocal(carPoint);
      const side = Math.sign(carPoint.x) || 1;
      const hood = new THREE.Vector3(side * .54, .77, 1.26);
      const gap = Math.hypot(hood.x - carPoint.x, hood.z - carPoint.z);
      if (gap < .94 && carPoint.z > .58) {
        return { kind: 'check', target: car.localToWorld(hood) };
      }
    }
    let nearest;
    let distance = 2.5;
    for (const table of cafes) {
      const gap = Math.hypot(table.x - origin.x, table.z - origin.z);
      if (gap >= distance || !visibleFrom(origin, table)) continue;
      nearest = table;
      distance = gap;
    }
    if (nearest) return { kind: 'coffee', target: nearest };
    const lookout = lookouts.find(site => Math.hypot(origin.x - site.visit[0], origin.z - site.visit[1]) < 8);
    if (!lookout) heardLookout = undefined;
    else if (heardLookout !== lookout) {
      const [x, z] = lookout.point;
      return { kind: 'view', lookout, target: new THREE.Vector3(x, groundHeight(x, z) + lookout.viewHeight, z) };
    }
    const neighbor = sidewalk.nearby(origin, 3.7, visibleFrom);
    if (neighbor) return { kind: 'greet', neighbor, target: neighbor.pedestrian.position };
    return { kind: 'shrug' };
  }

  return {
    label(driving) {
      const choice = effect?.kind ?? action(driving).kind;
      return (choice === 'shrug' && idleAction) || actions[choice];
    },
    traffic,
    trigger(driving, time, dialogue = true) {
      if (effect || (!driving && !dialogue)) return;
      const { kind, neighbor, target, lookout } = action(driving);
      if (kind === 'horn') {
        if (time - hornAt < .8) return;
        hornAt = time;
        sound.horn();
        if (!dialogue) return;
        const listener = fleet.nearbyDriver(car.position, 17, visibleFrom) ??
          sidewalk.nearby(car.position, 10, visibleFrom);
        traffic(listener, 'horn', time);
        if (reply) return;
        if (time - lastHornLine < 8 || time < captionUntil) return;
        lastHornLine = time;
        say('miki', 'horn', time);
        return;
      }

      reply = undefined;
      if (lookout) heardLookout = lookout;
      const chapter = kind === 'coffee' && !character ? storyPhase() : undefined;
      const story = chapter && !heardStory.has(chapter) ? chapter : undefined;
      if (story) heardStory.add(story);
      const spoken = say('miki', lookout ? `view-${lookout.id}` : kind, time, undefined, undefined, 'street', story);
      const duration = kind === 'coffee' ? spoken + 1.72 : { greet: 1.6, check: 1.8, shrug: 1.28, view: 1.4 }[kind];
      effect = { kind, from: time, duration, spoken, target: target && new THREE.Vector3(target.x, target.y, target.z), taps: 0 };
      if (notebook) notebook.visible = kind === 'shrug';
      if (kind === 'check') sound.unlock();
      if (neighbor) {
        const key = trafficLine(neighbor.traffic, 'greet', time);
        sidewalk.react(neighbor, pedestrian.position, time, key ? 'greet' : 'look', key ? spoken + 2.7 : 1);
        if (key) queueReply(neighbor, key, time, spoken + .21);
      }
      if (lookout) return target;
    },
    impact(kind, time, driver) {
      impacts.push({ kind: kind === 'transit' ? 'vehicle' : kind, driver });
      playImpact(time);
    },
    dashboard(lamp, time) {
      if (time < captionUntil || reply) return;
      say('miki', `dashboard-${lamp}`, time);
    },
    update(time, listener) {
      playImpact(time);
      if (reply && time >= reply.at) {
        const { actor, key, person } = reply;
        reply = undefined;
        const body = actor.pedestrian ?? actor.car;
        if (actor.traffic === person && body.visible && body.position.distanceTo(listener) < 21 &&
            visibleFrom(listener, body.position)) {
          const spoken = say(actor.speaker, key, time, actor.pose?.mouth, body.position);
          nextAmbientLine = time + spoken + 3.8;
        }
      }
      if (time >= captionUntil) subtitle.hidden = true;
    },
    cancel() {
      effect = undefined;
      reply = undefined;
      impacts.length = 0;
      impactUntil = 0;
      sound.stopSpeech('street');
      sound.stopSpeech('impact');
      captionUntil = 0;
      cup.visible = false;
      if (notebook) notebook.visible = false;
      if (toothpick) toothpick.visible = true;
      subtitle.hidden = true;
    },
    move(time, dt, moving) {
      if (!effect) return false;
      const elapsed = time - effect.from;
      if (moving || elapsed >= effect.duration) {
        cup.visible = false;
        if (notebook) notebook.visible = false;
        if (toothpick) toothpick.visible = true;
        effect = undefined;
        return false;
      }
      if (effect.target) {
        const { x, z } = pedestrian.position;
        const delta = Math.atan2(effect.target.x - x, effect.target.z - z) - pedestrian.rotation.y;
        pedestrian.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-13 * dt));
      }
      return true;
    },
    applyPose(time) {
      if (!effect) return;
      const elapsed = time - effect.from;
      const weight = gestureWeight(elapsed, effect.duration);
      if (effect.kind === 'greet') {
        pose.wave(elapsed, effect.duration);
      } else if (effect.kind === 'shrug') {
        if (profile.character === 'student') {
          pose.reach('right', -.14, 1.18, .19, weight);
          pose.reach('left', .16, 1.15, .22, weight);
          pose.nod(.24 * weight);
        } else {
          pose.reach('right', -.43, profile.character === 'caci' ? 1.34 : 1.14, .30, weight);
          pose.reach('left', .43, 1.14, .30, weight);
          pose.nod(-.16 * weight);
        }
      } else if (effect.kind === 'view') {
        pose.nod(-.13 * weight);
      } else if (effect.kind === 'check') {
        pose.lean(.55 * weight);
        pose.nod(.17 * weight);
        carPoint.copy(effect.target);
        pedestrian.worldToLocal(carPoint);
        const stroke = Math.max(Math.exp(-((elapsed - .66) ** 2) / .002), Math.exp(-((elapsed - .88) ** 2) / .002));
        pose.reach('right', carPoint.x - .04, carPoint.y + .19 - stroke * .12, carPoint.z - .065, weight);
        if (effect.taps < 2 && elapsed >= [.66, .88][effect.taps]) {
          effect.taps++;
          sound.knock();
        }
      } else {
        const drinking = elapsed - effect.spoken;
        const sip = THREE.MathUtils.smoothstep(drinking, .11, .62) * (1 - THREE.MathUtils.smoothstep(drinking, .98, 1.48));
        const holding = gestureWeight(drinking, 1.72);
        pose.reach('right', -.24 + .15 * sip, 1.13 + .34 * sip, .25 - .071 * sip, holding);
        pose.nod(.13 * sip);
        pose.hand.getWorldPosition(handPoint);
        cup.position.copy(pedestrian.worldToLocal(handPoint));
        cup.position.x += .014;
        cup.position.y += .015;
        cup.position.z += .053;
        cup.rotation.x = -.27 * sip;
        cup.visible = drinking > .12 && drinking < 1.54;
        if (toothpick) toothpick.visible = !cup.visible;
      }
    },
  };
}
