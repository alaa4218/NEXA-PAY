// The demo backend must follow the same rules as the database (see the functions nx_orders_* and nx_income_summary there).
// Run: node --test tests/unit/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const Demo = require('../../demo.js');

const T0 = Date.parse('2026-12-23T10:00:00Z');
function shop(clock = { t: T0 }) {
  const be = Demo.createBackend({ now: () => clock.t });
  be.run({ table: 'profiles', op: 'insert', rows: [{ id: 'demo', name: 'Maison Lina', city: 'Oran' }], filters: [], cols: '*' });
  return { be, sb: be.client, clock };
}
const ok = r => { assert.equal(r.error, null, r.error && r.error.message); return r.data; };
const tick = () => new Promise(r => setTimeout(r, 5));

test('references are counted per kind and codes are 32 hex characters', async () => {
  const { sb } = shop();
  const o = ok(await sb.from('orders').insert({ kind: 'order', product_name: 'Robe', amount: 4200, ttl_minutes: 60 }).select().single());
  assert.equal(o.ref_no, 'CMD-0001');
  assert.match(o.code, /^[0-9a-f]{32}$/);
  assert.equal(o.expires_at, new Date(T0 + 3600e3).toISOString());
  const q = ok(await sb.from('orders').insert({ kind: 'quick', product_name: 'Paiement', amount: 500 }).select().single());
  assert.equal(q.ref_no, 'PR-0001');
  const two = ok(await sb.from('orders').insert({ kind: 'order', product_name: 'Sac', amount: 900 }).select().single());
  assert.equal(two.ref_no, 'CMD-0002');
});

test('an invoice needs a customer, never expires, and is due after 15 days by default', async () => {
  const { sb } = shop();
  const bad = await sb.from('orders').insert({ kind: 'invoice', product_name: 'Robe', amount: 4200 }).select().single();
  assert.equal(bad.error.message, 'CLIENT_REQUIS');
  const o = ok(await sb.from('orders').insert({ kind: 'invoice', product_name: 'Robe', amount: 4200, customer_name: 'Karim', ttl_minutes: 60 }).select().single());
  assert.equal(o.expires_at, null);
  assert.equal(o.due_at, new Date(T0 + 15 * 864e5).toISOString());
});

test('stock: a link reserves it, payment sells it, cancel and expiry give it back', async () => {
  const { sb, clock } = shop();
  const p = ok(await sb.from('products').insert({ name: 'Robe', price: 4200, stock: 3, alert_level: 1 }).select().single());
  const read = async () => ok(await sb.from('products').select('*').eq('id', p.id).single());
  const make = async q => sb.from('orders').insert({ kind: 'order', product_id: p.id, product_name: 'Robe', amount: 4200 * q, quantity: q, ttl_minutes: 60 }).select().single();
  const a = ok(await make(2));
  assert.deepEqual([(await read()).stock, (await read()).reserved], [1, 2]);
  const no = await make(2);
  assert.equal(no.error.message, 'STOCK_EPUISE');
  assert.deepEqual([(await read()).stock, (await read()).reserved], [1, 2], 'a refused order changes nothing');
  ok(await sb.rpc('mark_order_paid', { p_order_id: a.id, p_method: 'cash' }));
  assert.deepEqual([(await read()).stock, (await read()).reserved, (await read()).sold], [1, 0, 2]);
  const b = ok(await make(1));
  assert.equal((await read()).stock, 0);
  ok(await sb.from('orders').update({ status: 'canceled' }).eq('id', b.id).select().single());
  assert.deepEqual([(await read()).stock, (await read()).reserved], [1, 0]);
  ok(await make(1));
  clock.t += 2 * 3600e3;
  assert.equal(ok(await sb.rpc('expire_due_orders')), 1);
  assert.deepEqual([(await read()).stock, (await read()).reserved], [1, 0]);
  const types = ok(await sb.from('notifications').select('*').order('created_at')).map(n => n.type);
  assert.ok(types.includes('low_stock') && types.includes('out_of_stock'), types.join());
});

test('a closed order cannot be reopened, repriced or paid twice', async () => {
  const { sb } = shop();
  const o = ok(await sb.from('orders').insert({ kind: 'quick', product_name: 'Paiement', amount: 500 }).select().single());
  ok(await sb.from('orders').update({ amount: 9 }).eq('id', o.id).select().single());
  assert.equal(ok(await sb.from('orders').select('*').eq('id', o.id).single()).amount, 500);
  assert.equal((await sb.rpc('mark_order_paid', { p_order_id: o.id, p_method: 'card_simulation' })).error.message, 'METHODE_INVALIDE');
  ok(await sb.rpc('mark_order_paid', { p_order_id: o.id, p_method: 'cash' }));
  assert.equal((await sb.rpc('mark_order_paid', { p_order_id: o.id, p_method: 'cash' })).error.message, 'COMMANDE_DEJA_CLOTUREE');
  assert.equal((await sb.from('orders').update({ status: 'pending' }).eq('id', o.id).select().single()).error.message, 'COMMANDE_DEJA_CLOTUREE');
});

test('customer page: checks, customer file, notifications and live events', async () => {
  const { sb } = shop();
  const seen = [];
  sb.channel('x').on('postgres_changes', { event: '*', table: 'orders' }, e => seen.push(e.eventType + ':' + e.new.status)).subscribe();
  const o = ok(await sb.from('orders').insert({ kind: 'order', product_name: 'Robe', amount: 4200, ttl_minutes: 60 }).select().single());
  const pay = a => sb.rpc('submit_payment', Object.assign({ p_code: o.code, p_action: 'pay' }, a)).then(ok);
  assert.equal(ok(await sb.rpc('get_order', { p_code: 'zz', p_track: true })), null);
  assert.equal(ok(await sb.rpc('get_order', { p_code: o.code, p_track: true })).merchant_name, 'Maison Lina');
  assert.equal((await pay({ p_name: ' ' })).error, 'name_required');
  assert.equal((await pay({ p_name: 'Nadia', p_phone: '12' })).error, 'phone_invalid');
  assert.equal((await pay({ p_name: 'Nadia', p_phone: '0550123456' })).error, 'consent_required');
  assert.equal((await pay({ p_name: 'Nadia', p_phone: '0550 12 34 56', p_consent: true })).status, 'paid');
  assert.equal((await pay({ p_name: 'Nadia' })).error, 'closed');
  const c = ok(await sb.from('customers').select('*'));
  assert.deepEqual([c.length, c[0].phone, c[0].name], [1, '213550123456', 'Nadia']);
  assert.deepEqual(ok(await sb.from('notifications').select('*')).map(n => n.type), ['opened', 'paid']);
  await tick();
  assert.deepEqual(seen, ['INSERT:pending', 'UPDATE:pending', 'UPDATE:paid']);
});

test('only an order can be canceled by the customer, with a known reason', async () => {
  const { sb } = shop();
  const q = ok(await sb.from('orders').insert({ kind: 'quick', product_name: 'Paiement', amount: 500 }).select().single());
  assert.equal(ok(await sb.rpc('submit_payment', { p_code: q.code, p_action: 'cancel', p_name: 'Nadia' })).error, 'not_allowed');
  const o = ok(await sb.from('orders').insert({ kind: 'order', product_name: 'Robe', amount: 500 }).select().single());
  ok(await sb.rpc('submit_payment', { p_code: o.code, p_action: 'cancel', p_name: 'Nadia', p_reason: 'nonsense' }));
  const r = ok(await sb.from('orders').select('*').eq('id', o.id).single());
  assert.deepEqual([r.status, r.canceled_by, r.cancel_reason, r.method], ['canceled', 'customer', 'other', null]);
});

test('two customers cannot share a phone number, and deleting a product keeps its orders', async () => {
  const { sb } = shop();
  ok(await sb.from('customers').insert({ name: 'A', phone: '213550123456' }).select());
  assert.equal((await sb.from('customers').insert({ name: 'B', phone: '213550123456' }).select()).error.code, '23505');
  const p = ok(await sb.from('products').insert({ name: 'Robe', price: 100, stock: 5 }).select().single());
  ok(await sb.from('orders').insert({ kind: 'order', product_id: p.id, product_name: 'Robe', amount: 100 }).select());
  ok(await sb.from('products').delete().eq('id', p.id));
  const o = ok(await sb.from('orders').select('*'))[0];
  assert.deepEqual([o.product_id, o.product_name], [null, 'Robe']);
});

test('income summary: whole months only, verified and declared apart, score out of 100', async () => {
  const { sb } = shop();
  const row = (d, amount, method, who, extra) => Object.assign({ demo: true, kind: 'order', product_name: 'X', amount, status: 'paid', method, customer_name: who, created_at: d, resolved_at: d }, extra);
  ok(await sb.from('orders').insert([
    row('2026-11-10T10:00:00Z', 6000, 'card_simulation', 'A'), row('2026-11-12T10:00:00Z', 2000, 'cash', 'B'),
    row('2026-10-10T10:00:00Z', 8000, 'card_simulation', 'C'), row('2026-09-10T10:00:00Z', 8000, 'card_simulation', 'A'),
    row('2026-11-30T23:30:00Z', 5000, 'cash', 'B'),   // 00:30 on 1 December in Algiers: the current month, not counted
    row('2026-12-10T10:00:00Z', 9999, 'cash', 'B'),   // current month
    row('2026-10-01T10:00:00Z', 1000, 'transfer', 'B', { kind: 'invoice', due_at: '2026-10-05T10:00:00Z', resolved_at: '2026-10-09T10:00:00Z' }),
  ]).select('id'));
  const s = ok(await sb.rpc('income_preview', { p_months: 6 }));
  assert.deepEqual([s.from, s.to, s.monthly.length], ['2026-06-01', '2026-11-30', 6]);
  assert.deepEqual([s.total, s.verified, s.declared, s.n_paid, s.active_months], [25000, 22000, 3000, 5, 3]);
  assert.deepEqual(s.monthly.map(m => m.verified + m.declared), [0, 0, 0, 8000, 9000, 8000]);
  assert.equal(s.verified_share, 0.88);
  assert.deepEqual([s.invoices.n_due, s.invoices.n_on_time, s.invoices.paid_rate, s.invoices.avg_delay_days], [1, 0, 1, 8]);
  assert.deepEqual([s.clients.n, s.clients.returning, s.clients.top_share], [3, 2, 0.56]);
  // activity 12.5, regularity 0 (cv > 1), collection 25, diversity 12
  assert.deepEqual([s.score.activity, s.score.regularity, s.score.collection, s.score.diversity, s.score.total], [12.5, 0, 25, 12, 50]);
});

test('every write is reported, so the page can save the demo; reading is not', async () => {
  let n = 0;
  const be = Demo.createBackend({ now: () => T0, onChange: () => { n++; } }), sb = be.client;
  const writes = async f => { const a = n; ok(await f()); return n - a; };
  assert.equal(await writes(() => sb.from('profiles').upsert({ id: 'demo', name: 'Maison Lina' })), 1);
  assert.equal(await writes(() => sb.from('products').insert({ name: 'Sac', price: 500, stock: 3 })), 1);
  assert.equal(await writes(() => sb.rpc('create_income_report', { p_months: 6, p_consent: true })), 1); // its page is opened right after, in another tab
  assert.equal(await writes(() => sb.rpc('revoke_income_report', { p_id: be.db.income_reports[0].id })), 1);
  assert.equal(await writes(() => sb.from('products').select('*')), 0);
  assert.equal(await writes(() => sb.rpc('income_preview', { p_months: 6 })), 0);
  assert.equal(await writes(() => sb.rpc('wipe_my_data')), 1);
});

test('income report: needs consent, can be checked, then revoked', async () => {
  const { sb } = shop();
  assert.equal((await sb.rpc('create_income_report', { p_months: 12, p_consent: false })).error.message, 'ACCORD_REQUIS');
  const r = ok(await sb.rpc('create_income_report', { p_months: 12, p_consent: true }));
  assert.equal(ok(await sb.rpc('get_income_report', { p_code: r.code })).status, 'valid');
  ok(await sb.rpc('revoke_income_report', { p_id: r.id }));
  const v = ok(await sb.rpc('get_income_report', { p_code: r.code }));
  assert.deepEqual([v.status, v.snapshot], ['revoked', null]);
});

test('demo link: survives the round trip, fits a QR, refuses anything malformed', async () => {
  const { sb } = shop();
  const o = ok(await sb.from('orders').insert({ kind: 'order', product_name: 'Robe d’été', amount: 4200, quantity: 2, unit: 'item', ttl_minutes: 1440 }).select().single());
  const x = Demo.encodeLink(o, { name: 'Maison Lina', city: 'Oran' });
  assert.ok(x.length < 230, 'length ' + x.length);
  const d = Demo.decodeLink(x);
  assert.deepEqual([d.profile.name, d.order.product_name, d.order.amount, d.order.quantity, d.order.code, d.order.ref_no], ['Maison Lina', 'Robe d’été', 4200, 2, o.code, 'CMD-0001']);
  assert.ok(Math.abs(Date.parse(d.order.expires_at) - Date.parse(o.expires_at)) < 1000);
  for (const bad of ['', 'zz', x.slice(3), Buffer.from('[1]').toString('base64url'), Buffer.from(JSON.stringify([1, o.code, 'S', '', 0, 'CMD-1', 'P', 1, 0, 5, 0, 0, 1])).toString('base64url'), null]) assert.equal(Demo.decodeLink(bad), null);
});

const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 1500) => { for (const end = Date.now() + ms; !f(); await sleep(10)) if (Date.now() > end) assert.fail('waited too long for ' + f); };
/* the customer's page for an order, and what it says about the merchant's screen */
function customer(o, wait, cloud) {
  const told = [], seen = { changes: 0 };
  return { page: Demo.openLink(Demo.encodeLink(o, { name: 'Maison Lina' }), { wait, cloud, onTold: v => told.push(v), onChange: () => { seen.changes++; } }), told, seen };
}
const FAR = 60 * 24 * 3650;

test('two screens: the customer page pays, the merchant side answers, both agree', async () => {
  const { be, sb } = shop();
  const o = ok(await sb.from('orders').insert({ kind: 'order', product_name: 'Robe', amount: 4200, ttl_minutes: 60 * 24 * 3650 }).select().single());
  const till = Demo.serveLink(be, o.code), { page, told } = customer(o, 1500);
  await sleep(60);
  assert.equal(ok(await sb.from('orders').select('*').eq('id', o.id).single()).open_count, 1);
  assert.equal(ok(await page.client.rpc('get_order', { p_code: page.code, p_track: true })).status, 'pending');
  assert.equal(ok(await page.client.rpc('submit_payment', { p_code: page.code, p_action: 'pay', p_name: 'Nadia' })).status, 'paid');
  await until(() => told.includes('ok')); assert.deepEqual(told, ['wait', 'ok']);
  const r = ok(await sb.from('orders').select('*').eq('id', o.id).single());
  assert.deepEqual([r.status, r.method, r.customer_name], ['paid', 'card_simulation', 'Nadia']);
  till.close(); page.close();
});

test('two screens: when the merchant side is closed, the customer page still ends and says it was not heard', async () => {
  const { sb } = shop();
  const o = ok(await sb.from('orders').insert({ kind: 'quick', product_name: 'Paiement', amount: 500, ttl_minutes: 60 * 24 * 3650 }).select().single());
  const { page, told } = customer(o, 50);
  assert.equal(ok(await page.client.rpc('submit_payment', { p_code: page.code, p_action: 'pay', p_name: 'Nadia' })).status, 'paid');
  await until(() => told.length > 1); assert.deepEqual(told, ['wait', 'alone']);
  page.close();
});

test('two screens: a payment made while the merchant’s phone slept arrives by itself when it is back', async () => {
  const { be, sb } = shop();
  const o = ok(await sb.from('orders').insert({ kind: 'quick', product_name: 'Paiement', amount: 500, ttl_minutes: FAR }).select().single());
  const { page, told } = customer(o, 40);
  await page.client.rpc('submit_payment', { p_code: page.code, p_action: 'pay', p_name: 'Nadia' });
  await until(() => told.includes('alone'));
  const till = Demo.serveLink(be, o.code); // the phone wakes up: nobody taps anything
  await until(() => told.includes('ok')); assert.deepEqual(told, ['wait', 'alone', 'wait', 'ok']);
  assert.deepEqual([be.db.orders[0].status, be.db.orders[0].customer_name], ['paid', 'Nadia']);
  till.close(); page.close();
});

test('two screens: canceled by the merchant meanwhile, their version is the one shown', async () => {
  const { be, sb } = shop();
  const o = ok(await sb.from('orders').insert({ kind: 'order', product_name: 'Robe', amount: 4200, ttl_minutes: FAR }).select().single());
  const { page, told, seen } = customer(o, 40);
  await page.client.rpc('submit_payment', { p_code: page.code, p_action: 'pay', p_name: 'Nadia' });
  await sb.from('orders').update({ status: 'canceled', canceled_by: 'merchant', cancel_reason: 'merchant' }).eq('id', o.id).select();
  const till = Demo.serveLink(be, o.code);
  await until(() => seen.changes > 0);
  const r = ok(await page.client.rpc('get_order', { p_code: page.code, p_track: false }));
  assert.deepEqual([r.status, r.canceled_by, be.db.orders[0].status, told[told.length - 1]], ['canceled', 'merchant', 'canceled', null]);
  till.close(); page.close();
});

test('two screens: paid in cash while the customer’s page is open, the page says so by itself', async () => {
  const { be, sb } = shop();
  const o = ok(await sb.from('orders').insert({ kind: 'quick', product_name: 'Paiement', amount: 500, ttl_minutes: FAR }).select().single());
  const till = Demo.serveLink(be, o.code), { page, told, seen } = customer(o, 40);
  await sleep(40); assert.equal(seen.changes, 0);
  ok(await sb.rpc('mark_order_paid', { p_order_id: o.id, p_method: 'cash' }));
  await until(() => seen.changes > 0);
  const r = ok(await page.client.rpc('get_order', { p_code: page.code, p_track: false }));
  assert.deepEqual([r.status, r.paid_online, told.length], ['paid', false, 0]);
  assert.equal(be.db.orders[0].open_count, 1);
  till.close(); page.close();
});

test('two screens: the merchant’s phone comes and goes, the same page is counted as one opening', async () => {
  const { be, sb } = shop();
  const o = ok(await sb.from('orders').insert({ kind: 'order', product_name: 'Robe', amount: 4200, ttl_minutes: FAR }).select().single());
  const { page } = customer(o, 40); await sleep(20); // opened while nobody listened
  for (let i = 0; i < 3; i++) { const till = Demo.serveLink(be, o.code); await sleep(20); till.close(); }
  assert.deepEqual([be.db.orders[0].open_count, be.db.notifications.filter(n => n.type === 'opened').length], [1, 1]);
  page.close();
});

test('two phones: a first try without network, then a cut, and the link still works each time', async () => {
  const { be, sb } = shop();
  const o = ok(await sb.from('orders').insert({ kind: 'quick', product_name: 'Paiement', amount: 500, ttl_minutes: FAR }).select().single());
  let status; const sent = [], ch = { on() { return ch; }, subscribe(f) { status = f; return ch; }, send(m) { sent.push(m.payload.type); return Promise.resolve('ok'); } };
  const till = Demo.serveLink(be, o.code, { channel: () => ch, removeChannel() { /* fake */ } });
  status('CHANNEL_ERROR'); await sleep(5); assert.deepEqual(sent, []);              // no network yet: nothing goes out, nothing breaks
  status('SUBSCRIBED'); await sleep(5); assert.deepEqual(sent, ['here']);            // found: the merchant says so
  status('CHANNEL_ERROR'); status('SUBSCRIBED'); await sleep(5); assert.deepEqual(sent, ['here', 'here']); // cut, found again
  till.close(); status('SUBSCRIBED'); await sleep(5); assert.equal(sent.length, 2);  // closed for good
});
