export const studentChapter = {
  id: 'students', name: 'Milica', boardName: 'Milica and the students', title: 'Posle vesti',
  area: 'Studentski trg', start: [-38, -153], actor: [-20.8, -179.5], color: '#3e7668', prop: 'student-table',
  summary: 'Help the students make sense of where neighbours need safer crossings. Bring their notes to Milica and stay to hear what they’ve been doing.',
  outcome: 'Milica has the notes the students need to check crossings.',
  stages: [
    { kind: 'talk', label: 'Talk to Milica', exchange: [
      ['miki', 'Milice, čestitam. Studentska lista je dobila izbore. A ti još sediš na istoj klupi.'],
      ['milica', 'Pa klupa radi. Nama fali kutija s beleškama. Kod ulaza je. Hoćete da pomognete?'],
    ] },
    { kind: 'carry', at: [-15.5, -189], to: 'fixture', object: 'papers', placard: 'BELEŠKE',
      label: 'Pick up notes', dropLabel: 'Set notes on table',
      hint: 'Pick up the box of notes by the path.', carryHint: 'Carry the notes back to Milica’s table.' },
    { kind: 'talk', label: 'Stay and talk', exchange: [
      ['milica', 'Jeste li videli šta ste dovezli? Spisak pešačkih prelaza. Ljudi su išli od ulice do ulice i zapisivali šta nedostaje.'],
      ['miki', 'Radio sam za njih. U izveštajima sve završeno, a na ulici niko da pita kako ljudi prelaze.'],
      ['miki', 'Bio sam ubeđen da vam neko govori šta da mislite. Posle sam se setio odakle meni sve ono što sam pričao.'],
      ['milica', 'Hoćete da ostanete? Imam još jednu stolicu.'],
      ['miki', 'Ostaću. Ti pričaj, ja sipam kafu. Na televiziji je uvek bilo obrnuto.'],
    ] },
  ],
};

export const studentUnlock = 3;

export function mikiStoryPhase(jobCount, metStudents) {
  if (metStudents) return 'with-students';
  if (jobCount === 0) return 'loyal';
  if (jobCount === 1) return 'doubt';
  if (jobCount < studentUnlock) return 'listening';
  return 'ready';
}

export const mikiOpeners = {
  loyal: 'Ja Vučiću verujem. Kad čovek godinama sluša da sve propada, znači mu da neko kaže šta ćemo sutra da radimo.',
  doubt: 'Ja njega još podržavam. Samo drugi put hoću da vidim šta treba da uradim pre nego što me snime.',
  listening: 'Pre sam mislio da su studenti samo glasni. A otkad radim ove poslove, više me zanima šta su hteli da kažu.',
  ready: 'Pre sam sve gledao u vestima. Sad sam bio tamo. To mi se nekako ne slaže.',
  'with-students': 'Slušam vas. Posle imam kafu s Milicom. Tamo bar stignem i ja da završim rečenicu.',
};

export const mikiDebriefs = {
  vucicevic: 'Bio sam ponosan što sam uradio posao na vreme. Sad se pitam zašto naslov nije mogao da sačeka vest.',
  brnabic: 'Tri šaltera da uštedimo jedan odlazak. Da ovako naplaćujem vožnju, meni bi prvom uzeli dozvolu.',
  vucic: 'Na tabli dva minuta, u jugu tri semafora. Da sam hteo da završim na vreme, trebalo je da krenem ispred table.',
  bakarec: 'Deda me učio da gledam kuda pokazuje tabla. Nije me učio da gledam slajd da proverim tablu.',
  jovanov: 'Tražio sam zebru. U zapisniku sam dobio dve reči. Nije isto, iako su bar obe moje.',
  radeta: 'Ovoliko papira za klupu. Onaj što stvarno sedi na njoj još čeka da ga neko pita kakva je.',
  seselj: 'Dva sanduka, oba o tome šta je bilo. Možda da pitam onu decu šta misle da će biti.',
};

export const mikiStoryCoffee = {
  loyal: 'Jednu domaću. I pusti ono obraćanje ako počne. Možeš ti o Vučiću šta hoćeš, ja mu verujem.',
  doubt: 'Kafu, molim te. Ostavi vesti malo tiše. Bio sam tamo danas, čujem da drugačije pričaju.',
  listening: 'Kafu. I ako dođu oni studenti, ostavi im ove stolice. Da čujem jednom njih, bez studija.',
  ready: 'Dve domaće. Jedna za mene, druga kad stigne Milica. Rekla mi je da svratim do parka.',
  'with-students': 'Dve domaće. Jednu nosim studentima. Pokazali su mi spisak prelaza. Sutra idemo da vidimo još dva.',
};

export const mikiPoliticalReplies = {
  loyal: 'Ja Vučića slušam svaki dan. Znam šta je obećao. I, iskreno, meni znači što neko ima plan.',
  doubt: 'I dalje ga podržavam. Samo, bio sam na jednom od tih poslova. U vestima mnogo bolje izgleda.',
  listening: 'Za studente sam mislio da samo dižu buku. Sad bih voleo da ih čujem bez onoga što pričaju o njima.',
  ready: 'Slušao sam i ja sve to. Sad mi je lakše da odem do parka i pitam studente šta su videli.',
  'with-students': 'Znaš i sam za koga sam bio. Sad s ovim klincima obilazim prelaze. Hoćeš s nama? Ponesi olovku.',
};

export const mikiStoryClip = (kind, id) => `miki-story-${kind}-${id}`;
