// A whole platform for the team console (admin.html): 14 fictional shops, 12 weeks of payments, an audit log.
// adminRpc() answers like the private.admin_* functions of sql/: same filters, limits, order and JSON shapes, one audit line per call.
const D = 864e5, H = 36e5, TZ = 36e5; // Algiers is UTC+1 all year
const iso = ms => new Date(ms).toISOString();
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const dayOf = ms => iso(ms + TZ).slice(0, 10);

const SHOPS = [ // name, city, activity, type, joined (days ago), weight, last payment (days ago)
  ['Maison Lina', 'Oran', 'Prêt-à-porter', 'shop', 160, 9, 0], ['Studio Nova', 'Alger', 'Sites web et image', 'services', 140, 7, 0],
  ['Épicerie Amel', 'Constantine', 'Alimentation', 'shop', 120, 6, 1], ['Atlas Formations', 'Alger', 'Formations en ligne', 'digital', 96, 5, 0],
  ['Yasmine Design', 'Tlemcen', 'Logos et affiches', 'freelance', 88, 3, 2], ['مخبزة الياسمين', 'Sétif', 'Boulangerie', 'shop', 74, 4, 0],
  ['Garage El Bahdja', 'Blida', 'Réparation auto', 'services', 66, 2, 5], ['Photo Zohra', 'Annaba', 'Photo de mariage', 'freelance', 58, 2, 41],
  ['Dar El Hana', 'Béjaïa', 'Décoration', 'shop', 45, 1, 36], ['=HYPERLINK("http://x")', 'Oran', '<img src=x onerror=alert(1)>', 'digital', 30, 1, 3],
  ['Cours Rayan', 'Alger', 'Soutien scolaire', 'services', 21, 0, null], ['Librairie Nour', 'Batna', 'Livres', 'shop', 12, 0, null],
  ['Kenza Traductions', '', '', 'freelance', 5, 0, null], ['Boutique test', 'Alger', '', null, 2, 0, null], // signed up, nothing chosen yet
];
const ITEMS = { shop: ['Robe d’été', 'Huile d’olive 1 L', 'Sac à main', 'Miel 500 g'], services: ['Maintenance de site', 'Vidange', 'Gestion des réseaux'], digital: ['Cours vidéo Excel', 'E-book cuisine'], freelance: ['Logo', 'Séance photo', 'Affiche A3'] };
const PEOPLE = ['Karim Benali', 'Nadia Haddad', 'Yacine Mebarki', 'Lyna Amrane', 'Sofiane Kaci', 'Meriem Ziani', 'أمين بلقاسم', 'Rania Toumi'];

function makeTeam(now = Date.now()) {
  let r = 7; const rnd = n => { r = (r * 1103515245 + 12345) % 2147483648; return Math.floor(r / 2147483648 * n); };
  const T = { now, admins: [uuid(14)], merchants: [], products: [], customers: [], orders: [], reports: [], audit: [], auditId: 0 };
  SHOPS.forEach(([name, city, activity, business_type, joined, weight, last], i) => {
    const id = uuid(i + 1);
    T.merchants.push({ id, name, city, activity, business_type, order_seq: 0, email: 'boutique' + (i + 1) + '@exemple.test', created_at: iso(now - joined * D), last_sign_in_at: iso(now - (last == null ? joined : last) * D - 2 * H),
      email_confirmed_at: iso(now - joined * D + H), suspended: i === 8, banned_until: i === 8 ? iso(now + 36500 * D) : null, is_admin: T.admins.includes(id) });
    if (i < 12) ITEMS[business_type].forEach((p, k) => T.products.push({ id: uuid(1000 + i * 10 + k), merchant_id: id, name: p, price: 900 + k * 1400, unit: business_type === 'shop' ? 'item' : 'package', track_stock: business_type === 'shop', stock: 12 - k * 4, reserved: k, sold: 20 - k, alert_level: 3, active: k !== 3, created_at: iso(now - joined * D + 2 * H) }));
    const people = PEOPLE.slice(0, weight).map((n, k) => { const c = { id: uuid(2000 + i * 10 + k), merchant_id: id, name: n, phone: k % 3 === 2 ? null : '21355012' + String(3400 + i * 10 + k).padStart(4, '0'), consent_at: k % 2 ? null : iso(now - 9 * D), notes: k === 1 ? 'Paie le jeudi' : null, created_at: iso(now - (joined - 3) * D), last_seen_at: iso(now - k * D) }; T.customers.push(c); return c; });
    if (weight) T.reports.push({ id: uuid(3000 + i), merchant_id: id, created_at: iso(now - 8 * D), months: 6, consent_at: iso(now - 8 * D), expires_at: iso(now + 22 * D), revoked_at: i % 4 === 3 ? iso(now - 2 * D) : null, open_count: i, score: String(50 + i * 3), total: String(120000 * weight), avg_month: String(20000 * weight) }); // text, as the database sends them
    for (let k = 0; k < weight * 11; k++) {
      const back = last + Math.floor(k * (Math.min(joined, 82) - last) / (weight * 11)), at = now - back * D - rnd(9) * H - 60000 * (5 + rnd(50));
      const kind = ['order', 'quick', 'order', 'invoice'][rnd(4)], c = kind === 'quick' ? null : people[rnd(people.length)], qty = 1 + rnd(3), item = ITEMS[business_type][rnd(ITEMS[business_type].length)];
      const status = back < 2 && k % 4 === 1 ? 'pending' : ['paid', 'paid', 'paid', 'paid', 'paid', 'expired', 'paid', 'failed', 'paid', 'canceled'][rnd(10)];
      const o = { id: uuid(100000 + i * 1000 + k), merchant_id: id, ref_no: { order: 'CMD', quick: 'PR', invoice: 'FAC' }[kind] + '-' + String(k + 1).padStart(4, '0'), kind, product_name: kind === 'quick' ? 'Paiement rapide' : item, description: k % 9 === 0 ? 'Taille M, à livrer' : null,
        quantity: kind === 'quick' ? 1 : qty, unit: null, amount: (kind === 'quick' ? 700 + 100 * rnd(40) : qty * (900 + 1400 * rnd(4))), status, method: status !== 'paid' ? null : ['card_simulation', 'card_simulation', 'cash', 'transfer'][rnd(4)],
        created_at: iso(at), opened_at: status === 'pending' && k % 2 ? null : iso(at + 9 * 60000), open_count: 1 + rnd(3), resolved_at: status === 'pending' ? null : iso(at + 31 * 60000), due_at: kind === 'invoice' ? iso(at + 7 * D) : null, expires_at: kind === 'invoice' ? null : iso(at + D),
        customer_name: c ? c.name : null, phone: c ? c.phone : null, cancel_reason: status === 'canceled' ? ['price', 'changed_mind', 'merchant'][rnd(3)] : null, canceled_by: null, demo: i === 9 };
      if (status === 'canceled') o.canceled_by = o.cancel_reason === 'merchant' ? 'merchant' : 'customer';
      if (kind === 'invoice' && back > 9 && k % 5 === 0) Object.assign(o, { status: 'pending', method: null, resolved_at: null, cancel_reason: null, canceled_by: null });
      T.orders.push(o);
    }
  });
  T.orders.sort((a, b) => b.created_at.localeCompare(a.created_at));
  [['session.start', null, {}, 26], ['view.overview', null, {}, 26], ['view.orders', null, { status: 'late', from: null, to: null, search: '', offset: 0 }, 25.8], ['view.merchant', uuid(1), { found: true }, 25.5],
    ['action.suspend', uuid(9), { reason: 'Demande du marchand', sessions_revoked: 1 }, 25], ['session.end', null, { reason: 'manual' }, 24.9]].forEach(([a, m, d, h]) => log(T, a, m, d, now - h * H));
  T.audit[T.audit.length - 2].admin_email = null; // a line written without an e-mail
  return T;
}
const log = (T, action, merchant_id, detail, at) => T.audit.unshift({ id: ++T.auditId, at: iso(at || Date.now()), admin_email: 'equipe@nexapay.test', action, merchant_id, detail });
const sum = (l, f) => l.reduce((n, x) => n + Number(f(x)), 0);
const isLate = (o, now) => o.kind === 'invoice' && o.status === 'pending' && Date.parse(o.due_at) < now;

function adminRpc(T, fn, a) {
  const now = Date.now(), nameOf = id => { const m = T.merchants.find(x => x.id === id); return m ? m.name : null; };
  const json = o => Object.assign({}, o, { merchant_name: nameOf(o.merchant_id), late: isLate(o, now), has_phone: !!o.phone });
  const refuse = (message, status = 400) => ({ status, body: { code: '22023', message, details: null, hint: null } });
  const answer = body => ({ status: 200, body });
  const page = (l, lim, off, max) => l.slice(Math.max(0, off || 0), Math.max(0, off || 0) + Math.min(Math.max(lim, 1), max));
  if (fn === 'admin_whoami') { log(T, 'session.start', null, {}); return answer({ user_id: T.admins[0], email: 'equipe@nexapay.test', idle_minutes: null, server_now: iso(now) }); }
  if (fn === 'admin_end_session') { log(T, 'session.end', null, { reason: a.p_reason }); return answer({ ok: true }); }
  if (fn === 'admin_overview') {
    const by = s => T.orders.filter(o => o.status === s), amt = l => sum(l, o => o.amount), monday = Date.parse(dayOf(now) + 'T00:00:00Z') - ((new Date(now + TZ).getUTCDay() + 6) % 7) * D - TZ;
    log(T, 'view.overview', null, {});
    return answer({ generated_at: iso(now), merchants: T.merchants.length, merchants_with_orders: new Set(T.orders.map(o => o.merchant_id)).size,
      merchants_active_30d: new Set(T.orders.filter(o => Date.parse(o.created_at) > now - 30 * D).map(o => o.merchant_id)).size, merchants_suspended: T.merchants.filter(m => m.suspended).length,
      products: T.products.length, customers: T.customers.length, income_reports: T.reports.length,
      orders: { total: T.orders.length, pending: by('pending').length, paid: by('paid').length, failed: by('failed').length, expired: by('expired').length, canceled: by('canceled').length, late: T.orders.filter(o => isLate(o, now)).length, demo_seed: T.orders.filter(o => o.demo).length },
      amounts: { paid: amt(by('paid')), paid_link: amt(by('paid').filter(o => o.method === 'card_simulation')), paid_declared: amt(by('paid').filter(o => o.method !== 'card_simulation')), pending: amt(by('pending')), failed: amt(by('failed')), expired: amt(by('expired')), paid_demo_seed: 0 },
      by_kind: {}, weeks: Array.from({ length: 12 }, (_, i) => { const w = monday - (11 - i) * 7 * D, inside = v => v && Date.parse(v) >= w && Date.parse(v) < w + 7 * D;
        return { week: dayOf(w), signups: T.merchants.filter(m => inside(m.created_at)).length, orders: T.orders.filter(o => inside(o.created_at)).length, paid_amount: amt(by('paid').filter(o => inside(o.resolved_at))) }; }) });
  }
  if (fn === 'admin_merchants') {
    const q = String(a.p_search || '').trim().toLowerCase(), all = T.merchants.filter(m => !q || [m.name, m.city, m.activity, m.email, m.id].join(' ').toLowerCase().includes(q)).sort((x, y) => y.created_at.localeCompare(x.created_at));
    log(T, 'view.merchants', null, { search: a.p_search || '', offset: a.p_offset || 0 });
    return answer({ total: all.length, rows: page(all, a.p_limit == null ? 50 : a.p_limit, a.p_offset, 200).map(m => {
      const os = T.orders.filter(o => o.merchant_id === m.id), paid = os.filter(o => o.status === 'paid');
      return { id: m.id, name: m.name, city: m.city, activity: m.activity, business_type: m.business_type, email: m.email, created_at: m.created_at, last_sign_in_at: m.last_sign_in_at, suspended: m.suspended, is_admin: m.is_admin,
        n_products: T.products.filter(p => p.merchant_id === m.id).length, n_customers: T.customers.filter(c => c.merchant_id === m.id).length, n_orders: os.length, n_paid: paid.length, paid_amount: sum(paid, o => o.amount), last_order_at: os.length ? os[0].created_at : null };
    }) });
  }
  if (fn === 'admin_merchant') {
    const m = T.merchants.find(x => x.id === a.p_merchant); log(T, 'view.merchant', a.p_merchant, { found: !!m }); if (!m) return answer(null);
    const os = T.orders.filter(o => o.merchant_id === m.id), by = {}; os.forEach(o => { by[o.status] = (by[o.status] || 0) + 1; });
    return answer({ profile: m, products: T.products.filter(p => p.merchant_id === m.id), customers: T.customers.filter(c => c.merchant_id === m.id).map(c => Object.assign({ has_phone: !!c.phone }, c)), orders: os.slice(0, 300).map(json), orders_total: os.length,
      orders_by_status: by, paid_amount: sum(os.filter(o => o.status === 'paid'), o => o.amount), income_reports: T.reports.filter(r => r.merchant_id === m.id) });
  }
  if (fn === 'admin_orders') {
    const st = a.p_status || null, q = String(a.p_search || '').trim().toLowerCase();
    if (st && !['pending', 'paid', 'failed', 'canceled', 'expired', 'late'].includes(st)) return refuse('FILTRE_INVALIDE');
    const f = T.orders.filter(o => (!a.p_merchant || o.merchant_id === a.p_merchant) && (!a.p_from || dayOf(Date.parse(o.created_at)) >= a.p_from) && (!a.p_to || dayOf(Date.parse(o.created_at)) <= a.p_to)
      && (!st || (st === 'late' ? isLate(o, now) : o.status === st)) && (!q || [o.ref_no, o.product_name, o.customer_name, nameOf(o.merchant_id)].join(' ').toLowerCase().includes(q)));
    log(T, 'view.orders', a.p_merchant || null, { status: st, from: a.p_from || null, to: a.p_to || null, search: a.p_search || '', offset: a.p_offset || 0 });
    return answer({ total: f.length, amount: sum(f, o => o.amount), paid_amount: sum(f.filter(o => o.status === 'paid'), o => o.amount), rows: page(f, a.p_limit == null ? 100 : a.p_limit, a.p_offset, 500).map(json) });
  }
  if (fn === 'admin_audit_log') {
    const f = T.audit.filter(l => (!a.p_action || l.action.startsWith(a.p_action)) && (!a.p_merchant || l.merchant_id === a.p_merchant)), out = answer({ total: f.length, rows: page(f, a.p_limit == null ? 100 : a.p_limit, a.p_offset, 500).map(l => Object.assign({ merchant_name: l.merchant_id ? nameOf(l.merchant_id) : null }, l)) });
    log(T, 'view.audit', a.p_merchant || null, { action: a.p_action || null, offset: a.p_offset || 0 }); return out;
  }
  const word = { admin_suspend_merchant: 'SUSPENDRE', admin_unsuspend_merchant: 'REACTIVER', admin_delete_merchant_data: 'SUPPRIMER' }[fn], m = T.merchants.find(x => x.id === a.p_merchant);
  if (word) {
    if (a.p_confirm !== word) return refuse('CONFIRMATION_REQUISE'); if (String(a.p_reason || '').trim().length < 5) return refuse('MOTIF_REQUIS'); if (!m) return refuse('MARCHAND_INTROUVABLE'); if (m.is_admin) return refuse('CIBLE_ADMIN', 403);
    if (word !== 'SUPPRIMER') { m.suspended = word === 'SUSPENDRE'; log(T, word === 'SUSPENDRE' ? 'action.suspend' : 'action.unsuspend', m.id, { reason: a.p_reason }); return answer({ ok: true }); }
    const n = {}; for (const k of ['orders', 'customers', 'products']) { n[k] = T[k].filter(x => x.merchant_id === m.id).length; T[k] = T[k].filter(x => x.merchant_id !== m.id); }
    log(T, 'action.delete_data', m.id, Object.assign({ reason: a.p_reason }, n)); return answer(Object.assign({ ok: true }, n));
  }
  return { status: 404, body: { code: 'PGRST202', message: 'no such function ' + fn, details: null, hint: null } };
}
module.exports = { makeTeam, adminRpc };
