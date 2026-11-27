export const neighborhoodLines = {
  tickets: [
    ['jelena', 'Kupila sam dve karte za Kinoteku, a zovu me u salu. Odnesi ih tati. Kod Dositeja je.'],
    ['jelena', 'Ako kaže da mu se ne ide, samo ga pitaj koji red.'],
  ],
  invite: [
    ['rade', 'Četvrti, do prolaza. Tu je Mira sedela. Prvi put sam joj rekao da se pomeri. Posle sam joj čuvao mesto četrdeset godina.'],
    ['rade', 'Dobro, idem. Idi ti do Luke, da nam pričuva mesta. Ja ću kroz park.'],
  ],
  reserve: [
    ['luka', 'Rade? Njemu čuvam četvrti red još otkad sam došao ovde. Je l’ još tvrdi da ne voli da kasni?'],
    ['luka', 'Mesta su vaša. Ako hoćeš da mu praviš društvo, sačekaj ga kod plakata.'],
  ],
  together: [
    ['rade', 'Evo ti do prolaza. Ne moraš da znaš film. Samo nemoj da mi kažeš kako se završava.'],
    ['miki', 'Znam samo gde se sedi.'],
  ],
  alone: [
    ['luka', 'Važi. Ostaviću drugu kartu na blagajni za nekog ko je došao sam.'],
  ],
  'jelena-return': [
    ['jelena', 'On će sutra reći da je išao samo zbog tebe. Pusti ga.'],
  ],
  'rade-return': [
    ['rade', 'Sledeći put ja častim. Samo da nije premijera. Mnogo se priča pre filma.'],
  ],
  'luka-return': [
    ['luka', 'Kad dođe, pustim ga da prvi proveri salu. Kaže da je u penziji samo na papiru.'],
  ],
};

export const neighborhoodClip = (scene, index) => `komsiluk-${scene}-${index + 1}`;
