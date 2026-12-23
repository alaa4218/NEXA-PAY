// Redraw the PWA icons from the NexaPay mark "Facettes" (an N cut like a gem, on royal blue to navy).  Usage:  node tools/make-icons.js
// Needs Playwright with Chromium on the machine (the same one the browser tests use).
const fs = require('fs');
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
// The three shortcuts of the home-screen icon (long press on Android): the app's own drawings, white on the same blue.
const PICS = {
  new: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z"/><path d="M14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2"/>',
  credits: '<path d="M6.5 3H18a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 18 21H6.5A2.5 2.5 0 0 1 4 18.5v-13A2.5 2.5 0 0 1 6.5 3zM8.5 3v18"/><path d="M12 8.5h4M12 12.5h4"/>',
  history: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
};
const shortcut = (size, pic) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48">${GRAD}<circle cx="24" cy="24" r="24" fill="url(#g)"/><g transform="translate(12 12)" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${PICS[pic]}</g></svg>`;
const ICONS = [['icon-192.png', 192, 'any'], ['icon-512.png', 512, 'any'], ['icon-maskable-512.png', 512, 'maskable'], ['apple-touch-icon.png', 180, 'full'],
  ['icons/shortcut-new.png', 96, 'new'], ['icons/shortcut-credits.png', 96, 'credits'], ['icons/shortcut-history.png', 96, 'history']];

(async () => {
  fs.mkdirSync(path.join(ROOT, 'icons'), { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const [file, size, kind] of ICONS) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent">${PICS[kind] ? shortcut(size, kind) : svg(size, kind)}</body></html>`);
    await page.locator('svg').screenshot({ path: path.join(ROOT, file), omitBackground: true });
    console.log('wrote', file);
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
