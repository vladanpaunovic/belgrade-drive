export const mikiLines = {
  coffee: [
    'Samo jednu domaću. Na poslu sam.',
    'Bez šećera. Dosta mi je slatkih obećanja.',
    'Pet minuta. Je l’ može od poslednjeg gutljaja?',
  ],
  greet: [
    'E, gde si! Je l’ i tebi danas ponedeljak?',
    'Kad ćemo na onu kafu od prošle godine?',
    'Gde si! Ne žurim. Samo kasnim.',
  ],
  check: [
    'Nije kvar. To je fabrički zvuk.',
    'Čujem te, Jugo. I meni se ne radi.',
    'Prva zapinje. Ostale rade iz inata.',
  ],
  shrug: [
    'Polako, bre. Sve ćemo stići. Negde.',
    'Imam ja plan. Samo nije kod mene.',
    'Ma snaći ćemo se. Prvo da vidim gde sam.',
  ],
  horn: [
    'Ne sviram ja. Jugo se javlja.',
    'Ajmo, ljudi. Nije svadba.',
  ],
  'impact-building': [
    'Jebote, ovaj zid!',
    'U kurac! Zid vodi.',
  ],
  'impact-tree': [
    'Jebem ti drvo!',
    'Au, jebote! Ni da mrdne.',
  ],
  'impact-vehicle': [
    'Jebote, moj branik!',
    'A u kurac, far!',
  ],
  'impact-street': [
    'Jebem ti gvožđe!',
    'Sunce ti jebem!',
  ],
  'dashboard-charge': [
    'Malo gasa, pa će i struja da krene na posao.',
    'Punjenje? Čekaj da se dogovori sam sa sobom.',
  ],
  'dashboard-oil': [
    'Ulje, a? Juče sam ga gledao. Bilo je tu.',
    'Polako, Jugo. Do majstora je nizbrdo.',
  ],
  'dashboard-brake': [
    'Ručna je dole. Pitaj lampicu, ona sve zna.',
    'Još dve lampice pa kitimo jelku.',
  ],
  'view-gardos': ['Kao klinac sam trčao do kule. Sad znam i redosled klupa.'],
  'view-genex': ['Kad se vraćam autobusom, čim vidim Geneks, stigne poruka: Jesi blizu? Tu više ne mogu da lažem.'],
  'view-avala': ['Dođem da vidim dokle se vidi. Posle pola sata gledam samo gde sam parkirao.'],
};

export const neighborLines = {
  reply: [
    'Evo, evo! Još voziš taj jugo?',
    'Kad nađeš parking, zovi i mene.',
    'Važi. Da ne bude opet dogodine.',
  ],
  horn: [
    'Čujem. Čuje i Zemun.',
    'Jesi probao samo jednom?',
  ],
  'traffic-friendly': [
    'Ma sve je u redu, komšija. Samo polako.',
    'Nema frke. Prođi kad možeš.',
  ],
  'traffic-neutral': [
    'Pazi malo, molim te.',
    'Hajde, samo da prođemo.',
  ],
  'traffic-angry-horn': [
    'Ne lezi na sirenu, jebote!',
    'Čujem te, bre! Ne mora ceo Beograd da čuje.',
  ],
  'traffic-angry': [
    'Jebote, gledaj kuda voziš!',
    'Koji ti je kurac, bre? Gledaj malo!',
    'Gde ćeš, bre?! Nije ti ovo livada!',
  ],
};

export const wrongCopy = 'Pogrešan primerak. Molim vas lepo, pročitajte šta piše na koricama.';

export function streetClip(kind, index, voice = 'miki') {
  return `${voice}-${kind}-${index + 1}`;
}

export function satireClip(episode, index) {
  return `satire-${episode}-${index + 1}`;
}
