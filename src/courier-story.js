import * as THREE from 'three';
import { gestureWeight } from './actor-poses.js';
import { makePedestrian } from './actors.js';
import { courierClip, courierScenes } from './courier-lines.js';
import { playerLineFor, voiceClipFor } from './player-dialogue.js';
import { parkWalk, stops } from './route.js';
import durations from './voice-durations.json';

const names = { vera: 'Vera', zika: 'Žika' };
const parkGate = parkWalk[0].path.at(-1);
const handoff = stops.at(-1).path.at(-1);
const finalLeg = stops.length - 1;
const printKey = 'belgrade-dorcol-1998';
const photoUrl = `${import.meta.env.BASE_URL}textures/story/dorcol-1998.webp`;
const within = (player, actor, range) => Math.hypot(player.x - actor.position.x, player.z - actor.position.z) < range;

export function grayHair(body) {
  body.traverse(mesh => {
    const hairCards = mesh.material?.name === 'm013_opacity';
    if (!hairCards && mesh.material?.name !== 'm013_head') return;
    const material = mesh.material.clone();
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float hairLuminance = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
        float hairCoverage = ${hairCards ? '1.0' : '(1.0 - smoothstep(.28, .45, vMapUv.y)) * (1.0 - smoothstep(.06, .19, hairLuminance))'};
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.065 + hairLuminance * 1.25), hairCoverage * .85);
      `);
    };
    material.customProgramCacheKey = () => hairCards ? 'zika-hair-cards' : 'zika-temples';
    mesh.material = material;
  });
}

function pieceOfMail(scene, print = false) {
  const paper = new THREE.MeshStandardMaterial({ color: '#ded0b4', roughness: .9 });
  const width = print ? .15 : .19;
  const height = print ? .10 : .118;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, .004), paper);
  mesh.name = print ? 'Spare photograph' : 'Photo envelope';
  mesh.visible = false;
  if (print) {
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(width - .013, height - .013),
      new THREE.MeshStandardMaterial({ color: '#ebe0cc', roughness: .8 }));
    surface.position.z = .0025;
    mesh.add(surface);
    new THREE.TextureLoader().load(photoUrl, texture => {
      texture.colorSpace = THREE.SRGBColorSpace;
      surface.material.map = texture;
      surface.material.needsUpdate = true;
    });
  } else {
    const seam = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-.092, .055, .0025), new THREE.Vector3(0, -.017, .0025), new THREE.Vector3(.092, .055, .0025),
    ]), new THREE.LineBasicMaterial({ color: '#8b785d' }));
    mesh.add(seam);
  }
  scene.add(mesh);
  return mesh;
}

export function createCourierStory({ scene, people, pedestrian, pose, profile, walkGround, sound, silenceStreet, ui }) {
  const voice = ui['courier-subtitle'];
  const dialog = ui['courier-photo'];
  const note = ui['courier-photo-note'];
  const image = ui['courier-photo-image'];
  const open = ui['courier-open-photo'];
  const flip = ui['courier-flip-photo'];
  const prompt = ui['courier-action'];
  const hint = ui['courier-hint'];
  const envelope = pieceOfMail(scene);
  const print = pieceOfMail(scene, true);
  const preload = new Set();
  const hand = new THREE.Vector3();
  const player = { pedestrian, pose };
  const actors = {
    vera: place(people.commuter, [parkGate[0] + 1.15, parkGate[1] + 1.1], 'Vera'),
    zika: place(people.local, [handoff[0] - 1.2, handoff[1] + 1.1], 'Žika'),
  };
  grayHair(actors.zika.pedestrian);
  const townspeople = Object.values(actors);
  let exchange;
  let transfer;
  let choice;
  let callStarted = false;
  let gotPrint = false;
  let stayed = false;
  let savedPrint = false;
  try { savedPrint = localStorage.getItem(printKey) === '1'; } catch { /* Print is available for this session. */ }

  function place(asset, [x, z], name) {
    const actor = makePedestrian(scene, asset);
    actor.pedestrian.name = name;
    actor.pedestrian.position.set(x, walkGround(x, z), z);
    actor.pedestrian.visible = false;
    const marker = document.createElement('span');
    marker.className = 'landmark courier-person';
    marker.textContent = name;
    marker.hidden = true;
    ui.world.append(marker);
    return { ...actor, marker };
  }

  const recording = (key, index, speaker) => voiceClipFor(profile.character, speaker, courierClip(key, index));

  function cache(key) {
    if (preload.has(key)) return;
    preload.add(key);
    sound.preloadSpeech(courierScenes[key].map(([speaker], index) => recording(key, index, speaker)));
  }
  cache('call');

  function finish() {
    exchange = undefined;
    voice.hidden = true;
    sound.stopSpeech('courier');
  }

  function speak(key, time, actor, delay = 0) {
    cache(key);
    finish();
    silenceStreet();
    exchange = { key, actor, index: 0, next: time + delay };
  }

  function advance(time) {
    if (!exchange || time < exchange.next) return;
    const { key, index, actor } = exchange;
    const line = courierScenes[key][index];
    if (!line) {
      finish();
      return;
    }
    const [speaker, script] = line;
    const text = playerLineFor(profile.character, courierClip(key, index), script);
    const clip = recording(key, index, speaker);
    const mouth = speaker === 'miki' ? pose.mouth : actor?.pose.mouth;
    const position = speaker === 'miki' ? pedestrian.position : actor?.pedestrian.position;
    const seconds = durations[clip] ?? text.length / 15;
    if (key === 'stay' || key === 'handoff') pose.emote(key === 'stay' ? 'worried' : 'softened', seconds + .5, .78);
    else if (speaker === 'miki') pose.emote('skeptical', seconds + .4, .85);
    ui['courier-speaker'].textContent = key === 'call' && speaker === 'vera' ? 'Vera · voice message' :
      speaker === 'miki' ? profile.name : names[speaker];
    ui['courier-line'].textContent = text;
    voice.hidden = false;
    if (durations[clip]) sound.speak(clip, 'courier', mouth, position);
    exchange.index++;
    exchange.next = time + Math.max(1.6, seconds + (key === 'stay' ? .67 : .38));
  }

  function showBack(back) {
    note.hidden = !back;
    image.hidden = back;
    flip.setAttribute('aria-pressed', String(back));
    flip.textContent = back ? 'See front' : 'Turn over';
  }

  open.addEventListener('click', () => {
    if (!savedPrint || exchange || dialog.open) return;
    if (!image.src) image.src = photoUrl;
    showBack(false);
    dialog.showModal();
  });
  flip.addEventListener('click', () => showBack(note.hidden));
  ui['courier-close-photo'].addEventListener('click', () => dialog.close());

  function hold(mesh, actor) {
    actor.pose.hand.getWorldPosition(hand);
    mesh.position.copy(hand);
    mesh.position.y += .018;
    mesh.rotation.set(-.32, actor.pedestrian.rotation.y, -.14, 'YXZ');
    mesh.visible = true;
  }

  function pass(mesh, giver, receiver, elapsed) {
    hold(mesh, giver);
    receiver.pose.hand.getWorldPosition(hand);
    hand.y += .018;
    const progress = THREE.MathUtils.smoothstep(elapsed, .48, .92);
    mesh.position.lerp(hand, progress);
    mesh.rotation.y += Math.PI * progress;
  }

  function savePrint() {
    gotPrint=savedPrint=true;
    try { localStorage.setItem(printKey, '1'); } catch { /* Keep the print for this session. */ }
  }

  return {
    get speaking() { return Boolean(exchange); },
    get quiet() { return exchange?.key === 'stay'; },
    get photoOpen() { return dialog.open; },
    get action() { return choice?.label; },
    get hasStayed() { return stayed; },
    savePrint,
    canDeliver(player) { return within(player, actors.zika.pedestrian, 3); },
    handoff(time) {
      transfer = { actor: actors.zika, start: time, taking: false };
      speak('handoff', time, actors.zika, .88);
      return actors.zika.pedestrian.position;
    },
    interact(time) {
      if (!choice) return;
      const { key, actor } = choice;
      choice = undefined;
      if (key === 'print') {
        savePrint();
        transfer = { actor, start: time, taking: true };
      } else stayed = true;
      speak(key, time, actor, key === 'stay' ? .65 : .44);
      return { position: actor.pedestrian.position, cameraOffset: key === 'stay' ? -.52 : .52 };
    },
    reset() {
      finish();
      transfer = choice = undefined;
      callStarted = gotPrint = stayed = false;
    },
    update({ time, dt, active, step, driving, player: position, speed, footSpeed, paused, showPhoto }) {
      const { vera, zika } = actors;
      vera.pedestrian.visible = active && step > 0;
      zika.pedestrian.visible = active && step >= finalLeg;

      if (active && step === 0 && driving && !callStarted && Math.abs(speed) > 1.3) {
        callStarted = true;
        speak('call', time);
      }
      if (active && step > 0) cache('print');
      if (active && step >= finalLeg) {
        cache('handoff');
        cache('stay');
      }
      if (exchange && (!active || (exchange.actor && (driving || !within(position, exchange.actor.pedestrian, 9))))) finish();
      if (!paused) advance(time);

      const nearPark = vera.pedestrian.visible && within(position, vera.pedestrian, 85);
      choice = undefined;
      if (!driving && !paused && !exchange?.actor) {
        if (nearPark && !gotPrint && within(position, vera.pedestrian, 2.8)) choice = { key: 'print', actor: vera, label: 'Take the second print' };
        else if (zika.pedestrian.visible && step > finalLeg && !stayed && within(position, zika.pedestrian, 3)) {
          choice = { key: 'stay', actor: zika, label: 'Stay a minute' };
        }
      }
      hint.hidden = !nearPark || Boolean(choice) || gotPrint || step >= finalLeg;
      prompt.hidden = !choice;
      if (choice && prompt.textContent !== choice.label) prompt.textContent = choice.label;
      open.hidden = !showPhoto || !savedPrint || Boolean(exchange?.actor);

      for (const actor of townspeople) {
        const body = actor.pedestrian;
        if (!body.visible || !within(position, body, 65)) continue;
        actor.animate('idle', dt);
        if (actor === zika) actor.pose.lean(.08);
        const angle = Math.atan2(position.x - body.position.x, position.z - body.position.z);
        const delta = angle - body.rotation.y;
        body.rotation.y += Math.atan2(Math.sin(delta), Math.cos(delta)) * (1 - Math.exp(-4 * dt));
      }

      envelope.visible = print.visible = false;
      if (!active || driving) {
        transfer = undefined;
        return;
      }
      const elapsed = transfer ? time - transfer.start : Infinity;
      if (elapsed >= 1.72) transfer = undefined;
      if (transfer && footSpeed < .3) {
        const weight = gestureWeight(elapsed, 1.72);
        pose.reach('right', -.11, 1.12, .53, weight);
        transfer.actor.pose.reach('right', -.11, 1.12, .51, weight);
        if (transfer.taking) pass(print, vera, player, elapsed);
        else if (elapsed < .92) pass(envelope, player, zika, elapsed);
      }
      if (envelope.visible) return;
      if (step === finalLeg) hold(envelope, player);
      else if (step > finalLeg && within(position, zika.pedestrian, 25)) {
        if (!transfer) zika.pose.reach('right', -.21, 1.08, .30, .65);
        if (exchange?.key === 'handoff') zika.pose.nod(.14);
        hold(print, zika);
      }
    },
    project(project, player) {
      for (const actor of townspeople) {
        const body = actor.pedestrian;
        if (body.visible && within(player, body, body === actors.vera.pedestrian ? 48 : 25)) {
          const { x, y, z } = body.position;
          project(actor.marker, x, y + 1.96, z);
        } else actor.marker.hidden = true;
      }
    },
  };
}
