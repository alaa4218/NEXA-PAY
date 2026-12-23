// Take the three pictures shown by Android when someone installs the app (manifest "screenshots").  Usage:  node tools/make-screens.js
// Opens the demo in Chromium, with the libraries of tests/e2e (run "npm install" there first). Needs Playwright on the machine.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { startServer } = require('../tests/e2e/server');
const { makeDb, attachMocks } = require('../tests/e2e/mock-backend');

const ROOT = path.resolve(__dirname, '..'), PORT = Number(process.env.PORT) || 8790;
(async () => {
  fs.mkdirSync(path.join(ROOT, 'icons'), { recursive: true });
  const server = startServer(ROOT, PORT), browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-FR', colorScheme: 'light' });
  await attachMocks(ctx, makeDb('shop'));
  const page = await ctx.newPage();
  const shot = async name => { await page.waitForTimeout(1200); await page.screenshot({ path: path.join(ROOT, 'icons', `screen-${name}.jpg`), type: 'jpeg', quality: 82 }); console.log('wrote', `icons/screen-${name}.jpg`); };
  await page.goto(`http://localhost:${PORT}/index.html#demo`); await page.waitForSelector('.money');
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('nx_start_')) localStorage.removeItem(k); });
  await shot('home');
  await page.evaluate(() => { location.hash = '#new'; }); await page.waitForSelector('#d-amount'); await page.fill('#d-amount', '2500'); await page.click('[data-act="create"]'); await page.waitForSelector('.qr-box svg');
  await page.waitForTimeout(3500); // the "link created" message goes away
  await shot('qr');
  await page.evaluate(() => { location.hash = '#analysis'; }); await page.waitForSelector('#view h1');
  await shot('numbers');
  await browser.close(); server.close();
})().catch(e => { console.error(e); process.exit(1); });
