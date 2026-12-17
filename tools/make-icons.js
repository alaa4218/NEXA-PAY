// Redraw the PWA icons from the NexaPay mark (white N, sky-blue arrow on navy).  Usage:  node tools/make-icons.js
// Needs Playwright with Chromium on the machine (the same one the browser tests use).
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const MARK = '<path d="M15 34V15.4c0-1 1.2-1.5 1.9-.8L31 29" fill="none" stroke="#fff" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>'
  + '<path d="M33 34V14M27.6 19.4 33 14l5.4 5.4" fill="none" stroke="#6FD3FF" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round"/>';
const GRAD = '<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#13305F"/><stop offset="1" stop-color="#081430"/></linearGradient></defs>';
// "any": the rounded square on a transparent ground; "full": edge to edge (the system crops it), the mark smaller.
const svg = (size, kind) => {
  if (kind === 'any') return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48">${GRAD}<rect width="48" height="48" rx="14" fill="url(#g)"/>${MARK}</svg>`;
  const k = kind === 'maskable' ? 0.62 : 0.78; // maskable: keep the mark inside the 80 % safe circle
  const o = 24 - 24 * k;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48">${GRAD}<rect width="48" height="48" fill="url(#g)"/><g transform="translate(${o} ${o}) scale(${k})">${MARK}</g></svg>`;
};
const ICONS = [['icon-192.png', 192, 'any'], ['icon-512.png', 512, 'any'], ['icon-maskable-512.png', 512, 'maskable'], ['apple-touch-icon.png', 180, 'full']];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const [file, size, kind] of ICONS) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent">${svg(size, kind)}</body></html>`);
    await page.locator('svg').screenshot({ path: path.join(ROOT, file), omitBackground: true });
    console.log('wrote', file);
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
