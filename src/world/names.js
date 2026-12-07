// Procedural name generation from syllable sets. All names are generated, none are taken from the original game.
import { poolOf, MAP_CULTURE_IDS, CULTURES as NAMED } from '../data/cultures.js';
// 1.4.2: name pools live with each culture in src/data/cultures.js (place syllables, given names, dynasty endings).
export const CULTURE_IDS = MAP_CULTURE_IDS;
const TITLES = ['Kingdom', 'Duchy', 'Principality', 'Realm', 'Grand Duchy', 'March', 'Crown', 'Dominion'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** 1.4.2: join syllables cleanly (no doubled vowels from the seams, no three vowels in a row). */
const smooth = (s) => s.replace(/([aeiou])\1+/gi, '$1').replace(/([aeiou])[aeiou]([aeiou])/gi, '$1$2');

export function placeName(rng, culture) {
  const c = poolOf(culture);
  const raw = rng.pick(c.pre) + rng.pick(c.mid) + rng.pick(c.suf);
  return cap(culture === 'kalevan' ? raw : smooth(raw));
}
export function kingdomName(rng, culture, used) {
  for (let i = 0; i < 50; i++) {
    const base = placeName(rng, culture);
    const words = poolOf(culture).realm || TITLES;
    const name = `${rng.pick(rng.chance(0.6) ? words : TITLES)} of ${base}`;
    if (!used.has(base)) { used.add(base); return { name, short: base }; }
  }
  const base = placeName(rng, culture) + used.size; used.add(base); return { name: 'Realm of ' + base, short: base };
}
export function dynastyName(rng, culture) {
  const c = poolOf(culture);
  return 'House ' + cap(rng.pick(c.pre) + rng.pick(c.dyn || ['ard', 'ing', 'ell', 'an']));
}
export function personName(rng, culture, gender) {
  const c = poolOf(culture);
  return rng.pick(gender === 'f' ? c.female : c.male);
}
export function barbarianName(rng, kind) {
  const a = ['Ashen', 'Black', 'Howling', 'Red', 'Iron', 'Wild', 'Bone', 'Storm', 'Wolf', 'Raven', 'Grey', 'Blood'];
  const b = { raiders: 'Raiders', horde: 'Horde', tribe: 'Tribe', slavers: 'Slavers' }[kind] || 'Clan';
  return `${rng.pick(a)} ${rng.pick(['Hill', 'Fang', 'Marsh', 'Spear', 'Moon', 'Skull', 'Tusk', 'Antler'])} ${b}`;
}
/** 1.4.2: steppe tribe names from the Tarkhai pool ("the Karatash Horde"). */
export function tribeName(rng, kind) {
  const c = NAMED.tarkhai.pool; const b = { raiders: 'Raiders', horde: 'Horde', tribe: 'Clan', slavers: 'Riders' }[kind] || 'Clan';
  return `${cap(smooth(rng.pick(c.pre) + rng.pick(c.mid) + rng.pick(c.suf)))} ${b}`;
}
