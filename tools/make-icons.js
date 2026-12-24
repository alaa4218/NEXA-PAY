// Redraw the PWA icons from the NexaPay mark (an N whose second half is a check mark, on royal blue).  Usage:  node tools/make-icons.js
// Needs Playwright with Chromium on the machine (the same one the browser tests use).
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const MARK = '<path d="M15.21 15.91Q15.3 15.5 15.71 15.5L22.87 15.5Q23.22 15.5 23.35 15.82L25.44 20.84Q25.61 21.27 25.21 21.49L19.2 24.88L16.67 35.84Q16.58 36.24 16.16 36.24L11.18 36.24Q10.53 36.24 10.68 35.61Z" fill="#FFFFFF"/><path d="M31.33 12.16Q31.43 11.76 31.84 11.76L36.82 11.76Q37.47 11.76 37.32 12.39L31.93 35.84Q31.84 36.24 31.43 36.24L24.27 36.24Q23.92 36.24 23.79 35.92L19.98 26.75Q19.8 26.33 20.2 26.1L25.71 23.01Q26.22 22.72 26.44 23.26L27.95 26.88Z" fill="#6FD3FF"/>';
// "any": the rounded square on a transparent ground; "full": edge to edge (the system crops it), the mark smaller.
const svg = (size, kind) => {
  if (kind === 'any') return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48"><rect width="48" height="48" rx="13" fill="#1546C8"/>${MARK}</svg>`;
  const k = kind === 'maskable' ? 0.94 : 1.06; // maskable: keep the mark inside the 80 % safe circle
  const o = 24 - 24 * k;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48"><rect width="48" height="48" fill="#1546C8"/><g transform="translate(${o} ${o}) scale(${k})">${MARK}</g></svg>`;
};
// The three shortcuts of the home-screen icon (long press on Android): the app's own drawings, white on the same blue.
const PICS = {
  new: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z"/><path d="M14 14h2v2h-2zM18 14h2M14 18h2M18 18h2v2"/>',
  credits: '<path d="M6.5 3H18a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 18 21H6.5A2.5 2.5 0 0 1 4 18.5v-13A2.5 2.5 0 0 1 6.5 3zM8.5 3v18"/><path d="M12 8.5h4M12 12.5h4"/>',
  history: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
};
const shortcut = (size, pic) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48"><circle cx="24" cy="24" r="24" fill="#1546C8"/><g transform="translate(12 12)" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${PICS[pic]}</g></svg>`;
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
