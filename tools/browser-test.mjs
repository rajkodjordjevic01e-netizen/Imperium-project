// Headless browser smoke test: drives the real UI in Chrome via Playwright and writes screenshots to tools/shots/.
// Usage: node tools/serve.js 8123 & node tools/browser-test.mjs [http://localhost:8123]
// Playwright is resolved from PLAYWRIGHT_PATH or the global install; it is a dev-only tool, not a game dependency.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright');
const URL = process.argv[2] || 'http://localhost:8123';
const OUT = new globalThis.URL('./shots/', import.meta.url).pathname;
const errors = [];
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 3).join('\n')));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
const shot = async (n) => { await page.waitForTimeout(250); await page.screenshot({ path: OUT + n + '.png' }); console.log('shot', n); };
const step = async (name, fn) => { try { await fn(); } catch (e) { errors.push(`step ${name}: ${e.message.split('\n')[0]}`); } };

await page.goto(URL); await page.waitForSelector('.menu .panel'); await shot('01-main-menu');
await page.click('text=New Campaign'); await page.waitForSelector('.setup'); await page.waitForTimeout(500); await shot('02-setup');
await page.fill('.setup input >> nth=0', 'browser-test');
// 1.1 flag editor: pick a crimson field and the star symbol
await page.click('.flag-editor .swatches >> nth=0 >> [data-color=red]');
await page.click('.flag-editor .opts >> nth=1 >> .opt >> nth=2');
await page.evaluate(() => document.querySelector('.flag-editor').scrollIntoView()); await shot('02b-flag-editor');
await page.click('text=Begin the Campaign');
await page.waitForSelector('.game', { timeout: 20000 }); await page.waitForTimeout(800); await shot('03-start-help');
await step('close help', () => page.click('.screen .close'));
await shot('04-map');
{ const f = await page.evaluate(() => window.imperium.state.kingdoms[0].flag); console.log('player flag:', JSON.stringify(f)); if (f.colors[0] !== 'red' || f.sym !== 'star') throw new Error('flag editor choice not applied'); }
await page.evaluate(() => { const a = window.imperium; a.focusProvince(a.me.capital); }); await page.mouse.move(700, 400); for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -300); await page.waitForTimeout(80); } await shot('04b-map-flags');
const screens = ['help', 'realm', 'cultures', 'economy', 'build', 'research', 'military', 'battles', 'diplomacy', 'vassals', 'market', 'espionage', 'dynasty', 'government', 'nobles', 'ledger', 'rankings', 'history', 'log', 'saves', 'settings'];
for (const [i, id] of screens.entries()) await step(id, async () => { await page.evaluate((x) => window.imperium.openScreen(x), id); await page.waitForTimeout(200); await shot(String(10 + i).padStart(2, '0') + '-' + id); });
await step('unit-cards', async () => { await page.evaluate(() => window.imperium.openScreen('military')); await page.evaluate(() => document.querySelector('.ucards')?.scrollIntoView()); await shot('29-unit-cards'); });
await step('kingdom', async () => { await page.evaluate(() => window.imperium.openScreen('kingdom', 1)); await shot('30-kingdom'); });
// 1.4.5: a realm the player knows shows its Intentions (Unknown intentions without ally, spy network 2+ or marriage)
await step('kingdom-intentions', async () => {
  const id = await page.evaluate(() => { const a = window.imperium; const s = a.state; return (s.kingdoms.find((k) => k.alive && k.id !== a.me.id && a.me.knownKingdoms?.[k.id]) || s.kingdoms.find((k) => k.alive && k.id !== a.me.id && k.provinces.some((pid) => s.provinces[pid].neighbors.some((n) => s.provinces[n.id].owner === a.me.id))))?.id; });
  await page.evaluate((x) => window.imperium.openScreen('kingdom', x), id); await page.waitForTimeout(200);
  const txt = await page.evaluate(() => document.querySelector('.screen')?.innerText || '');
  if (!/Intentions/.test(txt)) throw new Error('no Intentions section on a known realm');
  await shot('30b-kingdom-intentions');
});
await step('close', () => page.evaluate(() => window.imperium.closeScreen()));
// side panel tabs on own capital
for (const t of ['build', 'recruit', 'garrison', 'overview']) await step('tab ' + t, async () => { await page.evaluate((x) => { const a = window.imperium; a.sideTab.prov = x; a.focusProvince(a.me.capital); }, t); await shot('31-side-' + t); });
// queue a building and recruit through the UI functions
await step('build farm', async () => { await page.evaluate(() => { const a = window.imperium; a.sideTab.prov = 'build'; a.refreshSide(); }); await page.click('.side button.primary >> nth=0'); });
// select the starting army
await step('army', async () => { await page.evaluate(() => { const a = window.imperium; const ar = Object.values(a.state.armies).find((x) => x.owner === 0); a.selectedArmy = ar.id; a.refreshSide(); }); await shot('32-army'); });
// declare war on a neighbour and march the starting army at its nearest province
await step('fleet', async () => {
  const r = await page.evaluate(async () => {
    const a = window.imperium, s = a.state; const F = await import('/src/naval/fleets.js');
    const p = s.provinces.find((q) => q.owner === 0 && q.coastal) || s.provinces.find((q) => q.coastal && q.seaNb.length);
    const f = F.createFleet(s, a.me, p.id, { light: 2, medium: 1 });
    a.selectedArmy = null; a.selectedFleet = f.id; a.map.centerOn(p.id, 8); a.refreshSide(); a.map.dirty = true;
    return { at: p.name, mine: p.owner === 0 };
  });
  console.log('fleet:', JSON.stringify(r)); await page.waitForTimeout(300); await shot('33-fleet');
  await page.evaluate(() => { const a = window.imperium; const f = a.state.fleets[a.selectedFleet]; a.selectedFleet = null; a.sideTab.prov = 'ships'; a.focusProvince(f.loc); });
  await shot('34-shipyard');
  await page.evaluate(() => { const a = window.imperium; a.sideTab.prov = 'overview'; a.selectedFleet = null; a.refreshSide(); });
});
await step('war', async () => {
  const r = await page.evaluate(async () => {
    const a = window.imperium, s = a.state; const W = await import('/src/diplomacy/wars.js'); const N = await import('/src/sim/newgame.js');
    const cap = s.provinces[s.kingdoms[0].capital];
    const nb = N.neighborsOf(s, a.me)[0] ?? s.kingdoms.filter((k) => k.id !== 0 && k.alive).sort((x, y) => Math.hypot(s.provinces[x.capital].cx - cap.cx, s.provinces[x.capital].cy - cap.cy) - Math.hypot(s.provinces[y.capital].cx - cap.cx, s.provinces[y.capital].cy - cap.cy))[0].id; const res = W.declareWar(s, 0, nb, 'conquest');
    const ar = Object.values(s.armies).find((x) => x.owner === 0); a.selectedArmy = ar.id;
    const target = s.kingdoms[nb].provinces.find((pid) => s.provinces[pid].neighbors.some((n) => s.provinces[n.id].owner === 0)) ?? s.kingdoms[nb].capital;
    a.orderArmy(target); a.act({ ok: true }); return { ok: res.ok, enemy: s.kingdoms[nb].name, target: s.provinces[target].name, path: ar.path.length };
  });
  console.log('war:', JSON.stringify(r)); await shot('35-war-march');
  await page.evaluate(() => window.imperium.openScreen('war', window.imperium.state.wars[window.imperium.state.wars.length - 1].id)); await shot('36-war-screen'); await page.evaluate(() => window.imperium.closeScreen());
});
// run the clock at max speed for a while
await step('run', async () => { await page.evaluate(() => { window.imperium.prefs.pauseOnEvents = false; window.imperium.prefs.pauseOnWar = false; window.imperium.setSpeed(4); }); await page.waitForTimeout(12000); await page.evaluate(() => window.imperium.setSpeed(0)); await shot('40-after-run'); });
const day = await page.evaluate(() => window.imperium.state.day);
console.log('days simulated in browser:', day);
const sum = await page.evaluate(() => { const s = window.imperium.state; return { reports: s.reports.length, myReports: s.reports.filter((r) => r.attK === 0 || r.defK === 0).length, wars: s.wars.filter((w) => w.active).length, alive: s.kingdoms.filter((k) => k.alive).length, myProv: s.kingdoms[0].provinces.length }; });
console.log('state after run:', JSON.stringify(sum));
console.log((await page.evaluate(() => window.imperium.state.history.filter((e) => e.k?.includes(0)).slice(-12).map((e) => e.day + ' ' + e.text))).join('\n'));
await step('report', async () => { const id = await page.evaluate(() => { const s = window.imperium.state; const r = s.reports.find((x) => x.attK === 0 || x.defK === 0) || s.reports[0]; return r?.id; }); if (id) { await page.evaluate((x) => window.imperium.openScreen('report', x), id); await shot('43-battle-report'); await page.evaluate(() => window.imperium.closeScreen()); } });
for (const m of ['economic', 'diplomatic', 'military', 'unrest', 'culture', 'terrain']) await step('mode ' + m, async () => { await page.evaluate((x) => window.imperium.setMapMode(x), m); await shot('41-map-' + m); });
await step('pending', async () => { const n = await page.evaluate(() => window.imperium.state.pending.length); console.log('pending decisions:', n); if (n) { await page.evaluate(() => window.imperium.showPending()); await shot('42-decision'); } });
// 1.1 UI overhaul: hub tabs, top-bar breakdown tooltip, right-click context menu
await step('ui hubs', async () => {
  await page.evaluate(() => { const a = window.imperium; a.closeScreen(); document.querySelectorAll('.modal-back').forEach((m) => m.remove()); a.dialogOpen = false; });
  await page.click('.nav button:has-text("Realm")'); await page.waitForSelector('.hub-tabs'); await page.click('.hub-tab:has-text("Research")'); await shot('39-hub-realm-research');
  const on = await page.evaluate(() => window.imperium.screen); if (on !== 'research') throw new Error('hub tab did not switch: ' + on);
  await page.click('.nav button:has-text("Realm")'); if (await page.locator('.screen').count()) throw new Error('hub toggle did not close');
  await page.click('.nav button:has-text("Realm")'); if ((await page.evaluate(() => window.imperium.screen)) !== 'research') throw new Error('hub did not remember last tab');
  await page.evaluate(() => window.imperium.closeScreen());
  await page.hover('.topbar .res >> nth=0'); await page.waitForTimeout(300); await shot('39b-topbar-gold-tip');
  await page.hover('.topbar .res >> nth=1'); await page.waitForTimeout(300); await shot('39c-topbar-food-tip');
});
await step('ui context menu', async () => {
  await page.evaluate(() => { const a = window.imperium; a.selectedArmy = null; a.selectedFleet = null; a.focusProvince(a.me.capital); a.selectedProvince = null; a.refreshSide(); });
  await page.waitForTimeout(300); const box = await page.locator('.mapwrap canvas').first().boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' }); await page.waitForSelector('.ctxmenu', { timeout: 2000 }); await shot('39d-context-menu');
  await page.click('.ctxmenu button:has-text("Build here")'); await page.waitForTimeout(200);
  if (await page.locator('.ctxmenu').count()) throw new Error('context menu did not close');
});
await step('1.4 diplomatic map mode and right-click actions', async () => {
  await page.keyboard.press('Shift+Digit5'); await page.waitForTimeout(300);
  const mode = await page.evaluate(() => window.imperium.map.mode); if (mode !== 'diplomatic') throw new Error('Shift+5 gave map mode ' + mode);
  await shot('39e-diplomatic-map');
  const box = await page.locator('.mapwrap canvas').first().boundingBox();
  const rclick = async (pid, name, subs = []) => {
    await page.evaluate((id) => { const a = window.imperium; a.selectedArmy = null; a.selectedFleet = null; a.focusProvince(id); a.selectedProvince = null; a.refreshSide(); }, pid);
    await page.waitForTimeout(300); await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
    await page.waitForSelector('.ctxmenu', { timeout: 2000 }); await shot(name);
    // 1.4.6.1 menu v2: side menus open on hover
    for (const [label, shotName] of subs) {
      await page.hover(`.ctxmenu:not(.ctx-side) .ctx-subbtn:has-text("${label}")`); await page.waitForSelector('.ctxmenu.ctx-side', { timeout: 2000 }); await shot(shotName);
    }
    await page.keyboard.press('Escape');
    if (await page.locator('.ctxmenu').count()) throw new Error('Escape left a menu open');
  };
  await page.evaluate(() => { const s = window.imperium.state; s.settings.fog = false; s.greatPowers = [window.imperium.me.id]; window.imperium.me.prestige = 40; });
  await rclick(await page.evaluate(() => window.imperium.me.capital), '39f-ctx-capital-crown', [['Crown & court', '39f2-ctx-crown-sub']]);
  const foreign = await page.evaluate(() => { const s = window.imperium.state, me = window.imperium.me; for (const pid of me.provinces) for (const n of s.provinces[pid].neighbors) { const q = s.provinces[n.id]; if (q.owner != null && q.owner !== me.id) return q.id; } return s.kingdoms.find((k) => k.alive && k.id !== me.id).capital; });
  await rclick(foreign, '39g-ctx-foreign-realm', [['Diplomacy', '39g2-ctx-diplomacy'], ['Great Power', '39g4-ctx-great-power']]);
  const camp = await page.evaluate(() => window.imperium.state.tribes.find((t) => t.camp != null)?.camp ?? null);
  if (camp != null) await rclick(camp, '39h-ctx-tribe', [[await page.evaluate((c) => window.imperium.state.tribes.find((t) => t.camp === c).name, camp), '39h2-ctx-tribe-sub']]);
  await page.evaluate(() => { const s = window.imperium.state; s.settings.fog = true; s.greatPowers = []; });
  await page.keyboard.press('Shift+Digit1');
});
// 1.4.6.1: Federation screen, top-bar chip and right-click entry
await step('federation screen', async () => {
  const fid = await page.evaluate(async () => {
    const a = window.imperium, s = a.state, me = a.me; const T = await import('/src/diplomacy/treaties.js');
    const other = s.kingdoms.find((k) => k.alive && k.id !== me.id && k.id >= 0 && !T.federationOf(s, k.id));
    const f = T.federationOf(s, me.id) || T.createFederation(s, me.id, other.id);
    const third = s.kingdoms.find((k) => k.alive && k.id >= 0 && !f.members.includes(k.id) && !T.federationOf(s, k.id)); if (third) f.members.push(third.id);
    f.vault = { level: 1, gold: 14200, deposits: { [me.id]: 6000, [other.id]: 5200 }, voluntary: { [me.id]: 2000 } }; f.cohesion = 64;
    s.history.push({ day: s.day, type: 'federation', text: `The ${f.name} raised its vault to level 1.`, k: f.members, imp: 1 });
    a.refreshAll(); return f.id;
  });
  if (!(await page.locator('.topbar .res:has-text("Federation")').count())) throw new Error('no Federation chip in the top bar');
  await page.click('.topbar .res:has-text("Federation")'); await page.waitForTimeout(300);
  const txt = await page.evaluate(() => document.querySelector('.screen')?.innerText || '');
  for (const w of ['Vault', 'Cohesion', 'Council', 'Members', 'Federation Army', 'Recent decisions']) if (!txt.includes(w)) throw new Error('Federation screen lacks ' + w);
  await shot('39m-federation');
  await page.evaluate(() => document.querySelector('.screen .body').scrollTop = 600); await shot('39m2-federation-lower');
  await page.evaluate(() => window.imperium.closeScreen());
  console.log('federation screen ok', fid);
});
// 1.4.6.1: typing into the side panel while the game runs must survive the periodic refresh
await step('typing survives refresh', async () => {
  await page.evaluate(() => { const a = window.imperium; document.querySelectorAll('.modal-back').forEach((x) => x.remove()); a.closeScreen(); a.selectedArmy = null; a.selectedFleet = null; a.sideTab.prov = 'recruit'; a.focusProvince(a.me.capital); a.prefs.pauseOnEvents = false; a.prefs.pauseOnWar = false; a.prefs.pauseOnResearch = false; a.state.manualBattles = false; a._pb = a.state.pendingBattle; a.state.pendingBattle = null; a.dialogOpen = false; a.setSpeed(3); });
  await page.evaluate(() => { const i = document.querySelector('.side input[type=number]'); i.value = ''; i.focus(); });
  const d0 = await page.evaluate(() => window.imperium.state.day); await page.keyboard.type('250', { delay: 250 }); await page.waitForTimeout(700);
  const dbg = await page.evaluate(() => { const a = window.imperium, s = a.state; return { speed: a.speed, dlg: a.dialogOpen, pb: !!s.pendingBattle, pn: !!s.pendingNaval, pp: !!s.pendingPrisoners, pend: s.pending.length, run: a.running }; });
  const r = await page.evaluate(() => ({ v: document.activeElement?.value, tag: document.activeElement?.tagName, day: window.imperium.state.day }));
  await page.evaluate(() => { const a = window.imperium; a.setSpeed(0); Object.assign(a.prefs, { pauseOnEvents: true, pauseOnWar: true, pauseOnResearch: true }); a.state.manualBattles = true; a.state.pendingBattle = a._pb; document.activeElement?.blur(); });
  if (r.day <= d0) throw new Error('the game did not run during the typing test: ' + JSON.stringify(dbg));
  if (r.v !== '250' || r.tag !== 'INPUT') throw new Error('typing lost while running: ' + JSON.stringify(r));
  console.log('typing survived refresh at day', r.day);
});
await step('developer mode panel', async () => {
  await page.evaluate(() => document.querySelectorAll('.modal-back').forEach((x) => x.remove()));
  await page.keyboard.press('Control+Shift+KeyD'); await page.waitForSelector('.devpre', { timeout: 2000 });
  const txt = await page.locator('.devpre').textContent(); if (!txt.includes('"economy"')) throw new Error('dev panel shows no province economy');
  await shot('39e-dev-panel');
  await page.evaluate(() => document.querySelectorAll('.modal-back').forEach((x) => x.remove()));
});
// 1.2 faith: realm screen faith section, found-a-faith dialog, holy war entry in the context menu; seasonal map tints
await step('faith', async () => {
  await page.evaluate(() => { const a = window.imperium; a.me.piety = 60000; a.state.provinces[a.me.capital].buildings.temple = 10; a.openScreen('government'); });
  await page.waitForTimeout(200); await shot('39f-faith');
  await page.click('button:has-text("Found a new faith")'); await page.waitForSelector('input[placeholder="Name of the faith"]', { timeout: 2000 }); await shot('39g-found-faith');
  await page.evaluate(() => document.querySelectorAll('.modal-back').forEach((x) => x.remove()));
  await page.evaluate(() => window.imperium.closeScreen());
  for (const [d, n] of [[150, 'spring'], [240, 'summer'], [300, 'autumn'], [360, 'winter']]) { await page.evaluate((day) => { const a = window.imperium; a.state.day = day; a.setMapMode('religion'); a.map.dirty = true; }, d); await page.waitForTimeout(300); await shot('39h-season-' + n); }
});
// 1.3 nobles: houses screen, ledger, a baron province's side panel and the house-demand dialog
await step('nobles', async () => {
  await page.evaluate(() => { const a = window.imperium; a.me.res.gold = 20000; a.openScreen('nobles'); });
  await page.waitForTimeout(200); await shot('39i-nobles');
  await page.evaluate(() => window.imperium.openScreen('ledger')); await page.waitForTimeout(200); await shot('39j-ledger');
  await page.evaluate(() => { const a = window.imperium; a.closeScreen(); const p = a.state.provinces.find((x) => x.owner === a.me.id && x.baron); if (p) { a.sideTab.prov = 'work'; a.focusProvince(p.id); } });
  await page.waitForTimeout(200); await shot('39k-baron-province');
  const ok = await page.evaluate(() => { const a = window.imperium, s = a.state; const hh = Object.values(s.houses).find((x) => x.kingdomId === a.me.id); hh.demand = { kind: 'gold', gold: 500, until: s.day + 100 }; s.pending.push({ id: s.nextId++, type: 'house_demand', house: hh.id, day: s.day, text: `House ${hh.name} demands 500 gold.` }); a.showPending?.(); return true; });
  await page.waitForTimeout(300); await shot('39l-house-demand');
  await page.evaluate(() => document.querySelectorAll('.modal-back').forEach((x) => x.remove()));
});
// settlement scenes: capital (built up), a provincial town, an unclaimed province; plus a real double-click
await step('settlement', async () => {
  const close = () => page.evaluate(() => document.querySelectorAll('.modal-back').forEach((m) => m.remove()));
  await page.evaluate(() => { const a = window.imperium; a.closeScreen(); a.openSettlement(a.me.capital); }); await page.waitForSelector('.settle-cv'); await shot('37-settlement-capital'); await close();
  const other = await page.evaluate(() => { const a = window.imperium; const p = a.state.provinces.find((x) => x.owner === 0 && x.id !== a.me.capital); if (p) a.openSettlement(p.id); return p?.id; });
  if (other != null) { await page.waitForSelector('.settle-cv'); await shot('37b-settlement-town'); await close(); }
  const un = await page.evaluate(() => { const a = window.imperium; const p = a.state.provinces.find((x) => x.owner == null && !x.water && x.type === 'wild') || a.state.provinces.find((x) => x.owner == null && !x.water); if (p) a.openSettlement(p.id); return p?.id; });
  if (un != null) { await page.waitForSelector('.settle-cv'); await shot('37c-settlement-unclaimed'); await close(); }
  const forest = await page.evaluate(() => { const a = window.imperium; const p = a.state.provinces.find((x) => x.owner != null && x.owner !== 0 && ['hot', 'arctic', 'cold'].includes(x.climate)); if (p) a.openSettlement(p.id); return p?.id; });
  if (forest != null) { await page.waitForSelector('.settle-cv'); await shot('37d-settlement-foreign'); await close(); }
  await page.evaluate(() => { const a = window.imperium; a.focusProvince(a.me.capital); });
  await page.waitForTimeout(300); const box = await page.locator('.mapwrap canvas').first().boundingBox();
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2); await page.waitForTimeout(400);
  console.log('dblclick opened settlement:', await page.locator('.settle-cv').count()); await close();
});
// save & load round trip through IndexedDB
await step('save', async () => {
  const r = await page.evaluate(async () => { const st = await import('/src/ui/storage.js'); const a = window.imperium; await st.saveToSlot(a.state, 'test', 'Test'); const loaded = await st.loadSlot('test'); return { a: a.state.day, b: loaded.day, k: loaded.kingdoms.length }; });
  console.log('save/load:', JSON.stringify(r));
});
// confirm/prompt dialogs through real clicks (regression: OK used to resolve as Cancel)
await step('rename army via prompt', async () => {
  await page.evaluate(() => { const a = window.imperium; a.prefs.pauseOnEvents = false; a.state.pending.length = 0; document.querySelectorAll('.modal-back').forEach((m) => m.remove()); a.dialogOpen = false; });
  await page.evaluate(async () => {
    const a = window.imperium; let ar = Object.values(a.state.armies).find((x) => x.owner === 0);
    // the war earlier in this script can cost the player every army (1.4.6 AI fights harder): raise a small one for the test
    if (!ar) { const { createArmy } = await import('/src/military/armies.js'); ar = createArmy(a.state, a.me, a.me.capital, { spearman: 150 }); console.log('raised a test army'); }
    a.closeScreen(); a.selectedArmy = ar.id; a.refreshSide();
  });
  await page.click('.side button:has-text("Rename")'); await page.fill('.modal input', 'Test Host'); await page.click('.modal button:has-text("OK")');
  const nm = await page.evaluate(() => window.imperium.state.armies[window.imperium.selectedArmy]?.name);
  if (nm !== 'Test Host') throw new Error('rename did not apply: ' + nm);
});
await step('cancel leave', async () => {
  await page.click('.nav button >> nth=0'); await page.click('.modal button:has-text("Cancel")'); await page.waitForTimeout(200);
  if (!(await page.locator('.game').count())) throw new Error('Cancel left the game');
});
await step('leave to main menu', async () => {
  await page.click('.nav button >> nth=0'); await page.click('.modal button:has-text("Leave")');
  await page.waitForSelector('.menu .panel', { timeout: 3000 }); await shot('50-menu-continue');
});
await step('continue after leaving', async () => {
  await page.click('.menu .panel button >> nth=0'); await page.waitForSelector('.game', { timeout: 10000 });
  const d = await page.evaluate(() => window.imperium.state.day); console.log('continued at day', d);
});
// 1.4.2 language switch: Cyrillic then Latin, screenshots of the realm and research screens
await step('language switch', async () => {
  await page.evaluate(() => { const a = window.imperium; a.setSpeed(0); a.prefs.pauseOnEvents = false; a.state.pending.length = 0; a.state.pendingBattle = null; document.querySelectorAll('.modal-back').forEach((m) => m.remove()); a.dialogOpen = false; });
  await page.click('.nav .lang-btn'); await page.waitForTimeout(300);
  await page.evaluate(() => window.imperium.openScreen('realm')); await page.waitForTimeout(300); await shot('60-sr-cyrl-realm');
  await page.evaluate(() => window.imperium.openScreen('research')); await page.waitForTimeout(300); await shot('61-sr-cyrl-research');
  await page.click('.nav .lang-btn'); await page.waitForTimeout(300); await shot('62-sr-latn-research');
  await page.click('.nav .lang-btn'); await page.waitForTimeout(200);
});
console.log('ERRORS:', errors.length); for (const e of errors) console.log(' -', e);
await browser.close();
process.exit(errors.length ? 1 : 0);
