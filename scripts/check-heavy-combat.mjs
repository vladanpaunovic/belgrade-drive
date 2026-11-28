import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { WebSocketServer } from 'ws';
import { createSharedCity } from '../server/multiplayer/city.js';
import { createCityCollision } from '../server/multiplayer/map.js';

const automated = process.argv.includes('--run');
const port = Number(process.env.COMBAT_PORT ?? (automated ? 0 : 5338));
const latency = 50;
const jitter = process.env.COMBAT_JITTER === '1';
const retransmit = process.env.COMBAT_RETRANSMIT === '1';
const stalls = [];
const poses = [{ x: 166.1, z: 65 }, { x: 166.38, z: 65.90 }];
const wallPose = { x: 175.88, z: 59.08, heading: 1.55 - Math.PI };
for (const [i, from] of poses.entries()) {
  const to = poses[1 - i];
  from.heading = Math.atan2(to.x - from.x, to.z - from.z);
}
const map = createCityCollision();
const sockets = new WebSocketServer({ noServer: true });
const clients = new Map();
const events = [];
let side = 0;
let wallReplay = false;
let twoClientLink = true;
map.spawnNear = (_x, _z, foot) => foot ? { ...(wallReplay ? wallPose : poses[side]) } : undefined;
const city = createSharedCity({ map, trafficEnabled: false });
const start = Date.now();
const elapsed = () => Date.now() - start;
const ticks = setInterval(() => city.tick(), 1000 / 30);

function checkFallFraming(frames, label) {
  const composed = frames.filter(frame => frame.framing);
  assert(composed.some(frame => frame.framing.age < 800) && composed.some(frame => frame.framing.age > 1250),
    `${label} must sample the fall and the get-up`);
  for (const { framing: { age, head, pelvis, bottom } } of composed) {
    for (const [x, y, z] of [head, pelvis]) {
      assert(Math.abs(x) < 1 && Math.abs(z) < 1 && y > bottom && y < 1,
        `${label} clipped the posed body at ${age.toFixed(0)} ms: ${JSON.stringify({ head, pelvis, bottom })}`);
    }
  }
}

async function replay(name) {
  const qa = window.combatQA;
  const student = new URLSearchParams(location.search).get('side') === 'b';
  const mark = qa.history.length;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(predicate, timeout = 4000) {
    const deadline = performance.now() + timeout;
    while (!predicate()) {
      if (performance.now() >= deadline) throw Error(JSON.stringify({
        history: qa.history.slice(mark), state: qa.state(), frames: qa.frames.slice(-5),
      }));
      await wait(10);
    }
  }
  const feedback = (text, since = mark) => until(() => qa.history.slice(since).some(entry => entry.text === text));
  const tap = code => { qa.key(code, true); qa.key(code, false); };
  const opponentGap = () => {
    const { x, z } = qa.state();
    return Math.hypot(x - qa.incoming.x, z - qa.incoming.z);
  };
  async function sprint(code, reached) {
    qa.key('ShiftLeft', true);
    qa.key(code, true);
    await until(reached);
    qa.key(code, false);
    qa.key('ShiftLeft', false);
  }
  try {
    if (name === 'npc-whiff') {
      await until(() => qa.placeNpc(true), 12000);
      await until(() => qa.npcContactAt !== undefined);
      qa.key('KeyS', true);
      await until(() => {
        const { x, z } = qa.state();
        const npc = qa.npcPosition();
        return Math.hypot(x - npc.x, z - npc.z) >= 1.73;
      });
      qa.key('KeyS', false);
      const before = qa.npcPosition();
      await until(() => performance.now() > qa.npcContactAt + 350);
      const after = qa.npcPosition();
      if (Math.hypot(after.x - before.x, after.z - before.z) < .17 || after.z <= before.z ||
          qa.history.slice(mark).some(entry => entry.text === 'Hit taken')) throw Error('NPC failed to backstep after the whiff');
      return { before, after };
    } else if (name === 'wall-recoil' || name === 'knockdown' || name === 'reduced-down') {
      await until(() => qa.placeNpc(true), 12000);
      const start = qa.state();
      qa.track = [];
      if (name === 'wall-recoil') {
        await feedback('Hit taken');
        await wait(500);
        const frames = qa.track;
        const end = qa.state();
        if (end.x - start.x < .10 || end.z - start.z < .025) throw Error('Recoil did not deflect along the facade');
        if (frames.some(frame => frame.blocked || frame.roomBlocked)) throw Error('Recoil entered the facade');
        const progress = frames.map(frame => frame.x + frame.z);
        const backstep = Math.max(...progress.slice(1).map((x, i) => progress[i] - x));
        if (backstep > .015) throw Error('Recoil snapped back at a snapshot');
        if (new Set(frames.map(frame => frame.ack)).size < 5 ||
            Math.hypot(end.x - end.roomX, end.z - end.roomZ) > .01) throw Error('Recoil did not settle to ordinary room snapshots');
        return { start, end, backstep, frames };
      }
      await until(() => qa.history.slice(mark).some(entry => entry.text === 'Knocked down'), 8500);
      qa.key('KeyW', true);
      await wait(620);
      if (!qa.state().down) throw Error('Movement opened before recovery');
      qa.key('KeyW', false);
      await wait(1330);
      const notice = document.getElementById('notice');
      if (!qa.state().down && !notice.hidden && notice.textContent.startsWith('Knocked down')) {
        throw Error('The knockdown notice outlasted recovery');
      }
      const { track } = qa;
      const fell = track.some(frame => frame.tilt > .12);
      if (fell !== (name === 'knockdown') || track.at(-1).tilt > .01 || qa.state().down) {
        throw Error('Unexpected tilt or incomplete recovery');
      }
      return { history: qa.history.slice(mark), frames: track };
    } else if (name === 'late-entry') {
      const previous = qa.incoming;
      if (student) {
        await until(() => qa.incoming !== previous);
        await sprint('KeyW', () => opponentGap() < 1.25);
      } else tap('KeyL');
      await feedback(student ? 'Heavy hit taken' : 'Heavy hit');
    } else if (name === 'hitch' || name === 'late-npc' || name === 'reduced') {
      await until(() => qa.placeNpc(name === 'reduced', name === 'late-npc' ? 2 : .94), 12000);
      const firstFrame = qa.frames.length;
      qa.hitch = true;
      qa.lateNpc = name === 'late-npc';
      if (name !== 'reduced') {
        tap('KeyL');
        await feedback('Heavy hit');
      } else {
        qa.key('KeyK', true);
        await feedback('Your guard broke');
        await wait(100);
        const state = qa.state();
        if (!state.reduced || !state.stagger || state.guard || qa.impact?.hold !== false || qa.impact.pitch !== 0) {
          throw Error('Unexpected reduced-motion reaction');
        }
        await until(() => qa.state().guard);
      }
      if (!qa.frames.slice(firstFrame).includes(106)) throw Error('Hitch was not injected');
    } else if (name.startsWith('brace-')) {
      await until(() => qa.placeNpc(false), 12000);
      const before = qa.state();
      for (let i = 0; i < 2; i++) {
        await until(() => qa.state().remaining <= 0);
        const start = qa.history.length;
        tap('KeyJ');
        await feedback('Hit', start);
      }
      if (qa.state().npcGuard) throw Error('NPC skipped hit stagger');
      await until(() => qa.state().npcGuard && qa.state().remaining <= 0);
      if (name === 'brace-break' || name === 'brace-heavy-loses') {
        tap('KeyL');
        await feedback('Guard broken');
        const { npcGuard, remaining } = qa.state();
        if (npcGuard || remaining > 430) throw Error('Unexpected guard-break recovery');
        qa.key('KeyW', true);
        await until(() => {
          const player = qa.state(), npc = qa.npcPosition();
          return player.remaining <= -110 && Math.hypot(player.x - npc.x, player.z - npc.z) < 1.36;
        });
        const followUp = qa.history.length;
        tap(name === 'brace-break' ? 'KeyJ' : 'KeyL');
        qa.key('KeyW', false);
        await feedback(name === 'brace-break' ? 'Knockdown' : 'Hit taken', followUp);
        if (name === 'brace-heavy-loses') {
          await wait(200);
          const sequence = qa.history.slice(followUp).map(entry => entry.text);
          if (!sequence.includes('Heavy wind-up') || sequence.includes('Knockdown')) {
            throw Error('The heavy must start and then lose to the NPC reply');
          }
        }
      } else {
        tap('KeyJ');
        await feedback('Punch blocked');
        if (name === 'brace-police') {
          await until(() => qa.state().policeWarning && qa.state().remaining <= 0);
          tap('KeyJ');
          if (qa.state().remaining > 0 || qa.state().npcGuard) throw Error('Police did not stop the fight');
        } else if (name === 'brace-repeat') {
          await until(() => qa.state().remaining <= 0);
          tap('KeyJ');
          await feedback('Hit taken');
        } else {
          qa.key('KeyK', true);
          await feedback('Blocked · Counter ready');
          const after = qa.state();
          if (Math.hypot(after.x - before.x, after.z - before.z) > .01) throw Error('A blocked NPC reply moved the defender');
          qa.key('KeyK', false);
          tap('KeyJ');
          await feedback('Counter');
        }
      }
    } else if (name === 'pvp-down') {
      qa.track = [];
      if (student) {
        await feedback('Heavy hit taken');
        await feedback('Knocked down');
      } else {
        tap('KeyL');
        await feedback('Heavy hit');
        await until(() => qa.state().remaining < -160);
        await sprint('KeyW', () => {
          const { x, z } = qa.state(), peer = qa.peerPosition();
          return Math.hypot(x - peer.x, z - peer.z) < 1.17;
        });
        await wait(100);
        tap('KeyL');
        await feedback('Knockdown');
      }
      await wait(1950);
      const key = student ? 'tilt' : 'opponentTilt';
      if (!qa.track.some(frame => frame[key] > 1.4) || qa.track.at(-1)[key] > .01) {
        throw Error('Missing PvP fall or recovery');
      }
      return { frames: qa.track };
    } else if (!student) {
      tap(name === 'counter' ? 'KeyJ' : 'KeyL');
      if (name !== 'counter') qa.key('KeyK', true);
      await feedback({ break: 'Guard broken', clean: 'Heavy hit', miss: 'Heavy missed', counter: 'Punch blocked' }[name]);
      await feedback(name === 'miss' || name === 'counter' ? 'Hit taken' : 'Blocked · Counter ready');
    } else if (name === 'miss') {
      await feedback('Heavy incoming · Move');
      const observed = performance.now();
      await sprint('KeyS', () => opponentGap() > 1.67);
      await wait(Math.max(0, 610 - (performance.now() - observed)));
      await sprint('KeyW', () => opponentGap() < 1.35);
      tap('KeyJ');
      await feedback('Hit');
    } else {
      if (name === 'break') await feedback('Heavy incoming · Move');
      if (name !== 'clean') qa.key('KeyK', true);
      await feedback({ break: 'Your guard broke', clean: 'Heavy hit taken', counter: 'Blocked · Counter ready' }[name]);
      qa.key('KeyK', false);
      await until(() => !qa.state().stagger);
      tap('KeyJ');
      await feedback(name === 'counter' ? 'Counter' : 'Punch blocked');
    }
    return { history: qa.history.slice(mark), state: qa.state(), impact: qa.impact, frames: qa.frames };
  } finally {
    for (const code of ['KeyK', 'KeyW', 'KeyS', 'ShiftLeft']) qa.key(code, false);
  }
}

sockets.on('connection', (socket, request) => {
  const params = new URL(request.url, 'http://localhost').searchParams;
  const playerSide = params.get('side') === 'b' ? 1 : 0;
  function link(phase, type) {
    let count = 0, release = 0, timer, batch, delayedImpact = false;
    const queue = [];
    function flush() {
      const now = performance.now();
      while (queue.length && queue[0].at <= now) queue.shift().deliver();
      timer = queue.length ? setTimeout(flush, Math.ceil(queue[0].at - now)) : undefined;
    }
    return (eventType, deliver) => {
      const now = performance.now();
      const delay = twoClientLink && jitter ? latency + 25 * Math.sin(now / 240 + phase) : latency;
      const arrival = now + delay;
      // Model retransmission of one TCP segment and the later messages held behind it.
      const canStall = twoClientLink && retransmit;
      const sample = canStall && eventType === type && ++count % (type === 'input' ? 83 : 19) === 0;
      const firstImpact = canStall && type === 'state' && eventType === 'impact' && !delayedImpact;
      if (sample || firstImpact) {
        delayedImpact ||= firstImpact;
        release = Math.max(release, arrival + 120);
        batch = { side: playerSide, type, held: 0, combat: 0 };
        stalls.push(batch);
      }
      if (arrival < release) {
        batch.held++;
        if (['punch', 'impact', 'miss'].includes(eventType)) batch.combat++;
      }
      const at = Math.max(arrival, release, queue.at(-1)?.at ?? 0);
      queue.push({ at, deliver });
      timer ??= setTimeout(flush, Math.ceil(at - now));
    };
  }
  const incoming = link(playerSide * 2, 'input'), outgoing = link(playerSide * 2 + 1, 'state');
  const connection = {
    readyState: 1, bufferedAmount: 0, close: () => socket.close(),
    send(raw) {
      const event = JSON.parse(raw);
      if (['punch', 'impact', 'miss', 'punch-denied'].includes(event.t)) {
        events.push({ ms: elapsed(), to: playerSide, ...event });
      }
      outgoing(event.t, () => { if (socket.readyState === 1) socket.send(raw); });
    },
  };
  clients.set(playerSide, connection);
  socket.on('message', raw => incoming(JSON.parse(raw).t, () => {
    if (connection.readyState !== 1) return;
    side = playerSide;
    wallReplay = params.has('wall');
    city.receive(connection, raw);
  }));
  socket.on('close', () => {
    connection.readyState = 3;
    city.close(connection);
    if (clients.get(playerSide) === connection) clients.delete(playerSide);
  });
});

const server = await createServer({
  configFile: false, server: { host: '127.0.0.1', port, strictPort: true, cors: false },
  plugins: [{
    name: 'combat-replay',
    configureServer(vite) {
      vite.httpServer.on('upgrade', (request, socket, head) => {
        if (!request.url.startsWith('/city-ws?')) return;
        sockets.handleUpgrade(request, socket, head, ws => sockets.emit('connection', ws, request));
      });
      vite.middlewares.use((req, res, next) => {
        if (req.url.startsWith('/api/')) return res.writeHead(503).end();
        const url = new URL(req.url, 'http://localhost');
        if (url.pathname !== '/__combat') return next();
        if (req.method === 'POST') {
          const offset = req.url === '/__combat?phase=miss' ? .23 : 0;
          events.length = 0;
          for (const [i, connection] of clients) {
            const player = connection.player;
            if (!player) continue;
            Object.assign(player, poses[i], {
              x: poses[i].x - i * Math.sin(poses[i].heading) * offset,
              z: poses[i].z - i * Math.cos(poses[i].heading) * offset,
              vx: 0, vz: 0, speed: 0, kickX: 0, kickZ: 0, hits: 0, police: undefined,
              punchAt: 0, downUntil: 0, staggerUntil: 0, guardUntil: 0, counterUntil: 0,
              strike: undefined, heavyCommit: undefined,
            });
            if (i === 1 && url.searchParams.get('phase') === 'late-entry') {
              player.x = poses[0].x + 1.9 * Math.sin(poses[0].heading);
              player.z = poses[0].z + 1.9 * Math.cos(poses[0].heading);
            }
          }
        }
        const sinceStart = time => time >= start ? time - start : undefined;
        const players = [...clients.values()].map(client => client.player).filter(Boolean).map(p => ({
          id: p.id, x: p.x, z: p.z, hits: p.hits, staggerUntil: sinceStart(p.staggerUntil), punchAt: sinceStart(p.punchAt),
        }));
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ms: elapsed(), players, events }));
      });
    },
    transformIndexHtml() {
      return [{ tag: 'script', injectTo: 'head-prepend', children: `
        const params = new URLSearchParams(location.search);
        const student = params.get('side') === 'b';
        if (params.has('fresh')) sessionStorage.removeItem('belgrade-multiplayer-session');
        const request = window.fetch.bind(window);
        window.fetch = (url, ...args) => String(url).includes('api.open-meteo.com') ?
          Promise.resolve(Response.json({ current: { time: 1795863600, temperature_2m: 19, weather_code: 0, cloud_cover: 6 } })) :
          request(url, ...args);
        Date.now = () => Date.parse('2026-11-28T11:00:00Z');
        localStorage.setItem('belgrade-drive.player-profile', JSON.stringify({
          name: student ? 'QA Student' : 'QA Miki', character: student ? 'student' : 'miki', carModel: 'yugo',
        }));
      ` }];
    },
    transform(source, id) {
      if (id.endsWith('/src/npc-melee.js')) {
        const notify = 'onSwing?.(heavy, point);';
        assert(source.includes(notify));
        return source.replace(notify, `window.combatQA.npcContactAt = fight.strike.at; ${notify}`);
      }
      if (id.endsWith('/src/multiplayer.js')) {
        const marker = 'return new URL(path, location.href.replace(/^http/,\'ws\')).href;';
        assert(source.includes(marker));
        return source.replace(marker, 'return new URL(path + location.search, location.href.replace(/^http/,\'ws\')).href;');
      }
      if (!id.endsWith('/src/main.js')) return;
      const marker = '  loop(performance.now());';
      const schedule = '\n    requestAnimationFrame(loop);\n  }';
      const swing = "const ownSwing = fightEffect?.kind === 'swing' && (action === undefined || fightEffect.action === action);";
      assert([marker, schedule, swing].every(part => source.includes(part)));
      return source
        .replace('function updateCamera(player, dt, now) {', `function updateCamera(player, dt, now) {
          if (location.search.includes('sideView=1') && combatQA.shot) {
            const { x, y, z } = combatQA.shot;
            camera = chase;
            const wall = location.search.includes('wall=1');
            camera.position.set(x - (wall ? 1.7 : 3.35), y + 1.65, z + (wall ? 4.10 : -.35));
            camera.lookAt(x + (wall ? .36 : .20), y + .88, z + (wall ? .24 : .48));
            camera.updateMatrixWorld();
            return;
          }`)
        .replace('if (!localPolice && !multiplayer.own.police) {',
          "if (!location.search.includes('npcOnly=1') && !localPolice && !multiplayer.own.police) {")
        .replace("window.matchMedia('(prefers-reduced-motion: reduce)');",
          "location.search.includes('reduce=1') ? { matches: true } : window.matchMedia('(prefers-reduced-motion: reduce)');")
        .replace(marker, `
        let placedNpc;
        window.combatQA = {
          history: [], hitch: false, frames: [], impact: null, lastHitch: performance.now(),
          replay: ${replay.toString()},
          ready: () => multiplayer.ready && !worldPaused(),
          state: () => ({
            x: pedestrian.position.x, z: pedestrian.position.z, guard: guardHeading(performance.now()) !== undefined,
            roomX: multiplayer.own.x, roomZ: multiplayer.own.z, ack: multiplayer.own.ack,
            stagger: Boolean(isStaggered(performance.now())), down: Boolean(isDown(performance.now())), effect: fightEffect?.kind,
            remaining: nextPunch - performance.now(), heavy: fightEffect?.heavy, reduced: reducedMotion.matches,
            targets: [...multiplayer.meleeTargets(performance.now())].length,
            npcGuard: Boolean(placedNpc && npcMelee.guard(placedNpc, performance.now())),
            policeWarning: Boolean(localPolice?.warned),
          }),
          key(code, down) { window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code })); },
          npcPosition: () => placedNpc?.pedestrian.position.clone(),
          peerPosition: () => multiplayer.markers.people.values().next().value?.actor.pedestrian.position,
          moveNpc(distance, heading = ${poses[0].heading}) {
            const x = pedestrian.position.x + distance * Math.sin(heading);
            const z = pedestrian.position.z + distance * Math.cos(heading);
            placedNpc.pedestrian.position.set(x, walkGround(x, z), z);
          },
          placeNpc(provoke, distance = .94) {
            const actor = sidewalk.walkers.find(actor => actor.route && actor.pedestrian.visible && !actor.fighting);
            if (!actor) return false;
            placedNpc = actor;
            actor.fighting = true;
            combatQA.shot = pedestrian.position.clone();
            if (location.search.includes('wall=1')) {
              const x = pedestrian.position.x - 1.24, z = pedestrian.position.z - .025;
              actor.pedestrian.position.set(x, walkGround(x, z), z);
            } else this.moveNpc(distance);
            actor.pedestrian.rotation.y = Math.PI;
            if (provoke) npcMelee.hit(actor, performance.now(), Math.PI, 0);
            return true;
          },
        };
        new MutationObserver(() => {
          if (!combatResult.hidden) combatQA.history.push({ ms: performance.now(), text: combatResult.textContent });
        }).observe(combatResult, { attributes: true, childList: true });
        ${marker}`)
        .replace(swing, `
          if (t === 'punch' && !landed && origin) combatQA.incoming = { x: origin.x, z: origin.z };
          ${swing}`)
        .replace('function loop(now) {', `function loop(now) {
          const due = localStrike?.at ?? combatQA.npcContactAt;
          const hitch = combatQA.hitch && due !== undefined && now >= due - 65 && (lastTime ?? now) <= due - 5;
          if (hitch) {
            combatQA.hitch = false;
            now = due - 5;
            if (combatQA.lateNpc) combatQA.moveNpc(.94, localStrike.heading);
          }`)
        .replace('const frameGap = now - (lastTime ?? now);', `
          const frameGap = now - (lastTime ?? now);
          if (frameGap >= 95) {
            combatQA.lastHitch = now;
            combatQA.frames.push(frameGap);
          }`)
        .replace('const darkness = weather.render(dt, camera, follow);', `
          if (combatQA.track) {
            const { x, y, z } = pedestrian.position;
            const { x: roomX, z: roomZ, ack } = multiplayer.own;
            const tilt = actor => 2 * Math.acos(Math.min(1, Math.abs(actor?.children[0].quaternion.w ?? 1)));
            const head = pedestrian.getObjectByName('Bip01_Head').getWorldPosition(new THREE.Vector3());
            const opponent = multiplayer.markers.people.values().next().value?.actor.pedestrian;
            let torsoBlocked = false;
            if (fightEffect?.fall && tilt(pedestrian)) pose.fallProbes((p, radius) => {
              torsoBlocked ||= Boolean(meleeBlocked(p.x, p.z, radius));
            });
            let framing;
            const age = fightEffect?.kind === 'down' ? now - (fightEffect.hitAt ?? fightEffect.at) : Infinity;
            if (age > 400 && age < 1660 && !reducedMotion.matches) {
              const pelvis = pedestrian.getObjectByName('Bip01_Pelvis').getWorldPosition(new THREE.Vector3());
              const legend = document.querySelector('.controls').getBoundingClientRect().top;
              const attackerHead = placedNpc?.pedestrian.getObjectByName('Bip01_Head')?.getWorldPosition(new THREE.Vector3());
              framing = { age, head: head.clone().project(camera).toArray(), pelvis: pelvis.project(camera).toArray(),
                attackerHead: attackerHead?.project(camera).toArray(),
                bottom: 1 - 2 * ((legend || innerHeight) - 12) / innerHeight };
            }
            combatQA.track.push({ now, x, y, z, roomX, roomZ, ack, tilt: tilt(pedestrian), framing,
              opponentTilt: tilt(opponent), wallContact: fightEffect?.fall?.wall !== undefined,
              glance: Boolean(fightEffect?.fall?.glance), torsoBlocked,
              headGroundDelta: walkGround(head.x, head.z) - y,
              headBlocked: Boolean(worldBlocked(head.x, head.z, .07)),
              blocked: worldBlocked(x, z, .339), roomBlocked: worldBlocked(roomX, roomZ, .339) });
          }
          if (fightEffect && now < fightEffect.at + 200 && fightEffect.kind !== 'swing' && !combatResult.hidden) {
            combatQA.impact = { pitch: impactPitch, hold: Boolean(fightEffect.hold) };
          }
          const darkness = weather.render(dt, camera, follow);`)
        .replace(schedule, `
          if (hitch) setTimeout(() => loop(now + 106), Math.max(0, now + 106 - performance.now()));
          else requestAnimationFrame(loop);
        }`);
    },
  }],
});
await server.listen();
const url = `http://127.0.0.1:${server.httpServer.address().port}`;
if (!automated) {
  console.log(`Combat QA listening on ${url}/?side=a and /?side=b`);
} else {
  let browser;
  try {
    const { chromium } = await import('playwright-core');
    const { chromiumTestArgs } = await import('./browser-playback.mjs');
    browser = await chromium.launch({ args: chromiumTestArgs });
    const open = () => browser.newPage({ viewport: { width: 800, height: 500 } });
    const [a,b] = await Promise.all([open(),open()]);
    const errors = [];
    for (const page of [a,b]) page.on('pageerror', error => errors.push(error.message));
    const ready = (page, targets) => page.waitForFunction(count =>
      window.combatQA?.ready() && combatQA.state().targets === count && performance.now() - combatQA.lastHitch > 400,
    targets, { timeout: 45000 });
    const play = (page, phase) => page.evaluate(name => combatQA.replay(name), phase);
    await Promise.all([a.goto(url+'/?side=a'),b.goto(url+'/?side=b')]);
    await Promise.all([ready(a,1),ready(b,1)]);
    for (const phase of ['late-entry','break','clean','miss','counter','pvp-down']) {
      await fetch(url+'/__combat?phase='+phase,{method:'POST'});
      // Let the clients receive the reset and finish the preceding animation.
      await a.waitForTimeout(1750);
      await b.evaluate(name => { window.combatTrial = combatQA.replay(name); }, phase);
      const trials = await Promise.allSettled([b.evaluate(() => window.combatTrial),play(a,phase)]);
      const failures = trials.filter(result => result.status === 'rejected');
      if (failures.length) throw Error(JSON.stringify({ phase, events, errors: failures.map(result => result.reason.message) }));
      const impacts = events.filter(e => e.to === 0 && e.t === 'impact');
      if (phase === 'late-entry') {
        const punch = events.find(e => e.to === 0 && e.t === 'punch');
        assert(punch?.heavy && punch.target === undefined);
        assert(impacts.length === 1 && impacts[0].action === punch.action && impacts[0].heavy);
        assert.equal(events.filter(e => e.to === 1 && e.t === 'impact').length,1);
      }
      if (phase === 'break') assert(impacts[0]?.guardBroken && impacts[1]?.blocked);
      if (phase === 'clean') assert(impacts[0]?.heavy && !impacts[0].guardBroken && impacts[1]?.blocked);
      if (phase === 'miss') assert(events.some(e => e.t === 'miss') && impacts.length === 1 && !impacts[0].blocked);
      if (phase === 'counter') assert(impacts[0]?.blocked && impacts[1]?.counter);
      if (phase === 'pvp-down') {
        assert(impacts.length === 2 && impacts[1]?.down);
        checkFallFraming(trials[0].value.frames, 'PvP defender');
      }
      console.log(JSON.stringify({ phase, impacts }));
    }
    if (retransmit) {
      for (const side of [0,1]) for (const type of ['input','state']) {
        assert(stalls.some(stall => stall.side === side && stall.type === type && stall.held >= 2));
      }
      assert(stalls.some(stall => stall.combat && stall.held >= 2));
      console.log(JSON.stringify({ phase: 'retransmit', batches: stalls.length,
        largest: Math.max(...stalls.map(stall => stall.held)), combat: stalls.reduce((n, stall) => n + stall.combat, 0) }));
    }
    await b.close();
    twoClientLink = false;
    for (const phase of ['hitch','late-npc','reduced','brace-repeat','brace-counter','brace-break','brace-heavy-loses','brace-police']) {
      const setting = phase === 'reduced' ? '&reduce=1' : phase.startsWith('brace-') && phase !== 'brace-police' ? '&npcOnly=1' : '';
      await a.goto(url+'/?side=a&fresh=1'+setting);
      await ready(a,0);
      const mark = events.length;
      const { history,frames,impact } = await play(a,phase);
      if (phase === 'late-npc') {
        const room = events.slice(mark);
        const swing = room.find(e => e.t === 'punch');
        assert(swing?.heavy && swing.target === undefined && room.some(e => e.t === 'miss' && e.action === swing.action));
        assert.equal(history.filter(entry => entry.text === 'Heavy hit').length,1);
      }
      console.log(JSON.stringify({ phase,history,frames,impact }));
    }
    await a.goto(url+'/?side=a&fresh=1&wall=1&npcOnly=1');
    await ready(a,0);
    const { start, end, backstep, frames } = await play(a,'wall-recoil');
    console.log(JSON.stringify({ phase:'wall-recoil', start, end, backstep, frames:frames.length }));
    for (const site of ['curb', 'wall', 'reduced', 'narrow']) {
      if (site === 'narrow') await a.setViewportSize({ width: 390, height: 690 });
      await a.emulateMedia({ reducedMotion: site === 'reduced' ? 'reduce' : 'no-preference' });
      await a.goto(url+'/?side=a&fresh=1&npcOnly=1&'+site+'=1');
      await ready(a,0);
      const down = await play(a,site === 'reduced' ? 'reduced-down' : 'knockdown');
      const peak = down.frames.reduce((high, frame) => frame.tilt > high.tilt ? frame : high);
      const wallContact = down.frames.some(frame => frame.wallContact);
      assert(down.frames.every(frame => !frame.blocked && !frame.roomBlocked));
      if (site === 'wall') {
        assert(wallContact && down.frames.every(frame => !frame.headBlocked && !frame.torsoBlocked));
        assert(down.frames.some(frame => frame.glance), 'The live collider must supply a wall normal');
        const framed = down.frames.filter(frame => frame.framing);
        assert(framed.every(({framing}) => framing.attackerHead?.every(n => Math.abs(n) < 1)),
          'Keep the assailant in frame through the wall knockdown and get-up');
      }
      if (site === 'curb') assert(peak.tilt > 1.4 && peak.headGroundDelta > .07 && !wallContact);
      if (site !== 'reduced') checkFallFraming(down.frames, site);
      console.log(JSON.stringify({ phase:'knockdown', site, peak, wallContact, final:down.frames.at(-1) }));
    }
    await a.setViewportSize({ width: 800, height: 500 });
    await a.emulateMedia({ reducedMotion: 'no-preference' });
    await a.goto(url+'/?side=a&fresh=1&npcOnly=1');
    await ready(a,0);
    console.log(JSON.stringify({ phase:'npc-whiff', ...await play(a,'npc-whiff') }));
    await a.close();
    const touch = await browser.newPage({ viewport: { width: 620, height: 500 }, hasTouch: true });
    touch.on('pageerror', error => errors.push(error.message));
    await touch.goto(url+'/?side=a&fresh=1&npcOnly=1');
    await ready(touch,0);
    await touch.waitForFunction(() => combatQA.placeNpc(false));
    await touch.locator('.touch-controls [data-key="KeyL"]').tap();
    await touch.waitForFunction(() => combatQA.history.some(entry => entry.text === 'Heavy hit'));
    await touch.waitForFunction(() => combatQA.state().remaining <= 0);
    const guard = touch.locator('.touch-controls [data-key="KeyK"]');
    const { x, y, width, height } = await guard.boundingBox();
    const input = await touch.context().newCDPSession(touch);
    await input.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: x + width / 2, y: y + height / 2 }],
    });
    await touch.waitForFunction(() => combatQA.state().guard);
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.waitForFunction(() => !combatQA.state().guard);
    console.log(JSON.stringify({ phase:'touch-heavy-and-guard' }));
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    clearInterval(ticks);
    sockets.close();
    await server.close();
  }
}
