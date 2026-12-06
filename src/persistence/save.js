// Save/load: versioned JSON snapshots with integrity checksums and migrations. The browser layer (ui/storage.js)
// stores them in IndexedDB (gzip-compressed when CompressionStream exists) with slot rotation and atomic writes.
import { SAVE_VERSION } from '../sim/newgame.js';
import { hashString } from '../core/rng.js';
import { generateFlag, flagKey } from '../data/flags.js';
import { refillFreeGarrisons } from '../military/freegarrison.js';

export const MIGRATIONS = {
  // example: 0 -> 1 (pre-release saves without colonyMissions/coalitions)
  0: (s) => { s.colonyMissions = s.colonyMissions || []; s.coalitions = s.coalitions || []; s.version = 1; return s; },
  // 1 -> 2 (patch 1.1): kingdom flags and the new 1.1 state fields
  1: (s) => { migrate1to2(s); s.version = 2; return s; },
};
export function migrate1to2(s) {
  const taken = new Set();
  for (const k of s.kingdoms) { if (!k.flag) k.flag = generateFlag(s.seed, k.id, taken); else taken.add(flagKey(k.flag)); }
  refillFreeGarrisons(s, true); // 1.1 free building garrisons
  for (const p of s.provinces) if (p.nobles == null) p.nobles = Math.round(p.pop * 0.03); // population strata
}
export function serialize(state) {
  const { diffParams, _cache, _ncache, ...rest } = state; // derived caches, not saved
  const body = JSON.stringify(rest);
  return JSON.stringify({ format: 'imperium-save', version: state.version, checksum: hashString(body), savedAt: Date.now(), day: state.day, body });
}
export function deserialize(text) {
  let wrapper;
  try { wrapper = JSON.parse(text); } catch { throw new Error('Save file is not valid JSON.'); }
  if (wrapper.format !== 'imperium-save') throw new Error('Not an Imperium save file.');
  if (hashString(wrapper.body) !== wrapper.checksum) throw new Error('Save file is corrupted (checksum mismatch).');
  let state = JSON.parse(wrapper.body);
  let v = state.version ?? 0;
  while (v < SAVE_VERSION) { const m = MIGRATIONS[v]; if (!m) throw new Error(`No migration from save version ${v}.`); state = m(state); v = state.version; }
  if (v > SAVE_VERSION) throw new Error(`Save is from a newer version (${v}).`);
  validate(state);
  return state;
}
/** Structural integrity checks. Throws on corruption that would break the game. */
export function validate(state) {
  const errs = [];
  if (!Array.isArray(state.provinces) || !Array.isArray(state.kingdoms)) errs.push('missing provinces/kingdoms');
  for (const k of state.kingdoms) {
    if (!k.alive) continue;
    for (const pid of k.provinces) if (state.provinces[pid]?.owner !== k.id) errs.push(`province ${pid} ownership mismatch for kingdom ${k.id}`);
    if (k.provinces.length && !k.provinces.includes(k.capital)) errs.push(`kingdom ${k.id} capital not owned`);
    if (!state.chars[k.rulerId]) errs.push(`kingdom ${k.id} has no ruler`);
    for (const r in k.res) if (!Number.isFinite(k.res[r])) errs.push(`kingdom ${k.id} resource ${r} is not finite`);
  }
  for (const p of state.provinces) if (p.owner !== null && !state.kingdoms[p.owner]?.provinces.includes(p.id)) errs.push(`province ${p.id} owner list mismatch`);
  for (const id in state.armies) { const a = state.armies[id]; if (!state.provinces[a.loc]) errs.push(`army ${id} bad location`); for (const t in a.units) if (!Number.isFinite(a.units[t]) || a.units[t] < 0) errs.push(`army ${id} bad unit count`); }
  if (errs.length) { const e = new Error('Save validation failed: ' + errs.slice(0, 5).join('; ')); e.errors = errs; throw e; }
  return true;
}
