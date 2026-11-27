const caci = {
  coffee: 'Jednu kratku, da se razbudim. U parku je noćna smena, a moj ispit je uvek sledeće nedelje.',
  greet: 'E, je l’ znaš kad vraćaju nastavu? Nemoj opet da mi pošalješ konferenciju. Samo datum.',
  shrug: 'Imam izjavu, spisak dežurstava i punjač. Samo indeks nisam poneo.',
  horn: 'Pustite me da prođem. Blokadu mogu da trpim, samo kad je naša.',
  politics: 'Hoću da se vratim na fakultet. To sam rekao i pred kamerom. Posle sam tri sata čekao da me puste s dežurstva.',
  intro: 'Ako ima kamera, recite mi gde da stanem. Ako je stvarno posao, recite mi šta treba da uradim.',
  reply: 'Dobro. Za kameru je gotovo. A ko ostaje da stvarno završi posao?',
};
const student = {
  coffee: 'Dve domaće, molim. Za treću se još dogovaramo na plenumu.',
  greet: 'Ćao! Ako kod vas fali zebra, daj mi ulicu i broj. U mojoj svesci još ima mesta.',
  shrug: 'Upisala sam ulicu, datum i ko je bio tu. Sad da nađem stranu na kojoj sam to upisala.',
  horn: 'Samo da oslobodimo prelaz, ljudi. Tu neko čeka da pređe.',
  politics: 'Možemo da se ne slažemo. Hajde prvo da vidimo dokumenta. Onda ćemo bar da se svađamo oko iste stvari.',
  intro: 'Pre nego što krenemo, recite mi šta tačno treba da uradim. Zapisujem, da posle svi imamo isti dogovor.',
  reply: 'Upisala sam šta je urađeno. Ako se izveštaj ne slaže, možemo zajedno još jednom da prođemo.',
};

export const characterLines = { caci, student };

export const studentSceneVariants = {
  caci: {
    0: [
      ['miki', 'Čestitam na izborima. Okej, došao sam. Hoćete li prvo da me pitate što sam bio u Pionirskom?'],
      ['milica', 'Prvo da te pitam možeš li da doneseš kutiju s beleškama. Kod ulaza je. Za ostalo imamo vremena.'],
    ],
    2: [
      ['milica', 'To su prijave pešačkih prelaza. Komšije su zapisale gde im treba pomoć. Pogledaj ovu kod škole.'],
      ['miki', 'Kod nas u parku spisak je bio ko kad dežura pred kamerom. Ovde se bar zna zašto sam došao.'],
      ['milica', 'Sutra idemo do škole da proverimo. Možeš s nama ako hoćeš.'],
      ['miki', 'Mogu. I kafu ću da donesem. Za to mi valjda ne treba izjava.'],
    ],
  },
  student: {
    0: [
      ['miki', 'Milice, dobili smo izbore, a još radimo za istim stolom. Gde su beleške s terena?'],
      ['milica', 'Kod ulaza, u jednoj kutiji. Donesi ih ovamo, pa da proverimo šta smo obećali komšijama.'],
    ],
    2: [
      ['milica', 'Tri prijave za isti prelaz. Jedna je od žene koja gura kolica do škole.'],
      ['miki', 'Onda sutra tamo. Ti ponesi zapisnik, ja ću da merim koliko se čeka. I da pitam nju gde zapravo prelazi.'],
      ['milica', 'Važi. Samo nemoj opet da zakažeš sastanak u osam ujutru.'],
      ['miki', 'Devet i pet. Da ne bude da smo se dogovorile bez rasprave.'],
    ],
  },
};

export const characterClip = (character, key) => `character-${character}-${key}`;
export const characterSceneClip = (character, stage, index) => characterClip(character, `park-${stage + 1}-${index + 1}`);

export function voiceClipFor(character, speaker, clip) {
  return speaker === 'miki' && characterLines[character] ? characterClip(character, clip) : clip;
}

const studentSharedLines = {
  'courier-call-2': 'Važi. Ako pita, već sam krenula.',
  'rasprava-heckle-1': 'Nemojte sad da stanete, taman sam ugasila radio.',
  'miki-dashboard-oil-1': 'Ulje, a? Juče sam ga gledala. Bilo je tu.',
  'miki-view-gardos-1': 'Kao klinka sam trčala do kule. Sad znam i redosled klupa.',
  'miki-view-avala-1': 'Dođem da vidim dokle se vidi. Posle pola sata gledam samo gde sam parkirala.',
};

export function playerLineFor(character, clip, text) {
  return character === 'student' ? studentSharedLines[clip] ?? text : text;
}
