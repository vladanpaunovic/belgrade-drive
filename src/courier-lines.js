export const courierScenes = {
  call: [
    ['vera', 'Slika je u kaseti. Žika te čeka kod Stambol kapije. Ako hoćeš jednu za sebe, ja sam kod Studentskog parka.'],
    ['miki', 'Važi. Ako pita, već sam krenuo.'],
  ],
  print: [
    ['vera', 'Uzmi i ovu. Okreni je posle. Tvoj ćale je nešto dopisao pozadi, jedva sam pročitala.'],
    ['miki', 'Ako je napisao kilometražu, ne priznajem.'],
  ],
  handoff: [
    ['zika', 'Pogledaj ti tvog ćaleta. Ja guram, on pazi da ne izgužva košulju.'],
    ['miki', 'Meni je rekao da malo troši po gradu.'],
    ['zika', 'Unuka sutra ide za Beč. Da ima nešto od kuće kad raspakuje stvari.'],
  ],
  stay: [
    ['zika', 'Znaš šta je najgore? Možda joj se tamo i svidi.'],
    ['miki', 'Pa nek joj se svidi.'],
    ['zika', 'Ma nek joj se svidi. Samo nek se javi kad stigne.'],
  ],
};

export const courierClip = (scene, line) => `courier-${scene}-${line + 1}`;
