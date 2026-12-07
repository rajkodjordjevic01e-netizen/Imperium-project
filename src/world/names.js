// Procedural name generation from syllable sets. All names are generated, none are taken from the original game.
import { nameSetOf } from '../data/cultures.js';
const CULTURES = {
  north: { pre: ['Ska', 'Thor', 'Ul', 'Hal', 'Bjor', 'Fen', 'Rav', 'Grim', 'Sig', 'Vald', 'Hed', 'Ey', 'Jor', 'Kar'], mid: ['', 'ra', 'en', 'lo', 'vi', 'ga', 'th'], suf: ['heim', 'mark', 'vik', 'gard', 'stad', 'fjell', 'by', 'nes'],
    male: ['Ragnar', 'Eirik', 'Halvard', 'Sten', 'Torvald', 'Ulf', 'Sigurd', 'Bjarne', 'Arne', 'Leif', 'Gunnar', 'Ivar', 'Knut', 'Orm'], female: ['Astrid', 'Sigrid', 'Ingrid', 'Ragna', 'Thyra', 'Gudrun', 'Helga', 'Solveig', 'Ylva', 'Runa', 'Dagny', 'Freydis'] },
  west: { pre: ['Al', 'Bre', 'Cor', 'Dun', 'Ell', 'Gal', 'Mor', 'Tav', 'Wen', 'Lan', 'Car', 'Aber', 'Glen', 'Ros'], mid: ['', 'wy', 'an', 'el', 'ar', 'on', 'is'], suf: ['wick', 'ford', 'mere', 'ham', 'ton', 'more', 'dale', 'shire', 'wyn'],
    male: ['Aldric', 'Bran', 'Cedric', 'Duncan', 'Edwin', 'Gareth', 'Owain', 'Rowan', 'Tristan', 'Alaric', 'Edmund', 'Hugh', 'Percival', 'Osric'], female: ['Aelith', 'Bronwen', 'Cwen', 'Elspeth', 'Gwenna', 'Isolde', 'Maud', 'Rowena', 'Edith', 'Morwen', 'Ysolde', 'Aveline'] },
  south: { pre: ['Val', 'Mon', 'Cas', 'Ser', 'Lor', 'Ver', 'Ara', 'Sol', 'Pal', 'Tar', 'Bel', 'Cor', 'Esp', 'Mar'], mid: ['', 'en', 'ad', 'ri', 'el', 'on', 'ta'], suf: ['ona', 'ezza', 'ano', 'ia', 'oro', 'enza', 'ara', 'ino', 'esa'],
    male: ['Alfonso', 'Bertran', 'Dario', 'Enzo', 'Fernan', 'Lucan', 'Marco', 'Ramiro', 'Tancredo', 'Vidal', 'Rodrigo', 'Silvano', 'Aurelio', 'Matteo'], female: ['Aldonza', 'Beatriz', 'Constanza', 'Elvira', 'Isabeau', 'Lucia', 'Mencia', 'Sancha', 'Urraca', 'Violante', 'Leonor', 'Teresa'] },
  east: { pre: ['Vel', 'Zor', 'Bor', 'Mir', 'Rad', 'Slav', 'Drag', 'Kras', 'Vol', 'Pol', 'Tver', 'Yar', 'Lub', 'Ost'], mid: ['', 'o', 'a', 'ne', 'ra', 'go', 'mi'], suf: ['grad', 'ov', 'ava', 'insk', 'ice', 'ograd', 'ny', 'dol', 'ets'],
    male: ['Borislav', 'Dragomir', 'Mstislav', 'Radomir', 'Svetopolk', 'Vladan', 'Yaromir', 'Bogdan', 'Zoran', 'Miroslav', 'Stanimir', 'Dobran', 'Velimir', 'Lubomir'], female: ['Dobrava', 'Ludmila', 'Milena', 'Radoslava', 'Svetlana', 'Vesna', 'Zorana', 'Bozena', 'Dragana', 'Jelena', 'Mira', 'Snezana'] },
  steppe: { pre: ['Kha', 'Tem', 'Bat', 'Ork', 'Sar', 'Tol', 'Ag', 'Kur', 'Ula', 'Ber', 'Tu', 'Jal', 'Ken', 'Qar'], mid: ['', 'ai', 'un', 'ar', 'ul', 'en', 'ka'], suf: ['khan', 'tai', 'kar', 'ul', 'tash', 'gan', 'mir', 'stan', 'kent'],
    male: ['Arslan', 'Batu', 'Kaidu', 'Mengu', 'Orda', 'Temur', 'Toghrul', 'Kuchlug', 'Berke', 'Nogai', 'Jochi', 'Ilkhan', 'Subutai', 'Altan'], female: ['Aigerim', 'Borte', 'Khutulun', 'Sorgha', 'Toregene', 'Altani', 'Chabi', 'Oghul', 'Saran', 'Yesui', 'Ebegei', 'Nomin'] },
};
export const CULTURE_IDS = Object.keys(CULTURES);
const TITLES = ['Kingdom', 'Duchy', 'Principality', 'Realm', 'Grand Duchy', 'March', 'Crown', 'Dominion'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function placeName(rng, culture) {
  const c = CULTURES[nameSetOf(culture)] || CULTURES.west;
  return cap(rng.pick(c.pre) + rng.pick(c.mid) + rng.pick(c.suf));
}
export function kingdomName(rng, culture, used) {
  for (let i = 0; i < 50; i++) {
    const base = placeName(rng, culture);
    const name = `${rng.pick(TITLES)} of ${base}`;
    if (!used.has(base)) { used.add(base); return { name, short: base }; }
  }
  const base = placeName(rng, culture) + used.size; used.add(base); return { name: 'Realm of ' + base, short: base };
}
export function dynastyName(rng, culture) {
  const c = CULTURES[nameSetOf(culture)] || CULTURES.west;
  return 'House ' + cap(rng.pick(c.pre) + rng.pick(['ard', 'ing', 'ell', 'ov', 'ez', 'an', 'or', 'ik']));
}
export function personName(rng, culture, gender) {
  const c = CULTURES[nameSetOf(culture)] || CULTURES.west;
  return rng.pick(gender === 'f' ? c.female : c.male);
}
export function barbarianName(rng, kind) {
  const a = ['Ashen', 'Black', 'Howling', 'Red', 'Iron', 'Wild', 'Bone', 'Storm', 'Wolf', 'Raven', 'Grey', 'Blood'];
  const b = { raiders: 'Raiders', horde: 'Horde', tribe: 'Tribe', slavers: 'Slavers' }[kind] || 'Clan';
  return `${rng.pick(a)} ${rng.pick(['Hill', 'Fang', 'Marsh', 'Spear', 'Moon', 'Skull', 'Tusk', 'Antler'])} ${b}`;
}
