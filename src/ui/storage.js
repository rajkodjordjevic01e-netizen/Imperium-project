// IndexedDB save slots with gzip compression (CompressionStream), atomic writes (write temp record, then swap),
// rotating autosaves, and file export/import.
import { serialize, deserialize } from '../persistence/save.js';
import { fmtDate } from '../core/util.js';

const DB = 'imperium', STORE = 'saves';
function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(STORE, mode); const st = t.objectStore(STORE); const out = fn(st); t.oncomplete = () => res(out?.result ?? out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); }
async function gzip(text) {
  if (typeof CompressionStream === 'undefined') return { z: false, data: text };
  const s = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return { z: true, data: await new Response(s).arrayBuffer() };
}
async function gunzip(rec) {
  if (!rec.z) return rec.data;
  const s = new Blob([rec.data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(s).text();
}
export async function saveToSlot(state, slot, label) {
  const text = serialize(state);
  const packed = await gzip(text);
  const k = state.playerId != null ? state.kingdoms[state.playerId] : null;
  const meta = { slot, label: label || slot, day: state.day, date: fmtDate(state.day), realm: k ? k.name : 'Observer', seed: state.seed, savedAt: Date.now(), size: text.length };
  // atomic: write to a temp key first, then commit both data and meta in one transaction
  await tx('readwrite', (st) => st.put({ ...packed, meta }, '__tmp__'));
  await tx('readwrite', (st) => { st.put({ ...packed, meta }, 'slot:' + slot); st.delete('__tmp__'); });
  return meta;
}
export async function listSlots() {
  const all = await tx('readonly', (st) => st.getAll());
  const keys = await tx('readonly', (st) => st.getAllKeys());
  return keys.map((k, i) => ({ key: k, ...all[i].meta })).filter((m) => String(m.key).startsWith('slot:')).sort((a, b) => b.savedAt - a.savedAt);
}
export async function loadSlot(slot) {
  const rec = await tx('readonly', (st) => st.get('slot:' + slot));
  if (!rec) throw new Error('Save slot not found.');
  return deserialize(await gunzip(rec));
}
export async function deleteSlot(slot) { await tx('readwrite', (st) => st.delete('slot:' + slot)); }
export async function autosave(state, n = 3) {
  const idx = (Math.floor(state.day / 30) % n);
  return saveToSlot(state, 'autosave-' + (idx + 1), 'Autosave ' + (idx + 1));
}
export function exportFile(state) {
  const blob = new Blob([serialize(state)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `imperium-${state.seed}-${state.day}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function importFile() {
  return new Promise((res, rej) => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
    inp.onchange = async () => { try { res(deserialize(await inp.files[0].text())); } catch (e) { rej(e); } };
    inp.click();
  });
}
export const SETTINGS_KEY = 'imperium-settings';
export function loadPrefs() { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch { return {}; } }
export function savePrefs(p) { localStorage.setItem(SETTINGS_KEY, JSON.stringify(p)); }
