// The presentation website (projet/): built from its sources, same content in three languages, nothing missing, nothing private.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..'), site = path.join(root, 'projet');
const { build } = require(path.join(root, 'tools', 'build-site.js'));
const { LINKS, FEES, LANGS } = require(path.join(root, 'tools', 'site', 'content.js'));
const pages = { fr: 'index.html', en: 'en/index.html', ar: 'ar/index.html' };
const html = Object.fromEntries(Object.entries(pages).map(([l, f]) => [l, fs.readFileSync(path.join(site, f), 'utf8')]));

test('the published files are the ones the sources give (otherwise: node tools/build-site.js)', () => {
  for (const [f, body] of Object.entries(build())) assert.equal(fs.readFileSync(path.join(site, f), 'utf8') === body, true, 'projet/' + f + ' is not up to date');
});

test('French, English and Arabic say the same things', () => {
  const shape = v => (Array.isArray(v) ? v.map(shape) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, shape(v[k])])) : typeof v);
  const of = l => { const c = structuredClone(LANGS[l]); delete c.cta.top; return shape(c); }; // "top" is an optional shorter label
  assert.deepEqual(of('en'), of('fr'));
  assert.deepEqual(of('ar'), of('fr'));
});

test('every file, picture and place on the page that is linked exists', () => {
  const bad = [];
  for (const [l, f] of Object.entries(pages)) {
    const ids = new Set([...html[l].matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
    for (const [, name, v] of html[l].matchAll(/\s(href|src|poster|aria-controls|aria-labelledby|for)="([^"]*)"/g)) {
      if (/^(https?:|data:)/.test(v)) continue;
      if (!/^(href|src|poster)$/.test(name)) { if (!v.split(' ').every(x => ids.has(x))) bad.push(`${f}: ${name}=${v}`); continue; }
      if (v.startsWith('#')) { if (!ids.has(v.slice(1))) bad.push(`${f}: ${v}`); continue; }
      let p = path.join(site, path.dirname(f), v.split(/[?#]/)[0]);
      if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
      if (!fs.existsSync(p)) bad.push(`${f}: ${v}`);
    }
    if (!fs.existsSync(path.join(site, 'assets', `share-${l}.jpg`))) bad.push('share picture ' + l);
  }
  for (const [, v] of fs.readFileSync(path.join(site, 'site.css'), 'utf8').matchAll(/url\(["']?([^"')]+)["']?\)/g)) if (!v.startsWith('data:') && !v.startsWith('#') && !fs.existsSync(path.join(site, v.split(/[?#]/)[0]))) bad.push('site.css: ' + v);
  assert.deepEqual(bad, []);
});

test('the site leads to the demo, and to nothing private', () => {
  const allowed = new Set([LINKS.demo, LINKS.quiz, LINKS.unctad, LINKS.gie].map(u => new URL(u).host));
  for (const [l, h] of Object.entries(html)) {
    assert.ok(h.split(`href="${LINKS.demo}"`).length > 2, l + ': links to the demo');
    for (const [, u] of h.matchAll(/<a [^>]*href="(https?:[^"]+)"/g)) if (u !== LINKS.contact) assert.ok(allowed.has(new URL(u.replace(/&amp;/g, '&')).host), l + ': unexpected link ' + u);
  }
  let all = Object.values(html).join('\n') + fs.readFileSync(path.join(site, 'site.js'), 'utf8') + fs.readFileSync(path.join(root, 'tools', 'site', 'content.js'), 'utf8');
  if (LINKS.contact) all = all.split(LINKS.contact).join(''); // the team's public contact, once it is chosen
  for (const re of [/admin\.html/i, /github\.(com|io)/i, /service_role|sb_secret|eyJhbGciOi/, /supabase/i, /[\w.+-]+@[\w-]+\.[a-z]{2,}/i, /(?:\+213|\b0)[567]\d{2}[ .]?\d{2}[ .]?\d{2}[ .]?\d{2}\b/]) assert.doesNotMatch(all, re);
});

test('the fees written on the page follow the rate', () => {
  const fee = v => Math.round(v * FEES.rate);
  assert.equal(FEES.rate, 0.015); assert.equal(fee(5400), 81); assert.equal(fee(FEES.start), 1215); assert.equal(fee(FEES.start) + FEES.plus, 2715);
  const plain = s => s.replace(/[\u00a0\u202f]/g, ' ');
  for (const l of ['fr', 'ar']) assert.match(plain(html[l]), /5 400/, l);
  for (const l of Object.keys(html)) { assert.match(plain(html[l]), /1[,.]5 ?%/, l); assert.match(plain(html[l]), /1[ ,]500/, l); assert.match(plain(html[l]), /15[ ,]000/, l); }
});
