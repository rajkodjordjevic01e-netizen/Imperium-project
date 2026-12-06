// Trade market: finite stock, dynamic prices, fees and transport capacity.
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { section, kv, nice } from '../common.js';
import { withRng } from '../common.js';
import { fmtNum, TRADE_GOODS } from '../../core/util.js';
import { quote, trade, fee, transportCap, MARKET } from '../../economy/market.js';
import { lineChart } from './charts.js';

const qtys = {};
export const market = {
  title: 'Trade Market',
  render(app) {
    const s = app.state, k = app.me, mk = s.market;
    const cap = transportCap(s, k); const used = (k.marketTrades.buy || 0) + (k.marketTrades.sell || 0);
    const root = h('div');
    root.append(h('div', { class: 'cols' }, section('Your trading house', kv('Market fee', (fee(s, k) * 100).toFixed(1) + '%', 'Transport this month', `${fmtNum(used)} / ${fmtNum(cap)}`, 'Gold', fmtNum(k.res.gold), 'Storage', fmtNum(k.storage))),
      section('How the market works', h('div', { class: 'small' }, 'All realms trade on one shared market with limited stock. Buying drains stock and raises the price; selling floods it and lowers the price. Stocks drift back toward equilibrium each month. Fees fall with Markets and the Trade technology; Markets and Transportation raise how much you can move per month. Caravans may be raided while you are at war.'))));
    const tbl = h('table', { class: 'tbl' }, h('tr', null, ['Good', 'Price', 'Stock', 'You have', 'Quantity', 'Buy', 'Sell', 'Price history'].map((t) => h('th', null, t))));
    for (const g of TRADE_GOODS) {
      const d = mk.goods[g]; const q = qtys[g] ?? 500;
      const inp = h('input', { type: 'number', value: q, min: 1, step: 100, style: { width: '80px' }, oninput: () => { qtys[g] = Math.max(1, +inp.value | 0); } });
      const qb = quote(s, k, g, q), qs = quote(s, k, g, -q);
      const doTrade = (n) => { qtys[g] = Math.max(1, +inp.value | 0); const r = withRng(s, (rng) => trade(s, k, g, n * qtys[g], rng)); app.act(r, r.msg); };
      const trend = d.hist.length > 1 ? d.price - d.hist[Math.max(0, d.hist.length - 6)] : 0;
      tbl.append(h('tr', null, h('td', null, icon(g), ' ', nice(g)), h('td', null, d.price.toFixed(2), ' ', h('span', { class: trend > 0.01 ? 'bad small' : trend < -0.01 ? 'good small' : 'muted small' }, trend > 0.01 ? '▲' : trend < -0.01 ? '▼' : '•')),
        h('td', { tip: `Equilibrium stock ${fmtNum(d.eq)}` }, fmtNum(d.stock)), h('td', null, fmtNum(k.res[g])), h('td', null, inp),
        h('td', null, h('button', { class: 'btn small primary', tip: `Cost about ${fmtNum(qb.gold)} gold including fee`, onclick: () => doTrade(1) }, `Buy (${fmtNum(qb.gold)}g)`)),
        h('td', null, h('button', { class: 'btn small', tip: `Earn about ${fmtNum(qs.gold)} gold after fee`, onclick: () => doTrade(-1) }, `Sell (${fmtNum(qs.gold)}g)`)),
        h('td', { style: { width: '160px' } }, lineChart(d.hist.map((v, i) => [i, v]), { w: 160, h: 40 }))));
    }
    root.append(section('Goods', tbl, h('div', { class: 'small muted' }, `Prices can move between ${MARKET.minPrice}× and ${MARKET.maxPrice}× of each good's base price. Quotes update as you change the quantity (re-open to refresh).`)));
    return root;
  },
};
