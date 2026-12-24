/* NexaPay service worker: the app can be installed, opens quickly on a slow network, and its demo works without internet.
   Never touches Supabase traffic (data always comes live from the server). */
const VERSION = 'nexapay-v8-3';
const SHELL = ['./index.html', './pay.html', './insights.js', './demo.js', './receipt.js', './lang-ar.js', './manifest.webmanifest', './icon-192.png',
  './fonts/readex-pro-latin-full.woff2', './fonts/readex-pro-arabic-full.woff2'];
const LIBS = ['https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js', 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js'];
const SITE = new URL('./projet', location).pathname; // the presentation website sits next to the app: it opens like any website and is never kept on the phone
const WAIT = 4000; // when the network has not answered after this long, the kept copy opens
let slowUntil = 0; // after one silent file, the next ones do not wait: the app would open 4 seconds at a time

const store = () => caches.open(VERSION);
/* The two pinned libraries never change: kept once, then never asked again. Asked in "cors" mode, otherwise the browser hides the answer and it cannot be kept. */
async function lib(url) {
  const c = await store(), hit = await c.match(url);
  if (hit) return hit;
  const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (res.ok) await c.put(url, res.clone());
  return res;
}

self.addEventListener('install', e => {
  e.waitUntil(store().then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => Promise.all(LIBS.map(u => lib(u).catch(() => { /* kept at the next opening */ }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (LIBS.includes(url.href)) { e.respondWith(lib(url.href)); return; }
  if (url.origin !== location.origin) return;            // Supabase and anything else: untouched
  if (url.pathname.endsWith('/admin.html')) return;       // team console: never cached on a device
  if (url.pathname === SITE || url.pathname.startsWith(SITE + '/')) return;
  // App files: the live one first, the kept copy when there is no network or when it is too slow.
  // Kept without what follows "?": on the customer page, that part is the secret code of an order.
  const key = url.origin + url.pathname.replace(/\/$/, '/index.html'), live = fetch(req);
  e.waitUntil(live.then(res => { slowUntil = 0; if (!res.ok) return null; const copy = res.clone(); return store().then(c => c.put(key, copy)); }).catch(() => { /* offline */ }));
  const kept = () => store().then(c => c.match(key)).then(hit => hit || (req.mode === 'navigate' ? caches.match('./index.html') : null));
  const late = new Promise(ok => setTimeout(ok, Date.now() < slowUntil ? 0 : WAIT)).then(kept).then(hit => { if (!hit) return live; slowUntil = Date.now() + 30000; return hit; });
  e.respondWith(Promise.race([live, late]).catch(() => kept().then(hit => hit || Response.error())));
});
