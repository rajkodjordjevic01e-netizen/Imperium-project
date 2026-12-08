// Main menu, campaign setup (with live world preview and difficulty inspector), load screen.
import { CULTURE_GROUPS, GROUP_IDS } from '../data/cultures.js';
import { h, toast, confirmDialog } from './dom.js';
import { generateGeography, WORLD_SIZES, TERRAIN_BY_ID } from '../world/generator.js';
import { createGame, DEFAULT_SETTINGS } from '../sim/newgame.js';
import { AI_DIFFICULTY } from '../data/ai.js';
import { DIFFICULTY, PRESETS, PERSONALITIES, RELIGIONS, GOVERNMENTS, STARTING_GOVS } from '../data/politics.js';
import { VICTORIES } from '../sim/victory.js';
import { listSlots, loadSlot, deleteSlot, importFile } from './storage.js';
import { TCOL, drawRivers } from './map.js';
import { fmtDate } from '../core/util.js';
import { FLAG_COLORS, DIVISIONS, SYMBOLS, SYMBOL_IDS, flagSVG, generateFlag } from '../data/flags.js';

/** Flag designer: field colours, division, symbol and its colour. Mutates st.playerFlag. */
export function flagEditor(st) {
  const box = h('div', { class: 'flag-editor' });
  const big = h('div', { class: 'flag-preview' });
  const draw = () => {
    const f = st.playerFlag; box.innerHTML = ''; big.innerHTML = '';
    big.append(h('span', { class: 'flagbox', html: flagSVG(f, 120, 80) }), h('button', { class: 'btn small', onclick: () => { st.playerFlag = generateFlag(String(Math.random()), 0); draw(); } }, 'Random flag'));
    const swatches = (get, set) => h('div', { class: 'swatches' }, FLAG_COLORS.map((c) => h('span', { class: 'sw' + (get() === c.id ? ' on' : ''), tip: c.name, 'data-color': c.id, style: { background: c.hex }, onclick: () => { set(c.id); draw(); } })));
    const opt = (on, flag, tip, onclick) => h('span', { class: 'opt' + (on ? ' on' : ''), tip, onclick, html: flagSVG(flag, 36, 24) });
    box.append(
      h('label', null, 'Field'), swatches(() => f.colors[0], (c) => { f.colors[0] = c; }),
      h('label', null, 'Second colour'), swatches(() => f.colors[1], (c) => { f.colors[1] = c; }),
      h('label', null, 'Pattern'), h('div', { class: 'opts' }, DIVISIONS.map((d) => opt(f.div === d.id, { ...f, div: d.id, sym: 'none' }, d.name, () => { f.div = d.id; draw(); }))),
      h('label', null, 'Symbol'), h('div', { class: 'opts' }, SYMBOL_IDS.map((id) => opt(f.sym === id, { ...f, div: 'plain', sym: id }, SYMBOLS[id].name, () => { f.sym = id; draw(); }))),
      h('label', null, 'Symbol colour'), swatches(() => f.symColor, (c) => { f.symColor = c; }));
  };
  draw();
  return h('div', { class: 'row', style: { alignItems: 'flex-start', gap: '14px' } }, big, box);
}

/** Draw a generated geography into a canvas (terrain colours, coast shading, province borders). */
export function drawGeo(cv, map, opts = {}) {
  const { w, h: H, terr, owner } = map;
  cv.width = w; cv.height = H;
  const g = cv.getContext('2d'); const img = g.createImageData(w, H); const d = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; const t = TERRAIN_BY_ID[terr[i]]; let c = TCOL[t] || [0, 0, 0];
    if (opts.borders !== false && t !== 'ocean' && t !== 'lake' && x + 1 < w && y + 1 < H && (owner[i] !== owner[i + 1] || owner[i] !== owner[i + w])) c = c.map((v) => v * 0.72);
    if (!map.rivers && map.river?.[i] && t !== 'ocean') c = [70, 120, 160];
    d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  if (map.rivers) drawRivers(g, map.rivers, 1, 'rgba(60,112,158,.95)', 2.2);
}

export function showMainMenu(app) {
  const root = app.root; root.innerHTML = '';
  const bg = h('canvas', { class: 'bg' });
  try { drawGeo(bg, generateGeography('menu-' + (Date.now() % 9973), 'small', 'balanced').map, { borders: false }); } catch { /* decorative */ }
  const cont = h('button', { class: 'btn', disabled: true }, 'Continue');
  const panel = h('div', { class: 'panel' },
    h('h1', { class: 'title' }, 'IMPERIUM'), h('div', { class: 'tag' }, 'A grand strategy of kingdoms, crowns and coalitions'),
    cont,
    h('button', { class: 'btn primary', onclick: () => showSetup(app) }, 'New Campaign'),
    h('button', { class: 'btn', onclick: () => showLoad(app) }, 'Load Game'),
    h('button', { class: 'btn', onclick: async () => { try { const st = await importFile(); app.start(st); } catch (e) { toast(e.message, 'warning'); alertBox(root, e.message); } } }, 'Import Save File'),
    h('button', { class: 'btn', tip: 'Watch the AI kingdoms play out a world on their own.', onclick: () => startGame(app, { ...DEFAULT_SETTINGS, seed: 'observer-' + Math.floor(Math.random() * 1e6), observer: true }) }, 'Observer Mode'),
    h('div', { class: 'small muted', style: { marginTop: '14px' } }, 'Single-player · runs entirely offline in your browser · saves stay on this device'));
  root.append(h('div', { class: 'menu' }, bg, panel));
  listSlots().then((slots) => {
    if (!slots.length) return;
    const last = slots[0]; cont.disabled = false; cont.classList.add('primary');
    cont.textContent = `Continue — ${last.realm}, ${last.date}`;
    cont.onclick = async () => { try { app.start(await loadSlot(last.slot)); } catch (e) { alertBox(root, 'Could not load: ' + e.message); } };
  }).catch(() => {});
}
function alertBox(root, text) { const el = h('div', { class: 'toast warning', style: { position: 'fixed', bottom: '20px', left: '50%', transform: 'translateX(-50%)', zIndex: 60 } }, text); document.body.append(el); setTimeout(() => el.remove(), 6000); }

function startGame(app, settings) {
  const root = app.root; root.innerHTML = '';
  root.append(h('div', { class: 'boot' }, 'Forging the world…'));
  setTimeout(() => {
    try { app.start(createGame(settings)); } catch (e) { console.error(e); root.innerHTML = ''; root.append(h('div', { class: 'boot' }, 'World generation failed: ' + e.message)); setTimeout(() => app.menu(), 4000); }
  }, 30);
}

function showSetup(app) {
  const root = app.root; root.innerHTML = '';
  const st = JSON.parse(JSON.stringify({ ...DEFAULT_SETTINGS, seed: 'realm-' + Math.floor(Math.random() * 1e6) }));
  st.playerFlag = { colors: ['blue', 'gold'], div: 'chief', sym: 'crown', symColor: 'gold' };
  const prev = h('canvas', { class: 'preview' });
  const info = h('div', { class: 'small muted' });
  let timer = null;
  const refreshPreview = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        const g = generateGeography(String(st.seed), st.size, st.preset, { continents: st.continents });
        drawGeo(prev, g.map);
        const land = g.provinces.length;
        info.textContent = `${land} provinces · ${g.preset.name || st.preset} · ${g.preset.continents} continent${g.preset.continents > 1 ? 's' : ''} · ${g.provinces.filter((p) => p.island).length} island provinces · ${WORLD_SIZES[st.size].w}×${WORLD_SIZES[st.size].h} leagues. The same seed always makes the same world.`;
      } catch (e) { info.textContent = 'Preview failed: ' + e.message; }
    }, 150);
  };
  const choice = (key, options, onPick) => {
    const box = h('div', { class: 'choice' });
    const draw = () => { box.innerHTML = ''; for (const [id, label, tip] of options) box.append(h('button', { class: 'btn small' + (st[key] === id ? ' active' : ''), tip, onclick: () => { st[key] = id; draw(); onPick && onPick(); } }, label)); };
    draw(); return box;
  };
  const field = (label, el, tip) => h('div', { class: 'field' }, h('label', { tip }, label), el);
  const range = (key, min, max, step, fmt) => {
    const out = h('span', { class: 'muted' }, fmt(st[key]));
    const r = h('input', { type: 'range', min, max, step, value: st[key], oninput: () => { st[key] = +r.value; out.textContent = fmt(st[key]); } });
    return h('div', { class: 'row' }, r, out);
  };
  const seedIn = h('input', { value: st.seed, oninput: () => { st.seed = seedIn.value || 'imperium'; refreshPreview(); } });
  const nameIn = h('input', { placeholder: '(generated)', oninput: () => { st.playerName = nameIn.value.trim() || null; } });
  const rulerIn = h('input', { placeholder: '(generated)', oninput: () => { st.rulerName = rulerIn.value.trim() || null; } });
  const dynIn = h('input', { placeholder: '(generated)', oninput: () => { st.dynastyName = dynIn.value.trim() || null; } });
  const relSel = h('select', { onchange: () => { st.playerReligion = relSel.value || null; } }, h('option', { value: '' }, 'Faith of your homeland'), Object.entries(RELIGIONS).map(([id, r]) => h('option', { value: id }, r.name)));
  const culSel = h('select', { onchange: () => { st.playerCultureGroup = culSel.value || null; } }, h('option', { value: '' }, 'Wherever you start'), GROUP_IDS.map((g) => h('option', { value: g, title: CULTURE_GROUPS[g].desc }, `${CULTURE_GROUPS[g].name} (${CULTURE_GROUPS[g].where.toLowerCase()})`)));
  const govSel = h('select', { onchange: () => { st.playerGov = govSel.value || null; } }, h('option', { value: '' }, 'Feudal Monarchy (default)'), STARTING_GOVS.filter((g) => g !== 'feudal_monarchy').map((g) => h('option', { value: g, title: GOVERNMENTS[g].desc }, GOVERNMENTS[g].name)));
  const diffBox = h('div', { class: 'card small' });
  const showDiff = () => { const d = DIFFICULTY[st.difficulty]; const a = AI_DIFFICULTY[st.difficulty] || AI_DIFFICULTY.normal; diffBox.innerHTML = ''; diffBox.append(h('b', null, d.name + ': '), d.desc, h('div', { class: 'muted', style: { marginTop: '4px' } }, `Plans ${a.horizon > 9 ? 'whole campaigns' : a.horizon + ' steps'} ahead · reviews its aims every ${a.reviewDays} days · estimate error ±${Math.round(a.estErr * 100)}% · ally coordination ${Math.round(a.coordination * 100)}%. No resource bonus, no hidden information, same aggression on every level.`)); };
  showDiff();
  const presetBox = h('div', { class: 'small muted' });
  const showPreset = () => { presetBox.textContent = PRESETS[st.preset].desc; };
  showPreset();
  const vict = h('div', { class: 'col' }, Object.entries(VICTORIES).map(([id, v]) => {
    const cb = h('input', { type: 'checkbox', checked: st.victory[id], onchange: () => { st.victory[id] = cb.checked; } });
    return h('label', { class: 'row', tip: v.desc, style: { color: 'var(--text)' } }, cb, v.name);
  }));
  const obs = h('input', { type: 'checkbox', onchange: () => { st.observer = obs.checked; } });
  const left = h('div', null,
    h('h1', null, 'New Campaign'),
    h('div', { class: 'grid2' },
      h('div', null,
        field('World seed', h('div', { class: 'row' }, seedIn, h('button', { class: 'btn small', onclick: () => { st.seed = 'realm-' + Math.floor(Math.random() * 1e6); seedIn.value = st.seed; refreshPreview(); } }, 'Random'))),
        field('Your realm\'s name', nameIn),
        field('Your ruler and dynasty', h('div', { class: 'row' }, rulerIn, dynIn), 'First name of your ruler, and the name of your house.'),
        field('State religion', relSel, 'Your starting provinces follow the state faith.'),
        field('Culture', culSel, 'Cultures follow geography: your start is placed in a region of the chosen group. Imperial: +10% tax, +1 admin. Highland: hill defence, iron. Maritime: trade, cheap ships. Northern: morale, no winter attrition. Southern: trade, no heat attrition, desert farms.'),
        field('Government', govSel, 'Your starting form of rule. Its usual requirements are waived at the start. Merchant Republic and Commonwealth must be reached by reform; Tribal Confederation is only for settled tribes.'),
        field('World size', choice('size', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large'], ['extreme', 'Extreme', 'Twice the area of Large: about 1,000 provinces. Slower on older computers.']], refreshPreview)),
        field('World type', h('div', null, choice('preset', Object.entries(PRESETS).map(([id, p]) => [id, p.name, p.desc]), () => { showPreset(); refreshPreview(); }), presetBox)),
        field('Continents', choice('continents', [[0, 'By world type'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']], refreshPreview), 'Separate landmasses divided by open sea, plus scattered small islands. Crossing between continents needs a fleet. Kingdoms are shared out fairly between continents.'),
        field('AI kingdoms', range('numAI', 10, 80, 1, (v) => `${v} rivals`), 'The specification target is 30–50; more kingdoms are slower. Up to 80 suits the Extreme world.'),
        field('AI aggression', range('aggression', 0.3, 2, 0.1, (v) => `×${v.toFixed(1)}`)),
      ),
      h('div', null,
        field('Difficulty', h('div', null, choice('difficulty', Object.entries(DIFFICULTY).map(([id, d]) => [id, d.name, d.desc]), showDiff), diffBox)),
        field('Starting resources', choice('startingResources', [['low', 'Scarce'], ['normal', 'Normal'], ['high', 'Plentiful']])),
        field('Starting conditions', choice('startingConditions', [['balanced', 'Balanced', 'Weaker starts get extra resources.'], ['varied', 'Varied', 'Random fortunes.']])),
        field('Victory conditions', vict),
        field('Fog of war', h('label', { class: 'row', style: { color: 'var(--text)' } }, h('input', { type: 'checkbox', checked: st.fog !== false, onchange: (e) => { st.fog = e.target.checked; } }), 'Only see land near your realm, armies, fleets, allies and spied-on realms'), 'You see provinces within two of your own, around your armies and fleets, your allies\' and vassals\' land, and realms your spies scouted in the last three months. Elsewhere the map shows terrain and what you last saw.'),
        field('Observer mode', h('label', { class: 'row', style: { color: 'var(--text)' } }, obs, 'Watch only (no player realm)')),
      )),
    field('Your flag', flagEditor(st), 'Shown on the map at your capital, on your army banners and everywhere your realm is named.'),
    h('div', { class: 'row', style: { marginTop: '10px' } },
      h('button', { class: 'btn', onclick: () => app.menu() }, '← Back'),
      h('button', { class: 'btn primary', style: { padding: '9px 22px', fontSize: '15px' }, onclick: () => startGame(app, st) }, 'Begin the Campaign')));
  const right = h('div', null, h('h3', null, 'World preview'), prev, info,
    h('div', { class: 'card small', style: { marginTop: '10px' } }, h('h4', null, 'Rival personalities'), Object.values(PERSONALITIES).map((p) => h('div', null, h('b', null, p.name), ' — ', p.desc))));
  root.append(h('div', { class: 'setup' }, h('div', { class: 'inner' }, left, right)));
  refreshPreview();
}

export async function showLoad(app) {
  const root = app.root; root.innerHTML = '';
  const list = h('div', { class: 'col' }, h('div', { class: 'muted' }, 'Reading saves…'));
  root.append(h('div', { class: 'setup' }, h('div', { style: { maxWidth: '720px', margin: '0 auto' } }, h('h1', null, 'Load Game'), list, h('button', { class: 'btn', style: { marginTop: '12px' }, onclick: () => app.menu() }, '← Back'))));
  const draw = async () => {
    let slots = [];
    try { slots = await listSlots(); } catch (e) { list.innerHTML = ''; list.append(h('div', { class: 'bad' }, 'Storage unavailable: ' + e.message)); return; }
    list.innerHTML = '';
    if (!slots.length) list.append(h('div', { class: 'muted' }, 'No saved games yet.'));
    for (const m of slots) list.append(h('div', { class: 'card row' }, h('div', { class: 'grow' }, h('b', null, m.label), h('div', { class: 'small muted' }, `${m.realm} · ${m.date} · seed ${m.seed} · saved ${new Date(m.savedAt).toLocaleString()}`)),
      h('button', { class: 'btn primary', onclick: async () => { try { app.start(await loadSlot(m.slot)); } catch (e) { alertBox(root, 'Could not load: ' + e.message); } } }, 'Load'),
      h('button', { class: 'btn danger', onclick: async () => { if (await confirmDialog('Delete save?', `"${m.label}" will be permanently deleted.`, 'Delete', true)) { await deleteSlot(m.slot); draw(); } } }, 'Delete')));
  };
  draw();
}
export { fmtDate };
