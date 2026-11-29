import { garage } from './vehicles.js';

export const playerCharacters = {
  miki: {
    label: 'Komšija', asset: 'player', accent: '#bda377',
    description: 'A gruff Dorćol neighbour in his fifties. Swears at the road, worries when someone gets hurt and repeats what he hears on TV. Backs Vučić and Brnabić. Calls the protesters “blokaderi”.',
  },
  caci: {
    label: 'Ćaci', asset: 'caci', accent: '#a77870',
    description: 'A confrontational SNS loyalist. Counts every dinar, keeps score at elections and takes criticism of the party personally.',
  },
  student: {
    label: 'Student', asset: 'student', accent: '#86b7a3',
    description: 'A young centre-left student organiser. Keeps a plenum notebook, notices working conditions and asks who made the rules.',
  },
};

export const playerNameLimit = 22;
export const playerProfileKey = 'belgrade-drive.player-profile';

export function playerName(value) {
  const clean = (typeof value === 'string' ? value : '').normalize('NFKC')
    .replace(/[^\p{L}\p{N}\p{M} ._'-]/gu, '').replace(/ +/g, ' ').trim();
  const truncated = Array.from(clean).slice(0, playerNameLimit).join('').trimEnd();
  return /[\p{L}\p{N}]/u.test(truncated) ? truncated : '';
}

export function validCharacter(value) {
  return typeof value === 'string' && Object.hasOwn(playerCharacters, value);
}

export function readPlayerProfile(storage) {
  try {
    const saved = JSON.parse(storage.getItem(playerProfileKey));
    const name = playerName(saved?.name);
    if (name && validCharacter(saved.character)) {
      const profile = { name, character: saved.character, carModel: garage.includes(saved.carModel) ? saved.carModel : 'yugo' };
      if (saved.firstRide === 'drive' || saved.firstRide === 'meet') profile.firstRide = saved.firstRide;
      return profile;
    }
  } catch { /* A blocked or malformed save opens character setup. */ }
}
