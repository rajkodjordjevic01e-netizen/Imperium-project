import { canRaiseVault, proposeVaultLevel, withdrawLimit, canWithdraw, canBorrow, canFedWar, proposeFedWar } from '../diplomacy/federation.js';
// 1.4 right-click actions (standing UX rule: the context menu is the main way to act; greyed with reasons, costs inline).
// Adds Great Power actions, prestige spending, vassal and federation orders, tribe dealings, the crown's answers to
// private wars, and spy networks to the province menu built in contextmenu.js.
import { pendingCrown, canCrown, crown } from '../culture/ranks.js';
import { cultureTitle, rankRealm, RANK_RULES } from '../data/cultures.js';
import { canGpAction, gpAction, canCoronation, coronation, canMarriageClaim, marriageClaim, canHostElection, hostElection, envoysFree, envoyCap } from '../diplomacy/greatpowers.js';
import { isGreatPower } from '../diplomacy/standing.js';
import { GREAT_POWER, PRESTIGE, VASSAL_TYPES, TRIBES, SPY_NET } from '../data/diplo.js';
import { overlordOf, federationOf } from '../diplomacy/treaties.js';
import { vassalTreaty, vtypeOf, setVassalType, changeTribute, demandWard, canIntegrate, startIntegration, deposit, federationWar } from '../diplomacy/subjects.js';
import { tribeAt, goodwill, giftTribe, canHireWarband, hireWarband, horseTrade, payRaid, canMarryTribe, marryTribe, canSettleTribe, settleTribe, canAnnexTribe, annexTribe } from '../territory/tribes.js';
import { privateWarsOf, arbitratePrivateWar, forbidPrivateWar, backSide, setKingsPeace } from '../nobles/privatewars.js';
import { PRIVATE_WAR } from '../data/diplo.js';
import { netOf, agentsOn, assignAgents } from '../intel/networks.js';
import { withRng } from './common.js';

const OK = { ok: true };
/** item helpers come from contextmenu.js (1.4.6.1 kit): btn(label, check, tip, fn), sep(), note(text), submenu(label, fn).
 *  part 'crown': the capital's court actions (inside the Crown & court side menu); part 'foreign': everything else. */
export function ctx14(app, p, ownerK, hidden, kit, part) {
  const { btn, sep, note, submenu } = kit;
  const s = app.state, me = app.me; if (!me) return;
  const GA = GREAT_POWER.actions;
  // ---- own province: the crown's prestige uses, King's Peace and private wars
  if (part === 'crown') {
    if (p.owner !== me.id || p.id !== me.capital) return;
    sep(); note(`Prestige ${Math.floor(me.prestige || 0)} · envoys ${envoysFree(s, me)}/${envoyCap(s, me)} · honour ${Math.round(me.honor ?? 50)} · threat ${Math.round(me.threat || 0)}`);
    { const pc = pendingCrown(s, me), cc = pc ? canCrown(s, me) : null;
      if (pc) btn(`${pc.kind === 'rise' ? 'Be crowned' : 'Confirm the crown as'} ${cultureTitle(me.culture, pc.target)} (${cc.prestige} prestige, ${cc.gold} gold)`, cc, pc.kind === 'rise' ? `The realm becomes the ${rankRealm(me.culture, pc.target)} of ${me.short}. Needs stability ${RANK_RULES.stability} and legitimacy ${RANK_RULES.legitimacy}. +${RANK_RULES.coronationLegit} legitimacy.` : `A new dynasty must be crowned within ${RANK_RULES.usurperYears} years or the realm drops one rank.`, () => app.act(crown(s, me)));
      else btn(`Hold a coronation (${PRESTIGE.coronation} prestige)`, canCoronation(s, me), `+${PRESTIGE.coronationLegit} legitimacy; once every ${PRESTIGE.coronationYears} years.`, () => app.act(coronation(s, me))); }
    if (federationOf(s, me.id)) btn(`Host a federation election (${PRESTIGE.hostElection} prestige)`, canHostElection(s, me), `Preside over the federation for ${PRESTIGE.electionYears} years.`, () => app.act(hostElection(s, me)));
    if (!me.tribal) btn(me.kingsPeace ? "Lift the King's Peace" : "Proclaim the King's Peace", OK, `Bans private wars between your houses at ${PRIVATE_WAR.kingsPeaceLoyalty} loyalty for every house; cannot be enforced under ${PRIVATE_WAR.kingsPeaceLegit} legitimacy.`, () => app.act(setKingsPeace(s, me, !me.kingsPeace), me.kingsPeace ? "The King's Peace is proclaimed." : "The King's Peace is lifted."));
    for (const w of privateWarsOf(s, me)) {
      const A = s.houses[w.a], B = s.houses[w.b];
      note(`Private war: ${A.name} vs ${B.name} (${w.score >= 0 ? A.name : B.name} ahead)`);
      btn(`  Arbitrate (${PRIVATE_WAR.arbitratePrestige} prestige)`, { ok: (me.prestige || 0) >= PRIVATE_WAR.arbitratePrestige, reason: `Needs ${PRIVATE_WAR.arbitratePrestige} prestige.` }, 'The more renowned house wins; the loser takes a grievance.', () => app.act(arbitratePrivateWar(s, me, w.id)));
      btn('  Forbid it', OK, `Needs legitimacy ${PRIVATE_WAR.forbidLegit}; otherwise they ignore you and you lose ${-PRIVATE_WAR.forbidFail} legitimacy.`, () => app.act(forbidPrivateWar(s, me, w.id)));
      btn(`  Back ${A.name}`, OK, 'The winner turns loyal; the other house feuds with you.', () => app.act(backSide(s, me, w.id, A.id), `You back ${A.name}.`));
      btn(`  Back ${B.name}`, OK, 'The winner turns loyal; the other house feuds with you.', () => app.act(backSide(s, me, w.id, B.id), `You back ${B.name}.`));
    }
    return;
  }
  // ---- a tribe's camp
  const t = !hidden ? tribeAt(s, p) : null;
  if (t) submenu(t.name, () => {
    note(`${t.name}: goodwill ${Math.round(goodwill(t, me.id))} (above ${TRIBES.noRaidAbove} they spare you)`);
    btn(`Gift (${TRIBES.giftGold} gold)`, { ok: me.res.gold >= TRIBES.giftGold, reason: `Needs ${TRIBES.giftGold} gold.` }, `+${TRIBES.giftGoodwill} goodwill.`, () => app.act(giftTribe(s, me, t)));
    btn(`Hire a warband (${TRIBES.hireCost} gold a year)`, canHireWarband(s, me, t), `${TRIBES.hireMen} riders for a year; counts against your Retinue cap.`, () => app.act(hireWarband(s, me, t, 1), 'A warband rides to your capital.'));
    btn(`Horse trade (${TRIBES.horseTradeCost} gold)`, me.res.gold >= TRIBES.horseTradeCost ? OK : { ok: false, reason: `Needs ${TRIBES.horseTradeCost} gold.` }, 'Light Cavalry costs 20% less for 5 years.', () => app.act(horseTrade(s, me, t)));
    const rivals = s.kingdoms.filter((k) => k.alive && k.id !== me.id && k.id >= 0 && k.provinces.some((pid) => s.provinces[pid].neighbors.some((n) => n.id === p.id))).slice(0, 3);
    for (const R of rivals) btn(`Pay them to raid ${R.short} (${TRIBES.raidCost} gold)`, me.res.gold >= TRIBES.raidCost ? OK : { ok: false, reason: `Needs ${TRIBES.raidCost} gold.` }, 'If their spies find out, they gain a casus belli on you.', () => app.act(payRaid(s, me, t, R.id)));
    btn('Marry into the chieftain\'s kin', canMarryTribe(s, me, t), `+${TRIBES.marryGoodwill} goodwill; after ${TRIBES.marryClaimYears} years you may absorb the tribe.`, () => app.act(marryTribe(s, me, t), 'A marriage seals the friendship.'));
    btn('Absorb the tribe', canAnnexTribe(s, me, t), 'Half their warriors join your capital garrison; the tribe ends.', () => app.act(annexTribe(s, me, t)));
    const pid = me.provinces.find((x) => canSettleTribe(s, me, t, x).ok);
    btn(pid != null ? `Settle them at ${s.provinces[pid].name}` : 'Settle them on your frontier', pid != null ? OK : canSettleTribe(s, me, t, me.provinces.find((x) => x !== me.capital) ?? -1), 'They become a Tribal March vassal guarding the border.', () => withRng(s, (rng) => app.act(settleTribe(s, me, t, pid, rng))));
  });
  if (!ownerK || ownerK.id === me.id || hidden) return;
  const kid = ownerK.id;
  // ---- my vassal: type, tribute, ward, integration
  if (overlordOf(s, kid) === me.id) submenu('Vassal', () => {
    const vt = vtypeOf(vassalTreaty(s, me.id, kid));
    note(`Vassal (${VASSAL_TYPES[vt].name}), liberty ${Math.round(ownerK.liberty || 0)}`);
    for (const [id, d] of Object.entries(VASSAL_TYPES)) if (id !== vt) btn(`Make ${d.name}`, OK, d.desc, () => app.act(setVassalType(s, me, kid, id)));
    if (vt !== 'march') { btn('Raise tribute (+5%)', OK, 'More gold; their liberty rises.', () => app.act(changeTribute(s, me, kid, 1))); btn('Lower tribute (-5%)', OK, 'Less gold; their liberty falls.', () => app.act(changeTribute(s, me, kid, -1))); }
    btn('Demand a ward', OK, 'Their heir is raised at your court: loyalty, and a claim if their line fails.', () => app.act(demandWard(s, me, kid)));
    btn('Begin integration', canIntegrate(s, me, kid), 'Peaceful annexation over 5 years.', () => app.act(startIntegration(s, me, kid)));
  });
  // ---- federation
  const f = federationOf(s, me.id);
  // 1.4.7: any member may propose; vault levels, withdrawals and loans are on the Federation screen
  if (f && f.members.includes(kid)) submenu('Federation', () => {
    kit.add('Federation screen…', () => app.openScreen('federation', f.id));
    btn('Deposit 1000 gold in the federation vault', { ok: me.res.gold >= 1000, reason: 'Needs 1000 gold.' }, 'Adds to the vault and to your weight in the council.', () => app.act(deposit(s, me, 1000)));
    const rv = canRaiseVault(s, me); btn(rv.ok ? `Propose vault level ${rv.level}` : 'Propose the next vault level', rv, 'The council votes; the cost comes from the vault.', () => app.act(proposeVaultLevel(s, me)));
    const lim = withdrawLimit(s, f, me.id); btn(`Request a withdrawal (up to ${lim} gold)…`, lim > 0 ? canWithdraw(s, me, lim) : { ok: false, reason: 'The vault is empty.' }, 'Asked on the Federation screen; the council votes.', () => app.openScreen('federation', f.id));
    const lo = Math.floor((f.vault?.gold || 0) * 0.1); btn(`Take a federation loan (up to ${lo} gold)…`, lo > 0 ? canBorrow(s, me, lo) : { ok: false, reason: 'The vault is empty.' }, '2% a year, repaid monthly over 2 years.', () => app.openScreen('federation', f.id));
  });
  if (f && !f.members.includes(kid)) submenu('Federation', () => {
    btn(`Propose a federation war on ${ownerK.short}`, canFedWar(s, me, 'realm', kid), 'The council votes; if it passes every member marches with you and the Federation Army is raised.', () => app.act(proposeFedWar(s, me, 'realm', kid)));
    if (s.coalitions.some((c) => c.target === kid)) btn(`Propose a federation war on ${ownerK.short}'s coalition`, canFedWar(s, me, 'coalition', kid), 'Against every member of the coalition against them.', () => app.act(proposeFedWar(s, me, 'coalition', kid)));
    if (federationOf(s, kid) && federationOf(s, kid) !== f) btn(`Propose a federation war on the ${federationOf(s, kid).name}`, canFedWar(s, me, 'federation', kid), 'Against their whole federation (a rival federation: you hold a casus belli).', () => app.act(proposeFedWar(s, me, 'federation', kid)));
  });
  // ---- Great Power actions and prestige uses
  submenu(isGreatPower(s, me.id) ? 'Great Power' : 'Prestige', () => {
  note(`${isGreatPower(s, me.id) ? 'Great Power · ' : ''}prestige ${Math.floor(me.prestige || 0)}`);
  if (isGreatPower(s, me.id)) {
    for (const act of ['demand_tribute', 'sphere', 'guarantee']) btn(`${GA[act].name} (${GA[act].prestige} prestige${GA[act].threat ? `, +${GA[act].threat} threat` : ''})`, canGpAction(s, me.id, act, kid), act === 'demand_tribute' ? '5-10% of their income for 5 years; refusal gives you a casus belli.' : act === 'sphere' ? 'Others need a casus belli to attack them and pay +50% war score.' : 'You join automatically if they are attacked.', () => withRng(s, (rng) => app.act(gpAction(s, me.id, act, kid, {}, rng))));
    for (const w of s.wars.filter((x) => x.active && (x.attLeader === kid || x.defLeader === kid))) {
      btn(`Enforce peace in the ${w.name} (${GA.enforce_peace.prestige} prestige)`, canGpAction(s, me.id, 'enforce_peace', w.id), 'White peace; refusal gives you a casus belli.', () => withRng(s, (rng) => app.act(gpAction(s, me.id, 'enforce_peace', w.id, {}, rng))));
      btn(`Call a congress on the ${w.name} (${GA.congress.prestige} prestige)`, canGpAction(s, me.id, 'congress', w.id), 'The Great Powers vote on the terms, weighted by power.', () => withRng(s, (rng) => app.act(gpAction(s, me.id, 'congress', w.id, {}, rng))));
    }
    for (const o of s.kingdoms) if (o.alive && o.id !== kid && o.id !== me.id && (s.incidents?.[kid + ':' + o.id]?.length || s.incidents?.[o.id + ':' + kid]?.length)) btn(`Arbitrate ${ownerK.short} and ${o.short} (${GA.arbitrate.prestige} prestige)`, canGpAction(s, me.id, 'arbitrate', kid, { other: o.id }), 'Settles their border quarrel; -1 threat.', () => withRng(s, (rng) => app.act(gpAction(s, me.id, 'arbitrate', kid, { other: o.id }, rng))));
  }
  btn(`Press a marriage claim (${PRESTIGE.marriageClaim} prestige)`, canMarriageClaim(s, me, kid), 'A claim on one of their provinces through royal blood (a casus belli for 5 years).', () => app.act(marriageClaim(s, me, kid)));
  }, `${Math.floor(me.prestige || 0)}`);
  // ---- spy network
  submenu('Spies', () => {
  note(`Spy network in ${ownerK.short}: ${Math.floor(netOf(me, kid))}/100, agents ${agentsOn(me, kid)}`);
  btn('Assign an agent', me.spies > 0 ? OK : { ok: false, reason: 'No free spies (recruit more in Espionage).' }, `Builds the network by about ${SPY_NET.perSpyMonth} a month.`, () => app.act(assignAgents(s, me, kid, agentsOn(me, kid) + 1), 'Agent assigned.'));
  if (agentsOn(me, kid)) btn('Recall an agent', OK, 'The network will slowly fade.', () => app.act(assignAgents(s, me, kid, agentsOn(me, kid) - 1), 'Agent recalled.'));
  kit.add('Send spies on a mission…', () => app.openScreen('espionage', kid));
  }, `network ${Math.floor(netOf(me, kid))}`);
}
