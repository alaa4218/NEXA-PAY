// The app's texts: every one exists in French, English and Arabic, with the same {values}, and none is missing or left over.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const page = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const from = page.indexOf('const DICT = {'), to = page.indexOf('\n};', from) + 3;
const DICT = new Function(page.slice(from, to) + 'return DICT')();
const code = page.slice(0, from) + page.slice(to);
const AR = require(path.join(root, 'lang-ar.js'));

const forms = v => (Array.isArray(v) ? v : [v]);
const vals = s => new Set((s.match(/\{\w+\}/g) || []));
const all = v => new Set(forms(v).flatMap(s => [...vals(s)]));
const same = (a, b) => a.size === b.size && [...a].every(x => b.has(x));

test('French and English: both written, same values', () => {
  const bad = [];
  for (const [k, e] of Object.entries(DICT)) {
    if (!Array.isArray(e) || e.length !== 2) { bad.push(k + ': needs two languages'); continue; }
    if (!same(all(e[0]), all(e[1]))) bad.push(`${k}: ${[...all(e[0])]} / ${[...all(e[1])]}`);
    e.forEach(v => { if (Array.isArray(v) && v.length !== 2) bad.push(k + ': a counted text needs [one, many]'); });
  }
  assert.deepEqual(bad, []);
});

test('Arabic: every text is there, with the same values', () => {
  const missing = Object.keys(DICT).filter(k => !k.startsWith('pdf.') && AR[k] == null); // the bank's PDF stays in French
  const extra = Object.keys(AR).filter(k => !DICT[k] && !k.startsWith('u.'));
  const bad = Object.keys(AR).filter(k => DICT[k] && !same(new Set([...all(DICT[k][0])].filter(x => x !== '{n}')), new Set([...all(AR[k])].filter(x => x !== '{n}')))).map(k => `${k}: ${[...all(DICT[k][0])]} / ${[...all(AR[k])]}`);
  const noCount = Object.keys(AR).filter(k => DICT[k] && all(DICT[k][0]).has('{n}') && !all(AR[k]).has('{n}'));
  assert.deepEqual({ missing, extra, bad, noCount }, { missing: [], extra: [], bad: [], noCount: [] });
});

test('Arabic: counted texts have four or five forms, and no French is left', () => {
  const wrong = Object.entries(AR).filter(([, v]) => Array.isArray(v) && (v.length < 4 || v.length > 5)).map(([k]) => k);
  const latin = Object.entries(AR).filter(([, v]) => forms(v).some(s => (s.replace(/\{\w+\}/g, '').match(/[A-Za-zÀ-ÿ]{2,}/g) || []).some(w => !['NexaPay', 'QR', 'PDF', 'CCP', 'Excel', 'Safari', 'iPhone', 'xxx'].includes(w)))).map(([k]) => k);
  assert.deepEqual({ wrong, latin }, { wrong: [], latin: [] });
});

test('every text the code asks for exists, and every text is used', () => {
  const used = new Set([...code.matchAll(/['"`]([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9_]+)+)['"`]/g)].map(m => m[1]));
  const asked = new Set([...code.matchAll(/\b[tT]\('([^']+)'(?!\s*\+)/g)].map(m => m[1]).filter(k => !k.endsWith('.')));
  const missing = [...asked].filter(k => !DICT[k] && !/^u\./.test(k));
  assert.deepEqual(missing, []);
  // names put together while running: 'status.' + status, prefix + '.title'…
  const starts = [...code.matchAll(/['"`]([a-z][A-Za-z0-9]*\.(?:[A-Za-z0-9_]+\.)*[A-Za-z0-9_]*)['"`]\s*\+/g)].map(m => m[1]);
  const glued = k => starts.some(p => k.startsWith(p)) || /^(score|scoreS)\.|^anS?\.d\d+$/.test(k) || /^(type|cred|credS|inc|rc|nt|wa|ask|help)\./.test(k);
  const left = Object.keys(DICT).filter(k => !used.has(k) && !glued(k) && !code.includes(`'${k}'`));
  assert.deepEqual(left, []);
});

test('the example people all have an Arabic name, one each', () => {
  const pick = (start, name) => { const a = page.indexOf(start), z = page.indexOf('\n};', a) + 3; return new Function(page.slice(a, z) + `return ${name}`)(); };
  const demo = pick('const DEMO = {', 'DEMO'), svc = pick('const DEMO_SVC = {', 'DEMO_SVC'), w = globalThis.NexaArNames;
  const ar = n => w[n] || n.split(' ').map(x => w[x] || x).join(' ');
  const people = [...new Set([...demo.customers, ...svc.studio.clients.map(c => c[0]), ...svc.digital.clients.map(c => c[0]), ...demo.first.flatMap(f => demo.last.map(l => f + ' ' + l))])];
  assert.deepEqual(people.filter(n => /[A-Za-z]/.test(ar(n))), []);
  assert.equal(new Set(people.map(ar)).size, people.length); // two people never get the same name: it is also the way back to Latin letters
});
