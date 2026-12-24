// The presentation website (projet/) used like a visitor would: phone, tablet, computer, keyboard, reduced motion, in three languages.
//
// Run:   cd tests/e2e && node site.test.js            (all languages)      node site.test.js ar    (only one)
// Needs Playwright with Chromium, like journey.test.js. Exit code 1 when something fails.
const { chromium } = require('playwright');
const path = require('path');
const { startServer } = require('./server');

const ROOT = path.resolve(__dirname, '..', '..'), PORT = Number(process.env.PORT) || 8790, BASE = `http://localhost:${PORT}/`;
const SIZES = [[320, 640], [390, 844], [768, 1024], [1024, 768], [1440, 900]];
const only = process.argv.slice(2), LANGS = ['fr', 'en', 'ar'].filter(l => !only.length || only.includes(l));
let failed = 0;

async function run(browser, lang) {
  const out = [], url = BASE + 'projet/' + (lang === 'fr' ? '' : lang + '/');
  const check = async (label, fn) => { try { await fn(); out.push('PASS ' + label); } catch (e) { failed++; out.push('FAIL ' + label + ' — ' + e.message.split('\n')[0]); } };
  const must = (ok, why) => { if (!ok) throw new Error(why); };
  const open = async (w, h, more = {}, at = url) => {
    const { workers = 'block', ...rest } = more;
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 800, hasTouch: w < 800, serviceWorkers: workers, ...rest }), page = await ctx.newPage(), noise = [];
    ctx.setDefaultTimeout(6000);
    page.on('console', m => { if (/error|warning/.test(m.type())) noise.push(m.text()); }); page.on('pageerror', e => noise.push(e.message));
    page.on('requestfailed', q => { if (!/\.(mp4|vtt)$/.test(q.url())) noise.push('failed: ' + q.url()); });
    page.on('response', r => { if (r.status() >= 400) noise.push(r.status() + ' ' + r.url()); });
    page.on('request', q => { if (/^https?:/.test(q.url()) && !q.url().startsWith(BASE)) noise.push('outside request: ' + q.url()); });
    await page.goto(at); await page.evaluate(() => document.fonts.ready);
    return { ctx, page, noise, end: async () => { await ctx.close(); must(!noise.length, noise.join(' | ')); } };
  };

  for (const [w, h] of SIZES) await check(`${w} x ${h}: fits, nothing cut, targets big enough, readable`, async () => {
    const { page, end } = await open(w, h, { reducedMotion: 'reduce' });
    /* go through the whole page, so that every picture loads */
    await page.evaluate(async () => { document.documentElement.style.scrollBehavior = 'auto'; for (let y = 0; y < document.body.scrollHeight; y += innerHeight * 0.8) { scrollTo(0, y); await new Promise(r => setTimeout(r, 25)); } scrollTo(0, 0); });
    await page.waitForFunction(() => [...document.images].every(i => i.complete || !i.getClientRects().length), null, { timeout: 8000 });
    const r = await page.evaluate(() => {
      const bad = [], see = e => { const b = e.getBoundingClientRect(), c = getComputedStyle(e); return b.width > 1 && b.height > 1 && c.visibility !== 'hidden' && c.display !== 'none' && !e.closest('[hidden],[inert],[aria-hidden=true]'); };
      const name = e => `${e.tagName.toLowerCase()}.${String(e.className.baseVal ?? e.className).split(' ')[0]} "${(e.innerText || e.alt || '').trim().slice(0, 30)}"`;
      if (document.documentElement.scrollWidth > innerWidth) bad.push('page wider than the screen: ' + document.documentElement.scrollWidth);
      for (const i of document.images) if (i.getClientRects().length && !i.naturalWidth) bad.push('picture missing: ' + i.src);
      for (const e of document.querySelectorAll('main h1,main h2,main h3,main p,main a,main button,main li,main b,main strong,main span,main small,header a,footer a,footer p')) {
        if (!see(e) || !e.innerText?.trim() || e.closest('.scr')) continue;
        const b = e.getBoundingClientRect(); if (b.left < -1 || b.right > innerWidth + 1) bad.push('outside the screen: ' + name(e));
        if (e.scrollWidth > e.clientWidth + 2 && e.clientWidth && getComputedStyle(e).overflow !== 'visible') bad.push('cut text: ' + name(e));
      }
      /* targets: 44 px on a phone, except links inside a sentence */
      if (innerWidth < 800) for (const e of document.querySelectorAll('a,button,input,summary')) { if (!see(e) || e.closest('.skip,.ph') || (e.tagName === 'A' && e.closest('p,li'))) continue; const b = e.getBoundingClientRect(); if (e.type !== 'range' && b.height < 43.5) bad.push(`target ${Math.round(b.height)} px high: ${name(e)}`); }
      /* contrast of the text on a plain background */
      const rgb = c => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; }, over = (t, u) => ({ r: t.r * t.a + u.r * (1 - t.a), g: t.g * t.a + u.g * (1 - t.a), b: t.b * t.a + u.b * (1 - t.a), a: 1 });
      const lum = c => { const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
      for (const e of document.querySelectorAll('main *,header *,footer *')) {
        if (![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || !see(e) || e.closest('.scr,svg')) continue;
        const cs = getComputedStyle(e), layers = []; let bg = null, fade = 1;
        for (let p = e; p; p = p.parentElement) { const c = getComputedStyle(p); fade *= +c.opacity; if (bg) continue; const ends = c.backgroundImage.includes('gradient') ? (c.backgroundImage.match(/rgba?\([^)]+\)/g) || []).map(rgb).filter(x => x.a === 1) : []; if (ends.length) { bg = ends; continue; } const k = rgb(c.backgroundColor); if (k.a === 1) bg = [k]; else if (k.a > 0) layers.push(k); }
        for (const base of bg || [{ r: 255, g: 255, b: 255, a: 1 }]) { const u = layers.reduceRight((acc, l) => over(l, acc), base), t = rgb(cs.color); t.a *= fade; const x = lum(over(t, u)), y = lum(u), k = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05), big = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.6 && +cs.fontWeight >= 700); if (k < (big ? 3 : 4.5)) { bad.push(`contrast ${k.toFixed(2)}: ${name(e)}`); break; } }
      }
      return [...new Set(bad)];
    });
    await end(); must(!r.length, r.slice(0, 8).join(' | '));
  });

  await check('payment played with the keyboard: both phones say "paid", then start again', async () => {
    const { page, end } = await open(1280, 800);
    await page.locator('.c-btn').focus(); await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Enter');
    await page.waitForSelector('.play[data-state=paid]'); must(await page.locator('.c-done').getAttribute('aria-hidden') === 'false', 'receipt not announced');
    await page.waitForFunction(() => document.activeElement.classList.contains('again')); await page.keyboard.press('Enter');
    await page.waitForSelector('.play[data-state=idle]'); must(await page.locator('.c-btn').isEnabled(), 'cannot pay again'); await end();
  });
  await check('keyboard: "skip to content" comes first and its ring is visible', async () => {
    const { page, end } = await open(1280, 800);
    await page.keyboard.press('Tab'); must(await page.evaluate(() => document.activeElement.classList.contains('skip') && document.activeElement.getBoundingClientRect().top >= 0), 'skip link');
    for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); const r = await page.evaluate(() => { const e = document.activeElement, c = getComputedStyle(e); return e === document.body ? '' : (c.outlineStyle !== 'none' && parseFloat(c.outlineWidth) >= 2) || c.boxShadow !== 'none' ? '' : e.outerHTML.slice(0, 90); }); must(!r, 'no focus ring: ' + r); }
    await end();
  });
  await check('phone menu: opens, closes with Escape, leads to a section', async () => {
    const { page, end } = await open(390, 844);
    must(!(await page.locator('#nav').isVisible()), 'menu open at the start'); await page.locator('.burger').tap(); await page.waitForSelector('#nav.open', { state: 'visible' });
    await page.keyboard.press('Escape'); must(await page.evaluate(() => document.activeElement.classList.contains('burger') && !document.querySelector('#nav.open')), 'Escape');
    await page.locator('.burger').tap(); await page.locator('#nav a[href="#fees"]').tap(); await page.waitForFunction(() => { const t = document.querySelector('#fees').getBoundingClientRect().top; return t > -5 && t < 140; });
    must(!(await page.locator('#nav').isVisible()), 'menu still open'); await end();
  });
  await check('309 dots, sections that open, questions', async () => {
    const { page, end } = await open(1280, 800, { reducedMotion: 'reduce' });
    must(await page.locator('.dots i').count() === 309, 'dots'); for (const [cls, n] of [['a', 205], ['b', 28], ['c', 1]]) must(await page.locator(`.dots i.${cls}`).count() === n, `${n} dots`);
    await page.locator('.counts button').nth(3).click(); must(await page.locator('.field').getAttribute('data-n') === '0', 'count 0');
    const it = page.locator('.it button'); await it.nth(2).click(); must((await page.locator('.it button[aria-expanded=true]').count()) === 1 && await it.nth(2).getAttribute('aria-expanded') === 'true', 'one section open');
    for (const q of await page.locator('details').all()) { await q.locator('summary').click(); must(await q.locator('p').isVisible(), 'answer hidden'); } await end();
  });
  await check('fee calculator: exact amount, slider, nothing, letters', async () => {
    const { page, end } = await open(390, 844), n = async i => +(await page.locator(`[data-plan="${i}"] b`).innerText()).replace(/\D/g, '');
    must(await n(0) === 1215 && await n(1) === 2715, `start ${await n(0)} ${await n(1)}`);
    await page.fill('#vol', '5400'); must(await n(0) === 81 && await n(1) === 1581, '5400'); await page.fill('#vol', ''); must(await n(0) === 0 && await n(1) === 1500, 'empty');
    await page.fill('#vol', 'abc 200000 DA'); must(await n(0) === 3000, 'letters'); await page.locator('#rng').focus(); await page.keyboard.press('End'); must(await n(0) === 30000, 'end of the slider ' + await n(0)); await end();
  });
  await check('film: the file and the three subtitles load, the button starts it', async () => {
    const { page, end } = await open(1280, 800); await page.locator('.go').scrollIntoViewIfNeeded(); await page.locator('.go').click(); must(await page.locator('.screen.playing video[controls]').count() === 1, 'not started');
    const r = await page.evaluate(async () => { const v = document.querySelector('video'), get = async u => { const x = await fetch(u); return x.ok && (await x.blob()).size; }; const cues = []; for (const t of v.querySelectorAll('track')) { const s = await (await fetch(t.src)).text(); cues.push(s.startsWith('WEBVTT') ? (s.match(/-->/g) || []).length : 0); } return { film: await get(v.currentSrc || v.querySelector('source')?.src || v.src), cues }; });
    must(r.film > 1e6 && r.cues.length === 3 && r.cues.every(c => c > 10 && c === r.cues[0]), JSON.stringify(r)); await end();
  });
  await check('reduced motion: nothing plays alone, everything is visible', async () => {
    const { page, end } = await open(1280, 800, { reducedMotion: 'reduce' }); await page.waitForTimeout(300);
    must(await page.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && a.effect.getComputedTiming().duration > 60).length) === 0, 'something moves'); must(await page.locator('.play').getAttribute('data-state') === 'idle', 'payment played alone'); await end();
  });
  await check('language links keep the place on the page; address without the last "/"', async () => {
    const to = lang === 'ar' ? 'fr' : 'ar', { page, end } = await open(1280, 800, {}, url + '#fees'); await page.locator(`.langs a[hreflang=${to}]`).click(); await page.waitForURL(u => u.hash === '#fees' && (to === 'ar' ? u.pathname === '/projet/ar/' : u.pathname === '/projet/'));
    must(await page.evaluate(() => document.documentElement.dir) === (to === 'ar' ? 'rtl' : 'ltr'), 'direction'); await end();
    const b = await open(1280, 800, {}, url.slice(0, -1) + '#team'); await b.page.waitForURL(u => u.pathname.endsWith('/') && u.hash === '#team'); must(await b.page.evaluate(() => getComputedStyle(document.querySelector('.btn')).borderRadius !== '0px'), 'no styles');
    b.noise.length = 0; await b.end(); // the first, badly addressed files may be reported before the address is corrected
  });
  if (lang === 'fr') await check('the app installed on the phone leaves the website alone', async () => {
    const { page, ctx, end } = await open(390, 844, { workers: 'allow' }, BASE + 'projet/');
    await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; }); await page.waitForTimeout(800); await page.goto(BASE + 'projet/en/'); await page.waitForTimeout(500);
    const kept = await page.evaluate(async () => { const k = []; for (const n of await caches.keys()) for (const q of await (await caches.open(n)).keys()) k.push(new URL(q.url).pathname); return k; });
    must(kept.includes('/index.html') && !kept.some(p => p.startsWith('/projet')), 'kept: ' + kept.filter(p => p.startsWith('/projet')).join(', '));
    await ctx.setOffline(true); must(!(await page.goto(BASE + 'projet/').then(() => true, () => false)), 'the app opened in place of the website'); await ctx.close(); void end;
  });
  return [`\n=== site / ${lang} ===`, ...out].join('\n');
}

(async () => {
  const server = startServer(ROOT, PORT), browser = await chromium.launch();
  await Promise.all(LANGS.map(async l => console.log(await run(browser, l))));
  await browser.close(); server.close(); console.log('\nTOTAL problems:', failed); process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
