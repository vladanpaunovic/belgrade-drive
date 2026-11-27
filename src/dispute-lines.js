export const disputeLines = {
  elections: [
    ['branka', 'Opet izbori. Ajde jednom da na listiću zaokružim autobus koji stvarno stiže.'],
    ['dule', 'Ti bi i na biračkom mestu pitala je l’ ide preko Zelenjaka.'],
  ],
  assembly: [
    ['branka', 'Gledala sam Skupštinu. Posle toliko rasprave ni za kafu se nisu dogovorili.'],
    ['dule', 'Pa ti si juče zakazala kućni savet zbog otirača, molim te.'],
  ],
  politics: [
    ['branka', 'Čitaš li vesti? Svako ima plan za celu zemlju, a nama lift stoji od petka.'],
    ['dule', 'Lift je stao jer si gurala zamrzivač na treći, Branka.'],
  ],
  detour: [
    ['dule', 'Opet menjaju trasu. Uđem kod kuće, izađem kod bivše tašte.'],
    ['branka', 'Piše na obaveštenju, Dule. Ti čitaš samo kad piše akcija.'],
  ],
  parking: [
    ['dule', 'Četiri kruga tražim parking, a ovaj mi kaže da je stao samo na minut.'],
    ['branka', 'Tvoj minut pred pekarom traje od bureka do punjenja trafike.'],
  ],
  heckle: [
    ['miki', 'Nemojte sad da stanete, taman sam ugasio radio.'],
    ['dule', 'Ajde, ti si mi još falio.'],
  ],
  calm: [
    ['miki', 'Ajde, bre. Sednite na kafu. Ko prvi spomene politiku, plaća obe.'],
    ['branka', 'Može. Al’ neka on pomeri kola.'],
  ],
  escalate: [['dule', 'Dobro, bre, skloni se malo!']],
  settle: [['branka', 'Dosta, bre, gleda nas cela ulica.']],
};

export const disputeSpeakers = { branka: 'Branka', dule: 'Dule' };
export const disputeClip = (scene, index) => `rasprava-${scene}-${index + 1}`;
