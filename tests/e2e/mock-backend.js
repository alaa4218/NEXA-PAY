// In-memory stand-in for the NexaPay Supabase backend (REST, RPC, Auth, Realtime) for the browser tests.
// Same table shapes as the real project; nothing here talks to the real database.
// CDN files (supabase-js, QR library, font) are served from node_modules, pinned to the versions the pages load.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const NM = path.join(__dirname, 'node_modules');
const CDN = [
  ['supabase-js@2.45.4/dist/umd/supabase.js', path.join(NM, '@supabase/supabase-js/dist/umd/supabase.js'), 'text/javascript'],
  ['qrcode-generator@1.4.4/qrcode.js', path.join(NM, 'qrcode-generator/qrcode.js'), 'text/javascript'],
  ['readex-pro:vf@5.3.0/latin-wght-normal.woff2', path.join(NM, '@fontsource-variable/readex-pro/files/readex-pro-latin-wght-normal.woff2'), 'font/woff2'],
];

const UID = '7d7c3b1e-1111-4a2b-9c3d-000000000001';
const PRODUCT_DEFAULTS = { stock: 0, reserved: 0, sold: 0, alert_level: 3, active: true, unit: 'item', track_stock: true };
const uuid = () => crypto.randomUUID();
const iso = ms => new Date(ms).toISOString();
const H = 36e5, D = 864e5;

/* Fictional data: a shop with sales this week and last week, a services business, or a brand-new account. */
function makeDb(kind) {
  const now = Date.now();
  const db = { profiles: [], products: [], customers: [], orders: [], notifications: [], income_reports: [], seq: 0 };
  if (kind === 'new') return db;
  if (kind === 'services') {
    db.profiles.push({ id: UID, name: 'Studio Lina', city: 'Alger', activity: 'Design graphique', order_seq: 0, business_type: 'services' });
    const svc = { id: uuid(), merchant_id: UID, name: 'Logo + charte', price: 25000, stock: 0, reserved: 0, sold: 0, alert_level: 0, active: true, created_at: iso(now - 60 * D), unit: 'package', track_stock: false };
    const hr = { id: uuid(), merchant_id: UID, name: 'Heure de conseil', price: 3000, stock: 0, reserved: 0, sold: 0, alert_level: 0, active: true, created_at: iso(now - 60 * D), unit: 'hour', track_stock: false };
    db.products.push(svc, hr);
    const c = { id: uuid(), merchant_id: UID, name: 'Café Atlas', phone: '213770111222', consent_at: iso(now - 30 * D), notes: null, created_at: iso(now - 40 * D), last_seen_at: null };
    db.customers.push(c);
    let n = 0;
    const I = o => {
      n++;
      db.orders.push(Object.assign({ id: uuid(), merchant_id: UID, seq: n, ref_no: 'FAC-' + String(n).padStart(4, '0'), code: crypto.randomBytes(16).toString('hex'), product_id: svc.id,
        product_name: svc.name, description: null, quantity: 1, amount: 25000, status: 'paid', ttl_minutes: null, expires_at: null, customer_id: c.id, customer_name: c.name, customer_phone: c.phone,
        method: 'card_simulation', cancel_reason: null, canceled_by: null, open_count: 1, opened_at: null, expired_seen_at: null, resolved_at: null, created_at: iso(now - 40 * D), kind: 'invoice',
        unit: 'package', due_at: iso(now - 30 * D), demo: false, stock_reserved: false }, o));
    };
    I({ created_at: iso(now - 50 * D), due_at: iso(now - 43 * D), resolved_at: iso(now - 45 * D) });
    I({ created_at: iso(now - 20 * D), due_at: iso(now - 13 * D), resolved_at: iso(now - 14 * D), product_id: hr.id, product_name: hr.name, unit: 'hour', quantity: 4, amount: 12000, method: 'transfer' });
    I({ created_at: iso(now - 3 * H), resolved_at: iso(now - 2 * H), due_at: iso(now + 6 * D) });
    I({ created_at: iso(now - 12 * D), due_at: iso(now - 5 * D), status: 'pending', method: null, amount: 18000 });
    db.orders.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    db.profiles[0].order_seq = n;
    return db;
  }
  db.profiles.push({ id: UID, name: 'Épicerie Amel', city: 'Oran', activity: 'Épicerie fine', order_seq: 0, business_type: 'shop' });
  const P = (name, price, stock, track = true) => {
    const p = { id: uuid(), merchant_id: UID, name, price, stock, reserved: 0, sold: 0, alert_level: 3, active: true, created_at: iso(now - 30 * D), unit: 'item', track_stock: track };
    db.products.push(p); return p;
  };
  const oil = P('Huile d’olive 1 L', 1200, 12), honey = P('Miel de jujubier', 3500, 0);
  P('Sac cadeau', 300, 0, false);
  for (const [n, pr] of [['Café moulu 250 g', 450], ['Thé vert 200 g', 380], ['Dattes Deglet Nour 1 kg', 900], ['Harissa maison', 350], ['Savon d’Alep', 600]]) P(n, pr, 0, false);
  const C = (name, phone) => {
    const c = { id: uuid(), merchant_id: UID, name, phone, consent_at: iso(now - 9 * D), notes: null, created_at: iso(now - 20 * D), last_seen_at: iso(now - 2 * D) };
    db.customers.push(c); return c;
  };
  const c1 = C('Karim Benali', '213550123456'), c2 = C('Nadia Haddad', '213661987654');
  const O = o => {
    db.seq++;
    const kindTag = { order: 'CMD-', invoice: 'FAC-', quick: 'PR-' }[o.kind || 'order'];
    const row = Object.assign({ id: uuid(), merchant_id: UID, seq: db.seq, ref_no: kindTag + String(db.seq).padStart(4, '0'), code: crypto.randomBytes(16).toString('hex'), product_id: null,
      product_name: 'Vente', description: null, quantity: 1, amount: 1000, status: 'pending', ttl_minutes: null, expires_at: null, customer_id: null, customer_name: null, customer_phone: null,
      method: null, cancel_reason: null, canceled_by: null, open_count: 0, opened_at: null, expired_seen_at: null, resolved_at: null, created_at: iso(now - H), kind: 'order', unit: null, due_at: null,
      demo: false, stock_reserved: false }, o);
    db.orders.push(row); return row;
  };
  // last week
  for (let i = 0; i < 6; i++) {
    O({ kind: 'order', product_id: oil.id, product_name: oil.name, unit: 'item', quantity: 1 + (i % 2), amount: 1200 * (1 + (i % 2)), status: 'paid', method: 'card_simulation',
      created_at: iso(now - (8 + i) * D), resolved_at: iso(now - (8 + i) * D + H), customer_id: c1.id, customer_name: c1.name });
  }
  // yesterday and today
  O({ kind: 'quick', product_name: 'Paiement rapide', amount: 2500, status: 'paid', method: 'cash', created_at: iso(now - 26 * H), resolved_at: iso(now - 26 * H + 60000) });
  O({ kind: 'invoice', product_name: 'Commande traiteur', amount: 3000, status: 'paid', method: 'transfer', created_at: iso(now - 5 * D), resolved_at: iso(now - 26 * H + 120000),
    due_at: iso(now + 2 * D), customer_id: c2.id, customer_name: c2.name, customer_phone: c2.phone });
  O({ kind: 'order', product_id: oil.id, product_name: oil.name, unit: 'item', amount: 1200, status: 'paid', method: 'card_simulation', created_at: iso(now - 40 * 60000), resolved_at: iso(now - 35 * 60000), customer_name: 'Sofiane' });
  O({ kind: 'quick', product_name: 'Paiement rapide', amount: 800, status: 'paid', method: 'card_simulation', created_at: iso(now - 20 * 60000), resolved_at: iso(now - 19 * 60000) });
  // waiting, failed, expired
  O({ kind: 'order', product_id: oil.id, product_name: oil.name, unit: 'item', quantity: 2, amount: 2400, status: 'pending', ttl_minutes: 1440, expires_at: iso(now + 20 * H), created_at: iso(now - 4 * H),
    customer_id: c2.id, customer_name: c2.name, customer_phone: c2.phone, open_count: 1, opened_at: iso(now - 3 * H), stock_reserved: true });
  O({ kind: 'invoice', product_name: 'Panier garni (commande spéciale)', amount: 6000, status: 'pending', due_at: iso(now - 2 * D), created_at: iso(now - 9 * D), customer_id: c1.id, customer_name: c1.name, customer_phone: c1.phone });
  O({ kind: 'order', product_name: 'Coffret épices', amount: 1800, status: 'failed', created_at: iso(now - 3 * D), resolved_at: iso(now - 3 * D + H), customer_name: 'Yacine' });
  O({ kind: 'order', product_name: 'Coffret épices', amount: 1800, status: 'expired', created_at: iso(now - 5 * D), resolved_at: iso(now - 4 * D) });
  db.products[0].reserved = 2;
  db.orders.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  db.notifications.push({ id: uuid(), merchant_id: UID, type: 'opened', order_id: db.orders.find(o => o.status === 'pending' && o.kind === 'order').id, product_id: null,
    data: { ref: 'CMD-0010', customer: 'Nadia Haddad' }, read_at: null, created_at: iso(now - 3 * H) });
  db.notifications.push({ id: uuid(), merchant_id: UID, type: 'out_of_stock', order_id: null, product_id: honey.id, data: { product: honey.name, stock: 0 }, read_at: null, created_at: iso(now - 5 * H) });
  db.profiles[0].order_seq = db.seq;
  return db;
}

/* The PostgREST filter subset the app uses. */
function applyFilters(rows, q) {
  let out = rows.slice();
  for (const [k, v] of q.entries()) {
    if (['select', 'order', 'limit', 'columns', 'on_conflict', 'offset'].includes(k)) continue;
    const [op, ...rest] = v.split('.'); const val = rest.join('.');
    if (op === 'eq') out = out.filter(r => String(r[k]) === val);
    else if (op === 'is') out = out.filter(r => (val === 'null' ? r[k] == null : String(r[k]) === val));
    else if (op === 'in') { const set = val.replace(/^\(|\)$/g, '').split(','); out = out.filter(r => set.includes(String(r[k]))); }
  }
  const ord = q.get('order');
  if (ord) { const [col, dir] = ord.split('.'); out.sort((a, b) => (a[col] < b[col] ? -1 : a[col] > b[col] ? 1 : 0) * (dir === 'desc' ? -1 : 1)); }
  if (q.get('limit')) out = out.slice(0, Number(q.get('limit')));
  return out;
}

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt() {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: UID, role: 'authenticated', aal: 'aal1', session_id: uuid(), email: 'marchand@example.invalid', exp: now + 3600, iat: now }) + '.sig';
}

/* Routes the CDN, Supabase REST/RPC/Auth and the Realtime websocket of one browser context to the in-memory db. */
async function attachMocks(ctx, db) {
  const sockets = [];
  let joins = 0; // how many times the app joined its own live channel (realtime:nx-…)
  const user = () => ({ id: UID, aud: 'authenticated', role: 'authenticated', email: 'marchand@example.invalid', app_metadata: { provider: 'email' }, user_metadata: { shop_name: 'Épicerie Amel' }, created_at: '2026-01-01T00:00:00Z' });
  const session = () => ({ access_token: jwt(), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r' + Math.random(), user: user() });
  const pushRealtime = (table, type, record) => {
    for (const s of sockets) for (const ch of s.channels) {
      const ids = ch.bindings.map((b, i) => ({ b, id: i + 1 })).filter(({ b }) => b.table === table && (b.event === '*' || b.event === type)).map(x => x.id);
      if (ids.length) {
        s.ws.send(JSON.stringify({ topic: ch.topic, event: 'postgres_changes', ref: null,
          payload: { ids, data: { type, schema: 'public', table, commit_timestamp: iso(Date.now()), columns: [], record, old_record: type === 'UPDATE' ? { id: record.id } : undefined, errors: null } } }));
      }
    }
  };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };

  await ctx.route('https://cdn.jsdelivr.net/**', r => {
    const u = r.request().url();
    const hit = CDN.find(([key]) => u.includes(key));
    if (hit) return r.fulfill({ body: fs.readFileSync(hit[1]), contentType: hit[2], headers: cors });
    return r.fulfill({ status: 404, body: '', headers: cors });
  });

  await ctx.routeWebSocket(/supabase\.co\/realtime\/v1\/websocket/, ws => {
    const s = { ws, channels: [] }; sockets.push(s);
    ws.onMessage(raw => {
      const m = JSON.parse(String(raw));
      const reply = (payload = { status: 'ok', response: {} }) => ws.send(JSON.stringify({ topic: m.topic, event: 'phx_reply', payload, ref: m.ref, join_ref: m.join_ref }));
      if (m.event === 'phx_join') {
        if (String(m.topic).startsWith('realtime:nx-')) joins++;
        const bindings = (m.payload.config && m.payload.config.postgres_changes) || [];
        s.channels = s.channels.filter(c => c.topic !== m.topic).concat([{ topic: m.topic, bindings }]);
        reply({ status: 'ok', response: { postgres_changes: bindings.map((b, i) => Object.assign({}, b, { id: i + 1 })) } });
      } else if (m.event === 'phx_leave') { s.channels = s.channels.filter(c => c.topic !== m.topic); reply(); }
      else if (m.event === 'heartbeat') reply();
    });
    ws.onClose(() => { const i = sockets.indexOf(s); if (i >= 0) sockets.splice(i, 1); });
  });

  await ctx.route('https://dolcwgdhmbnnulxfvxkd.supabase.co/**', async r => {
    const req = r.request(), u = new URL(req.url()), m = req.method(), p = u.pathname;
    const json = (o, status = 200) => r.fulfill({ status, body: o === undefined ? '' : JSON.stringify(o), contentType: 'application/json', headers: cors });
    if (m === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
    if (p === '/auth/v1/token') {
      const body = JSON.parse(req.postData() || '{}');
      if (u.searchParams.get('grant_type') === 'password' && body.password !== 'demo1234') return json({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
      return json(session());
    }
    if (p === '/auth/v1/user') return json(user());
    if (p === '/auth/v1/logout') return r.fulfill({ status: 204, headers: cors });
    if (p.startsWith('/rest/v1/rpc/')) {
      const fn = p.split('/').pop(), a = JSON.parse(req.postData() || '{}');
      const byCode = c => db.orders.find(o => o.code === c);
      if (fn === 'expire_due_orders') return json(0);
      // ---- admin console (admin.html): the same JSON shapes as the private.admin_* functions
      if (fn.startsWith('admin_')) {
        if (db.adminDenied) return json({ code: '42501', message: 'ACCES_REFUSE', details: null, hint: null }, 403);
        const pr = db.profiles[0] || { id: UID, name: 'NexaPay' }, paid = db.orders.filter(o => o.status === 'paid');
        const S = (arr, f) => arr.reduce((t, x) => t + Number(f(x)), 0);
        const oj = o => Object.assign({}, o, { merchant_name: pr.name, late: o.kind === 'invoice' && o.status === 'pending' && Date.parse(o.due_at) < Date.now(),
          phone: o.customer_phone, phone_masked: o.customer_phone ? '+213 ••• ••• ' + o.customer_phone.slice(-2) : null, has_phone: !!o.customer_phone });
        const by = st => db.orders.filter(o => o.status === st).length;
        const merchant = { id: pr.id, name: pr.name, city: pr.city, activity: pr.activity, business_type: pr.business_type, email: 'marchand@example.invalid',
          created_at: iso(Date.now() - 40 * D), last_sign_in_at: iso(Date.now() - H), suspended: false, is_admin: false };
        if (fn === 'admin_whoami') return json({ user_id: UID, email: 'equipe@nexapay.test', idle_minutes: null, server_now: iso(Date.now()) });
        if (fn === 'admin_end_session' || fn === 'admin_ping') return json({ ok: true });
        if (fn === 'admin_overview') return json({ generated_at: iso(Date.now()), merchants: db.profiles.length, merchants_with_orders: 1, merchants_active_30d: 1, merchants_suspended: 0,
          products: db.products.length, customers: db.customers.length, income_reports: 0,
          orders: { total: db.orders.length, pending: by('pending'), paid: by('paid'), failed: by('failed'), expired: by('expired'), canceled: by('canceled'), late: 1, demo_seed: 0 },
          amounts: { paid: S(paid, o => o.amount), paid_link: S(paid.filter(o => o.method === 'card_simulation'), o => o.amount), paid_declared: S(paid.filter(o => o.method !== 'card_simulation'), o => o.amount),
            pending: S(db.orders.filter(o => o.status === 'pending'), o => o.amount), failed: 0, expired: 0, paid_demo_seed: 0 },
          by_kind: {}, weeks: Array.from({ length: 12 }, (_, i) => ({ week: iso(Date.now() - (11 - i) * 7 * D).slice(0, 10), signups: i % 3, orders: 2 + i, paid_amount: 1000 * (i + 1) })) });
        if (fn === 'admin_merchants') return json({ total: 1, rows: [Object.assign({}, merchant, { n_products: db.products.length, n_customers: db.customers.length, n_orders: db.orders.length,
          n_paid: paid.length, paid_amount: S(paid, o => o.amount), last_order_at: db.orders[0] && db.orders[0].created_at })] });
        if (fn === 'admin_merchant') return json(a.p_merchant !== pr.id ? null : { profile: Object.assign({}, merchant, { order_seq: pr.order_seq, email_confirmed_at: iso(Date.now() - 40 * D), banned_until: null }),
          products: db.products, customers: db.customers.map(c => Object.assign({}, c, { phone_masked: c.phone ? '+213 ••• ••• ' + c.phone.slice(-2) : null, has_phone: !!c.phone })),
          orders: db.orders.map(oj), orders_total: db.orders.length, orders_by_status: { paid: by('paid'), pending: by('pending'), failed: by('failed'), expired: by('expired') },
          paid_amount: S(paid, o => o.amount), income_reports: [] });
        if (fn === 'admin_orders') return json({ total: db.orders.length, amount: S(db.orders, o => o.amount), paid_amount: S(paid, o => o.amount), rows: db.orders.map(oj) });
        if (fn === 'admin_audit_log') return json({ total: 1, rows: [{ id: 1, at: iso(Date.now() - 60000), admin_email: 'equipe@nexapay.test', action: 'session.start', merchant_id: null, merchant_name: null, detail: {} }] });
      }
      if (fn === 'mark_order_paid') {
        const o = db.orders.find(x => x.id === a.p_order_id);
        Object.assign(o, { status: 'paid', method: a.p_method, resolved_at: iso(Date.now()) });
        return json(o);
      }
      if (fn === 'income_preview') {
        const months = a.p_months;
        const monthly = Array.from({ length: months }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - months + i); return { month: d.toISOString().slice(0, 7), verified: 12000 + i * 900, declared: 3000 + (i % 3) * 700 }; });
        const total = monthly.reduce((s, x) => s + x.verified + x.declared, 0), ver = monthly.reduce((s, x) => s + x.verified, 0);
        return json({ months, total, avg_month: Math.round(total / months), n_paid: 64, verified: ver, verified_share: ver / total, active_months: months,
          score: { total: 71, activity: 20, regularity: 17, collection: 18, diversity: 16 }, invoices: { paid_rate: 0.9, n_due: 10, n_overdue: 1, avg_delay_days: 4 },
          clients: { n: 14, top_share: 0.22, returning: 6 }, monthly });
      }
      if (fn === 'get_order') {
        const o = byCode(a.p_code);
        if (!o) return json(null);
        if (a.p_track && o.status === 'pending') { o.open_count++; o.opened_at = iso(Date.now()); }
        const pr = db.profiles[0] || {};
        return json({ ref_no: o.ref_no, kind: o.kind, product_name: o.product_name, quantity: o.quantity, unit: o.unit, description: o.description, amount: o.amount, status: o.status,
          expires_at: o.expires_at, due_at: o.due_at, resolved_at: o.resolved_at, merchant_name: pr.name || 'NexaPay', merchant_city: pr.city || null, billed_to: o.kind === 'invoice' ? o.customer_name : null,
          customer_name: o.customer_name, canceled_by: o.canceled_by, paid_online: o.method === 'card_simulation', server_now: iso(Date.now()) });
      }
      if (fn === 'submit_payment') {
        const o = byCode(a.p_code);
        if (!o || o.status !== 'pending') return json({ ok: false, error: 'not_pending' });
        if (!a.p_name || a.p_name.trim().length < 2) return json({ ok: false, error: 'name_required' });
        const st = { pay: 'paid', decline: 'failed', cancel: 'canceled' }[a.p_action];
        Object.assign(o, { status: st, method: st === 'paid' ? 'card_simulation' : null, resolved_at: iso(Date.now()), customer_name: o.customer_name || a.p_name,
          canceled_by: st === 'canceled' ? 'customer' : null, cancel_reason: a.p_reason || null });
        const n = { id: uuid(), merchant_id: UID, type: st, order_id: o.id, product_id: null, data: { ref: o.ref_no, amount: o.amount, customer: a.p_name, reason: a.p_reason }, read_at: null, created_at: iso(Date.now()) };
        db.notifications.unshift(n);
        setTimeout(() => { pushRealtime('orders', 'UPDATE', o); pushRealtime('notifications', 'INSERT', n); }, 50);
        return json({ ok: true, status: st });
      }
      return json({ code: 'PGRST202', message: 'mock: unknown rpc ' + fn }, 404);
    }
    if (p.startsWith('/rest/v1/')) {
      const table = p.split('/').pop(), rows = db[table];
      if (!rows) return json({ message: 'unknown table' }, 404);
      const single = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
      const prefer = req.headers()['prefer'] || '';
      const out = list => (prefer.includes('return=representation') || m === 'GET'
        ? (single ? json(list[0] || null, list.length === 1 ? 200 : 406) : json(list))
        : r.fulfill({ status: m === 'POST' ? 201 : 204, headers: cors }));
      if (m === 'GET') return out(applyFilters(rows, u.searchParams));
      if (m === 'POST') {
        let body = JSON.parse(req.postData() || '[]'); if (!Array.isArray(body)) body = [body];
        const made = body.map(b => {
          if (prefer.includes('merge-duplicates') && b.id) { const ex = rows.find(x => x.id === b.id); if (ex) return Object.assign(ex, b); }
          const row = Object.assign({ id: uuid(), merchant_id: UID, created_at: iso(Date.now()) }, b);
          if (table === 'profiles') { row.id = b.id || UID; delete row.merchant_id; row.order_seq = row.order_seq || 0; }
          if (table === 'orders') {
            const pr = db.profiles[0]; pr.order_seq = (pr.order_seq || 0) + 1;
            const pd = b.product_id && db.products.find(x => x.id === b.product_id);
            Object.assign(row, { seq: pr.order_seq, ref_no: { order: 'CMD-', invoice: 'FAC-', quick: 'PR-' }[b.kind] + String(pr.order_seq).padStart(4, '0'), code: crypto.randomBytes(16).toString('hex'),
              status: 'pending', expires_at: b.ttl_minutes ? iso(Date.now() + b.ttl_minutes * 60000) : null, open_count: 0, method: null, resolved_at: null, demo: false, stock_reserved: !!(pd && pd.track_stock) });
            if (pd && pd.track_stock) pd.reserved += b.quantity || 1;
          }
          if (table === 'customers') Object.assign(row, { consent_at: null, notes: null, last_seen_at: null });
          // the column defaults of public.products in the real project
          if (table === 'products') Object.keys(PRODUCT_DEFAULTS).forEach(k => { if (row[k] === undefined) row[k] = PRODUCT_DEFAULTS[k]; });
          rows.unshift(row); return row;
        });
        return out(made);
      }
      if (m === 'PATCH') { const body = JSON.parse(req.postData() || '{}'); const hit = applyFilters(rows, u.searchParams); hit.forEach(x => Object.assign(x, body)); return out(hit); }
      if (m === 'DELETE') { const hit = applyFilters(rows, u.searchParams); db[table] = rows.filter(x => !hit.includes(x)); return out(hit); }
    }
    return json({ message: 'mock: unhandled ' + m + ' ' + p }, 404);
  });

  return { pushRealtime, realtimeJoins: () => joins, resetJoins: () => { joins = 0; } };
}

module.exports = { UID, makeDb, attachMocks };
