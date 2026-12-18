// Redraw the PWA icons from the NexaPay mark "Facettes" (an N cut like a gem, on royal blue to navy).  Usage:  node tools/make-icons.js
// Needs Playwright with Chromium on the machine (the same one the browser tests use).
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const MARK = '<path d="M12.5 12h7v24h-7z" fill="#6FD3FF"/><path d="M28.5 12h7v24h-7z" fill="#2B5FE8"/><path d="M12.5 12h7l16 24h-7z" fill="#FFFFFF"/><path d="M28.5 36l7-10.5V36z" fill="#1546C8"/>';
const GRAD = '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1F55D6"/><stop offset="1" stop-color="#0A1838"/></linearGradient></defs>';
// "any": the rounded square on a transparent ground; "full": edge to edge (the system crops it), the mark smaller.
const svg = (size, kind) => {
  if (kind === 'any') return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48">${GRAD}<rect width="48" height="48" rx="13" fill="url(#g)"/>${MARK}</svg>`;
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
