// Pending decisions: AI proposals, calls to arms, event choices and victory announcements. The game pauses while open.
import { h, modal } from './dom.js';
import { costList, withRng, unitsLine } from './common.js';
import { answerPending, ACTIONS, evaluateProposal, marriageCandidates } from '../diplomacy/actions.js';
import { EVENTS, applyChoice, canAfford } from '../events/events.js';
import { VICTORIES } from '../sim/victory.js';
import { describeTerms } from '../diplomacy/terms.js';
import { WAR_GOALS } from '../diplomacy/wars.js';
import { opinion } from '../diplomacy/relations.js';
import { fmtDate, fmtNum } from '../core/util.js';
import { notify } from '../events/history.js';
import { houseOf, canAnswerDemand, answerDemand } from '../nobles/houses.js';

export function pendingDialog(app, p, onDone) {
  const s = app.state, me = app.me;
  let m;
  const finish = () => { m.close(); };
  const remove = () => { const i = s.pending.indexOf(p); if (i >= 0) s.pending.splice(i, 1); };
  const body = h('div');
  const from = p.from != null ? s.kingdoms[p.from] : null;
  const fromLine = from ? h('p', { class: 'muted' }, `From ${from.name} · ${fmtDate(p.day)} · their opinion of you: ${opinion(s, p.from, s.playerId)}`) : null;

  if (p.type === 'house_demand') {
    const hh = houseOf(s, p.house);
    body.append(h('h2', null, 'A noble house demands'), h('p', null, p.text),
      h('p', { class: 'small muted' }, hh ? `Loyalty ${Math.round(hh.loyalty)}. Refusing adds a grievance (−15 loyalty, fading over 5 years); ignoring it until it expires counts as a refusal.` : 'The house is gone.'));
    const opts = h('div', { class: 'opts' });
    if (hh?.demand) {
      const c = canAnswerDemand(s, me, hh, true);
      opts.append(h('button', { class: 'btn', disabled: !c.ok, tip: c.ok ? '' : c.reason, onclick: () => { answerDemand(s, me, hh, true); remove(); notify(s, `You granted ${hh.name}'s demand.`, 'info', 'nobles'); finish(); } }, 'Grant it'),
        h('button', { class: 'btn', onclick: () => { answerDemand(s, me, hh, false); remove(); notify(s, `You refused ${hh.name}.`, 'warn', 'nobles'); finish(); } }, 'Refuse'));
    } else opts.append(h('button', { class: 'btn', onclick: () => { remove(); finish(); } }, 'Dismiss'));
    body.append(opts);
  } else if (p.type === 'event') {
    const ev = EVENTS[p.event];
    body.append(h('h2', null, p.title || ev?.title || 'Event'), h('p', null, p.text));
    const opts = h('div', { class: 'opts' });
    (ev?.options || []).forEach((o, i) => {
      const cost = o.cost ? o.cost(s, me, p.data) : null;
      const ok = canAfford(me, cost);
      opts.append(h('button', { class: 'btn', disabled: !ok, onclick: () => {
        const r = withRng(s, (rng) => applyChoice(s, me, p.event, p.data, i, rng));
        if (r.ok) { remove(); notify(s, `${p.title}: ${o.label}.`, 'info', 'event'); finish(); }
      } }, o.label, cost ? h('span', { style: { marginLeft: '10px' } }, costList(cost, me.res)) : null));
    });
    if (!ev) opts.append(h('button', { class: 'btn', onclick: () => { remove(); finish(); } }, 'Dismiss'));
    body.append(opts);
  } else if (p.type === 'proposal') {
    const a = ACTIONS[p.kind] || { gp_tribute: { name: 'Great Power tribute', desc: '' }, gp_enforce_peace: { name: 'Great Power peace', desc: '' } }[p.kind] || { name: p.kind, desc: '' };
    body.append(h('h2', null, a.name.replace(/^(Propose|Demand|Request|Invite to|Offer) /, '') + ' proposed'), fromLine);
    let detail = a.desc;
    if (p.kind === 'peace') { const w = s.wars.find((x) => x.id === p.data.war); detail = `${from.name} offers to end the ${w?.name || 'war'}: ${describeTerms(s, p.data.terms)}.`; }
    if (p.kind === 'marriage') { const pair = marriageCandidates(s, p.from, s.playerId); if (pair) detail = `${pair[0].name} of ${from.name} would wed ${pair[1].name} of your house. ${a.desc}`; }
    if (p.kind === 'tribute') detail = `${from.name} demands ${fmtNum(p.data.gold || 0)} gold per month for 5 years. Refusing will anger them.`;
    if (p.kind === 'vassalize') detail = `${from.name} demands that you submit as their vassal: you would pay tribute and follow them to war.`;
    if (p.kind === 'transfer') detail = `${from.name} offers ${fmtNum(p.data.gold || 0)} gold for ${s.provinces[p.data.pid]?.name}.`;
    if (p.kind === 'gp_tribute') detail = `${from.name}, a Great Power, demands ${Math.round((p.data.rate || 0) * 100)}% of your income for 5 years. Refusing gives them a casus belli (Retribution).`;
    if (p.kind === 'gp_enforce_peace') { const w = s.wars.find((x) => x.id === p.data.war); detail = `${from.name}, a Great Power, demands that you make white peace in the ${w?.name || 'war'}. Refusing gives them a casus belli (Retribution).`; }
    if (p.kind === 'coalition') detail = `Join a coalition against ${s.kingdoms[p.data.target]?.name}. Members fight together if the target attacks any of them.`;
    body.append(h('p', null, detail));
    body.append(h('div', { class: 'opts' },
      h('button', { class: 'btn primary', onclick: () => { withRng(s, (rng) => answerPending(s, p.id, true, rng)); finish(); } }, 'Accept'),
      h('button', { class: 'btn', onclick: () => { withRng(s, (rng) => answerPending(s, p.id, false, rng)); finish(); } }, 'Refuse')));
  } else if (p.type === 'call_to_arms') {
    const w = s.wars.find((x) => x.id === p.war);
    body.append(h('h2', null, 'Call to arms'), fromLine,
      h('p', null, w ? `${from?.name} calls on you to join the ${w.name} (${WAR_GOALS[w.goal]?.name || w.goal}). Refusing voids your pact with them and costs honour.` : 'The war has already ended.'));
    if (w) body.append(h('p', { class: 'small muted' }, `Attackers: ${w.att.map((x) => s.kingdoms[x].name).join(', ')}. Defenders: ${w.def.map((x) => s.kingdoms[x].name).join(', ')}.`));
    body.append(h('div', { class: 'opts' },
      h('button', { class: 'btn primary', onclick: () => { withRng(s, (rng) => answerPending(s, p.id, true, rng)); finish(); } }, 'Honour the alliance and join the war'),
      h('button', { class: 'btn', onclick: () => { withRng(s, (rng) => answerPending(s, p.id, false, rng)); finish(); } }, 'Refuse')));
  } else if (p.type === 'victory') {
    const v = VICTORIES[p.victory];
    body.append(h('h2', null, '⚜ ' + (v?.name || 'Victory') + ' ⚜'), h('p', null, `${me?.name || 'Your realm'} has achieved ${v?.name}: ${v?.desc}`),
      h('p', { class: 'muted' }, 'The chronicle will remember it. The campaign continues, and you may pursue other victories.'),
      h('div', { class: 'opts' }, h('button', { class: 'btn primary', onclick: () => { remove(); finish(); } }, 'Continue the campaign')));
  } else {
    body.append(h('h2', null, 'Notice'), h('p', null, JSON.stringify(p)), h('div', { class: 'opts' }, h('button', { class: 'btn', onclick: () => { remove(); finish(); } }, 'Dismiss')));
  }
  m = modal(body, { closable: false, onClose: onDone });
}
