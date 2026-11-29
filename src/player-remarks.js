export const remarkSpeakers = {
  miki: 'Marko Atlagić',
  caci: 'Aleksandar Martinović',
  student: 'Aleksandra Jerkov',
};

export const playerRemarks = {
  miki: [
    { topic: 'street', seconds: 4.72, text: 'Dovoljno je da čujete na ulici, a ne samo da govore narodni poslanici.' },
    { topic: 'ana', seconds: 6.86, text: 'I Vlada Ane Brnabić, kao Vlada kontinuiteta, posvetila je tom resursu energetike veliku pažnju.' },
    { topic: 'vucic', seconds: 5.08, text: 'Tako to radi predsednik Vlade Republike Srbije, gospodin Vučić.' },
    { topic: 'students', seconds: 3.08, text: 'Zloupotrebljeni su studenti, naša deca.' },
    { topic: 'works', seconds: 1.24, text: 'E, to je problem.' },
    { topic: 'cafe', seconds: 4.92, text: 'To i vi priznate u razgovoru sa mnom u četiri oka, ili na kafi kad se nađemo.' },
    { topic: 'fight', seconds: 1.96, text: 'Bog neka mu je na pomoći.' },
    { topic: 'transit', seconds: 7.26, text: 'Saobraćaj nije samo osnovni činilac razvoja naše zemlje nego je integrativni činilac društva u celini.' },
    { topic: 'hurt', seconds: 1.56, text: 'Znate šta je govnar?' },
    { topic: 'cafe', recording: 'cafe-kafa', seconds: 1.34, text: 'Idemo na kafu gde god hoćete.' },
    { topic: 'works', recording: 'works-rad', seconds: 1.18, text: 'Nema tu rada.' },
    { topic: 'fight', recording: 'fight-sramota', seconds: 1.14, text: 'To je sramota.' },
    { topic: 'transit', recording: 'transit-strpljenje', seconds: 0.92, text: 'Imam strpljenja.' },
  ],
  caci: [
    { topic: 'street', seconds: 5.06, text: 'Dakle, imate samo taj jedan mali uslov, da nas pobedite na izborima.' },
    { topic: 'ana', seconds: 2.2, text: 'Hvala što podržavate tu politiku.' },
    { topic: 'vucic', seconds: 6.92, text: 'To je jedan model uspešne spoljne i bezbednosne politike koju je promovisao Aleksandar Vučić.' },
    { topic: 'students', seconds: 2.24, text: 'Što tada niste blokirali Skupštinu Srbije?' },
    { topic: 'works', seconds: 3.4, text: 'Jel se to zove ispunjavanje predizbornih obećanja.' },
    { topic: 'cafe', seconds: 1.47, text: 'Cigarete, kafa, benzin.' },
    { topic: 'fight', seconds: 2.7, text: 'Kako te nije sramota čoveče, bre?' },
    { topic: 'police', seconds: 4.68, text: 'Imamo mnogo veći stepen bezbednosti za naše građane.' },
    { topic: 'cafe', recording: 'cafe-dinar', seconds: 1.08, text: 'Sve u dinar.' },
    { topic: 'works', recording: 'works-pare', seconds: 1.16, text: 'Od čijih para?' },
    { topic: 'fight', recording: 'fight-sram', seconds: 1.28, text: 'Sram te bilo.' },
    { topic: 'transit', seconds: 0.94, text: 'To košta.' },
    { topic: 'transit', recording: 'transit-novac', seconds: 1.22, text: 'Gde je taj novac?' },
  ],
  student: [
    { topic: 'street', seconds: 5.68, text: 'Ne mogu jedna pravila da važe za nas, a sva druga pravila za vas.' },
    { topic: 'ana', seconds: 1.2, text: 'Prvo, gde to piše?' },
    { topic: 'vucic', seconds: 2.46, text: 'Na osnovu kojih kriterijuma će odlučivati?' },
    { topic: 'students', seconds: 5.4, text: 'To nema veze sa vama, ima veze sa tim da ćemo mi školovati ljude koji neće imati gde da rade.' },
    { topic: 'works', seconds: 2.44, text: 'Kakvi su uslovi u kojima oni rade?' },
    { topic: 'cafe', seconds: 0.9, text: 'Hvala vam.' },
    { topic: 'fight', seconds: 2.74, text: 'To nemate pravo da radite, što sada radite.' },
    { topic: 'police', seconds: 6.2, text: 'Molim vas da reagujete i da izreknete kaznu koja je za tako nešto i predviđena.' },
    { topic: 'transit', seconds: 2.08, text: 'Kako će to da funkcioniše?' },
    { topic: 'cafe', recording: 'cafe-razumevanje', seconds: 1.48, text: 'Imam ja razumevanja.' },
    { topic: 'works', recording: 'works-pitanja', seconds: 1.56, text: 'Imam dva pitanja.' },
    { topic: 'fight', recording: 'fight-reakcija', seconds: 1.68, text: 'Nije lepo to raditi.' },
    { topic: 'transit', recording: 'transit-cene', seconds: 1.98, text: 'Kako će se određivati cene?' },
  ],
};

export function getPlayerRemark(character, index) {
  if (!Object.hasOwn(playerRemarks, character) || !Number.isInteger(index)) return;
  const line = playerRemarks[character][index];
  if (line) return { ...line, clip: `parliament/${character}-${line.recording ?? line.topic}` };
}

export const remarkRadius = 18;
export const remarkCooldownMs = 3600;

// Speak once per encounter. Staying at a café or stopping at a traffic light
// shouldn't restart the same line when its timer runs out.
export function createRemarkReactions(lines, random = Math.random) {
  const variants = new Map();
  for (const [index, line] of lines.entries()) {
    if (!variants.has(line.topic)) variants.set(line.topic, []);
    variants.get(line.topic).push(index);
  }
  const nextVariant = new Map();
  const spoken = new Set();
  const repeatAfter = new Map();
  let next = 0;
  return {
    update(topics, now, say) {
      for (const topic of spoken) if (!topics.includes(topic)) spoken.delete(topic);
      if (now < next) return;
      for (const topic of topics) {
        if (spoken.has(topic) || now < (repeatAfter.get(topic) ?? 0)) continue;
        const choices = variants.get(topic);
        if (!choices) continue;
        const variant = nextVariant.get(topic) ?? Math.floor(random() * choices.length);
        if (!say(choices[variant])) continue;
        nextVariant.set(topic, (variant + 1) % choices.length);
        spoken.add(topic);
        repeatAfter.set(topic, topic === 'street' ? Infinity : now + 180000);
        next = now + 16000;
        return;
      }
    },
  };
}
