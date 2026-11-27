import * as THREE from 'three';
import { makePedestrian } from './actors.js';
import { loadActor } from './asset-models.js';
import { mikiDebriefs, mikiOpeners, mikiStoryClip, mikiStoryPhase, studentChapter, studentUnlock } from './miki-story.js';
import { characterClip, characterLines, characterSceneClip, studentSceneVariants } from './player-dialogue.js';
import { satireCases } from './satire-cases.js';
import { createSatireSet } from './satire-set.js';
import { performSatireLine } from './satire-performance.js';
import durations from './voice-durations.json';
import { satireClip, wrongCopy } from './voice-lines.js';

const saveKey = 'belgrade-drive.satire';
const compass = ['N','NE','E','SE','S','SW','W','NW'];
const signYaw = heading => Math.PI - heading*Math.PI/4;
const gap = (position, [x,z]) => Math.hypot(position.x-x, position.z-z);
const castScale = { brnabic: .97, vucic: 1.07, seselj: 1.03 };
const episodes = [...satireCases, studentChapter];

function completedCases(key) {
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(data)) return new Set(episodes.filter(episode => data.includes(episode.id)).map(episode => episode.id));
  } catch { /* Use session progress if browser storage is unavailable. */ }
  return new Set();
}

export function createSatireMissions({ scene, pedestrian, pose, profile, student, car, state, ground, sound, blocked, enter, faceConversation, silenceStreet, onLeave, onComplete, payoff, shared, startShared, elements }) {
  const { board, roster, progress, boardStatus, close, open, cover, area, selectedTitle, summary, reference, launch,
    hud, title, speaker, objective, detail, dialogue, action, leave, regular, world } = elements;
  const roleLines = characterLines[profile.character];
  const roleScenes = studentSceneVariants[profile.character];
  const progressKey = roleLines ? `${saveKey}:${profile.character}` : saveKey;
  const done = completedCases(progressKey);
  const assets = new Map();
  const trunkPoint = new THREE.Vector3();
  const actorTag = document.createElement('span');
  actorTag.className = 'landmark satire-label';
  actorTag.hidden = true;
  world.append(actorTag);
  const optionTags = Array.from({ length: 3 }, () => {
    const label = document.createElement('span');
    label.className = 'landmark satire-label';
    label.hidden = true;
    world.append(label);
    return label;
  });
  let run;
  let busy = false;
  let selected = satireCases[0];

  const jobsDone = () => satireCases.filter(episode => done.has(episode.id)).length;
  const phase = () => mikiStoryPhase(jobsDone(), done.has(studentChapter.id));
  const locked = episode => episode === studentChapter && !roleLines && jobsDone() < studentUnlock && !done.has(episode.id);

  function text(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  function renderBoard() {
    progress.textContent = `${episodes.filter(({ id }) => done.has(id)).length} of ${episodes.length} missions complete`;
    for (const { id } of episodes) {
      const button = roster.querySelector(`[data-episode="${id}"]`);
      button.lastElementChild.textContent = done.has(id) ? '✓' : '';
      button.setAttribute('aria-pressed',String(selected.id===id));
    }
    cover.hidden = selected === studentChapter;
    if (!cover.hidden) {
      cover.src = `${import.meta.env.BASE_URL}textures/satire/${selected.id}.webp`;
      cover.alt = `Caricature of ${selected.name}`;
    }
    reference.hidden = !selected.reference;
    if (selected.reference) reference.href = selected.reference;
    area.textContent = selected.area;
    selectedTitle.textContent = selected.title;
    summary.textContent = selected === studentChapter ? selected.summary : `${selected.summary} ${payoff(selected)}`;
    launch.textContent = done.has(selected.id) ? 'Replay mission' : 'Start mission';
    launch.disabled = locked(selected);
    if (launch.disabled) {
      const remaining = studentUnlock - jobsDone();
      boardStatus.textContent = `Meet Milica at Studentski trg after you finish ${remaining} more ${remaining === 1 ? 'mission' : 'missions'} for the first time.`;
    }
  }

  for (const episode of episodes) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'satire-case';
    button.dataset.episode = episode.id;
    const copy = document.createElement('span');
    const name = document.createElement('strong');
    name.textContent = episode.boardName ?? episode.name;
    const heading = document.createElement('b');
    heading.textContent = episode.title;
    copy.append(name, heading);
    const cue = document.createElement('span');
    cue.className = 'satire-play';
    cue.setAttribute('aria-hidden','true');
    button.append(copy, cue);
    button.addEventListener('click', () => {
      selected = episode;
      boardStatus.textContent = '';
      renderBoard();
    });
    roster.append(button);
  }

  function openBoard() {
    for (const id of completedCases(progressKey)) done.add(id);
    boardStatus.textContent = '';
    renderBoard();
    board.showModal();
  }
  open.addEventListener('click',openBoard);
  launch.addEventListener('click',()=>void start(selected));
  close.addEventListener('click', () => board.close());
  board.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  leave.addEventListener('click', () => { clear(); onLeave(); world.focus({ preventScroll: true }); });
  action.addEventListener('click', () => { act(); world.focus({ preventScroll: true }); });

  function assetFor(id) {
    if (!assets.has(id)) assets.set(id, loadActor(`satire/${id}.glb`).catch(error => {
      assets.delete(id);
      throw error;
    }));
    return assets.get(id);
  }

  function footPoint([x,z]) {
    if (!blocked(x,z,.55)) return [x,z];
    for (const radius of [1.5,3,4.5,6,8]) {
      for (let i=0;i<12;i++) {
        const angle=i*Math.PI/6;
        const a=x+radius*Math.cos(angle), b=z+radius*Math.sin(angle);
        if (!blocked(a,b,.55)) return [a,b];
      }
    }
    return [x,z];
  }

  function clear() {
    sound.stopSpeech('satire');
    if (run?.crate) run.set.root.attach(run.crate);
    run?.set.dispose();
    run = undefined;
    hud.hidden = true;
    dialogue.hidden = true;
    regular.hidden = false;
    actorTag.hidden = true;
    for (const label of optionTags) label.hidden = true;
  }

  async function start(episode) {
    if (busy) return;
    if (shared()) {
      if (startShared(episode.id)) board.close();
      else boardStatus.textContent='Wait until you reconnect to start a shared mission.';
      return;
    }
    if (locked(episode)) return;
    busy = true;
    const chapter = phase();
    const stagesWithSpeech = episode.stages.map((stage, index) => {
      const alternate = roleScenes?.[index];
      if (stage.exchange) return (alternate ?? stage.exchange).map(([who, line], lineIndex) => ({
        who, line, clip: alternate ? characterSceneClip(profile.character, index, lineIndex) :
          mikiStoryClip('students', `${index + 1}-${lineIndex + 1}`),
      }));
      const lines = stage.line ? [{ who: episode.id, line: stage.line, clip: satireClip(episode.id, index) }] : [];
      if (index === 0) lines.unshift({
        who: 'miki', line: roleLines?.intro ?? mikiOpeners[chapter],
        clip: roleLines ? characterClip(profile.character, 'intro') : mikiStoryClip('intro', chapter),
      });
      if (index === episode.stages.length - 1) {
        lines.push({
          who: 'miki', line: roleLines?.reply ?? mikiDebriefs[episode.id],
          clip: roleLines ? characterClip(profile.character, 'reply') : mikiStoryClip('reply', episode.id),
        });
      }
      return lines;
    });
    const clips = stagesWithSpeech.flat().map(line => line.clip);
    if (episode.id === 'radeta') clips.push('satire-wrong-copy');
    sound.preloadSpeech(clips);
    boardStatus.textContent = `Heading to ${episode.area}…`;
    close.disabled = launch.disabled = true;
    for (const button of roster.children) button.disabled = true;
    let set;
    try {
      const asset = episode === studentChapter ? student : await assetFor(episode.id);
      await enter(episode);
      clear();
      set = createSatireSet(scene, ground, episode.color);
      const actor = makePedestrian(set.root, asset);
      const at = footPoint(episode.actor);
      const [x,z] = at;
      actor.pedestrian.name = episode.name;
      actor.pedestrian.position.set(x,ground(x,z),z);
      actor.pedestrian.rotation.y = Math.atan2(car.position.x-x,car.position.z-z);
      actor.pedestrian.scale.setScalar(castScale[episode.id] ?? 1);
      const fixture = set.prop(episode.prop, footPoint([x-1.55,z+.85]));
      fixture.group.rotation.y = actor.pedestrian.rotation.y;
      const stages = episode.stages.map((source, index) => {
        const stage = { ...source, lines: stagesWithSpeech[index] };
        const drive = stage.kind === 'drive' || stage.kind === 'stop';
        const point = stage.at ? (drive ? stage.at : footPoint(stage.at)) : at;
        if (stage.kind === 'choice') {
          const options = stage.options.map(option => {
            const location = footPoint(option.at);
            const prop = set.prop('proof', location, option);
            return { ...option, point: location, prop };
          });
          return { ...stage, point: options[0].point, options };
        }
        const kind = stage.kind === 'turn' ? 'sign' : stage.kind === 'drive' ? 'gate' : stage.object;
        const prop = kind ? set.prop(kind, point, stage) : undefined;
        if (stage.kind === 'turn') prop.point.rotation.y = signYaw(stage.initial);
        const drop = stage.to === 'fixture' ? [fixture.group.position.x, fixture.group.position.z] : undefined;
        return { ...stage, point, prop, drop, facingNow: stage.initial };
      });
      run = { episode, set, actor, stages, index: 0, elapsed: 0, stageStart: 0, lineUntil: 0, spoken: 0, lastWindow: -1, exchange: [] };
      actorTag.textContent = episode.name;
      title.textContent = episode.title;
      speaker.textContent = episode.name;
      hud.hidden = false;
      regular.hidden = true;
      board.close();
      world.focus({ preventScroll: true });
      refresh();
    } catch (error) {
      if (run?.set !== set) set?.dispose();
      boardStatus.textContent = error.message || 'Couldn’t start this mission. Try again.';
    } finally {
      busy = false;
      close.disabled = false;
      launch.disabled = locked(episode);
      for (const button of roster.children) button.disabled = false;
    }
  }

  function current() {
    return run?.stages[run.index];
  }

  function target() {
    const stage = current();
    if (!stage) return;
    if (!run.crate) return stage.point;
    if (stage.drop) return stage.drop;
    const point = car.localToWorld(trunkPoint.set(0,0,-2.25));
    return [point.x,point.z];
  }

  function inReach() {
    const stage = current();
    if (!stage || state.driving || stage.kind === 'drive' || stage.kind === 'stop') return;
    const options = stage.options ?? [{ point: target(), label: run.crate ? stage.dropLabel ?? 'Load crate' : stage.label }];
    return options.filter(option => gap(pedestrian.position,option.point)<2.45)
      .sort((a,b) => gap(pedestrian.position,a.point)-gap(pedestrian.position,b.point))[0];
  }

  function say(line, clip, who) {
    const name = who === 'miki' ? profile.name : run.episode.name;
    text(dialogue, who ? `${name} · ${line}` : line);
    dialogue.lang = clip ? 'sr-Latn' : 'en';
    dialogue.hidden = !line;
    const duration = durations[clip];
    const seconds = duration ?? Math.max(2.8, line.length / 15);
    run.lineUntil = run.elapsed + seconds + .45;
    run.spokenLine = Boolean(clip);
    run.performance = clip && who !== 'miki' && run.episode !== studentChapter ? { at: run.elapsed, duration: seconds } : undefined;
    if (who === 'miki') pose.emote(run.episode === studentChapter ? 'softened' : 'skeptical', seconds + .4);
    if (duration) {
      silenceStreet();
      const mouth = who === 'miki' ? pose.mouth : run.actor.pose.mouth;
      const { position } = run.actor.pedestrian;
      const nearby = who !== 'miki' && !state.driving && gap(pedestrian.position, [position.x, position.z]) < 22;
      sound.speak(clip, 'satire', open => mouth(open * .62), nearby ? position : undefined);
    }
  }

  function nextLine() {
    const { line, clip, who } = run.exchange.shift();
    say(line, clip, who);
  }

  function advance() {
    run.index++;
    run.stageStart = run.elapsed;
    if (!current()) {
      const chapterWasLocked = locked(studentChapter);
      record(run.episode.id);
      run.studentChapterUnlocked = chapterWasLocked && !locked(studentChapter);
      if (run.episode !== studentChapter) onComplete(run.episode);
    }
    refresh();
  }

  function record(id) {
    for (const known of completedCases(progressKey)) done.add(known);
    done.add(id);
    try { localStorage.setItem(progressKey, JSON.stringify([...done])); } catch { /* Session progress remains available. */ }
  }

  function windowOpen() {
    return (run.elapsed-run.stageStart)%4.3 >= 2.7;
  }

  function completeStage() {
    const stage = current();
    if (stage.lines?.length) {
      const inConversation = run.elapsed < run.lineUntil && run.spokenLine;
      run.exchange.push(...stage.lines);
      if (!inConversation) nextLine();
    }
    advance();
  }

  function act() {
    if (board.open) return false;
    const near = inReach();
    const stage = current();
    if (!near) {
      if (!run?.crate) return false;
      say(stage.carryHint ?? 'The crate goes in the back of the Yugo.');
      return true;
    }
    if (stage.kind === 'talk') {
      faceConversation(run.actor.pedestrian.position);
      completeStage();
    } else if (stage.kind === 'turn') {
      stage.facingNow=(stage.facingNow+1)%8;
      stage.prop.point.rotation.y=signYaw(stage.facingNow);
      if (stage.facingNow===stage.facing) completeStage();
    } else if (stage.kind === 'choice') {
      if (near.key===stage.key) completeStage();
      else say(wrongCopy, 'satire-wrong-copy');
    } else if (stage.kind === 'timing') {
      const window = Math.floor((run.elapsed-run.stageStart)/4.3);
      if (!windowOpen()) say('The microphone is red. Wait for green.');
      else if (run.lastWindow===window) say('Wait for the next green light.');
      else {
        run.lastWindow=window;
        run.spoken++;
        if (run.spoken===stage.words.length) completeStage();
      }
    } else if (stage.kind === 'carry' && !run.crate) {
      run.crate=stage.prop.group;
      pedestrian.add(run.crate);
      run.crate.position.set(0,1.055,.305);
      run.crate.rotation.set(0,0,0);
    } else {
      if (run.crate) {
        run.set.root.attach(run.crate);
        if (stage.drop) {
          const [x,z] = stage.drop;
          run.crate.position.set(x, ground(x,z) + .95, z);
          run.crate.rotation.set(0,run.actor.pedestrian.rotation.y,0);
        } else run.crate.visible=false;
        run.crate=undefined;
      }
      if (stage.object==='proof') stage.prop.sheets.forEach(sheet => { sheet.visible=false; });
      completeStage();
    }
    refresh();
    return true;
  }

  function refresh() {
    if (!run) return;
    const stage = current();
    text(speaker,run.episode.name+`  ·  ${run.index} / ${run.stages.length}`);
    const prompt = inReach();
    action.hidden=!prompt;
    if (prompt) text(action,`E · ${prompt.label}`);
    const hint = stage
      ? state.driving && stage.kind!=='drive' && stage.kind!=='stop'
        ? 'Park the Yugo and continue on foot.'
        : run.crate ? stage.carryHint ?? 'Take the crate to the back of the Yugo.'
          : stage.hint ?? `Walk up to ${run.episode.name} and talk.`
      : run.studentChapterUnlocked
        ? `${run.episode.outcome} You can now meet Milica in Posle vesti under Missions.`
        : run.episode.outcome;
    text(objective,hint);
    let readout = '';
    if (stage?.kind==='deadline') readout=`${Math.max(0,Math.ceil(stage.seconds-(run.elapsed-run.stageStart)))} s remaining`;
    if (stage?.kind==='turn') readout=`Arrow ${compass[stage.facingNow]} · Target ${compass[stage.facing]}`;
    if (stage?.kind==='timing') {
      const open = windowOpen() && run.lastWindow!==Math.floor((run.elapsed-run.stageStart)/4.3);
      stage.prop.signal(open);
      const recorded = stage.words.slice(0,run.spoken).join(' ');
      readout=`${open ? 'GREEN · Speak now' : 'Wait for green'}${recorded ? ` · “${recorded}…”` : ''}`;
      detail.dataset.ready=String(open);
    } else detail.dataset.ready='false';
    detail.hidden=!readout;
    text(detail,readout);
  }

  function update(dt, paused) {
    if (!run) return;
    if (!paused) run.elapsed+=dt;
    const stage=current();
    if (!paused && stage?.kind==='deadline' && run.elapsed-run.stageStart>=stage.seconds) {
      run.index--;
      current().prop.sheets.forEach(sheet => { sheet.visible=true; });
      say('Edition closed. Pick up a fresh proof and try again.');
    }
    if (!paused && (stage?.kind==='drive'||stage?.kind==='stop') && state.driving &&
        gap(car.position,stage.point) < (stage.kind==='drive' ? 5 : 6) &&
        (stage.kind==='drive'||Math.abs(state.speed)<.65)) {
      completeStage();
    }
    if (!paused && run.elapsed>=run.lineUntil) {
      if (run.exchange.length) nextLine();
      else dialogue.hidden=true;
    }
    const player=state.driving ? car.position : pedestrian.position;
    const actor=run.actor.pedestrian;
    const delta=Math.atan2(player.x-actor.position.x,player.z-actor.position.z)-actor.rotation.y;
    if (gap(player,[actor.position.x,actor.position.z])<16) {
      actor.rotation.y+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-5*dt));
    }
    run.actor.animate('idle',dt);
    if (run.performance && gap(player,[actor.position.x,actor.position.z]) < 22) {
      performSatireLine(run.episode.id, run.actor.pose, run.elapsed-run.performance.at, run.performance.duration);
    }
    refresh();
  }

  return {
    get open() { return board.open; },
    get active() { return Boolean(run); },
    get speaking() { return Boolean(run) && !dialogue.hidden; },
    get chapter() { return phase(); },
    get carrying() { return Boolean(run?.crate); },
    get target() { return target(); },
    get path() { const stage=current(); return stage?.via && [...stage.via,stage.point]; },
    get drivingStage() { return ['drive','stop'].includes(current()?.kind); },
    get interaction() { return inReach()?.label; },
    clear, act, update, record, openBoard,
    poseCarry() {
      if (run?.crate) {
        pose.reach('left',.18,1.16,.43,1);
        pose.reach('right',-.18,1.16,.43,1);
      }
    },
    project(project, x,z) {
      if (!run) return;
      const p=run.actor.pedestrian.position;
      if (gap({x,z},[p.x,p.z])<35) project(actorTag,p.x,p.y+2.05,p.z);
      else actorTag.hidden=true;
      const options=current()?.options;
      optionTags.forEach((element,i) => {
        const option=options?.[i];
        if (!option||gap({x,z},option.point)>22) { element.hidden=true; return; }
        const [a,b]=option.point;
        text(element,option.label);
        project(element,a,ground(a,b)+1.2,b);
      });
    },
  };
}
