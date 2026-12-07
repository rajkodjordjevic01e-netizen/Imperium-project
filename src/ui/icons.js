import { DAYS_PER_YEAR } from '../core/util.js';
// Original SVG icon set (24x24 viewBox) and procedural character portraits.
import { svgIcon } from './dom.js';
const I = {
  food: '<path d="M12 22V9" stroke="#e8c260" stroke-width="1.6"/><path d="M12 9c-3-1-4-4-4-6 3 0 4 3 4 6zm0 0c3-1 4-4 4-6-3 0-4 3-4 6zm0 5c-3-1-4-4-4-6 3 0 4 3 4 6zm0 0c3-1 4-4 4-6-3 0-4 3-4 6z" fill="#e8c260"/>',
  wood: '<rect x="3" y="8" width="18" height="8" rx="4" fill="#8a5a30"/><ellipse cx="19" cy="12" rx="3" ry="4" fill="#c9965a"/><ellipse cx="19" cy="12" rx="1.2" ry="1.8" fill="#8a5a30"/>',
  stone: '<path d="M3 18l3-8 5-3 6 2 4 6-3 4H6z" fill="#9b968c"/><path d="M6 10l5 2 6-3M11 12l-2 7M11 12l7 4" stroke="#6d6960" fill="none"/>',
  iron: '<path d="M4 16l3-6h10l3 6z" fill="#8fa0ad"/><path d="M7 10h10l3 6H4z" fill="none" stroke="#56636d"/><path d="M8 12h8" stroke="#c4d2dc"/>',
  gold: '<circle cx="12" cy="12" r="8" fill="#e2b54a" stroke="#8a6416" stroke-width="1.5"/><path d="M12 7v10M9.5 9.5h4a1.5 1.5 0 010 3h-3a1.5 1.5 0 000 3h4" stroke="#8a6416" fill="none" stroke-width="1.4"/>',
  pop: '<circle cx="9" cy="8" r="3" fill="#d9c8a2"/><path d="M3 19c0-4 3-6 6-6s6 2 6 6z" fill="#d9c8a2"/><circle cx="16.5" cy="9" r="2.4" fill="#a8977a"/><path d="M13 19c.5-3 2-5 4-5s4 2 4 5z" fill="#a8977a"/>',
  piety: '<path d="M12 2v20M7 7h10" stroke="#e8d9a8" stroke-width="2.2" fill="none"/><circle cx="12" cy="7" r="5.5" fill="none" stroke="#c9a54a" stroke-width="1.2"/>',
  crown: '<path d="M3 18l2-10 4 5 3-7 3 7 4-5 2 10z" fill="#d4a94a" stroke="#6b4a12"/><rect x="3" y="18" width="18" height="2.5" fill="#d4a94a"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9 4v14M15 6v14" stroke="currentColor" stroke-width="1.2"/>',
  realm: '<path d="M5 3h14v9c0 5-7 9-7 9s-7-4-7-9z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 7v10M8 11h8" stroke="currentColor" stroke-width="1.6"/>',
  economy: '<circle cx="9" cy="14" r="5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="15" cy="9" r="5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  build: '<path d="M4 20h16M6 20V10l6-5 6 5v10M10 20v-5h4v5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  research: '<path d="M9 3h6M10 3v6l-5 10a1.5 1.5 0 001.3 2h11.4a1.5 1.5 0 001.3-2l-5-10V3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7.5 15h9" stroke="currentColor"/>',
  military: '<path d="M5 19L19 5M19 5h-4M19 5v4M5 5l14 14M5 5h4M5 5v4" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  diplomacy: '<path d="M3 12l4-4 5 3 5-3 4 4-5 5-4-3-4 3z" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  trade: '<path d="M4 7h13l-3-3M20 17H7l3 3" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  spy: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="3" fill="currentColor"/>',
  dynasty: '<circle cx="12" cy="5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="6" cy="18" r="2.5" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="18" cy="18" r="2.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M12 7.5v4M6 15.5v-4h12v4" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  government: '<path d="M3 9l9-5 9 5M5 9v9M9.5 9v9M14.5 9v9M19 9v9M3 20h18" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  rankings: '<path d="M4 20V12h4v8M10 20V6h4v14M16 20v-10h4v10" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  history: '<path d="M6 3h11a2 2 0 012 2v16H8a2 2 0 01-2-2z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9 8h7M9 12h7M9 16h5" stroke="currentColor"/>',
  log: '<path d="M12 3a6 6 0 016 6v4l2 3H4l2-3V9a6 6 0 016-6zM10 19a2 2 0 004 0" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  settings: '<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" stroke="currentColor" stroke-width="1.6"/>',
  save: '<path d="M5 3h11l3 3v15H5z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 3v5h7V3M8 21v-7h8v7" fill="none" stroke="currentColor" stroke-width="1.4"/>',
  battle: '<path d="M6 18L18 6M8 8l-3-3M16 16l3 3M18 18L6 6M16 8l3-3M8 16l-3 3" stroke="currentColor" stroke-width="1.7" fill="none"/>',
  vassal: '<path d="M12 3l8 4v6c0 4-4 7-8 8-4-1-8-4-8-8V7z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M8 12l3 3 5-6" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  fortress: '<path d="M4 20V9h3V6h2v3h2V6h2v3h2V6h2v3h3v11z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10 20v-4h4v4" stroke="currentColor" fill="none"/>',
  pause: '<rect x="6" y="5" width="4" height="14" fill="currentColor"/><rect x="14" y="5" width="4" height="14" fill="currentColor"/>',
  play: '<path d="M7 5l12 7-12 7z" fill="currentColor"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2"/>',
  help: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9.5 9.5a2.5 2.5 0 115 0c0 2-2.5 2-2.5 4M12 17v.5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
};
export function icon(name, cls = '') { const el = svgIcon(I[name] || I.help, cls); el.setAttribute('width', 16); el.setAttribute('height', 16); return el; }
export const RES_ICON = (r) => icon(r);

/** Deterministic procedural portrait from a character (no external art) */
export function portrait(c, size = 34) {
  const s = (n) => { let x = (c.id * 9301 + n * 49297) % 233280; return x / 233280; };
  const skin = ['#f1d2b6', '#e2b48f', '#c98f62', '#a5704a', '#7d5236'][Math.floor(s(1) * 5)];
  const hair = c.alive && ageOf(c) > 55 ? '#d8d4cc' : ['#2a1c12', '#5b3a1f', '#9a6a35', '#c9a25a', '#1a1a1a', '#7a2f1a'][Math.floor(s(2) * 6)];
  const robe = ['#7a2f2f', '#2f4f7a', '#3d6b35', '#6b4a8a', '#8a6a2f', '#444'][Math.floor(s(3) * 6)];
  const f = c.gender === 'f';
  const crown = c.post?.type === 'ruler' ? '<path d="M9 7l1.5-3 1.5 2 1.5-2 1.5 2 1.5-2 1.5 3z" fill="#e0b84a" stroke="#6b4a12" stroke-width=".4"/>' : '';
  const hairPath = f ? `<path d="M7 13c0-6 3-8 6-8s6 2 6 8v6h-2v-6c0-2-1-4-4-4s-4 2-4 4v6H7z" fill="${hair}"/>` : `<path d="M8 11c0-4 2-6 5-6s5 2 5 6c-1-2-3-3-5-3s-4 1-5 3z" fill="${hair}"/>`;
  const beard = !f && s(4) > 0.45 ? `<path d="M9.5 14c1 3 2 4 3.5 4s2.5-1 3.5-4c-1 1-2 1.5-3.5 1.5S10.5 15 9.5 14z" fill="${hair}"/>` : '';
  const svg = `<svg viewBox="0 0 26 26" width="${size}" height="${size}" class="portrait"><rect width="26" height="26" rx="4" fill="#1d1813"/><path d="M4 26c0-5 4-8 9-8s9 3 9 8z" fill="${robe}"/><ellipse cx="13" cy="12" rx="4.6" ry="5.4" fill="${skin}"/>${hairPath}${beard}<circle cx="11.3" cy="11.6" r=".55" fill="#2a1c12"/><circle cx="14.7" cy="11.6" r=".55" fill="#2a1c12"/>${crown}${c.alive ? '' : '<rect width="26" height="26" rx="4" fill="#0007"/>'}</svg>`;
  const span = document.createElement('span'); span.innerHTML = svg; return span.firstChild;
}
let _day = 0; export function setPortraitDay(d) { _day = d; }
const ageOf = (c) => Math.floor(((c.alive ? _day : c.died) - c.born) / DAYS_PER_YEAR);
export const UNIT_GLYPH = { militia: '⚒', spearman: '↑', swordsman: '⚔', pikeman: '⇈', man_at_arms: '⛨', archer: '➶', crossbowman: '⤞', light_cavalry: '♘', knight: '♞', ram: '⊓', catapult: '☄', trebuchet: '⛬', handgunner: '⌐', pistoleer: '♘', cannon: '◉' };
