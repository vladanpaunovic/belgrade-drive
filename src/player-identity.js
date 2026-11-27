import { garage } from './vehicles.js';

export const playerCharacters = {
  miki: {
    label: 'Komšija', asset: 'player', accent: '#bda377',
    description: 'Earn your living driving around Belgrade. See how your faith in Vučić changes once you take jobs for his circle.',
  },
  caci: {
    label: 'Ćaci', asset: 'caci', accent: '#a77870',
    description: 'Play a Pionirski park regular who wants exams back. See who sticks around to work after the cameras leave.',
  },
  student: {
    label: 'Student', asset: 'student', accent: '#86b7a3',
    description: 'Play a university organiser and help turn neighbours’ complaints into a list of crossings to check on foot.',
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
      return { name, character: saved.character, carModel: garage.includes(saved.carModel) ? saved.carModel : 'yugo' };
    }
  } catch { /* A blocked or malformed save opens character setup. */ }
}
