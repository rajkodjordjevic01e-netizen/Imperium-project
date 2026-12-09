// Naval battle UI (1.1): the Auto-resolve / Manual prompt for sea battles and the real-time sea battlefield with wind.
import { h, modal, toast } from './dom.js';
import { kchip, withRng } from './common.js';
import { fmtNum } from '../core/util.js';
import { SHIPS, WATER_NAMES } from '../data/ships.js';
import { colorHex } from '../data/flags.js';
import { pendingNavalInfo, resolvePendingNaval } from '../naval/fleets.js';
import { createNavalBattle, stepNaval, orderShips, boardOrder, retreatSide, autoSide, navalResult, runNavalToEnd, SW, SH, WIND, compass, shipRadius, windFactor } from '../battle/naval.js';
import { shipGlyph } from './fleetui.js';
import { navalAudio } from '../audio/battle.js';

export function navalPrompt(app, onDone) {
  const s = app.state; const info = pendingNavalInfo(s);
  if (!info) { s.pendingNaval = null; onDone(); return; }
  const box = (label, S) => h('div', { class: 'card bp-side' }, h('b', null, label), h('div', null, S.owner >= 0 ? kchip(app, S.owner) : S.name),
    h('div', { class: 'small' }, ['heavy', 'medium', 'light'].filter((t) => S.ships[t] > 0).map((t) => `${S.ships[t]} ${SHIPS[t].short}`).join(' · ')),
    h('div', { class: 'small muted' }, S.admiralName ? `Admiral ${S.admiralName}` : 'No admiral', S.troops ? ` · ${fmtNum(S.troops)} soldiers aboard` : ''));
  let m;
  const finish = (result) => { const res = withRng(s, (rng) => resolvePendingNaval(s, rng, result)); after(app, res); onDone(); };
  m = modal(h('div', { class: 'battle-prompt' },
    h('h2', null, `Sea battle off ${info.p.name}`),
    h('div', { class: 'small muted' }, `${WATER_NAMES[info.water]}. Light ships fight best on rivers, Medium ships in coastal waters, Heavy ships on the open ocean. Soldiers aboard sinking ships drown.`),
    h('div', { class: 'grid2', style: { marginTop: '8px' } }, box('Attacker', info.attacker), box('Defender', info.defender)),
    h('p', { class: 'small' }, 'The game is paused. Let the battle resolve itself, or take the helm yourself. Mind the wind.'),
    h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '8px' } },
      h('button', { class: 'btn', onclick: () => { m.close(); finish(null); } }, 'Auto-resolve'),
      h('button', { class: 'btn primary', onclick: () => { m.close(); openNavalView(app, info, (r) => finish(r)); } }, 'Fight it yourself'))), { closable: false });
}
function after(app, res) {
  if (!res) return;
  const me = app.state.playerId; const won = (res.winner === 'attacker') === (res.attacker.owner === me);
  toast(`${won ? 'Victory' : 'Defeat'} at sea.`, won ? 'good' : 'warning', () => app.openScreen('report', res.reportId));
  if (res.reportId) app.openScreen('report', res.reportId);
}

export function openNavalView(app, info, onFinish) {
  const s = app.state;
  const b = createNavalBattle({ ...info.attacker }, { ...info.defender }, { water: info.water, seed: s.seed + ':sea:' + s.day + ':' + info.p.id, playerSide: info.playerSide });
  const me = info.playerSide;
  const snd = navalAudio(me); // sound (read-only)
  const root = h('div', { class: 'battle-overlay' });
  const cv = h('canvas', { class: 'battle-canvas' }); const top = h('div', { class: 'battle-top' }), bottom = h('div', { class: 'battle-bottom' });
  root.append(top, h('div', { class: 'battle-mid' }, cv), bottom); document.body.append(root);
  const g = cv.getContext('2d');
  let speed = 1, paused = false, sel = new Set(), drag = null, done = false, scale = 1, ox = 0, oy = 0, last = performance.now();
  const flag = (i) => b.sides[i].flag; const col = (i, k = 0) => (flag(i) ? colorHex(flag(i).colors[k]) : i ? '#7a2a20' : '#2a4a7a');
  const resize = () => { const r = cv.parentElement.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1; cv.width = r.width * dpr; cv.height = r.height * dpr; cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px'; scale = Math.min(r.width / SW, r.height / SH); ox = (r.width - SW * scale) / 2; oy = (r.height - SH * scale) / 2; g.setTransform(dpr, 0, 0, dpr, 0, 0); };
  window.addEventListener('resize', resize);
  const toField = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left - ox) / scale, y: (e.clientY - r.top - oy) / scale }; };
  const alive = (x) => x.state !== 'sunk' && x.state !== 'fled';
  const shipAt = (p) => b.ships.find((x) => alive(x) && Math.hypot(x.x - p.x, x.y - p.y) < shipRadius(x.type) + 6);
  // header
  const stats = [h('div', { class: 'small' }), h('div', { class: 'small' })];
  const clock = h('span', { class: 'bt-clock' }); const windEl = h('div', { class: 'small' });
  const renderTop = () => {
    top.innerHTML = '';
    const sp = (v, l) => h('button', { class: 'btn small' + (speed === v && !paused ? ' active' : ''), onclick: () => { speed = v; paused = false; renderTop(); } }, l);
    const side = (i) => h('div', { class: 'bt-side' + (i === me ? ' mine' : '') }, h('div', null, h('b', null, b.sides[i].name, i === me ? ' (you)' : ''), stats[i]));
    top.append(side(0), h('div', { class: 'bt-center' }, h('div', null, h('b', null, `Sea battle off ${info.p.name}`), ` · ${WATER_NAMES[b.water]}`), windEl,
      h('div', { class: 'row' }, clock, h('button', { class: 'btn small' + (paused ? ' active' : ''), onclick: () => { paused = !paused; renderTop(); } }, paused ? '▶' : '❚❚'), sp(1, '1×'), sp(2, '2×'), sp(4, '4×'),
        h('button', { class: 'btn small', tip: 'Let the AI finish the battle for both sides.', onclick: () => { runNavalToEnd(b); } }, 'Auto-finish'),
        h('button', { class: 'btn small danger', tip: 'Break off: your ships run for your edge of the map.', onclick: () => retreatSide(b, me) }, 'Withdraw'))), side(1));
  };
  const updateTop = () => {
    for (let i = 0; i < 2; i++) { const S = b.sides[i]; const n = b.ships.filter((x) => x.side === i && alive(x)).reduce((a, x) => a + x.n, 0); const n0 = Object.values(S.start).reduce((a, v) => a + (v || 0), 0); stats[i].textContent = `${n} / ${n0} ships · morale ${Math.max(0, Math.round(S.morale))}${S.flagshipSunk ? ' · FLAGSHIP LOST' : ''}${S.fled ? ' · withdrawing' : ''}`; }
    clock.textContent = `${Math.floor(b.t / 60)}:${String(Math.floor(b.t % 60)).padStart(2, '0')}`;
    windEl.textContent = `${WIND.levels[b.wind.level].name} from the ${compass(b.wind.dir + Math.PI)}${b.wind.level === 'strong' ? ' (aim suffers)' : ''}`;
  };
  const renderBottom = () => {
    bottom.innerHTML = '';
    const mine = b.ships.filter((x) => x.side === me && alive(x));
    const strip = h('div', { class: 'bt-cards' }, mine.map((x) => h('div', { class: 'bt-card' + (sel.has(x.id) ? ' on' : ''), onclick: (e) => { if (!e.shiftKey) sel.clear(); sel.add(x.id); renderBottom(); } },
      h('div', { style: { fontSize: '22px' } }, shipGlyph(x.type)), h('div', { class: 'small' }, h('b', null, SHIPS[x.type].short), x.n > 1 ? ` ×${x.n}` : '', x.flagship ? ' ★' : ''),
      h('div', { class: 'bt-bar' }, h('i', { style: { width: Math.max(0, 100 * x.hp / x.hpMax) + '%', background: x.hp / x.hpMax < 0.35 ? '#c8553d' : '#5a9ad0' } })))));
    bottom.append(strip, h('div', { class: 'row' }, h('button', { class: 'btn small', tip: 'Selected ships close in and board instead of keeping their distance.', onclick: () => boardOrder(b, sel) }, 'Board!'),
      h('button', { class: 'btn small', tip: 'The battle AI commands your ships.', onclick: () => autoSide(b, me, !b.sides[me].auto) }, b.sides[me].auto ? 'Take command' : 'AI command')),
      h('div', { class: 'small muted bt-help' }, 'Click or drag to select ships · right-click water to sail, an enemy to engage · Space pause. Sailing ships cannot point into the wind and must tack; Light galleys row. Hold the weather gauge (upwind of your target) for +10% attack. Lose the flagship (★) and your fleet breaks off.'));
  };
  let sig = '';
  // drawing
  const draw = () => {
    const W = cv.clientWidth, H = cv.clientHeight; g.fillStyle = '#0d1418'; g.fillRect(0, 0, W, H);
    g.save(); g.translate(ox, oy); g.scale(scale, scale);
    if (b.shake > 0) g.translate((Math.random() - 0.5) * b.shake * 6, (Math.random() - 0.5) * b.shake * 6);
    const deep = b.water === 'ocean' ? '#1d4660' : b.water === 'river' ? '#3d6a72' : '#2b5a70';
    g.fillStyle = deep; g.fillRect(0, 0, SW, SH);
    // waves drift with the wind
    g.strokeStyle = 'rgba(220,240,255,.12)'; g.lineWidth = 1.2;
    const wx = Math.cos(b.wind.dir) * b.t * 12 * (0.4 + b.wind.str), wy = Math.sin(b.wind.dir) * b.t * 12 * (0.4 + b.wind.str);
    for (let i = 0; i < 70; i++) { const x = ((i * 173 + wx) % SW + SW) % SW, y = ((i * 97 + wy) % SH + SH) % SH; g.beginPath(); g.arc(x, y, 7, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
    for (const L of b.land) { g.fillStyle = '#7a8a55'; g.fillRect(0, L.y0, SW, L.y1 - L.y0); g.fillStyle = '#c9b98a'; g.fillRect(0, L.y0 === 0 ? L.y1 - 10 : L.y0, SW, 10); g.fillStyle = 'rgba(40,60,30,.5)'; for (let x = 20; x < SW; x += 46) { g.beginPath(); g.arc(x, (L.y0 + L.y1) / 2 + ((x * 7) % 40) - 20, 9, 0, 7); g.fill(); } }
    for (const x of b.ships) if (sel.has(x.id) && alive(x)) {
      const t = x.target != null ? b.ships.find((y) => y.id === x.target) : null;
      if (t && alive(t)) { g.strokeStyle = 'rgba(255,90,70,.8)'; g.beginPath(); g.moveTo(x.x, x.y); g.lineTo(t.x, t.y); g.stroke(); }
      else if (x.dest) { g.strokeStyle = 'rgba(255,240,170,.7)'; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(x.x, x.y); g.lineTo(x.dest.x, x.dest.y); g.stroke(); g.setLineDash([]); }
    }
    for (const x of b.ships) if (alive(x)) drawShip(g, x, col(x.side), col(x.side, 1), sel.has(x.id), x.side === me, b);
    for (const f of b.fx) {
      if (f.kind === 'shot') { const k = Math.min(1, f.t / 0.5); g.fillStyle = '#2a2420'; g.beginPath(); g.arc(f.x + (f.tx - f.x) * k, f.y + (f.ty - f.y) * k - Math.sin(k * Math.PI) * 14, 2, 0, 7); g.fill(); }
      else if (f.kind === 'sink') { g.strokeStyle = `rgba(230,240,255,${1 - f.t / 3})`; g.lineWidth = 2; g.beginPath(); g.arc(f.x, f.y, 6 + f.t * 12, 0, 7); g.stroke(); }
      else if (f.kind === 'board') { g.fillStyle = `rgba(255,220,120,${1 - f.t / 0.8})`; g.font = 'bold 14px serif'; g.textAlign = 'center'; g.fillText('BOARD!', f.x, f.y - 16 - f.t * 10); }
    }
    if (drag?.box) { g.strokeStyle = 'rgba(255,240,170,.9)'; g.strokeRect(Math.min(drag.x0, drag.x1), Math.min(drag.y0, drag.y1), Math.abs(drag.x1 - drag.x0), Math.abs(drag.y1 - drag.y0)); }
    // wind rose
    const cx = SW / 2, cy = b.water === "river" ? SH - 70 : 64; g.fillStyle = 'rgba(240,230,200,.85)'; g.beginPath(); g.arc(cx, cy, 44, 0, 7); g.fill(); g.strokeStyle = '#3a2a10'; g.lineWidth = 1.5; g.stroke();
    g.save(); g.translate(cx, cy); g.rotate(b.wind.dir); g.fillStyle = b.wind.level === 'strong' ? '#a03020' : b.wind.level === 'calm' ? '#7a8a90' : '#3a5a7a';
    g.beginPath(); g.moveTo(34, 0); g.lineTo(-24, -12 - 6 * b.wind.str); g.lineTo(-14, 0); g.lineTo(-24, 12 + 6 * b.wind.str); g.closePath(); g.fill(); g.restore();
    g.fillStyle = '#3a2a10'; g.font = 'bold 11px serif'; g.textAlign = 'center'; g.fillText('WIND', cx, cy + 58);
    g.restore();
    if (b.over) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(0, 0, W, H); g.fillStyle = '#f0e0b0'; g.font = 'bold 32px serif'; g.textAlign = 'center'; g.fillText(b.winner === me ? 'Victory at sea' : 'Defeat at sea', W / 2, H / 2); g.font = '16px serif'; g.fillText('Click to continue', W / 2, H / 2 + 30); }
  };
  // input
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('mousedown', (e) => {
    if (b.over) { finish(); return; }
    const p = toField(e);
    if (e.button === 2) { if (sel.size) orderShips(b, sel, p.x, p.y); return; }
    drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, box: false };
  });
  cv.addEventListener('mousemove', (e) => { if (!drag) return; const p = toField(e); drag.x1 = p.x; drag.y1 = p.y; drag.box = Math.hypot(drag.x1 - drag.x0, drag.y1 - drag.y0) > 8; });
  cv.addEventListener('mouseup', (e) => {
    if (!drag) return; const d = drag; drag = null; if (!e.shiftKey) sel.clear();
    if (d.box) { const [x0, x1] = [Math.min(d.x0, d.x1), Math.max(d.x0, d.x1)], [y0, y1] = [Math.min(d.y0, d.y1), Math.max(d.y0, d.y1)]; for (const x of b.ships) if (x.side === me && alive(x) && x.x >= x0 && x.x <= x1 && x.y >= y0 && x.y <= y1) sel.add(x.id); }
    else { const x = shipAt({ x: d.x0, y: d.y0 }); if (x && x.side === me) sel.add(x.id); }
    renderBottom();
  });
  const key = (e) => { if (e.key === ' ') { paused = !paused; renderTop(); e.preventDefault(); } };
  window.addEventListener('keydown', key);
  const finish = () => { if (done) return; done = true; snd.end(b.winner === me); window.removeEventListener('resize', resize); window.removeEventListener('keydown', key); root.remove(); onFinish(navalResult(b)); };
  const loop = (t) => {
    if (done) return;
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    if (!paused && !b.over) for (let i = 0; i < speed; i++) stepNaval(b, dt);
    snd.frame(b, paused);
    updateTop();
    const ns = b.ships.filter((x) => x.side === me && alive(x)).map((x) => x.id + ':' + x.n + ':' + Math.round(10 * x.hp / x.hpMax) + (sel.has(x.id) ? 's' : '')).join(',');
    if (ns !== sig) { sig = ns; renderBottom(); }
    draw(); requestAnimationFrame(loop);
  };
  resize(); renderTop(); renderBottom(); requestAnimationFrame(loop);
  return { battle: b, finish };
}

function drawShip(g, x, c1, c2, selected, mine, b) {
  const r = shipRadius(x.type);
  g.save(); g.translate(x.x, x.y);
  // wake
  g.strokeStyle = 'rgba(235,245,255,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(-Math.cos(x.heading) * r, -Math.sin(x.heading) * r); g.lineTo(-Math.cos(x.heading) * r * 2.4, -Math.sin(x.heading) * r * 2.4); g.stroke();
  g.rotate(x.heading);
  g.fillStyle = '#6b4a2a'; g.strokeStyle = selected ? '#fff2b0' : mine ? '#ffd860' : '#1a120a'; g.lineWidth = selected ? 2.5 : 1.3;
  g.beginPath(); g.moveTo(r * 1.25, 0); g.quadraticCurveTo(r * 0.4, r * 0.55, -r, r * 0.45); g.lineTo(-r, -r * 0.45); g.quadraticCurveTo(r * 0.4, -r * 0.55, r * 1.25, 0); g.closePath(); g.fill(); g.stroke();
  if (x.type === 'light') { g.strokeStyle = '#3a2814'; g.lineWidth = 1; for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(i * r * 0.3, r * 0.45); g.lineTo(i * r * 0.3 - 3, r * 0.95); g.moveTo(i * r * 0.3, -r * 0.45); g.lineTo(i * r * 0.3 - 3, -r * 0.95); g.stroke(); } }
  // sails: filled by the wind they catch
  const masts = x.type === 'heavy' ? [-0.4, 0.15, 0.6] : x.type === 'medium' ? [-0.1, 0.45] : [0.1];
  const fill = Math.max(0.2, Math.min(1, windFactor(b, x.type, x.heading) - 0.2));
  for (const m of masts) { g.fillStyle = c1; g.strokeStyle = '#2a1a0a'; g.lineWidth = 1; g.beginPath(); g.moveTo(r * m, -r * 0.85); g.quadraticCurveTo(r * (m + 0.35 * fill), 0, r * m, r * 0.85); g.closePath(); g.fill(); g.stroke(); g.fillStyle = c2; g.fillRect(r * m - 1, -r * 0.25, 3 * fill + 1, r * 0.5); }
  g.restore();
  if (x.flagship) { g.fillStyle = '#ffd860'; g.font = `bold ${12}px serif`; g.textAlign = 'center'; g.fillText('★', x.x, x.y - r - 4); }
  if (x.n > 1) { g.fillStyle = '#fff'; g.font = 'bold 10px sans-serif'; g.textAlign = 'center'; g.fillText('×' + x.n, x.x, x.y + r + 10); }
  // hull bar
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x.x - r, x.y - r - 2, r * 2, 3); g.fillStyle = x.hp / x.hpMax < 0.35 ? '#c8553d' : '#7ac070'; g.fillRect(x.x - r, x.y - r - 2, r * 2 * Math.max(0, x.hp / x.hpMax), 3);
}
