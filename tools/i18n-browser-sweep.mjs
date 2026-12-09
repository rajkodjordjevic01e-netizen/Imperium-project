// 1.4.6.4: plays the game in Serbian in headless Chrome and lists every text that stayed English: strings the
// dictionary does not know (from i18n.trackMissing) and visible text or tooltips that still hold English words once
// generated names are removed. Opens every screen, the side-panel tabs, right-click menus with their side menus,
// the Federation screen, Options with the sound board, and lets the game run.
// Usage: node tools/serve.js 8123 & node tools/i18n-browser-sweep.mjs [http://localhost:8123] [--latin]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright');
const URL = process.argv.find((a) => a.startsWith('http')) || 'http://localhost:8123';
const LANG = process.argv.includes('--latin') ? 'sr-Latn' : 'sr-Cyrl';
const errors = [];
const SHOTS = process.argv.includes('--shots') ? new globalThis.URL('./shots/', import.meta.url).pathname : null;
const shot = async (n) => { if (SHOTS) { await page.waitForTimeout(200); await page.screenshot({ path: SHOTS + n + '.png' }); } };
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const step = async (name, fn) => { try { await fn(); } catch (e) { errors.push(`step ${name}: ${e.message.split('\n')[0]}`); } };

await page.goto(URL); await page.waitForSelector('.menu .panel');
await page.click('text=New Campaign'); await page.waitForSelector('.setup'); await page.waitForTimeout(300);
await page.click('text=Begin the Campaign'); await page.waitForSelector('.game', { timeout: 20000 }); await page.waitForTimeout(500);
await page.evaluate(async (lang) => {
  const i = await import('/src/i18n/i18n.js'); window.__miss = i.trackMissing(true); i.setLang(lang); window.__t = i.t;
  const a = window.imperium; Object.assign(a.prefs, { pauseOnEvents: false, pauseOnWar: false, pauseOnResearch: false });
}, LANG);
await page.evaluate(() => document.querySelectorAll('.modal-back').forEach((m) => m.remove()));

// what the page shows that is still English: visible text and tooltips, generated names removed
const leftovers = new Map();
const collect = async (where) => {
  const found = await page.evaluate(() => {
    const s = window.imperium.state, names = new Set();
    const add = (x) => { if (x && typeof x === 'string' && x.length > 2) names.add(x); };
    for (const k of s.kingdoms) { add(k.name); add(k.short); add(k.dynasty); }
    for (const p of s.provinces) add(p.name);
    for (const c of Object.values(s.chars || {})) { add(c?.name); add(c?.dynasty); }
    for (const x of [...Object.values(s.houses || {}), ...Object.values(s.tribes || {}), ...Object.values(s.leagues || {}), ...Object.values(s.federations || {}), ...Object.values(s.coalitions || {}), ...Object.values(s.wars || {}), ...Object.values(s.armies || {}), ...Object.values(s.fleets || {})]) add(x?.name);
    const esc = (n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp([...names].sort((a, b) => b.length - a.length).map(esc).join('|'), 'g');
    const texts = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.parentElement; if (!el || el.closest('[data-no-i18n], script, style, .devpre')) continue;
      if (n.nodeValue.trim()) texts.push(n.nodeValue.trim());
    }
    // a tooltip with markup is shown as HTML and each piece of text in it is translated on its own
    const tr = window.__t, div = document.createElement('div');
    for (const el of document.querySelectorAll('[data-tip], [title], [placeholder]')) for (const a of ['data-tip', 'title', 'placeholder']) {
      const v = a === 'data-tip' && el._enTip !== undefined ? el._enTip : el.getAttribute(a); if (!v || el.closest('[data-no-i18n]')) continue;
      if (!/</.test(v)) { texts.push(tr(v)); continue; }
      div.innerHTML = v; const w2 = document.createTreeWalker(div, NodeFilter.SHOW_TEXT);
      for (let n = w2.nextNode(); n; n = w2.nextNode()) if (n.nodeValue.trim()) texts.push(tr(n.nodeValue));
    }
    const out = [];
    for (const t of texts) {
      const rest = t.replace(re, '§').replace(/\b(Shift|Esc|Ctrl|K\/E\/B\/R\/M\/D\/T\/Y\/L\/H|IMPERIUM|EN|SR|Srpski|English|HP)\b/g, '');
      if (/[A-Za-z]{3,}/.test(rest)) out.push(t);
    }
    return out;
  });
  for (const t of found) if (!leftovers.has(t)) leftovers.set(t, where);
};

const screens = ['help', 'realm', 'cultures', 'economy', 'build', 'research', 'military', 'battles', 'diplomacy', 'vassals', 'market', 'espionage', 'dynasty', 'government', 'nobles', 'ledger', 'rankings', 'history', 'log', 'saves', 'settings'];
const visit = async (tag) => {
  for (const id of screens) await step(id, async () => { await page.evaluate((x) => window.imperium.openScreen(x), id); await page.waitForTimeout(150); await collect(tag + ':' + id); });
  await step('kingdoms', async () => {
    const ids = await page.evaluate(() => window.imperium.state.kingdoms.filter((k) => k.alive && k.id !== window.imperium.me.id).slice(0, 6).map((k) => k.id));
    for (const id of ids) { await page.evaluate((x) => window.imperium.openScreen('kingdom', x), id); await page.waitForTimeout(120); await collect(tag + ':kingdom'); }
  });
  await step('close', () => page.evaluate(() => window.imperium.closeScreen()));
  for (const t of ['overview', 'build', 'recruit', 'garrison', 'work', 'ships']) await step('tab ' + t, async () => { await page.evaluate((x) => { const a = window.imperium; a.selectedArmy = null; a.selectedFleet = null; a.sideTab.prov = x; a.focusProvince(a.me.capital); }, t); await page.waitForTimeout(150); await collect(tag + ':side-' + t); });
  await step('other province', async () => { await page.evaluate(() => { const a = window.imperium; const p = a.state.provinces.find((x) => x.owner === a.me.id && x.id !== a.me.capital); if (p) { a.sideTab.prov = 'overview'; a.focusProvince(p.id); } }); await page.waitForTimeout(150); await collect(tag + ':side-province'); });
  await step('army', async () => { await page.evaluate(() => { const a = window.imperium; const ar = Object.values(a.state.armies).find((x) => x.owner === a.me.id); if (ar) { a.selectedArmy = ar.id; a.refreshSide(); } }); await page.waitForTimeout(150); await collect(tag + ':army'); });
  // right-click menus with every side menu
  const box = await page.locator('.mapwrap canvas').first().boundingBox();
  const pids = await page.evaluate(() => {
    const s = window.imperium.state, me = window.imperium.me; const out = [me.capital];
    for (const pid of me.provinces) for (const n of s.provinces[pid].neighbors) { const q = s.provinces[n.id]; if (q.owner != null && q.owner !== me.id && !out.includes(q.id)) out.push(q.id); }
    const camp = s.tribes?.find((t) => t.camp != null)?.camp; if (camp != null) out.push(camp);
    const free = s.provinces.find((q) => q.owner == null && !q.water); if (free) out.push(free.id);
    return out.slice(0, 6);
  });
  for (const pid of pids) await step('ctx ' + pid, async () => {
    await page.evaluate((id) => { const a = window.imperium; a.selectedArmy = null; a.selectedFleet = null; a.focusProvince(id); a.selectedProvince = null; a.refreshSide(); }, pid);
    await page.waitForTimeout(200); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
    await page.waitForSelector('.ctxmenu', { timeout: 2000 }); await collect(tag + ':ctx');
    const n = await page.locator('.ctxmenu:not(.ctx-side) .ctx-subbtn').count();
    for (let i = 0; i < n; i++) { await page.hover(`.ctxmenu:not(.ctx-side) .ctx-subbtn >> nth=${i}`); await page.waitForTimeout(150); await collect(tag + ':ctx-side'); if (i === 0 && tag === 'after-run' && pid !== pids[0]) await shot('sr-context-menu'); }
    await page.keyboard.press('Escape');
  });
  await step('army ctx', async () => {
    const ok = await page.evaluate(() => { const a = window.imperium; const ar = Object.values(a.state.armies).find((x) => x.owner === a.me.id); if (!ar) return false; a.selectedArmy = null; a.focusProvince(ar.loc); a.selectedProvince = null; a.refreshSide(); return true; });
    if (!ok) return;
    await page.waitForTimeout(200); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
    await page.waitForSelector('.ctxmenu', { timeout: 2000 }); await collect(tag + ':ctx-army');
    const n = await page.locator('.ctxmenu:not(.ctx-side) .ctx-subbtn').count();
    for (let i = 0; i < n; i++) { await page.hover(`.ctxmenu:not(.ctx-side) .ctx-subbtn >> nth=${i}`); await page.waitForTimeout(150); await collect(tag + ':ctx-army-side'); }
    await page.keyboard.press('Escape');
  });
  // top bar tooltips
  const n = await page.locator('.topbar .res').count();
  for (let i = 0; i < n; i++) await step('topbar ' + i, async () => { await page.hover(`.topbar .res >> nth=${i}`); await page.waitForTimeout(120); await collect(tag + ':topbar'); });
};

await visit('start');
// a federation with a vault, Options > Sound with the sound board open
await step('federation', async () => {
  await page.evaluate(async () => {
    const a = window.imperium, s = a.state, me = a.me; const T = await import('/src/diplomacy/treaties.js');
    const other = s.kingdoms.find((k) => k.alive && k.id !== me.id && k.id >= 0 && !T.federationOf(s, k.id));
    const f = T.federationOf(s, me.id) || T.createFederation(s, me.id, other.id);
    f.vault = { level: 1, gold: 14200, deposits: { [me.id]: 6000, [other.id]: 5200 }, voluntary: { [me.id]: 2000 } }; f.cohesion = 64;
    a.refreshAll(); a.openScreen('federation');
  });
  await page.waitForTimeout(300); await collect('federation'); await shot('sr-federation');
  await page.evaluate(() => { const b = document.querySelector('.screen .body'); if (b) b.scrollTop = 2000; }); await collect('federation');
  await page.evaluate(() => window.imperium.closeScreen());
});
await step('sound board', async () => {
  await page.evaluate(() => window.imperium.openScreen('settings')); await page.waitForTimeout(200);
  await page.evaluate(() => document.querySelectorAll('.screen details').forEach((d) => { d.open = true; })); await page.waitForTimeout(200);
  await collect('settings-sound'); await page.evaluate(() => document.querySelector('.screen details:last-of-type')?.scrollIntoView()); await shot('sr-sound'); await page.evaluate(() => window.imperium.closeScreen());
});
// war, then let the game run so feeds, reports and notifications fill up
await step('war', async () => {
  await page.evaluate(async () => {
    const a = window.imperium, s = a.state; const W = await import('/src/diplomacy/wars.js'); const N = await import('/src/sim/newgame.js');
    const nb = N.neighborsOf(s, a.me)[0]; if (nb == null) return;
    W.declareWar(s, a.me.id, nb, 'conquest');
  });
});
await step('run', async () => { await page.evaluate(() => window.imperium.setSpeed(4)); await page.waitForTimeout(25000); await page.evaluate(() => { window.imperium.setSpeed(0); document.querySelectorAll('.modal-back').forEach((m) => m.remove()); window.imperium.dialogOpen = false; }); });
await visit('after-run');
await step('war screen', async () => { await page.evaluate(() => { const w = window.imperium.state.wars.filter((x) => x.active).pop(); if (w) window.imperium.openScreen('war', w.id); }); await page.waitForTimeout(200); await collect('war'); await shot('sr-war'); });
await step('activity', async () => { await page.evaluate(() => { const a = window.imperium; const k = a.state.kingdoms.find((x) => x.alive && x.id !== a.me.id && x.activity?.length > 5); if (k) { a.me.spyNet = a.me.spyNet || {}; a.openScreen('kingdom', k.id); } }); await page.waitForTimeout(200); await shot('sr-kingdom'); });
await step('report', async () => { await page.evaluate(() => { const s = window.imperium.state; const r = s.reports[s.reports.length - 1]; if (r) window.imperium.openScreen('report', r.id); }); await page.waitForTimeout(200); await collect('report'); });

const miss = await page.evaluate(() => [...(window.__miss || [])]);
const norm = (x) => x.replace(/-?\d[\d,.]*\d|-?\d/g, '#');
const groups = new Map(); for (const m of miss) { if (/</.test(m) || !/[A-Za-z]{2}/.test(m)) continue; const k = norm(m); if (!groups.has(k)) groups.set(k, m); }
console.log(`MISSING (${groups.size} kinds)`); for (const m of groups.values()) console.log('  ' + JSON.stringify(m));
const lg = new Map(); for (const [t, w] of leftovers) { const k = norm(t); if (!lg.has(k)) lg.set(k, [t, w]); }
console.log(`ENGLISH LEFT ON SCREEN (${lg.size} kinds)`); for (const [t, w] of lg.values()) console.log(`  [${w}] ${JSON.stringify(t)}`);
console.log('ERRORS:', errors.length); for (const e of errors) console.log(' -', e);
await browser.close();
