// Run: node --test tests/unit/*.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('../../insights.js');

const NOW = +new Date(2026, 11, 23, 15, 0); // Wednesday 23 December 2026, 3 pm
const day = (n, h = 12, m = 0) => { const d = new Date(NOW); d.setDate(d.getDate() + n); d.setHours(h, m, 0, 0); return d; };
let seq = 0;
const order = (o = {}) => Object.assign({ id: 'o' + (++seq), kind: 'quick', status: 'paid', amount: 1000, quantity: 1, product_id: null, product_name: 'Paiement rapide', customer_id: null, customer_name: null, created_at: day(0).toISOString(), resolved_at: null, due_at: null }, o);
const paid = (when, amount, more) => order(Object.assign({ amount, created_at: when.toISOString(), resolved_at: when.toISOString() }, more));

test('weeks start on Monday and months on the 1st', () => {
  assert.equal(I.weekStart(NOW), +new Date(2026, 11, 21));
  assert.equal(I.weekStart(+new Date(2026, 11, 27, 23)), +new Date(2026, 11, 21)); // Sunday belongs to the same week
  assert.equal(I.monthStart(NOW), +new Date(2026, 11, 1));
  assert.equal(I.monthStart(NOW, 1), +new Date(2027, 0, 1));
});

test('progress: this week, today, and last week up to the same moment', () => {
  const list = [paid(day(0, 10), 500), paid(day(-2, 9), 1500), paid(day(-3, 9), 9000), paid(day(-9, 9), 700), paid(day(-7, 18), 4000), order({ status: 'pending', amount: 99999 })];
  const p = I.progress(list, NOW, 'week');
  assert.equal(p.got, 2000); assert.equal(p.today, 500); assert.equal(p.n, 2);
  assert.equal(p.before, 700);            // the 4000 of last Wednesday came at 6 pm, later than now
  assert.equal(p.previous, 13700); assert.equal(p.left, 4); // Thursday to Sunday
});

test('week forecast: the usual takings of each day left are added, today only for what is still missing', () => {
  const list = [];
  for (let w = 1; w <= 4; w++) for (let d = 0; d < 7; d++) list.push(paid(new Date(2026, 11, 21 - 7 * w + d, 11), 1000)); // 1000 every day for 4 weeks
  assert.equal(I.forecast(list, NOW, 'week').total, 5000);                                       // Wed to Sun
  assert.equal(I.forecast(list.concat(paid(day(0, 10), 400)), NOW, 'week').total, 5000);         // 400 in, 600 still expected today
  assert.equal(I.forecast(list.concat(paid(day(0, 10), 3000)), NOW, 'week').total, 7000);        // a big day is kept, not averaged away
  assert.equal(I.forecast(list, NOW, 'week').weeks, 4);
});

test('no forecast before three full weeks', () => {
  const list = [paid(new Date(2026, 11, 9, 11), 1000), paid(new Date(2026, 11, 15, 11), 1000), paid(day(0, 10), 1000)];
  assert.equal(I.forecast(list, NOW, 'week'), null);
  assert.equal(I.forecast([], NOW, 'week'), null);
});

test('month forecast: received + invoices due before the end of the month; late ones are not counted on', () => {
  const inv = (due, amount) => order({ kind: 'invoice', status: 'pending', amount, due_at: due.toISOString(), created_at: day(-20).toISOString() });
  const f = I.forecast([paid(day(-3), 25000, { kind: 'invoice' }), inv(day(5), 40000), inv(day(12), 80000), inv(day(-2), 10000)], NOW, 'month');
  assert.equal(f.got, 25000); assert.equal(f.due, 40000); assert.equal(f.total, 65000);
});

test('month forecast: small daily sales go on at their pace', () => {
  const list = []; for (let d = 1; d <= 40; d++) list.push(paid(day(-d, 10), 2000));
  const f = I.forecast(list, NOW, 'month'); // 22 days in (1st to 22nd) = 44 000; the 23rd counts as begun, 8 days left at 2000
  assert.equal(f.got, 44000); assert.equal(f.total, 60000);
});

test('goal suggestion: a little above the usual week, rounded; nothing without two full weeks', () => {
  const week = (k, v) => paid(new Date(2026, 11, 23 - 7 * k, 11), v);
  assert.equal(I.suggestGoal([week(1, 10000), week(2, 10000), week(3, 10000), week(4, 10000)], NOW, 'week'), 11000);
  assert.equal(I.suggestGoal([week(1, 10000)], NOW, 'week'), null);
  assert.equal(I.suggestGoal([], NOW, 'week'), null);
});

test('heat map: each payment lands on its weekday and time slot; the best slot is by money', () => {
  const h = I.heat([paid(day(-1, 9), 100), paid(day(-1, 9, 59), 100), paid(new Date(2026, 11, 19, 17), 5000), paid(day(0, 20), 300)], NOW - 30 * I.DAY, +day(0, 23));
  assert.deepEqual(h.slots[0], [8, 10]); assert.deepEqual(h.slots[h.slots.length - 1], [20, 22]);
  assert.deepEqual(h.grid[1][0], { n: 2, v: 200 });                 // Tuesday 8–10
  assert.equal(h.best.d, 5); assert.deepEqual(h.slots[h.best.k], [16, 18]); // Saturday 16–18
  assert.equal(h.grid.flat().reduce((s, c) => s + c.n, 0), 4);
  assert.equal(I.heat([], 0, NOW), null);
});

test('heat map: a shop open around the clock gets 3-hour slots, never more than 8 columns', () => {
  const h = I.heat([paid(day(-1, 0), 100), paid(day(-1, 23), 100)], NOW - 9 * I.DAY, NOW);
  assert.equal(h.slots.length, 8); assert.deepEqual(h.slots[7], [21, 24]);
});

test('best weekday uses averages, so a day seen more often does not win by number', () => {
  const list = [];
  for (let d = 1; d <= 28; d++) list.push(paid(day(-d), new Date(+day(-d)).getDay() === 6 ? 5000 : 1000));
  const b = I.byWeekday(list, NOW - 60 * I.DAY, NOW);
  assert.equal(b.best, 5); assert.equal(b.bestAvg, 5000); assert.equal(b.othersAvg, 1000);
  assert.equal(I.byWeekday(list.slice(0, 5), 0, NOW), null);
});

test('best two hours', () => {
  const list = [9, 11, 16, 16, 17, 17, 17, 18, 20, 21].map(h => paid(day(-2, h), 100));
  const b = I.byHour(list, 0, NOW); assert.equal(b.h, 16); assert.equal(b.share, 0.5);
});

test('products: grouped by product, quick payments without a product left out, share of all income', () => {
  const l = I.products([paid(day(-1), 3000, { product_id: 'a', product_name: 'Veste', quantity: 2 }), paid(day(-2), 1000, { product_id: 'a', product_name: 'Veste' }), paid(day(-1), 1000, { product_id: 'b', product_name: 'Sac' }), paid(day(-1), 5000)], 0, NOW);
  assert.deepEqual(l.map(x => [x.name, x.v, x.n, x.share]), [['Veste', 4000, 3, 0.4], ['Sac', 1000, 1, 0.1]]);
});

const product = p => Object.assign({ id: 'p', name: 'P', price: 100, stock: 10, alert_level: 3, active: true, track_stock: true, created_at: day(-90).toISOString() }, p);
test('days of stock left at the pace of the last four weeks', () => {
  const list = [paid(day(-3), 100, { product_id: 'p', quantity: 28 })]; // 28 in 28 days = 1 a day
  assert.deepEqual(I.daysLeft(product({ stock: 10 }), list, NOW), { days: 10, perWeek: 7 });
  assert.equal(I.daysLeft(product({ stock: 10 }), [], NOW), null);
  assert.equal(I.daysLeft(product({ track_stock: false }), list, NOW), null);
  assert.deepEqual(I.daysLeft(product({ stock: 0 }), [], NOW), { days: 0, perWeek: 0 });
  const added = day(-1).toISOString(); // a product added yesterday: the pace counts from its first order, over a week at least
  assert.deepEqual(I.daysLeft(product({ stock: 10, created_at: added }), list.concat(paid(day(-40), 100, { product_id: 'p' })), NOW), { days: 10, perWeek: 7 });
  assert.equal(I.daysLeft(product({ stock: 10, created_at: added }), [paid(day(0, 9), 100, { product_id: 'p', quantity: 7 })], NOW).days, 10);
});

test('restock: sold out first, then what runs out within a week or is under its alert; a sensible quantity', () => {
  const sales = [paid(day(-3), 100, { product_id: 'fast', quantity: 28 }), paid(day(-3), 100, { product_id: 'out', quantity: 4 })];
  const l = I.restock([product({ id: 'ok', stock: 50 }), product({ id: 'low', stock: 2 }), product({ id: 'fast', stock: 5 }), product({ id: 'out', stock: 0 }), product({ id: 'off', stock: 0, active: false }), product({ id: 'svc', stock: 0, track_stock: false })], sales, NOW);
  assert.deepEqual(l.map(x => x.id), ['out', 'fast', 'low']);
  assert.equal(l[0].buy, 4); assert.equal(l[1].buy, 9); assert.equal(l[2].buy, 2); // never below the alert level + 1
});

test('sleeping products: on sale, in stock, nothing sold for 30 days', () => {
  const l = I.asleep([product({ id: 'a', name: 'A', stock: 4 }), product({ id: 'b', name: 'B', stock: 9 }), product({ id: 'new', created_at: day(-5).toISOString() }), product({ id: 'none', stock: 0 })],
    [paid(day(-45), 100, { product_id: 'a' }), paid(day(-2), 100, { product_id: 'b' })], NOW);
  assert.deepEqual(l.map(x => [x.id, x.value]), [['a', 400]]); assert.equal(l[0].last, +day(-45));
});

const people = [{ id: 'n', name: 'Nadia', phone: '213550000001' }, { id: 'k', name: 'Karim', phone: null }];
test('best and lost customers', () => {
  const list = [paid(day(-40), 5000, { customer_id: 'n' }), paid(day(-50), 5000, { customer_id: 'n' }), paid(day(-2), 3000, { customer_id: 'k' }), paid(day(-60), 100, { customer_id: 'k' }), paid(day(-1), 200, { customer_name: 'Lina ' }), paid(day(-1), 300, { customer_name: 'lina' })];
  assert.deepEqual(I.bestClients(list, people, 0, NOW).map(c => [c.name, c.v, c.n]), [['Nadia', 10000, 2], ['Karim', 3100, 2], ['Lina ', 500, 2]]);
  assert.deepEqual(I.lost(list, people, NOW, 30).map(c => c.name), ['Nadia']);
});

test('credit book: by customer, the longest delay first, then the largest debt', () => {
  const inv = (id, due, amount) => order({ kind: 'invoice', status: 'pending', customer_id: id, amount, due_at: day(due).toISOString(), created_at: day(due - 7).toISOString() });
  const l = I.owes([inv('k', 3, 9000), inv('n', -10, 1000), inv('n', 5, 2000), paid(day(-1), 700, { kind: 'invoice', customer_id: 'k' }), order({ status: 'pending', customer_id: 'k', amount: 1 })], people, NOW);
  assert.deepEqual(l.map(c => [c.name, c.v, c.n, c.late, c.lateV, c.lateDays]), [['Nadia', 3000, 2, 1, 1000, 10], ['Karim', 9000, 1, 0, 0, 0]]);
});

test('lost sales: what the merchant canceled is not counted against customers', () => {
  const at = day(-3).toISOString(), l = I.losses([order({ status: 'canceled', canceled_by: 'customer', cancel_reason: 'price', created_at: at }), order({ status: 'canceled', canceled_by: 'customer', cancel_reason: 'price', created_at: at }),
    order({ status: 'canceled', canceled_by: 'customer', cancel_reason: 'delivery', created_at: at }), order({ status: 'canceled', canceled_by: 'merchant', created_at: at }), order({ status: 'expired', created_at: at }), paid(day(-1), 100)], NOW - 30 * I.DAY);
  assert.equal(l.canceled, 3); assert.equal(l.expired, 1); assert.equal(l.made, 5); assert.deepEqual(l.reasons, [{ k: 'price', n: 2 }, { k: 'delivery', n: 1 }]);
});

test('comparison of two periods', () => {
  const c = I.compare([paid(day(-1), 3000), paid(day(-2), 1000), order({ status: 'expired', created_at: day(-3).toISOString(), resolved_at: day(-3).toISOString() }), paid(day(-9), 2000)], NOW, 7);
  assert.deepEqual(c.now, { v: 4000, n: 2, basket: 2000, rate: 2 / 3 }); assert.deepEqual(c.before, { v: 2000, n: 1, basket: 2000, rate: 1 });
});

test('search: a few words, accents or spelling left aside, in three languages', () => {
  const list = [{ id: 'owe', text: 'Qui me doit de l’argent ?', keys: 'credit dette kridi impaye owe money debt دين كريدي' }, { id: 'day', text: 'Quel est mon meilleur jour ?', keys: 'journee best day يوم' },
    { id: 'restock', text: 'Que dois-je racheter ?', keys: 'stock commander reapprovisionner restock مخزون' }, { id: 'p', text: 'Veste en cuir', keys: '' }];
  const ids = q => I.find(q, list).map(x => x.id);
  assert.deepEqual(ids('crédit'), ['owe']); assert.deepEqual(ids('Qui me doit ?'), ['owe']); assert.deepEqual(ids('meilleure journée'), ['day']);
  assert.equal(ids('réapprovisionnement')[0], 'restock'); assert.deepEqual(ids('vestes'), ['p']); assert.deepEqual(ids('كريدي'), ['owe']);
  assert.deepEqual(ids('xyz'), []); assert.deepEqual(ids('le la'), []);
});

test('rounded figures', () => { assert.equal(I.roundNice(96437), 96000); assert.equal(I.roundNice(1240), 1200); assert.equal(I.roundNice(183200), 185000); });

test('a payment on a credit closes the oldest debts first, then a part of the next one', () => {
  const credit = (id, due, amount) => order({ id, kind: 'invoice', status: 'pending', amount, due_at: day(due).toISOString(), customer_id: 'k' });
  const list = [credit('late', -4, 3000), credit('soon', 2, 5000), credit('far', 20, 1000)];
  assert.deepEqual(I.settle(list, 9000), { full: ['late', 'soon', 'far'], part: null, rest: 0, bad: null });
  assert.deepEqual(I.settle(list, 3000), { full: ['late'], part: null, rest: 6000, bad: null });
  assert.deepEqual(I.settle(list, 4000), { full: ['late'], part: { id: 'soon', paid: 1000, rest: 4000 }, rest: 5000, bad: null });
  assert.deepEqual(I.settle([list[2], list[0], list[1]], 500), { full: [], part: { id: 'late', paid: 500, rest: 2500 }, rest: 8500, bad: null }); // whatever the order given
  // what cannot be written down: too much, nothing, or a piece under the 100 DZD minimum
  assert.equal(I.settle(list, 9001).bad, 'over'); assert.equal(I.settle(list, 0).bad, 'none');
  assert.equal(I.settle(list, 3050).bad, 'part'); assert.equal(I.settle(list, 2950).bad, 'rest');
});

test('the rest of a credit keeps the date of the first one and stays with its product', () => {
  const people = [{ id: 'k', name: 'Karim', phone: '213550000000' }], inv = (ref, days, more) => order(Object.assign({ ref_no: ref, kind: 'invoice', customer_id: 'k', created_at: day(-days).toISOString(), due_at: day(10 - days).toISOString() }, more));
  const orders = [
    inv('FAC-0004', 30, { status: 'canceled', product_id: 'p', product_name: 'Sac', amount: 9000 }),
    inv('FAC-0007', 12, { status: 'canceled', product_name: 'Sac', amount: 6000, description: 'Avec boîte · Reste de FAC-0004' }),
    inv('FAC-0009', 1, { status: 'pending', product_name: 'Sac', amount: 2000, description: 'Avec boîte · Reste de FAC-0007' }),
    paid(day(-1), 7000, { product_id: 'p', product_name: 'Sac', customer_id: 'k' }), paid(day(-1), 500, { kind: 'invoice', product_name: 'Sac', customer_id: 'k' }),
  ];
  assert.equal(I.owes(orders, people, NOW)[0].since, Date.parse(orders[0].created_at));
  assert.equal(I.origin(orders[2], orders).ref_no, 'FAC-0004'); assert.equal(I.origin(orders[3], orders), orders[3]);
  const top = I.products(orders, NOW - 30 * I.DAY, NOW);
  assert.deepEqual(top.map(x => [x.id, x.v]), [['p', 7500]]); // one line, not two called "Sac"
  const loop = inv('FAC-0011', 1, { status: 'pending', description: 'Reste de FAC-0011', amount: 500 });
  assert.equal(I.origin(loop, [loop]).ref_no, 'FAC-0011'); // a note that names itself does not hang
});

test('a product name gives its drawing, in French, English and Arabic', () => {
  const say = (pic, ...names) => names.forEach(n => assert.equal(I.picture(n), pic, n));
  say('shirt', 'Veste en cuir', 'Leather jacket', 'سترة جلدية', 'T-shirt blanc', 'Chemises'); say('dress', 'Robe d’été', 'Summer dress', 'فستان صيفي', 'Karakou');
  say('bag', 'Sac à main', 'Handbag', 'حقيبة يد', 'Sacs', 'Valise'); say('scarf', 'Foulard en soie', 'Silk scarf', 'وشاح حريري', 'Hijab');
  say('shoe', 'Baskets blanches', 'White sneakers', 'حذاء رياضي أبيض', 'Chaussures'); say('belt', 'Ceinture en cuir', 'Leather belt', 'حزام جلدي');
  say('bottle', 'Huile d’olive 1 L', 'Olive oil', 'زيت الزيتون', 'Parfum'); say('jar', 'Miel de jujubier', 'Honey', 'العسل الحر'); say('coffee', 'Café moulu', 'Thé vert', 'قهوة');
  say('basket', 'Panier garni', 'Courses', 'خضر وفواكه', 'Dattes Deglet Nour'); say('mobile', 'Chargeur USB', 'Tablette 10 pouces', 'هاتف'); say('jewel', 'Bague argent', 'Bracelet'); say('watch', 'Montre homme', 'Watch');
  say('brush', 'Création de logo', 'Logo design', 'تصميم شعار', 'Tableau peint'); say('camera', 'Séance photo produits', 'Product photo shoot', 'تصوير منتجات'); say('laptop', 'Site vitrine', 'Showcase website', 'موقع تعريفي');
  say('play', 'Formation Canva', 'Canva training', 'تكوين Canva', 'Formation vidéo Excel', 'Cours de maths', 'Online course'); say('chat', 'Gestion des réseaux sociaux', 'Coaching en visio', 'Groupe privé (abonnement)', 'استشارة');
  say('wrench', 'Maintenance de site', 'صيانة موقع', 'Réparation'); say('file', 'Pack de modèles de CV', 'CV template pack', 'نماذج سيرة ذاتية', 'Traduction'); say('openbook', 'E-book « Vendre en ligne »', 'Livre', 'كتاب'); say('car', 'Livraison Alger', 'توصيل');
  // nothing known, nothing drawn: the app then shows the sign of the activity
  [null, '', 'Zorglub 3000', 'Article', 'The blue one'].forEach(n => assert.equal(I.picture(n), null, String(n)));
});
