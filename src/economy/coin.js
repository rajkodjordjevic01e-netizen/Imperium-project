// @ts-check
// 1.4.5.3 "Money from silver" (Rajko 2026-12-08; docs/DESIGN_COIN.md, D-126..D-135).
// Gold is no longer printed each day. Coin is a real stock that only enters the world two ways:
//   - mined: provinces with a silver deposit turn part of their miners' work into coin (the crown takes a fifth);
//   - paid in from outside: foreign buyers pay for the goods that leave the world market for distant lands.
// It then circulates. Every realm has three holders of coin: the crown (k.res.gold), the province funds (p.purse) and
// the people (k.coin: peasants, nobles, merchants, artisans). Taxes take a share of the coin the people hold; whatever
// the crown spends at home (wages of troops and builders, upkeep, research, court, festivals, corruption) is paid back
// to the people. Coin that leaves for the world market or abroad is gone from the realm; coin that comes in is new to it.
//
// Book-keeping (no change to the many places that spend gold): every flow this file knows about is "booked" on the
// crown. Once a day, any change of the treasury that was not booked is ordinary spending at home (to the people) or, if
// the treasury grew, a payment out of the people's own coin (trade agreements, emergency taxes). So coin is conserved:
//   world coin = initial + minted + paid in from abroad - carried abroad - worn - created (should stay ~0)
import { COIN } from '../data/balance.js';
import { hashString } from '../core/rng.js';
import { crowdOf } from './workforce.js';

/** World coin record (created on first use). */
export function coinWorld(state) {
  return state.coin || (state.coin = { ready: false, start: 0, pool: 0, minted: 0, abroadIn: 0, abroadOut: 0, worn: 0, created: 0, voided: 0, year: null });
}
/** A realm's booking record: treasury at the last settlement and the flows booked since. */
function cx(state, k) {
  if (!k.cx) {
    k.cx = { mark: k.res.gold, ex: 0 };
    const w = coinWorld(state); if (w.ready) w.created += Math.max(0, k.res.gold); // a realm born after the start (rebels) brings its own purse
  }
  return k.cx;
}
/** Open a realm's books when it is founded (rebels, independence): its starting treasury is new coin. */
export function openBooks(state, k) { cx(state, k); }
/** A known flow into (+) or out of (-) the crown; the counterpart is handled by the caller. */
export function book(state, k, amt) { if (!k || !Number.isFinite(amt) || !amt) return; cx(state, k); k.res.gold += amt; k.cx.ex += amt; }
/** Gold that moves between two crowns (tribute, ransom, gifts, sold provinces, peace terms). */
export function crownTransfer(state, from, to, amt) { if (!(amt > 0)) return; book(state, from, -amt); book(state, to, amt); }
/** Pay coin to a realm's people (or take it, amt < 0); taking more than they hold counts as created coin. */
export function toPeople(state, k, amt) {
  if (!k || !Number.isFinite(amt)) return;
  if (k.coin == null) k.coin = 0;
  if (amt < 0 && k.coin + amt < 0) { coinWorld(state).created += -(k.coin + amt); k.coin = 0; return; }
  k.coin += amt;
}

/** Silver deposit richness of a province (0 = none). Fixed by the world seed, so old saves get the same map. */
export function silverOf(state, p) {
  if (p.silver !== undefined) return p.silver;
  const h = hashString(`${state.seed || 'imperium'}|silver|${p.id}`);
  const u = (h % 100000) / 100000, v = ((h >>> 7) % 100000) / 100000;
  const chance = COIN.silverChance[p.terrain] ?? 0.02;
  p.silver = u < chance ? Math.round((COIN.richness[0] + v * (COIN.richness[1] - COIN.richness[0])) * 100) / 100 : 0;
  return p.silver;
}
/** Coin a province's miners dig per day (before realm modifiers): rate x richness x C x (1 - e^(-miners/C)) x level. */
export function silverBase(state, p, miners) {
  const r = silverOf(state, p); if (!r) return 0;
  const C = crowdOf(p, 'iron_mine');
  return COIN.silverRate * r * C * (1 - Math.exp(-Math.max(0, miners) / C)) * (1 + (p.buildings?.iron_mine || 0) * 0.08);
}
/** Coin per day of the next miner (for the work plan and the steward). */
export function silverMarginal(p, miners) {
  const r = p.silver || 0; if (!r) return 0;
  return COIN.silverRate * r * Math.exp(-Math.max(0, miners) / crowdOf(p, 'iron_mine')) * (1 + (p.buildings?.iron_mine || 0) * 0.08);
}

/** Coin factor: the people's coin against a month of the realm's output value. 1 = as much coin as a month of output
 *  (the 1.4.5.2 economy); 0.5 = coin is scarce and every unit of output pays half the tax it used to. */
export function coinFactor(k) { return Number.isFinite(k.coinFactor) ? k.coinFactor : 1; }

/** Daily, start of a realm's economy: settle the crown's coin since yesterday. Only a treasury above zero is coin; a
 *  treasury below zero is unpaid bills (IOUs), not money (D-129). So:
 *    people += (booked flows) - (change of the crown's coin)
 *  which pays the people whatever the crown spent at home out of real coin, takes from them whatever the crown gained
 *  that was not booked, gives nothing for bills the crown could not pay, and hands taxes collected while in debt back
 *  to the creditors (soldiers, builders) until the debt is paid. A crown in debt can never mint coin by spending. */
export function settleCoin(state, k) {
  const c = cx(state, k); const w = coinWorld(state);
  const d = Math.max(0, k.res.gold) - Math.max(0, c.mark);
  const toP = c.ex - d;
  if (toP > 1e-9) { toPeople(state, k, toP); k.spentHome = (k.spentHome || 0) + toP; }
  else if (toP < -1e-9) { const take = Math.min(-toP, Math.max(0, k.coin || 0)); k.coin = (k.coin || 0) - take; w.created += -toP - take; }
  c.mark = k.res.gold; c.ex = 0;
}
/** Daily, after the realm's provinces were valued: start values (first day of a world or of an old save), then the
 *  coin factor for tomorrow's taxes. */
export function coinDaily(state, k, s) {
  const w = coinWorld(state);
  if (k.coin == null) {
    // a new world or an old save: the people hold six months of output value (try 8: four left realms too poor to build)
    k.coin = w.ready ? 0 : s.value * 30 * COIN.startMonths;
  }
  const worn = Math.max(0, k.coin) * COIN.wear / 365; k.coin -= worn; w.worn += worn;
  k.coinFactor = s.value > 0 ? Math.max(0, k.coin) * COIN.velocity / (30 * s.value) : 1;
  // price level: all the realm's coin (people, treasury, province funds) per unit of real output (base prices), against
  // the realm's own start. Coin locked in the treasury still sets prices, so a hoarding crown pays full wages while its
  // taxes shrink, and spends the hoard back (D-132). Wages and prices are sticky: they close 1/90 of the gap a day.
  let money = Math.max(0, k.coin) + Math.max(0, k.res.gold) * COIN.crownWeight; for (const pid of k.provinces) money += state.provinces[pid].purse || 0;
  if (!(k.coinBase > 0)) {
    if (!w.ready && s.valueBase > 0 && money > 0) { k.coinBase = money * COIN.velocity / (30 * s.valueBase); w.baseCoin = (w.baseCoin || 0) + money; w.baseValue = (w.baseValue || 0) + s.valueBase; }
    else k.coinBase = w.base > 0 ? w.base : 1; // realms born later measure prices against the world's start
  }
  if (s.valueBase > 0) {
    const target = money * COIN.velocity / (30 * s.valueBase) / k.coinBase;
    const cur = Number.isFinite(k.priceLevel) ? k.priceLevel : 1;
    k.priceLevel = Math.min(COIN.priceMax, Math.max(0.05, cur + (target - cur) * COIN.priceMove));
  }
}
/** The realm's price level (1 = the start): what soldiers, builders and repairs cost in coin. */
export function priceLevel(k) { return Number.isFinite(k?.priceLevel) ? k.priceLevel : 1; }
/** Taxes come out of the people's coin; if they hold less than the bill, the bill shrinks to what they have. */
export function collectTaxes(state, k, s) {
  let baron = 0; for (const pid of k.provinces) baron += state.provinces[pid].stats?.baronGold || 0;
  const due = Math.max(0, s.prod.gold) + baron, have = Math.max(0, k.coin || 0);
  const f = due > have ? (due > 0 ? have / due : 0) : 1;
  if (f < 1) { s.prod.gold *= f; for (const pid of k.provinces) { const e = state.provinces[pid].stats; if (e?.baronGold) e.baronGold *= f; } }
  k.coin = (k.coin || 0) - due * f;
  book(state, k, s.prod.gold);
  for (const pid of k.provinces) { const p = state.provinces[pid]; if (p.stats?.baronGold) p.purse = (p.purse || 0) + p.stats.baronGold; } // 1.3 baron purse
}
/** Silver dug today: the crown's fifth (of a baron province, the crown's share of it) and the rest to the people. */
export function mintSilver(state, k, s) {
  const w = coinWorld(state); let crown = 0, people = 0;
  for (const pid of k.provinces) {
    const e = state.provinces[pid].stats; const ag = e?.silver || 0; if (!ag) continue;
    const r = ag * COIN.royalty * (e.crownShare ?? 1); crown += r; people += ag - r;
  }
  if (!crown && !people) return;
  w.minted += crown + people; s.silver = crown + people;
  book(state, k, crown); toPeople(state, k, people);
}

// ---------------------------------------------------------------- the world market's foreign merchants
/** Coin paid into the merchants' pool (a realm buys, or foreign buyers pay for goods drained abroad). */
export function toPool(state, amt) { const w = coinWorld(state); w.pool += amt; }
/** Coin the merchants pay out for goods; they cannot pay more than they hold. The world market's merchants trade on
 *  behalf of distant buyers too, so when their own coin runs out they buy with foreign coin (it enters the world).
 *  Returns what was paid. */
export function merchantsCanPay(state) { const w = coinWorld(state); return Math.max(0, w.pool) + Math.max(0, w.abroad ?? 0); }
export function fromPool(state, amt, force = false) {
  const w = coinWorld(state); if (!(amt > 0)) return 0;
  const own = Math.min(amt, Math.max(0, w.pool)); w.pool -= own;
  const foreign = Math.min(amt - own, Math.max(0, w.abroad ?? 0)); if (foreign > 0) { w.abroad -= foreign; w.abroadIn += foreign; }
  w.lastForeign = own + foreign > 0 ? foreign / (own + foreign) : 0; // share of the goods bought for distant lands
  let paid = own + foreign;
  if (force && paid < amt) { w.created += amt - paid; paid = amt; }
  return paid;
}
/** Daily: foreign buyers take goods from the world market only as far as their own coin goes (distant lands have a
 *  finite purse, refilled by their own mines and by the coin our realms spend abroad). Returns the share of the usual
 *  drain they can pay for; the rest stays on the market (D-130). Monthly some merchant coin goes home with them. */
export function poolDaily(state, drainValue, monthly) {
  const w = coinWorld(state);
  if (!w.ready) return 1;
  if (w.abroad == null) w.abroad = w.start * COIN.abroadStart;
  w.abroad += w.start * COIN.abroadIncome / 365; // the outside world's own silver
  const pay = Math.min(drainValue, Math.max(0, w.abroad));
  w.abroad -= pay; w.pool += pay; w.abroadIn += pay;
  if (monthly) {
    const out = Math.max(0, w.pool) * COIN.poolLeak; w.pool -= out; w.abroadOut += out; w.abroad += out;
    // the merchants live among the realms: lodging, wages, tolls and their own households pay a share of their purse
    // back to the people each month, in proportion to each realm's output (D-139)
    const back = Math.max(0, w.pool) * COIN.poolSpend; let V = 0;
    for (const k of state.kingdoms) if (k.alive && k.stats?.value > 0) V += k.stats.value;
    if (back > 0 && V > 0) { for (const k of state.kingdoms) if (k.alive && k.stats?.value > 0) k.coin = (k.coin || 0) + back * k.stats.value / V; w.pool -= back; }
  }
  return drainValue > 0 ? pay / drainValue : 1;
}
/** Coin that leaves the world for foreign wares (it becomes the outside world's purse). */
export function toAbroad(state, amt) { const w = coinWorld(state); if (!(amt > 0)) return; w.abroadOut += amt; w.abroad = (w.abroad ?? 0) + amt; }

/** Monthly: people who hold more coin than a month of their output buy foreign wares with part of the excess
 *  (cloth, spice, wine, fine tools) from distant lands. The coin leaves the world, and the foreign buyers spend it
 *  on our goods again: silver spreads from the mines to whoever sells (D-131). */
export function importsMonthly(state, k) {
  const c = coinFactor(k), H = Math.max(0, k.coin || 0);
  if (!H) { k.lastImports = 0; k.lastWares = 0; return; }
  // everyday wares from the travelling merchants (salt, cloth, spice): coin goes to the merchants, who buy the
  // realms' surplus with it. Without this the merchants' purse runs dry and the world market seizes up (D-139).
  const wares = H * COIN.waresShare * Math.min(1, c);
  k.coin -= wares; toPool(state, wares); k.lastWares = Math.round(wares);
  const spend = c > 1 ? (H - wares) * (1 - 1 / c) * COIN.importShare : 0;
  if (spend > 0) { k.coin -= spend; toAbroad(state, spend); }
  k.lastImports = Math.round(spend);
}
/** Where coin is scarce, goods are cheap at home and merchants buy them up for export sooner: the sell thresholds of
 *  the realm market shrink with the coin factor (down to 40% of the usual days at a factor of 0.4 or less). */
export function exportEagerness(k) { return Math.min(1, Math.max(COIN.exportMin, coinFactor(k))); }

// ---------------------------------------------------------------- land changing hands, realms falling
/** A province changes owner: its share of the people's coin (by population) and its fund go with it. Returns the coin
 *  that moved (the conqueror's loot is then taken out of it). */
export function moveProvinceCoin(state, p, O, N) {
  if (!O) return 0;
  const pop = Math.max(1, O.stats?.pop || 0); const frac = Math.min(1, Math.max(0, p.pop / pop));
  const moved = Math.max(0, O.coin || 0) * frac;
  O.coin = (O.coin || 0) - moved;
  const purse = Math.max(0, p.purse || 0);
  if (N) toPeople(state, N, moved + purse); else toPeople(state, O, moved + purse);
  return moved;
}
/** A realm falls: its treasury and its people's coin pass to the realm that ended it (or to the merchants). */
export function dissolveCoin(state, K, by) {
  const w = coinWorld(state); const N = by != null ? state.kingdoms[by] : null;
  // unpaid debts (a treasury below zero) die with the realm: they were never coin
  const c = cx(state, K); const all = (K.coin || 0) + Math.max(0, c.mark) + c.ex, pos = Math.max(0, all);
  if (all < 0) w.created += -all; // bills booked but not yet settled that the people could no longer cover
  if (N && N.alive) toPeople(state, N, pos); else w.pool += pos;
  K.coin = 0; K.res.gold = 0; c.mark = 0; c.ex = 0;
}

/** A federation ends without a split: its vault goes to the last member (or to the merchants). */
export function vaultDissolved(state, f) {
  const g = f.vault?.gold || 0; if (!(g > 0)) return;
  const K = f.members.map((m) => state.kingdoms[m]).find((k) => k?.alive);
  if (K) book(state, K, g); else toPool(state, g);
  f.vault.gold = 0;
}

// ---------------------------------------------------------------- measuring
/** All coin in the world: crowns, province funds, people, federation vaults, the foreign merchants. */
export function worldCoin(state) {
  let t = 0;
  // a crown's coin is its treasury above zero; flows since its last settlement are counted where they will land
  for (const k of state.kingdoms) { if (!k.alive) continue; t += (k.cx ? Math.max(0, k.cx.mark) + k.cx.ex : Math.max(0, k.res.gold)) + (k.coin || 0); }
  for (const p of state.provinces) t += p.purse || 0;
  for (const f of state.federations || []) t += f.vault?.gold || 0;
  return t + (state.coin?.pool || 0);
}
/** Coin that should exist from the books: start + minted + paid in - carried out - worn + created + voided debts. */
export function expectedCoin(state) {
  const w = coinWorld(state); return w.start + w.minted + w.abroadIn - w.abroadOut - w.worn + w.created + w.voided;
}
/** Yearly (once, on the year's first day): last year's income and corruption per realm, for the journal. */
export function coinYearly(state) {
  for (const k of state.kingdoms) {
    if (!k.alive || !k.ledger) continue;
    const L = k.ledger, P = k.ledgerYear || { income: 0, corruption: 0, spentHome: 0 };
    k.lastYear = { income: (L.income || 0) - P.income, corruption: (L.corruption || 0) - P.corruption };
    k.ledgerYear = { income: L.income || 0, corruption: L.corruption || 0 };
  }
}
/** Called once a tick after every realm's economy ran: the world is set up after its first day. */
export function coinTickEnd(state) {
  const w = coinWorld(state);
  if (!w.ready) {
    w.ready = true;
    let people = 0; for (const k of state.kingdoms) if (k.alive) people += Math.max(0, k.coin || 0);
    w.pool = people * COIN.poolStart;
    w.base = w.baseValue > 0 ? w.baseCoin * COIN.velocity / (30 * w.baseValue) : 1;
    w.start = worldCoin(state); // the books open after the first day: everything after this is accounted for
  }
}
