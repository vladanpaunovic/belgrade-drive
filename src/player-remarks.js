export const playerRemarks = {
  miki: [
    'Ovaj grad poznajem po zvuku. Kad autobus zakoči, znam i na kom je semaforu.',
    'Vučiću verujem. Kad mi neko kaže da ugasim televizor, prvo pitam čije vesti on gleda.',
    'Red mora da postoji. Ne može svako da zatvori ulicu čim mu nešto nije po volji.',
    'Meni je ispred zgrade rupa od proleća. Za to mogu i svoje da pitam.',
  ],
  caci: [
    'Daj najjeftiniju kafu. Bakšiš nek ostavi onaj što me je zvao u smenu.',
    'Meni stranka plaća dnevnicu. Donesu sendvič, slikam se kad treba. Za svoje sam tu i kad kasni uplata.',
    'SNS mi je dao mesto za stolom. Od ovih drugih sam dobio samo pametovanje.',
    'Kad pljuju SNS, ja se prvi zakačim. Jednom sam se i potukao zbog stranke. Šef mi posle nije ni čestitao.',
  ],
  student: [
    'Danas sam ponela dve olovke. Na plenumu uvek neko kaže da će doneti svoju.',
    'Za mene je stvar prosta. Javni prevoz, dostupno školovanje i isti zakon za sve.',
    'Možeš da glasaš kako hoćeš. Samo hoću da mogu da pročitam ugovor koji smo svi platili.',
    'Kapiram zašto se ljutiš. Hajde da se čujemo do kraja, pa da vidimo oko čega možemo da se dogovorimo.',
  ],
};

export function getPlayerRemark(character, index) {
  if (!Object.hasOwn(playerRemarks, character) || !Number.isInteger(index)) return;
  const text = playerRemarks[character][index];
  if (text) return { text, clip: `remark-${character}-${index + 1}` };
}

export const remarkRadius = 18;
export const remarkCooldownMs = 3600;
