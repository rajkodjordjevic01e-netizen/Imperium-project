// Browser test for the 1.1 battle prompt and tactical view (field battle and castle assault).
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import { mkdirSync } from 'fs';
const BASE = process.argv[2] || 'http://localhost:8123';
const OUT = new URL('./shots/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await b.newPage({ viewport: { width: 1600, height: 900 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const shot = async (n) => { await page.waitForTimeout(300); await page.screenshot({ path: OUT + n + '.png' }); console.log('shot', n); };
await page.goto(BASE); await page.waitForSelector('.menu .panel');
await page.click('text=New Campaign'); await page.waitForSelector('.setup');
await page.click('text=Begin the Campaign'); await page.waitForSelector('.game', { timeout: 20000 });
await page.evaluate(() => document.querySelectorAll('.modal-back').forEach((m) => m.remove()));
for (const kind of ['field', 'siege']) {
  const info = await page.evaluate(async (kind) => {
    const A = await import('/src/military/armies.js');
    const app = window.imperium, s = app.state; app.dialogOpen = false;
    const me = s.kingdoms[0];
    const foe = s.kingdoms.find((k) => k.id !== 0 && k.alive);
    if (kind === 'field') {
      const p = s.provinces.find((q) => q.river && q.owner === 0) || s.provinces[me.capital];
      const mine = A.createArmy(s, me, p.id, { spearman: 1200, archer: 600, swordsman: 300, light_cavalry: 240 });
      const gen = Object.values(s.chars).find((c) => c.alive && c.kingdomId === 0 && c.id !== me.rulerId); if (gen) A.assignGeneral(s, mine, gen.id);
      const theirs = A.createArmy(s, foe, p.id, { spearman: 1500, archer: 450, knight: 160 });
      s.pendingBattle = { pid: p.id, att: [theirs.id], def: [mine.id], kind: 'field', day: s.day };
      return { place: p.name };
    }
    const p = s.provinces[foe.capital]; p.buildings.fortress = 6; p.wallHp = 9999;
    const army = A.createArmy(s, me, p.id, { swordsman: 2400, archer: 900, catapult: 6, ram: 3 });
    p.garrison = { spearman: 700, archer: 400 };
    s.pendingBattle = { pid: p.id, att: [army.id], def: [], kind: 'siege', defOwner: foe.id, day: s.day };
    return { place: p.name };
  }, kind);
  console.log(kind, info);
  await page.evaluate(() => window.imperium.showBattlePrompt());
  await page.waitForSelector('.battle-prompt'); await shot(`60-${kind}-prompt`);
  await page.click('text=Fight it yourself');
  await page.waitForSelector('.battle-canvas'); await page.waitForTimeout(600); await shot(`61-${kind}-deploy`);
  await page.click('text=Begin the battle');
  await page.click('.battle-top button:has-text("4×")');
  // give an order: all units attack-move to the enemy centre
  const c = await page.locator('.battle-canvas').boundingBox();
  await page.keyboard.press('Control+a');
  await page.mouse.click(c.x + c.width / 2, c.y + c.height * 0.3, { button: 'right' });
  await page.waitForTimeout(4000); await shot(`62a-${kind}-clash`);
  await page.waitForTimeout(5000); await shot(`62-${kind}-fight`);
  await page.click('.battle-top button:has-text("Auto-finish")');
  await page.waitForSelector('.battle-end'); await shot(`63-${kind}-end`);
  await page.click('text=Return to the campaign');
  await page.waitForTimeout(600); await shot(`64-${kind}-report`);
  const hasPr = await page.evaluate(() => { const a = window.imperium; if (!a.state.pendingPrisoners) return false; a.dialogOpen = false; document.querySelectorAll('.modal-back').forEach((m) => m.remove()); a.showPrisoners(); return true; });
  if (hasPr) { await page.waitForSelector('text=Prisoners of war'); await shot(`64b-${kind}-prisoners`); await page.click(".battle-prompt button:has-text(\"Recruit\")"); await page.click('text=Decide'); await page.waitForTimeout(300); }
  const left = await page.evaluate(() => ({ pending: !!window.imperium.state.pendingBattle, prisoners: !!window.imperium.state.pendingPrisoners, reports: window.imperium.state.reports.length }));
  console.log(kind, 'after', JSON.stringify(left));
  await page.evaluate(() => { const a = window.imperium; a.closeScreen?.(); document.querySelectorAll('.modal-back').forEach((m) => m.remove()); a.dialogOpen = false; });
}
// naval battle (manual, with wind)
await page.evaluate(async () => {
  const F = await import('/src/naval/fleets.js'); const W = await import('/src/diplomacy/wars.js');
  const app = window.imperium, s = app.state; app.dialogOpen = false;
  const foe = s.kingdoms.find((k) => k.id !== 0 && k.alive);
  if (!W.isAtWar(s, 0, foe.id)) W.declareWar(s, 0, foe.id, 'conquest');
  const p = s.provinces.find((q) => q.coastal && q.seaWater === 'coast') || s.provinces.find((q) => q.coastal);
  const mine = F.createFleet(s, s.kingdoms[0], p.id, { medium: 3, light: 4 }), theirs = F.createFleet(s, foe, p.id, { heavy: 1, medium: 2, light: 3 });
  s.pendingNaval = { pid: p.id, att: [theirs.id], def: [mine.id], day: s.day };
  app.showNavalPrompt();
});
await page.waitForSelector('.battle-prompt'); await shot('66-naval-prompt');
await page.click('text=Fight it yourself'); await page.waitForSelector('.battle-canvas'); await page.waitForTimeout(500);
await page.click('.battle-top button:has-text("4×")');
{ const c = await page.locator('.battle-canvas').boundingBox();
  await page.mouse.move(c.x + 20, c.y + 20); await page.mouse.down(); await page.mouse.move(c.x + c.width * 0.4, c.y + c.height - 20); await page.mouse.up();
  await page.mouse.click(c.x + c.width * 0.6, c.y + c.height * 0.45, { button: 'right' }); }
await page.waitForTimeout(6000); await shot('67-naval-fight');
await page.click('.battle-top button:has-text("Auto-finish")'); await page.waitForTimeout(500); await shot('68-naval-end');
await page.mouse.click(800, 450); await page.waitForTimeout(600); await shot('69-naval-report');
console.log('naval after', JSON.stringify(await page.evaluate(() => ({ pending: !!window.imperium.state.pendingNaval, report: window.imperium.state.reports.filter((r) => r.kind === 'naval').length }))));
await page.evaluate(() => { const a = window.imperium; a.closeScreen?.(); document.querySelectorAll('.modal-back').forEach((m) => m.remove()); a.dialogOpen = false; });
// auto-resolve path
await page.evaluate(async () => {
  const A = await import('/src/military/armies.js');
  const s = window.imperium.state; const me = s.kingdoms[0], foe = s.kingdoms.find((k) => k.id !== 0 && k.alive);
  const p = s.provinces[me.capital]; const mine = A.createArmy(s, me, p.id, { spearman: 800 }); const theirs = A.createArmy(s, foe, p.id, { spearman: 900 });
  s.pendingBattle = { pid: p.id, att: [theirs.id], def: [mine.id], kind: 'field', day: s.day };
  window.imperium.showBattlePrompt();
});
await page.click('text=Auto-resolve'); await page.waitForTimeout(500); await shot('65-auto-report');
console.log('ERRORS:', errors.length, errors.slice(0, 5).join(' | '));
await b.close();
