import { makePedestrian } from './actors.js';
import { angleDelta, damp } from './driving.js';
import { disputeClip, disputeLines, disputeSpeakers } from './dispute-lines.js';
import { mikiPoliticalReplies, mikiStoryClip } from './miki-story.js';
import { characterClip, characterLines, playerLineFor, voiceClipFor } from './player-dialogue.js';
import durations from './voice-durations.json';

// Clear stretches of mapped pavement with room to pass.
const sites = [
  { point: [165.9, 60.65], axis: [.84, .54], first: 'politics', shortFuse: true },
  { point: [-17.2, -182.1], axis: [.72, .69], first: 'traffic', shortFuse: false },
  { point: [-303.6, -407.4], axis: [.9, .44], first: 'politics', shortFuse: false },
];
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const beatLength = .66;
const reach = 2.15;
const newsInterval = 10 * 60_000;
const newsMaxAge = 3 * 24 * 60 * 60_000;

function chooseTopic(site, headlines, notices, visits) {
  const politics = (visits % 2 === 0) === (site.first === 'politics');
  if (politics) {
    const recent = headlines.filter(item => Date.now() - item.published <= newsMaxAge);
    const ranked = [...recent].sort((a, b) => Number(a.tag === 'politics') - Number(b.tag === 'politics'));
    const item = ranked.length ? ranked[Math.floor(visits / 2) % ranked.length] : undefined;
    return item ? { scene: item.tag, label: 'Politics', sourceLabel: 'RTS', detail: item.title, url: item.url }
      : { scene: 'politics', label: 'Politics' };
  }
  const [x, z] = site.point;
  const closest = [...notices].sort((a, b) => Math.hypot(a.point[0] - x, a.point[1] - z) -
    Math.hypot(b.point[0] - x, b.point[1] - z))[0];
  if (!closest) return { scene: 'parking', label: 'Traffic' };
  const lines = closest.lines.slice(0, 3).join(', ');
  return { scene: 'detour', label: 'Traffic', sourceLabel: 'BG Prevoz',
    detail: [closest.road, lines].filter(Boolean).join(' · '), url: closest.url };
}

export function createStreetDisputes({ scene, people, player, ground, blocked, sound, ui, profile, clearStreet, storyPhase }) {
  const actors = {
    branka: makePedestrian(scene, people.commuter),
    dule: makePedestrian(scene, people.local),
    miki: player,
  };
  const residents = [actors.branka, actors.dule];
  const appearances = new Map();
  const cooldowns = new Map();
  const panel = ui['street-dispute'];
  const controls = ui['dispute-actions'];
  const topic = ui['dispute-topic'];
  const source = ui['dispute-source'];
  const speaker = ui['dispute-speaker'];
  const caption = ui['dispute-line'];
  const reply = ui['dispute-reply'];
  const calm = ui['dispute-calm'];
  let headlines = [];
  let nextNews = 0;
  let active;
  let nearby = false;
  let opponent;
  for (const [i, actor] of residents.entries()) {
    actor.pedestrian.name = i === 0 ? 'Branka' : 'Dule';
    actor.pedestrian.visible = false;
  }
  const recording = (key, index, speaker) => voiceClipFor(profile.character, speaker, disputeClip(key, index));
  sound.preloadSpeech(Object.entries(disputeLines).flatMap(([key, lines]) =>
    lines.map(([speaker], index) => recording(key, index, speaker))));

  function refreshNews() {
    if (Date.now() < nextNews) return;
    nextNews = Date.now() + newsInterval;
    void fetch('/api/politics', { signal: AbortSignal.timeout(8500) }).then(async response => {
      if (!response.ok) throw new Error('Politics feed unavailable');
      const data = await response.json();
      headlines = data.headlines ?? [];
    }).catch(() => { nextNews = Date.now() + 60_000; });
  }

  function unobstructed(from, to) {
    return [.22, .5, .78].every(t => !blocked(from.x + (to.x - from.x) * t, from.z + (to.z - from.z) * t, .14));
  }

  function nearestOpponent(position) {
    return residents.filter(actor => gap(actor.pedestrian.position, position) <= reach &&
      unobstructed(position, actor.pedestrian.position))
      .sort((a, b) => gap(a.pedestrian.position, position) - gap(b.pedestrian.position, position))[0];
  }

  function line(who, text) {
    speaker.hidden = !who;
    speaker.textContent = who === 'miki' ? profile.name : disputeSpeakers[who] ?? '';
    caption.lang = who ? 'sr-Latn' : 'en';
    caption.textContent = text;
  }

  function dialogue(key, time) {
    sound.stopSpeech('dispute');
    active.dialogue = { key, index: 0, next: time };
  }

  function speakNext(time) {
    const current = active.dialogue;
    if (!current || time < current.next) return;
    const entry = disputeLines[current.key][current.index];
    if (!entry) {
      active.dialogue = undefined;
      active.speaking = undefined;
      return;
    }
    const [who, defaultText] = entry;
    const actor = actors[who];
    const chapter = who === 'miki' && current.key === 'heckle' && active.political ? storyPhase() : undefined;
    const roleLine = chapter && characterLines[profile.character]?.politics;
    const text = roleLine || (chapter ? mikiPoliticalReplies[chapter] :
      playerLineFor(profile.character, disputeClip(current.key, current.index), defaultText));
    const clip = roleLine ? characterClip(profile.character, 'politics') :
      chapter ? mikiStoryClip('street', chapter) : recording(current.key, current.index, who);
    current.index++;
    line(who, text);
    if (who === 'miki') player.pose.emote(current.key === 'heckle' ? 'skeptical' : 'softened', (durations[clip] ?? 2) + .35);
    if (current.key === 'escalate') player.pose.emote('startled', .83);
    if (durations[clip]) sound.speak(clip, 'dispute', actor.pose.mouth, actor.pedestrian.position);
    active.speaking = { actor, start: time };
    current.next = time + (durations[clip] ?? Math.max(1.8, text.length / 16)) + .22;
  }

  function start(site, time, notices) {
    const [x, z] = site.point;
    const [dx, dz] = site.axis;
    const marks = [-.73, .73].map(offset => ({ x: x + dx * offset, z: z + dz * offset }));
    if (marks.some(mark => blocked(mark.x, mark.z, .36))) return;
    const position = player.pedestrian.position;
    if (!unobstructed(position, marks[0]) || !unobstructed(position, marks[1])) return;
    const visits = appearances.get(site) ?? 0;
    const subject = chooseTopic(site, headlines, notices, visits);
    active = {
      site, phase: 'verbal', deadline: Infinity, political: subject.label === 'Politics',
      shortFuse: site.shortFuse !== (visits % 3 === 2),
    };
    appearances.set(site, visits + 1);
    clearStreet();
    for (const [i, actor] of residents.entries()) {
      const { x: px, z: pz } = marks[i];
      actor.pedestrian.position.set(px, ground(px, pz), pz);
      actor.pedestrian.rotation.y = Math.atan2(dx, dz) + i * Math.PI;
      actor.pedestrian.visible = true;
    }
    topic.textContent = `${subject.label} · Fictional dialogue`;
    source.hidden = !subject.url;
    if (subject.url) {
      source.href = subject.url;
      source.textContent = `${subject.sourceLabel} · ${subject.detail}`;
    } else source.removeAttribute('href');
    panel.hidden = false;
    dialogue(subject.scene, time);
  }

  function cancel(time) {
    if (!active) return;
    cooldowns.set(active.site, time + 32);
    active = undefined;
    nearby = false;
    opponent = undefined;
    panel.hidden = controls.hidden = true;
    sound.stopSpeech('dispute');
    for (const actor of residents) actor.pedestrian.visible = false;
  }

  function settle(time, playerSpoke) {
    active.phase = 'settle';
    active.deadline = Infinity;
    dialogue(playerSpoke ? 'calm' : 'settle', time);
  }

  function physical(time) {
    active.phase = 'physical';
    active.deadline = time + 5.4;
    active.steps = [
      { at: time + .65, from: actors.dule, to: actors.branka },
      { at: time + 2.15, from: actors.branka, to: actors.dule },
    ];
    dialogue('escalate', time);
  }

  function shove(from, to, time) {
    const origin = from.pedestrian.position;
    const destination = to.pedestrian.position;
    const yaw = Math.atan2(destination.x - origin.x, destination.z - origin.z);
    active.beat = { from, to, start: time, yaw, hit: false, last: new Map() };
    if (from === player || to === player) {
      player.pose.emote(from === player ? 'annoyed' : 'pained', to === player ? 1.25 : .85);
      sound.stopSpeech('dispute');
      active.dialogue = active.speaking = undefined;
      line(null, from === player ? `${profile.name} joins the scuffle.` : `${profile.name} gets shoved back.`);
    } else if (!active.dialogue) line(null, 'The argument turns into a scuffle.');
  }

  function beatFraction(time) {
    return (time - active.beat.start) / beatLength;
  }

  function stagger(actor, time) {
    const beat = active.beat;
    if (beat?.from !== actor && beat?.to !== actor) return;
    const phase = Math.max(0, Math.min(1, beatFraction(time)));
    const contact = .34;
    const push = Math.sin(Math.PI * phase);
    const recoil = phase > contact ? Math.sin(Math.PI * (phase - contact) / (1 - contact)) : 0;
    const attacking = beat.from === actor;
    const person = actor.pedestrian;
    person.rotation.y = beat.yaw + (attacking ? 0 : Math.PI);
    const offset = attacking ? .2 * push : .35 * recoil;
    const previous = beat.last.get(actor) ?? 0;
    const dx = Math.sin(beat.yaw), dz = Math.cos(beat.yaw);
    const x = person.position.x + dx * (offset - previous);
    const z = person.position.z + dz * (offset - previous);
    if (!blocked(x, z, .34)) {
      beat.last.set(actor, offset);
      person.position.set(x, ground(x, z), z);
    }
    if (!beat.hit && phase >= contact) {
      beat.hit = true;
      sound.scuffle();
    }
    actor.pose.lean(attacking ? .23 * push : -.34 * recoil);
    const weight = attacking ? push : recoil * .68;
    actor.pose.reach('right', -.28, 1.28, attacking ? .58 : .22, weight);
    actor.pose.reach('left', .28, 1.24, attacking ? .56 : .20, weight);
  }

  function drawResidents(time, dt) {
    for (const [i, actor] of residents.entries()) {
      const body = actor.pedestrian;
      const talkingToPlayer = ['heckle', 'calm'].includes(active.dialogue?.key);
      const other = talkingToPlayer ? player.pedestrian : residents[1 - i].pedestrian;
      const yaw = Math.atan2(other.position.x - body.position.x, other.position.z - body.position.z);
      body.rotation.y += damp(0, angleDelta(yaw, body.rotation.y), 8, dt);
      actor.animate('idle', dt);
      const elapsed = active.speaking?.actor === actor ? time - active.speaking.start : -1;
      if (elapsed >= 0 && active.phase !== 'physical') {
        const weight = (.58 + .20 * Math.sin(elapsed * 7)) * Math.min(1, elapsed * 5);
        actor.pose.reach('right', -.43, 1.18 + .12 * Math.sin(elapsed * 6), .34, weight);
        actor.pose.nod(.11 * Math.sin(elapsed * 5));
      }
      stagger(actor, time);
    }
  }

  function disperse(time, dt) {
    const [dx, dz] = active.site.axis;
    for (const [i, actor] of residents.entries()) {
      const body = actor.pedestrian;
      const direction = i === 0 ? -1 : 1;
      const yaw = Math.atan2(dx * direction, dz * direction);
      const turn = angleDelta(yaw, body.rotation.y);
      body.rotation.y += damp(0, turn, 10, dt);
      const distance = (Math.abs(turn) < .7 ? 1.45 : .35) * dt;
      const x = body.position.x + dx * direction * distance;
      const z = body.position.z + dz * direction * distance;
      const clear = !blocked(x, z, .35) && gap({ x, z }, player.pedestrian.position) > .55;
      if (clear) body.position.set(x, ground(x, z), z);
      actor.animate(clear ? 'walk' : 'idle', dt, clear ? distance / Math.max(dt, .001) : 0);
    }
    if (time >= active.deadline) cancel(time);
  }

  function animatePlayer(time, dt) {
    if (!active?.beat || (active.beat.from !== player && active.beat.to !== player)) return false;
    player.animate('idle', dt);
    stagger(player, time);
    return true;
  }

  function update(time, dt, available, notices) {
    refreshNews();
    const position = player.pedestrian.position;
    if (!available || (active && gap(position, residents[0].pedestrian.position) > 13)) {
      cancel(time);
      return;
    }
    if (!active) {
      const site = sites.find(site => time >= (cooldowns.get(site) ?? 0) &&
        Math.hypot(position.x - site.point[0], position.z - site.point[1]) < 7.5);
      if (site) start(site, time, notices);
    }
    if (!active) return;
    if (active.phase === 'leaving') {
      disperse(time, dt);
      return;
    }
    nearby = residents.some(actor => gap(position, actor.pedestrian.position) < 5.4 &&
      unobstructed(position, actor.pedestrian.position));
    drawResidents(time, dt);
    if (active.beat && beatFraction(time) >= 1) active.beat = undefined;
    speakNext(time);
    const { phase, deadline, steps } = active;
    if (phase === 'verbal' && !active.dialogue) {
      if (deadline === Infinity) active.deadline = time + (active.heckled ? .75 : 4.5);
      else if (time >= deadline) {
        if (active.heckled || active.shortFuse) physical(time);
        else settle(time, false);
      }
    } else if (phase === 'physical' && !active.beat) {
      if (steps[0] && time >= steps[0].at) {
        const { from, to } = steps.shift();
        if (gap(from.pedestrian.position, to.pedestrian.position) <= reach &&
            unobstructed(from.pedestrian.position, to.pedestrian.position)) shove(from, to, time);
      } else if (time >= deadline) settle(time, false);
    } else if (phase === 'settle' && !active.dialogue) {
      active.phase = 'leaving';
      active.deadline = time + 2.8;
      nearby = false;
      panel.hidden = controls.hidden = true;
      return;
    }
    opponent = active.phase === 'physical' ? nearestOpponent(position) : undefined;
    controls.hidden = !nearby || active.phase === 'settle';
    const physicalPhase = active.phase === 'physical';
    const label = physicalPhase ? (opponent ? 'Shove' : 'Move closer') : 'Heckle';
    const calmLabel = physicalPhase ? 'Back off' : 'Talk them down';
    if (reply.lastElementChild.textContent !== label) reply.lastElementChild.textContent = label;
    if (calm.lastElementChild.textContent !== calmLabel) calm.lastElementChild.textContent = calmLabel;
    reply.disabled = physicalPhase ? !opponent || Boolean(active.beat) || active.joined : Boolean(active.heckled);
    calm.disabled = physicalPhase && Boolean(active.beat) && (active.beat.from === player || active.beat.to === player);
  }

  function act(code, time) {
    if (!active || !nearby || !['verbal', 'physical'].includes(active.phase)) return false;
    const physicalPhase = active.phase === 'physical';
    if (code === 'KeyH') {
      if (calm.disabled) return true;
      settle(time, !physicalPhase);
      return true;
    }
    if (!reply.disabled) {
      if (physicalPhase) {
        const target = nearestOpponent(player.pedestrian.position);
        if (!target) return true;
        active.joined = true;
        active.steps = [{ at: time + 1, from: target, to: player }];
        active.deadline = time + 2.75;
        shove(player, target, time);
      } else {
        active.heckled = true;
        active.deadline = Infinity;
        dialogue('heckle', time);
      }
    }
    return true;
  }

  return {
    update, cancel, act, animatePlayer,
    get action() { return controls.hidden ? undefined : reply.lastElementChild.textContent; },
  };
}
