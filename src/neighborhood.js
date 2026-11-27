import * as THREE from 'three';
import { makePedestrian } from './actors.js';
import { gestureWeight } from './actor-poses.js';
import { angleDelta, damp } from './driving.js';
import { neighborhoodClip, neighborhoodLines } from './neighborhood-lines.js';
import { dressNeighborhood, dressResident, holdPaper, paperProp } from './neighborhood-props.js';
import { academicPark, kinoteka, kolarac, kolaracToPark, radeToCinema } from './neighborhood-sites.js';
import { voiceClipFor } from './player-dialogue.js';
import durations from './voice-durations.json';

const storageKey = 'belgrade-two-seats-v1';
const title = 'Two seats by the aisle';
const chapters = {
  tickets: { person: 'jelena', place: kolarac, objective: 'Find Jelena by the programme board so you can get Rade his cinema tickets.', action: 'Take the tickets', next: 'invite' },
  invite: { person: 'rade', place: academicPark, objective: 'Invite Rade to the cinema. He’s waiting near Dositej’s monument.', action: 'Give Rade the tickets', next: 'reserve', path: kolaracToPark },
  reserve: { person: 'luka', place: kinoteka, objective: 'Tell Luka to save the fourth row. Rade is walking over.', action: 'Reserve the seats', next: 'choice', path: [...radeToCinema, kinoteka.point] },
  choice: { person: 'luka', place: kinoteka, objective: 'Take the spare or leave it for someone who came alone.', action: 'Keep the spare', next: 'together' },
  together: { person: 'rade', place: kinoteka, objective: 'Meet Rade on his way to Kinoteka.', action: 'Join Rade', next: 'kept' },
};
const endings = ['kept', 'passed'];
const names = { jelena: 'Jelena', rade: 'Rade', luka: 'Luka' };

export function createNeighborhood({ scene, ui, people, player, profile, ground, sound, clearStreet, sceneryBlocked }) {
  const cinemaNotice = dressNeighborhood(scene, ground);
  const actors = {
    jelena: resident('jelena', people.walker, kolarac, [[-99, -200.7], [-104.5, -204.8]], 'programmes', 1.06, 12),
    rade: resident('rade', people.rade, academicPark, [[37.1, -192.6]], 'paper', 1.34, 21),
    luka: resident('luka', people.neighbor, kinoteka, [[-156.8, -248.5], [-152.4, -243.8]], 'programmes', 1.16, 10),
  };
  const residents = Object.values(actors);
  const playerTickets = paperProp('tickets', player.pedestrian);
  const hand = new THREE.Vector3();
  const speaker = ui['neighborhood-speaker'];
  const caption = ui['neighborhood-line'];
  const subtitle = ui['neighborhood-subtitle'];
  const phone = ui['phone-neighborhood'];
  let stage = 'tickets';
  try {
    const saved = localStorage.getItem(storageKey);
    if (Object.hasOwn(chapters, saved) || endings.includes(saved)) stage = saved;
  } catch { /* The story still works for this session. */ }
  cinemaNotice(stage);
  let tracked = false;
  let dialogue;
  let opportunity;
  let alternative;
  let changed = false;
  let walkingToCinema = false;
  let reachedCinema = false;
  if (stage !== 'tickets' && stage !== 'invite') {
    const [x, z] = radeToCinema.at(-1);
    actors.rade.pedestrian.position.set(x, ground(x, z), z);
    reachedCinema = true;
  }

  function resident(id, asset, site, route, paper, speed, dwell) {
    const actor = makePedestrian(scene, asset);
    actor.pedestrian.name = names[id];
    dressResident(actor.pedestrian, id);
    const [x, z] = site.point;
    actor.pedestrian.position.set(x, ground(x, z), z);
    actor.pedestrian.visible = false;
    const marker = document.createElement('span');
    marker.className = 'landmark neighborhood-person';
    marker.hidden = true;
    ui.world.append(marker);
    const prop = paperProp(paper, actor.pedestrian);
    const tickets = id === 'luka' ? null : paperProp('tickets', actor.pedestrian);
    return { ...actor, marker, prop, tickets, id, site, route: [site.point, ...route], speed, dwell, index: 0, waiting: 4 };
  }

  function track(value) {
    const next = Boolean(value && chapters[stage]);
    if (tracked === next) return;
    tracked = next;
    changed = true;
    phone.setAttribute('aria-pressed', String(tracked));
  }

  function advance(next) {
    stage = next;
    cinemaNotice(stage);
    changed = true;
    opportunity = undefined;
    alternative = undefined;
    if (endings.includes(next)) {
      track(false);
      phone.querySelector('small').textContent = next === 'kept' ? 'Seat saved' : 'Ticket passed on';
      phone.disabled = true;
    }
    try { localStorage.setItem(storageKey, stage); } catch { /* Keep the current stage. */ }
  }

  function hush() {
    dialogue = undefined;
    subtitle.hidden = true;
    sound.stopSpeech('neighborhood');
  }

  const recording = (key, index, speaker) => voiceClipFor(profile.character, speaker, neighborhoodClip(key, index));
  const cache = key => sound.preloadSpeech(neighborhoodLines[key].map(([speaker], index) => recording(key, index, speaker)));

  function talk(key, actor, time, showTickets = false) {
    hush();
    clearStreet();
    cache(key);
    dialogue = { key, actor, index: 0, next: time, start: time, showTickets };
    advanceDialogue(time);
  }

  function advanceDialogue(time) {
    if (!dialogue || time < dialogue.next) return;
    const { key, index, actor } = dialogue;
    const line = neighborhoodLines[key][index];
    if (!line) {
      hush();
      return;
    }
    const [who, text] = line;
    const clip = recording(key, index, who);
    const voice = who === 'miki' ? player : actor;
    if (who === 'miki') player.pose.emote(key === 'alone' ? 'softened' : 'amused', (durations[clip] ?? 2) + .45, .75);
    speaker.textContent = who === 'miki' ? profile.name : names[who];
    caption.textContent = text;
    subtitle.hidden = false;
    if (durations[clip]) sound.speak(clip, 'neighborhood', voice.pose.mouth, voice.pedestrian.position);
    dialogue.index++;
    dialogue.next = time + Math.max(2, (durations[clip] ?? text.length / 14) + .35);
  }

  function turn(actor, x, z, dt) {
    const body = actor.pedestrian;
    const yaw = Math.atan2(x - body.position.x, z - body.position.z);
    body.rotation.y += damp(0, angleDelta(yaw, body.rotation.y), 13, dt);
  }

  function updateResident(actor, time, dt, position, onFoot) {
    const body = actor.pedestrian;
    const point = body.position;
    const talking = dialogue?.actor === actor;
    const focus = onFoot && Math.hypot(point.x - position.x, point.z - position.z) < 2.65;
    const traveling = actor.id === 'rade' && walkingToCinema;
    const stationary = actor.id === 'rade' && reachedCinema;
    body.visible = Math.hypot(point.x - position.x, point.z - position.z) < 112;
    let speed = 0;
    if (talking || focus) turn(actor, position.x, position.z, dt);
    else if (!stationary) {
      const route = traveling ? radeToCinema : actor.route;
      const [x, z] = route[actor.index];
      const [dx, dz] = [x - point.x, z - point.z];
      const distance = Math.hypot(dx, dz);
      if (actor.waiting > 0) {
        actor.waiting -= dt;
        if (!traveling) turn(actor, ...(actor.site.board ?? [32.5, -183.1]), dt);
      } else if (distance > .055) {
        const step = Math.min(distance, actor.speed * dt);
        const px = point.x + dx / distance * step;
        const pz = point.z + dz / distance * step;
        turn(actor, x, z, dt);
        point.set(px, ground(px, pz), pz);
        speed = actor.speed;
        if (!traveling && distance - step <= .055) actor.waiting = actor.dwell;
      } else if (traveling && actor.index === route.length - 1) {
        walkingToCinema = false;
        reachedCinema = true;
        changed = true;
      } else {
        actor.index = (actor.index + 1) % route.length;
      }
    } else turn(actor, kinoteka.point[0], kinoteka.point[1], dt);
    if (!body.visible) return;
    actor.animate(speed ? 'walk' : 'idle', dt, speed);
    if (actor.id === 'rade') actor.pose.lean(.075);
    const reading = !speed && !talking && !focus && !stationary;
    const gesture = talking ? gestureWeight(time - dialogue.start, 2.2) : 0;
    actor.pose.reach('right', reading ? -.19 : -.27, reading ? 1.23 : 1.02, reading ? .32 : .22, .62 + gesture * .22);
    if (reading) {
      actor.pose.reach('left', .17, 1.20, .33, .65);
      actor.pose.nod(.22 + Math.sin(time * .64) * .04);
    }
    const offering = actor.tickets && talking && dialogue.showTickets && time - dialogue.start < 2.5;
    if (actor.tickets) actor.tickets.visible = Boolean(offering || (actor.id === 'rade' && stationary && !endings.includes(stage)));
    actor.prop.visible = !offering && !traveling && !stationary;
    if (actor.prop.visible) holdPaper(actor.prop, actor, hand, reading);
    if (actor.tickets?.visible) holdPaper(actor.tickets, actor, hand);
  }

  function showPrompts(position, available) {
    opportunity = undefined;
    alternative = undefined;
    if (!available || dialogue) return;
    const candidate = chapters[stage];
    const near = actor => actor.pedestrian.visible && actor.pedestrian.position.distanceTo(position) < 3.15 &&
      visibleFrom(position, actor.pedestrian.position);
    const actor = candidate && actors[candidate.person];
    if (actor && near(actor)) {
      opportunity = { actor, label: candidate.action, mode: 'advance' };
      if (stage === 'choice') alternative = 'Leave the spare';
      return;
    }
    if (!endings.includes(stage)) return;
    const visitor = residents.find(actor => (actor.id !== 'rade' || reachedCinema) && near(actor));
    if (visitor) opportunity = { actor: visitor, label: `Talk to ${names[visitor.id]}`, mode: 'return' };
  }

  function visibleFrom(from, to) {
    const dx = to.x - from.x, dz = to.z - from.z;
    return [.22, .5, .78].every(t => !sceneryBlocked(from.x + dx * t, from.z + dz * t, .11));
  }

  function interact(time, pass = false) {
    if (!opportunity || (pass && !alternative)) return;
    const { actor, mode } = opportunity;
    if (mode === 'return') {
      talk(`${actor.id}-return`, actor, time);
    } else if (stage === 'choice' && !pass) {
      track(true);
      advance('together');
    } else {
      const key = pass ? 'alone' : stage;
      const next = pass ? 'passed' : chapters[stage].next;
      track(true);
      talk(key, actor, time, ['tickets', 'invite', 'together'].includes(key));
      advance(next);
    }
    opportunity = undefined;
    alternative = undefined;
    return {
      position: actor.pedestrian.position,
      result: stage === 'kept' && mode !== 'return' ? 'Seat saved at Kinoteka'
        : stage === 'passed' && mode !== 'return' ? 'Spare ticket left at the box office' : undefined,
    };
  }

  if (endings.includes(stage)) {
    phone.querySelector('small').textContent = stage === 'kept' ? 'Seat saved' : 'Ticket passed on';
    phone.disabled = true;
  } else {
    const first = stage === 'choice' ? 'together' : stage;
    cache(first);
  }

  return {
    get tracked() { return tracked; },
    get speaking() { return Boolean(dialogue); },
    get chapter() { return chapters[stage]; },
    get title() { return title; },
    get action() { return opportunity?.label; },
    get alternative() { return alternative; },
    get goal() {
      const actor = actors[chapters[stage]?.person];
      return actor ? [actor.pedestrian.position.x, actor.pedestrian.position.z] : undefined;
    },
    track, interact, hush,
    consumeChange() {
      const pending = changed;
      changed = false;
      return pending;
    },
    update({ time, dt, position, driving, paused, available }) {
      if (dialogue && (driving || !available || dialogue.actor.pedestrian.position.distanceTo(position) > 14)) hush();
      if (!paused) advanceDialogue(time);
      if (!walkingToCinema && !reachedCinema && stage !== 'tickets' && stage !== 'invite' && dialogue?.key !== 'invite') {
        walkingToCinema = true;
        actors.rade.index = 0;
        actors.rade.waiting = 0;
      }
      for (const actor of residents) updateResident(actor, time, paused ? 0 : dt, position, !driving);
      playerTickets.visible = !driving && stage === 'invite';
      if (playerTickets.visible) {
        if (!paused) player.pose.reach('right', -.26, 1.01, .19, .65);
        holdPaper(playerTickets, player, hand);
      }
      showPrompts(position, !driving && available && !paused);
    },
    project(project, position, driving, focus) {
      const target = focus ? chapters[stage]?.person : null;
      for (const { pedestrian, id, site, marker } of residents) {
        const { x, y, z } = pedestrian.position;
        const distance = Math.hypot(x - position.x, z - position.z);
        if (!pedestrian.visible || distance > (id === target ? 108 : driving ? 23 : 29)) {
          marker.hidden = true;
          continue;
        }
        if (id !== target && !visibleFrom(position, pedestrian.position)) {
          marker.hidden = true;
          continue;
        }
        const place = id === 'rade' && reachedCinema ? kinoteka.name : site.name;
        const label = opportunity?.actor.id === id ? `E · ${opportunity.label}`
          : id === target ? `${names[id]} · ${Math.max(1, Math.round(distance))} m` : `${names[id]} · ${place}`;
        if (marker.textContent !== label) marker.textContent = label;
        marker.classList.toggle('is-target', id === target);
        project(marker, x, y + 2.06, z);
      }
    },
  };
}
