/* NexaPay · demo backend, in the browser.
   Lets anyone try the whole app without an account. It answers the calls the pages make to supabase-js and applies the same
   rules as the database (references, stock, expiry, notifications, income file). Everything stays in this browser.
   One exception: when a demo QR is scanned by a second phone, the two phones exchange a few short messages through
   Supabase Realtime "broadcast". Those messages are not stored anywhere (see talk()). */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.NexaDemo = make();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

const MIN = 6e4, DAY = 864e5, TZ = 36e5; // Algiers is UTC+1 all year
const TABLES = ['profiles', 'products', 'customers', 'orders', 'notifications', 'income_reports'];
const KINDS = ['order', 'invoice', 'quick'], UNITS = ['item', 'fixed', 'package', 'hour', 'day', 'month'];
const PREFIX = { order: 'CMD-', invoice: 'FAC-', quick: 'PR-' };
const REASONS = ['price', 'changed_mind', 'delivery', 'not_as_described', 'found_elsewhere', 'other'];
const CODE = /^[0-9a-f]{32}$/;

const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const iso = ms => new Date(ms).toISOString();
const at = v => (v ? Date.parse(v) : NaN);
const sum = (list, f) => list.reduce((s, x) => s + Number(f(x)), 0);
const round = (n, d = 0) => { const k = Math.pow(10, d); return Math.round((Number(n) + Number.EPSILON) * k) / k; };
const hex = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); };
const uuid = () => { const h = hex(16); return [h.slice(0, 8), h.slice(8, 12), '4' + h.slice(13, 16), 'a' + h.slice(17, 20), h.slice(20, 32)].join('-'); };

class DbError extends Error { constructor(message, code) { super(message); this.code = code || 'P0001'; } }
const check = (ok, table, name) => { if (!ok) throw new DbError(`new row for relation "${table}" violates check constraint "${table}_${name}_check"`, '23514'); };
const textIn = (v, a, b) => typeof v === 'string' && v.length >= a && v.length <= b;

/* same as public.nx_normalize_phone */
function normPhone(p) {
  let d = String(p == null ? '' : p).replace(/[^0-9+]/g, '');
  if (!d) return null;
  if (d[0] === '+') d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (d[0] === '0' && (d.length === 9 || d.length === 10)) d = '213' + d.slice(1);
  d = d.replace(/\D/g, '');
  return /^[1-9][0-9]{7,14}$/.test(d) ? d : null;
}

/* ---------- the calls of supabase-js the app uses: from(table).select().eq()… ---------- */
class Query {
  constructor(exec, table) { Object.assign(this, { exec, table, op: 'select', filters: [], sorts: [], max: null, mode: 'many', cols: '*', back: false }); }
  select(cols) { this.cols = cols || '*'; if (this.op !== 'select') this.back = true; return this; }
  insert(rows) { this.op = 'insert'; this.rows = [].concat(rows); return this; }
  upsert(rows) { this.op = 'upsert'; this.rows = [].concat(rows); return this; }
  update(patch) { this.op = 'update'; this.patch = patch; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(c, v) { this.filters.push(r => r[c] === v || String(r[c]) === String(v)); return this; }
  is(c, v) { this.filters.push(r => (v === null ? r[c] == null : r[c] === v)); return this; }
  in(c, list) { this.filters.push(r => list.map(String).includes(String(r[c]))); return this; }
  order(c, o) { this.sorts.push([c, !o || o.ascending !== false]); return this; }
  limit(n) { this.max = n; return this; }
  single() { this.mode = 'one'; return this; }
  maybeSingle() { this.mode = 'maybe'; return this; }
  then(ok, ko) { return this.exec(this).then(ok, ko); }
}

/* ---------- tables and rules ----------
   opts: tables (existing rows, used as they are), uid, now (a clock, for tests), onChange (called after each write) */
function createBackend(opts = {}) {
  const now = opts.now || Date.now, uid = opts.uid || 'demo';
  const db = opts.tables || {};
  TABLES.forEach(k => { if (!Array.isArray(db[k])) db[k] = []; });
  const channels = new Set();
  let pending = [];
  const emit = (table, type, row, old) => pending.push({ table, type, row: clone(row), old: clone(old) });
  const find = (table, id) => db[table].find(x => x.id === id);

  /* ----- triggers ----- */
  function notify(type, o, data, productId) {
    const n = { id: uuid(), merchant_id: uid, type, order_id: o ? o.id : null, product_id: productId || null, data, read_at: null, created_at: iso(now()) };
    db.notifications.push(n);
    emit('notifications', 'INSERT', n);
  }
  function updateProduct(p, patch) {
    const old = clone(p), n = Object.assign({}, p, patch, { id: p.id, merchant_id: p.merchant_id });
    check(textIn(n.name, 1, 80), 'products', 'name');
    check(n.price >= 0 && n.price <= 1e7, 'products', 'price');
    check(n.stock >= 0 && n.stock <= 1e5, 'products', 'stock');
    check(n.alert_level >= 0 && n.alert_level <= 1e5, 'products', 'alert_level');
    Object.assign(p, n);
    if (p.active && p.track_stock && p.stock !== old.stock) {
      const data = { product: p.name, stock: p.stock, reserved: p.reserved };
      if (p.stock === 0 && old.stock > 0) notify('out_of_stock', null, data, p.id);
      else if (p.stock > 0 && p.stock <= p.alert_level && old.stock > p.alert_level) notify('low_stock', null, data, p.id);
    }
    emit('products', 'UPDATE', p, { id: p.id });
    return p;
  }
  function insertOrder(src) {
    const o = Object.assign({ id: uuid(), merchant_id: uid, seq: 0, ref_no: '', code: '', product_id: null, product_name: null, description: null, quantity: 1, amount: 0, status: 'pending',
      ttl_minutes: null, expires_at: null, customer_id: null, customer_name: null, customer_phone: null, method: null, cancel_reason: null, canceled_by: null, open_count: 0, opened_at: null,
      expired_seen_at: null, resolved_at: null, created_at: iso(now()), kind: 'order', unit: null, due_at: null, demo: false, stock_reserved: false }, clone(src), { merchant_id: uid });
    const p = o.product_id ? find('products', o.product_id) : null;
    if (o.product_id && !p) throw new DbError('PRODUIT_INTROUVABLE');
    if (p) o.unit = o.unit || p.unit;
    if (o.customer_id && !find('customers', o.customer_id)) throw new DbError('CLIENT_INTROUVABLE');
    if (o.kind === 'invoice' && !o.customer_id && !String(o.customer_name || '').trim()) throw new DbError('CLIENT_REQUIS');
    check(KINDS.includes(o.kind), 'orders', 'kind');
    check(textIn(o.product_name, 1, 120), 'orders', 'product_name');
    check(o.amount >= 100 && o.amount <= 1e7, 'orders', 'amount');
    check(o.quantity >= 1 && o.quantity <= 999, 'orders', 'quantity');
    check(o.description == null || o.description.length <= 200, 'orders', 'description');
    if (!o.demo) Object.assign(o, { status: 'pending', method: null, cancel_reason: null, canceled_by: null, resolved_at: null, open_count: 0, opened_at: null, expired_seen_at: null, created_at: iso(now()) });
    o.seq = db.orders.reduce((m, x) => (x.kind === o.kind ? Math.max(m, x.seq) : m), 0) + 1;
    o.ref_no = PREFIX[o.kind] + String(o.seq).padStart(4, '0');
    o.code = hex(16);
    if (o.kind === 'invoice') {
      o.ttl_minutes = null; o.expires_at = null;
      o.due_at = o.due_at || iso(at(o.created_at) + 15 * DAY);
    } else {
      o.due_at = null;
      if (o.ttl_minutes != null && !o.expires_at) o.expires_at = iso(at(o.created_at) + o.ttl_minutes * MIN);
    }
    o.stock_reserved = false;
    if (o.status === 'pending') {
      o.resolved_at = null;
      if (p && p.track_stock) {
        if (p.stock < o.quantity) throw new DbError('STOCK_EPUISE');
        updateProduct(p, { stock: p.stock - o.quantity, reserved: p.reserved + o.quantity });
        o.stock_reserved = true;
      }
    } else if (!o.resolved_at) o.resolved_at = o.created_at;
    db.orders.push(o);
    emit('orders', 'INSERT', o);
    return o;
  }
  /* viaLink: the change comes from the customer page */
  function updateOrder(o, patch, viaLink) {
    const old = clone(o), n = Object.assign({}, o, clone(patch));
    ['id', 'merchant_id', 'seq', 'ref_no', 'code', 'kind', 'demo', 'stock_reserved', 'quantity', 'amount', 'unit', 'due_at', 'product_name', 'created_at'].forEach(k => { n[k] = old[k]; });
    if (n.product_id && n.product_id !== old.product_id) n.product_id = old.product_id;
    if (n.customer_id && n.customer_id !== old.customer_id && !find('customers', n.customer_id)) throw new DbError('CLIENT_INTROUVABLE');
    if (old.status !== 'pending') {
      if (n.status !== old.status) throw new DbError('COMMANDE_DEJA_CLOTUREE');
      ['method', 'resolved_at', 'cancel_reason', 'canceled_by'].forEach(k => { n[k] = old[k]; });
    } else if (n.status === 'pending') Object.assign(n, { method: null, resolved_at: null, cancel_reason: null, canceled_by: null });
    else {
      if (viaLink) { if (n.status === 'paid' || n.status === 'failed') n.method = 'card_simulation'; }
      else if (n.status === 'paid') { if (!['cash', 'transfer', 'other'].includes(n.method)) throw new DbError('METHODE_INVALIDE'); }
      else if (n.status === 'failed') throw new DbError('ACTION_INTERDITE');
      else if (n.status === 'canceled') Object.assign(n, { method: null, canceled_by: 'merchant', cancel_reason: 'merchant' });
      else Object.assign(n, { method: null, canceled_by: null, cancel_reason: null });
      n.resolved_at = iso(now());
      const p = old.product_id ? find('products', old.product_id) : null;
      if (p && n.status === 'paid') updateProduct(p, { reserved: old.stock_reserved ? Math.max(p.reserved - old.quantity, 0) : p.reserved, sold: p.sold + old.quantity });
      else if (p && old.stock_reserved) updateProduct(p, { reserved: Math.max(p.reserved - old.quantity, 0), stock: p.stock + old.quantity });
    }
    Object.assign(o, n);
    const data = { ref: o.ref_no, product: o.product_name, amount: o.amount, customer: o.customer_name, kind: o.kind };
    if (!old.opened_at && o.opened_at && o.status === 'pending') notify('opened', o, data);
    if (old.status === 'pending' && (o.status === 'paid' || o.status === 'failed') && o.method === 'card_simulation') notify(o.status, o, data);
    else if (old.status === 'pending' && o.status === 'canceled' && o.canceled_by === 'customer') notify('canceled', o, Object.assign(data, { reason: o.cancel_reason }));
    if (!old.expired_seen_at && o.expired_seen_at) notify('expired_visit', o, data);
    emit('orders', 'UPDATE', o, { id: o.id });
    return o;
  }
  function saveCustomer(src, existing) {
    const c = Object.assign(existing ? clone(existing) : { id: uuid(), merchant_id: uid, name: '', phone: null, consent_at: null, notes: null, created_at: iso(now()), last_seen_at: null }, clone(src), { merchant_id: uid });
    check(textIn(c.name, 1, 80), 'customers', 'name');
    check(c.phone == null || /^[1-9][0-9]{7,14}$/.test(c.phone), 'customers', 'phone');
    check(c.notes == null || c.notes.length <= 1000, 'customers', 'notes');
    if (c.phone && db.customers.some(x => x.id !== c.id && x.phone === c.phone)) throw new DbError('duplicate key value violates unique constraint "customers_merchant_phone_key"', '23505');
    if (existing) { Object.assign(existing, c); emit('customers', 'UPDATE', existing, { id: c.id }); return existing; }
    db.customers.push(c);
    emit('customers', 'INSERT', c);
    return c;
  }
  function insertRow(table, src) {
    if (table === 'orders') return insertOrder(src);
    if (table === 'customers') return saveCustomer(src);
    if (table === 'products') {
      const p = Object.assign({ id: uuid(), name: '', price: 0, stock: 0, reserved: 0, sold: 0, alert_level: 3, active: true, created_at: iso(now()), unit: 'item', track_stock: true }, clone(src), { merchant_id: uid });
      check(textIn(p.name, 1, 80), 'products', 'name');
      check(p.price >= 0 && p.price <= 1e7, 'products', 'price');
      check(p.stock >= 0 && p.stock <= 1e5, 'products', 'stock');
      db.products.push(p); emit('products', 'INSERT', p); return p;
    }
    if (table === 'profiles') { const r = Object.assign({ id: uid, name: '', city: null, activity: null, order_seq: 0, business_type: null }, clone(src)); db.profiles.push(r); return r; }
    throw new DbError('permission denied for table ' + table, '42501');
  }
  function updateRow(table, row, patch) {
    if (table === 'orders') return updateOrder(row, patch);
    if (table === 'products') return updateProduct(row, clone(patch));
    if (table === 'customers') return saveCustomer(patch, row);
    Object.assign(row, clone(patch), { id: row.id });
    return row;
  }
  function deleteRow(table, row) {
    db[table].splice(db[table].indexOf(row), 1);
    const fk = { products: 'product_id', customers: 'customer_id' }[table];
    if (fk) db.orders.forEach(o => { if (o[fk] === row.id) o[fk] = null; }); // on delete set null
    if (table === 'products' || table === 'orders') { const k = table === 'orders' ? 'order_id' : 'product_id'; db.notifications = db.notifications.filter(n => n[k] !== row.id); } // on delete cascade
    emit(table, 'DELETE', {}, { id: row.id });
    return row;
  }

  /* ----- running a statement: all or nothing, then tell the listeners ----- */
  function attempt(fn, writes) {
    const before = {};
    TABLES.forEach(k => { before[k] = db[k].map(r => Object.assign({}, r)); });
    const rows = {}; // keep the same row objects, so callers that hold the tables still see them
    TABLES.forEach(k => { rows[k] = db[k].slice(); });
    try {
      const out = fn(), ev = pending, to = [...channels].filter(ch => ch.live); pending = [];
      if (ev.length && to.length) setTimeout(() => tell(ev, to), 0); // only who was listening when it happened, like the real service
      if (opts.onChange && (writes || ev.length)) opts.onChange(ev);
      return { data: clone(out === undefined ? null : out), error: null };
    } catch (e) {
      if (!(e instanceof DbError)) throw e;
      pending = [];
      TABLES.forEach(k => { db[k].length = 0; rows[k].forEach((r, i) => { Object.keys(r).forEach(f => delete r[f]); db[k].push(Object.assign(r, before[k][i])); }); });
      return { data: null, error: { message: e.message, code: e.code, details: null, hint: null } };
    }
  }
  function tell(events, to) {
    events.forEach(ev => to.forEach(ch => {
      if (ch.live) ch.on_.forEach(l => { if (l.table === ev.table && (l.event === '*' || l.event === ev.type)) l.cb({ schema: 'public', table: ev.table, eventType: ev.type, new: ev.row, old: ev.old || {}, commit_timestamp: iso(now()) }); });
    }));
  }
  function run(q) {
    if (!TABLES.includes(q.table)) return { data: null, error: { message: `relation "public.${q.table}" does not exist`, code: '42P01' } };
    const res = attempt(() => {
      const match = () => db[q.table].filter(r => q.filters.every(f => f(r)));
      if (q.op === 'insert') return q.rows.map(r => insertRow(q.table, r));
      if (q.op === 'upsert') return q.rows.map(r => { const ex = r.id && find(q.table, r.id); return ex ? updateRow(q.table, ex, r) : insertRow(q.table, r); });
      if (q.op === 'update') return match().map(r => updateRow(q.table, r, q.patch));
      if (q.op === 'delete') return match().map(r => deleteRow(q.table, r));
      const list = match();
      q.sorts.slice().reverse().forEach(([c, up]) => list.sort((a, b) => (a[c] === b[c] ? 0 : a[c] == null ? 1 : b[c] == null ? -1 : a[c] < b[c] ? -1 : 1) * (up ? 1 : -1)));
      return q.max == null ? list : list.slice(0, q.max);
    }, q.op !== 'select');
    if (res.error || (q.op !== 'select' && !q.back)) return { data: null, error: res.error };
    let data = res.data;
    if (q.cols !== '*') { const cols = q.cols.split(',').map(c => c.trim()); data = data.map(r => Object.fromEntries(cols.map(c => [c, r[c]]))); }
    if (q.mode === 'many') return { data, error: null };
    if (data.length === 1) return { data: data[0], error: null };
    if (q.mode === 'maybe' && !data.length) return { data: null, error: null };
    return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' } };
  }

  /* ----- functions (rpc), same results as the ones in the database ----- */
  const closeIfDue = o => { if (o && o.status === 'pending' && o.expires_at && at(o.expires_at) <= now()) { updateOrder(o, { status: 'expired' }); return true; } return false; };
  const RPC = {
    expire_due_orders: () => db.orders.filter(o => closeIfDue(o)).length,
    mark_order_paid({ p_order_id, p_method }) {
      if (!['cash', 'transfer', 'other'].includes(p_method)) throw new DbError('METHODE_INVALIDE');
      const o = find('orders', p_order_id);
      if (!o) throw new DbError('COMMANDE_INTROUVABLE');
      if (o.status !== 'pending') throw new DbError('COMMANDE_DEJA_CLOTUREE');
      return updateOrder(o, { status: 'paid', method: p_method });
    },
    restock({ p_product_id, p_qty }) {
      if (!(p_qty >= 1 && p_qty <= 10000)) throw new DbError('QUANTITE_INVALIDE');
      const p = find('products', p_product_id);
      if (!p) throw new DbError('PRODUIT_INTROUVABLE');
      return updateProduct(p, { stock: p.stock + p_qty });
    },
    wipe_my_data() {
      const n = { orders: db.orders.length, customers: db.customers.length, products: db.products.length, reports: db.income_reports.length };
      ['notifications', 'income_reports', 'orders', 'customers', 'products'].forEach(k => { db[k].length = 0; });
      return n;
    },
    income_preview: ({ p_months }) => incomeSummary(p_months),
    create_income_report({ p_months, p_consent }) {
      if (!p_consent) throw new DbError('ACCORD_REQUIS');
      const r = { id: uuid(), merchant_id: uid, code: hex(16), months: p_months === 6 ? 6 : 12, snapshot: incomeSummary(p_months), created_at: iso(now()), consent_at: iso(now()),
        expires_at: iso(now() + 30 * DAY), revoked_at: null, open_count: 0 };
      db.income_reports.push(r);
      return r;
    },
    revoke_income_report({ p_id }) {
      const r = find('income_reports', p_id);
      if (!r) throw new DbError('DOSSIER_INTROUVABLE');
      r.revoked_at = r.revoked_at || iso(now());
      return r;
    },
    get_income_report({ p_code }) {
      const r = db.income_reports.find(x => x.code === p_code);
      if (!r) return null;
      const status = r.revoked_at ? 'revoked' : at(r.expires_at) <= now() ? 'expired' : 'valid', pr = db.profiles[0] || {};
      if (status === 'valid') r.open_count++;
      return { status, holder: pr.name || 'Titulaire', city: pr.city || null, activity: pr.activity || null, business_type: pr.business_type || null, created_at: r.created_at,
        expires_at: r.expires_at, months: r.months, server_now: iso(now()), snapshot: status === 'valid' ? r.snapshot : null };
    },
    get_order({ p_code, p_track }) {
      const o = CODE.test(p_code || '') ? db.orders.find(x => x.code === p_code) : null;
      if (!o) return null;
      closeIfDue(o);
      if (p_track && o.status === 'pending') updateOrder(o, { open_count: o.open_count + 1, opened_at: o.opened_at || iso(now()) });
      else if (p_track && o.status === 'expired' && !o.expired_seen_at) updateOrder(o, { open_count: o.open_count + 1, expired_seen_at: iso(now()) });
      const pr = db.profiles[0] || {};
      return { ref_no: o.ref_no, kind: o.kind, product_name: o.product_name, description: o.description, quantity: o.quantity, unit: o.unit, amount: o.amount, status: o.status, expires_at: o.expires_at,
        due_at: o.due_at, created_at: o.created_at, resolved_at: o.resolved_at, server_now: iso(now()), merchant_name: pr.name || 'Marchand', merchant_city: pr.city || null,
        billed_to: o.kind === 'invoice' ? o.customer_name : null, paid_online: o.status === 'paid' ? o.method === 'card_simulation' : null, canceled_by: o.canceled_by,
        customer_name: o.status === 'paid' ? o.customer_name : null };
    },
    submit_payment({ p_code, p_action, p_name, p_phone, p_consent, p_reason }) {
      const no = error => ({ ok: false, error });
      if (!['pay', 'decline', 'cancel'].includes(p_action)) return no('bad_action');
      const o = CODE.test(p_code || '') ? db.orders.find(x => x.code === p_code) : null;
      if (!o) return no('not_found');
      if (closeIfDue(o)) return { ok: false, error: 'expired', status: 'expired' };
      if (o.status !== 'pending') return { ok: false, error: 'closed', status: o.status };
      if (p_action === 'cancel' && o.kind !== 'order') return no('not_allowed');
      const name = String(p_name || '').trim(), phone = normPhone(p_phone);
      if (name.length < 2 || name.length > 80) return no('name_required');
      if (String(p_phone || '').trim() && !phone) return no('phone_invalid');
      if (phone && !p_consent) return no('consent_required');
      // the customer file: by phone when given, else the customer the merchant chose, else by name
      const seen = { last_seen_at: iso(now()) };
      let c = null;
      if (phone) {
        c = db.customers.find(x => x.phone === phone);
        const chosen = o.customer_id && find('customers', o.customer_id);
        if (c) saveCustomer(Object.assign({ consent_at: c.consent_at || iso(now()) }, seen, o.customer_id ? {} : { name }), c);
        else if (chosen && !chosen.phone) c = saveCustomer(Object.assign({ phone, consent_at: chosen.consent_at || iso(now()) }, seen), chosen);
        else c = saveCustomer(Object.assign({ name, phone, consent_at: iso(now()) }, seen));
      } else if (o.customer_id) c = saveCustomer(seen, find('customers', o.customer_id));
      else {
        c = db.customers.find(x => !x.phone && x.name.trim().toLowerCase() === name.toLowerCase());
        c = c ? saveCustomer(seen, c) : saveCustomer(Object.assign({ name }, seen));
      }
      const status = { pay: 'paid', decline: 'failed', cancel: 'canceled' }[p_action];
      updateOrder(o, { status, customer_id: c.id, customer_name: o.kind === 'invoice' && o.customer_name ? o.customer_name : name, customer_phone: phone || o.customer_phone,
        method: p_action === 'cancel' ? null : 'card_simulation', cancel_reason: p_action !== 'cancel' ? null : REASONS.includes(p_reason) ? p_reason : 'other',
        canceled_by: p_action === 'cancel' ? 'customer' : null }, true);
      return { ok: true, status, ref_no: o.ref_no, amount: o.amount, resolved_at: o.resolved_at };
    },
  };

  /* same calculation as public.nx_income_summary: whole months in Algiers time, never the current month */
  function incomeSummary(months) {
    const M = months === 6 ? 6 : 12, z = new Date(now() + TZ), start = k => Date.UTC(z.getUTCFullYear(), z.getUTCMonth() - k, 1) - TZ;
    const from = start(M), to = start(0), day = ms => iso(ms + TZ).slice(0, 10), month = ms => day(ms).slice(0, 7);
    const paid = db.orders.filter(o => o.status === 'paid' && at(o.resolved_at) >= from && at(o.resolved_at) < to);
    const monthly = Array.from({ length: M }, (_, i) => {
      const key = month(start(M - i)), mine = paid.filter(o => month(at(o.resolved_at)) === key), link = mine.filter(o => o.method === 'card_simulation');
      const verified = sum(link, o => o.amount);
      return { month: key, verified, declared: sum(mine, o => o.amount) - verified, n: mine.length };
    });
    const totals = monthly.map(m => m.verified + m.declared), total = sum(totals, x => x), verified = sum(monthly, m => m.verified), mean = total / M;
    const sd = Math.sqrt(sum(totals, x => (x - mean) * (x - mean)) / M), cv = mean > 0 ? sd / mean : null, active = totals.filter(x => x > 0).length;
    const due = db.orders.filter(o => o.kind === 'invoice' && at(o.due_at) >= from && at(o.due_at) < Math.min(to, now()));
    const invPaid = due.filter(o => o.status === 'paid'), over = due.filter(o => o.status === 'pending'), onTime = invPaid.filter(o => at(o.resolved_at) <= at(o.due_at));
    const amtPaid = sum(invPaid, o => o.amount), amtOver = sum(over, o => o.amount), paidRate = amtPaid + amtOver > 0 ? amtPaid / (amtPaid + amtOver) : null, nDue = invPaid.length + over.length;
    const settled = paid.filter(o => o.kind === 'invoice'), delay = settled.length ? sum(settled, o => at(o.resolved_at) - at(o.created_at)) / settled.length / DAY : null;
    const by = {};
    paid.forEach(o => { const k = o.customer_id || (String(o.customer_name || '').trim() ? 'n:' + o.customer_name.trim().toLowerCase() : null); if (!k) return; const c = by[k] = by[k] || { amount: 0, months: new Set() }; c.amount += Number(o.amount); c.months.add(month(at(o.resolved_at))); });
    const clients = Object.values(by), top = clients.length && total ? Math.max(...clients.map(c => c.amount)) / total : null;
    const clamp = x => Math.max(0, Math.min(1, x)), s = { activity: null, regularity: null, collection: null, diversity: null };
    let score = null;
    if (total > 0) {
      s.activity = 25 * active / M;
      if (active >= 3) s.regularity = 25 * clamp((1 - cv) / 0.8);
      if (paidRate != null) s.collection = 25 * clamp((paidRate - 0.7) / 0.3);
      if (clients.length) { s.diversity = 25 * clamp((0.8 - top) / 0.5); if (clients.length < 3) s.diversity = Math.min(s.diversity, 10); }
      const parts = Object.values(s).filter(x => x != null);
      score = Math.round(sum(parts, x => x) / (25 * parts.length) * 100);
    }
    const r = (x, d) => (x == null ? null : round(x, d));
    return { version: 1, months: M, from: day(from), to: day(to - DAY), generated_at: iso(now()), currency: 'DZD', monthly, total, verified, declared: total - verified,
      verified_share: total > 0 ? round(verified / total, 4) : null, n_paid: paid.length, avg_month: Math.round(mean), cv: r(cv, 4), active_months: active,
      invoices: { n_due: nDue, n_paid: invPaid.length, n_on_time: onTime.length, n_overdue: over.length, overdue_amount: amtOver, paid_rate: r(paidRate, 4), on_time_rate: nDue ? round(onTime.length / nDue, 4) : null, avg_delay_days: r(delay, 1) },
      clients: { n: clients.length, returning: clients.filter(c => c.months.size >= 2).length, top_share: r(top, 4) },
      score: { total: score, activity: r(s.activity, 1), regularity: r(s.regularity, 1), collection: r(s.collection, 1), diversity: r(s.diversity, 1) },
      has_demo: db.orders.some(o => o.demo && at(o.resolved_at || o.created_at) >= from), simulation: true };
  }

  const rpc = (name, args) => (RPC[name] ? attempt(() => RPC[name](args || {}), !/^(get|income_preview|expire)/.test(name)) : { data: null, error: { message: 'Could not find the function public.' + name, code: 'PGRST202' } });
  const later = f => new Promise((ok, ko) => { try { ok(f()); } catch (e) { ko(e); } });

  /* what the pages use in place of supabase.createClient(…) */
  const client = {
    from: table => new Query(q => later(() => run(q)), table),
    rpc: (name, args) => later(() => rpc(name, args)),
    channel() {
      const ch = { on_: [], live: false, on(type, f, cb) { if (type === 'postgres_changes') ch.on_.push({ event: f.event, table: f.table, cb }); return ch; },
        subscribe(cb) { ch.live = true; channels.add(ch); if (cb) setTimeout(() => cb('SUBSCRIBED'), 0); return ch; }, unsubscribe: async () => { ch.live = false; channels.delete(ch); return 'ok'; } };
      return ch;
    },
    removeChannel: async ch => { ch.live = false; channels.delete(ch); return 'ok'; },
    removeAllChannels: async () => { channels.forEach(ch => { ch.live = false; }); channels.clear(); return []; },
    auth: { signOut: async () => ({ error: null }) },
  };
  return { db, client, rpc, run, normPhone };
}

/* ---------- demo link: the order travels inside the QR, so a second phone can show it without any server ---------- */
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
const secs = v => (v ? Math.round(Date.parse(v) / 1000) : 0);
function encodeLink(o, profile) {
  return b64(JSON.stringify([1, o.code, String(profile.name || '').slice(0, 40), String(profile.city || '').slice(0, 30), KINDS.indexOf(o.kind), o.ref_no, String(o.product_name).slice(0, 60), o.quantity,
    UNITS.indexOf(o.unit), Math.round(o.amount), secs(o.expires_at), secs(o.due_at), secs(o.created_at), o.kind === 'invoice' ? String(o.customer_name || '').slice(0, 40) : 0]).replace(/,0\]$/, ']'));
}
/* the text comes from a link anyone can write: check every field, and let the page escape it */
function decodeLink(x) {
  try {
    if (typeof x !== 'string' || x.length > 900) return null;
    const [v, code, name, city, kind, ref, product, qty, unit, amount, exp, due, created, billed] = JSON.parse(unb64(x));
    const text = (s, max) => typeof s === 'string' && s.length <= max, int = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;
    if (v !== 1 || !CODE.test(code) || !text(name, 40) || !text(city, 30) || !int(kind, 0, 2) || !/^(CMD|FAC|PR)-\d{1,9}$/.test(ref) || !text(product, 60) || !product || !int(qty, 1, 999)
      || !int(unit, -1, 5) || !int(amount, 100, 1e7) || !int(exp, 0, 4e9) || !int(due, 0, 4e9) || !int(created, 1, 4e9) || (billed !== undefined && !text(billed, 40))) return null;
    const when = s => (s ? iso(s * 1000) : null);
    return { profile: { id: 'demo', name: name || 'NexaPay', city: city || null, activity: null, order_seq: 0, business_type: null },
      order: { id: 'demo-order', merchant_id: 'demo', seq: 1, ref_no: ref, code, product_id: null, product_name: product, description: null, quantity: qty, amount, status: 'pending', ttl_minutes: null, expires_at: when(exp),
        customer_id: null, customer_name: billed || null, customer_phone: null, method: null, cancel_reason: null, canceled_by: null, open_count: 0, opened_at: null, expired_seen_at: null, resolved_at: null,
        created_at: when(created), kind: KINDS[kind], unit: UNITS[unit] || null, due_at: when(due), demo: false, stock_reserved: false } };
  } catch (_) { return null; }
}

/* Two roads to the other screen: the same browser (BroadcastChannel) and another phone (Realtime broadcast, never stored).
   onMessage(message, reply) is called once per message, whichever road it took; onBack() each time a lost connection is found again. */
function talk({ code, cloud, onMessage, onBack }) {
  const me = hex(4), seen = new Set();
  let bc = null, ch = null, ready = Promise.resolve(false), joined = false, closed = false;
  const send = (type, body) => {
    if (closed) return;
    const m = Object.assign({}, body, { id: hex(4), from: me, code, type });
    if (bc) bc.postMessage(m);
    if (ch) ready.then(() => { if (joined && !closed) return ch.send({ type: 'broadcast', event: 'msg', payload: m }); }).catch(() => { /* the other phone will not hear it: the page says so */ });
  };
  const take = m => {
    if (closed || !m || typeof m !== 'object' || m.from === me || m.code !== code || typeof m.id !== 'string' || seen.has(m.id)) return;
    seen.add(m.id);
    onMessage(m, send);
  };
  if (typeof BroadcastChannel !== 'undefined') { bc = new BroadcastChannel('nx-demo'); bc.onmessage = e => take(e.data); if (bc.unref) bc.unref(); }
  if (cloud) {
    ch = cloud.channel('nx-demo-' + code.slice(0, 16), { config: { broadcast: { self: false } } });
    let first = true; // the library says SUBSCRIBED again after a phone that slept, or lost its network, has reconnected
    ready = new Promise(ok => { ch.on('broadcast', { event: 'msg' }, e => take(e.payload)).subscribe(st => {
      if (st === 'CLOSED' || closed) return;
      const up = st === 'SUBSCRIBED', back = up && !first;
      first = false; joined = joined || up; ok();
      if (back) onBack();
    }); }).catch(() => { /* no Realtime: this browser only */ });
  }
  return { send, close() { closed = true; if (bc) bc.close(); if (ch) cloud.removeChannel(ch); } };
}

/* merchant side: answers the customer page for one order of the demo shop. "here" is said on arrival and after each cut:
   a customer who paid while this phone was asleep sends it again. A page left open also hears when the merchant closes the order. */
function serveLink(backend, code, cloud) {
  const state = track => line.send('state', { order: backend.rpc('get_order', { p_code: code, p_track: track }).data });
  const line = talk({ code, cloud, onBack: () => line.send('here'), onMessage(m, reply) {
    if (m.type === 'open') state(!m.again);
    else if (m.type === 'submit') {
      const name = String(m.name || '').slice(0, 80);
      reply('result', { data: backend.rpc('submit_payment', { p_code: code, p_action: m.action, p_name: name, p_reason: m.reason }).data });
    }
  } });
  line.send('here');
  const watch = backend.client.channel('link-' + code).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, pl => { if (pl.new.code === code && pl.new.status !== 'pending') state(false); }).subscribe();
  return { send: line.send, close() { backend.client.removeChannel(watch); line.close(); } };
}

/* customer side: a client for pay.html made from the link alone. onTold(state) follows the news on its way to the merchant's screen:
   'wait', then 'ok' (it answered) or 'alone' (it did not). again() sends it once more; it also goes by itself when the merchant is back. */
function openLink(x, { cloud, onChange, onTold, wait = 5000 } = {}) {
  const d = decodeLink(x);
  if (!d) return null;
  const own = createBackend({ tables: { profiles: [d.profile], orders: [d.order] } }), code = d.order.code;
  let last = null, told = null, timer = null, heard = false;
  const say = v => { if (v !== told) { told = v; if (onTold) onTold(v); } };
  const tell = () => { if (!last) return; clearTimeout(timer); say('wait'); line.send('submit', last); timer = setTimeout(() => say('alone'), wait); };
  const back = () => { if (!last) line.send('open', { again: heard }); else if (told !== 'ok') tell(); }; // the same page is counted once
  const line = talk({ code, cloud, onBack: back, onMessage(m) {
    if (m.type === 'here') back();
    if (m.type === 'state') heard = true;
    if (m.type === 'result' && last) {
      const r = m.data || {}, other = !r.ok && r.status && r.status !== d.order.status; // the merchant had closed it otherwise (canceled, too late): their screen is right
      clearTimeout(timer); say(other ? null : 'ok');
      if (other) { last = null; d.order.status = 'pending'; back(); }
    }
    // the merchant closed it meanwhile (paid in cash, canceled, already paid on another screen): show that instead
    if (m.type === 'state' && m.order && m.order.status !== 'pending' && d.order.status === 'pending' && ['paid', 'failed', 'canceled', 'expired'].includes(m.order.status)) {
      Object.assign(d.order, { status: m.order.status, resolved_at: m.order.resolved_at, canceled_by: m.order.canceled_by === 'merchant' ? 'merchant' : m.order.canceled_by ? 'customer' : null,
        method: m.order.status === 'paid' ? (m.order.paid_online ? 'card_simulation' : 'cash') : null, customer_name: typeof m.order.customer_name === 'string' ? m.order.customer_name.slice(0, 80) : d.order.customer_name });
      if (onChange) onChange();
    }
  } });
  line.send('open');
  const client = Object.assign({}, own.client, { rpc: async (name, args) => {
    const res = await own.client.rpc(name, args);
    if (name === 'submit_payment' && res.data && res.data.ok) {
      last = { action: args.p_action, name: args.p_name, reason: args.p_reason };
      tell();
    }
    return res;
  } });
  return { code, client, again: tell, last: () => last, close() { clearTimeout(timer); line.close(); } };
}

return { createBackend, encodeLink, decodeLink, talk, serveLink, openLink, normPhone };
});
