// Screenshots the unit card gallery: node tools/cards/shoot.mjs <out.png> [query]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pw = require(process.env.PLAYWRIGHT_PATH || '/opt/node22/lib/node_modules/playwright');
const [out, query = ''] = process.argv.slice(2);
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: Number(process.env.W || 1200), height: 700 }, deviceScaleFactor: 1 });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto(`http://localhost:8123/tools/cards/index.html${query}`);
await page.waitForSelector('body[data-ready]', { timeout: 10000 });
await page.waitForTimeout(300);
const box = await page.locator('#root').boundingBox();
await page.screenshot({ path: out, fullPage: true, clip: { x: 0, y: 0, width: Math.ceil(box.width + 32), height: Math.ceil(box.y + box.height + 16) } });
if (errs.length) console.log('errors:', errs.join('\n'));
await browser.close(); console.log('wrote', out);
