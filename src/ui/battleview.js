// Battle prompt and real-time tactical battle view (patch 1.1).
// When a battle involving the player starts, the game pauses and asks: Auto-resolve or Manual. Manual opens a
// top-down battlefield built from the actual province (terrain, river, coast, castle walls for sieges).
import { h, modal, toast } from './dom.js';
import { withRng, kchip, flagEl } from './common.js';
import { UNIT_GLYPH } from './icons.js';
import { unitArt } from './unitart.js';
import { unitCard } from './unitcard.js';
import { fmtNum } from '../core/util.js';
import { UNITS } from '../data/units.js';
import { colorHex } from '../data/flags.js';
import { pendingBattleInfo, resolvePendingBattle } from '../military/armies.js';
import { strength, unitCount } from '../military/combat.js';
import { createBattle, startBattle, step, order, withdraw, toResult, runToEnd, deployZone } from '../battle/tactical.js';
import { FW, FH, CELL, GW, GH, K, cellAt } from '../battle/field.js';

const BARB_FLAG = { colors: ['maroon', 'black'], div: 'saltire', sym: 'none', symColor: 'black' };
function sideName(s, kid) { return kid == null ? 'Free city' : kid < 0 ? 'Barbarians' : s.kingdoms[kid].name; }
function sideFlag(s, kid) { return kid == null || kid < 0 ? BARB_FLAG : s.kingdoms[kid].flag; }

/** The pause prompt: shows both sides and asks how to fight. onDone() when the battle is settled. */
export function battlePrompt(app, onDone) {
  const s = app.state; const info = pendingBattleInfo(s);
  if (!info) { s.pendingBattle = null; onDone(); return; }
  const { p } = info;
  const sideBox = (label, kid, side) => {
    const g = side.general;
    return h('div', { class: 'card bp-side' },
      h('div', { class: 'row' }, h('span', { class: 'flagbox', html: (sideFlag(s, kid) && flagHtml(sideFlag(s, kid))) || '' }), h('b', null, label)),
      h('div', null, kid != null && kid >= 0 ? kchip(app, kid) : sideName(s, kid)),
      h('div', { class: 'small' }, `${fmtNum(unitCount(side.units))} men · strength ${fmtNum(strength(side.units, side.mods || {}))}`),
      h('div', { class: 'small muted' }, g ? `General: ${g.name} (martial ${g.skills.martial})` : 'No general'),
      h('div', { class: 'bp-units' }, Object.entries(side.units).filter(([, n]) => n > 0).map(([t, n]) => h('span', { class: 'bp-unit', tip: UNITS[t].name }, h('span', { html: unitArt(t, sideFlag(s, kid), 46, 32) }), h('small', null, fmtNum(n))))));
  };
  let m;
  const auto = () => {
    m.close();
    const res = withRng(s, (rng) => resolvePendingBattle(s, rng, null));
    afterBattle(app, res); onDone();
  };
  const manual = () => {
    m.close();
    openBattleView(app, info, (result) => {
      const res = result ? withRng(s, (rng) => resolvePendingBattle(s, rng, result)) : withRng(s, (rng) => resolvePendingBattle(s, rng, null));
      afterBattle(app, res); onDone();
    });
  };
  m = modal(h('div', { class: 'battle-prompt' },
    h('h2', null, info.siege ? `Assault on ${p.name}` : `Battle at ${p.name}`),
    h('div', { class: 'small muted' }, `${p.terrain}${p.river ? ', river' : ''}${p.coastal ? ', coast' : ''}${p.pass ? ', mountain pass' : ''}${info.siege ? ` · fortress level ${info.fortLevel}, walls at ${Math.round(info.wallRatio * 100)}%` : ''} · climate ${p.climate || 'temperate'}`),
    h('div', { class: 'grid2', style: { marginTop: '8px' } }, sideBox('Attacker', info.aK, info.attacker), sideBox('Defender', info.dK, info.defender)),
    h('p', { class: 'small' }, 'The game is paused. Let the battle resolve itself, or take command on a battlefield shaped like this province.'),
    h('div', { class: 'row', style: { justifyContent: 'flex-end', gap: '8px' } },
      h('button', { class: 'btn', onclick: auto }, 'Auto-resolve'),
      h('button', { class: 'btn primary', onclick: manual }, 'Fight it yourself'))), { closable: false });
}
function flagHtml(f) { return `<svg viewBox="0 0 3 2" width="27" height="18"><rect width="3" height="2" fill="${colorHex(f.colors[0])}"/><rect x="${f.div === 'plain' ? 3 : 1.5}" width="1.5" height="2" fill="${colorHex(f.colors[1])}"/></svg>`; }
function afterBattle(app, res) {
  if (!res) return;
  const me = app.state.playerId;
  const won = (res.winner === 'attacker') === (app.state.reports.find((r) => r.id === res.reportId)?.attK === me);
  toast(`${won ? 'Victory' : 'Defeat'}: ${res.reason}`, won ? 'good' : 'warning', () => app.openScreen('report', res.reportId));
  if (res.reportId) app.openScreen('report', res.reportId);
}

// ------------------------------------------------------------------ the battlefield view
export function openBattleView(app, info, onFinish) {
  const s = app.state;
  const fa = sideFlag(s, info.aK), fd = sideFlag(s, info.dK);
  const b = createBattle(
    { ...info.attacker, name: sideName(s, info.aK), flag: fa },
    { ...info.defender, name: sideName(s, info.dK), flag: fd },
    { province: info.p, seed: s.seed + ':' + s.day, siege: info.siege ? { level: Math.max(1, info.fortLevel), wallRatio: info.wallRatio } : null, playerSide: info.playerSide });
  const me = info.playerSide;
  const root = h('div', { class: 'battle-overlay' });
  const cv = h('canvas', { class: 'battle-canvas' });
  const top = h('div', { class: 'battle-top' });
  const bottom = h('div', { class: 'battle-bottom' });
  const banner = h('div', { class: 'battle-banner' });
  const logBox = h('div', { class: 'battle-log' });
  root.append(top, h('div', { class: 'battle-mid' }, cv, banner, logBox), bottom);
  document.body.append(root);
  const g = cv.getContext('2d');
  let speed = 1, paused = false, sel = new Set(), drag = null, done = false, scale = 1, ox = 0, oy = 0, lastT = performance.now(), lastLog = 0;
  const bg = renderGround(b.field);
  const flagFor = (side) => (side === 0 ? fa : fd);
  // --- layout
  const resize = () => {
    const r = cv.parentElement.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1;
    cv.width = r.width * dpr; cv.height = r.height * dpr; cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
    scale = Math.min(r.width / FW, r.height / FH); ox = (r.width - FW * scale) / 2; oy = (r.height - FH * scale) / 2;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  window.addEventListener('resize', resize);
  const toField = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left - ox) / scale, y: (e.clientY - r.top - oy) / scale }; };
  const blockAt = (pt, side = null) => b.blocks.filter((x) => x.men > 0 && x.state !== 'fled' && (side == null || x.side === side)).find((x) => Math.hypot(x.x - pt.x, x.y - pt.y) < x.r + 4);
  // --- header
  const heads = [0, 1].map((i) => {
    const S = b.sides[i];
    const stat = h('div', { class: 'small' }), bar = h('i', { style: { background: colorHex(flagFor(i).colors[0]) } });
    const el = h('div', { class: 'bt-side' + (i === me ? ' mine' : '') }, h('span', { class: 'flagbox', html: flagSvgSmall(flagFor(i)) }),
      h('div', null, h('b', null, S.name, i === me ? ' (you)' : ''), stat, h('div', { class: 'bt-bar' }, bar)));
    const update = () => {
      const men = b.blocks.filter((x) => x.side === i && !x.general).reduce((a, x) => a + x.men, 0);
      const start = b.blocks.filter((x) => x.side === i && !x.general).reduce((a, x) => a + x.max, 0);
      const mor = b.blocks.filter((x) => x.side === i && x.men > 0 && x.state !== 'fled' && !x.general); const avg = mor.length ? mor.reduce((a, x) => a + Math.max(0, x.morale), 0) / mor.length : 0;
      stat.textContent = `${fmtNum(men)} / ${fmtNum(start)} men · morale ${Math.round(avg)}${S.generalSlain ? ' · GENERAL SLAIN' : S.general ? ` · ${S.general.name}` : ''}`;
      bar.style.width = (men / Math.max(1, start) * 100) + '%';
    };
    return { el, update };
  });
  const clock = h('span', { class: 'bt-clock' });
  const updateTop = () => { for (const hd of heads) hd.update(); clock.textContent = `${Math.floor(b.t / 60)}:${String(Math.floor(b.t % 60)).padStart(2, '0')}`; };
  const renderTop = () => {
    top.innerHTML = '';
    const sp = (v, label) => h('button', { class: 'btn small' + (speed === v && !paused ? ' active' : ''), onclick: () => { speed = v; paused = false; renderTop(); } }, label);
    top.append(heads[0].el,
      h('div', { class: 'bt-center' }, h('div', null, h('b', null, info.siege ? `Assault on ${info.p.name}` : `Battle at ${info.p.name}`)), h('div', { class: 'small muted' }, b.field.label),
        b.phase === 'deploy' ? h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => { startBattle(b); renderTop(); renderBottom(); } }, 'Begin the battle'), h('button', { class: 'btn small', tip: 'Let both sides fight it out on their own and see the result.', onclick: finishAuto }, 'Auto-finish'))
          : h('div', { class: 'row' }, clock, h('button', { class: 'btn small' + (paused ? ' active' : ''), onclick: () => { paused = !paused; renderTop(); } }, paused ? '▶' : '❚❚'), sp(1, '1×'), sp(2, '2×'), sp(4, '4×'),
            h('button', { class: 'btn small', tip: 'Let the AI finish the battle for both sides.', onclick: finishAuto }, 'Auto-finish'),
            h('button', { class: 'btn small danger', tip: 'Sound the retreat: you lose, but most of your army escapes.', onclick: () => { withdraw(b, me); } }, 'Withdraw'))),
      heads[1].el);
    updateTop();
  };
  // --- unit cards strip
  let bottomSig = '';
  const updateBottom = () => { const sig = b.blocks.filter((x) => x.side === me && x.men > 0 && x.state !== 'fled').map((x) => x.type + (x.state === 'routing' ? 'r' : '') + Math.round(x.men / 10) + (sel.has(x.id) ? 's' : '')).join(','); if (sig !== bottomSig) renderBottom(); };
  const renderBottom = () => {
    bottomSig = b.blocks.filter((x) => x.side === me && x.men > 0 && x.state !== 'fled').map((x) => x.type + (x.state === 'routing' ? 'r' : '') + Math.round(x.men / 10) + (sel.has(x.id) ? 's' : '')).join(',');
    bottom.innerHTML = '';
    const mine = b.blocks.filter((x) => x.side === me && x.men > 0 && x.state !== 'fled');
    const groups = new Map(); for (const x of mine) { if (!groups.has(x.type)) groups.set(x.type, []); groups.get(x.type).push(x); }
    const strip = h('div', { class: 'bt-cards' });
    for (const [t, list] of groups) {
      const men = list.reduce((a, x) => a + x.men, 0), mor = list.reduce((a, x) => a + Math.max(0, x.morale), 0) / list.length;
      const on = list.every((x) => sel.has(x.id));
      const card = h('div', { class: 'bt-card' + (on ? ' on' : '') + (list.some((x) => x.state === 'routing') ? ' routing' : ''), tip: ' ', onclick: (e) => { if (!e.shiftKey) sel.clear(); for (const x of list) sel.add(x.id); renderBottom(); } },
        h('span', { html: unitArt(t, flagFor(me), 74, 51) }), h('div', { class: 'small' }, h('b', null, UNITS[t].name), ` ×${list.length}`), h('div', { class: 'small' }, `${fmtNum(men)} men`),
        h('div', { class: 'bt-bar' }, h('i', { style: { width: Math.min(100, mor) + '%', background: mor < 30 ? '#c8553d' : '#9a6ac8' } })));
      card._tip = () => unitCard(t, { flag: flagFor(me), count: Math.round(men) });
      strip.append(card);
    }
    const help = h('div', { class: 'small muted bt-help' }, b.phase === 'deploy' ? 'Deployment: select your blocks and right-click inside the shaded zone to place them. Then press Begin the battle.'
      : 'Left-click or drag to select · right-click ground to move, an enemy to attack' + (b.siege && me === 0 ? ', a wall or gate to batter it' : '') + ' · H halt · F hold fire · Space pause · Ctrl+A all. Keep your general (★) safe: if he falls, your whole army breaks.');
    bottom.append(strip, help);
  };
  // --- drawing
  const draw = () => {
    const W = cv.clientWidth, H = cv.clientHeight;
    g.fillStyle = '#14100c'; g.fillRect(0, 0, W, H);
    g.save(); g.translate(ox, oy); g.scale(scale, scale);
    g.drawImage(bg, 0, 0, FW, FH);
    drawWalls(g, b.field);
    if (b.phase === 'deploy') { const z = deployZone(b, me); g.fillStyle = 'rgba(255,230,140,.12)'; g.fillRect(0, z.y0, FW, z.y1 - z.y0); g.strokeStyle = 'rgba(255,230,140,.5)'; g.setLineDash([8, 6]); g.strokeRect(2, z.y0, FW - 4, z.y1 - z.y0); g.setLineDash([]); }
    for (const [x, y, side] of b.marks) { g.fillStyle = side === 0 ? 'rgba(60,20,15,.45)' : 'rgba(30,20,40,.45)'; g.fillRect(x, y, 2, 2); }
    // orders of selected blocks
    for (const x of b.blocks) if (sel.has(x.id) && x.men > 0) {
      if (x.path && x.path.length) { g.strokeStyle = 'rgba(255,240,170,.7)'; g.lineWidth = 1.5; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(x.x, x.y); for (const [px, py] of x.path) g.lineTo(px, py); g.stroke(); g.setLineDash([]); }
      if (x.target != null) { const t = b.blocks.find((y) => y.id === x.target); if (t && t.men > 0) { g.strokeStyle = 'rgba(255,90,70,.8)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x.x, x.y); g.lineTo(t.x, t.y); g.stroke(); } }
    }
    for (const x of b.blocks) if (x.men > 0 && x.state !== 'fled') drawBlock(g, x, flagFor(x.side), sel.has(x.id), x.side === me, b.t);
    for (const sh of b.shots) {
      const k = 1 - sh.life / 0.6, x = sh.x0 + (sh.x1 - sh.x0) * Math.min(1, k * 1.4), y = sh.y0 + (sh.y1 - sh.y0) * Math.min(1, k * 1.4);
      if (sh.kind === 'stone') { g.fillStyle = '#4a4540'; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
      else if (sh.kind === 'shot') { g.strokeStyle = 'rgba(255,220,120,.9)'; g.lineWidth = 1; g.beginPath(); g.moveTo(sh.x0, sh.y0); g.lineTo(x, y); g.stroke(); g.fillStyle = 'rgba(220,215,200,.5)'; g.beginPath(); g.arc(sh.x0, sh.y0, 6 * (1 - k), 0, 7); g.fill(); }
      else { const a = Math.atan2(sh.y1 - sh.y0, sh.x1 - sh.x0); g.strokeStyle = 'rgba(40,30,20,.8)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.cos(a) * 7, y - Math.sin(a) * 7); g.stroke(); }
    }
    if (drag?.box) { g.strokeStyle = '#ffe9a0'; g.lineWidth = 1 / scale; g.strokeRect(drag.x0, drag.y0, drag.x1 - drag.x0, drag.y1 - drag.y0); }
    g.restore();
  };
  // --- input
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('mousedown', (e) => {
    const pt = toField(e);
    if (e.button === 2) { // orders
      const ids = [...sel]; if (!ids.length) return;
      const enemy = blockAt(pt, 1 - me);
      if (enemy && b.phase === 'battle') order(b, ids, { type: 'attack', target: enemy.id });
      else {
        const c = cellAt(pt.x, pt.y);
        if (b.phase === 'battle' && b.siege && me === 0 && c >= 0 && (b.field.kind[c] === K.wall || b.field.kind[c] === K.gate) && b.field.hp[c] > 0) order(b, ids, { type: 'wall', cell: c });
        else order(b, ids, { type: 'move', x: pt.x, y: pt.y, run: e.shiftKey });
      }
      return;
    }
    const own = blockAt(pt, me);
    if (own) { if (!e.shiftKey) sel.clear(); sel.add(own.id); renderBottom(); drag = null; return; }
    drag = { x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y, box: false };
  });
  cv.addEventListener('mousemove', (e) => { if (!drag) return; const pt = toField(e); drag.x1 = pt.x; drag.y1 = pt.y; drag.box = Math.abs(drag.x1 - drag.x0) + Math.abs(drag.y1 - drag.y0) > 8; });
  window.addEventListener('mouseup', onUp);
  function onUp(e) {
    if (!drag) return;
    if (drag.box) { const [x0, x1] = [Math.min(drag.x0, drag.x1), Math.max(drag.x0, drag.x1)], [y0, y1] = [Math.min(drag.y0, drag.y1), Math.max(drag.y0, drag.y1)]; if (!e.shiftKey) sel.clear(); for (const x of b.blocks) if (x.side === me && x.men > 0 && x.x >= x0 && x.x <= x1 && x.y >= y0 && x.y <= y1) sel.add(x.id); }
    else if (!e.shiftKey) sel.clear();
    drag = null; renderBottom();
  }
  const onKey = (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === ' ') { paused = !paused; renderTop(); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === 'h' || e.key === 'H') order(b, [...sel], { type: 'halt' });
    else if (e.key === 'f' || e.key === 'F') { const on = ![...sel].every((id) => b.blocks.find((x) => x.id === id)?.hold); order(b, [...sel], { type: 'hold', on }); toast(on ? 'Holding fire.' : 'Fire at will.', 'info'); }
    else if ((e.key === 'a' || e.key === 'A') && (e.ctrlKey || e.metaKey)) { sel = new Set(b.blocks.filter((x) => x.side === me && x.men > 0).map((x) => x.id)); renderBottom(); e.preventDefault(); }
    else if (e.key === 'Escape') { sel.clear(); renderBottom(); }
    else if (['1', '2', '3'].includes(e.key)) { speed = [1, 2, 4][+e.key - 1]; paused = false; renderTop(); }
    e.stopPropagation();
  };
  window.addEventListener('keydown', onKey, true);
  // --- loop
  function finishAuto() { runToEnd(b); end(); }
  const loop = (t) => {
    if (done) return;
    const dt = Math.min(0.1, (t - lastT) / 1000); lastT = t;
    if (!paused && b.phase === 'battle' && !b.over) { const n = Math.ceil(speed * dt / 0.05); for (let i = 0; i < n && !b.over; i++) step(b, speed * dt / n); }
    draw();
    if (t - lastLog > 400) { lastLog = t; updateTop(); if (b.log.length) { logBox.innerHTML = ''; for (const l of b.log.slice(-5)) logBox.append(h('div', null, l.text)); } updateBottom(); }
    banner.textContent = b.phase === 'deploy' ? 'Deploy your army' : paused ? 'Paused' : '';
    banner.style.display = banner.textContent ? 'block' : 'none';
    if (b.over) { end(); return; }
    requestAnimationFrame(loop);
  };
  function end() {
    if (done) return; done = true;
    draw(); updateTop();
    const result = toResult(b);
    const won = b.winner === me;
    const mineR = me === 0 ? result.attacker : result.defender, theirR = me === 0 ? result.defender : result.attacker;
    const lost = (r) => Object.values(r.losses).reduce((a, v) => a + v, 0);
    const panel = h('div', { class: 'battle-end ' + (won ? 'won' : 'lost') }, h('h2', null, won ? 'Victory!' : 'Defeat'), h('p', null, b.reason),
      h('div', { class: 'small' }, `Your losses: ${fmtNum(lost(mineR))} men · Enemy losses: ${fmtNum(lost(theirR))} men${b.wallDamage ? ` · wall damage ${fmtNum(b.wallDamage)}` : ''}`),
      h('button', { class: 'btn primary', style: { marginTop: '10px' }, onclick: close }, 'Return to the campaign'));
    root.append(panel);
    function close() { cleanup(); onFinish(result); }
  }
  function cleanup() { window.removeEventListener('resize', resize); window.removeEventListener('mouseup', onUp); window.removeEventListener('keydown', onKey, true); root.remove(); }
  requestAnimationFrame(() => { resize(); sel = new Set(b.blocks.filter((x) => x.side === me && !x.general).map((x) => x.id)); renderTop(); renderBottom(); lastT = performance.now(); requestAnimationFrame(loop); });
  return b;
}
function flagSvgSmall(f) { return f ? `<svg viewBox="0 0 30 20" width="30" height="20"><rect width="30" height="20" fill="${colorHex(f.colors[0])}"/><rect y="13" width="30" height="7" fill="${colorHex(f.colors[1])}"/></svg>` : ''; }

function drawBlock(g, x, flag, selected, mine, t) {
  const u = UNITS[x.type]; const c1 = colorHex(flag.colors[0]), c2 = colorHex(flag.colors[1]);
  const w = x.r * (u.cls === 'cavalry' ? 2.3 : u.cls === 'siege' ? 1.8 : 2.5) * Math.max(0.55, Math.sqrt(x.men / x.max)), hh = x.r * (u.cls === 'siege' ? 1.4 : 1.05) * Math.max(0.6, Math.sqrt(x.men / x.max));
  g.save(); g.translate(x.x, x.y); g.rotate(x.face + Math.PI / 2);
  const routing = x.state === 'routing';
  g.globalAlpha = routing ? 0.55 + 0.25 * Math.sin(t * 8) : 1;
  g.fillStyle = c1; g.strokeStyle = selected ? '#ffe36a' : mine ? '#f3e6c4' : '#1a120a'; g.lineWidth = selected ? 2.6 : 1.4;
  g.beginPath(); g.rect(-w / 2, -hh / 2, w, hh); g.fill(); g.stroke();
  g.fillStyle = c2; g.fillRect(-w / 2, -hh / 2, w, Math.max(2, hh * 0.22)); // front rank in the second colour
  // rank lines / riders
  g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 0.8;
  const ranks = u.cls === 'cavalry' ? 2 : u.cls === 'siege' ? 0 : 3;
  for (let i = 1; i <= ranks; i++) { const yy = -hh / 2 + hh * i / (ranks + 1); g.beginPath(); g.moveTo(-w / 2 + 2, yy); g.lineTo(w / 2 - 2, yy); g.stroke(); }
  if (x.general) { g.fillStyle = '#ffd860'; g.font = 'bold 12px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('★', 0, 1); }
  g.restore();
  g.globalAlpha = 1;
  // label and morale bar (screen-aligned)
  g.font = '9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (!x.general) { g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 2.5; const lbl = (UNIT_GLYPH[x.type] || '') + Math.round(x.men); g.strokeText(lbl, x.x, x.y); g.fillText(lbl, x.x, x.y); }
  const mw = 22, mf = Math.max(0, Math.min(1, x.morale / 100));
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(x.x - mw / 2, x.y + x.r * 0.75, mw, 3);
  g.fillStyle = routing ? '#ff6a4a' : mf < 0.3 ? '#e09040' : '#b78ae8'; g.fillRect(x.x - mw / 2, x.y + x.r * 0.75, mw * mf, 3);
  if (x.hold) { g.fillStyle = '#fff'; g.fillText('✋', x.x + mw / 2 + 6, x.y + x.r * 0.75); }
}
function drawWalls(g, f) {
  if (!f.castle) return;
  const mat = f.castle.material;
  const base = mat === 'wood' ? [122, 88, 52] : mat === 'stone' ? [150, 144, 134] : [112, 108, 104];
  for (let i = 0; i < f.kind.length; i++) {
    const k = f.kind[i]; if (k !== K.wall && k !== K.gate) continue;
    const x = (i % GW) * CELL, y = ((i / GW) | 0) * CELL;
    if (f.hp[i] <= 0) { g.fillStyle = 'rgba(110,100,90,.8)'; for (let j = 0; j < 6; j++) g.fillRect(x + ((i * 7 + j * 5) % 17), y + ((i * 3 + j * 11) % 17), 3, 3); continue; }
    const r = f.hp[i] / f.maxHp[i];
    const c = base.map((v) => Math.round(v * (0.65 + 0.35 * r)));
    if (k === K.gate) { g.fillStyle = '#5a3a1e'; g.fillRect(x, y, CELL, CELL); g.strokeStyle = '#2a1a0a'; g.lineWidth = 2; g.strokeRect(x + 2, y + 2, CELL - 4, CELL - 4); continue; }
    g.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`; g.fillRect(x, y, CELL, CELL);
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1;
    if (mat === 'wood') { for (let j = 3; j < CELL; j += 5) { g.beginPath(); g.moveTo(x + j, y); g.lineTo(x + j, y + CELL); g.stroke(); } }
    else { g.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1); g.beginPath(); g.moveTo(x, y + CELL / 2); g.lineTo(x + CELL, y + CELL / 2); g.moveTo(x + CELL / 2, y); g.lineTo(x + CELL / 2, y + CELL / 2); g.stroke(); }
    if (r < 0.5) { g.strokeStyle = 'rgba(30,20,10,.7)'; g.beginPath(); g.moveTo(x + 3, y + 4); g.lineTo(x + 10, y + 12); g.lineTo(x + 7, y + 17); g.stroke(); }
  }
}
/** Pre-render the static ground with smooth shading: grass/sand/snow, hills, forests, rocks, water, river, fords, roads. */
function renderGround(f) {
  const c = document.createElement('canvas'); c.width = FW; c.height = FH; const g = c.getContext('2d');
  const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
  const base = hex(f.ground);
  const field = (fn) => { const a = new Float32Array(GW * GH); for (let i = 0; i < a.length; i++) a[i] = fn(i); return a; };
  const forest = field((i) => (f.kind[i] === K.forest ? 1 : 0)), water = field((i) => (f.kind[i] === K.water ? 1 : 0)), rock = field((i) => (f.kind[i] === K.rock ? 1 : 0)), road = field((i) => (f.kind[i] === K.road ? 1 : 0));
  const bil = (a, x, y) => { // bilinear sample at field coords
    const fx = Math.max(0, Math.min(GW - 1.001, x / CELL - 0.5)), fy = Math.max(0, Math.min(GH - 1.001, y / CELL - 0.5));
    const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0, i = y0 * GW + x0;
    return (a[i] * (1 - tx) + a[i + 1] * tx) * (1 - ty) + (a[i + GW] * (1 - tx) + a[i + GW + 1] * tx) * ty;
  };
  const img = g.createImageData(FW, FH), d = img.data;
  let rs = 7; const rnd = () => ((rs = (rs * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const S = 2; // compute every 2 px, fill 2x2
  for (let y = 0; y < FH; y += S) for (let x = 0; x < FW; x += S) {
    const e = bil(f.elev, x, y), shade = (bil(f.elev, x - 6, y - 6) - bil(f.elev, x + 6, y + 6)) * 1.6;
    const fo = bil(forest, x, y), wa = bil(water, x, y), ro = bil(rock, x, y), rd = bil(road, x, y);
    let col = base.map((v) => v * (0.9 + e * 0.25 + shade));
    if (fo > 0.15) { const k = Math.min(1, (fo - 0.15) * 1.6); col = col.map((v, j) => v * (1 - k * 0.35) + [30, 60, 30][j] * k * 0.35); }
    if (rd > 0.35) col = [150, 126, 88];
    if (ro > 0.4) col = [120, 114, 106].map((v) => v * (0.9 + shade));
    if (wa > 0.45) { const deep = Math.min(1, (wa - 0.45) * 3); col = [70 - deep * 15, 118 - deep * 20, 156 - deep * 15]; }
    else if (wa > 0.3) col = [196, 182, 140]; // beach
    if (f.snow && wa <= 0.45) col = col.map((v) => v * 0.6 + 255 * 0.4 * (0.6 + rnd() * 0.4));
    const n = (rnd() - 0.5) * 9;
    for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) { const k = ((y + dy) * FW + x + dx) * 4; d[k] = col[0] + n; d[k + 1] = col[1] + n; d[k + 2] = col[2] + n; d[k + 3] = 255; }
  }
  g.putImageData(img, 0, 0);
  // river: a smooth band with fords
  if (f.river) {
    const pts = f.river.map((ry, x) => [(x + 0.5) * CELL, (ry + 0.5) * CELL]);
    const curve = (w, col) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(-10, pts[0][1]); for (let i = 1; i < pts.length - 1; i++) { const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2; g.quadraticCurveTo(pts[i][0], pts[i][1], mx, my); } g.lineTo(FW + 10, pts[pts.length - 1][1]); g.stroke(); };
    curve(CELL * 3.4, 'rgba(120,110,70,.55)'); curve(CELL * 2.8, '#4a7ea6'); curve(CELL * 1.2, 'rgba(110,160,200,.6)');
    for (let i = 0; i < f.kind.length; i++) if (f.kind[i] === K.ford) { const x = (i % GW) * CELL, y = ((i / GW) | 0) * CELL; g.fillStyle = 'rgba(170,160,120,.55)'; g.fillRect(x, y, CELL, CELL); }
  }
  // trees and rocks as shapes
  for (let i = 0; i < f.kind.length; i++) {
    const cx = (i % GW) * CELL, cy = ((i / GW) | 0) * CELL;
    if (f.kind[i] === K.forest) for (let j = 0; j < 3; j++) {
      const tx = cx + rnd() * CELL, ty = cy + rnd() * CELL;
      g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(tx + 2, ty + 3, 5, 3, 0, 0, 7); g.fill();
      if (f.terrain === 'taiga' || f.snow) { g.fillStyle = '#26463a'; g.beginPath(); g.moveTo(tx, ty - 8); g.lineTo(tx + 5, ty + 3); g.lineTo(tx - 5, ty + 3); g.fill(); if (f.snow) { g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.moveTo(tx, ty - 8); g.lineTo(tx + 2, ty - 4); g.lineTo(tx - 2, ty - 4); g.fill(); } }
      else { g.fillStyle = `rgb(${46 + rnd() * 20},${84 + rnd() * 20},${40})`; g.beginPath(); g.arc(tx, ty, 4.5 + rnd() * 2.5, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.08)'; g.beginPath(); g.arc(tx - 1.5, ty - 1.5, 2, 0, 7); g.fill(); }
    } else if (f.kind[i] === K.rock && rnd() < 0.7) { g.fillStyle = '#6f6a63'; g.beginPath(); g.moveTo(cx + 2, cy + 18); g.lineTo(cx + 8 + rnd() * 4, cy + 2); g.lineTo(cx + 18, cy + 18); g.fill(); g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.moveTo(cx + 8, cy + 6); g.lineTo(cx + 11, cy + 4); g.lineTo(cx + 12, cy + 10); g.fill(); }
    else if (f.dunes && f.kind[i] === K.open && i % 9 === 0) { g.strokeStyle = 'rgba(150,110,60,.3)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(cx - 8, cy + 12); g.quadraticCurveTo(cx + 6, cy, cx + 26, cy + 12); g.stroke(); }
  }
  return c;
}
void flagEl;
