// Battle prompt and real-time tactical battle view (patch 1.1).
// When a battle involving the player starts, the game pauses and asks: Auto-resolve or Manual. Manual opens a
// top-down battlefield built from the actual province (terrain, river, coast, castle walls for sieges).
import { seasonOf, SEASONS } from '../world/seasons.js';
import { h, modal, toast } from './dom.js';
import { withRng, kchip, flagEl } from './common.js';
import { UNIT_GLYPH } from './icons.js';
import { unitArt } from './unitart.js';
import { unitCard } from './unitcard.js';
import { fmtNum } from '../core/util.js';
import { UNITS } from '../data/units.js';
import { colorHex } from '../data/flags.js';
import { pendingBattleInfo, resolvePendingBattle } from '../military/armies.js';
import { resolvePrisoners } from '../military/prisoners.js';
import { strength, unitCount } from '../military/combat.js';
import { AMMO, CAMP, createBattle, startBattle, step, order, withdraw, toResult, runToEnd, deployZone } from '../battle/tactical.js';
import { FW, FH, CELL, GW, GH, K, cellAt } from '../battle/field.js';
import { battleAudio } from '../audio/battle.js';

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
/** 1.1 prisoners of war: the victor decides their fate (and that of a captured general). */
export function prisonerPrompt(app, onDone) {
  const s = app.state, pr = s.pendingPrisoners; if (!pr) { onDone(); return; }
  const L = s.kingdoms[pr.from]; const gen = pr.general != null ? s.chars[pr.general] : null;
  let soldiers = 'release', general = gen ? 'ransom' : null, m;
  const peasantsOnly = Object.entries(pr.units).filter(([t]) => UNITS[t].stratum !== 'noble' && !UNITS[t].gunpowder).reduce((a, [, n]) => a + n, 0);
  const opt = (group, val, label, desc, get, set) => { const b = h('button', { class: 'btn' + (get() === val ? ' active' : ''), tip: desc, onclick: () => { set(val); render(); } }, label); return b; };
  const body = h('div');
  const render = () => {
    body.innerHTML = '';
    body.append(...[h('p', null, `After the battle at ${pr.place}, your men took ${fmtNum(pr.total)} soldiers of ${L?.name || 'the enemy'} prisoner.`),
      h('div', { class: 'bp-units' }, Object.entries(pr.units).map(([t, n]) => h('span', { class: 'bp-unit', tip: UNITS[t].name }, h('span', { html: unitArt(t, L?.flag || BARB_FLAG, 46, 32) }), h('small', null, fmtNum(n))))),
      h('h4', null, 'The soldiers'),
      h('div', { class: 'row' },
        opt('s', 'release', 'Release', 'Honour +3 and better relations with them. The prisoners walk home and rejoin their army in about three months.', () => soldiers, (v) => { soldiers = v; }),
        opt('s', 'recruit', `Recruit (${fmtNum(Math.floor(peasantsOnly * 0.2))})`, 'Up to 20% of the peasant soldiers join your army as their own unit type, with low morale (-10) and doubtful loyalty for a year. Nobles and gunners refuse. The rest are released.', () => soldiers, (v) => { soldiers = v; }),
        opt('s', 'execute', 'Execute', 'They are lost to the enemy for good. Honour -15, every realm trusts you less and fears you more, kingdoms of their faith are outraged. Your victorious army gains +5 morale in its next battle.', () => soldiers, (v) => { soldiers = v; })),
      gen ? h('h4', null, `The captured general: ${gen.name}`) : null,
      gen ? h('div', { class: 'row' },
        opt('g', 'ransom', 'Ransom', `Their realm pays up to ${fmtNum(400 + 120 * (gen.skills.martial || 0))} gold for the general's return.`, () => general, (v) => { general = v; }),
        opt('g', 'hostage', 'Keep as hostage', 'Held at your court until peace: +10 war score in your wars against them; released when the war ends.', () => general, (v) => { general = v; }),
        opt('g', 'execute', 'Execute', 'A grave crime in the eyes of the world: big diplomatic penalty, honour -25, and their ruler loses 10 legitimacy.', () => general, (v) => { general = v; })) : null,
      h('div', { class: 'row', style: { justifyContent: 'flex-end', marginTop: '10px' } }, h('button', { class: 'btn primary', onclick: done }, 'Decide'))].filter(Boolean));
  };
  const done = () => { m.close(); const cur = s.pendingPrisoners; s.pendingPrisoners = null; withRng(s, (rng) => resolvePrisoners(s, cur, { soldiers, general }, rng)); app.refreshAll(); onDone(); };
  render();
  m = modal(h('div', { class: 'battle-prompt' }, h('h2', null, 'Prisoners of war'), body), { closable: false });
}
function flagHtml(f) { return `<svg viewBox="0 0 3 2" width="27" height="18"><rect width="3" height="2" fill="${colorHex(f.colors[0])}"/><rect x="${f.div === 'plain' ? 3 : 1.5}" width="1.5" height="2" fill="${colorHex(f.colors[1])}"/></svg>`; }
function afterBattle(app, res) {
  if (!res) return;
  const me = app.state.playerId;
  const won = (res.winner === 'attacker') === (app.state.reports.find((r) => r.id === res.reportId)?.attK === me);
  toast(`${won ? 'Victory' : 'Defeat'}: ${res.reason}`, won ? 'good' : 'warning', () => app.openScreen('report', res.reportId));
  if (res.reportId) app.openScreen('report', res.reportId);
}

/** 1.4.6.1: fold repeated log lines ("Spearmen break and run! ×9"). items: [{ t, text }] -> [{ t, t2, text, n }] */
export function foldLog(items) {
  const out = [];
  for (const it of items) { const last = out[out.length - 1]; if (last && last.text === it.text) { last.n++; last.t2 = it.t; } else out.push({ t: it.t, t2: it.t, text: it.text, n: 1 }); }
  return out;
}
// ------------------------------------------------------------------ the battlefield view
export function openBattleView(app, info, onFinish) {
  const s = app.state;
  const fa = sideFlag(s, info.aK), fd = sideFlag(s, info.dK);
  const b = createBattle(
    { ...info.attacker, name: sideName(s, info.aK), flag: fa },
    { ...info.defender, name: sideName(s, info.dK), flag: fd },
    { province: info.p, season: seasonOf(s.day), seed: s.seed + ':' + s.day, siege: info.siege ? { level: Math.max(1, info.fortLevel), wallRatio: info.wallRatio } : null, playerSide: info.playerSide });
  const me = info.playerSide;
  const snd = battleAudio(me); // sound (read-only)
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
      h('div', { class: 'bt-center' }, h('div', null, h('b', null, info.siege ? `Assault on ${info.p.name}` : `Battle at ${info.p.name}`)), h('div', { class: 'small muted' }, b.field.label + (b.weather === 'rain' ? ' · rain: wet powder, handguns cannot fire' : b.weather === 'snow' ? ' · snow: slow going, wet powder' : '') + ` · ${SEASONS[seasonOf(s.day)].name.toLowerCase()}`),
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
    if (b.shake > 0) g.translate((Math.random() - 0.5) * b.shake * 8, (Math.random() - 0.5) * b.shake * 8);
    g.drawImage(bg, 0, 0, FW, FH);
    for (const c of b.camps || []) drawCamp(g, c, flagFor(c.side), b.t);
    drawWalls(g, b.field);
    if (b.phase === 'deploy') { const z = deployZone(b, me); g.fillStyle = 'rgba(255,230,140,.12)'; g.fillRect(0, z.y0, FW, z.y1 - z.y0); g.strokeStyle = 'rgba(255,230,140,.5)'; g.setLineDash([8, 6]); g.strokeRect(2, z.y0, FW - 4, z.y1 - z.y0); g.setLineDash([]); }
    for (let i = 0; i < b.marks.length; i++) { const [x, y, side] = b.marks[i]; g.fillStyle = i % 3 ? 'rgba(110,20,15,.45)' : side === 0 ? 'rgba(70,50,40,.8)' : 'rgba(50,40,60,.8)'; if (i % 3) { g.beginPath(); g.ellipse(x, y, 2.2, 1.3, i, 0, 7); g.fill(); } else g.fillRect(x - 1.5, y - 0.6, 3, 1.2); } // blood and fallen men
    // orders of selected blocks
    for (const x of b.blocks) if (sel.has(x.id) && x.men > 0) {
      if (x.path && x.path.length) { g.strokeStyle = 'rgba(255,240,170,.7)'; g.lineWidth = 1.5; g.setLineDash([5, 5]); g.beginPath(); g.moveTo(x.x, x.y); for (const [px, py] of x.path) g.lineTo(px, py); g.stroke(); g.setLineDash([]); }
      if (x.target != null) { const t = b.blocks.find((y) => y.id === x.target); if (t && t.men > 0) { g.strokeStyle = 'rgba(255,90,70,.8)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x.x, x.y); g.lineTo(t.x, t.y); g.stroke(); } }
    }
    for (const x of b.blocks) if (x.men > 0 && x.state !== 'fled') drawBlock(g, x, flagFor(x.side), sel.has(x.id), x.side === me, b.t, app.prefs.battleColors !== 'flag');
    for (const sh of b.shots) {
      const k = 1 - sh.life / 0.6, kk = Math.min(1, k * 1.4), x = sh.x0 + (sh.x1 - sh.x0) * kk, y = sh.y0 + (sh.y1 - sh.y0) * kk;
      const arcH = (sh.kind === 'arrow' ? 26 : sh.kind === 'stone' ? 50 : 0) * Math.sin(kk * Math.PI); // arrows and stones fly in an arc
      if (sh.kind === 'stone' || sh.kind === 'ball') { g.fillStyle = sh.kind === 'ball' ? '#25221f' : '#4a4540'; g.beginPath(); g.arc(x, y - arcH, sh.kind === 'ball' ? 2.4 : 3.2, 0, 7); g.fill(); }
      else if (sh.kind === 'shot') { g.strokeStyle = 'rgba(255,225,140,.85)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(sh.x0 + (sh.x1 - sh.x0) * Math.max(0, kk - 0.3), sh.y0 + (sh.y1 - sh.y0) * Math.max(0, kk - 0.3)); g.lineTo(x, y); g.stroke(); }
      else { const a = Math.atan2(sh.y1 - sh.y0 - (sh.kind === 'arrow' ? 26 * Math.PI * Math.cos(kk * Math.PI) / Math.max(1, Math.hypot(sh.x1 - sh.x0, sh.y1 - sh.y0)) * 30 : 0), sh.x1 - sh.x0); g.strokeStyle = sh.kind === 'bolt' ? 'rgba(30,22,14,.95)' : 'rgba(40,30,20,.85)'; g.lineWidth = sh.kind === 'bolt' ? 1.4 : 1; const L = sh.kind === 'bolt' ? 5 : 8; g.beginPath(); g.moveTo(x, y - arcH); g.lineTo(x - Math.cos(a) * L, y - arcH - Math.sin(a) * L); g.stroke(); }
    }
    for (const m of b.smoke) { g.fillStyle = `rgba(225,222,214,${Math.min(0.55, m.a * 0.45)})`; g.beginPath(); g.arc(m.x, m.y, m.r, 0, 7); g.fill(); }
    for (const f of b.fx) {
      if (f.kind === 'flash') { g.fillStyle = `rgba(255,220,120,${f.life * 3.2})`; g.beginPath(); g.arc(f.x, f.y, 5, 0, 7); g.fill(); }
      else if (f.kind === 'impact') { const r = (0.6 - f.life) * 70; g.strokeStyle = `rgba(255,240,200,${f.life * 1.4})`; g.lineWidth = 2; g.beginPath(); g.arc(f.x, f.y, r, 0, 7); g.stroke(); for (let i = 0; i < 8; i++) { const a = i * 0.785; g.beginPath(); g.moveTo(f.x + Math.cos(a) * r * 0.5, f.y + Math.sin(a) * r * 0.5); g.lineTo(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r); g.stroke(); } }
    }
    if (b.weather === 'snow') { g.fillStyle = 'rgba(235,240,250,.12)'; g.fillRect(0, 0, FW, FH); g.fillStyle = 'rgba(250,252,255,.8)'; for (let i = 0; i < 140; i++) { const rx = (hash(i, 7) * FW + b.t * 18 + Math.sin(b.t + i) * 6) % FW, ry = (hash(i, 3) * FH + b.t * 50) % FH; g.fillRect(rx, ry, 2, 2); } }
    if (b.weather === 'rain') { g.strokeStyle = 'rgba(190,205,225,.25)'; g.lineWidth = 1; g.beginPath(); for (let i = 0; i < 160; i++) { const rx = (hash(i, 7) * FW + b.t * 60) % FW, ry = (hash(i, 3) * FH + b.t * 420) % FH; g.moveTo(rx, ry); g.lineTo(rx - 3, ry + 9); } g.stroke(); }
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
    snd.frame(b, paused, dt);
    draw();
    if (t - lastLog > 400) { lastLog = t; updateTop(); if (b.log.length) { logBox.innerHTML = ''; for (const l of foldLog(b.log.slice(-40)).slice(-5)) logBox.append(h('div', null, l.text + (l.n > 1 ? ` ×${l.n}` : ''))); } updateBottom(); }
    banner.textContent = b.phase === 'deploy' ? 'Deploy your army' : paused ? 'Paused' : '';
    banner.style.display = banner.textContent ? 'block' : 'none';
    if (b.over) { end(); return; }
    requestAnimationFrame(loop);
  };
  function end() {
    if (done) return; done = true;
    snd.end(b);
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
  function cleanup() { snd.stop(); window.removeEventListener('resize', resize); window.removeEventListener('mouseup', onUp); window.removeEventListener('keydown', onKey, true); root.remove(); }
  requestAnimationFrame(() => { resize(); sel = new Set(b.blocks.filter((x) => x.side === me && !x.general).map((x) => x.id)); renderTop(); renderBottom(); lastT = performance.now(); requestAnimationFrame(loop); });
  return b;
}
function flagSvgSmall(f) { return f ? `<svg viewBox="0 0 30 20" width="30" height="20"><rect width="30" height="20" fill="${colorHex(f.colors[0])}"/><rect y="13" width="30" height="7" fill="${colorHex(f.colors[1])}"/></svg>` : ''; }

// 1.1 battle visuals (approved): blocks are drawn as ranks of small figures that thin out as men fall; routing men
// scatter; charging horse kick up dust; impacts burst; muzzle flashes and smoke; ammunition is shown under shooters.
const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function drawFigure(g, cls, type, fx, fy, c1, c2, front) {
  if (cls === 'cavalry') {
    g.fillStyle = '#3b2a1c'; g.beginPath(); g.ellipse(fx, fy + 1, 2.1, 3.6, 0, 0, 7); g.fill(); // horse seen from above
    g.fillStyle = c1; g.beginPath(); g.arc(fx, fy + 0.5, 1.5, 0, 7); g.fill();
    g.fillStyle = front ? c2 : '#d9c7a0'; g.beginPath(); g.arc(fx, fy - 0.4, 0.8, 0, 7); g.fill();
    if (type === 'knight' || type === 'holy_knight' || type === 'bodyguard') { g.strokeStyle = '#ddd'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(fx + 1.2, fy + 1); g.lineTo(fx + 1.2, fy - 5); g.stroke(); }
    return;
  }
  g.fillStyle = c1; g.beginPath(); g.arc(fx, fy + 0.6, 1.35, 0, 7); g.fill();
  g.fillStyle = '#d9c7a0'; g.beginPath(); g.arc(fx, fy - 0.3, 0.75, 0, 7); g.fill();
  if (front) { g.fillStyle = c2; g.fillRect(fx - 1.4, fy - 1.9, 2.8, 0.9); }
  g.strokeStyle = 'rgba(30,25,20,.85)'; g.lineWidth = 0.45; g.beginPath();
  if (type === 'pikeman') { g.moveTo(fx + 0.8, fy + 1); g.lineTo(fx + 0.8, fy - 7); }
  else if (type === 'spearman' || type === 'militia') { g.moveTo(fx + 0.8, fy + 1); g.lineTo(fx + 0.8, fy - 4); }
  else if (type === 'archer' || type === 'crossbowman') { g.moveTo(fx - 1.2, fy - 1.6); g.quadraticCurveTo(fx, fy - 2.8, fx + 1.2, fy - 1.6); }
  else if (type === 'handgunner') { g.moveTo(fx + 0.6, fy); g.lineTo(fx + 0.6, fy - 4); }
  else { g.moveTo(fx + 0.9, fy + 0.4); g.lineTo(fx + 0.9, fy - 2.6); }
  g.stroke();
}
function drawEngine(g, type, fx, fy, c1) {
  g.fillStyle = '#6b4a2b'; g.fillRect(fx - 4, fy - 3, 8, 6);
  g.strokeStyle = '#3a2614'; g.lineWidth = 1; g.strokeRect(fx - 4, fy - 3, 8, 6);
  if (type === 'cannon') { g.fillStyle = '#5a5248'; g.fillRect(fx - 1.2, fy - 8, 2.4, 9); }
  else if (type === 'ram') { g.fillStyle = '#4a3a28'; g.fillRect(fx - 1, fy - 7, 2, 10); }
  else { g.strokeStyle = '#3a2614'; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx + 3, fy - 8); g.stroke(); }
  g.fillStyle = c1; g.fillRect(fx - 4, fy + 3, 8, 1.4);
}
// 1.4.6.1: friend/foe colours - your troops always blue, the enemy always red (standards keep the flag); Options can switch back to flag colours
const SIDE_COL = { mine: ['#3d6fb8', '#a9c9f0'], foe: ['#b8473a', '#f0b0a4'] };
function drawBlock(g, x, flag, selected, mine, t, sideMode = true) {
  const u = UNITS[x.type]; const s1 = colorHex(flag.colors[0]), s2 = colorHex(flag.colors[1]);
  const [c1, c2] = sideMode ? SIDE_COL[mine ? 'mine' : 'foe'] : [s1, s2];
  const routing = x.state === 'routing';
  if (routing) x.routT = (x.routT || 0) + 1 / 60; else x.routT = 0;
  const frac = Math.max(0, x.men / Math.max(1, x.max));
  const cols = u.cls === 'cavalry' ? 6 : u.cls === 'siege' ? Math.max(1, Math.ceil(x.max)) : 8;
  const rows = u.cls === 'cavalry' ? 2 : u.cls === 'siege' ? 1 : 4;
  const total = cols * rows, shown = u.cls === 'siege' ? Math.ceil(x.men) : Math.max(1, Math.round(total * Math.sqrt(frac) * (0.4 + 0.6 * frac)));
  const sx = u.cls === 'cavalry' ? x.r * 2.1 / cols : u.cls === 'siege' ? 11 : x.r * 2.3 / cols, sy = u.cls === 'cavalry' ? 8 : 5;
  // dust and speed lines behind charging horse
  if (u.cls === 'cavalry' && (x.charge > 0 || (x.state === 'moving' && x.moveT > 1.2))) {
    const back = x.face + Math.PI;
    for (let i = 0; i < 6; i++) { const d = x.r + 6 + i * 6, j = hash(x.id, i + Math.floor(t * 6)) - 0.5; g.fillStyle = `rgba(180,160,120,${0.28 - i * 0.04})`; g.beginPath(); g.arc(x.x + Math.cos(back) * d + j * 10, x.y + Math.sin(back) * d + j * 8, 5 + i * 1.6, 0, 7); g.fill(); }
    if (x.charge > 0) { g.strokeStyle = 'rgba(255,245,210,.55)'; g.lineWidth = 1; for (let i = -1; i <= 1; i++) { const ox2 = Math.cos(x.face + Math.PI / 2) * i * x.r * 0.6, oy2 = Math.sin(x.face + Math.PI / 2) * i * x.r * 0.6; g.beginPath(); g.moveTo(x.x + ox2 + Math.cos(back) * x.r, x.y + oy2 + Math.sin(back) * x.r); g.lineTo(x.x + ox2 + Math.cos(back) * (x.r + 22), x.y + oy2 + Math.sin(back) * (x.r + 22)); g.stroke(); } }
  }
  g.save(); g.translate(x.x, x.y); g.rotate(x.face + Math.PI / 2);
  if (sideMode && !routing) { g.fillStyle = mine ? 'rgba(70,130,220,.22)' : 'rgba(220,70,55,.22)'; g.strokeStyle = mine ? 'rgba(150,195,250,.85)' : 'rgba(250,150,135,.85)'; g.lineWidth = 1.1; g.fillRect(-cols * sx / 2 - 2, -rows * sy / 2 - 3, cols * sx + 4, rows * sy + 6); g.strokeRect(-cols * sx / 2 - 2, -rows * sy / 2 - 3, cols * sx + 4, rows * sy + 6); }
  if (selected || x.surround >= 2) { g.strokeStyle = x.surround >= 2 ? (x.surround === 3 ? 'rgba(255,60,40,.9)' : 'rgba(255,150,60,.8)') : '#ffe36a'; g.lineWidth = 1.6; g.setLineDash(selected ? [] : [3, 3]); g.strokeRect(-cols * sx / 2 - 3, -rows * sy / 2 - 4, cols * sx + 6, rows * sy + 8); g.setLineDash([]); }
  let n = 0;
  for (let r = 0; r < rows && n < shown; r++) for (let c = 0; c < cols && n < shown; c++, n++) {
    let fx = (c - (cols - 1) / 2) * sx, fy = (r - (rows - 1) / 2) * sy;
    if (routing) { const a = hash(x.id, n) * 6.283, d = Math.min(40, x.routT * 18) * (0.3 + hash(n, x.id)); fx += Math.cos(a) * d; fy += Math.sin(a) * d + x.routT * 6; }
    else if (x.contact && r === 0) fy += (hash(n, Math.floor(t * 4)) - 0.5) * 1.5; // the front rank heaves in the press
    if (u.cls === 'siege') drawEngine(g, x.type, fx, fy, c1); else drawFigure(g, u.cls, x.type, fx, fy, c1, c2, r === 0);
  }
  if (x.general) { g.fillStyle = '#ffd860'; g.strokeStyle = '#3a2a10'; g.lineWidth = 0.8; g.font = 'bold 13px serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeText('★', 0, -rows * sy / 2 - 7); g.fillText('★', 0, -rows * sy / 2 - 7); }
  // standard bearer: a little flag behind the block
  if (!routing && !x.general) { g.strokeStyle = '#2a1c10'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(0, rows * sy / 2 + 2); g.lineTo(0, rows * sy / 2 - 7); g.stroke(); g.fillStyle = s1; g.fillRect(0, rows * sy / 2 - 7, 5, 3.2); g.fillStyle = s2; g.fillRect(0, rows * sy / 2 - 4.6, 5, 0.9); }
  g.restore();
  // label, morale and ammunition (screen-aligned)
  g.font = '9px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const by = x.y + Math.max(x.r * 0.75, rows * sy / 2 + 5);
  if (!x.general) { g.fillStyle = mine ? '#fff7dc' : '#ffd9cc'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 2.5; const lbl = (UNIT_GLYPH[x.type] || '') + Math.round(x.men); g.strokeText(lbl, x.x, by + 9); g.fillText(lbl, x.x, by + 9); }
  const mw = 22, mf = Math.max(0, Math.min(1, x.morale / 100));
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(x.x - mw / 2, by, mw, 3);
  g.fillStyle = routing ? '#ff6a4a' : mf < 0.3 ? '#e09040' : '#b78ae8'; g.fillRect(x.x - mw / 2, by, mw * mf, 3);
  if (AMMO[x.type]) { const af = Math.max(0, x.ammo / AMMO[x.type]); g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(x.x - mw / 2, by + 3.5, mw, 2.5); g.fillStyle = af < 0.25 ? '#e0a040' : '#d8d0a8'; g.fillRect(x.x - mw / 2, by + 3.5, mw * af, 2.5); }
  if (x.hold) { g.fillStyle = '#fff'; g.fillText('✋', x.x + mw / 2 + 6, by); }
  if (x.charge > 0 && !routing) { g.font = 'bold 11px serif'; g.fillStyle = '#ffe9a0'; g.strokeStyle = 'rgba(60,20,0,.85)'; g.lineWidth = 3; g.strokeText('CHARGE!', x.x, x.y - x.r - 12); g.fillText('CHARGE!', x.x, x.y - x.r - 12); }
  if (x.surround === 3 && !routing) { g.font = 'bold 9px sans-serif'; g.fillStyle = '#ff8a70'; g.fillText('SURROUNDED', x.x, x.y - x.r - 4); }
}
function drawCamp(g, c, flag, t) {
  g.save(); g.translate(c.x, c.y);
  g.strokeStyle = c.raided ? 'rgba(60,30,20,.5)' : 'rgba(255,240,190,.35)'; g.setLineDash([4, 4]); g.lineWidth = 1; g.beginPath(); g.arc(0, 0, CAMP.radius, 0, 7); g.stroke(); g.setLineDash([]);
  const tents = [[-26, -6], [0, -12], [26, -6], [-14, 12], [14, 12]];
  for (const [tx, ty] of tents) {
    g.fillStyle = c.raided ? '#3a2a22' : '#e8dcc0'; g.strokeStyle = '#5a4630'; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(tx - 8, ty + 6); g.lineTo(tx, ty - 7); g.lineTo(tx + 8, ty + 6); g.closePath(); g.fill(); g.stroke();
    if (c.raided) { g.fillStyle = `rgba(255,${120 + 60 * Math.sin(t * 9 + tx)},40,.7)`; g.beginPath(); g.arc(tx, ty, 3 + Math.sin(t * 7 + ty), 0, 7); g.fill(); }
  }
  g.strokeStyle = '#2a1c10'; g.beginPath(); g.moveTo(0, -12); g.lineTo(0, -28); g.stroke();
  g.fillStyle = colorHex(flag.colors[0]); g.fillRect(0, -28, 11, 7); g.fillStyle = colorHex(flag.colors[1]); g.fillRect(0, -23, 11, 2);
  g.restore();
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
