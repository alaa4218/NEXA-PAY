/* NexaPay insights: the arithmetic behind "Mes chiffres" (goal, forecast, answers, best hours, stock left).
   Plain functions over the merchant's own rows: no text, no screen, no network. index.html words and draws the results.
   Income counts on the day it was paid. Weeks start on Monday. Everything uses the phone's own time zone. */
'use strict';
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.NexaInsights = make(); })(globalThis, () => {
const DAY = 864e5;
const at = v => (v ? Date.parse(v) : 0);
const paidAt = o => at(o.resolved_at) || at(o.created_at);
const amount = o => Number(o.amount) || 0;
const add = (list, f) => list.reduce((s, x) => s + f(x), 0);
const total = list => add(list, amount);
const midnight = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return +d; };
const plusDays = (t, n) => { const d = new Date(t); d.setDate(d.getDate() + n); return +d; };
const dow = t => (new Date(t).getDay() + 6) % 7; // 0 = Monday
const weekStart = t => plusDays(midnight(t), -dow(t));
const monthStart = (t, k = 0) => { const d = new Date(t); return +new Date(d.getFullYear(), d.getMonth() + k, 1); };
const isPaid = o => o.status === 'paid';
const paidIn = (orders, a, b = Infinity) => orders.filter(o => isPaid(o) && paidAt(o) >= a && paidAt(o) < b);
const isLate = (o, now) => o.kind === 'invoice' && o.status === 'pending' && !!o.due_at && at(o.due_at) < now;
/* the current week or month (k = 0), or the one k periods away */
const span = (now, kind, k = 0) => (kind === 'week' ? [plusDays(weekStart(now), 7 * k), plusDays(weekStart(now), 7 * (k + 1))] : [monthStart(now, k), monthStart(now, k + 1)]);

/* a figure someone would say out loud: 96 437 -> 96 000 */
function roundNice(v, up) {
  const s = v < 2000 ? 100 : v < 20000 ? 500 : v < 100000 ? 1000 : v < 1e6 ? 5000 : 10000;
  return (up ? Math.ceil(v / s) : Math.round(v / s)) * s;
}
/* money received in the current period, against the same moment of the one before */
function progress(orders, now, kind) {
  const [from, to] = span(now, kind), [pf, pt] = span(now, kind, -1), mine = paidIn(orders, from, to), today = midnight(now);
  return { from, to, got: total(mine), n: mine.length, before: total(paidIn(orders, pf, Math.min(pt, pf + (now - from)))), previous: total(paidIn(orders, pf, pt)),
    left: Math.round((to - today) / DAY) - 1, today: total(paidIn(orders, today, plusDays(today, 1))) };
}
/* what the period should end at.
   week: what is in, plus the usual takings of each day left (last 8 full weeks, at least 3).
   month: what is in, plus invoices due before the end, plus the usual daily takings outside invoices. Late invoices are not counted on. */
function forecast(orders, now, kind) {
  const p = progress(orders, now, kind), paid = orders.filter(isPaid);
  if (!paid.length) return null;
  const first = Math.min(...paid.map(paidAt)), today = midnight(now);
  if (kind === 'week') {
    const start = weekStart(now), oldest = first <= weekStart(first) + DAY ? weekStart(first) : plusDays(weekStart(first), 7); // a first week begun midway does not count
    const weeks = Math.min(8, Math.round((start - oldest) / (7 * DAY)));
    if (weeks < 3) return null;
    const usual = Array(7).fill(0);
    paidIn(orders, plusDays(start, -7 * weeks), start).forEach(o => { usual[dow(paidAt(o))] += amount(o) / weeks; });
    const d = dow(now), rest = Math.max(0, usual[d] - p.today) + add(usual.slice(d + 1), x => x);
    return { total: roundNice(p.got + rest), got: p.got, rest, due: 0, weeks, usual };
  }
  const from = Math.max(first, plusDays(today, -56)), days = Math.round((today - midnight(from)) / DAY);
  const daily = days >= 21 ? total(paidIn(orders, from, today).filter(o => o.kind !== 'invoice')) / days : 0;
  const due = total(orders.filter(o => o.kind === 'invoice' && o.status === 'pending' && at(o.due_at) >= now && at(o.due_at) < p.to));
  const rest = daily * p.left + due;
  return rest || p.got ? { total: roundNice(p.got + rest), got: p.got, rest, due, weeks: 0 } : null;
}
/* a goal to suggest: a little above the usual full week (last 4) or month (last 3) */
function suggestGoal(orders, now, kind) {
  const paid = orders.filter(isPaid);
  if (!paid.length) return null;
  const first = Math.min(...paid.map(paidAt)), got = [];
  for (let k = -1; k >= (kind === 'week' ? -4 : -3); k--) { const [a, b] = span(now, kind, k); if (b <= first) break; got.push(total(paidIn(orders, a, b))); }
  if (got.length < 2) return null;
  const v = (add(got, x => x) / got.length) * 1.1, s = v < 10000 ? 500 : v < 50000 ? 1000 : v < 200000 ? 5000 : 10000;
  return v ? Math.max(s, Math.round(v / s) * s) : null;
}
/* sales by day of the week and time of day; slots of 2 hours (3 when the day is long) */
function heat(orders, from, now) {
  const list = paidIn(orders, from, now + 1);
  if (!list.length) return null;
  const h = list.map(o => new Date(paidAt(o)).getHours()), min = Math.min(...h), max = Math.max(...h), step = max - min >= 16 ? 3 : 2;
  const slots = [];
  for (let a = Math.floor(min / step) * step; a <= max; a += step) slots.push([a, Math.min(24, a + step)]);
  while (slots.length < 4) { const [a] = slots[0], b = slots[slots.length - 1][1]; if (b < 24) slots.push([b, Math.min(24, b + step)]); else slots.unshift([a - step, a]); }
  const grid = Array.from({ length: 7 }, () => slots.map(() => ({ n: 0, v: 0 })));
  list.forEach(o => { const t = paidAt(o), c = grid[dow(t)][slots.findIndex(([a, b]) => new Date(t).getHours() >= a && new Date(t).getHours() < b)]; c.n++; c.v += amount(o); });
  let best = null;
  grid.forEach((r, d) => r.forEach((c, k) => { if (c.n && (!best || c.v > grid[best.d][best.k].v)) best = { d, k }; }));
  return { slots, grid, n: list.length, max: Math.max(...grid.flat().map(c => c.v)), best };
}
/* usual takings of each weekday; days before the first sale are not counted against it */
function byWeekday(orders, from, now) {
  const list = paidIn(orders, from, midnight(now));
  if (list.length < 8) return null;
  const start = midnight(Math.max(from, Math.min(...list.map(paidAt)))), sum = Array(7).fill(0), days = Array(7).fill(0);
  for (let d = start; d < midnight(now); d = plusDays(d, 1)) days[dow(d)]++;
  if (add(days, x => x) < 14) return null;
  list.forEach(o => { sum[dow(paidAt(o))] += amount(o); });
  const avg = sum.map((v, i) => (days[i] ? v / days[i] : 0)), best = avg.indexOf(Math.max(...avg));
  const others = avg.filter((v, i) => i !== best);
  return { avg, best, bestAvg: avg[best], othersAvg: add(others, x => x) / others.length };
}
/* the two hours in a row with the most payments */
function byHour(orders, from, now) {
  const list = paidIn(orders, from, now + 1), n = Array(24).fill(0);
  if (list.length < 8) return null;
  list.forEach(o => { n[new Date(paidAt(o)).getHours()]++; });
  let h = 0; for (let i = 1; i < 23; i++) if (n[i] + n[i + 1] > n[h] + n[h + 1]) h = i;
  return { n, h, share: (n[h] + n[h + 1]) / list.length };
}
/* what sells, best first; quick payments without a product are left out */
function products(orders, from, now) {
  const m = new Map(), list = paidIn(orders, from, now + 1), all = total(list), known = new Map(orders.filter(o => o.product_id).map(o => [o.product_name, o.product_id]));
  list.filter(o => o.product_id || o.kind !== 'quick').forEach(o => {
    const id = o.product_id || known.get(o.product_name) || null, k = id || 'n:' + o.product_name, e = m.get(k) || { id, name: o.product_name, v: 0, n: 0 };
    e.v += amount(o); e.n += Number(o.quantity) || 1; m.set(k, e);
  });
  return [...m.values()].sort((a, b) => b.v - a.v).map(e => Object.assign(e, { share: all ? e.v / all : 0 }));
}
const soldSince = (orders, id, from, now) => add(paidIn(orders, from, now + 1).filter(o => o.product_id === id), o => Number(o.quantity) || 1);
/* since when a product has been on sale: its creation, or its first order when that is older (imported or example data) */
const onSaleSince = (p, orders) => orders.reduce((m, o) => (o.product_id === p.id ? Math.min(m, at(o.created_at)) : m), at(p.created_at) || Infinity);
/* how long the stock of one product lasts at the pace of the last 28 days; null: nothing sold, or stock not followed */
function daysLeft(p, orders, now) {
  if (!p.track_stock) return null;
  const age = Math.max(7, Math.min(28, (now - onSaleSince(p, orders)) / DAY)), perDay = soldSince(orders, p.id, now - 28 * DAY, now) / age;
  if (!perDay) return p.stock === 0 ? { days: 0, perWeek: 0 } : null;
  return { days: Math.floor(p.stock / perDay), perWeek: perDay * 7 };
}
/* what to buy again, most pressing first, and how many: two weeks of sales, at least enough to leave the alert */
function restock(list, orders, now) {
  return list.filter(p => p.active && p.track_stock).map(p => {
    const l = daysLeft(p, orders, now), perWeek = l ? l.perWeek : 0;
    return { id: p.id, name: p.name, stock: p.stock, days: l ? l.days : null, perWeek, buy: Math.max(Math.ceil(perWeek * 2), p.alert_level + 1, 1) - p.stock };
  }).filter(x => x.stock === 0 || x.buy > 0 && (x.days != null && x.days <= 7 || x.stock <= (list.find(p => p.id === x.id).alert_level))).map(x => Object.assign(x, { buy: Math.max(1, x.buy) }))
    .sort((a, b) => (a.stock === 0 ? 0 : 1) - (b.stock === 0 ? 0 : 1) || (a.days == null ? 999 : a.days) - (b.days == null ? 999 : b.days) || b.perWeek - a.perWeek);
}
/* products nobody bought for a while although they are on sale */
function asleep(list, orders, now, days = 30) {
  return list.filter(p => p.active && onSaleSince(p, orders) < now - days * DAY && (!p.track_stock || p.stock > 0) && !soldSince(orders, p.id, now - days * DAY, now)).map(p => {
    const last = orders.filter(o => isPaid(o) && o.product_id === p.id).reduce((m, o) => Math.max(m, paidAt(o)), 0);
    return { id: p.id, name: p.name, stock: p.track_stock ? p.stock : null, value: p.track_stock ? p.stock * Number(p.price) : 0, last: last || null };
  }).sort((a, b) => b.value - a.value);
}
const clientKey = o => o.customer_id || (o.customer_name ? 'n:' + o.customer_name.trim().toLowerCase() : null);
function group(orders, customers) {
  const m = new Map();
  orders.forEach(o => {
    const k = clientKey(o); if (!k) return;
    const c = o.customer_id && customers.find(x => x.id === o.customer_id);
    const e = m.get(k) || { key: k, id: o.customer_id || null, name: (c && c.name) || o.customer_name, phone: (c && c.phone) || o.customer_phone || null, v: 0, n: 0, list: [] };
    e.v += amount(o); e.n++; e.list.push(o); m.set(k, e);
  });
  return [...m.values()];
}
const bestClients = (orders, customers, from, now) => group(paidIn(orders, from, now + 1), customers).sort((a, b) => b.v - a.v);
/* people who used to buy (2 payments or more) and have not been seen for a while, the ones who spent most first */
function lost(orders, customers, now, days) {
  return group(orders.filter(isPaid), customers).filter(c => c.id && c.n >= 2).map(c => Object.assign(c, { last: Math.max(...orders.filter(o => o.customer_id === c.id).map(o => at(o.created_at))) }))
    .filter(c => now - c.last > days * DAY).sort((a, b) => b.v - a.v);
}
/* the credit book: unpaid invoices by customer, late ones first, then the largest debt */
/* a part payment closes a credit and opens one for the rest, whose note ends with the first one's number: follow it back */
function origin(o, orders) {
  let cur = o;
  for (let i = 0; i < 30; i++) {
    const m = /\b(FAC-\d+)$/.exec(cur.description || ''), from = m && orders.find(x => x.ref_no === m[1] && x.kind === 'invoice');
    if (!from || from === cur || from === o) break;
    cur = from;
  }
  return cur;
}
/* a sum received against a list of credits: the oldest due dates first, then a part of the next one.
   bad: 'none' (no sum), 'over' (more than the debt), 'part' or 'rest' (a piece under the 100 DZD the database accepts) */
function settle(list, sum) {
  const full = []; let left = sum, part = null;
  for (const o of list.slice().sort((a, b) => at(a.due_at) - at(b.due_at) || at(a.created_at) - at(b.created_at))) {
    if (left <= 0) break;
    if (left >= amount(o)) { full.push(o.id); left -= amount(o); } else { part = { id: o.id, paid: left, rest: amount(o) - left }; left = 0; }
  }
  return { full, part, rest: Math.max(0, total(list) - sum), bad: !(sum > 0) ? 'none' : left > 0 ? 'over' : part && part.paid < 100 ? 'part' : part && part.rest < 100 ? 'rest' : null };
}
function owes(orders, customers, now) {
  return group(orders.filter(o => o.kind === 'invoice' && o.status === 'pending'), customers).map(c => {
    c.list.sort((a, b) => at(a.due_at) - at(b.due_at));
    const late = c.list.filter(o => isLate(o, now));
    return Object.assign(c, { late: late.length, lateV: total(late), since: Math.min(...c.list.map(o => at(origin(o, orders).created_at))), due: at(c.list[0].due_at) || null, lateDays: late.length ? Math.max(1, Math.floor((now - at(late[0].due_at)) / DAY)) : 0 });
  }).sort((a, b) => b.lateDays - a.lateDays || b.v - a.v);
}
/* why sales are lost */
function losses(orders, from) {
  const made = orders.filter(o => at(o.created_at) >= from && o.status !== 'pending' && !(o.status === 'canceled' && o.canceled_by === 'merchant')), reasons = {};
  const by = made.filter(o => o.status === 'canceled');
  by.forEach(o => { const k = o.cancel_reason || 'other'; reasons[k] = (reasons[k] || 0) + 1; });
  return { made: made.length, canceled: by.length, expired: made.filter(o => o.status === 'expired').length, failed: made.filter(o => o.status === 'failed').length, value: total(by),
    reasons: Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ k, n })) };
}
function waiting(orders, now) {
  const list = orders.filter(o => o.status === 'pending');
  return { n: list.length, v: total(list), opened: list.filter(o => o.opened_at).length, late: list.filter(o => isLate(o, now)).length };
}
/* figures of the last n days against the n days before */
function compare(orders, now, days) {
  const one = (a, b) => {
    const paid = paidIn(orders, a, b), closed = orders.filter(o => ['paid', 'failed', 'canceled', 'expired'].includes(o.status) && !(o.status === 'canceled' && o.canceled_by === 'merchant') && paidAt(o) >= a && paidAt(o) < b);
    return { v: total(paid), n: paid.length, basket: paid.length ? total(paid) / paid.length : null, rate: closed.length ? paid.length / closed.length : null };
  };
  return { now: one(now - days * DAY, now + 1), before: one(now - 2 * days * DAY, now - days * DAY) };
}
/* days between an invoice and its payment */
function delay(orders, from) {
  const list = orders.filter(o => o.kind === 'invoice' && isPaid(o) && paidAt(o) >= from);
  const slow = list.filter(o => o.due_at && paidAt(o) > at(o.due_at)).length;
  return list.length ? { days: add(list, o => (paidAt(o) - at(o.created_at)) / DAY) / list.length, n: list.length, slow } : null;
}

/* ---- finding a question, a product or a customer from a few typed words ---- */
const fold = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0652\u0640]/g, '').toLowerCase().replace(/[\u0622\u0623\u0625]/g, '\u0627').replace(/\u0629/g, '\u0647').replace(/\u0649/g, '\u064a').replace(/[^a-z0-9\u0621-\u064a]+/g, ' ').trim();
const SMALL = new Set('de du des la le les un une et en mon ma mes ce ces que qui quel quelle quels quelles est sont je me ne pas plus the my is are do does of to in on what which who how much me most combien comment pourquoi'.split(' '));
/* entries: [{ text, keys }]; the best matches first, nothing when no word matches */
function find(q, entries) {
  const raw = fold(q).split(' ').filter(Boolean), words = raw.filter(w => !SMALL.has(w) && (w.length > 1 || /\d/.test(w)));
  if (!words.length) return [];
  const hit = entries.map((e, i) => {
    const bag = fold(e.text + ' ' + (e.keys || '')).split(' ');
    const score = add(words, w => (bag.some(b => b === w) ? 1 : bag.some(b => b.startsWith(w) || (b.length > 3 && w.startsWith(b)) || (w.length > 4 && b.length > 4 && b.slice(0, 5) === w.slice(0, 5))) ? 0.8 : 0)) / words.length;
    return { e, i, score };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score || a.i - b.i);
  return hit.filter(x => x.score >= hit[0].score * 0.6).map(x => x.e);
}

/* ---- the drawing that goes with a product, from the words of its name (first known word wins; "x*" = begins with x) ---- */
const PICTURES = {
  shirt: 'veste* chemis* shirt* tshirt* pull pulls manteau* blouson* sweat* gilet* polo polos jean* pantalon* costume* vetement* pyjama* short shorts jacket* coat* hoodie* trouser* suit suits cloth* survetement* ستره قميص معطف سروال بدله ملابس جاكيت قمصان',
  dress: 'robe robes jupe* abaya* caftan* kaftan* karakou* tunique* djellaba* gandoura* dress* skirt* فستان فساتين عبايه قفطان تنوره جلابه قندوره كاراكو',
  shoe: 'chaussur* basket baskets sandal* botte* bottines mocassin* sneaker* shoe* boot* slipper* espadrille* babouche* حذاء احذيه صندل نعل',
  bag: 'sac sacs sacoche* cartable* valise* pochette* bagage* portefeuille* handbag* bag bags backpack* suitcase* wallet* purse* حقيبه حقائب شنطه محفظه', scarf: 'foulard* echarpe* hijab* voile voiles chale* turban* scarf* scarves shawl* وشاح حجاب خمار شال',
  belt: 'ceinture* belt belts حزام احزمه', jewel: 'bague* collier* bracelet* bijou* boucle* pendentif* ring rings necklace* earring* jewel* خاتم قلاده سوار مجوهرات اقراط', watch: 'montre montres watch watches ساعه ساعات',
  bottle: 'huile* parfum* shampo* eau jus vinaigre* sirop* gel lotion* bouteille* limonade* oil oils perfume* water juice* bottle* زيت عطر عطور شامبو ماء عصير',
  jar: 'miel* confiture* epice* creme* pot pots beurre* yaourt* honey jam jams spice* cream* butter* عسل مربي توابل كريم زبده', bread: 'pain pains croissant* galette* bread* kesra خبز كسره',
  cake: 'gateau* patisserie* tarte* biscuit* chocolat* makrout* baklawa* cake* cookie* حلويات حلوي كعك كعكه بقلاوه شوكولاته', meal: 'repas plat plats couscous pizza* sandwich* burger* menu menus tajine* chorba salade* meal* dish dishes وجبه وجبات طبق كسكس بيتزا طاجين',
  coffee: 'cafe cafes tisane* infusion* coffee* tea teas قهوه شاي', basket: 'panier* courses epicerie* legume* fruit* datte* pomme* orange* tomate* semoule* farine* riz sucre* lait laits oeuf* viande* poulet* grocer* vegetable* سله خضر خضار فواكه تمر تمور دقيق سميد ارز سكر حليب بيض لحم دجاج بقاله',
  soap: 'savon* menage* nettoyage* lessive* detergent* soap* cleaning* laundry* صابون تنظيف', mobile: 'telephone* smartphone* chargeur* cable* ecouteur* casque* coque* tablette* tablet* phone* charger* earphone* headphone* هاتف هواتف شاحن سماعه سماعات',
  laptop: 'ordinateur* pc site sites web website* application* app logiciel* software laptop* computer* موقع تطبيق حاسوب كمبيوتر', openbook: 'livre livres ebook* cahier* book books roman* guide* notebook* كتاب كتب كراس دفتر',
  play: 'formation* cours video* atelier* webinaire* montage* podcast* course training* lesson* class classes workshop* دوره دورات درس دروس تكوين فيديو', camera: 'photo* shooting* portrait* camera* تصوير صور صوره كاميرا',
  brush: 'logo* design* graphi* identite* charte* illustration* peintur* tableau* affiche* flyer* banniere* poster* drawing* painting* stylo* crayon* papeterie* تصميم شعار رسم لوحه غرافيك', wrench: 'reparation* maintenance* plomberie* electricite* installation* depannage* repair* صيانه تصليح تركيب سباكه كهرباء',
  scissors: 'coiffure* coupe* couture* tailleur* barbe* haircut* sewing* tailor* حلاقه خياطه', chat: 'conseil* coaching* consult* reseau* accompagnement* mentor* social* advice groupe* group groups استشاره مرافقه اداره مجموعه نصائح',
  car: 'voiture* lavage* transport* livraison* taxi* location* car cars delivery توصيل نقل سياره غسل', file: 'cv modele* template* traduction* redaction* devis document* translation* writing* سيره نماذج نموذج ترجمه كتابه مقال', flower: 'fleur* bouquet* plante* flower* plant plants ورد ورود زهور باقه نبات نباتات',
  gift: 'cadeau* coffret* gift* هديه هدايا', lamp: 'meuble* table tables chaise* lampe* tapis coussin* rideau* furniture chair* lamp lamps rug rugs curtain* اثاث طاوله كرسي مصباح سجاد زربيه', toy: 'jouet* poupee* jeu jeux puzzle* toy toys doll* game games لعبه العاب دميه',
  heart: 'medicament* vitamine* massage* soin soins medicine* vitamin* دواء فيتامين علاج', sport: 'ballon* sport* raquette* fitness gym ball balls كره رياضه', ticket: 'billet* ticket* reservation* booking* تذكره تذاكر حجز',
};
const EXACT = new Map(), STARTS = [];
Object.entries(PICTURES).forEach(([pic, words]) => words.split(' ').forEach(w => (w.endsWith('*') ? STARTS.push([w.slice(0, -1), pic]) : EXACT.set(w, pic))));
function picture(name) {
  if (/(^|\s)thés?(\s|$)/i.test(name || '')) return 'coffee'; // "thé", not the English "the"
  for (const word of fold(name).split(' ')) {
    const w = word.replace(/^\u0627\u0644(?=..)/, ''); // without the Arabic article
    const hit = w && (EXACT.get(w) || (STARTS.find(([p]) => w.startsWith(p)) || [])[1]);
    if (hit) return hit;
  }
  return null;
}

return { picture, DAY, paidAt, amount, isLate, midnight, plusDays, weekStart, monthStart, dow, span, roundNice, progress, forecast, suggestGoal, heat, byWeekday, byHour, products, daysLeft, restock, asleep, bestClients, lost, owes, origin, settle, losses, waiting, compare, delay, fold, find };
});
