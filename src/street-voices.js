function line(recording, text) {
  return { clip: `street/${recording}`, text };
}

const greeting = line('fsi-kako-ste', 'Kako ste?');
const timeToSpare = line('comic-vremena', 'Ima vremena.');
const noRush = line('cabraja-zurim', 'Ja nikud ne žurim.');
const waitingComplaint = line('mikovic-cekamo', 'Sve nešto čekamo, do kada, ne znam.');
const coffee = line('bozovic-kafa', 'Sa sto dinara ne možete da kupite kafu u Srbiji.');
const offerSeat = line('comic-sesti', 'Možete sesti.');

// Each entry is one voice. A walker keeps that voice for the entire route.
const walkersByVoice = {
  Komšinica: [
    { waiting: timeToSpare, traffic: line('comic-pitanje', 'O čemu se radi?') },
    { waiting: noRush },
    { greeting },
  ],
  Komšija: [
    { traffic: line('djelic-saobracaj', 'Šta je sa saobraćajem?') },
    { waiting: waitingComplaint },
    { traffic: line('zivkovic-desava', 'Šta se dešava?') },
  ],
};

// Seats determine which people can perform an exchange. Each reply belongs to its opener.
const exchanges = [
  ['Komšija', coffee, 'Komšinica', line('nikolic-moguce', 'Da li je to moguće?')],
  ['Komšija', coffee, 'Komšija', line('arsic-moguce', 'Je li to moguće?')],
  ['Komšinica', noRush, 'Komšinica', timeToSpare],
  ['Komšinica', greeting, 'Komšija', line('zivkovic-dobro', 'Prvo da vam odgovorim, dobro sam, što i vama želim.')],
];

export function createStreetVoices(random = Math.random) {
  const walkersSeen = new WeakMap();
  const tablesHeard = new WeakSet();
  const recentlyHeard = new Map();
  let reply, nextCheck = 0, nextConversation = 0;
  const choose = options => options[Math.floor(random() * options.length)];

  return function pick(now, position, walkers, patrons, driving = false, visible = () => true) {
    if (now < nextCheck) return;
    nextCheck = now + .25;
    const near = (actor, limit) => actor.pedestrian.visible && !actor.fighting &&
      actor.pedestrian.position.distanceTo(position) < limit && visible(position, actor.pedestrian.position);

    if (reply) {
      const { actor, partner, at, line } = reply;
      if (driving || now > at + 2 || !patrons.includes(actor) || !patrons.includes(partner) ||
          !near(actor, 8) || !near(partner, 8)) reply = undefined;
      else if (now >= at) {
        reply = undefined;
        return { actor, line };
      } else return;
    }

    function available(line) {
      return line && now >= (recentlyHeard.get(line.clip) ?? 0);
    }
    function startConversation(actor, line, started, addressed, stillRelevant) {
      nextCheck = now + 1;
      return { actor, line, addressed, stillRelevant, onStart(at, duration) {
        recentlyHeard.set(line.clip, at + 120);
        nextConversation = at + duration + 12;
        started(at + duration);
      } };
    }
    for (const actor of walkers) {
      if (!actor.route || !near(actor, 9)) continue;
      let state = walkersSeen.get(actor.route);
      if (!state) {
        const choices = walkersByVoice[actor.speaker];
        if (!choices) continue;
        state = { voice: choose(choices) };
        walkersSeen.set(actor.route, state);
      }
      if (now - state.observedAt > 1) state.waitSince = undefined;
      state.observedAt = now;
      if (actor.walk.phase !== 'at-kerb') state.waitSince = undefined;
      else state.waitSince ??= now;
      if (now < nextConversation) continue;
      let cue;
      if (actor.reaction?.kind === 'traffic') cue = 'traffic';
      else if (!driving && now - state.waitSince >= 3 && near(actor, 6)) cue = 'waiting';
      else if (!driving && !actor.reaction && actor.walk.phase !== 'at-kerb' && near(actor, 3.2)) {
        const point = actor.pedestrian.position;
        const heading = actor.pedestrian.rotation.y;
        if ((position.x - point.x) * Math.sin(heading) + (position.z - point.z) * Math.cos(heading) > .5) cue = 'greeting';
      }
      if (available(state.voice[cue]) && !state[cue]) {
        const addressed = cue === 'greeting' ? 'greeting' : state.voice[cue] === waitingComplaint ? 'crossing-wait' : undefined;
        return startConversation(actor, state.voice[cue], () => { state[cue] = true; },
          addressed, (listener, inCar) => {
            if (cue === 'traffic') return actor.reaction?.kind === 'traffic';
            if (inCar) return false;
            return cue === 'waiting' ? actor.walk.phase === 'at-kerb' : actor.pedestrian.position.distanceTo(listener) < 3.5;
          });
      }
    }
    if (driving || now < nextConversation) return;
    for (const actor of patrons) {
      if (tablesHeard.has(actor.table) || !near(actor, 5)) continue;
      const partner = patrons.find(other => other !== actor && other.table === actor.table);
      if (partner && !near(partner, 6)) continue;
      if (!partner) {
        if (actor.speaker === 'Komšinica' && near(actor, 2.5) && available(offerSeat)) {
          return startConversation(actor, offerSeat, () => tablesHeard.add(actor.table), 'seat');
        }
        continue;
      }
      const options = exchanges.filter(([first, opener, second]) =>
        first === actor.speaker && second === partner.speaker && available(opener));
      if (!options.length) continue;
      const [, opener, , answer] = choose(options);
      return startConversation(actor, opener, end => {
        tablesHeard.add(actor.table);
        reply = { actor: partner, partner: actor, line: answer, at: end + .35 };
      });
    }
  };
}
