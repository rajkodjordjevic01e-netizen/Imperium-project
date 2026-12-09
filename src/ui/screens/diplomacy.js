import { rivalOf } from '../../diplomacy/rivals.js';
// Diplomacy: realm list, kingdom detail (relations, intel, proposals, war), war detail with peace offers,
// vassals/federations/coalitions, espionage.
import { faithName } from '../../faith/faith.js';
import { CULTURE_GROUPS, groupOf } from '../../data/cultures.js';
import { cultureName, rulerTitle } from '../../culture/culture.js';
import { knowsKingdom } from '../../intel/fog.js';
import { h, confirmDialog } from '../dom.js';
import { portrait } from '../icons.js';
import { flagEl, kchip, section, bar, kv, withRng, costList, nice, unitsLine, charLabel } from '../common.js';
import { fmtNum, fmtDate, DAYS_PER_YEAR } from '../../core/util.js';
import { GOVERNMENTS, RELIGIONS, PERSONALITIES } from '../../data/politics.js';
import { TREATY_TYPES, treatiesOf, vassalsOf, overlordOf, federationOf, leaveFederation, coalitionsOf, alliesOf } from '../../diplomacy/treaties.js';
import { ACTIONS, canPropose, propose, evaluateProposal, militaryPower, cancelTreaty, marriageCandidates } from '../../diplomacy/actions.js';
import { opinion, dims, memories } from '../../diplomacy/relations.js';
import { WAR_GOALS, isAtWar, warsOf, canDeclareWar, declareWar, sideOf, leaveWar, separatePeace } from '../../diplomacy/wars.js';
import { describeTerms } from '../../diplomacy/terms.js';
import { clauseValid, clauseCost, termsCost, termsValid, scoreFor, describeClauses } from '../../diplomacy/peacetable.js';
import { describeGoals } from '../../ai/explain.js';
import { age, isAdult } from '../../dynasty/characters.js';
import { MISSIONS, SPY_COST, spyCapacity, recruitSpy, successChance, sendMission, classifyIntel, publicInfo } from '../../intel/espionage.js';
import { netOf, agentsOn, agentsAssigned, assignAgents, isNetMission, canNetMission, spymasterOf } from '../../intel/networks.js';
import { casusBelli } from '../../diplomacy/casusbelli.js';
import { revealsCb } from '../../diplomacy/greatpowers.js';
import { CB } from '../../data/diplo.js';
import { canAnnexVassal, annexVassal, releaseVassal } from '../../territory/expansion.js';
import { TECHS } from '../../data/techs.js';
import { BARBARIAN } from '../../military/armies.js';

const relClass = (o) => (o >= 30 ? 'good' : o <= -30 ? 'bad' : '');
function statusPills(app, kid) {
  const s = app.state, me = s.playerId; if (me == null) return [];
  const out = [];
  if (isAtWar(s, me, kid)) out.push(h('span', { class: 'pill war' }, 'war'));
  if (rivalOf(s, me) === kid) out.push(h('span', { class: 'pill war', tip: 'Your rival: relations -30, no treaties, war score against them +20%.' }, 'our rival'));
  if (rivalOf(s, kid) === me) out.push(h('span', { class: 'pill war', tip: 'They named you their rival.' }, 'their rival'));
  for (const t of treatiesOf(s, me)) if (t.a === kid || t.b === kid) out.push(h('span', { class: 'pill ' + (['alliance', 'defensive_pact'].includes(t.type) ? 'ally' : t.type === 'vassal' ? 'vassal' : ''), tip: TREATY_TYPES[t.type].desc }, t.type === 'vassal' ? (t.a === me ? 'our vassal' : 'our overlord') : TREATY_TYPES[t.type].name));
  return out;
}

let filter = 'known';
export const diplomacy = {
  title: 'Diplomacy',
  headerExtra(app) {
    return h('div', { class: 'choice' }, [['known', 'Known realms'], ['neighbours', 'Neighbours'], ['all', 'All realms'], ['fallen', 'Fallen']].map(([id, l]) => h('button', { class: 'btn small' + (filter === id ? ' active' : ''), onclick: () => { filter = id; app.renderScreen(); } }, l)));
  },
  render(app) {
    const s = app.state, me = app.me;
    const root = h('div');
    const pend = s.pending.filter((p) => p.type === 'proposal' || p.type === 'call_to_arms');
    if (pend.length) root.append(h('div', { class: 'card', style: { borderColor: 'var(--gold)' } }, h('b', null, `${pend.length} proposal(s) await your answer. `), h('button', { class: 'btn small primary', onclick: () => app.showPending() }, 'Review')));
    let list = s.kingdoms.filter((k) => (filter === 'fallen' ? !k.alive : k.alive) && k.id !== s.playerId);
    if (filter === 'known' && me) list = list.filter((k) => me.knownKingdoms?.[k.id]);
    if (filter !== 'fallen') list = list.filter((k) => knowsKingdom(s, k.id)); // fog of war
    if (filter === 'neighbours' && me) { const ns = new Set(); for (const pid of me.provinces) for (const n of s.provinces[pid].neighbors) { const o = s.provinces[n.id].owner; if (o != null && o !== me.id) ns.add(o); } list = list.filter((k) => ns.has(k.id)); }
    const tbl = h('table', { class: 'tbl' }, h('tr', null, ['Realm', 'Ruler', 'Provinces', 'Est. army', me ? 'Their opinion' : 'Personality', me ? 'Your opinion' : 'Government', 'Treaties'].map((t) => h('th', null, t))));
    for (const k of list) {
      const r = s.chars[k.rulerId];
      const pub = me ? publicInfo(s, me.id, k.id) : null;
      tbl.append(h('tr', { class: 'click', onclick: () => app.openScreen('kingdom', k.id) }, h('td', null, kchip(app, k.id)), h('td', { class: 'small' }, r ? `${rulerTitle(s, k)} ${r.name}` : '—'), h('td', null, k.provinces.length),
        h('td', null, me ? (pub.roughArmy != null ? '~' + fmtNum(pub.roughArmy) : '?') : fmtNum(k.stats.soldiers + k.stats.garrison)),
        me ? h('td', { class: relClass(opinion(s, k.id, me.id)) }, opinion(s, k.id, me.id)) : h('td', null, PERSONALITIES[k.personality]?.name),
        me ? h('td', { class: relClass(opinion(s, me.id, k.id)) }, opinion(s, me.id, k.id)) : h('td', null, GOVERNMENTS[k.government].name),
        h('td', null, (() => { const pl = statusPills(app, k.id); return pl.length ? pl : h('span', { class: 'muted small' }, 'none'); })())));
    }
    root.append(list.length ? tbl : h('div', { class: 'muted' }, 'No realms in this list.'));
    root.append(h('div', { class: 'small muted', style: { marginTop: '8px' } }, 'Army sizes of foreign realms are rough public estimates. Send spies for better intelligence. Opinion combines trust, hostility, fear, respect, shared culture and faith, and remembered deeds.'));
    return root;
  },
};

const formData = {};
export const kingdom = {
  title: 'Realm',
  render(app, kid) {
    const s = app.state, me = app.me, K = s.kingdoms[kid];
    if (!K) return h('div', null, 'Unknown realm.');
    if (!knowsKingdom(s, kid)) return h('div', { class: 'muted' }, 'You have not met this realm yet. Explore, send spies, or wait for news to reach your court.');
    const root = h('div', { class: 'cols' });
    const left = h('div');
    const r = s.chars[K.rulerId];
    const observer = s.playerId == null;
    left.append(h('div', { class: 'card row' }, r ? portrait(r, 64) : null, h('div', { class: 'grow' }, h('h3', null, flagEl(K, 36, 24), K.name, K.alive ? '' : ' (fallen)'), h('div', null, r ? `${rulerTitle(s, K)} ${r.name} of ${K.dynasty}, age ${age(s, r)}` : '—'),
      h('div', { class: 'small muted' }, `${GOVERNMENTS[K.government].name} · ${faithName(s, K.religion)} · ${cultureName(K.culture)} culture (${CULTURE_GROUPS[groupOf(K.culture)]?.name}) · ${K.provinces.length} provinces · capital ${s.provinces[K.capital]?.name}`),
      h('div', null, statusPills(app, kid)),
      h('button', { class: 'btn small', onclick: () => { app.closeScreen(); app.focusProvince(K.capital); } }, 'Show on map'))));
    if (me && kid !== me.id && K.alive) {
      const d = dims(s, kid, me.id);
      left.append(section(`Their view of you: ${opinion(s, kid, me.id)}`,
        h('div', { class: 'grid2' }, ['trust', 'hostility', 'fear', 'respect', 'alignment'].map((x) => h('div', null, h('div', { class: 'row small' }, h('span', { class: 'grow' }, nice(x)), Math.round(d[x])), bar(d[x] + 100, 200, x === 'hostility' || x === 'fear' ? 'red' : 'green')))),
        h('div', { class: 'small', style: { marginTop: '6px' } }, h('b', null, 'They remember: '), memories(s, kid, me.id).map((m) => h('span', { class: 'pill', tip: `strength ${m.strength}, ${fmtDate(m.day)}` }, m.name)).concat(memories(s, kid, me.id).length ? [] : [h('span', { class: 'muted' }, 'nothing notable')]))));
      left.append(intelBox(app, kid));
      // 1.4.5 AI 2: their aims, if we can know them (ally, spy network level 2+, or a royal marriage)
      if (!K.isPlayer) left.append(section('Intentions', h('div', { class: 'small' }, describeGoals(s, me.id, K).map((x) => h('div', null, x)))));
    } else if (observer || (me && kid === me.id)) {
      left.append(section('Realm statistics', kv('Population', fmtNum(K.stats.pop), 'Gold', fmtNum(K.res.gold), 'Income/month', fmtNum((K.stats.prod?.gold || 0) * 30), 'Soldiers', fmtNum((K.stats.soldiers || 0) + (K.stats.garrison || 0)), 'Military power', fmtNum(militaryPower(s, kid)), 'Stability', Math.round(K.stability), 'Personality', PERSONALITIES[K.personality]?.name)));
    }
    // treaties
    const ts = treatiesOf(s, kid);
    left.append(section('Treaties', ts.length ? ts.map((t) => { const other = t.a === kid ? t.b : t.a; return h('div', { class: 'row small' }, h('span', { class: 'grow' }, TREATY_TYPES[t.type].name, t.type === 'vassal' ? (t.a === kid ? ' (overlord of)' : ' (vassal of)') : '', ' ', kchip(app, other, { short: true })), t.until ? h('span', { class: 'muted' }, 'until ' + fmtDate(t.until)) : null); }) : h('div', { class: 'muted small' }, 'None.')));
    // AI transparency: visible to observers, allies, or with court intelligence
    const courtIntel = me ? classifyIntel(s, me.id, kid, 'scout_court') : null;
    if (K.activity?.length && (observer || (me && alliesOf(s, me.id).includes(kid)) || (courtIntel && ['confirmed', 'estimated'].includes(courtIntel.status)))) {
      left.append(section(observer ? 'AI decisions (observer)' : 'Court rumours', K.activity.slice(-12).reverse().map((a) => h('div', { class: 'small' }, h('span', { class: 'muted' }, fmtDate(a.day) + ' '), a.text, a.reason ? h('span', { class: 'muted' }, ` — ${a.reason}`) : null))));
    }
    root.append(left);
    const right = h('div');
    if (me && kid !== me.id && K.alive) {
      right.append(h('h3', null, 'Diplomatic actions'));
      const wars = warsOf(s, me.id).filter((w) => sideOf(w, kid) && sideOf(w, kid) !== sideOf(w, me.id));
      for (const w of wars) right.append(h('div', { class: 'card', style: { borderColor: '#c0503c' } }, h('b', { class: 'bad' }, `At war: ${w.name}`), ' ', h('button', { class: 'btn small', onclick: () => app.openScreen('war', w.id) }, 'War & peace terms')));
      const fd = formData[kid] || (formData[kid] = { gold: 300, tribute: 50, pid: null, target: null });
      for (const [type, a] of Object.entries(ACTIONS)) {
        if (type === 'peace') continue;
        let data = {};
        const extra = [];
        if (type === 'gift') { data = { gold: fd.gold }; extra.push(h('input', { type: 'number', value: fd.gold, min: 50, step: 50, style: { width: '70px' }, onchange: (e) => { fd.gold = Math.max(1, +e.target.value | 0); app.renderScreen(); } }), ' gold'); }
        if (type === 'tribute') { data = { gold: fd.tribute }; extra.push(h('input', { type: 'number', value: fd.tribute, min: 10, step: 10, style: { width: '70px' }, onchange: (e) => { fd.tribute = Math.max(1, +e.target.value | 0); app.renderScreen(); } }), ' gold/month'); }
        if (type === 'transfer') {
          const border = K.provinces.filter((pid) => s.provinces[pid].neighbors.some((n) => s.provinces[n.id].owner === me.id) && pid !== K.capital);
          if (!border.length) continue;
          if (!border.includes(fd.pid)) fd.pid = border[0];
          data = { pid: fd.pid, gold: fd.gold };
          extra.push(h('select', { onchange: (e) => { fd.pid = +e.target.value; app.renderScreen(); } }, border.map((pid) => h('option', { value: pid, selected: pid === fd.pid }, s.provinces[pid].name))), ' for ', h('input', { type: 'number', value: fd.gold, min: 0, step: 100, style: { width: '70px' }, onchange: (e) => { fd.gold = Math.max(0, +e.target.value | 0); app.renderScreen(); } }), ' gold');
        }
        if (type === 'marriage') { // 1.4.2: you choose which of your kin marries; their dynasty chooses its partner
          const kin = Object.values(s.chars).filter((c) => c.alive && c.kingdomId === me.id && c.dynasty === me.dynasty && c.spouse == null && isAdult(s, c) && age(s, c) < 40 && !c.captive);
          if (!kin.length) continue;
          if (!kin.some((c) => c.id === fd.rel)) fd.rel = kin[0].id;
          data = { rel: fd.rel };
          const pair = marriageCandidates(s, me.id, kid, fd.rel);
          extra.push(h('select', { onchange: (e) => { fd.rel = +e.target.value; app.renderScreen(); } }, kin.map((c) => h('option', { value: c.id, selected: c.id === fd.rel }, charLabel(s, me, c)))), pair ? ` would wed ${pair[1].name}` : ' (no partner of the right age)');
        }
        if (type === 'coalition') {
          const cands = s.kingdoms.filter((x) => x.alive && x.id !== me.id && x.id !== kid).sort((a2, b2) => militaryPower(s, b2.id) - militaryPower(s, a2.id)).slice(0, 8);
          if (fd.target == null || !cands.some((c) => c.id === fd.target)) fd.target = cands[0]?.id;
          data = { target: fd.target };
          extra.push('against ', h('select', { onchange: (e) => { fd.target = +e.target.value; app.renderScreen(); } }, cands.map((c) => h('option', { value: c.id, selected: c.id === fd.target }, c.name))));
        }
        const c = canPropose(s, me.id, kid, type, data);
        let ev = null; if (c.ok && !['gift', 'guarantee'].includes(type)) { try { ev = evaluateProposal(s, me.id, kid, type, data); } catch { ev = null; } }
        const chance = ev ? (ev.score > 15 ? ['likely', 'good'] : ev.score > 0 ? ['possible', 'warn'] : ['unlikely', 'bad']) : null;
        right.append(h('div', { class: 'card tight' },
          h('div', { class: 'row' }, h('b', { class: 'grow', tip: a.desc }, a.name), chance ? h('span', { class: 'small ' + chance[1], tip: ev.reasons.map(([t2, v]) => `${t2}: ${v > 0 ? '+' : ''}${v}`).join('<br>') }, chance[0] + ' ⓘ') : null,
            h('button', { class: 'btn small primary', disabled: !c.ok, tip: c.ok ? a.desc : c.reason, onclick: () => { const res = withRng(s, (rng) => propose(s, me.id, kid, type, data, rng)); app.act(res, res.msg || (res.accepted ? 'Accepted.' : 'Rejected.')); } }, 'Send')),
          extra.length ? h('div', { class: 'small row', style: { marginTop: '3px' } }, extra) : null,
          !c.ok ? h('div', { class: 'small muted' }, c.reason) : null));
      }
      // 1.4: Embassy 5 reveals the casus belli they hold against you
      if (revealsCb(s, me)) { const theirs = casusBelli(s, kid, me.id).filter((c) => c.type !== 'none'); right.append(h('div', { class: 'card tight small' }, h('b', null, 'Their casus belli against you: '), theirs.length ? theirs.map((c) => `${CB[c.type].name} (${c.why})`).join('; ') : 'none')); }
      // declare war
      const cw = canDeclareWar(s, me.id, kid);
      if (!isAtWar(s, me.id, kid)) {
        const goals = cw.independence ? ['independence'] : ['conquest', 'subjugation', 'humiliation'];
        const gsel = h('select', null, goals.map((g) => h('option', { value: g }, `${WAR_GOALS[g].name} — ${WAR_GOALS[g].desc}`)));
        // 1.4 casus belli: pick the reason; each has its own threat, honour and cheap peace terms
        const cbs = cw.independence ? [] : casusBelli(s, me.id, kid);
        const cbsel = cbs.length ? h('select', { style: { marginTop: '4px' } }, cbs.map((c, i) => { const d = CB[c.type]; return h('option', { value: i }, `${d.name}: ${c.why} (threat +${d.threat}${d.honor ? `, honour ${d.honor > 0 ? '+' : ''}${d.honor}` : ''}${c.type === 'none' ? ', -10 legitimacy, terms cost double' : ''})`); })) : null;
        right.append(h('div', { class: 'card', style: { borderColor: '#8e3a2a' } }, h('h4', null, 'Declare war'), gsel, cbsel,
          cw.breaks?.length ? h('div', { class: 'small bad' }, 'This breaks: ' + cw.breaks.map((t) => TREATY_TYPES[t.type].name).join(', ') + '. Breaking treaties costs honour, trust and stability, and others will remember it.') : null,
          !cw.ok && !cw.independence ? h('div', { class: 'small muted' }, cw.reason) : null,
          h('div', { class: 'small muted' }, `Their allies who may join: ${alliesOf(s, kid).map((x) => s.kingdoms[x].name).join(', ') || 'none known'}.`),
          h('button', { class: 'btn danger', style: { marginTop: '6px' }, disabled: !cw.ok && !cw.independence, onclick: async () => {
            if (!(await confirmDialog(`Declare war on ${K.name}?`, 'Your armies must march into their land to besiege and occupy it. Peace is negotiated from the war screen.', 'Declare war', true))) return;
            const res = declareWar(s, me.id, kid, gsel.value, cbsel ? { cb: cbs[+cbsel.value] } : {}); app.act(res, res.ok === false ? null : `War declared on ${K.name}!`); if (res.war) app.openScreen('war', res.war.id);
          } }, 'Declare war')));
      }
    }
    root.append(right);
    return root;
  },
};
function intelBox(app, kid) {
  const s = app.state, me = app.me;
  const box = section('Intelligence');
  const kinds = [['scout_military', 'Armies'], ['scout_economy', 'Economy'], ['scout_tech', 'Technology'], ['scout_court', 'Court']];
  for (const [kind, label] of kinds) {
    const c = classifyIntel(s, me.id, kid, kind);
    const cls = { confirmed: 'good', estimated: 'warn', outdated: 'muted', incomplete: 'bad', unknown: 'muted' }[c.status];
    const row = h('div', { style: { marginBottom: '4px' } }, h('div', { class: 'row small' }, h('b', { class: 'grow' }, label), h('span', { class: cls }, c.label)));
    const d = c.rec?.data;
    if (d) {
      if (kind === 'scout_military') row.append(h('div', { class: 'small' }, `Field troops ~${fmtNum(d.soldiers ?? 0)}, garrisons ~${fmtNum((d.forts || []).reduce((a2, f2) => a2 + f2.garrison, 0))}, best fortress level ${Math.max(0, ...(d.forts || []).map((f2) => f2.level))}${d.armies ? `, ${d.armies} armies` : ''}${d.units ? ' · ' + unitsLine(d.units) : ''}`));
      if (kind === 'scout_economy') row.append(h('div', { class: 'small' }, `Gold ~${fmtNum(d.gold)}, income ~${fmtNum(d.income * 30)}/month, food ~${fmtNum(d.food)}, population ~${fmtNum(d.pop)}`));
      if (kind === 'scout_tech') row.append(h('div', { class: 'small' }, Object.entries(d.techs || {}).filter(([, l]) => l > 0).map(([t, l]) => `${TECHS[t]?.name} ${l}`).join(', ') || 'nothing learned'));
      if (kind === 'scout_court') row.append(h('div', { class: 'small' }, `Ruler ${d.ruler} (${(d.traits || []).join(', ')}), stability ~${Math.round(d.stability)}, legitimacy ~${Math.round(d.legitimacy)}, war exhaustion ~${Math.round(d.warExhaustion)}${d.personality ? `, temperament: ${PERSONALITIES[d.personality]?.name}` : ''}`));
      row.append(h('div', { class: 'small muted' }, `Report from ${fmtDate(c.rec.day)}`));
    }
    box.append(row);
  }
  box.append(h('button', { class: 'btn small', onclick: () => app.openScreen('espionage', kid) }, 'Send spies'));
  return box;
}

const peaceForm = {};
/** 1.4.7 peace table: build a treaty clause by clause within the war score; see what each clause costs and why. */
const CLAUSE_LABEL = { cede: 'Cede province', gold: 'Lump-sum gold', reparations: 'Reparations', vassalize: 'Vassalize', break_alliance: 'Break alliance', leave_federation: 'Leave federation', leave_coalition: 'Leave coalition', release_vassal: 'Release vassal', release_province: 'Release province', humiliate: 'Humiliate', prisoners: 'Return prisoners', claims: 'Renounce claims', independence: 'Independence' };
function peaceTable(app, w, mySide, enemyLeader) {
  const s = app.state, me = app.me;
  const enemySide = mySide === 'att' ? 'def' : 'att';
  const pf = peaceForm[w.id] || (peaceForm[w.id] = { mode: 'demand', clauses: [], add: 'cede', arg: null, gold: 1000, rep: 60, years: 5 });
  const winner = pf.mode === 'demand' ? mySide : enemySide;
  const losers = w[winner === 'att' ? 'def' : 'att'], winners = w[winner];
  const LL = s.kingdoms[winner === 'att' ? w.defLeader : w.attLeader];
  pf.clauses = pf.clauses.filter((c) => clauseValid(s, w, c, winner).ok);
  const terms = { winner, clauses: pf.clauses.slice() };
  const box = section(`Peace table: ${s.kingdoms[enemyLeader].name}`);
  box.append(h('div', { class: 'choice' }, [['demand', 'We demand'], ['concede', 'We concede']].map(([id, l]) => h('button', { class: 'btn small' + (pf.mode === id ? ' active' : ''), onclick: () => { pf.mode = id; pf.clauses = []; app.renderScreen(); } }, l))));
  // what can be added: parameters per clause type
  const opts = (type) => {
    switch (type) {
      case 'cede': case 'release_province': return losers.flatMap((k2) => s.kingdoms[k2].provinces).map((pid) => s.provinces[pid]).sort((a, b) => (winners.includes(b.controller) ? 1 : 0) - (winners.includes(a.controller) ? 1 : 0) || a.id - b.id).map((p) => [p.id, `${p.name} (${s.kingdoms[p.owner].short}${winners.includes(p.controller) ? ', occupied' : ''})`]);
      case 'break_alliance': return alliesOf(s, LL.id).filter((x) => !winners.includes(x)).map((x) => [x, s.kingdoms[x].name]);
      case 'leave_coalition': return coalitionsOf(s, LL.id).map((c) => [c.target, `against ${s.kingdoms[c.target].name}`]);
      case 'release_vassal': return vassalsOf(s, LL.id).map((x) => [x, s.kingdoms[x].name]);
      default: return null;
    }
  };
  const mk = () => {
    const t = pf.add;
    if (t === 'gold') return { type: 'gold', gold: pf.gold };
    if (t === 'reparations') return { type: 'reparations', gold: pf.rep, years: pf.years };
    const o = opts(t); if (o) { const v = pf.arg != null && o.some(([id]) => id === pf.arg) ? pf.arg : o[0]?.[0]; if (v == null) return null; return t === 'cede' || t === 'release_province' ? { type: t, province: v } : t === 'break_alliance' ? { type: t, with: v } : t === 'leave_coalition' ? { type: t, target: v } : { type: t, vassal: v }; }
    return { type: t };
  };
  const types = Object.keys(CLAUSE_LABEL).filter((t) => t !== 'independence' || w.goal === 'independence');
  const addRow = h('div', { class: 'row small', style: { marginTop: '6px', gap: '6px', flexWrap: 'wrap' } },
    h('select', { onchange: (e) => { pf.add = e.target.value; pf.arg = null; app.renderScreen(); } }, types.map((t) => h('option', { value: t, selected: pf.add === t }, CLAUSE_LABEL[t]))));
  const o = opts(pf.add);
  if (o) addRow.append(o.length ? h('select', { onchange: (e) => { pf.arg = +e.target.value; app.renderScreen(); } }, o.map(([id, l]) => h('option', { value: id, selected: pf.arg === id }, l))) : h('span', { class: 'muted' }, 'nothing to choose'));
  if (pf.add === 'gold') addRow.append(h('input', { type: 'number', value: pf.gold, min: 100, step: 100, style: { width: '90px' }, onchange: (e) => { pf.gold = Math.max(100, +e.target.value | 0); app.renderScreen(); } }), h('span', { class: 'muted' }, ` (their treasury ${fmtNum(Math.max(0, LL.res.gold))})`));
  if (pf.add === 'reparations') addRow.append(h('input', { type: 'number', value: pf.rep, min: 10, step: 10, style: { width: '70px' }, onchange: (e) => { pf.rep = Math.max(10, +e.target.value | 0); app.renderScreen(); } }), ' gold/month for ', h('select', { onchange: (e) => { pf.years = +e.target.value; app.renderScreen(); } }, [5, 10].map((y) => h('option', { value: y, selected: pf.years === y }, `${y} years`))));
  const cand = mk(); const cv = cand ? termsValid(s, w, { winner, clauses: [...pf.clauses, cand] }, { offeredByLoser: pf.mode === 'concede' }) : { ok: false, reason: 'Nothing to add.' };
  const cOne = cand && clauseValid(s, w, cand, winner).ok ? clauseCost(s, w, cand, winner) : null;
  addRow.append(h('button', { class: 'btn small', disabled: !cv.ok, tip: cv.ok ? (cOne ? `Costs ${Math.round(cOne.cost)} war score${cOne.why.length ? ' (' + cOne.why.join(', ') + ')' : ''}.` : '') : cv.reason, onclick: (e) => { e.currentTarget.blur(); const c = mk(); if (c && termsValid(s, w, { winner: pf.mode === 'demand' ? mySide : enemySide, clauses: [...pf.clauses, c] }, { offeredByLoser: pf.mode === 'concede' }).ok) pf.clauses.push(c); app.renderScreen(); } }, `Add${cOne ? ` (${Math.round(cOne.cost)})` : ''}`));
  if (!cv.ok && cand) addRow.append(h('span', { class: 'bad' }, cv.reason));
  box.append(addRow);
  // the clauses so far, each with its cost and why
  const tbl = h('table', { class: 'tbl', style: { marginTop: '6px' } }, h('tr', null, ['Clause', 'Cost', 'Why', ''].map((t) => h('th', null, t))));
  pf.clauses.forEach((c, i) => { const cc = clauseCost(s, w, c, winner); tbl.append(h('tr', null, h('td', null, describeClauses(s, { clauses: [c] })), h('td', null, String(Math.round(cc.cost))), h('td', { class: 'small muted' }, cc.why.join(', ')), h('td', null, h('button', { class: 'btn small', onclick: (e) => { e.currentTarget.blur(); pf.clauses.splice(i, 1); app.renderScreen(); } }, '✕')))); });
  if (pf.clauses.length) box.append(tbl); else box.append(h('div', { class: 'small muted', style: { marginTop: '6px' } }, 'No clauses: a white peace (status quo).'));
  const cost = termsCost(s, w, terms), budget = scoreFor(w, winner);
  if (pf.mode === 'demand') box.append(h('div', { class: 'small', style: { marginTop: '6px' } }, `Cost ${Math.round(cost)} / war score ${Math.round(budget)}`), bar(Math.min(cost, 100), Math.max(1, budget), cost > budget ? 'red' : 'green'));
  const valid = termsValid(s, w, terms, { offeredByLoser: pf.mode === 'concede' });
  let ev = null; if (valid.ok) { try { ev = evaluateProposal(s, me.id, enemyLeader, 'peace', { war: w.id, terms }); } catch { ev = null; } }
  const top = ev?.reasons?.slice().sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
  box.append(h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', { class: 'grow small' }, valid.ok ? `Terms: ${describeTerms(s, terms)}` : valid.reason, ev ? h('span', { class: ev.score > 0 ? 'good' : 'bad' }, ev.score > 0 ? ' — they are inclined to accept' : ' — they will likely refuse') : null, top ? h('span', { class: 'muted' }, ` (${top[0]})`) : null),
    h('button', { class: 'btn primary', disabled: !valid.ok, onclick: (e) => { e.currentTarget.blur(); const t2 = { winner: pf.mode === 'demand' ? mySide : enemySide, clauses: pf.clauses.slice() }; const res = withRng(s, (rng) => propose(s, me.id, enemyLeader, 'peace', { war: w.id, terms: t2 }, rng)); if (res.accepted) peaceForm[w.id] = null; app.act(res, res.accepted ? 'Peace signed.' : `${s.kingdoms[enemyLeader].name} refused your terms.`); } }, 'Send offer')));
  return box;
}
export const war = {
  title: 'War',
  render(app, wid) {
    const s = app.state, me = app.me; const w = s.wars.find((x) => x.id === wid);
    if (!w) return h('div', { class: 'muted' }, 'Unknown war.');
    const root = h('div');
    root.append(h('h3', null, w.name), h('div', { class: 'muted' }, `${WAR_GOALS[w.goal]?.name} · began ${fmtDate(w.start)}${w.active ? '' : ` · ended: ${w.result?.desc || 'over'}`}`));
    const mySide = me ? sideOf(w, me.id) : null;
    const score = Math.round(w.score);
    root.append(h('div', { class: 'card' }, h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Attackers'), h('b', { class: score >= 0 ? 'good' : 'bad' }, `War score ${score > 0 ? '+' : ''}${score}`), h('span', { class: 'grow right' }, 'Defenders')), bar(score + 100, 200, score >= 0 ? 'green' : 'red'),
      h('div', { class: 'small muted' }, 'War score comes from occupied provinces (weighted by value, capitals double) and battles won. +100 means total attacker victory.')));
    const sideBox = (title, ids, sk) => section(title, ids.map((x) => h('div', null, kchip(app, x), x === w[sk + 'Leader'] ? h('span', { class: 'pill' }, 'leader') : null, me && s.kingdoms[x] ? h('span', { class: 'small muted' }, ` exhaustion ${Math.round(s.kingdoms[x].warExhaustion)}`) : null)),
      h('div', { class: 'small' }, `Casualties: ${fmtNum(w.casualties[sk])} · battle points ${Math.round(w.points[sk])}`));
    root.append(h('div', { class: 'cols' }, sideBox('Attackers', w.att, 'att'), sideBox('Defenders', w.def, 'def')));
    if (w.active && mySide) {
      const enemyLeader = mySide === 'att' ? w.defLeader : w.attLeader;
      const iLead = w[mySide + 'Leader'] === me.id;
      const enemySide = mySide === 'att' ? 'def' : 'att';
      if (iLead) {
        root.append(peaceTable(app, w, mySide, enemyLeader));
      } else {
        root.append(section('Your part in this war', h('div', { class: 'small' }, `The war leader ${s.kingdoms[w[mySide + 'Leader']].name} negotiates the peace.`),
          h('button', { class: 'btn danger', style: { marginTop: '6px' }, onclick: async () => { if (await confirmDialog('Make a separate peace?', 'You make a white peace with the enemy (a 3-year truce) and leave the war. The allies still fighting will remember it: trust -30, hostility +10.', 'Separate peace', true)) { app.act(separatePeace(s, w, me.id), 'You made a separate peace.'); } } }, 'Make a separate peace')));
      }
    }
    const reps = (w.battles || []).map((id) => s.reports.find((r) => r.id === id)).filter(Boolean).reverse();
    root.append(section('Battles', reps.length ? reps.map((r) => h('div', { class: 'row small card tight', style: { cursor: 'pointer' }, onclick: () => app.openScreen('report', r.id) }, h('span', { class: 'muted' }, fmtDate(r.day)), h('span', { class: 'grow' }, ` ${r.kind === 'assault' ? 'Assault on' : 'Battle of'} ${r.place}`), (r.winner === 'attacker' ? r.attName : r.defName) + ' won')) : h('div', { class: 'muted' }, 'No battles yet.')));
    return root;
  },
};

export const vassals = {
  title: 'Vassals, Federations & Coalitions',
  render(app) {
    const s = app.state, me = app.me;
    const root = h('div', { class: 'cols' });
    const left = h('div');
    const ov = overlordOf(s, me.id);
    if (ov != null) left.append(section('Your overlord', kchip(app, ov), h('div', { class: 'small muted' }, `You pay tribute and follow them to war. Liberty desire: ${Math.round(me.liberty || 0)}. Declare a war of independence from their realm page when you feel strong enough.`)));
    const vs = vassalsOf(s, me.id);
    left.append(section(`Your vassals (${vs.length} / ${2 + (me.mods.vassals || 0)})`, vs.length ? vs.map((v) => {
      const V = s.kingdoms[v]; const ca = canAnnexVassal(s, me, v);
      return h('div', { class: 'card tight' }, h('div', { class: 'row' }, h('span', { class: 'grow' }, kchip(app, v)), h('span', { class: 'small' }, `opinion ${opinion(s, v, me.id)} · liberty ${Math.round(V.liberty || 0)}`)),
        h('div', { class: 'row', style: { marginTop: '4px' } }, h('button', { class: 'btn small', disabled: !ca.ok, tip: ca.ok ? 'Integrate their lands into your realm.' : ca.reason, onclick: () => app.act(annexVassal(s, me, v), `${V.name} annexed.`) }, 'Annex', ca.cost ? ` (${fmtNum(ca.cost.gold)} gold)` : ''), h('button', { class: 'btn small', onclick: () => app.act(releaseVassal(s, me, v), `${V.name} released.`) }, 'Release')));
    }) : h('div', { class: 'muted small' }, 'You have no vassals. Demand vassalage from much weaker realms, or win a war of subjugation.')));
    const ts = treatiesOf(s, me.id).filter((t) => t.type !== 'vassal');
    left.append(section('Your treaties', ts.length ? ts.map((t) => { const o = t.a === me.id ? t.b : t.a; return h('div', { class: 'row small card tight' }, h('span', { class: 'grow' }, TREATY_TYPES[t.type].name, ' with ', kchip(app, o, { short: true })), t.until ? h('span', { class: 'muted' }, fmtDate(t.until)) : null, ['truce'].includes(t.type) ? null : h('button', { class: 'btn small', tip: ['trade', 'military_access'].includes(t.type) ? 'Cancel' : 'Breaking this treaty costs honour and trust.', onclick: async () => { if (await confirmDialog(`End ${TREATY_TYPES[t.type].name}?`, ['trade', 'military_access'].includes(t.type) ? 'The agreement will be cancelled.' : 'Renouncing it will cost honour and trust.', 'End it', true)) app.act(cancelTreaty(s, me.id, t.id)); } }, 'End')); }) : h('div', { class: 'muted small' }, 'None.')));
    root.append(left);
    const right = h('div');
    const f = federationOf(s, me.id);
    right.append(section('Your federation', f ? h('div', null, h('b', null, f.name), h('div', null, f.members.map((m) => h('div', null, kchip(app, m), m === f.leader ? h('span', { class: 'pill' }, 'leader') : null))), h('button', { class: 'btn small danger', style: { marginTop: '6px' }, onclick: () => app.act(leaveFederation(s, me.id), 'You left the federation.') }, 'Leave federation'))
      : h('div', { class: 'small muted' }, 'Federations are permanent leagues of allied realms that fight together. Invite an ally from their realm page.')));
    right.append(section('Federations of the world', s.federations.length ? s.federations.map((x) => h('div', { class: 'small' }, h('b', null, x.name), ': ', x.members.map((m) => s.kingdoms[m].short).join(', '))) : h('div', { class: 'muted small' }, 'None.')));
    right.append(section('Coalitions', s.coalitions.length ? s.coalitions.map((c) => h('div', { class: 'small card tight' }, h('b', null, 'Against '), kchip(app, c.target), h('div', null, 'Members: ', c.members.map((m) => s.kingdoms[m]?.short).join(', ')), c.members.includes(me.id) ? h('span', { class: 'pill ally' }, 'you are a member') : c.target === me.id ? h('span', { class: 'pill war' }, 'aimed at you') : null)) : h('div', { class: 'muted small' }, 'No coalitions. When a realm grows dominant, others band together against it.')));
    root.append(right);
    return root;
  },
};

const spyForm = { type: 'scout_military', spies: 1 };
export const espionage = {
  title: 'Espionage',
  render(app, preset) {
    const s = app.state, me = app.me;
    if (preset != null) spyForm.target = preset;
    const capN = spyCapacity(s, me);
    const busy = me.spyMissions.reduce((a, m) => a + m.spies, 0) + agentsAssigned(me);
    const sm = spymasterOf(s, me);
    const root = h('div', { class: 'cols' });
    const left = h('div');
    left.append(section('Spy network', kv('Available spies', me.spies, 'On missions and networks', busy, 'Capacity', capN, 'Spymaster', sm ? `${sm.name} (Intrigue ${sm.skills.intrigue}: +${sm.skills.intrigue * 3}% success)` : 'none', 'Espionage level', me.mods.spyAtt || 0, 'Counter-espionage', me.mods.spyDef || 0),
      h('button', { class: 'btn primary', style: { marginTop: '6px' }, disabled: me.spies + busy >= capN || me.res.gold < SPY_COST.gold, onclick: () => app.act(recruitSpy(s, me), 'A new spy joins your network.') }, `Recruit spy (${SPY_COST.gold} gold)`),
      h('div', { class: 'small muted', style: { marginTop: '4px' } }, 'Build a Spy Guild in your capital for more capacity; research Espionage and Counter-Espionage. Caught spies are lost and anger the target. Reports can be inaccurate, and some may even be deliberately false.')));
    const targets = s.kingdoms.filter((k) => k.alive && k.id !== me.id && me.knownKingdoms?.[k.id]);
    if (spyForm.target == null || !targets.some((t) => t.id === spyForm.target)) spyForm.target = targets[0]?.id;
    const m = MISSIONS[spyForm.type];
    const spies = Math.max(m.spies, spyForm.spies);
    const chance = spyForm.target != null ? successChance(s, me, spyForm.target, spyForm.type, spies) : 0;
    left.append(section('New mission',
      h('div', { class: 'field' }, h('label', null, 'Target'), h('select', { onchange: (e) => { spyForm.target = +e.target.value; app.renderScreen(); } }, targets.map((t) => h('option', { value: t.id, selected: t.id === spyForm.target }, t.name)))),
      spyForm.target != null ? h('div', { class: 'row small', style: { margin: '4px 0' } }, h('span', { class: 'grow', tip: 'Each agent on a target builds the network by about 2 a month (more with a skilled spymaster); without agents it fades. Network missions need a minimum network and spend some of it. Agents risk capture every month.' }, `Network in ${s.kingdoms[spyForm.target].short}: `, h('b', null, Math.floor(netOf(me, spyForm.target))), ` / 100 · agents ${agentsOn(me, spyForm.target)}`),
        h('button', { class: 'btn small', disabled: me.spies < 1, tip: me.spies < 1 ? 'No free spies.' : 'Assign an agent', onclick: () => app.act(assignAgents(s, me, spyForm.target, agentsOn(me, spyForm.target) + 1), 'Agent assigned.') }, '+ agent'),
        h('button', { class: 'btn small', disabled: !agentsOn(me, spyForm.target), onclick: () => app.act(assignAgents(s, me, spyForm.target, agentsOn(me, spyForm.target) - 1), 'Agent recalled.') }, '- agent')) : null,
      h('div', { class: 'field' }, h('label', null, 'Mission'), h('select', { onchange: (e) => { spyForm.type = e.target.value; app.renderScreen(); } }, Object.entries(MISSIONS).map(([id, x]) => h('option', { value: id, selected: id === spyForm.type }, `${x.name} (min ${x.spies} spies, ${Array.isArray(x.days) ? x.days.join('-') : x.days} days${x.net ? `, network ${x.net}` : ''})`))), h('div', { class: 'small muted' }, m.desc)),
      h('div', { class: 'field' }, h('label', null, 'Spies to send'), h('input', { type: 'number', value: spies, min: m.spies, max: Math.max(m.spies, me.spies), onchange: (e) => { spyForm.spies = +e.target.value | 0; app.renderScreen(); } })),
      h('div', { class: 'row' }, h('span', { class: 'grow' }, 'Estimated success: ', h('b', { class: chance > 0.6 ? 'good' : chance < 0.35 ? 'bad' : 'warn' }, Math.round(chance * 100) + '%')),
        (() => { const nc = spyForm.target != null && isNetMission(spyForm.type) ? canNetMission(s, me, spyForm.target, spyForm.type) : { ok: true }; return nc.ok ? null : h('span', { class: 'small bad' }, nc.reason + ' '); })(),
        h('button', { class: 'btn primary', disabled: spyForm.target == null || me.spies < spies || (isNetMission(spyForm.type) && !canNetMission(s, me, spyForm.target, spyForm.type).ok), onclick: () => app.act(sendMission(s, me, spyForm.target, spyForm.type, spies), 'Spies dispatched.') }, 'Dispatch'))));
    left.append(section('Missions under way', me.spyMissions.length ? me.spyMissions.map((x) => h('div', { class: 'row small card tight' }, h('span', { class: 'grow' }, `${MISSIONS[x.type].name} → ${s.kingdoms[x.target].name}`), `${x.spies} spies · ${Math.max(0, x.done - s.day)}d · ${Math.round(x.chance * 100)}%`)) : h('div', { class: 'muted small' }, 'None.')));
    root.append(left);
    const right = h('div');
    const tbl = h('table', { class: 'tbl' }, h('tr', null, ['Realm', 'Network', 'Armies', 'Economy', 'Tech', 'Court'].map((t) => h('th', null, t))));
    const cls = { confirmed: 'good', estimated: 'warn', outdated: 'muted', incomplete: 'bad', unknown: 'muted' };
    for (const t of targets) {
      const cells = ['scout_military', 'scout_economy', 'scout_tech', 'scout_court'].map((kind) => { const c = classifyIntel(s, me.id, t.id, kind); return h('td', { class: 'small ' + cls[c.status] }, c.status === 'unknown' ? '—' : c.status); });
      tbl.append(h('tr', { class: 'click', onclick: () => app.openScreen('kingdom', t.id) }, h('td', null, kchip(app, t.id, { short: true })), h('td', { class: 'small' }, netOf(me, t.id) ? `${Math.floor(netOf(me, t.id))}${agentsOn(me, t.id) ? ` (${agentsOn(me, t.id)})` : ''}` : '—'), cells));
    }
    right.append(section('Intelligence files', tbl, h('div', { class: 'small muted' }, 'Confirmed: accurate and recent. Estimated: approximate. Outdated: older than about six months. Unreliable: poor-quality report.')));
    root.append(right);
    return root;
  },
};
export { costList, BARBARIAN, DAYS_PER_YEAR, coalitionsOf };
