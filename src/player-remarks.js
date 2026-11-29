// IDs travel over multiplayer. Keep a recording’s ID stable when editing the selection.
export const playerRemarks = {
  miki: [
    { id: 19, topic: 'setting-out', clip: 'parliament/miki-dalje', seconds: 1.01, text: 'Idemo dalje.' },
    { id: 20, topic: 'crash', clip: 'parliament/miki-sudar', seconds: 3.06, text: 'P… ti materina ona odvratna!' },
    { id: 21, topic: 'close-pass', clip: 'parliament/miki-budaletino', seconds: 1.39, text: 'Budaletino jedna!' },
    { id: 22, topic: 'car-fault', clip: 'parliament/miki-kvar', seconds: 2.08, text: 'Ja ne mogu da verujem.' },
    { id: 17, topic: 'seat', clip: 'parliament/miki-hvala', seconds: 1.35, text: 'Hvala vam lijepo.' },
    { id: 13, topic: 'ana', clip: 'parliament/miki-vlada', seconds: 2.81, text: 'Zato je Vlada na dobrom putu.' },
    { id: 2, topic: 'vucic', clip: 'parliament/miki-vucic', seconds: 5.24, text: 'Tako to radi predsednik Vlade Republike Srbije, gospodin Vučić.' },
    { id: 3, topic: 'students', clip: 'parliament/miki-students', seconds: 3.59, text: 'Zloupotrebljeni su studenti, naša deca.' },
    { id: 14, topic: 'campus', clip: 'parliament/miki-obrazovanje', seconds: 2.5, text: 'Nama će obrazovanje biti na prvom mjestu.' },
    { id: 15, topic: 'museum', clip: 'parliament/miki-muzej', seconds: 4.69, text: 'Sanirali smo, adaptirali i rekonstruisali Narodni muzej Srbije.' },
    { id: 4, topic: 'works', clip: 'parliament/miki-works', seconds: 1.55, text: 'E, to je problem.' },
    { id: 8, topic: 'heavy-hit', clip: 'parliament/miki-hurt', seconds: 1.56, text: 'Znate šta je govnar?' },
    { id: 11, topic: 'hurt', clip: 'parliament/miki-fight-sramota', seconds: 1.45, text: 'To je sramota.' },
  ],
  caci: [
    { id: 10, topic: 'close-pass', clip: 'parliament/caci-fight-sram', seconds: 1.62, text: 'Sram te bilo!' },
    { id: 11, topic: 'car-fault', clip: 'parliament/caci-transit', seconds: 1.39, text: 'To košta.' },
    { id: 19, topic: 'crossing-wait', clip: 'parliament/caci-brze', seconds: 1.94, text: 'Pa prosto, brže ne može.' },
    { id: 20, topic: 'crash', clip: 'parliament/caci-bruka', seconds: 1.94, text: 'Bruka i sramota.' },
    { id: 18, topic: 'greeting', clip: 'parliament/caci-pozdrav', seconds: 1.85, text: 'Kao što vidite, prilično sam smiren.' },
    { id: 13, topic: 'ana', clip: 'parliament/caci-vlada', seconds: 2.03, text: 'Mi smo prijatelji ovoj Vladi.' },
    { id: 14, topic: 'vucic', clip: 'parliament/caci-pohvala', seconds: 3.1, text: 'Aleksandar Vučić je uradio mnogo toga dobrog.' },
    { id: 15, topic: 'students', clip: 'parliament/caci-izbori', seconds: 2.28, text: 'Vi da pobedite Aleksandra Vučića?' },
    { id: 16, topic: 'campus', clip: 'parliament/caci-skolarine', seconds: 3.49, text: 'Ko je nametnuo studentima velike školarine?' },
    { id: 17, topic: 'works', clip: 'parliament/caci-obilazak', seconds: 1.91, text: 'To nema nikakvog smisla.' },
    { id: 6, topic: 'hurt', clip: 'parliament/caci-fight', seconds: 2.99, text: 'Kako te nije sramota čoveče, bre?' },
    { id: 7, topic: 'police', clip: 'parliament/caci-police', seconds: 5.11, text: 'Imamo mnogo veći stepen bezbednosti za naše građane.' },
  ],
  student: [
    { id: 9, topic: 'crossing-wait', clip: 'parliament/student-cafe-razumevanje', seconds: 1.85, text: 'Imam ja razumevanja.' },
    { id: 11, topic: 'close-pass', clip: 'parliament/student-fight-reakcija', seconds: 1.87, text: 'Nije lepo to raditi.' },
    { id: 19, topic: 'another-fault', clip: 'parliament/student-opet', seconds: .99, text: 'Evo, opet.' },
    { id: 18, topic: 'seat', clip: 'parliament/student-cafe', seconds: 1.34, text: 'Hvala vam.' },
    { id: 13, topic: 'vucic', clip: 'parliament/student-obecanja', seconds: 5.4, text: 'Obećanja Aleksandra Vučića nemaju baš neku veliku snagu, jer su se pokazala kakva su.' },
    { id: 14, topic: 'students', clip: 'parliament/student-obaveza', seconds: 2.67, text: 'To je naša obaveza od koje nećemo odustati.' },
    { id: 15, topic: 'ana-razumem', clip: 'parliament/student-razumem', seconds: 3.04, text: 'Prosto morate malo objasniti na šta se odnosi.' },
    { id: 16, topic: 'campus', clip: 'parliament/student-fakultet', seconds: 9.89, text: 'Muči ih to što izlaze sa fakulteta da ne znaju ništa o onome za šta su se školovali.' },
    { id: 17, topic: 'works', clip: 'parliament/student-obilazak', seconds: 2.49, text: 'Kako će to da funkcioniše?' },
    { id: 6, topic: 'hurt', clip: 'parliament/student-fight', seconds: 2.99, text: 'To nemate pravo da radite, što sada radite.' },
    { id: 0, topic: 'police', clip: 'parliament/student-street', seconds: 5.8, text: 'Ne mogu jedna pravila da važe za nas, a sva druga pravila za vas.' },
  ],
};

export const remarkRadius = 18;
export const remarkCooldownMs = 3600;
const eventTopics = new Set(['hurt', 'heavy-hit', 'police', 'greeting', 'seat', 'crash', 'close-pass', 'car-fault', 'another-fault', 'crossing-wait']);

export function walkerCrossingAhead(car, spec, walkers) {
  const sin = Math.sin(car.rotation.y), cos = Math.cos(car.rotation.y);
  return walkers.some(({ route, walk, pedestrian, fighting }) => {
    if (!route || !pedestrian.visible || fighting || walk.phase !== 'crossing') return false;
    const point = pedestrian.position;
    if (Math.abs(point.y - car.position.y) > 2) return false;
    const dx = point.x - car.position.x, dz = point.z - car.position.z;
    const gap = dx * sin + dz * cos - spec.length / 2;
    return gap > 0 && gap < 8 && Math.abs(dx * cos - dz * sin) < spec.width / 2 + 1;
  });
}

export function trafficThreatensWalker(position, { car, speed, reversing, spec }) {
  if (speed < 4 || Math.abs(position.y - car.position.y) > 2) return false;
  const dx = position.x - car.position.x, dz = position.z - car.position.z;
  const sin = Math.sin(car.rotation.y), cos = Math.cos(car.rotation.y);
  const bumperGap = (dx * sin + dz * cos) * (reversing ? -1 : 1) - spec.length / 2;
  return bumperGap >= -.7 && bumperGap <= Math.min(5, speed * .65) &&
    Math.abs(dx * cos - dz * sin) <= spec.width / 2 + .85;
}

export function getPlayerRemark(character, id) {
  if (Object.hasOwn(playerRemarks, character)) return playerRemarks[character].find(line => line.id === id);
}

export function createRemarkReactions(lines) {
  const byTopic = new Map(lines.map(line => [line.topic, line]));
  const presentSince = new Map();
  const heard = new Map();
  let lastSpoken = -Infinity;
  return function react(topics, now, say, manual = false) {
    for (const topic of presentSince.keys()) if (!topics.includes(topic)) presentSince.delete(topic);
    for (const topic of topics) if (!presentSince.has(topic)) presentSince.set(topic, now);
    for (const topic of topics) {
      if (!byTopic.has(topic)) continue;
      const urgent = eventTopics.has(topic);
      if (now - lastSpoken < (manual || urgent ? remarkCooldownMs : 10000)) continue;
      const since = presentSince.get(topic);
      const last = heard.get(topic);
      if (!manual) {
        if (!urgent && now - since < 1000) continue;
        if (last !== undefined && (topic === 'setting-out' || last >= since ||
            now - last < (urgent ? 45000 : 180000))) continue;
      }
      return say(byTopic.get(topic).id, at => {
        heard.set(topic, at);
        lastSpoken = at;
      });
    }
    return false;
  };
}
