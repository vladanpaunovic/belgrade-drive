const voices = {
  Komšinica: [
    { speaker: 'Gordana Čomić', lines: [
      { clip: 'street/comic-vremena', text: 'Ima vremena.' },
      { clip: 'street/comic-pitanje', text: 'O čemu se radi?' },
      { clip: 'street/comic-izvinite', text: 'Izvinite.' },
      { clip: 'street/comic-sesti', text: 'Možete sesti.' },
      { clip: 'street/comic-trajanje', text: 'Koliko to traje?' },
      { clip: 'street/comic-molba', text: 'Imam jednu molbu.' },
    ] },
    { speaker: 'Jadranka Joksimović', lines: [
      { clip: 'street/joksimovic-pitanje', text: 'O čemu se radi?' },
      { clip: 'street/joksimovic-zasto', text: 'Zašto da ne?' },
      { clip: 'street/joksimovic-provera', text: 'Da to proverimo.' },
      { clip: 'street/joksimovic-videli', text: 'Gde ste to videli?' },
      { clip: 'street/joksimovic-razlozi', text: 'Imam svoje razloge za to.' },
      { clip: 'street/joksimovic-noc', text: 'Zašto da ne i duboko u noć?' },
    ] },
    { speaker: 'Ljiljana Malušić', lines: [
      { clip: 'street/malusic-dalje', text: 'Dobro, onda idemo dalje.' },
      { clip: 'street/malusic-dobro', text: 'I to je dobro.' },
      { clip: 'street/malusic-ljudi', text: 'O, ljudi moji.' },
      { clip: 'street/malusic-grad', text: 'Oživeo je grad.' },
      { clip: 'street/malusic-cast', text: 'E, svaka čast.' },
      { clip: 'street/malusic-juce', text: 'Zamislite to.' },
    ] },
  ],
  Komšija: [
    { speaker: 'Vladimir Marinković', lines: [
      { clip: 'street/marinkovic-polako', text: 'Polako samo.' },
      { clip: 'street/marinkovic-sutra', text: 'Hvala i vidimo se sutra.' },
      { clip: 'street/marinkovic-dobrodosli', text: 'Svi su dobrodošli.' },
      { clip: 'street/marinkovic-vesti', text: 'Veoma lepe vesti.' },
      { clip: 'street/marinkovic-izvinjenje', text: 'Izvinjavam se.' },
      { clip: 'street/marinkovic-ljudski', text: 'To je ljudski.' },
    ] },
    { speaker: 'Veroljub Arsić', lines: [
      { clip: 'street/arsic-problema', text: 'Nema problema.' },
      { clip: 'street/arsic-vidimo', text: 'Pa da vidimo.' },
      { clip: 'street/arsic-trenutak', text: 'Samo trenutak.' },
      { clip: 'street/arsic-red', text: 'Sačekajte red.' },
      { clip: 'street/arsic-desava', text: 'Pa dešava se.' },
      { clip: 'street/arsic-greska', text: 'Pogrešio sam.' },
    ] },
    { speaker: 'Zoran Živković', lines: [
      { clip: 'street/zivkovic-desava', text: 'Šta se dešava?' },
      { clip: 'street/zivkovic-razumeli', text: 'I ja mislim da smo se razumeli.' },
      { clip: 'street/zivkovic-novo', text: 'Ništa novo.' },
      { clip: 'street/zivkovic-ideja', text: 'Šta je ideja?' },
      { clip: 'street/zivkovic-jasno', text: 'To je jasno kao dan.' },
      { clip: 'street/zivkovic-slazem', text: 'Apsolutno se slažem.' },
    ] },
  ],
};

export function createStreetVoices(random = Math.random) {
  const assigned = new WeakMap();
  const unused = new Map();
  const recordings = new Map();
  let previous;
  let nextAt = 3;

  function chooseLine(actor) {
    let voice = assigned.get(actor);
    if (!voice) {
      let pool = unused.get(actor.speaker);
      if (!pool?.length) {
        pool = [...voices[actor.speaker]];
        unused.set(actor.speaker, pool);
      }
      [voice] = pool.splice(Math.floor(random() * pool.length), 1);
      assigned.set(actor, voice);
    }

    // Two people with the same voice draw from the same set of unheard lines.
    let cycle = recordings.get(voice);
    if (!cycle?.remaining.length) {
      const remaining = [...voice.lines];
      for (let i = remaining.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
      }
      const last = remaining.length - 1;
      if (remaining[last] === cycle?.previous && last > 0) {
        [remaining[0], remaining[last]] = [remaining[last], remaining[0]];
      }
      cycle = { remaining };
      recordings.set(voice, cycle);
    }
    cycle.previous = cycle.remaining.pop();
    return { ...cycle.previous, speaker: voice.speaker };
  }

  return function pick(now, position, walkers, patrons) {
    if (now < nextAt) return;
    nextAt = now + 1;
    const nearby = [...walkers, ...patrons].filter(actor => actor.pedestrian.visible &&
      !actor.fighting && voices[actor.speaker] && actor.pedestrian.position.distanceTo(position) < 11);
    if (!nearby.length) return;
    const others = nearby.filter(actor => actor !== previous);
    const candidates = others.length ? others : nearby;
    const actor = candidates[Math.floor(random() * candidates.length)];
    previous = actor;
    nextAt = now + 9 + random() * 10;
    return { actor, line: chooseLine(actor) };
  };
}
