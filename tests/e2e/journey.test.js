// Full merchant + customer journey on a 390x844 phone, against the in-memory backend in mock-backend.js.
//
// Run:   cd tests/e2e && npm install && node journey.test.js            (all scenarios)
//        node journey.test.js shop:fr new:fr                             (only some)
//        JOBS=3 node journey.test.js                                     (three scenarios at a time)
// Needs Playwright with Chromium on the machine (not listed in package.json): npm i -g playwright && npx playwright install chromium
// Prints PASS/FAIL lines, then "TOTAL problems: N" (failed checks + browser errors/warnings); exit code 1 when N > 0.
// Screenshots: tests/e2e/shots/
const { chromium } = require('playwright');
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const { startServer } = require('./server');
const { makeDb, attachMocks } = require('./mock-backend');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = path.join(__dirname, 'shots');
const PORT = Number(process.env.PORT) || 8766;
const SCENARIOS = ['shop:fr', 'shop:en', 'look:fr', 'look:en', 'numbers:fr', 'numbers:en', 'credit:fr', 'credit:en', 'comfort:fr', 'new:fr', 'services:en', 'admin:fr', 'admin:en', 'demo:fr', 'offline:fr', 'arabic:ar'].map(x => { const [scenario, lang] = x.split(':'); return { scenario, lang }; });

async function run({ scenario, lang }) {
  const db = makeDb(['admin', 'look', 'numbers', 'credit', 'comfort', 'arabic'].includes(scenario) ? 'shop' : scenario);
  const browser = await chromium.launch();
  const noVibrate = scenario === 'shop' && lang === 'en';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: { fr: 'fr-FR', en: 'en-GB', ar: 'ar-DZ' }[lang],
    reducedMotion: noVibrate ? 'reduce' : 'no-preference' });
  await ctx.addInitScript(noVibrate
    ? () => { delete Navigator.prototype.vibrate; }
    : () => { Object.defineProperty(Navigator.prototype, 'vibrate', { configurable: true, value: () => { window.__vibrated = true; return true; } }); });
  await ctx.addInitScript(() => {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) { const make = AC.prototype.createOscillator; AC.prototype.createOscillator = function () { window.__osc = (window.__osc || 0) + 1; return make.call(this); }; }
  });
  ctx.setDefaultTimeout(10000);
  const errors = [];
  const watch = (page, name) => {
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${name} ${m.type()}] ${m.text()}`); });
    page.on('pageerror', e => errors.push(`[${name} pageerror] ${e.message} ${(e.stack || '').split('\n').slice(1, 4).map(x => x.trim()).join(' < ')}`));
  };
  const { pushRealtime, realtimeJoins, resetJoins, hub } = await attachMocks(ctx, db);

  const page = await ctx.newPage(); watch(page, 'app');
  const shots = [];
  const shot = async name => { const f = path.join(OUT, `${lang}-${scenario}-${String(shots.length + 1).padStart(2, '0')}-${name}.png`); await page.screenshot({ path: f }); shots.push(f); };
  const ok = [];
  const check = async (label, fn) => { try { await fn(); ok.push('PASS ' + label); } catch (e) { ok.push('FAIL ' + label + ' — ' + e.message.split('\n')[0]); } };
  const expectText = async (sel, re, p = page) => { const t = await p.locator(sel).first().innerText({ timeout: 4000 }); if (!re.test(t)) throw new Error(`${sel} = ${JSON.stringify(t.slice(0, 160))}`); };
  const go = async (sel, hash) => { await page.click(sel); await page.waitForFunction(h => location.hash === h, hash); await page.waitForTimeout(80); };
  const lowContrast = async (p = page, sel = '#app *, .modal *') => p.evaluate(sel => {
    const rgba = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
    const over = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
    const lum = c => { const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const bgOf = el => {
      const layers = [];
      for (let e = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.backgroundImage !== 'none') return null; // a gradient or a picture: not measured here
        const c = rgba(cs.backgroundColor);
        if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; }
      }
      let bg = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg);
      return bg;
    };
    const out = [];
    for (const el of document.querySelectorAll(sel)) {
      if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      const fg = rgba(cs.color), bg = bgOf(el); if (!fg || !bg) continue;
      const k = ratio(over(fg, bg), bg);
      if (k < 3) out.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 24)} "${el.textContent.trim().slice(0, 24)}" ${k.toFixed(2)}`);
    }
    return out.slice(0, 8);
  }, sel);
  const osc = async (p = page) => p.evaluate(() => window.__osc || 0);
  const digitsAre = async (sel, d, timeout = 3000) => page.waitForFunction(([s, x]) => { const e = document.querySelector(s); return !!e && e.textContent.replace(/\D/g, '') === x; }, [sel, d], { timeout })
    .catch(async () => { throw new Error(sel + ' = ' + JSON.stringify(await page.evaluate(s => (document.querySelector(s) || {}).textContent, sel))); });
  const amountIs = async re => { const v = await page.inputValue('#d-amount'); if (!re.test(v)) throw new Error('amount ' + JSON.stringify(v)); };
  // an empty screen: a drawing, a title, one sentence, and a button (with its icon) saying what to do
  const drawnEmpty = async () => {
    const r = await page.evaluate(() => {
      const e = document.querySelector('#view .empty');
      if (!e) return 'no .empty';
      return { illu: !!e.querySelector('svg.illu'), h2: e.querySelectorAll('h2').length, p: e.querySelectorAll('p').length, btn: !!e.querySelector('.btn svg') };
    });
    if (typeof r === 'string' || !r.illu || r.h2 !== 1 || r.p !== 1 || !r.btn) throw new Error(JSON.stringify(r));
  };
  // how many times the merchant app drew its screen while something happened (exact calls, whatever the speed of this machine)
  const redraws = async fn => {
    const c = await ctx.newCDPSession(page); await c.send('Profiler.enable'); await c.send('Profiler.startPreciseCoverage', { callCount: true, detailed: false });
    await fn(); const { result } = await c.send('Profiler.takePreciseCoverage'); await c.detach();
    return result.flatMap(s => s.functions).filter(f => f.functionName === 'render').reduce((n, f) => n + f.ranges[0].count, 0);
  };
  // text wider than its own box: it would run into its neighbour
  const spills = (p = page, sel = '#app *, .modal *') => p.evaluate(sel => [...document.querySelectorAll(sel)].filter(e => !e.closest('svg, .sr, .tbl, .wm') && e.getClientRects().length && getComputedStyle(e).display !== 'inline' && getComputedStyle(e).overflowX === 'visible').flatMap(e => {
    const b = e.getBoundingClientRect(), r = document.createRange();
    return [...e.childNodes].filter(n => n.nodeType === 3 && n.data.trim()).filter(n => { r.selectNodeContents(n); const x = r.getBoundingClientRect(); return x.width && (x.right > b.right + 1.5 || x.left < b.left - 1.5); }).map(n => 'text out of its box: ' + n.data.trim().slice(0, 30));
  }).slice(0, 5), sel);
  const noOverflow = async () => {
    const out = await spills(); if (out.length) throw new Error(out.join(' | '));
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    if (w > 390) {
      const who = await page.evaluate(() => [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > 391 && ![...e.children].some(c => c.getBoundingClientRect().right > 391)).slice(0, 6)
        .map(e => e.tagName + '.' + e.className + ' "' + (e.innerText || '').slice(0, 40) + '" ' + Math.round(e.getBoundingClientRect().right)).join(' | '));
      throw new Error('horizontal overflow ' + w + ' — ' + who);
    }
  };
  const hiddenScroll = async () => {
    // chip rows (.chips, .pchips) are allowed to scroll sideways: they show a fade at their end
    const s = await page.evaluate(() => [...document.querySelectorAll('#view *')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' && !e.closest('.chart, .tbl, .chips, .pchips'))
      .map(e => e.className + ' ' + (e.innerText || '').slice(0, 30)));
    if (s.length) throw new Error('content cut/scrolls sideways: ' + s.join(' | '));
  };
  const smallTargets = async () => page.evaluate(() => [...document.querySelectorAll('#app button, #app a, .modal button, .modal a')]
    .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 43.5 || r.width < 43.5) && !e.closest('.tbl, .chart, .tt, details summary, .kv, .foot-note, p'); }) // 43.5: a 44 px button placed between two pixels measures 43.99
    .map(e => (e.className || e.tagName) + ':' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height) + ' ' + (e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 30)));
  const iconless = async () => page.evaluate(() => [...document.querySelectorAll('#view button.btn, #view a.btn, .modal button.btn, #view .getpaid, #tabs a, #more-btn, #notif-btn')]
    .filter(e => e.getBoundingClientRect().height > 0 && !e.querySelector('svg') && !e.querySelector('.spinner')).map(e => e.innerText.trim().slice(0, 40)));

  // the team console (admin.html) on the fictional platform of mock-team.js: a phone in French, a computer in English
  const adminBody = async () => {
    const FR = lang === 'fr', URL0 = `http://localhost:${PORT}/admin.html`, only = s => String(s).replace(/\D/g, '');
    const same = (what, got, want) => { if (String(got) !== String(want)) throw new Error(`${what}: ${JSON.stringify(got)} instead of ${JSON.stringify(want)}`); };
    const ready = (p = page) => p.waitForFunction(() => document.querySelector('#main h1') && !document.querySelector('#main .skel, #main[aria-busy]'), null, { timeout: 6000 });
    const nav = async (k, p = page) => { await p.click(`[data-nav="${k}"]`); await p.waitForFunction(h => location.hash === '#/' + h, k); await ready(p); };
    const open = async h => { await page.evaluate(x => { location.hash = x; }, h); await page.waitForFunction(x => location.hash === x, h); await page.waitForTimeout(30); await ready(); };
    const txt = async sel => (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim();
    const num = async sel => only(await txt(sel));
    const signIn = async (code = 'demo1234') => { await page.fill('#em', 'equipe@nexapay.test'); await page.fill('#pw', code); await page.click('#f-login button[type=submit]'); };
    const quiet = async (status, fn) => { const n = errors.length; await fn(); await page.waitForTimeout(60); errors.splice(n).filter(e => !new RegExp('status of ' + status).test(e)).forEach(e => errors.push(e)); }; // this refusal is expected here, and only here
    const save = async () => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('[data-act="csv"]')]); return { name: d.suggestedFilename(), raw: fs.readFileSync(await d.path(), 'utf8') }; };
    const cells = (raw, sep) => { const out = [[]]; let s = '', q = false; for (let i = 1; i < raw.length; i++) { const c = raw[i]; if (q) { if (c === '"' && raw[i + 1] === '"') { s += c; i++; } else if (c === '"') q = false; else s += c; } else if (c === '"') q = true; else if (c === sep) { out[out.length - 1].push(s); s = ''; } else if (c === '\n') { out[out.length - 1].push(s); s = ''; out.push([]); } else if (c !== '\r') s += c; } return out.slice(0, -1); };
    // what a small or a large screen must never do: scroll sideways, cut a figure, use inline styles (the security rule drops them), or show a tiny button
    const fits = async what => {
      const bad = await page.evaluate(w => { // the width asked for: a phone whose page is too wide reports a wider window instead
        const out = [], seen = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
        if (document.documentElement.scrollWidth > w) out.push('sideways ' + document.documentElement.scrollWidth + ' > ' + w);
        document.querySelectorAll('.kpi .val, .facts dd, .sums dd, .ch-v, .hb-t .vl, .li-e b, .o-amt, .seg button').forEach(e => { const box = e.closest('.modal, .slab, .card, .list, .seg') || document.body, r = e.getBoundingClientRect(), c = box.getBoundingClientRect(); if (seen(e) && (r.right > c.right - 2 || r.left < c.left + 2 || e.scrollWidth > e.clientWidth + 1)) out.push('cut: ' + e.className + ' ' + e.textContent.trim().slice(0, 24)); });
        document.querySelectorAll('.tw').forEach(e => { if (e.scrollWidth > e.clientWidth + 1) out.push('table cut ' + e.scrollWidth + ' > ' + e.clientWidth); });
        if (w < 960) document.querySelectorAll('#app button, #app a, #app select, .modal button').forEach(e => { const r = e.getBoundingClientRect(); if (seen(e) && (r.height < 43.5 || r.width < 43.5) && !e.closest('dd, .li-m')) out.push('small: ' + (e.className || e.tagName) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); });
        const st = [...document.querySelectorAll('#app [style], .ov [style]')].filter(e => e.getAttribute('style')).length; // a screenshot leaves an empty one on the fields
        if (st) out.push(st + ' inline styles');
        return out;
      }, page.viewportSize().width);
      if (bad.length) throw new Error(what + ': ' + [...new Set(bad)].slice(0, 5).join(' | '));
    };
    const everyScreen = async fn => { for (const [k, h] of [['overview', '#/overview'], ['merchants', '#/merchants'], ['merchant', '#/merchant/' + T.merchants[0].id], ['orders', '#/orders'], ['log', '#/audit']]) { await open(h); await fn(k); } };

    if (!FR) await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(URL0);
    await page.waitForSelector('#em', { timeout: 6000 });
    if (!FR) await check('console: changing language on the sign-in page keeps what was typed', async () => {
      await page.fill('#em', 'equipe@nexapay.test'); await page.click('[data-act="lang"][data-v="en"]'); await page.waitForFunction(() => /Email/.test(document.querySelector('form label').textContent), null, { timeout: 3000 });
      same('e-mail', await page.inputValue('#em'), 'equipe@nexapay.test'); await page.fill('#em', '');
    });
    await check('console: e-mail + access code form, code can be shown', async () => {
      same('labels', JSON.stringify(await page.$$eval('form label', l => l.map(x => x.textContent.trim()))), JSON.stringify(FR ? ['E-mail', 'Code d’accès'] : ['Email', 'Access code']));
      await page.click('[data-act="pw"]'); same('shown', await page.getAttribute('#pw', 'type'), 'text');
      await page.click('[data-act="pw"]'); same('hidden', await page.getAttribute('#pw', 'type'), 'password');
    });
    await check('console: wrong code refused in plain words', () => quiet(400, async () => { await signIn('mauvais-code'); await page.waitForSelector('#login-err:not([hidden])', { timeout: 4000 }); }));
    await shot('login');
    await check('console: code pasted with spaces works, no authenticator step', async () => { await signIn(' demo1234 '); await page.waitForSelector('.kpi', { timeout: 6000 }); await ready(); if (await page.locator('#code').count()) throw new Error('second step shown'); });
    const T = db.team, paid = T.orders.filter(o => o.status === 'paid'), sum = l => l.reduce((n, o) => n + o.amount, 0), late = T.orders.filter(o => o.kind === 'invoice' && o.status === 'pending' && Date.parse(o.due_at) < Date.now());
    const day = ms => new Date(ms + 36e5).toISOString().slice(0, 10), monday = Date.parse(day(Date.now()) + 'T00:00:00Z') - ((new Date(Date.now() + 36e5).getUTCDay() + 6) % 7) * 864e5 - 36e5;
    const inWeek = back => sum(paid.filter(o => { const at = Date.parse(o.resolved_at), w = monday - back * 7 * 864e5; return at >= w && at < w + 7 * 864e5; }));
    const kpi = i => `.kpi:nth-child(${i}) .val`;

    await check('console: overview figures are the data’s', async () => {
      same('this week', await num('#cv-paid'), inWeek(0)); same('last week', await num('.facts > div:nth-child(1) dd'), inWeek(1)); same('total', await num('.facts > div:nth-child(2) dd'), sum(paid));
      same('merchants', await num(kpi(1)), 14); same('requests', await num(kpi(2)), T.orders.length); same('waiting', await num(kpi(3)), sum(T.orders.filter(o => o.status === 'pending')));
      const closed = T.orders.filter(o => o.status !== 'pending').length; same('success rate', await num(kpi(4)), Math.round(paid.length / closed * 100));
    });
    await shot('overview');
    await check('console: touching a week shows that week', async () => {
      const bar = page.locator('[data-c="paid"][data-i="9"] .hit');
      if (FR) await bar.tap(); else await bar.hover();
      same('amount', await num('#cv-paid'), inWeek(2)); if (!/semaine du|week of/i.test(await txt('#cl-paid'))) throw new Error(await txt('#cl-paid'));
      if (!FR) { await page.mouse.move(5, 500); same('back to this week', await num('#cv-paid'), inWeek(0)); }
    });
    await check('console: numbers in place of the chart, card keeps its height', async () => {
      const h = () => page.evaluate(() => Math.round(document.querySelector('.slab').getBoundingClientRect().height)), a = await h();
      await page.click('.slab summary'); same('weeks', await page.locator('.slab tbody tr').count(), 12); if (await page.locator('.slab .cols').isVisible()) throw new Error('chart still there');
      if (Math.abs(await h() - a) > 24) throw new Error(`${a} → ${await h()}`); await page.click('.slab summary');
    });
    await check('console: from sign-up to first payment', async () => {
      const has = l => new Set(l.map(x => x.merchant_id)).size, want = [14, has(T.products), has(T.orders), has(paid), has(T.orders.filter(o => Date.parse(o.created_at) > Date.now() - 30 * 864e5))];
      const got = await page.evaluate(() => [...document.querySelectorAll('.g > .w7')].pop().querySelectorAll('.vl').length && [...[...document.querySelectorAll('.g > .w7')].pop().querySelectorAll('.vl')].map(e => parseInt(e.textContent, 10)));
      same('steps', got, want);
    });
    await check('console: « À suivre » opens the late invoices', async () => {
      await page.click('[data-act="see-orders"][data-status="late"]'); await page.waitForFunction(() => location.hash === '#/orders'); await ready();
      same('late', await num('#o-n'), late.length); same('all late', await page.evaluate(() => [...document.querySelectorAll('.li-e small, .tw .b')].filter(e => !/En retard|Late/.test(e.textContent)).length), 0);
      await open('#/overview'); await page.click('[data-act="see-shops"][data-show="never"]'); await page.waitForFunction(() => location.hash === '#/merchants'); await ready(); await page.waitForSelector('#m-res .li, #m-res tbody tr');
      same('never paid', await page.locator('#m-res .li, #m-res tbody tr').count(), 4);
    });

    // ---- merchants
    await check('console: merchants, search without accents, sort, filters', async () => {
      await page.click('[data-act="m-show"][data-v="all"]'); const rows = page.locator('#m-res .li, #m-res tbody tr'); same('all', await rows.count(), 14);
      const calls = T.audit.length; await page.fill('#mq', 'epicerie'); same('found', await rows.count(), 1); if (!/Épicerie Amel/.test(await rows.first().innerText())) throw new Error('wrong shop');
      await page.fill('#mq', 'zzz'); await page.click('[data-act="m-reset"]'); same('after reset', await rows.count(), 14);
      if (FR) await page.selectOption('#m-sort', 'paid'); else await page.click('[data-act="m-sort"][data-v="paid"]');
      const best = T.merchants.map(m => [m.name, sum(paid.filter(o => o.merchant_id === m.id))]).sort((a, b) => b[1] - a[1])[0]; if (!(await rows.first().innerText()).includes(best[0])) throw new Error('first is not ' + best[0]);
      same('no call for any of this', T.audit.length, calls);
    });
    await check('console: hostile names are only text', async () => { same('pictures', await page.locator('#main img').count(), 0); if (!/=HYPERLINK\("http:\/\/x"\)|=HYPERLINK/.test(await page.locator('#m-res').innerText())) throw new Error('name missing'); });
    await shot('merchants');
    await check('console: merchants exported for Excel, no formula can run', async () => {
      const f = await save(), rows = cells(f.raw, FR ? ';' : ','); if (!/^nexapay-(marchands|merchants)-\d{4}-\d\d-\d\d\.csv$/.test(f.name) || f.raw[0] !== '\ufeff') throw new Error(f.name);
      same('lines', rows.length, 15); same('columns', new Set(rows.map(r => r.length)).size, 1); same('received', rows.slice(1).reduce((n, r) => n + Number(r[11]), 0), sum(paid));
      const bad = rows.flat().filter(c => /^[=+\-@]/.test(c)); if (bad.length || !rows.some(r => r[0] === '\'=HYPERLINK("http://x")')) throw new Error('formula: ' + (bad[0] || 'name changed'));
    });

    // ---- one merchant
    await check('console: a merchant’s page, and back to the same place in the list', async () => {
      if (FR) await page.selectOption('#m-sort', 'recent'); const link = page.locator(`#m-res a[href$="${T.merchants[0].id}"]`); await link.scrollIntoViewIfNeeded(); const y = await page.evaluate(() => scrollY);
      await link.click(); await page.waitForSelector('.ph-head'); await ready(); await page.mouse.move(5, 500); if (await page.evaluate(() => scrollY) !== 0) throw new Error('not at the top');
      const own = T.orders.filter(o => o.merchant_id === T.merchants[0].id), ok2 = own.filter(o => o.status === 'paid'); same('total', await num('.facts > div:nth-child(1) dd'), sum(ok2)); same('requests', await num('.facts > div:nth-child(2) dd'), own.length);
      const week = sum(ok2.filter(o => Date.parse(o.resolved_at) >= monday)); same('this week', await num('#cv-paid'), week); same('latest', await page.locator('#m-body .li, #m-body tbody tr').count(), 25);
      await shot('merchant');
      await page.goBack(); await page.waitForFunction(() => location.hash === '#/merchants'); await ready(); const y2 = await page.evaluate(() => scrollY); if (Math.abs(y2 - y) > 2) throw new Error(`scroll ${y} → ${y2}`);
    });
    await check('console: customers with their phone, products, income files', async () => {
      await open('#/merchant/' + T.merchants[0].id); const tab = async k => { await page.click(`[data-act="m-tab"][data-v="${k}"]`); return txt('#m-body'); };
      if (!/0550 12 34 00/.test(await tab('customers')) || await page.locator('[data-act="reveal"]').count()) throw new Error('phone'); if (!/Robe d’été/.test(await tab('products'))) throw new Error('products'); if (!/50\/100/.test(await tab('reports'))) throw new Error('reports');
    });

    // ---- payments
    const count = f => T.orders.filter(f).length, since = n => day(Date.now() - n * 864e5);
    await check('console: payments by period, status, merchant and text', async () => {
      await nav('orders'); if (await page.locator('[data-act="o-reset"]').count()) await page.click('[data-act="o-reset"]');
      await page.waitForFunction(n => document.querySelector('#o-n') && document.querySelector('#o-n').textContent.replace(/\D/g, '') === n, String(late.length), { timeout: 3000 }).catch(() => {}); // still on the late ones, as left
      if (FR) await page.click('[data-act="o-more"]'); await page.selectOption('#o-st', ''); await digitsAre('#o-n', String(T.orders.length));
      await page.click('[data-act="o-period"][data-v="d7"]'); await digitsAre('#o-n', String(count(o => day(Date.parse(o.created_at)) >= since(6))));
      await page.selectOption('#o-st', 'paid'); await digitsAre('#o-n', String(count(o => o.status === 'paid' && day(Date.parse(o.created_at)) >= since(6))));
      await page.click('[data-act="o-period"][data-v="all"]'); await page.selectOption('#o-m', T.merchants[1].id); await digitsAre('#o-n', String(count(o => o.status === 'paid' && o.merchant_id === T.merchants[1].id)));
      if (FR) same('badge', await txt('[data-act="o-more"] .n'), 2);
      await page.selectOption('#o-st', ''); await page.selectOption('#o-m', ''); await page.fill('#o-q', 'karim'); await page.press('#o-q', 'Enter'); await digitsAre('#o-n', String(count(o => /karim/i.test(o.customer_name || ''))));
      await page.fill('#o-q', ''); await page.press('#o-q', 'Enter'); await digitsAre('#o-n', String(T.orders.length));
    });
    await shot('payments');
    await check('console: all filtered payments exported, phones readable', async () => {
      const f = await save(), rows = cells(f.raw, FR ? ';' : ','); same('lines', rows.length, T.orders.length + 1); same('amounts', rows.slice(1).reduce((n, r) => n + Number(r[8]), 0), sum(T.orders));
      if (!rows.some(r => r[7] === '0550 12 34 00') || rows.flat().some(c => /^[=+@]/.test(c))) throw new Error(JSON.stringify(rows[1]));
    });
    await check('console: one payment from start to end, demo label stays visible', async () => {
      const o = T.orders.find(x => x.status === 'paid'); await page.locator(`[data-act="open-o"][data-id="${o.id}"]`).last().click(); await page.waitForSelector('.ov .tl'); await page.waitForTimeout(350);
      same('amount', await num('.o-amt'), o.amount); const steps = await page.locator('.tl li').allInnerTexts(); same('steps', steps.length, 3); if (!/Demande créée|Request created/.test(steps[0]) || !/Payée|Paid/.test(steps[2])) throw new Error(steps.join('|'));
      await fits('payment sheet'); await shot('payment');
      if (!await page.evaluate(() => { const b = document.querySelector('.demo').getBoundingClientRect(); return document.elementFromPoint(innerWidth / 2, b.top + b.height / 2).closest('.demo') !== null; })) throw new Error('demo label covered');
      for (let i = 0; i < 6; i++) await page.keyboard.press('Tab'); if (!await page.evaluate(() => document.querySelector('.ov').contains(document.activeElement))) throw new Error('the keyboard left the sheet');
      await page.keyboard.press('Escape'); same('closed', await page.locator('.ov').count(), 0); if (!await page.evaluate(() => (document.activeElement.dataset || {}).act === 'open-o')) throw new Error('focus lost');
    });

    // ---- actions, log
    const target = T.merchants[FR ? 5 : 6]; // the Arabic name on the phone
    await check('console: suspend asks for a reason and the word, then says so in the log', async () => {
      await open('#/merchant/' + target.id); await page.click('.danger summary'); await page.click('[data-kind="suspend"]'); await page.waitForSelector('#ac-go');
      if (!await page.isDisabled('#ac-go')) throw new Error('enabled too early'); await page.fill('#ac-r', 'Demande du marchand'); await page.fill('#ac-w', 'suspendre'); if (!await page.isDisabled('#ac-go')) throw new Error('wrong word accepted');
      await page.waitForTimeout(300); await fits('suspend sheet'); await shot('suspend'); await page.fill('#ac-w', 'SUSPENDRE'); await page.click('#ac-go'); await page.waitForSelector('.ph-b .b-bad', { timeout: 4000 }); same('database', target.suspended, true);
      await nav('audit'); await page.click('[data-act="a-show"][data-v="action"]'); await page.waitForFunction(() => document.querySelectorAll('#main .list .li').length === 2); const row = await txt('#main .list .li'); if (!row.includes(target.name) || !/(motif|reason) ?: Demande du marchand/.test(row)) throw new Error(row);
    });
    await shot('log');
    await check('console: reactivate; a team account cannot be touched', async () => {
      await open('#/merchant/' + target.id); await page.click('.danger summary'); await page.click('[data-kind="unsuspend"]'); await page.fill('#ac-r', 'Compte vérifié'); await page.fill('#ac-w', 'REACTIVER'); await page.click('#ac-go'); await page.waitForSelector('.ph-b .b-ok', { timeout: 4000 }); same('database', target.suspended, false);
      await open('#/merchant/' + T.admins[0]); await page.click('.danger summary'); same('locked', await page.locator('.danger button[disabled]').count(), 2);
    });
    if (!FR) await check('console: delete a shop’s data, the counts are told', async () => {
      const id = T.merchants[8].id, n = count(o => o.merchant_id === id); await open('#/merchant/' + id); await page.click('.danger summary'); await page.click('[data-kind="delete"]'); await page.fill('#ac-r', 'Demande du marchand'); await page.fill('#ac-w', 'SUPPRIMER'); await page.click('#ac-go');
      await page.waitForFunction(x => (document.querySelector('#toast') || {}).textContent === x, `Data deleted (requests: ${n}, customers: 1, products: 4).`, { timeout: 4000 }).catch(async () => { throw new Error(await txt('#toast')); }); await ready(); same('left', await num('.facts > div:nth-child(2) dd'), 0);
    });
    await check('console: the log is in plain words, grouped by day', async () => {
      await nav('audit'); await page.click('[data-act="a-show"][data-v=""]'); await page.waitForFunction(() => document.querySelector('[data-act="a-show"][data-v=""]').getAttribute('aria-pressed') === 'true' && document.querySelectorAll('#main .day').length >= 2);
      const all = await txt('#main'); if (/[{}]|view\.|action\.|session\./.test(all)) throw new Error('code words: ' + all.match(/.{12}(?:[{}]|view\.|action\.|session\.).{12}/)); if (!(FR ? /Aujourd’hui/ : /Today/).test(all) || !/× \d/.test(all)) throw new Error('days or repeats');
    });

    // ---- both languages, all sizes, both themes
    await check('console: changing language asks nothing of the database', async () => {
      const calls = T.audit.length; await page.click(`[data-act="lang"][data-v="${FR ? 'en' : 'fr'}"]`); same('title', await txt('#main h1'), FR ? 'Log' : 'Journal'); if (!(FR ? /Merchants/ : /Marchands/).test(await txt('.nav')) || !await page.locator('.nav [aria-current="page"]').count()) throw new Error('menu');
      await page.click(`[data-act="lang"][data-v="${lang}"]`); same('calls', T.audit.length, calls);
    });
    for (const w of FR ? [390, 360, 320] : [1440, 1260, 1024]) await check(`console: everything fits at ${w} px`, async () => { await page.setViewportSize({ width: w, height: w < 960 ? 800 : 900 }); await everyScreen(k => fits(k)); });
    await page.setViewportSize(FR ? { width: 390, height: 844 } : { width: 1280, height: 900 });
    for (const scheme of ['light', 'dark']) await check('console: readable, ' + scheme, async () => { await page.emulateMedia({ colorScheme: scheme }); await everyScreen(async k => { await page.waitForTimeout(420); const bad = await lowContrast(page, '#app *'); if (bad.length) throw new Error(k + ': ' + bad.join(' | ')); if (scheme === 'dark' && k === 'overview') await shot('overview-dark'); }); });
    await page.emulateMedia({ colorScheme: 'light' });
    if (!FR) await check('console: no French left in the English version', async () => {
      await everyScreen(async k => { const l = await page.evaluate(() => [...document.querySelectorAll('.nav a, h1, h2, th, dt, label, .chip, .btn, .sub, .ch-l, .seg button')].map(e => e.textContent.trim()).filter(x => /\b(marchand|paiement|demande|semaine|aujourd|reçu|client|voir|tous|toutes|ville|activité|depuis)/i.test(x))); if (l.length) throw new Error(k + ': ' + l.slice(0, 4).join(' | ')); });
    });

    // ---- when it goes wrong
    await check('console: a failed load says so and can be tried again', () => quiet(500, async () => { db.adminDown = true; await open('#/overview').catch(() => {}); await nav('merchants').catch(() => {}); await page.click('[data-act="refresh"]').catch(() => {}); await page.waitForSelector('#main .err', { timeout: 4000 }); db.adminDown = false; await page.click('[data-act="retry"]'); await ready(); same('shops', await page.locator('#m-res .li, #m-res tbody tr').count(), 14); }));
    await check('console: still signed in in a new tab', async () => { const p2 = await ctx.newPage(); watch(p2, 'admin2'); await p2.goto(URL0); await p2.waitForSelector('.kpi', { timeout: 6000 }); await p2.close(); });
    await check('console: no way in from the merchant app, not indexed', async () => {
      const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8'); for (const f of ['index.html', 'pay.html', 'manifest.webmanifest', 'demo.js', 'insights.js']) if (/admin\.html/.test(read(f))) throw new Error('link in ' + f);
      if (!/endsWith\('\/admin\.html'\)\) return;/.test(read('sw.js'))) throw new Error('the service worker would keep the console on the phone');
      if (!/<meta name="robots" content="noindex/.test(read('admin.html')) || /service_role/.test(read('admin.html'))) throw new Error('head');
    });
    await check('console: navy colours, no purple or mint left', async () => {
      const r = await page.evaluate(() => ({ old: /8BEFC4|5143E0|2E2780/i.test(document.documentElement.outerHTML), sky: ['currentColor', 'var(--logo)'].every((c, i) => { const p = document.querySelectorAll('.brand svg.nx path')[i]; return !!p && p.getAttribute('fill') === c; }) && !!document.querySelector('.brand svg.nx-word[aria-label="NexaPay"]') && !/M12\.5 12h7v24h-7z/.test(document.documentElement.outerHTML) }));
      if (r.old || !r.sky) throw new Error(JSON.stringify(r));
    });
    await check('console: a merchant account is refused and signed out', async () => {
      await page.click('[data-act="logout"]'); await page.waitForSelector('#em', { timeout: 6000 }); db.adminDenied = true;
      await quiet(403, async () => { await signIn(); await page.waitForFunction(() => /n’est pas administrateur|is not an admin/.test(document.querySelector('#app').innerText), null, { timeout: 6000 }).catch(async () => { throw new Error((await txt('#app')).slice(0, 200)); }); });
      if (await page.evaluate(() => localStorage.getItem('nx-admin-auth'))) throw new Error('session kept');
    });
  };

  // every screen, both themes, mirrored, then signing out
  const lookBody = async () => {
    const FR = lang === 'fr';
    // every screen in both themes: text stays readable; the QR stays black on white for the scanner
    for (const theme of FR ? ['light', 'dark'] : ['dark']) {
      await page.evaluate(t => localStorage.setItem('nx_theme', t), theme);
      const pend = db.orders.find(o => o.status === 'pending'), cli = db.customers[0], any = db.orders[0];
      const screens = [['home', '#home'], ['getpaid', '#new'], ['history', '#sales'], ['order', '#order/' + any.id], ['clients', '#clients'], ['client', '#client/' + cli.id],
        ['stock', '#stock'], ['analysis', '#analysis'], ['charts', '#analysis/charts'], ['credits', '#credits'], ['help', '#help'], ['more', '#more'], ['income', '#income'], ['profile', '#profile']].concat(pend ? [['qr', '#qr/' + pend.id]] : []);
      let first = true;
      for (const [name, hash] of screens) {
        await page.evaluate(h => { location.hash = h; }, hash);
        if (first) { await page.reload(); first = false; }
        await page.waitForFunction(h => location.hash === h && !!document.querySelector('#view > *'), hash, { timeout: 6000 });
        await page.waitForTimeout(name === 'income' ? 900 : 550);
        await check(`${theme}: ${name} readable`, async () => { const bad = await lowContrast(); if (bad.length) throw new Error(bad.join(' | ')); });
        if (theme === 'dark') await shot('dark-' + name);
      }
      if (theme === 'dark' && pend) await check('QR stays black on white in dark mode', async () => {
        await page.evaluate(h => { location.hash = h; }, '#qr/' + pend.id); await page.waitForSelector('.qr-card svg', { timeout: 4000 });
        const r = await page.evaluate(() => ({ card: getComputedStyle(document.querySelector('.qr-card')).backgroundColor, box: getComputedStyle(document.querySelector('.qr-box')).backgroundColor,
          ink: document.querySelector('.qr-box svg path').getAttribute('fill') }));
        if (r.card !== 'rgb(255, 255, 255)' || r.box !== 'rgb(255, 255, 255)' || r.ink !== '#000') throw new Error(JSON.stringify(r));
      });
    }
    await page.evaluate(() => localStorage.setItem('nx_theme', 'light')); await page.reload();
    await page.evaluate(h => { location.hash = h; }, '#home'); await page.waitForSelector('.money', { timeout: 6000 });
    // right-to-left readiness: flip dir and check the layout holds
    await check('RTL: page mirrors without overflow', async () => {
      await go('#tabs a[href="#home"]', '#home');
      await page.evaluate(() => { document.documentElement.dir = 'rtl'; });
      const w = await page.evaluate(() => document.documentElement.scrollWidth); if (w > 390) throw new Error('overflow ' + w);
      const x = await page.evaluate(() => { const b = document.querySelector('.brand').getBoundingClientRect(); return b.left; });
      if (x < 200) throw new Error('brand did not move to the right: ' + x);
    });
    await shot('rtl-preview');
    await page.evaluate(() => { document.documentElement.dir = 'ltr'; });
    // logout
    await page.click('#more-btn');
    await page.click('#view [data-act="logout"]');
    await check('logout returns to the sign-in form (this device knows an account)', async () => { await page.waitForSelector('#a-email', { timeout: 5000 }); });

    // service worker installed with the current version
    await check('service worker v8 active', async () => {
      const r = await page.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg || !(reg.active || reg.waiting || reg.installing)) return { keys: 'none' };
        const keys = await caches.keys();
        const c = keys.includes('nexapay-v8-3') ? await caches.open('nexapay-v8-3') : null;
        return { keys: keys.join(','), font: !!(c && await c.match('fonts/readex-pro-latin-full.woff2')) };
      });
      if (r.keys !== 'nexapay-v8-3' || !r.font) throw new Error(JSON.stringify(r));
    });
  };

  // Mes chiffres: goal, first actions, questions, score, charts. Every figure is checked against a sum made here from the rows.
  const numbersBody = async shop => {
    const FR = lang === 'fr';
    const digits = v => String(v).replace(/\D/g, ''), mine = db.orders, paidAt = o => Date.parse(o.resolved_at || o.created_at), add = l => l.reduce((n, o) => n + Number(o.amount), 0);
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const monday = new Date(d0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const month1 = +new Date(d0.getFullYear(), d0.getMonth(), 1), paid = mine.filter(o => o.status === 'paid'), from = a => add(paid.filter(o => paidAt(o) >= a));
    const looks = async () => {
      const bad = (await lowContrast()).concat(await lowContrast(page, '.modal *'), await smallTargets(), await iconless()); if (bad.length) throw new Error(bad.join(' | '));
      await noOverflow(); await hiddenScroll();
    };
    await go('#tabs a[href="#analysis"]', '#analysis');
    await check('numbers: the period total is right', async () => { await page.waitForSelector('.nums .num-v'); await digitsAre('.nums .num-v', digits(shop ? from(+monday) : from(month1))); });
    await check('numbers: at most three things to do first', async () => { const n = await page.locator('.advice li').count(); if (n < 1 || n > 3) throw new Error(n); });
    if (await page.locator('[data-act="todo-more"]').count()) await check('numbers: the other tips open and close', async () => {
      await page.click('[data-act="todo-more"]'); if (await page.locator('.advice li').count() <= 3) throw new Error('still short');
      await page.click('[data-act="todo-more"]'); if (await page.locator('.advice li').count() !== 3) throw new Error('still long');
    });
    await check('numbers: six questions, search field, score', async () => { if (await page.locator('.askb').count() !== 6) throw new Error('questions'); await page.waitForSelector('.ask-field'); await page.waitForSelector('.gauge'); });
    await check('numbers: readable, targets, icons, nothing cut', looks);
    await check('numbers: no back button on a tab', async () => { if (await page.locator('#view .back').count()) throw new Error('back shown'); });
    await shot('numbers');
    // the goal
    await page.click('[data-act="goal"]'); await page.waitForSelector('#g-amt');
    await check('goal: an empty amount is refused in plain words', async () => { await page.fill('#g-amt', ''); await page.click('[data-act="goal-save"]'); await expectText('#g-err', FR ? /Entrez un montant/ : /Enter an amount/); });
    await page.fill('#g-amt', '40000'); await check('goal sheet: readable, targets, icons', looks); await shot('goal');
    await page.click('[data-act="goal-save"]');
    await check('goal: saved, progress shown', async () => {
      await page.waitForSelector('.goal-row'); const want = Math.round((shop ? from(+monday) : from(month1)) / 400);
      const got = Number(digits(await page.locator('.goal-row b').innerText()) || (want >= 100 ? want : -1)); if (Math.abs(got - want) > 1) throw new Error(got + ' vs ' + want);
    });
    if (shop) await check('goal: also on Home, under the week', async () => { await go('#tabs a[href="#home"]', '#home'); await page.waitForSelector('.goal-mini'); await go('#tabs a[href="#analysis"]', '#analysis'); });
    // questions
    const ask = async (typed, id) => { await page.click('.ask-field'); await page.waitForSelector('#ask-q'); await page.fill('#ask-q', typed); await page.click(`#ask-list [data-q="${id}"]`); await page.waitForSelector('.ans-q'); };
    const pend = mine.filter(o => o.status === 'pending'), owed = pend.filter(o => o.kind === 'invoice');
    await ask(FR ? 'argent en attente' : 'waiting', 'wait');
    await check('question: money waiting', async () => { if (pend.length) await digitsAre('.ans-fig', digits(add(pend))); else await expectText('.ans-say', /attente|waiting/); });
    await check('answer: readable, targets, icons', looks); await shot('answer');
    await page.click('.ans-top [data-act="ask-open"]'); await page.click('#ask-list [data-q="month"]');
    await check('question: this month', async () => { await digitsAre('.ans-fig', digits(from(month1))); });
    await page.click('.modal .chip[data-q="top"]');
    await check('question: what sells best, one row per product', async () => { await page.waitForSelector('.rank .row, .ans-say'); await expectText('.ans-q', FR ? /mieux|rapporte/ : /best|earns/); });
    await page.click('.modal [data-act="close-sheet"]'); await page.waitForTimeout(260);
    await ask(FR ? 'crédit' : 'debt', 'owe');
    await check('question: who owes money', async () => { if (owed.length) { await digitsAre('.ans-fig', digits(add(owed))); if (!await page.locator('.rank .row').count()) throw new Error('no names'); } else await expectText('.ans-say', /Personne|Nobody/); });
    await page.click('.modal [data-act="close-sheet"]'); await page.waitForTimeout(260);
    const c = db.customers[0];
    await ask(c.name.split(' ')[0].toLowerCase(), 'c:' + c.id);
    await check('question: a customer by name', async () => { await digitsAre('.ans-fig', digits(add(paid.filter(o => o.customer_id === c.id)))); });
    await page.click('.modal [data-act="close-sheet"]'); await page.waitForTimeout(260);
    await page.click('.ask-field'); await page.fill('#ask-q', 'zzzz');
    await check('question: nothing found says what to try', async () => { await expectText('#ask-list', /stock/); });
    await page.click('.modal [data-act="close-sheet"]'); await page.waitForTimeout(260);
    // charts
    await page.click('[data-href="#analysis/charts"]'); await page.waitForFunction(() => location.hash === '#analysis/charts');
    const days = shop ? 30 : 90, total = add(paid.filter(o => paidAt(o) >= Date.now() - days * 864e5));
    await check('charts: four figures, the total is right', async () => { await page.waitForSelector('.kpis'); if (await page.locator('.kpis .kpi').count() !== 4) throw new Error('tiles'); await digitsAre('.kpis .kpi .v', digits(total)); });
    await check('charts: income, best hours with one best moment', async () => {
      await page.waitForSelector('.chart svg'); const n = await page.locator('.heat i').count(); if (!n || n % 7) throw new Error(n + ' cells'); if (await page.locator('.heat .best').count() !== 1) throw new Error('best');
    });
    await check('charts: the table of the hours adds up to the same total', async () => {
      await page.click('[data-act="tbl"][data-k="heat"]'); await page.waitForSelector('.tbl');
      const sums = await page.$$eval('.tbl tbody tr td:last-child', l => l.map(x => Number(x.textContent.replace(/\D/g, '')))); if (sums.length !== 7 || sums.reduce((a, b) => a + b, 0) !== total) throw new Error(sums.join() + ' vs ' + total);
      await page.click('[data-act="tbl"][data-k="heat"]');
    });
    await check('charts: a tap on a square says the day, the hours and the amount, inside the screen', async () => {
      await page.locator('.heat .best').scrollIntoViewIfNeeded(); await page.locator('.heat .best').dispatchEvent('pointerover'); await page.waitForSelector('.tt');
      const r = await page.locator('.tt').boundingBox(); if (r.x < 0 || r.x + r.width > 390 || !/\d/.test(await page.locator('.tt').innerText())) throw new Error(JSON.stringify(r));
      await page.locator('h1').dispatchEvent('pointerdown'); if (await page.locator('.tt').count()) throw new Error('stays');
    });
    await check('charts: readable, targets, nothing cut', looks);
    await shot('charts');
    await page.click(`[data-act="${shop ? 'period' : 'periodS'}"][data-d="90"]`);
    await check('charts: another period', async () => { await page.waitForSelector(`[data-d="90"][aria-pressed="true"]`); await digitsAre('.kpis .kpi .v', digits(add(paid.filter(o => paidAt(o) >= Date.now() - 90 * 864e5)))); });
    await page.click('[data-href="#analysis"]'); await page.waitForSelector('.nums');
  };

  // Phone comforts: hidden amounts, a day's amount on tap, sheets pulled down, no connection, a first load that fails, older payments, the goal reached
  const comfortBody = async () => {
    await check('small phones: the main button is always there, tiles stay tidy', async () => { await page.waitForSelector('.money'); await smallPhone(360, 640); await smallPhone(320, 568); });
    await check('small phones: no screen is wider than the phone', async () => {
      const pend = db.orders.find(o => o.status === 'pending'), done = db.orders.find(o => o.status === 'paid'), bad = [];
      for (const h of ['home', 'new', 'sales', 'order/' + done.id, 'order/' + pend.id, 'clients', 'client/' + db.customers[0].id, 'stock', 'analysis', 'analysis/charts', 'credits', 'help', 'more', 'income', 'profile', 'qr/' + pend.id]) {
        await page.evaluate(x => { location.hash = '#' + x; }, h); await page.waitForTimeout(260); const w = await page.evaluate(() => document.documentElement.scrollWidth); if (w > 320) bad.push(h + ' ' + w);
      }
      if (bad.length) throw new Error(bad.join(' | ')); await page.setViewportSize({ width: 390, height: 844 }); await page.evaluate(() => { location.hash = '#home'; }); await page.waitForSelector('.money');
    });
    const digits = v => String(v).replace(/\D/g, ''), day = 864e5, when = o => Date.parse(o.resolved_at) || Date.parse(o.created_at);
    const paidOn = (a, b) => db.orders.filter(o => o.status === 'paid' && when(o) >= a && when(o) < b).reduce((n, o) => n + Number(o.amount), 0);
    const mon = new Date(); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    // six weeks of sales, three a day
    const base = db.orders.find(o => o.status === 'paid' && o.kind === 'quick');
    for (let i = 0; i < 126; i++) {
      const at = new Date(); at.setHours(9 + (i % 3) * 3, 10, 0, 0); at.setDate(at.getDate() - 1 - Math.floor(i / 3));
      db.orders.push(Object.assign({}, base, { id: crypto.randomUUID(), seq: 1000 + i, ref_no: 'PR-' + (1000 + i), code: crypto.randomBytes(16).toString('hex'), amount: 900 + i * 10, created_at: at.toISOString(), resolved_at: at.toISOString() }));
    }
    await page.reload(); await page.waitForSelector('.money');
    const seen = sel => page.$$eval(sel, l => l.map(e => e.innerText).join('|')), week = () => String(paidOn(+mon, Infinity));
    await check('eye: every total on Home is hidden, also after a reload', async () => {
      await digitsAre('.week-total', week()); await page.click('.eye');
      const all = '.money-v, .week-total, .wait-v, .recent .amt, .week text.today-v', a = await seen(all); if (/\d/.test(a)) throw new Error(a);
      await page.reload(); await page.waitForSelector('.money'); await page.waitForTimeout(900); const b = await seen(all); if (/\d/.test(b)) throw new Error('after reload: ' + b);
      const bad = (await lowContrast()).concat(await smallTargets()); if (bad.length) throw new Error(bad.join(' | ')); await noOverflow();
    });
    await shot('hidden');
    await check('eye: Mes chiffres, the credit book and the day totals follow', async () => {
      for (const [h, sel] of [['#analysis', '.num-v, .num-fc b'], ['#credits', '.num-v, .split-l b'], ['#sales', '.day-head .fig']]) {
        await page.evaluate(x => { location.hash = x; }, h); await page.waitForSelector(sel.split(',')[0]); const v = await seen(sel); if (/\d/.test(v)) throw new Error(h + ' ' + v);
      }
    });
    await check('eye: the amounts come back', async () => { await page.evaluate(() => { location.hash = '#home'; }); await page.click('.eye'); await digitsAre('.week-total', week()); await digitsAre('.money-v', String(paidOn(new Date().setHours(0, 0, 0, 0), Infinity))); });
    await check('week: a tapped day shows its amount instead of the week, a second tap brings the week back', async () => {
      const today = (new Date().getDay() + 6) % 7; await page.click('.week g[data-i="0"]');
      await digitsAre('.week-total', today ? String(paidOn(+mon, +mon + day)) : week()); if (today) await expectText('.money-week span', /^Lundi \d/);
      await page.click('.week g[data-i="0"]'); await digitsAre('.week-total', week()); await expectText('.money-week span', /Cette semaine/);
      if (today < 6 && await page.locator('.week g[data-i="6"]').count()) throw new Error('a day to come can be tapped');
    });
    await check('tab already open: back to the top', async () => {
      await page.evaluate(() => window.scrollTo(0, 300)); await page.waitForFunction(() => window.scrollY > 100); await page.click('#tabs a[href="#home"]'); await page.waitForFunction(() => window.scrollY === 0, null, { timeout: 3000 });
    });
    // a sheet follows the finger
    const pull = (sel, dist, ms) => page.evaluate(async ([sel, dist, ms]) => {
      const el = document.querySelector(sel), r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + 3;
      const fire = (type, at) => { const f = new Touch({ identifier: 1, target: el, clientX: x, clientY: at }); el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [f], changedTouches: [f] })); };
      fire('touchstart', y); for (let i = 1; i <= 8; i++) { await new Promise(ok => setTimeout(ok, ms / 8)); fire('touchmove', y + dist * i / 8); } fire('touchend', y + dist);
    }, [sel, dist, ms]);
    await check('sheet: a short pull springs back, a long one closes it', async () => {
      await page.click('#notif-btn'); await page.waitForSelector('.modal .handle'); await pull('.modal .handle', 60, 640); await page.waitForTimeout(350);
      if (!(await page.locator('#overlay').count())) throw new Error('closed by a short pull');
      const top = await page.evaluate(() => getComputedStyle(document.querySelector('.modal')).transform); if (top !== 'none' && !/, 0\)$/.test(top)) throw new Error('left at ' + top);
      await pull('.modal .handle', 220, 400); await page.waitForSelector('#overlay', { state: 'detached', timeout: 2000 });
      await page.waitForSelector('.modal', { state: 'detached', timeout: 2000 });
    });
    await check('sheet: a list scrolled down is scrolled, not closed', async () => {
      await page.evaluate(() => { location.hash = '#sales'; }); await page.waitForSelector('#sales-list'); await page.evaluate(() => { location.hash = '#home'; }); await page.waitForSelector('.money');
      await page.click('#notif-btn'); await page.waitForSelector('.modal .handle');
      const ok = await page.evaluate(() => { const m = document.querySelector('.modal'); m.style.maxHeight = '160px'; m.scrollTop = 60; return m.scrollTop > 0; });
      if (ok) { await pull('.modal > :last-child', 220, 400); await page.waitForTimeout(300); if (!(await page.locator('#overlay').count())) throw new Error('closed while scrolling'); }
      await page.keyboard.press('Escape'); await page.waitForSelector('#overlay', { state: 'detached' });
    });
    // older payments
    await go('#more-btn', '#more'); await page.click('.tile[href="#sales"]'); await page.waitForSelector('#sales-list .day');
    await check('history: sixty at a time, whole days, older ones on request', async () => {
      const n = () => page.locator('#sales-list a.row').count(), a = await n(); if (a < 60 || a > 75) throw new Error('first ' + a);
      const days = await page.$$eval('.day', l => l.map(d => { const num = e => Number(e.textContent.replace(/\D/g, '')), h = d.querySelector('.day-head .fig');
        return [d.querySelector('h2').textContent, h ? num(h) : 0, [...d.querySelectorAll('a.row')].filter(r => r.querySelector('.end .st.paid')).reduce((t, r) => t + num(r.querySelector('.amt')), 0)]; }));
      const off = days.filter(d => d[1] !== d[2]); if (off.length || days.length < 15) throw new Error(JSON.stringify(off));
      await page.click('[data-act="sales-more"]'); const b = await n(); if (b < a + 40) throw new Error('then ' + b);
      while (await page.locator('[data-act="sales-more"]').count()) await page.click('[data-act="sales-more"]');
      if (await n() !== db.orders.length) throw new Error(`${await n()} of ${db.orders.length}`);
    });
    // products
    await go('#tabs a[href="#stock"]', '#stock');
    await check('products: named like the tab, a drawing each, readable, nothing cut', async () => {
      await expectText('#view h1', /^Produits$/); const r = await page.$$eval('.prod', l => l.map(x => [x.querySelectorAll('.dot-ic.pic svg').length, x.querySelectorAll('[data-act="restock"]').length].join()));
      if (!r.length || r.some(x => x !== '1,1')) throw new Error(JSON.stringify(r));
      const bad = (await lowContrast()).concat(await smallTargets(), await iconless()); if (bad.length) throw new Error(bad.join(' | ')); await noOverflow(); await hiddenScroll();
    });
    await shot('products');
    // the goal
    const sell = async v => {
      await page.evaluate(() => { location.hash = '#new'; }); await page.waitForSelector('#d-amount'); await page.fill('#d-amount', String(v)); await page.click('[data-act="create"]'); await page.waitForSelector('.qr-box');
      await page.click('[data-act="mark-paid"]'); await page.click('#mp-go'); await page.waitForSelector('.paid-screen'); await page.waitForTimeout(400);
    };
    await page.evaluate(v => { const k = Object.keys(localStorage).find(x => /^sb-.*auth-token$/.test(x)), id = JSON.parse(localStorage.getItem(k)).user.id; localStorage.setItem(`nx_goal_${id}_week`, String(v)); }, Number(week()) + 1000);
    await check('goal: the payment that reaches it says so, the next one does not', async () => {
      await sell(500); if (await page.locator('.paid-goal:not([hidden])').count()) throw new Error('too early');
      await sell(700); await expectText('.paid-goal', /Objectif atteint/); await page.waitForTimeout(700); const bad = await lowContrast(page, '.paid-screen *'); if (bad.length) throw new Error(bad.join(' | ')); await shot('goal');
      await sell(300); if (await page.locator('.paid-goal:not([hidden])').count()) throw new Error('twice');
    });
    // the connection
    const quiet = async (fn, re) => { const n = errors.length; await fn(); errors.splice(n).filter(e => !re.test(e)).forEach(e => errors.push(e)); };
    await page.evaluate(() => { location.hash = '#home'; }); await page.waitForSelector('.money');
    await check('no connection: a line says how old the figures are, then goes away', async () => quiet(async () => {
      await ctx.setOffline(true); await page.waitForSelector('#net:not([hidden])', { timeout: 3000 }); await expectText('#net', /Chiffres de \d\d:\d\d/);
      const bad = await lowContrast(page, '#net *'); if (bad.length) throw new Error(bad.join(' | ')); await shot('offline');
      await ctx.setOffline(false); await page.waitForFunction(() => document.querySelector('#net').hidden, null, { timeout: 3000 }); await page.waitForTimeout(400);
    }, /ERR_INTERNET_DISCONNECTED|WebSocket/));
    await check('first load without connection: says so, then tries again', async () => quiet(async () => {
      await page.route('**/rest/v1/orders**', r => r.abort()); await page.reload(); await page.waitForSelector('[data-act="retry"]', { timeout: 6000 }); await expectText('#view', /Connexion impossible/);
      const bad = (await lowContrast()).concat(await iconless()); if (bad.length) throw new Error(bad.join(' | '));
      await page.unroute('**/rest/v1/orders**'); await page.click('[data-act="retry"]'); await page.waitForSelector('.money', { timeout: 6000 });
    }, /Failed to load resource|ERR_FAILED/));
    const waiting = async () => { // a new quick payment, its QR on screen
      await page.evaluate(() => { location.hash = '#home'; }); await page.waitForSelector('.money'); await page.evaluate(() => { location.hash = '#new/quick'; });
      await page.waitForSelector('#d-amount'); await page.fill('#d-amount', '1500'); await page.click('[data-act="create"]'); await page.waitForSelector('.qr-box svg'); return db.orders.reduce((a, b) => (Date.parse(b.created_at) > Date.parse(a.created_at) ? b : a));
    };
    const paidQuietly = o => Object.assign(o, { status: 'paid', method: 'card_simulation', customer_name: 'Nadia Amrani', resolved_at: new Date().toISOString() });
    const sleep = async (p, ms) => { // the phone sleeps, then wakes up "ms" later
      const look = v => p.evaluate(v => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, v);
      await look('hidden'); await p.evaluate(ms => { const now = Date.now.bind(Date); Date.now = () => now() + ms; }, ms); await look('visible');
    };
    await check('live line cut without a word: the payment made meanwhile turns the QR green once it is back', async () => quiet(async () => {
      const o = await waiting(); for (const s of [...hub.sockets]) s.ws.close({ code: 1001 }); paidQuietly(o);
      await page.waitForSelector('.paid-screen.celebrate', { timeout: 7000 }); await expectText('.paid-screen', /Nadia Amrani/);
    }, /WebSocket/));
    await check('the phone wakes up with a dead line: news arrives again within seconds', async () => quiet(async () => {
      const o = await waiting(); hub.sockets.length = 0; await sleep(page, 90000); // the old line stays open but hears nothing any more
      for (let i = 0; i < 40 && !hub.sockets.some(s => s.channels.length); i++) await page.waitForTimeout(100);
      if (!hub.sockets.some(s => s.channels.length)) throw new Error('still on the dead line'); await page.waitForTimeout(500);
      pushRealtime('orders', 'UPDATE', paidQuietly(o)); await page.waitForSelector('.paid-screen.celebrate', { timeout: 3000 });
    }, /WebSocket/));
    await check('slow line: an old answer that arrives late replaces neither a new QR nor a payment', async () => {
      const held = [], list = /\/rest\/v1\/orders\?select=/, late = async () => { for (let i = 0; i < 30 && !held.length; i++) await page.waitForTimeout(100); if (!held.length) throw new Error('nothing was read'); held.splice(0).forEach(f => f()); await page.waitForTimeout(500); };
      let old = ''; const hold = async r => { if (r.request().method() !== 'GET') return r.fallback(); const body = old; await new Promise(ok => held.push(ok)); return r.fulfill({ body, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } }); };
      await page.route(list, hold);
      try {
        old = JSON.stringify(db.orders); await sleep(page, 3000); const o = await waiting(); await page.waitForTimeout(250); await late();
        if (!(await page.locator('.qr-box svg').count())) throw new Error('the QR went away: ' + (await page.locator('#view').innerText()).slice(0, 80));
        old = JSON.stringify(db.orders); await sleep(page, 3000); await page.evaluate(() => { window.__osc = 0; });
        pushRealtime('orders', 'UPDATE', paidQuietly(o)); await page.waitForSelector('.paid-screen.celebrate', { timeout: 3000 }); const notes = await page.evaluate(() => window.__osc); await late();
        if (!(await page.locator('.paid-screen').count())) throw new Error('back to waiting'); const again = await page.evaluate(() => window.__osc) - notes; if (again) throw new Error('the sound played twice');
      } finally { held.splice(0).forEach(f => f()); await page.unroute(list, hold); }
      await sleep(page, 3000); await page.waitForTimeout(400); if (!(await page.locator('.paid-screen').count())) throw new Error('green screen lost on waking up');
    });
    await check('customer page: back on it after the merchant took cash, it says so', async () => {
      const o = await waiting(), c = await ctx.newPage(); watch(c, 'pay'); await c.goto(`http://localhost:${PORT}/pay.html?c=${o.code}`); await c.waitForSelector('#b-pay'); await c.fill('#f-name', 'Nadia');
      await sleep(c, 60000); await c.waitForTimeout(300); if (await c.inputValue('#f-name') !== 'Nadia' || !(await c.locator('#b-pay').count())) throw new Error('the form was lost');
      Object.assign(o, { status: 'paid', method: 'cash', resolved_at: new Date().toISOString() }); await sleep(c, 60000);
      await c.waitForSelector('.result', { timeout: 3000 }); if (!/Déjà réglé/.test(await c.locator('.result').innerText())) throw new Error(await c.locator('.result').innerText()); await c.close();
    });
    await page.goto('about:blank'); await page.goto(`http://localhost:${PORT}/index.html`); await page.waitForSelector('.money', { timeout: 6000 }); // its clock was moved
    await check('very large amounts: nothing cut, on any screen, on two phone sizes', bigAmounts);
    await check('customer page: every state fits the smallest phone, very large amounts too', payStates);
  };

  // Credit book: who owes what, a payment in parts, a new credit, reminders, receipts, the customer's card. Every write is checked in the data.
  const creditBody = async () => {
    const FR = lang === 'fr', digits = v => String(v).replace(/\D/g, ''), add = l => l.reduce((n, o) => n + Number(o.amount), 0), day = 864e5;
    const open = () => db.orders.filter(o => o.kind === 'invoice' && o.status === 'pending'), last = kind => db.orders.filter(o => o.kind === kind).sort((a, b) => b.seq - a.seq)[0];
    const looks = async () => {
      const bad = (await lowContrast()).concat(await lowContrast(page, '.modal *'), await smallTargets(), await iconless()); if (bad.length) throw new Error(bad.join(' | '));
      await noOverflow(); await hiddenScroll();
    };
    const shut = async () => { await page.click('.modal [data-act="close-sheet"]'); await page.waitForSelector('#overlay', { state: 'detached' }); };
    const [karim, nadia] = db.customers, oil = db.products[0], late = open()[0];
    // a second credit, on a product whose stock is followed
    const own = Object.assign({}, late, { id: crypto.randomUUID(), seq: late.seq + 50, ref_no: 'FAC-0077', code: crypto.randomBytes(16).toString('hex'), product_id: oil.id, product_name: oil.name, unit: 'item', quantity: 2, amount: 2400,
      due_at: new Date(Date.now() + 5 * day).toISOString(), created_at: new Date(Date.now() - 3 * day).toISOString(), stock_reserved: true });
    db.orders.push(own); oil.reserved += 2; await page.reload(); await page.waitForSelector('.money');
    const stock0 = oil.stock, sold0 = oil.sold, held0 = oil.reserved;

    await go('#tabs a[href="#clients"]', '#clients');
    await check('credit: the total is on the customers page', async () => { await expectText('.teaser.book', /8.?400/); });
    await page.click('.teaser.book'); await page.waitForFunction(() => location.hash === '#credits');
    await check('credit book: total, late part, one card per person', async () => {
      await digitsAre('.nums .num-v', '8400'); await expectText('.split-l', /6.?000[\s\S]*2.?400/); if (await page.locator('article.debt').count() !== 1) throw new Error('cards');
      await expectText('article.debt', FR ? /En retard de 2 jours/ : /2 days late/);
    });
    await check('credit book: readable, targets, icons, nothing cut', looks); await shot('book');
    await page.click('article.debt .row'); await page.waitForSelector('.modal .list .row');
    await check('credit: each debt with its date', async () => { if (await page.locator('.modal .list .row').count() !== 2) throw new Error('rows'); await digitsAre('.modal .debt-sum b', '8400'); });
    await check('credit sheet: readable, targets, icons', looks);
    // reminder
    await page.click('.modal [data-act="debt-remind"]');
    await check('reminder: the total and one link per debt', async () => {
      const v = await page.inputValue('#wa-text'); if (!/8.?400/.test(v) || (v.match(/pay\.html\?c=/g) || []).length !== 2 || !v.includes(late.code) || !v.includes(own.code) || !v.includes('Karim')) throw new Error(v);
    });
    await shut();
    // money received: what cannot be written down is said before the tap
    await page.click('article.debt [data-act="debt-paid"]'); await page.waitForSelector('#pb-amt');
    await check('payment: the whole debt is proposed', async () => { if (digits(await page.inputValue('#pb-amt')) !== '8400') throw new Error(await page.inputValue('#pb-amt')); await expectText('#pb-say', FR ? /Tout est réglé/ : /All paid/); });
    await check('payment: too much, nothing, or crumbs are refused in plain words', async () => {
      for (const [v, re] of [['9000', FR ? /plus que/ : /more than/], ['', FR ? /Entrez/ : /Enter/], ['6050', /100/], ['8350', /50/]]) {
        await page.fill('#pb-amt', v); await expectText('#pb-say.bad', re); await page.click('[data-act="pb-save"]');
      }
      if (open().length !== 2) throw new Error('something was written');
    });
    await page.fill('#pb-amt', '7000'); await page.click('[data-act="pb-how"][data-m="transfer"]');
    await check('payment: says what will be left', async () => { await expectText('#pb-say', /1.?400/); });
    await check('payment sheet: readable, targets, icons', looks); await shot('payback');
    await page.click('[data-act="pb-save"]'); await page.waitForSelector('#overlay', { state: 'detached' });
    await check('payment in part: oldest debt closed, the rest reopened with its due date', async () => {
      const rest = open(), part = last('quick');
      if (late.status !== 'paid' || late.method !== 'transfer' || own.status !== 'canceled' || own.canceled_by !== 'merchant') throw new Error('old ones: ' + late.status + ' ' + own.status);
      if (rest.length !== 1 || Number(rest[0].amount) !== 1400 || rest[0].due_at !== own.due_at || !/FAC-0077$/.test(rest[0].description) || rest[0].customer_id !== karim.id) throw new Error('rest ' + JSON.stringify(rest));
      if (Number(part.amount) !== 1000 || part.status !== 'paid' || part.method !== 'transfer' || part.customer_id !== karim.id || !/FAC-0077$/.test(part.description)) throw new Error('part ' + JSON.stringify(part));
      if (oil.stock !== stock0 || oil.sold !== sold0 + 2 || oil.reserved !== held0 - 2) throw new Error(`stock ${oil.stock}/${stock0} sold ${oil.sold}/${sold0} held ${oil.reserved}/${held0}`);
    });
    await check('payment in part: the book and the message say what is left', async () => { await digitsAre('.nums .num-v', '1400'); await expectText('.toast', /1.?400/); });
    await check('payment in part: the receipt shows the rest', async () => {
      await page.click('.list a.row:has-text("1")'); await page.click('[data-act="receipt"]'); await page.waitForSelector('.rc-pic img');
      const w = await page.evaluate(() => document.querySelector('.rc-pic img').naturalWidth); if (w !== 1080) throw new Error('picture ' + w);
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#rc-save')]); if (!/^nexapay-demo-[A-Z]+-\d+\.png$/.test(dl.suggestedFilename())) throw new Error(dl.suggestedFilename());
    });
    await check('receipt sheet: readable, targets, icons', looks); await shot('receipt'); await shut();
    await check('the old invoice says it was replaced, and leads to the new one', async () => {
      await page.evaluate(id => { location.hash = '#order/' + id; }, own.id); await expectText('.flex-head .st', FR ? /Remplacée/ : /Replaced/);
      await page.click(`#view a.btn[href="#order/${open()[0].id}"]`); await page.waitForFunction(r => document.querySelector('#view h1').textContent === r, open()[0].ref_no, { timeout: 3000 });
    });
    // a new credit for someone not in the list yet
    await go('#more-btn', '#more'); await page.click('.tile[href="#credits"]'); await page.click('[data-act="credit-new"]');
    await page.fill('#cp-name', 'Samia Ould'); await page.fill('#cp-phone', '0550 98 76 54'); await page.click('#cp-add'); await page.waitForSelector('#cr-amt');
    await check('new credit: an amount is needed', async () => { await page.click('[data-act="cr-save"]'); await expectText('#cr-err', /100/); });
    await page.fill('#cr-amt', '3200'); await page.fill('#cr-what', 'Courses'); await page.click('[data-act="cr-due"][data-n="eom"]');
    await check('new credit sheet: readable, targets, icons', looks); await shot('new-credit');
    await page.click('[data-act="cr-save"]'); await page.waitForSelector('.noted');
    await check('new credit: written with its customer and the last day of the month', async () => {
      const o = last('invoice'), d = new Date(o.due_at), eom = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0);
      if (Number(o.amount) !== 3200 || o.product_name !== 'Courses' || o.customer_phone !== '213550987654' || d.toDateString() !== eom.toDateString()) throw new Error(JSON.stringify(o)); await expectText('.noted', /3.?200/);
    });
    await page.click('[data-tpl="credit"]');
    await check('new credit: the WhatsApp note has the amount and the link', async () => { const v = await page.inputValue('#wa-text'); if (!/3.?200/.test(v) || !v.includes(last('invoice').code) || !/Samia/.test(v)) throw new Error(v); });
    await shut(); await check('credit book: the new total', async () => { await digitsAre('.nums .num-v', '4600'); });
    // the customer's card
    await page.evaluate(id => { location.hash = '#client/' + id; }, karim.id); await page.waitForSelector('.acts');
    await check('customer: four quick actions, the debt, history without repeating the name', async () => {
      if (await page.locator('.acts .qr-act').count() !== 4) throw new Error('actions'); await digitsAre('.debt .debt-sum b', '1400');
      const names = await page.$$eval('.part .row .t', l => l.map(x => x.textContent)); if (!names.length || names.some(n => /Karim/.test(n))) throw new Error(names.join());
    });
    await check('customer: readable, targets, icons, nothing cut', looks); await shot('customer');
    await page.click('.acts [data-act="charge-cust"]'); await check('customer: getting paid keeps the name', async () => { await expectText('.for-line', /Karim Benali/); });
    await page.fill('#d-amount', '900'); await page.click('[data-act="create"]'); await page.waitForSelector('.qr-box');
    await check('customer: the payment is theirs', async () => { const o = last('quick'); if (o.customer_id !== karim.id || Number(o.amount) !== 900) throw new Error(JSON.stringify(o)); });
    await page.click('[data-act="mark-paid"]'); await page.click('#mp-go'); await page.waitForSelector('.paid-screen');
    await check('paid screen: receipt, thanks and details side by side', async () => {
      const b = await page.$$eval('.paid-acts .qr-act', l => l.map(x => Math.round(x.getBoundingClientRect().top))); if (b.length !== 3 || new Set(b).size !== 1) throw new Error(b.join());
      const bad = await lowContrast(page, '.paid-screen *'); if (bad.length) throw new Error(bad.join(' | '));
    });
    await shot('paid');
    await page.evaluate(id => { location.hash = '#client/' + id; }, karim.id); await page.click('[data-act="cust-edit"]'); await page.waitForSelector('#cf-name');
    await check('customer form: a number already used is refused', async () => { await page.fill('#cf-phone', '0661 98 76 54'); await page.click('#cf-save'); await page.waitForFunction(() => document.querySelector('#cf-err').textContent); });
    await check('customer form: someone who owes money cannot be deleted', async () => { await page.click('#cf-del'); await expectText('#cf-err', FR ? /doit encore/ : /still owes/); });
    await check('customer form: name and number saved', async () => {
      await page.fill('#cf-name', 'Karim B.'); await page.fill('#cf-phone', '0770 00 11 22'); await page.click('#cf-save'); await page.waitForSelector('#overlay', { state: 'detached' });
      await expectText('.who h1', /Karim B\./); if (karim.phone !== '213770001122') throw new Error(karim.phone);
    });
    await page.evaluate(id => { location.hash = '#client/' + id; }, nadia.id); await page.waitForFunction(n => document.querySelector('.who h1') && document.querySelector('.who h1').textContent === n, nadia.name); await page.click('[data-act="cust-edit"]');
    await check('customer form: deleted, the payments stay', async () => {
      const n = db.orders.length; await page.click('#cf-del'); await page.click('#confirm-yes, .modal .btn.danger:not(#cf-del)'); await page.waitForFunction(() => location.hash === '#clients');
      if (db.customers.some(c => c.id === nadia.id) || db.orders.length !== n) throw new Error('still there or payments lost');
    });
    // help
    await go('#more-btn', '#more'); await page.click('.tile[href="#help"]');
    await check('help: eight questions, each opens its answer', async () => {
      await page.waitForSelector('.qa'); if (await page.locator('.qa').count() !== 8) throw new Error('questions'); await page.click('.qa:nth-of-type(4) summary'); await expectText('.qa[open] .a', FR ? /carnet/ : /credit book/); await looks();
    });
    await shot('help');
    // everything paid: the empty book says what it is for
    db.orders.forEach(o => { if (o.kind === 'invoice' && o.status === 'pending') Object.assign(o, { status: 'paid', method: 'cash', resolved_at: new Date().toISOString() }); }); await page.reload(); await page.waitForSelector('.qa, .money');
    await page.evaluate(() => { location.hash = '#credits'; }); await page.waitForSelector('#view .empty'); await check('credit book, empty: drawing, one sentence, one button', drawnEmpty); await shot('book-empty');
  };

  // the demo without an account: everything runs in the browser, the customer can pay on this phone or on another one
  const demoBody = async () => {
    const here = u => u.replace(/^https?:\/\/[^/]+/, `http://localhost:${PORT}`);
    const newQr = async amount => {
      await page.evaluate(() => { location.hash = '#new'; }); await page.waitForSelector('#d-amount');
      await page.fill('#d-amount', amount); await page.click('[data-act="create"]');
      await page.waitForFunction(() => location.hash.startsWith('#qr/')); await page.waitForSelector('.qr-box svg');
      return here(await page.locator('[data-act="copy"]').first().getAttribute('data-url'));
    };
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('nx_demo')));
    await page.waitForSelector('.wel');
    await check('demo: opens on a full Home, no account, without drawing it again for each example', async () => {
      const n0 = await redraws(async () => { await page.click('[data-act="demo-start"]'); await page.waitForSelector('.money', { timeout: 6000 }); await page.waitForTimeout(900); }); if (n0 > 12) throw new Error(n0 + ' redraws');
      const n = Number((await page.locator('.money .money-v').innerText()).replace(/\D/g, '')); if (!(n > 0)) throw new Error('nothing received today: ' + n);
      await expectText('.hello, #view h1', /Maison Lina/); await expectText('#notif-btn .count', /^2$/);
    });
    await check('demo: nothing is written to the database', async () => { if (db.orders.some(o => o.merchant_id === 'demo') || realtimeJoins()) throw new Error('the demo reached the server'); });
    await check('demo: three things to try', async () => { const n = await page.locator('.start-step').count(); if (n !== 3) throw new Error(n); });
    await check('demo home: readable, targets, icons, no overflow', async () => {
      const bad = (await lowContrast()).concat(await smallTargets(), await iconless()); if (bad.length) throw new Error(bad.join(' | '));
      await noOverflow();
    });
    await shot('home');
    // the customer's page inside the app
    const url = await newQr('2500');
    await check('demo: the order travels in the link', async () => { if (!/pay\.html\?x=[\w-]{60,}$/.test(url)) throw new Error(url); });
    await shot('qr');
    await page.click('[data-act="client-view"]');
    const frame = page.frameLocator('.cv iframe');
    await check('demo: the customer page opens over the QR, with its banner', async () => {
      await frame.locator('#b-pay').waitFor({ timeout: 6000 });
      if (!/Démonstration/.test(await frame.locator('#demo').innerText())) throw new Error('no banner');
      await page.waitForFunction(() => { const o = JSON.parse(localStorage.getItem('nx_demo')).tables.orders; return o[o.length - 1].open_count > 0; }, null, { timeout: 4000 });
    });
    await shot('client-side');
    const osc0 = await osc();
    await frame.locator('#b-pay').click();
    await check('demo: paid by the customer, then the merchant screen turns green by itself', async () => {
      await frame.locator('.result h1.ok').waitFor({ timeout: 6000 });
      await page.waitForSelector('.paid-screen.celebrate', { timeout: 6000 });
      if (await page.locator('#overlay').count()) throw new Error('sheet still open');
      await expectText('.paid-screen', /Amine Belkacem/);
      await page.waitForTimeout(200); if (await osc() - osc0 < 3) throw new Error('no chime');
    });
    await check('demo: steps ticked', async () => { await page.click('.qr-top .close'); await page.waitForSelector('.start-step.done'); const n = await page.locator('.start-step.done').count(); if (n !== 2) throw new Error(n); });
    await check('demo: the third step is a question answered', async () => {
      await page.click('.start-step[href="#analysis"]'); await page.waitForSelector('.askb'); await expectText('.goal-row', /objectif/);
      await page.click('.askb[data-q="stock"]'); await page.waitForSelector('.rank .row'); await expectText('.rank', /Foulard en soie/); await shot('answer-stock');
      await page.click('.modal [data-act="close-sheet"]'); await page.click('#tabs a[href="#home"]'); await page.waitForSelector('.start-card'); await expectText('.start-card', /compte/);
    });
    await check('demo: a whole year behind it, so the bank file is full', async () => {
      await page.evaluate(() => { location.hash = '#income'; }); await page.waitForSelector('.score-big', { timeout: 4000 });
      const n = parseInt(await page.locator('.score-big').innerText(), 10); if (!(n >= 80)) throw new Error('score ' + n); await expectText('.kpis', /12 sur 12/);
      const o = (await saved()).tables.orders, paid = o.filter(x => x.status === 'paid'), months = new Set(paid.map(x => x.resolved_at.slice(0, 7))).size, cash = paid.filter(x => x.method === 'cash').length / paid.length;
      if (months < 12 || o.length > 1000 || !(cash > 0.1 && cash < 0.5)) throw new Error(`${months} months, ${o.length} orders, ${cash} in cash`);
      if (paid.some(x => Date.parse(x.resolved_at) < Date.parse(x.created_at) || Date.parse(x.resolved_at) > Date.now())) throw new Error('paid before it was made, or in the future'); await noOverflow(); await hiddenScroll();
    });
    await check('long lists: thirty customers at a time, and the same place after a look at one', async () => {
      const n = () => page.locator('#clients-list a.row').count(), place = () => page.evaluate(() => Math.round(window.scrollY));
      await page.click('#tabs a[href="#clients"]'); await page.waitForSelector('#clients-list a.row'); if (await n() !== 30) throw new Error('first ' + await n());
      await page.click('[data-act="clients-more"]'); if (await n() !== 60) throw new Error('then ' + await n());
      const who = page.locator('#clients-list a.row').nth(44); await who.scrollIntoViewIfNeeded(); const y = await place(); if (y < 600) throw new Error('not scrolled: ' + y);
      await who.click(); await page.waitForSelector('.who h1'); if (await place() > 0) throw new Error('the customer does not open at the top');
      await page.click('#view .back'); await page.waitForSelector('#clients-list a.row'); const y2 = await place(); if (await n() !== 60 || Math.abs(y2 - y) > 4) throw new Error(`${await n()} rows, at ${y2} instead of ${y}`);
      await page.fill('#clients-q', 'nadia'); await page.waitForFunction(() => document.querySelectorAll('#clients-list a.row').length < 5, null, { timeout: 3000 });
      await page.fill('#clients-q', ''); await page.click('#tabs a[href="#home"]'); await page.waitForSelector('.money'); await page.click('#tabs a[href="#clients"]'); await page.waitForSelector('#clients-list a.row');
      if (await n() !== 30 || await place() > 0) throw new Error('a tab does not start at the top: ' + await n() + ' rows');
    });
    await check('a regular customer: ten operations, the others in the history', async () => {
      await page.locator('#clients-list a.row').first().click(); await page.waitForSelector('.who h1'); const name = await page.locator('.who h1').innerText();
      if (await page.locator('#view .list a.row').count() !== 10) throw new Error('rows'); await page.click('#view [data-act="go-sales"]'); await page.waitForSelector('#sales-list a.row');
      if (await page.inputValue('#sales-q') !== name || await page.locator('#sales-list a.row').count() <= 10) throw new Error('history not filtered on ' + name);
      await page.fill('#sales-q', ''); await page.evaluate(() => { location.hash = '#home'; }); await page.waitForSelector('.money');
    });
    // another phone, with nothing but the link
    const url2 = await newQr('1800');
    const { ctx: ctx2, page: cust } = await (async () => {
      const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'fr-FR' }); c.setDefaultTimeout(10000);
      await attachMocks(c, db, hub); const p = await c.newPage(); watch(p, 'phone2'); return { ctx: c, page: p };
    })();
    await check('two phones: the other phone opens the order, the merchant sees it', async () => {
      await cust.goto(url2); await cust.waitForSelector('#b-pay'); if (!/1[\s\u202f\u00a0]?800/.test(await cust.locator('.total').innerText())) throw new Error('amount');
      await page.waitForSelector('.live.open', { timeout: 5000 });
    });
    await check('two phones: paid there, green here, and the customer is told so', async () => {
      await cust.fill('#f-name', 'Samir Kaci'); await cust.click('#b-pay');
      await page.waitForSelector('.paid-screen.celebrate', { timeout: 8000 }); await expectText('.paid-screen', /Samir Kaci/);
      await cust.waitForSelector('.sent.ok', { timeout: 6000 });
    });
    await check('receipt: a picture marked as a demonstration', async () => {
      const [file] = await Promise.all([cust.waitForEvent('download'), cust.click('#b-save')]);
      const buf = fs.readFileSync(await file.path());
      if (!/^nexapay-demo-PR-\d+\.png$/.test(file.suggestedFilename()) || buf.readUInt32BE(16) !== 1080 || buf.length < 20000) throw new Error(file.suggestedFilename() + ' ' + buf.length);
      fs.copyFileSync(await file.path(), path.join(OUT, 'demo-receipt.png'));
    });
    // the merchant's app is closed: say so, never pretend
    const url3 = await newQr('900');
    await page.goto('about:blank');
    await check('two phones: merchant away, the page says so and offers another try', async () => {
      await cust.goto(url3); await cust.waitForSelector('#b-pay'); await cust.fill('#f-name', 'Samir Kaci'); await cust.click('#b-pay');
      await cust.waitForSelector('.sent.no', { timeout: 10000 }); await cust.waitForSelector('#b-again');
      if (/a été informé/.test(await cust.locator('.result').innerText())) throw new Error('claims the merchant was told');
    });
    await cust.goto('about:blank'); await page.goto(`http://localhost:${PORT}/index.html`); await page.waitForSelector('.money', { timeout: 6000 });
    const url4 = await newQr('700');
    await check('two phones: the merchant’s phone slept or reloaded, the payment arrives by itself when it is back on Home', async () => {
      await cust.goto(url4); await cust.waitForSelector('#b-pay'); await cust.fill('#f-name', 'Samir Kaci'); await page.waitForSelector('.live.open', { timeout: 5000 });
      await page.goto('about:blank'); await cust.click('#b-pay'); await cust.waitForSelector('.sent'); if (await cust.locator('.sent.ok').count()) throw new Error('told too early');
      await page.goto(`http://localhost:${PORT}/index.html#home`); await page.waitForSelector('.money', { timeout: 6000 });
      await cust.waitForSelector('.sent.ok', { timeout: 6000 }); if (await cust.locator('#b-again').count()) throw new Error('still offers another try');
      await expectText('#toasts', /700/); if (await page.locator('.qr-box').count()) throw new Error('left Home');
    });
    const url5 = await newQr('600');
    await check('two phones: taken in cash while the customer’s page is open, the page says so by itself', async () => {
      await cust.goto(url5); await cust.waitForSelector('#b-pay'); await page.waitForSelector('.live.open', { timeout: 5000 });
      await page.click('[data-act="mark-paid"]'); await page.waitForTimeout(300); const go = page.locator('#mp-go'); if (await go.count()) await go.click(); await page.waitForSelector('.paid-screen', { timeout: 5000 });
      await cust.waitForSelector('.result', { timeout: 5000 }); if (await cust.locator('#b-pay').count() || !/Déjà réglé/.test(await cust.locator('.result').innerText())) throw new Error(await cust.locator('.result').innerText());
    });
    await ctx2.close();
    await page.goto(`http://localhost:${PORT}/index.html`);
    await check('demo: still there after closing the app', async () => { await page.waitForSelector('.money', { timeout: 6000 }); await page.waitForSelector('[data-act="demo-menu"]'); const n = (await saved()).tables.orders.filter(o => o.status === 'pending' && o.amount === 900).length; if (n !== 1) throw new Error(n); });
    await check('demo: a payment made while the app was closed arrives when it opens', async () => {
      await page.goto('about:blank');
      const p2 = await ctx.newPage(); watch(p2, 'same-browser');
      await p2.goto(url3); await p2.waitForSelector('#b-pay'); await p2.fill('#f-name', 'Lyna Amrane'); await p2.click('#b-pay');
      await p2.waitForFunction(() => /rouvrant/.test((document.querySelector('#sent') || {}).innerText || ''), null, { timeout: 10000 }); await p2.close();
      await page.goto(`http://localhost:${PORT}/index.html`); await page.waitForSelector('.money', { timeout: 6000 }); await page.waitForTimeout(400);
      const o = (await saved()).tables.orders.find(x => x.amount === 900 && x.customer_name === 'Lyna Amrane'); if (!o || o.status !== 'paid') throw new Error(JSON.stringify(o));
    });
    await check('demo menu: another activity, in English too, with its own names', async () => {
      await page.click('[data-act="demo-menu"]'); await page.waitForSelector('.modal [data-act="demo-type"]');
      const bad = (await lowContrast(page, '.modal *')).concat(await smallTargets(), await iconless()); if (bad.length) throw new Error(bad.join(' | '));
      await page.click('[data-act="demo-type"][data-t="digital"]'); await page.waitForFunction(() => /Atlas Formations/.test(document.querySelector('#view').innerText), null, { timeout: 6000 });
      await page.evaluate(() => { location.hash = '#more'; }); await page.click('[data-act="lang"][data-l="en"]');
      await page.evaluate(() => { location.hash = '#catalog'; }); await page.waitForFunction(() => /Excel video course/.test(document.querySelector('#view').innerText), null, { timeout: 4000 });
      await page.evaluate(() => { location.hash = '#more'; }); await page.click('[data-act="lang"][data-l="fr"]');
    });
    await check('demo: leaving goes back to the welcome screen and erases it', async () => {
      await page.click('[data-act="demo-menu"]'); await page.click('[data-act="demo-quit"]'); await page.waitForSelector('.wel [data-act="demo-start"]', { timeout: 5000 });
      if (await saved()) throw new Error('demo still saved');
    });
    await check('demo: opens straight from a shared link', async () => {
      await page.goto('about:blank'); await page.goto(`http://localhost:${PORT}/index.html#demo`); await page.waitForSelector('.money', { timeout: 6000 });
    });
    await check('demo: a customer pays by themself while Home is open', async () => {
      await page.evaluate(() => localStorage.removeItem('nx_demo')); await page.goto('about:blank');
      const p3 = await ctx.newPage(); watch(p3, 'visitor'); await p3.clock.install();
      await p3.goto(`http://localhost:${PORT}/index.html#demo`); await p3.waitForSelector('.money', { timeout: 6000 }); await p3.waitForTimeout(300);
      const paid = () => p3.evaluate(() => JSON.parse(localStorage.getItem('nx_demo')).tables.orders.filter(o => o.status === 'paid').length), n0 = await paid();
      await p3.clock.fastForward(17000); await p3.waitForSelector('.toast', { timeout: 4000 }); await p3.clock.runFor(400);
      if (await paid() !== n0 + 1) throw new Error(n0 + ' -> ' + await paid()); await p3.close();
    });
  };

  // no internet at all: the installed app opens and its demo works from start to end; the icon's shortcuts; a network that does not answer
  const offlineBody = async () => {
    const root = `http://localhost:${PORT}/`, swText = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), kept = () => page.evaluate(async () => { const c = await caches.open((await caches.keys())[0]); return (await c.keys()).map(r => r.url); });
    const refused = /ERR_INTERNET_DISCONNECTED|ERR_FAILED|Failed to fetch|WebSocket connection/; // what a browser writes by itself when the network is cut
    await page.goto('about:blank'); await page.goto(root + 'index.html#demo'); await page.waitForSelector('.money', { timeout: 6000 });
    await check('offline: everything the app needs is kept at the first visit', async () => {
      await page.waitForFunction(async () => { const r = await navigator.serviceWorker.getRegistration(); return r && r.active && r.active.state === 'activated' && navigator.serviceWorker.controller; }, null, { timeout: 8000 });
      const has = await kept(), local = [...swText.match(/const SHELL = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map(m => new URL(m[1], root).href), libs = [...swText.match(/const LIBS = \[([^\]]+)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
      const miss = local.concat(libs).filter(u => !has.includes(u)); if (miss.length || libs.length !== 2) throw new Error('missing: ' + miss.join(' '));
      const used = ['index.html', 'pay.html'].flatMap(f => [...fs.readFileSync(path.join(ROOT, f), 'utf8').matchAll(/(?:<script src=|loadScript\(|\.src = )["']([^"']+)["']/g)].map(m => new URL(m[1], root).href));
      const forgotten = [...new Set(used)].filter(u => !has.includes(u)); if (forgotten.length || used.length < 6) throw new Error('used but not kept: ' + forgotten.join(' ') + ' of ' + used.length);
    });
    await check('manifest: shortcuts and pictures exist, with the sizes it says', async () => {
      const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8')), out = [];
      const png = b => [b.readUInt32BE(16), b.readUInt32BE(20)], jpg = b => { let i = 2; while (i < b.length) { const k = b[i + 1], n = b.readUInt16BE(i + 2); if (k >= 0xC0 && k <= 0xC3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + n; } return []; };
      for (const x of m.icons.concat(m.screenshots, m.shortcuts.flatMap(k => k.icons))) { const b = fs.readFileSync(path.join(ROOT, x.src)), size = (x.type === 'image/png' ? png : jpg)(b).join('x'); if (size !== x.sizes) out.push(x.src + ' is ' + size); }
      if (m.shortcuts.length !== 3) out.push('shortcuts ' + m.shortcuts.length); if (out.length) throw new Error(out.join(' | '));
      for (const [k, sel] of m.shortcuts.map((x, i) => [x, ['#d-amount', '.debt, .kpis, #view .sheet', '.day-head, .order-row, #view .row'][i]])) {
        await page.goto('about:blank'); await page.goto(new URL(k.url, root).href); await page.waitForSelector('#view h1', { timeout: 6000 }); await page.waitForSelector(sel, { timeout: 4000 });
        const at = await page.evaluate(() => location.hash); if (at !== '#' + k.url.split('#')[1]) throw new Error(k.name + ' opened ' + at);
      }
    });
    const before = errors.length;
    await ctx.setOffline(true);
    await check('offline: the app opens again on its demo', async () => {
      await page.goto('about:blank'); await page.goto(root + 'index.html'); await page.waitForSelector('.money', { timeout: 6000 }); await expectText('.hello, #view h1', /Maison Lina/);
      if (await page.evaluate(() => navigator.onLine)) throw new Error('the network is not cut'); if (!await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check('16px "Readex Pro"')))) throw new Error('the font is missing');
    });
    await shot('home');
    await check('offline: a QR, the customer page, a payment', async () => {
      await page.evaluate(() => { location.hash = '#new'; }); await page.waitForSelector('#d-amount'); await page.fill('#d-amount', '2500'); await page.click('[data-act="create"]'); await page.waitForSelector('.qr-box svg');
      await page.click('[data-act="client-view"]'); const f = page.frameLocator('.cv iframe'); await f.locator('#b-pay').click({ timeout: 6000 }); await f.locator('.result h1.ok').waitFor({ timeout: 6000 });
      await page.waitForSelector('.paid-screen.celebrate', { timeout: 6000 });
    });
    await shot('paid');
    await check('offline: the receipt is drawn', async () => {
      await page.click('.paid-screen [data-act="receipt"]'); await page.waitForSelector('.modal .rc-pic img', { timeout: 6000 }); await page.click('.modal [data-act="close-sheet"]');
    });
    await check('offline: Arabic too, with its letters', async () => {
      await page.evaluate(() => { location.hash = '#more'; }); await page.click('[data-act="lang"][data-l="ar"]'); await page.waitForFunction(() => document.documentElement.dir === 'rtl', null, { timeout: 5000 });
      if (!await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check('16px "Readex Pro"', 'نص')))) throw new Error('the Arabic font is missing');
      await page.click('[data-act="lang"][data-l="fr"]'); await page.waitForFunction(() => document.documentElement.dir === 'ltr');
    });
    await check('offline: the team console is not kept on the phone', async () => {
      if ((await kept()).some(u => /admin/.test(u))) throw new Error('kept'); let opened = true; const p = await ctx.newPage(); try { await p.goto(root + 'admin.html'); } catch (_) { opened = false; } await p.close(); if (opened) throw new Error('opened without a network');
    });
    await ctx.setOffline(false);
    errors.splice(before).filter(e => !refused.test(e)).forEach(e => errors.push(e));
    await check('the secret code of an order is not kept on the phone', async () => {
      const p = await ctx.newPage(); watch(p, 'customer'); await p.goto(root + 'pay.html?c=' + 'a'.repeat(32)); await p.waitForSelector('#demo'); await p.waitForTimeout(500); await p.close();
      const bad = (await kept()).filter(u => /[?#]/.test(u)); if (bad.length) throw new Error(bad.join(' '));
    });
    await check('a network that does not answer: the kept copy opens after 4 seconds', async () => {
      await page.goto('about:blank'); await ctx.route(root + '**', () => { /* never answered */ }); const t0 = Date.now();
      await page.goto(root); await page.waitForSelector('.money', { timeout: 14000 }); const s = (Date.now() - t0) / 1000; if (s < 3.5 || s > 6.5) throw new Error(s + ' s'); await ctx.unroute(root + '**');
    });
  };

  // a business with very large amounts: on every screen, on a normal and on a small phone, no figure is cut or leaves its card
  const bigAmounts = async () => {
    const most = 9990000; db.orders.forEach(o => { o.amount = Math.min(most, o.amount * 60); }); db.products.forEach(p => { p.price = Math.min(most, p.price * 60); });
    await page.reload(); await page.waitForSelector('.money', { timeout: 6000 });
    const one = f => (db.orders.find(f) || {}).id, best = db.customers.map(c => [c.id, db.orders.filter(o => o.customer_id === c.id).length]).sort((a, b) => b[1] - a[1])[0][0], pend = one(o => o.status === 'pending');
    const screens = ['home', 'new', 'sales', 'order/' + one(o => o.status === 'paid'), 'order/' + pend, 'qr/' + pend, 'clients', 'client/' + best, 'stock', 'analysis', 'analysis/charts', 'credits', 'income', 'more', 'profile'], bad = [];
    for (const w of [390, 320]) {
      await page.setViewportSize({ width: w, height: 760 });
      for (const h of screens) {
        await page.evaluate(x => { location.hash = '#' + x; }, h); await page.waitForTimeout(h === 'home' ? 900 : 200); // the Home figure counts up to its value
        bad.push(...(await page.evaluate(w => {
          const out = [], free = '.chart, .tbl, .chips, .pchips, .sr, svg'; if (document.documentElement.scrollWidth > w) out.push('page ' + document.documentElement.scrollWidth);
          document.querySelectorAll('#app *').forEach(e => {
            const c = getComputedStyle(e); if (!e.clientWidth || e.scrollWidth <= e.clientWidth + 1 || c.overflowX === 'visible' || e.closest(free)) return;
            if (c.textOverflow !== 'ellipsis' || /\d[\d\s,.]* DZD|DZD \d/.test(e.innerText)) out.push('cut: ' + e.innerText.trim().slice(0, 40));
          });
          document.querySelectorAll('.card, .sheet, .kpi, .stats3>div, .money').forEach(b => { const box = b.getBoundingClientRect(); b.querySelectorAll('*').forEach(e => {
            if (e.children.length || !e.textContent.trim() || e.closest(free)) return; const r = e.getBoundingClientRect(); if (r.width && (r.right > box.right + 1 || r.left < box.left - 1)) out.push('out of its card: ' + e.textContent.trim().slice(0, 40)); }); });
          return [...new Set(out)].slice(0, 3);
        }, w)).concat(await spills()).map(x => `${w} ${h.split('/')[0]} ${x}`));
      }
    }
    await page.setViewportSize({ width: 390, height: 844 }); if (bad.length) throw new Error(bad.join(' | '));
  };

  // the customer page in each of its states, on a 320 px phone: the whole test card is seen, nothing cut, nothing too small to touch
  const payStates = async () => {
    const at = ms => new Date(Date.now() + ms).toISOString(), base = db.orders.find(o => o.status === 'pending'), bad = [], p = await ctx.newPage(); watch(p, 'states'); await p.setViewportSize({ width: 320, height: 640 });
    const states = { open: { kind: 'order', quantity: 12, expires_at: at(716e5), due_at: null }, late: { kind: 'invoice', due_at: at(-5 * 864e5), expires_at: null }, paid: { status: 'paid', resolved_at: at(-6e5), method: 'card_simulation' },
      failed: { status: 'failed', resolved_at: at(-6e5), method: 'card_simulation' }, expired: { status: 'expired', resolved_at: at(-6e5), expires_at: at(-6e5) }, canceled: { status: 'canceled', canceled_by: 'merchant', cancel_reason: 'merchant', resolved_at: at(-6e5) }, unknown: null };
    for (const [k, o] of Object.entries(states)) {
      const code = crypto.randomBytes(16).toString('hex'); if (o) db.orders.push(Object.assign({}, base, { id: crypto.randomUUID(), seq: 5000 + db.orders.length, ref_no: 'CMD-5' + db.orders.length, code, amount: 9990000 }, o));
      await p.goto(`http://localhost:${PORT}/pay.html?c=${code}`); await p.waitForSelector('main h1, main .total', { timeout: 6000 }); await p.waitForTimeout(250);
      bad.push(...(await p.evaluate(() => {
        const out = [], n = document.querySelector('.tc-num'), hold = document.querySelector('.tc-bottom'); if (document.documentElement.scrollWidth > 320) out.push('sideways ' + document.documentElement.scrollWidth);
        for (const e of [n, hold]) if (e) { const r = e.getBoundingClientRect(), c = e.closest('.test-card').getBoundingClientRect(), t = document.createRange(); t.selectNodeContents(e); if (t.getBoundingClientRect().right > c.right - 8 || r.bottom > c.bottom - 6) out.push('test card cut: ' + e.className); }
        document.querySelectorAll('button, main a').forEach(e => { const r = e.getBoundingClientRect(); if (r.width && (r.height < 43.5 || r.width < 43.5) && !e.closest('p')) out.push('small: ' + e.textContent.trim().slice(0, 20)); });
        return out;
      })).concat(await spills(p, 'body *')).map(x => k + ' ' + x));
      if (k === 'open' && !await p.locator('.tc-num').count()) bad.push('no test card');
    }
    await p.close(); if (bad.length) throw new Error(bad.join(' | '));
  };

  // a small phone: getting paid needs no scrolling, and nothing touches in the product tiles
  const smallPhone = async (width, height) => {
    await page.setViewportSize({ width, height }); await page.evaluate(() => { location.hash = '#home'; }); await page.waitForTimeout(150);
    await page.evaluate(() => { location.hash = '#new'; }); await page.waitForSelector('.ptile'); await page.waitForTimeout(400);
    const seen = () => page.evaluate(width => {
      const r = e => e.getBoundingClientRect(), go = r(document.querySelector('.go-btn')), top = document.elementFromPoint(go.x + go.width / 2, go.y + go.height / 2), out = [];
      if (go.bottom > r(document.querySelector('.tab .pill')).top || !top || !top.closest('.go-btn')) out.push('main button hidden: ' + Math.round(go.bottom));
      if (document.documentElement.scrollWidth > width) out.push('wider than the screen'); // not innerWidth: it grows with a page that is too wide
      document.querySelectorAll('.ptile').forEach(t => {
        const box = r(t), row = t.querySelector('.pend'), pic = row && row.querySelector('svg');
        t.querySelectorAll('.pp').forEach(p => { if (r(p).right > box.right - 3 || r(p).left < box.left + 3) out.push('price out of its tile: ' + p.textContent); });
        if (pic && r(pic).top < r(row).bottom - 1) { const a = r(row.querySelector('.pp')), b = r(pic); if (Math.min(a.right, b.right) > Math.max(a.left, b.left)) out.push('icon on the price: ' + t.textContent); }
      });
      return out;
    }, width);
    const bad = await seen(); await page.locator('.ptile').first().click(); await page.waitForTimeout(200); bad.push(...(await seen()).map(x => 'chosen: ' + x)); await page.locator('.ptile').first().click();
    if (bad.length) throw new Error(width + 'x' + height + ' ' + bad.join(' | '));
  };

  // the whole app from right to left, in the demo: no French left, nothing cut, and a payment from start to end
  const arabicBody = async () => {
    const root = `http://localhost:${PORT}/`;
    // Latin words on the screen that are not names, references or languages
    const foreign = (p = page, sel = 'body') => p.evaluate(sel => {
      const fine = /^(NexaPay|Maison|Lina|PDF|CMD|FAC|CCP|CVV|TEST|Safari|iPhone|English|Français)$/, out = [];
      const w = document.createTreeWalker(document.querySelector(sel), NodeFilter.SHOW_TEXT);
      for (let n; (n = w.nextNode());) {
        const e = n.parentElement; if (/^(SCRIPT|STYLE|TEXTAREA)$/.test(e.tagName) || !e.getClientRects().length) continue;
        (n.data.match(/[A-Za-zÀ-ÿ]{3,}/g) || []).forEach(x => { if (!fine.test(x)) out.push(x + ' in "' + n.data.trim().slice(0, 40) + '"'); });
      }
      return [...new Set(out)].slice(0, 6);
    }, sel);
    // Arabic letters go lower than Latin ones: where a text can be cut, its lines must be tall
    const cut = () => page.evaluate(() => [...document.querySelectorAll('#app *, .modal *')].filter(e => [...e.childNodes].some(n => n.nodeType === 3 && /[\u0600-\u06ff]/.test(n.data)) && e.getClientRects().length && !e.closest('.sr')
      && getComputedStyle(e).overflowY === 'hidden' && parseFloat(getComputedStyle(e).lineHeight) < 1.55 * parseFloat(getComputedStyle(e).fontSize)).map(e => e.className + ' "' + e.textContent.trim().slice(0, 24) + '"').slice(0, 5));
    const good = async sel => { const bad = (await lowContrast(page, sel)).concat(await smallTargets(), await iconless(), await foreign(page, sel && '.modal'), await cut()); if (bad.length) throw new Error(bad.join(' | ')); };
    const to = async h => { await page.evaluate(x => { location.hash = '#' + x; }, h); await page.waitForTimeout(420); };

    await check('arabic: a phone in Arabic opens the app in Arabic, from right to left', async () => {
      await page.evaluate(() => localStorage.clear()); await page.goto(root + 'index.html'); await page.waitForSelector('.wel');
      const d = await page.evaluate(() => document.documentElement.lang + ' ' + document.documentElement.dir); if (d !== 'ar rtl') throw new Error(d);
      await expectText('.wel h1', /اقبض أموالك/); await good();
    });
    await shot('welcome');
    await page.click('[data-act="demo-start"]'); await page.waitForSelector('.money', { timeout: 6000 }); await page.waitForTimeout(900);
    await check('arabic: Home greets, and the week runs from right to left', async () => {
      await expectText('.hello, #view h1', /مرحبا/);
      const x = await page.evaluate(() => [...document.querySelectorAll('.week text.day')].map(e => e.getBoundingClientRect().x)); if (x.length !== 7 || !(x[0] > x[6])) throw new Error(x.join());
    });
    for (const h of ['home', 'new', 'stock', 'clients', 'analysis', 'analysis/charts', 'more', 'sales', 'credits', 'income', 'profile', 'help']) {
      await check('arabic #' + h + ': no French, nothing cut, readable, targets, icons, no overflow', async () => { await to(h); await good(); await noOverflow(); await hiddenScroll(); });
      if (['home', 'analysis', 'credits'].includes(h)) await shot(h);
    }
    await check('arabic: the customers have Arabic names, and dates read day first', async () => {
      await to('clients'); await expectText('#view', /أمين بلقاسم/);
      await to('analysis/charts'); await page.click('[data-act="period"][data-d="90"]'); await page.waitForTimeout(200);
      const x = await page.evaluate(() => [...document.querySelectorAll('.chart .axis')].map(e => e.textContent).filter(t => /\//.test(t))); if (!x.length || x.some(t => !/^\d+\/\d+$/.test(t))) throw new Error(JSON.stringify(x));
      const seen = await page.evaluate(() => { const r = [...document.querySelectorAll('.chart svg')].flatMap(v => [...v.querySelectorAll('text.axis')].filter(t => t.getAttribute('text-anchor') === 'middle').map(t => t.getBoundingClientRect()).sort((a, b) => a.x - b.x).map((b, i, l) => (i && b.x < l[i - 1].right ? 1 : 0))); return r.reduce((a, b) => a + b, 0); });
      if (seen) throw new Error(seen + ' chart labels touch');
    });

    // a payment, typed with Arabic digits
    const newLink = async (amount, later) => {
      await to('new'); await page.fill('#d-amount', amount);
      if (later) {
        await page.click('[data-act="more-opts"]'); await page.click('[data-act="kind"][data-k="order"]'); await page.click('[data-act="create"]');
        const at = await page.evaluate(() => { const e = document.querySelector('#d-err'); return e && e.previousElementSibling.id + ' ' + document.activeElement.id + ' ' + document.activeElement.getAttribute('aria-invalid'); });
        if (at !== 'd-label d-label true') throw new Error('the missing name is not pointed at: ' + at);
        await page.fill('#d-label', 'توصيل'); if (await page.locator('#d-err').count()) throw new Error('message still there while typing');
      }
      await page.click('[data-act="create"]'); await page.waitForFunction(() => location.hash.startsWith('#qr/')); await page.waitForSelector('.qr-box svg');
      return (await page.locator('[data-act="copy"]').first().getAttribute('data-url')).replace(/^https?:\/\/[^/]+/, `http://localhost:${PORT}`);
    };
    await check('arabic: an amount typed ٢٥٠٠ is 2 500', async () => { await to('new'); await page.fill('#d-amount', '٢٥٠٠'); const v = await page.inputValue('#d-amount'); if (v.replace(/\D/g, '') !== '2500') throw new Error(v); });
    const url = await newLink('٢٥٠٠');
    await check('arabic: QR screen', async () => { await good(); await noOverflow(); }); await shot('qr');
    await page.click('[data-act="client-view"]'); const frame = page.frameLocator('.cv iframe');
    await check('arabic: the customer page speaks Arabic too, and pays', async () => {
      await frame.locator('#b-pay').waitFor({ timeout: 6000 }); if (!/عرض تجريبي/.test(await frame.locator('#demo').innerText())) throw new Error('no banner');
      await frame.locator('#b-pay').click(); await page.waitForSelector('.paid-screen.celebrate', { timeout: 8000 }); await expectText('.paid-screen', /دفعها/); await good();
    });
    await shot('paid');
    const url2 = await newLink('900', true), cust = await ctx.newPage(); watch(cust, 'customer');
    await check('arabic: giving up asks for the name in its own sheet, then tells the merchant', async () => {
      await cust.goto(url2); await cust.waitForSelector('#b-cancel'); const left = await foreign(cust); if (left.length) throw new Error(left.join(' | '));
      await cust.fill('#f-phone', '05'); await cust.click('#b-cancel'); await cust.waitForSelector('#c-name'); await cust.click('#c-yes');
      if (!(await cust.locator('#e-cname').innerText()).trim()) throw new Error('no word about the missing name');
      await cust.fill('#c-name', 'كريم لعيب'); await cust.click('.reason >> nth=0'); await cust.click('#c-yes');
      await cust.waitForSelector('.result h1', { timeout: 6000 }); if (!/أُلغي/.test(await cust.locator('.result h1').innerText())) throw new Error(await cust.locator('.result h1').innerText());
      await page.waitForFunction(() => { const o = JSON.parse(localStorage.getItem('nx_demo')).tables.orders; return o.some(x => x.amount === 900 && x.status === 'canceled' && x.cancel_reason === 'price'); }, null, { timeout: 5000 });
    });
    await cust.close();

    // the bank file: in French, with the Arabic names; its check page opens in this browser
    await to('income'); await page.click('[data-act="inc-share"]'); await page.check('#inc-ok'); await page.click('#inc-go'); await page.waitForSelector('.modal [data-act="inc-pdf"]');
    await check('arabic: the bank PDF carries the Arabic names', async () => {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.modal [data-act="inc-pdf"]')]), pdf = fs.readFileSync(await dl.path(), 'latin1');
      const hex = x => [...x].map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('');
      if (!pdf.startsWith('%PDF-1.4') || !pdf.includes('/ImageMask true') || !pdf.includes(hex('وهران')) || !pdf.includes('Dossier de revenus')) throw new Error('missing');
      const at = Number(pdf.match(/startxref\n(\d+)/)[1]); if (!pdf.slice(at).startsWith('xref')) throw new Error('broken table of contents');
    });
    await check('arabic: the file can be checked in this browser', async () => {
      await page.waitForTimeout(350); const [bank] = await Promise.all([ctx.waitForEvent('page'), page.locator('.modal a[target="_blank"]').click()]); watch(bank, 'bank');
      await bank.waitForSelector('.result h1, .result h2', { timeout: 6000 }); if (!/ملف صالح/.test(await bank.locator('#main').innerText())) throw new Error((await bank.locator('#main').innerText()).slice(0, 80)); await bank.close();
    });
    await page.click('.modal [data-act="close-sheet"]'); await page.waitForTimeout(300);

    await check('arabic: back to French, the names come back in Latin letters; and to Arabic again', async () => {
      await to('more'); await page.click('[data-act="lang"][data-l="fr"]'); await page.waitForFunction(() => document.documentElement.dir === 'ltr'); await to('clients'); await expectText('#view', /Amine Belkacem/);
      const ar = await page.evaluate(() => /[\u0600-\u06ff]{2,}/.test(document.querySelector('#view').innerText.replace('كريم لعيب', ''))); if (ar) throw new Error('Arabic left');
      await to('more'); await page.click('[data-act="lang"][data-l="ar"]'); await page.waitForFunction(() => document.documentElement.dir === 'rtl'); await to('clients'); await expectText('#view', /أمين بلقاسم/);
    });
    await check('arabic: dark theme stays readable', async () => { await to('more'); await page.click('[data-act="theme"][data-v="dark"]'); await page.waitForTimeout(500); for (const h of ['home', 'new', 'analysis', 'credits']) { await to(h); await good(); } });
    await shot('dark');
    await check('arabic: small phones', async () => { await smallPhone(360, 640); await smallPhone(320, 568); await page.setViewportSize({ width: 390, height: 844 }); });
  };

  const body = async () => {
  if (scenario === 'admin') return adminBody();
  await page.goto(`http://localhost:${PORT}/index.html`);
  await page.evaluate(l => localStorage.setItem('nx_lang', l), lang);
  await page.reload();
  const FR = lang === 'fr';

  if (scenario === 'demo') return demoBody();
  if (scenario === 'offline') return offlineBody();
  if (scenario === 'arabic') return arabicBody();

  // ---- welcome screen, then sign in
  await page.waitForSelector('.wel [data-act="demo-start"]');
  await check('welcome: demo first, then account, then sign-in; honest about being a prototype', async () => {
    const r = await page.$$eval('.wel-panel button', bs => bs.map(b => b.getAttribute('data-act') + ':' + (b.getAttribute('data-m') || '')));
    if (r.join() !== 'demo-start:,auth-mode:signup,auth-mode:login') throw new Error(r.join());
    await expectText('.wel-note', FR ? /aucun paiement réel/ : /no real payments/);
  });
  await check('welcome: readable, targets >= 44px, no overflow', async () => {
    const bad = (await lowContrast()).concat(await smallTargets()); if (bad.length) throw new Error(bad.join(' | '));
    await noOverflow();
  });
  await page.click('[data-act="auth-mode"][data-m="login"]');
  await page.waitForSelector('#a-email');
  await check('sign-in: a wrong password is explained in plain words', async () => {
    const before = errors.length;
    await page.fill('#a-email', 'marchand@example.invalid'); await page.fill('#a-pw', 'mauvais'); await page.click('[data-act="login"]');
    await page.waitForFunction(re => new RegExp(re).test(document.querySelector('#a-err').textContent), FR ? 'incorrect' : 'Wrong email', { timeout: 4000 })
      .catch(async () => { throw new Error(await page.locator('#a-err').innerText()); });
    errors.splice(before).filter(e => !/status of 400/.test(e)).forEach(e => errors.push(e)); // the refusal itself, logged by the browser
  });
  await check('sign-in: the password can be shown', async () => {
    await page.click('[data-act="pw-eye"]'); if (await page.getAttribute('#a-pw', 'type') !== 'text') throw new Error('still hidden');
    await page.click('[data-act="pw-eye"]'); if (await page.getAttribute('#a-pw', 'type') !== 'password') throw new Error('still shown');
  });
  await page.fill('#a-email', 'marchand@example.invalid');
  await page.fill('#a-pw', 'demo1234');
  await shot('login');
  await page.click('[data-act="login"]');

  if (scenario === 'new') {
    await check('new account: business type picker', async () => { await page.waitForSelector('[data-act="pick-type"], [data-act="set-type"]', { timeout: 6000 }); });
    await shot('type');
    await page.locator('[data-t="shop"]').first().click();
    await page.waitForSelector('.money', { timeout: 6000 });
    await check('empty home: slab, waiting card, latest payments with a tip', async () => {
      await digitsAre('.money .money-v', '0');
      await expectText('.money', FR ? /Reçu aujourd’hui[\s\S]*Cette semaine/ : /Received today[\s\S]*This week/);
      await expectText('.wait-card', FR ? /Aucun paiement en attente/ : /No payments waiting/);
      await expectText('.recent', FR ? /Pas encore de paiement/ : /No payments yet/);
      if (await page.locator('.getpaid').count()) throw new Error('big button still on Home');
    });
    await check('home: empty week bars', async () => {
      const hs = await page.$$eval('.money svg.week rect.bar', rs => rs.map(r => Number(r.getAttribute('height'))));
      if (hs.length !== 7 || hs.some(h => !(h <= 4))) throw new Error(JSON.stringify(hs));
    });
    await shot('home-empty');
    await go('#more-btn', '#more'); await go('nav.tiles a[href="#sales"]', '#sales');
    await check('empty history explains next step', async () => { await expectText('#view .empty', FR ? /Encaisser/ : /Get paid/); });
    await check('empty: drawings (history)', drawnEmpty);
    await shot('history-empty');
    await go('#tabs a[href="#stock"]', '#stock');
    await check('empty stock explains next step', async () => { await page.waitForSelector('#view .empty'); });
    await check('empty: drawings (stock)', drawnEmpty);
    await shot('stock-empty');
    await go('#tabs a[href="#clients"]', '#clients');
    await check('empty clients explains next step', async () => { await page.waitForSelector('#view .empty'); });
    await check('empty: drawings (clients)', drawnEmpty);
    await shot('clients-empty');
    await page.click('#more-btn');
    await check('no overflow (new account)', noOverflow);
    await check('long shop name fits', async () => {
      await go('.profile-card', '#profile');
      await page.fill('#p-name', 'Alimentation générale et quincaillerie des frères Benyahia, Oran');
      await page.click('[data-act="save-profile"]');
      await page.waitForTimeout(200);
      await go('#tabs a[href="#new"]', '#new');
      await page.fill('#d-amount', '1500');
      await page.click('[data-act="create"]');
      await page.waitForFunction(() => location.hash.startsWith('#qr/'));
      await page.waitForSelector('.qr-card', { timeout: 4000 });
      await noOverflow();
    });
    await shot('qr-long-name');
    await check('examples in an account: hundreds of rows arrive together, the screen is not drawn for each one', async () => {
      await page.click('.qr-top .close'); await page.waitForSelector('.money'); await page.evaluate(() => { location.hash = '#profile'; }); await page.waitForSelector('[data-act="seed"]'); await page.click('[data-act="seed"]');
      const n = await redraws(async () => { await page.click('#overlay .modal .btn:not(.sec):not(.ghost)'); await page.waitForFunction(() => location.hash === '#home', null, { timeout: 8000 }); await page.waitForSelector('.week-total'); await page.waitForTimeout(1500); });
      if (db.orders.length < 500 || n > db.orders.length / 8) throw new Error(`${n} redraws for ${db.orders.length} orders`);
      const got = db.orders.filter(o => o.status === 'paid' && new Date(o.resolved_at).toDateString() === new Date().toDateString()).reduce((t, o) => t + Number(o.amount), 0); await digitsAre('.money .money-v', String(got));
    });
    return;
  }

  if (scenario === 'services') {
    await page.waitForSelector('.money', { timeout: 6000 });
    await check('services home: received today + late invoice', async () => { await digitsAre('.money .money-v', '25000'); await expectText('.wait-card .tag-late', FR ? /1 en retard/ : /1 late/); });
    await check('services: 5 tabs, Services in 4th place', async () => {
      const r = await page.$$eval('#tabs a', as => as.map(a => [a.getAttribute('href'), a.innerText.trim()]));
      if (r.length !== 5 || r[3][0] !== '#catalog' || !/Services/.test(r[3][1]) || r.some(x => x[0] === '#stock')) throw new Error(JSON.stringify(r));
    });
    await check('home: money figure stays on one line', async () => {
      const r = await page.evaluate(() => { const e = document.querySelector('.money .money-v'); const fs = parseFloat(getComputedStyle(e).fontSize); return { sw: e.scrollWidth, cw: e.clientWidth, h: e.getBoundingClientRect().height, fs }; });
      if (r.sw > r.cw || r.h > r.fs * 1.4) throw new Error(JSON.stringify(r));
    });
    await shot('home');
    await go('#tabs a[href="#new"]', '#new');
    await page.click('[data-act="more-opts"]');
    await check('services: 2 ways to get paid (now / invoice)', async () => { const n = await page.locator('[data-act="kind"]').count(); if (n !== 2) throw new Error(n); });
    await page.locator('.ptile', { hasText: 'Heure' }).click();
    await check('services: hourly service shows an hours stepper', async () => { await page.waitForSelector('.stepper'); const v = await page.inputValue('#d-amount'); if (v.replace(/\D/g, '') !== '3000') throw new Error(v); });
    await check('services: nothing cut sideways', hiddenScroll);
    await shot('getpaid');
    await go('#tabs a[href="#catalog"]', '#catalog');
    await check('services catalogue is a tab (no back button)', async () => { await expectText('#view', /Logo/); if (await page.locator('#view .back').count()) throw new Error('back shown'); });
    await numbersBody(false);
    await check('services: very large amounts, nothing cut on any screen', bigAmounts);
    return;
  }

  if (scenario === 'numbers') return numbersBody(true);
  if (scenario === 'look') return lookBody();
  if (scenario === 'credit') return creditBody();
  if (scenario === 'comfort') return comfortBody();

  // ---- home: 3 things
  await page.waitForSelector('.money', { timeout: 6000 });
  await check('home: today counts up to 2 000', async () => { await digitsAre('.money .money-v', '2000'); }); // 1 200 + 800
  await check('home: today bar mint with its amount', async () => {
    const r = await page.evaluate(() => { const t = document.querySelector('.money svg.week rect.bar.today'), v = document.querySelector('.money svg.week text.today-v');
      return { n: document.querySelectorAll('.money svg.week rect.bar').length, today: document.querySelectorAll('.money svg.week rect.bar.today').length, fill: t && getComputedStyle(t).fill,
        v: v && v.textContent.replace(/\D/g, ''), title: document.querySelector('.money svg.week').getAttribute('aria-label') }; });
    if (r.n !== 7 || r.today !== 1 || r.fill !== 'rgb(111, 211, 255)' || r.v !== '2000' || r.title !== (FR ? 'Encaissé chaque jour cette semaine' : 'Received each day this week')) throw new Error(JSON.stringify(r));
  });
  await check('home: week total', async () => {
    // this week = every payment received since Monday
    const mon = new Date(); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    const exp = db.orders.filter(o => o.status === 'paid' && (Date.parse(o.resolved_at) || Date.parse(o.created_at)) >= +mon).reduce((a, o) => a + Number(o.amount), 0);
    const txt = await page.locator('.money .week-total').innerText();
    if (txt.replace(/\D/g, '') !== String(exp)) throw new Error(txt + ' vs ' + exp);
  });
  await check('home: waiting card', async () => {
    await expectText('.wait-card', FR ? /8[\s\u202f\u00a0]?400[\s\S]*2 paiements/ : /8,400[\s\S]*2 payments/);
    await expectText('.wait-card .tag-late', FR ? /1 en retard/ : /1 late/);
  });
  await check('home: comparison with last week (same days)', async () => {
    const now = Date.now(), mon = new Date(now); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    const prev = +mon - 7 * 864e5, when = o => Date.parse(o.resolved_at) || Date.parse(o.created_at);
    const lw = db.orders.filter(o => o.status === 'paid' && when(o) >= prev && when(o) < now - 7 * 864e5).reduce((a, o) => a + Number(o.amount), 0);
    const n = await page.locator('.money .week-delta').count();
    if (lw > 0 ? n !== 1 : n !== 0) throw new Error(JSON.stringify({ lw, n }));
    if (lw > 0) await expectText('.money .week-delta', FR ? /semaine dernière/ : /last week/);
  });
  await check('home: latest payments', async () => {
    const r = await page.evaluate(() => ({ n: document.querySelectorAll('#view .recent .row').length, first: (document.querySelector('#view .recent .row') || {}).textContent || '' }));
    if (r.n !== 3 || !/800/.test(r.first)) throw new Error(JSON.stringify(r));
  });
  await check('home: no big button (the middle tab is Encaisser)', async () => { if (await page.locator('.getpaid').count()) throw new Error('big button still there'); });
  await check('5 tabs in order', async () => {
    const hrefs = await page.$$eval('#tabs a', as => as.map(a => a.getAttribute('href')));
    if (hrefs.join() !== '#home,#clients,#new,#stock,#analysis') throw new Error(hrefs.join());
    await expectText('#tabs', FR ? /Accueil[\s\S]*Clients[\s\S]*Encaisser[\s\S]*Produits[\s\S]*Chiffres/ : /Home[\s\S]*Customers[\s\S]*Get paid[\s\S]*Products[\s\S]*Numbers/);
  });
  await check('middle tab is raised', async () => {
    const r = await page.evaluate(() => ({ pill: document.querySelector('#tabs a[href="#new"] .pill').getBoundingClientRect().top, bar: document.querySelector('#tabs').getBoundingClientRect().top }));
    if (!(r.pill < r.bar)) throw new Error(JSON.stringify(r));
  });
  await check('bell shows unread count', async () => {
    await expectText('#notif-btn .count', /^2$/);
    if (await page.locator('#more-btn .count').count()) throw new Error('count still on Plus');
  });
  await check('bell opens notifications', async () => {
    await page.click('#notif-btn'); await page.waitForSelector('.modal');
    await expectText('.modal h2', /Notifications/);
    await page.click('[data-act="close-sheet"]'); await page.waitForSelector('#overlay', { state: 'detached' });
  });
  if (FR) await check('sheet slides away when closed', async () => {
    await page.click('#notif-btn'); await page.waitForSelector('.modal');
    await page.click('[data-act="close-sheet"]');
    if (!(await page.locator('.overlay.closing').count())) throw new Error('no closing animation');
    await page.waitForTimeout(400);
    if (await page.locator('.overlay').count()) throw new Error('sheet still there');
  });
  await check('no animation on a live refresh', async () => {
    await page.waitForTimeout(600);
    const o = db.orders.find(x => x.status === 'pending' && x.kind === 'invoice');
    pushRealtime('orders', 'UPDATE', Object.assign({}, o, { description: 'mis à jour' }));
    await page.waitForTimeout(150);
    if (await page.evaluate(() => document.querySelector('#view').classList.contains('enter'))) throw new Error('entered again');
  });
  await check('home: no overflow', noOverflow);
  await check('home: touch targets >= 44px', async () => { const s = await smallTargets(); if (s.length) throw new Error(s.join(' | ')); });
  await check('home: every button has an icon', async () => { const s = await iconless(); if (s.length) throw new Error(s.join(' | ')); });
  await check('font: Readex Pro loaded', async () => {
    const r = await page.evaluate(async () => {
      await document.fonts.ready;
      const face = [...document.fonts].some(f => f.family.replace(/"/g, '') === 'Readex Pro' && f.status === 'loaded');
      const file = performance.getEntriesByType('resource').find(e => e.name.includes('fonts/readex-pro-latin-full.woff2'));
      return { face, check: document.fonts.check('600 16px "Readex Pro"'), status: file ? file.responseStatus : 'not requested' };
    });
    if (!r.face || !r.check || r.status !== 200) throw new Error(JSON.stringify(r));
  });
  await check('tokens: light background', async () => {
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    if (bg !== 'rgb(243, 246, 251)') throw new Error(bg);
  });
  await check('theme: dark from settings', async () => {
    await page.evaluate(() => localStorage.setItem('nx_theme', 'dark'));
    await page.reload(); await page.waitForSelector('#tabs a', { timeout: 6000 });
    const r = await page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, th: document.documentElement.dataset.theme,
      meta: (document.querySelector('meta[name="theme-color"]') || {}).content }));
    if (r.bg !== 'rgb(7, 16, 30)' || r.th !== 'dark' || String(r.meta).toUpperCase() !== '#07101E') throw new Error(JSON.stringify(r));
  });
  await page.waitForTimeout(900);
  await shot('home-dark');
  await check('theme: auto follows the phone', async () => {
    await page.evaluate(() => localStorage.setItem('nx_theme', 'auto'));
    await page.reload(); await page.waitForSelector('#tabs a', { timeout: 6000 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(7, 16, 30)', null, { timeout: 3000 });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(243, 246, 251)', null, { timeout: 3000 });
  });
  await check('logo: new mark', async () => {
    const r = await page.evaluate(() => ({ mint: ['currentColor', 'var(--logo)'].every((c, i) => { const p = document.querySelectorAll('.brand svg.nx path')[i]; return !!p && p.getAttribute('fill') === c; }) && !!document.querySelector('.brand svg.nx-word[aria-label="NexaPay"]') && !/M12\.5 12h7v24h-7z/.test(document.documentElement.outerHTML),
      old: /0B6B4D|8BEFC4|5143E0|2E2780/i.test(document.documentElement.outerHTML) }));
    if (!r.mint || r.old) throw new Error(JSON.stringify(r));
  });
  await check('icons: 512 png redrawn', async () => {
    const buf = fs.readFileSync(path.join(ROOT, 'icon-512.png'));
    const sha = b => crypto.createHash('sha256').update(b).digest('hex');
    const old = require('child_process').execSync('git show c9b7239:icon-512.png', { cwd: ROOT });
    if (buf.readUInt32BE(16) !== 512 || sha(buf) === sha(old)) throw new Error(JSON.stringify({ w: buf.readUInt32BE(16), same: sha(buf) === sha(old) }));
  });
  await check('tabs: Encaisser pill', async () => {
    // colours ease between themes: wait for the light value to settle
    await page.waitForFunction(() => { const p = document.querySelector('#tabs a[href="#new"] .pill'); return p && getComputedStyle(p).backgroundColor === 'rgb(21, 70, 200)'; }, null, { timeout: 2000 })
      .catch(async () => { throw new Error(await page.evaluate(() => { const p = document.querySelector('#tabs a[href="#new"] .pill'); return p ? getComputedStyle(p).backgroundColor : 'no .pill'; })); });
  });
  await shot('home');
  await check('home: see all history', async () => { await go('#view .see-all', '#sales'); await go('#tabs a[href="#home"]', '#home'); });
  await check('a reload starts the app once (one live channel)', async () => {
    resetJoins();
    await page.reload(); await page.waitForSelector('.money .money-v', { timeout: 6000 });
    await page.waitForTimeout(1000);
    if (realtimeJoins() !== 1) throw new Error('live channel joined ' + realtimeJoins() + ' times');
  });
  await check('count-up survives a live update', async () => {
    await page.reload(); await page.waitForSelector('.money .money-v', { timeout: 6000 });
    const base = db.orders.find(o => o.status === 'paid' && o.kind === 'quick');
    const o = Object.assign({}, base, { id: crypto.randomUUID(), ref_no: 'PR-0099', amount: 500, created_at: new Date().toISOString(), resolved_at: new Date().toISOString() });
    db.orders.unshift(o);
    // pushed until the live channel has joined (the same row twice changes nothing)
    for (let i = 0; i < 40; i++) {
      pushRealtime('orders', 'INSERT', o);
      if (await page.evaluate(() => document.querySelector('.money .money-v').textContent.replace(/\D/g, '') === '2500')) break;
      await page.waitForTimeout(100);
    }
    await digitsAre('.money .money-v', '2500', 4000);
  });

  // ---- waiting card -> history filtered on pending
  await check('waiting card opens history filtered on waiting', async () => {
    await page.click('.wait-card', { timeout: 4000 });
    await page.waitForFunction(() => location.hash === '#sales'); await expectText('#view h1', FR ? /Historique/ : /History/);
  });
  await shot('history-waiting');

  // ---- Get paid: step 1, the amount on the phone's own keyboard, products as an even grid
  await go('#tabs a[href="#new"]', '#new');
  await page.waitForSelector('#d-amount');
  await check('step bar shows step 1 of 2', async () => { await expectText('.stepbar', FR ? /1\s*Montant[\s\S]*2\s*QR/ : /1\s*Amount[\s\S]*2\s*QR/); });
  await check('amount not auto-focused on a touch screen (products stay in view)', async () => {
    const f = await page.evaluate(() => document.activeElement && document.activeElement.id); if (f === 'd-amount') throw new Error('focused');
  });
  await check('get paid: touch targets >= 44px', async () => { const s = await smallTargets(); if (s.length) throw new Error(s.join(' | ')); });
  await check('get paid: buttons have icons', async () => { const s = await iconless(); if (s.length) throw new Error(s.join(' | ')); });
  await shot('getpaid-step1');
  await check('no on-screen keypad: the phone keyboard types the amount', async () => {
    if (await page.locator('.keypad').count()) throw new Error('keypad still there');
    const r = await page.evaluate(() => { const e = document.querySelector('#d-amount'); return { mode: e.getAttribute('inputmode'), pattern: e.getAttribute('pattern'), go: e.getAttribute('enterkeyhint') }; });
    if (r.mode !== 'numeric' || r.pattern !== '[0-9]*' || r.go !== 'go') throw new Error(JSON.stringify(r));
  });
  await check('typing formats the amount', async () => {
    await page.fill('#d-amount', '1500'); await amountIs(/^1[\s\u202f\u00a0,]?500$/);
    await page.fill('#d-amount', ''); await page.focus('#d-amount'); await page.keyboard.type('25a00');
    await amountIs(FR ? /^2[\s\u202f\u00a0]500$/ : /^2,500$/);
  });
  await check('no leading zero', async () => { await page.fill('#d-amount', '0050'); await amountIs(/^50$/); });
  await check('grid: all 8 products in view, nothing hidden or scrolled', async () => {
    await page.evaluate(() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); });
    const r = await page.evaluate(() => {
      const g = document.querySelector('.pgrid'), bar = document.querySelector('#tabs').getBoundingClientRect().top, ts = [...document.querySelectorAll('.pgrid .ptile:not(.all)')];
      return { n: ts.length, all: document.querySelectorAll('.pgrid .ptile.all').length, low: ts.filter(t => t.getBoundingClientRect().bottom > bar).map(t => t.innerText.split('\n')[0]), sw: g && g.scrollWidth, cw: g && g.clientWidth };
    });
    if (r.n !== 8 || r.all !== 0 || r.low.length || r.sw > r.cw) throw new Error(JSON.stringify(r));
  });
  await check('grid: 3 even columns', async () => {
    const r = await page.$$eval('.pgrid .ptile', ts => ts.slice(0, 3).map(t => { const b = t.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.width)]; }));
    if (r.length !== 3 || r.some(x => Math.abs(x[0] - r[0][0]) > 1 || Math.abs(x[1] - r[0][1]) > 1)) throw new Error(JSON.stringify(r));
  });
  await check('long amount fits', async () => {
    await page.fill('#d-amount', '9999999999');
    const r = await page.evaluate(() => { const e = document.querySelector('#d-amount'); return { digits: e.value.replace(/\D/g, ''), sw: e.scrollWidth, cw: e.clientWidth }; });
    if (r.digits !== '99999999' || r.sw > r.cw) throw new Error(JSON.stringify(r));
    await noOverflow();
  });
  await shot('getpaid-long');
  await check('360 px phone: even grid, names on 2 lines at most', async () => {
    await page.setViewportSize({ width: 360, height: 740 }); await page.waitForTimeout(200);
    const r = await page.evaluate(() => {
      const ts = [...document.querySelectorAll('.pgrid .ptile')];
      return { w: document.documentElement.scrollWidth, widths: ts.slice(0, 3).map(t => Math.round(t.getBoundingClientRect().width)),
        tall: ts.map(t => t.querySelector('b')).filter(b => b && b.getBoundingClientRect().height > parseFloat(getComputedStyle(b).lineHeight) * 2 + 1).map(b => b.textContent) };
    });
    await shot('getpaid-360');
    await page.setViewportSize({ width: 390, height: 844 });
    if (r.w > 360 || new Set(r.widths).size !== 1 || r.tall.length) throw new Error(JSON.stringify(r));
  });
  // validation: too small
  await check('amount < 100 refused with a plain message', async () => {
    await page.fill('#d-amount', '50'); await page.click('[data-act="create"]'); await expectText('#d-err', /100/);
  });
  await check('more than 10 000 000 DZD (the database limit) is refused with a plain message', async () => {
    await page.fill('#d-amount', '10000001'); await page.click('[data-act="create"]'); await expectText('#d-err', /10[\s\u202f\u00a0,]?000[\s\u202f\u00a0,]?000/);
  });
  await check('Enter on the keyboard creates the QR, once even when pressed twice', async () => {
    await page.fill('#d-amount', '1500');
    const n0 = db.orders.length;
    // two presses before the first answer comes back (each on the field as it is on screen at that moment)
    await page.evaluate(() => { for (let k = 0; k < 2; k++) document.querySelector('#d-amount').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    await page.waitForFunction(() => location.hash.startsWith('#qr/'), null, { timeout: 6000 });
    await page.waitForTimeout(300);
    if (db.orders.length !== n0 + 1) throw new Error((db.orders.length - n0) + ' orders created');
  });
  // ---- step 2: QR
  await page.waitForFunction(() => location.hash.startsWith('#qr/'), null, { timeout: 6000 });
  await check('QR shown, step 2 active', async () => { await page.waitForSelector('.qr-box svg'); await expectText('.stepbar li.on', /2/); await expectText('#view', FR ? /Montrez ce QR au client/ : /Show this QR code to the customer/); });
  await check('QR: no overflow', noOverflow);
  await check('QR is full screen', async () => {
    await page.waitForSelector('.qr-card svg', { timeout: 4000 });
    const r = await page.evaluate(() => ({ top: getComputedStyle(document.querySelector('.top')).display, tabs: getComputedStyle(document.querySelector('#tabs')).display }));
    if (r.top !== 'none' || r.tabs !== 'none') throw new Error(JSON.stringify(r));
    await expectText('#view', /Épicerie Amel[\s\S]*1[\s\u202f\u00a0,]?500/);
  });
  await shot('getpaid-step2-qr');
  await check('back from QR restores tabs', async () => {
    await page.goBack(); await page.waitForFunction(() => location.hash.startsWith('#new'));
    const d = await page.evaluate(() => getComputedStyle(document.querySelector('#tabs')).display);
    if (d === 'none') throw new Error('tabs still hidden');
    await page.goForward(); await page.waitForFunction(() => location.hash.startsWith('#qr/'));
    await page.waitForSelector('[data-act="copy"]');
  });

  // ---- customer scans: pay.html on a second phone
  const code = await page.locator('[data-act="copy"]').first().getAttribute('data-url');
  const oscBeforePaid = await osc();
  const cust = await ctx.newPage(); watch(cust, 'pay');
  await cust.goto(code.replace(/^https?:\/\/[^/]+/, `http://localhost:${PORT}`));
  await cust.waitForSelector('#b-pay');
  await check('pay.html: demo banner + pill, no "secure payment" bank look', async () => {
    await expectText('#demo', FR ? /Démonstration/ : /Demo/, cust);
    await expectText('#pill', FR ? /Démonstration/ : /Demo/, cust);
    const txt = await cust.locator('body').innerText();
    if (/sécurisé|secure payment|Algérie Poste|CIB|Edahabia|BaridiMob/i.test(txt)) throw new Error('bank-like wording found');
  });
  await check('pay: drawn test card', async () => {
    await expectText('.test-card', /4242 4242 4242 4242[\s\S]*12\/30/, cust);
    await expectText('.test-card', /TEST/, cust);
  });
  await check('pay: no card inputs', async () => {
    const n = await cust.evaluate(() => document.querySelectorAll('input[id^="c-"], input[autocomplete^="cc-"]').length);
    if (n) throw new Error(n + ' card inputs');
  });
  await check('pay: font', async () => {
    const r = await cust.evaluate(async () => {
      await document.fonts.ready;
      const file = performance.getEntriesByType('resource').find(e => e.name.includes('fonts/readex-pro-latin-full.woff2'));
      return { check: document.fonts.check('600 16px "Readex Pro"'), loaded: [...document.fonts].some(f => f.family.replace(/"/g, '') === 'Readex Pro' && f.status === 'loaded'), file: file ? file.responseStatus : 'not requested' };
    });
    if (!r.check || !r.loaded || r.file !== 200) throw new Error(JSON.stringify(r));
  });
  await check('pay.html: targets >= 44px', async () => {
    const s = await cust.evaluate(() => [...document.querySelectorAll('button, summary, .check')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 44; }).map(e => e.id || e.className || e.tagName));
    if (s.length) throw new Error(s.join(', '));
  });
  await check('pay: new logo', async () => {
    const r = await cust.evaluate(() => ({ mint: ['currentColor', 'var(--logo)'].every((c, i) => { const p = document.querySelectorAll('.brand svg.nx path')[i]; return !!p && p.getAttribute('fill') === c; }) && !!document.querySelector('.brand svg.nx-word[aria-label="NexaPay"]') && !/M12\.5 12h7v24h-7z/.test(document.documentElement.outerHTML),
      old: /0B6B4D|8BEFC4|5143E0|2E2780/i.test(document.documentElement.outerHTML) }));
    if (!r.mint || r.old) throw new Error(JSON.stringify(r));
  });
  await check('pay: readable (light)', async () => { const bad = await lowContrast(cust, 'body *'); if (bad.length) throw new Error(bad.join(' | ')); });
  await check('pay: dark follows the phone', async () => {
    await cust.emulateMedia({ colorScheme: 'dark' });
    await cust.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(7, 16, 30)', null, { timeout: 3000 })
      .catch(async () => { throw new Error('background ' + await cust.evaluate(() => getComputedStyle(document.body).backgroundColor)); });
    const bad = await lowContrast(cust, 'body *');
    await cust.screenshot({ path: path.join(OUT, `${lang}-pay-0-dark.png`), fullPage: true });
    await cust.emulateMedia({ colorScheme: 'light' });
    if (bad.length) throw new Error(bad.join(' | '));
  });
  await cust.screenshot({ path: path.join(OUT, `${lang}-pay-1-checkout.png`), fullPage: true });
  await cust.fill('#f-name', 'Samir Kaci');
  await check('pay: holder follows name', async () => { await expectText('.test-card .holder', /Samir Kaci/, cust); });
  await cust.click('#b-pay');
  await cust.waitForSelector('.result h1', { timeout: 8000 });
  await check('pay.html: green "Paiement reçu"', async () => { await expectText('.result h1', FR ? /Paiement reçu/ : /Payment received/, cust); const c = await cust.locator('.result h1').getAttribute('class'); if (!/ok/.test(c)) throw new Error(c); });
  await cust.screenshot({ path: path.join(OUT, `${lang}-pay-2-received.png`), fullPage: true });
  // ---- merchant sees it live
  await check(FR ? 'paid moment' : 'paid without vibrate API', async () => {
    await page.waitForSelector('.paid-screen.celebrate', { timeout: 6000 }).catch(async () => {
      const st = await page.evaluate(() => ({ hash: location.hash, paid: (document.querySelector('.paid-screen') || {}).className || 'none', vis: document.visibilityState, active: document.activeElement && document.activeElement.tagName }));
      throw new Error('no celebration: ' + JSON.stringify(st));
    });
    await expectText('.paid-screen', FR ? /Paiement reçu[\s\S]*1[\s\u202f\u00a0]?500/ : /Payment received[\s\S]*1,500/);
    const r = await page.evaluate(() => { const pth = document.querySelector('.paid-screen .check path'); return { vib: window.__vibrated === true, anim: pth ? getComputedStyle(pth).animationName : 'no check path' }; });
    if (FR && (!r.vib || r.anim === 'none')) throw new Error(JSON.stringify(r));
    if (!FR && errors.some(e => e.includes('pageerror'))) throw new Error(errors.join(' | '));
  });
  await check('paid moment plays the chime', async () => {
    await page.waitForTimeout(200);
    const n = await osc() - oscBeforePaid; if (n < 3) throw new Error('tones: ' + n);
  });
  if (!FR) {
    await check('reduced motion', async () => {
      const a = await page.evaluate(() => { const pth = document.querySelector('.paid-screen .check path'); return pth ? getComputedStyle(pth).animationName : 'no check path'; });
      if (a !== 'none') throw new Error(a);
    });
  }
  await shot('qr-paid-live');
  await check('pay.html: no overflow', async () => { const w = await cust.evaluate(() => document.documentElement.scrollWidth); if (w > 390) throw new Error(w); });
  await cust.close();

  // ---- Get paid with a product + options (invoice needs a customer)
  await page.click('.paid-screen a[href="#new"]');
  await page.waitForSelector('#d-amount');
  await check('product tile, quantity inside the amount card, then the keyboard', async () => {
    await page.locator('.ptile', { hasText: 'Huile' }).click({ timeout: 4000 });
    await amountIs(/^1[\s\u202f\u00a0,]?200$/);
    await page.click('.amount-card [data-act="qty"][data-d="1"]');
    await amountIs(/^2[\s\u202f\u00a0,]?400$/);
    await page.fill('#d-amount', '240'); await amountIs(/^240$/);
  });
  await page.locator('.ptile', { hasText: 'Miel' }).click({ force: true }); // sold out: marked aria-disabled, but a tap still shows the restock alert
  await check('sold-out tile: label, red alert and restock button', async () => {
    await expectText('.ptile[aria-disabled="true"]', FR ? /Épuisé/ : /Sold out/);
    await page.waitForSelector('.inline-alert.bad [data-act="restock"]');
  });
  await page.locator('.ptile', { hasText: 'Miel' }).click({ force: true }); // tap again = no product
  await check('tap again removes the product', async () => { const n = await page.locator('.ptile[aria-pressed="true"]').count(); if (n) throw new Error('still selected'); });
  await check('a sheet does not take the focus back from the field being typed in', async () => {
    await go('#tabs a[href="#stock"]', '#stock');
    const r = await page.evaluate(async () => {
      document.querySelector('#view [data-act="prod-new"]').click();
      const price = document.querySelector('#pf-price'); price.focus(); // before the sheet's own delayed focus
      await new Promise(r => setTimeout(r, 120));
      return document.activeElement === price;
    });
    await page.click('[data-act="close-sheet"]'); await page.waitForSelector('#overlay', { state: 'detached' });
    if (!r) throw new Error('focus moved');
  });
  await check('more than 9 products: 8 tiles + "Tous (10)"', async () => {
    for (const [name, price] of [['Couscous fin 1 kg', '250'], ['Lben 1 L', '120']]) {
      await go('#tabs a[href="#stock"]', '#stock');
      await page.click('#view [data-act="prod-new"]');
      await page.fill('#pf-name', name); await page.fill('#pf-price', price);
      await page.click('#pf-save');
      await page.waitForSelector('#overlay', { state: 'detached', timeout: 4000 });
    }
    await go('#tabs a[href="#new"]', '#new');
    const r = await page.evaluate(() => ({ n: document.querySelectorAll('.pgrid .ptile:not(.all)').length, all: (document.querySelector('.pgrid .ptile.all') || {}).textContent || '' }));
    if (r.n !== 8 || !/\(10\)/.test(r.all)) throw new Error(JSON.stringify(r));
  });
  await check('"Tous" opens the full list with a search; the chosen one joins the grid', async () => {
    await page.click('.ptile.all', { timeout: 4000 });
    await page.waitForSelector('#pp-q', { timeout: 4000 });
    await page.fill('#pp-q', 'savon');
    await page.click('[data-ppick]');
    await amountIs(/^600$/);
    await expectText('.ptile[aria-pressed="true"]', /Savon/);
    await page.locator('.ptile[aria-pressed="true"]').click(); // tap again = no product
    await amountIs(/^$/);
  });
  await page.click('[data-act="more-opts"]');
  await check('"Plus d’options" opens the advanced choices', async () => { await page.waitForSelector('[data-act="kind"][data-k="invoice"]'); });
  await page.click('[data-act="kind"][data-k="invoice"]');
  await page.fill('#d-amount', '4500');
  await page.fill('#d-label', 'Panier de fin d’année');
  await page.click('[data-act="create"]');
  await check('invoice without customer: clear error', async () => { await expectText('#d-err', FR ? /client/i : /customer/i); });
  await check('options: nothing cut or hidden sideways (invoice)', hiddenScroll);
  await shot('getpaid-options');
  await page.click('[data-act="kind"][data-k="order"]');
  await check('options: nothing cut or hidden sideways (link + validity)', hiddenScroll);
  await shot('getpaid-options-link');
  await page.click('[data-act="kind"][data-k="invoice"]');
  await page.click('[data-act="cust-pick"]');
  await page.waitForSelector('[data-cpick]');
  await page.locator('[data-cpick]').first().click();
  await page.click('[data-act="create"]');
  await page.waitForFunction(() => location.hash.startsWith('#qr/'), null, { timeout: 6000 });
  await check('invoice created (FAC-)', async () => { await expectText('#view .qr-top', /FAC-/); });
  // mark paid by hand
  await page.click('[data-act="mark-paid"]');
  await page.click('[data-mp="transfer"]');
  await page.click('#mp-go');
  await check('mark as paid by hand', async () => {
    await page.waitForSelector('.paid-screen', { timeout: 5000 });
    await expectText('.paid-screen', FR ? /Paiement enregistré/ : /Payment recorded/);
  });
  await shot('invoice-paid');

  // ---- History
  await go('.paid-screen .close', '#home');
  await go('#more-btn', '#more'); await go('nav.tiles a[href="#sales"]', '#sales');
  await page.click('[data-act="sales-f"][data-f="all"]');
  await check('history lists payments with status colours', async () => { await page.waitForSelector('#view .st.paid'); await page.waitForSelector('#view .st.late, #view .st.pending'); });
  await check('history: no overflow', noOverflow);
  await check('history: day totals', async () => {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const exp = db.orders.filter(o => o.status === 'paid' && (Date.parse(o.resolved_at) || Date.parse(o.created_at)) >= +d0).reduce((a, o) => a + Number(o.amount), 0);
    await expectText('.day-head', FR ? /Aujourd’hui/ : /Today/);
    const txt = await page.locator('.day-head .fig').first().innerText({ timeout: 4000 });
    if (txt.replace(/\D/g, '') !== String(exp)) throw new Error(txt + ' vs ' + exp + ' — today: ' + await page.evaluate(() => [...document.querySelectorAll('#sales-list .day:first-child .row')]
      .map(r => r.textContent.replace(/\s+/g, ' ').trim().slice(0, 48)).join(' | ')));
  });
  await check('history: hides empty filters', async () => {
    const chips = await page.$$eval('[data-act="sales-f"]', bs => bs.map(b => ({ n: Number((b.querySelector('b') || {}).textContent), on: b.getAttribute('aria-pressed') === 'true', f: b.dataset.f })));
    const empty = chips.filter(c => c.n === 0 && !c.on);
    if (!chips.length || empty.length) throw new Error(JSON.stringify(empty.length ? empty : chips));
  });
  await check('history: payment listed on the day it was received', async () => {
    const r = await page.evaluate(() => {
      const row = [...document.querySelectorAll('#sales-list .row')].find(a => a.textContent.includes('Commande traiteur'));
      if (!row) return 'row not found';
      const day = row.closest('.day');
      return { label: day.querySelector('.day-head h2').textContent, total: (day.querySelector('.day-head .fig') || {}).textContent || '' };
    });
    // paid two minutes after the 2 500 quick payment: both count in that day's total
    if (typeof r === 'string' || r.total.replace(/\D/g, '') !== '5500') throw new Error(JSON.stringify(r));
  });
  await check('history: status tags colours', async () => {
    const r = await page.evaluate(() => ({ paid: getComputedStyle(document.querySelector('.st.paid')).color, wait: getComputedStyle(document.querySelector('.st.pending, .st.late')).color,
      waitCls: document.querySelector('.st.pending') ? 'pending' : 'late' }));
    if (r.paid !== 'rgb(6, 115, 79)' || (r.waitCls === 'pending' ? r.wait !== 'rgb(138, 83, 0)' : r.wait !== 'rgb(180, 35, 24)')) throw new Error(JSON.stringify(r));
  });
  await shot('history');
  await check('chip fade follows a resize', async () => {
    const r = await page.evaluate(() => {
      const el = document.querySelector('#view .chips');
      const overflows = el.scrollWidth > el.clientWidth + 2;
      el.classList.toggle('more', !overflows); // wrong on purpose, as after the font changes the widths
      window.dispatchEvent(new Event('resize'));
      return { overflows, more: el.classList.contains('more') };
    });
    if (r.more !== r.overflows) throw new Error(JSON.stringify(r));
  });
  await check('long day header stays on screen', async () => {
    await page.evaluate(() => {
      const head = document.querySelector('#view .day-head');
      head.querySelector('h2').textContent = 'Mercredi 30 décembre 2026, une journée particulièrement chargée';
      let f = head.querySelector('.fig');
      if (!f) { f = document.createElement('span'); f.className = 'fig'; head.appendChild(f); }
      f.textContent = '999 999 999 DZD reçus';
    });
    await noOverflow();
    const r = await page.evaluate(() => { const h = document.querySelector('#view .day-head'); return { sw: h.scrollWidth, cw: h.clientWidth }; });
    if (r.sw > r.cw + 1) throw new Error(JSON.stringify(r));
  });
  const oscBeforeToast = await osc();
  await check('no takeover for another order', async () => {
    const o = db.orders.find(x => x.status === 'pending' && x.kind === 'order');
    Object.assign(o, { status: 'paid', method: 'card_simulation', resolved_at: new Date().toISOString() });
    pushRealtime('orders', 'UPDATE', o);
    pushRealtime('notifications', 'INSERT', { id: crypto.randomUUID(), merchant_id: o.merchant_id, type: 'paid', order_id: o.id, product_id: null,
      data: { ref: o.ref_no, amount: o.amount, customer: o.customer_name }, read_at: null, created_at: new Date().toISOString() });
    await page.waitForSelector(`.toast:has-text("${o.ref_no}")`, { timeout: 4000 });
    if (await page.locator('.paid-screen').count()) throw new Error('full-screen takeover');
    if (!(await page.evaluate(() => location.hash === '#sales'))) throw new Error('left the history');
  });
  await check('notification plays a sound', async () => { const n = await osc() - oscBeforeToast; if (n < 1) throw new Error('tones: ' + n); });
  await check('bell rings on a new notification', async () => {
    pushRealtime('notifications', 'INSERT', { id: crypto.randomUUID(), merchant_id: db.profiles[0].id, type: 'opened', order_id: null, product_id: null,
      data: { ref: 'CMD-0001', customer: 'Nadia' }, read_at: null, created_at: new Date().toISOString() });
    await page.waitForSelector('#notif-btn.ring', { timeout: 3000 });
  });
  await check('long amount fits on QR', async () => {
    await go('#tabs a[href="#new"]', '#new');
    await page.fill('#d-amount', '9999999');
    await page.click('[data-act="create"]');
    await page.waitForFunction(() => location.hash.startsWith('#qr/'));
    await page.waitForSelector('.qr-amount', { timeout: 4000 });
    const r = await page.evaluate(() => { const e = document.querySelector('.qr-amount'); return { sw: e.scrollWidth, cw: e.clientWidth }; });
    if (r.sw > r.cw) throw new Error(JSON.stringify(r));
    await noOverflow();
  });
  await shot('qr-long-amount');
  await check('pay: long amount fits', async () => {
    const url = await page.locator('[data-act="copy"]').first().getAttribute('data-url', { timeout: 4000 });
    const c2 = await ctx.newPage(); watch(c2, 'pay');
    await c2.goto(url.replace(/^https?:\/\/[^/]+/, `http://localhost:${PORT}`));
    await c2.waitForSelector('.total b');
    await c2.evaluate(() => document.fonts.ready);
    const r = await c2.evaluate(() => { const e = document.querySelector('.total b'); const fs = parseFloat(getComputedStyle(e).fontSize); return { sw: e.scrollWidth, cw: e.clientWidth, h: e.getBoundingClientRect().height, fs }; });
    await c2.close();
    if (r.sw > r.cw || r.h > r.fs * 1.4) throw new Error(JSON.stringify(r));
  });
  await check('no late celebration after leaving', async () => {
    const id = await page.evaluate(() => location.hash.split('/')[1]);
    const o = db.orders.find(x => x.id === id);
    await page.click('[data-act="mark-paid"]', { timeout: 4000 }); // a sheet is open on the QR screen
    await page.waitForSelector('#overlay');
    Object.assign(o, { status: 'paid', method: 'card_simulation', resolved_at: new Date().toISOString() });
    pushRealtime('orders', 'UPDATE', o);
    await page.waitForTimeout(300);
    await page.evaluate(() => { location.hash = '#home'; });
    await page.waitForFunction(() => location.hash === '#home');
    await page.evaluate(h => { location.hash = h; }, '#qr/' + id);
    await page.waitForSelector('.paid-screen', { timeout: 4000 });
    const cls = await page.getAttribute('.paid-screen', 'class');
    if (/celebrate/.test(cls)) throw new Error(cls);
  });
  await go('.qr-top .close', '#home');

  // ---- Plus menu: every tool still there
  await go('#more-btn', '#more');
  await check('Plus has history + settings', async () => {
    const r = await page.evaluate(() => ({ tiles: [...document.querySelectorAll('nav.tiles .tile')].map(t => t.getAttribute('href') || t.dataset.act),
      theme: document.querySelectorAll('#view [data-act="theme"]').length, sound: document.querySelectorAll('#view [data-act="sound"]').length,
      lang: document.querySelectorAll('#view [data-act="lang"]').length, text: document.querySelector('#view').innerText }));
    if (r.tiles.join() !== '#sales,#credits,notifs,wa-tool,#income,#help' || r.theme !== 3 || r.sound !== 1 || r.lang !== 3) throw new Error(JSON.stringify(Object.assign(r, { text: undefined })));
    for (const re of FR ? [/Historique/, /Carnet de crédit/, /Notifications/, /WhatsApp/, /revenus/i, /Aide/, /Mon profil/, /Apparence/, /Sons/] : [/History/, /Credit book/, /Notifications/, /WhatsApp/, /income/i, /Help/, /My profile/, /Appearance/, /Sounds/]) if (!re.test(r.text)) throw new Error('missing ' + re);
  });
  await check('theme switch from Plus', async () => {
    await page.click('[data-act="theme"][data-v="dark"]');
    await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(7, 16, 30)', null, { timeout: 3000 });
    await page.reload(); await page.waitForSelector('[data-act="theme"][data-v="dark"]', { timeout: 6000 });
    const r = await page.evaluate(() => ({ bg: getComputedStyle(document.body).backgroundColor, on: document.querySelector('[data-act="theme"][data-v="dark"]').getAttribute('aria-pressed') }));
    if (r.bg !== 'rgb(7, 16, 30)' || r.on !== 'true') throw new Error(JSON.stringify(r));
  });
  await page.waitForTimeout(400);
  await shot('more-dark');
  await page.click('[data-act="theme"][data-v="light"]');
  await page.waitForFunction(() => getComputedStyle(document.body).backgroundColor === 'rgb(243, 246, 251)', null, { timeout: 3000 });
  await check('sound off is silent', async () => {
    await page.click('[data-act="sound"]');
    if (await page.getAttribute('[data-act="sound"]', 'aria-checked') !== 'false') throw new Error('switch did not turn off');
    const n0 = await osc();
    pushRealtime('notifications', 'INSERT', { id: crypto.randomUUID(), merchant_id: db.profiles[0].id, type: 'paid', order_id: null, product_id: null,
      data: { ref: 'CMD-0002', amount: 900, customer: 'Karim' }, read_at: null, created_at: new Date().toISOString() });
    await page.waitForSelector('.toast:has-text("CMD-0002")', { timeout: 4000 });
    const n = await osc() - n0;
    await page.click('[data-act="sound"]');
    if (n) throw new Error('tones while off: ' + n);
  });
  if (FR) await check('no sound before the first tap', async () => {
    const p2 = await ctx.newPage(); watch(p2, 'app2');
    await p2.goto(`http://localhost:${PORT}/index.html#home`);
    await p2.waitForSelector('#notif-btn', { timeout: 6000 });
    const before = await p2.evaluate(() => (document.querySelector('#notif-btn .count') || {}).textContent || '0');
    for (let i = 0; i < 30; i++) {
      pushRealtime('notifications', 'INSERT', { id: 'nosound-' + i, merchant_id: db.profiles[0].id, type: 'paid', order_id: null, product_id: null,
        data: { ref: 'CMD-0003', amount: 700, customer: 'Sofiane' }, read_at: null, created_at: new Date().toISOString() });
      if (await p2.locator('.toast').count()) break;
      await p2.waitForTimeout(150);
    }
    await p2.waitForSelector('.toast', { timeout: 3000 });
    await p2.waitForFunction(n => ((document.querySelector('#notif-btn .count') || {}).textContent || '0') !== n, before, { timeout: 1000 }).catch(() => { /* said below, with the figures */ });
    const r = await p2.evaluate(() => ({ osc: window.__osc || 0, count: (document.querySelector('#notif-btn .count') || {}).textContent || '0' }));
    await p2.close();
    if (r.osc || r.count === before) throw new Error(JSON.stringify(Object.assign(r, { before })));
  });
  await check('Plus: touch targets >= 44px', async () => { const s = await smallTargets(); if (s.length) throw new Error(s.join(' | ')); });
  await check('plus: six tiles, two per row, all the same height', async () => {
    const r = await page.evaluate(() => [...document.querySelectorAll('nav.tiles .tile')].map(t => { const b = t.getBoundingClientRect(); return { top: Math.round(b.top), h: Math.round(b.height) }; }));
    if (r.length !== 6 || [0, 2, 4].some(i => r[i].top !== r[i + 1].top) || r.some(x => x.h < 96 || Math.abs(x.h - r[0].h) > 1)) throw new Error(JSON.stringify(r));
  });
  await check('plus: profile card', async () => {
    await expectText('.profile-card', /Épicerie Amel/);
    const h = await page.getAttribute('.profile-card', 'href'); if (h !== '#profile') throw new Error(h);
  });
  await shot('more');
  // notifications
  await page.click('nav.tiles [data-act="notifs"]');
  await check('alerts sheet opens', async () => { await page.waitForSelector('.modal'); });
  await page.waitForTimeout(400); // let the sheet finish sliding up before the picture
  await shot('alerts');
  await page.click('[data-act="close-sheet"]');
  // stock and clients are tabs now: no back button on them
  await go('#tabs a[href="#stock"]', '#stock');
  await check(FR ? 'screen change animates' : 'reduced motion: screen change does not move', async () => {
    const r = await page.evaluate(() => ({ enter: document.querySelector('#view').classList.contains('enter'), anim: getComputedStyle(document.querySelector('#view > *')).animationName }));
    if (FR ? !(r.enter && r.anim !== 'none') : r.anim !== 'none') throw new Error(JSON.stringify(r));
  });
  await check('stock tab', async () => { await expectText('#view', /Huile/); if (await page.locator('#view .back').count()) throw new Error('back shown'); });
  await check('stock: no overflow', noOverflow);
  await shot('stock');
  await go('#tabs a[href="#clients"]', '#clients');
  await check('clients tab', async () => { await expectText('#view', /Karim/); if (await page.locator('#view .back').count()) throw new Error('back shown'); });
  await shot('clients');
  await check('history under Plus has a way back', async () => {
    await go('#more-btn', '#more'); await go('nav.tiles a[href="#sales"]', '#sales');
    await page.waitForSelector('#view .back[data-href="#more"]', { timeout: 2000 });
  });
  await go('#view .back', '#more');
  // WhatsApp tool
  await page.click('nav.tiles [data-act="wa-tool"]');
  await check('WhatsApp: pick a customer', async () => { await page.waitForSelector('[data-cpick]'); await page.waitForSelector('[data-act="wa-free"]'); });
  await shot('wa-pick');
  await page.locator('[data-cpick]').first().click();
  await check('WhatsApp: ready-made message sheet', async () => { await page.waitForSelector('.modal a[href*="wa.me"], .modal [href*="whatsapp"], .modal textarea'); });
  await shot('wa-message');
  await page.click('[data-act="close-sheet"]');
  // analysis
  await go('#more-btn', '#more');
  // income file
  await go('nav.tiles a[href="#income"]', '#income');
  await check('income file screen', async () => { await page.waitForSelector('#view .score-big', { timeout: 5000 }); });
  await shot('income');
  await go('#view .back', '#more');
  // profile
  await go('.profile-card', '#profile');
  await check('profile screen with save + demo data', async () => { await page.waitForSelector('#p-name'); await page.waitForSelector('[data-act="seed"]'); });
  await shot('profile');
  await go('#view .back', '#more');
  // language switch from Plus
  await page.click(`[data-act="lang"][data-l="${FR ? 'en' : 'fr'}"]`);
  await check('language switch works from Plus', async () => { await expectText('#tabs', FR ? /Get paid/ : /Encaisser/); });
  await page.click(`[data-act="lang"][data-l="${lang}"]`);
  };
  try { await body(); } catch (e) { ok.push('FAIL flow stopped — ' + e.message.split('\n')[0]); }
  await browser.close();
  return { ok, errors, shots };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const only = process.argv.slice(2);
  const todo = SCENARIOS.filter(c => !only.length || only.includes(`${c.scenario}:${c.lang}`));
  if (!todo.length) { console.error('unknown scenario; use one of: ' + SCENARIOS.map(c => `${c.scenario}:${c.lang}`).join(' ')); process.exit(2); }
  const server = startServer(ROOT, PORT), queue = todo.slice();
  let fail = 0;
  const worker = async () => {
    for (let cfg; (cfg = queue.shift());) {
      const t0 = Date.now(), r = await run(cfg);
      console.log([`\n=== ${cfg.scenario} / ${cfg.lang} === ${Math.round((Date.now() - t0) / 1000)} s`, ...r.ok, 'console errors/warnings: ' + (r.errors.length ? '\n  ' + r.errors.join('\n  ') : 'none')].join('\n'));
      fail += r.ok.filter(l => l.startsWith('FAIL')).length + r.errors.length;
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Number(process.env.JOBS) || 1) }, worker));
  server.close();
  console.log('\nTOTAL problems:', fail);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
