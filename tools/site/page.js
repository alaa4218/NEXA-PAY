// The page of the website, written once and filled with the words of each language (content.js).
const { QR, MAP } = require('./shapes');

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/* spaces that must not break: before ? ! : in French, inside numbers, before the currency; in content.js a ~ keeps two words on one line */
const typo = (s, lang) => {
  s = String(s).replace(/~/g, '\u00a0').replace(/(\d) (\d{3})(?!\d)/g, '$1\u202f$2').replace(/(\d) (DA|DZD|دج)/g, '$1\u00a0$2').replace(/DZD (\d)/g, 'DZD\u00a0$1');
  if (lang === 'fr') s = s.replace(/ ([?!;])/g, '\u202f$1').replace(/ :/g, '\u00a0:').replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»').replace(/(\d) %/g, '$1\u202f%');
  return s;
};

/* ----- small drawings ----- */
const ICONS = {
  check: '<path d="M5 12.5l4.6 4.6L19 7.5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', next: '<path d="M9 5l7 7-7 7"/>',
  qr: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5H14zM20 14v2.5M17.5 20H20v-1M14 20h.5"/>', clock: '<circle cx="12" cy="12" r="8.2"/><path d="M12 7.5V12l3 2"/>',
  link: '<path d="M10 14a4 4 0 005.7 0l3-3A4 4 0 0013 5.3l-1 1M14 10a4 4 0 00-5.7 0l-3 3A4 4 0 0011 18.7l1-1"/>', user: '<circle cx="12" cy="8" r="3.6"/><path d="M5 19.5c.8-3.5 3.6-5 7-5s6.2 1.5 7 5"/>',
  book: '<path d="M6 4h11a1.5 1.5 0 011.5 1.5V20H7.5A2 2 0 015.5 18V4.5M5.7 17.5c.3-.9 1-1.3 1.8-1.3h11M9.5 8h5"/>', box: '<path d="M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7zM4.8 7.9L12 12l7.2-4.1M12 12v8.3"/>',
  users: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19c.6-3.2 3-4.5 6-4.5s5.4 1.3 6 4.5M15.5 5.7a3.1 3.1 0 010 5.7M17.5 14.9c1.9.6 3.1 1.9 3.5 4.1"/>', receipt: '<path d="M6 3.5h12v17l-2.4-1.6L13.2 20.5 12 19.6l-1.2.9-2.4-1.6L6 20.5zM9 8h6M9 12h6"/>',
  globe: '<circle cx="12" cy="12" r="8.3"/><path d="M3.7 12h16.6M12 3.7c2.6 2.5 3.6 5.3 3.6 8.3s-1 5.8-3.6 8.3c-2.6-2.5-3.6-5.3-3.6-8.3s1-5.8 3.6-8.3z"/>', cart: '<path d="M4 5h2l2 10h9.5l2-7H7"/><circle cx="9.5" cy="19" r="1.3"/><circle cx="16" cy="19" r="1.3"/>',
  bell: '<path d="M6.5 10a5.5 5.5 0 0111 0c0 5 2 6 2 6h-15s2-1 2-6zM10 19.5a2.2 2.2 0 004 0"/>', trend: '<path d="M4 16l5-5 3.5 3.5L20 7M15 7h5v5"/>', bank: '<path d="M4 9.5L12 4l8 5.5zM6 10v7M10 10v7M14 10v7M18 10v7M4 20h16"/>',
  card: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M3.5 10h17M7 15h3"/>', phone: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>', shield: '<path d="M12 3.5l7 2.5v5.5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/><path d="M9 12l2.2 2.2L15.2 10"/>',
};
const ic = (n, s = 24, w = 1.8) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
const SPRITE = `<svg width="0" height="0" class="sprite" aria-hidden="true" focusable="false"><symbol id="logo" viewBox="0 0 52.82 48"><path d="M9.16 8.13Q9.35 7.34 10.16 7.34L24.2 7.34Q24.88 7.34 25.14 7.97L29.23 17.81Q29.57 18.64 28.79 19.09L16.99 25.72L12.04 47.21Q11.85 48 11.05 48L1.28 48Q0 48 .29 46.76Z" fill="currentColor"/><path d="M40.79 .79Q40.97 0 41.78 0L51.54 0Q52.82 0 52.53 1.24L41.97 47.21Q41.78 48 40.97 48L26.93 48Q26.25 48 25.99 47.37L18.52 29.4Q18.17 28.57 18.96 28.12L29.76 22.05Q30.76 21.49 31.2 22.55L34.15 29.64Z" style="fill:var(--logo)"/></symbol><symbol id="word" viewBox="0 -10.2 189.1 54.0"><path d="M0 33.6V0H8.1L22.8 20.5V0H30.6V33.6H22.8L7.7 12.5V33.6ZM111.2 33.6V0H124.4Q128.1 0 130.9 1.5Q133.7 2.9 135.3 5.5Q136.9 8.1 136.9 11.5Q136.9 14.8 135.4 17.4Q133.8 20 131 21.5Q128.3 23 124.7 23H118.9V33.6ZM46.4 34.2Q42.6 34.2 39.7 32.6Q36.9 31 35.2 28.1Q33.6 25.3 33.6 21.6Q33.6 17.9 35.3 15Q36.9 12.2 39.8 10.6Q42.7 9 46.5 9Q49.9 9 52.6 10.7Q55.3 12.3 57 15.5Q58.6 18.7 58.6 23.5H41.4Q41.6 25.6 43.1 26.8Q44.5 28 46.6 28Q48.3 28 49.6 27.2Q50.8 26.4 51.3 25.2L57.9 27.5Q56.9 29.8 55.2 31.2Q53.4 32.7 51.2 33.5Q48.9 34.2 46.4 34.2ZM169 43.8Q167.4 43.8 165.7 43.2Q164 42.6 162.9 42L165.6 35.9Q166.3 36.3 167 36.6Q167.6 36.8 168.1 36.8Q169.1 36.8 169.8 36.4Q170.5 35.9 170.9 34.9L171.6 33.2L160.6 9.6H168.9L175 24.8L180.8 9.6H189.1L178.5 35Q177.5 37.6 176.3 39.6Q175.2 41.6 173.4 42.7Q171.7 43.8 169 43.8ZM146.2 34.2Q141.9 34.2 139.5 32.3Q137.2 30.3 137.2 26.8Q137.2 23 139.6 21.2Q142.1 19.3 146.5 19.3H152.4Q152.1 17.4 151.2 16.3Q150.3 15.2 148.4 15.2Q147 15.2 146 15.8Q145 16.5 144.3 17.6L137.8 15.4Q138.6 13.6 140 12.2Q141.4 10.8 143.5 9.9Q145.5 9 148.3 9Q152 9 154.6 10.4Q157.2 11.8 158.5 14.3Q159.8 16.8 159.8 20.2L159.7 33.6H152.7L152.6 31.2Q151.6 32.6 150 33.4Q148.4 34.2 146.2 34.2ZM93.6 34.2Q89.4 34.2 87 32.3Q84.7 30.3 84.7 26.8Q84.7 23 87.1 21.2Q89.6 19.3 94 19.3H99.8Q99.6 17.4 98.7 16.3Q97.8 15.2 95.9 15.2Q94.5 15.2 93.5 15.8Q92.5 16.5 91.8 17.6L85.2 15.4Q86.1 13.6 87.5 12.2Q88.9 10.8 91 9.9Q93 9 95.8 9Q99.5 9 102.1 10.4Q104.7 11.8 106 14.3Q107.3 16.8 107.3 20.2L107.2 33.6H100.2L100.1 31.2Q99.1 32.6 97.5 33.4Q95.9 34.2 93.6 34.2ZM58.3 33.6 67.3 21.2 58.9 9.6H67.8L71.4 15.1L75 9.6H83.9L75.6 21.2L84.4 33.6H75.6L71.4 27.3L67.2 33.6ZM118.9 15.9H124.5Q126.5 15.9 127.8 14.7Q129 13.4 129 11.5Q129 9.5 127.7 8.3Q126.4 7.1 124.2 7.1H118.9ZM41.6 18.5H50.7Q50.5 17.1 49.8 16.2Q49.1 15.4 48.1 15Q47.2 14.7 46.2 14.7Q45.3 14.7 44.3 15Q43.3 15.4 42.6 16.2Q41.8 17.1 41.6 18.5ZM95.3 28.5Q96.7 28.5 97.7 27.9Q98.8 27.4 99.4 26.4Q100 25.4 100 24.2V24.1H96.8Q94.4 24.1 93.4 24.8Q92.3 25.4 92.3 26.6Q92.3 27.5 93.1 28Q93.9 28.5 95.3 28.5ZM147.8 28.5Q149.2 28.5 150.2 27.9Q151.3 27.4 151.9 26.4Q152.5 25.4 152.5 24.2V24.1H149.3Q146.9 24.1 145.9 24.8Q144.8 25.4 144.8 26.6Q144.8 27.5 145.6 28Q146.4 28.5 147.8 28.5Z" fill="currentColor"/></symbol>
<symbol id="qr" viewBox="-1 -1 ${QR.size + 2} ${QR.size + 2}"><path d="${QR.d}" fill="#0B1B33" shape-rendering="crispEdges"/></symbol>
<symbol id="sb" viewBox="0 0 54 14"><path d="M0 9h3v4H0zM4.5 6.5h3V13h-3zM9 4h3v9H9zM13.5 1.5h3V13h-3z"/><path d="M26 3.2c2.3 0 4.4.9 6 2.4l1.3-1.4A10.6 10.6 0 0026 1.3c-2.8 0-5.4 1.1-7.3 2.9L20 5.6a8.7 8.7 0 016-2.4zm0 4c1.2 0 2.3.5 3.2 1.2l1.3-1.4a6.7 6.7 0 00-9 0l1.3 1.4c.9-.7 2-1.2 3.2-1.2zm-1.8 3.4L26 12.6l1.8-2a2.7 2.7 0 00-3.6 0z"/><path d="M37 3.5A2.5 2.5 0 0139.5 1h9A2.5 2.5 0 0151 3.5v7a2.5 2.5 0 01-2.5 2.5h-9a2.5 2.5 0 01-2.5-2.5zM52 5.5c.9.2 1.5.8 1.5 1.5s-.6 1.3-1.5 1.5z"/></symbol></svg>`;
const logo = s => `<svg class="logo" width="${(s * 1.1004).toFixed(1)}" height="${s}" aria-hidden="true"><use href="#logo"/></svg>`;
const word = c => `<svg class="word" width="${(c * 5.6280).toFixed(1)}" height="${(c * 1.6071).toFixed(1)}" aria-hidden="true"><use href="#word"/></svg>`; // the name in the logo's letters; c: height of the N
const facets = cls => `<svg class="facets ${cls}" viewBox="0 0 23 24" aria-hidden="true" focusable="false"><path class="f1" d="M0 0h7v24H0z"/><path class="f3" d="M16 0h7v24h-7z"/><path class="f4" d="M16 24l7-10.5V24z"/><path class="f2" d="M0 0h7l16 24h-7z"/></svg>`;

/* 309 dots: a fixed, scattered order, so 205, 28 and 1 light up all over the field */
const dots = (() => {
  const n = 309, order = [...Array(n).keys()]; let seed = 20261222;
  for (let i = n - 1; i > 0; i--) { seed = (seed * 1103515245 + 12345) % 2147483648; const j = seed % (i + 1); [order[i], order[j]] = [order[j], order[i]]; }
  const at = order.indexOf(175); [order[0], order[at]] = [order[at], order[0]]; // the only account that shows a way to pay sits near the middle
  const rank = []; order.forEach((p, r) => { rank[p] = r; });
  return rank.map(r => (r < 1 ? '<i class="a b c"></i>' : r < 28 ? '<i class="a b"></i>' : r < 205 ? '<i class="a"></i>' : '<i></i>')).join('');
})();

function render(t, { LINKS, FEES, LANGS }, stamp, film) {
  const T = s => esc(typo(s, t.lang)), up = t.dirName ? '../' : '', A = up + 'assets/', other = Object.values(LANGS);
  const url = l => LINKS.site + (l.dirName ? l.dirName + '/' : ''), rel = l => up + (l.dirName ? l.dirName + '/' : '') || './';
  const ext = 'target="_blank" rel="noopener"';
  const statusBar = `<div class="sb"><span>17:42</span><svg aria-hidden="true"><use href="#sb"/></svg></div>`;
  const TOP = { client: '#FFF3DC', paid: '#087F5B', receipt: '#FFF3DC', verify: '#FFF3DC', dark: '#07101F' }, INK = { paid: '#FFFFFF', dark: '#EAF1FF' };
  const phone = (n, alt, cls = '') => `<div class="ph ${cls}" style="--sb:${TOP[n] || '#F2F6FC'};--si:${INK[n] || '#0B1B33'}"><div class="scr">${statusBar}<img src="${A}img/${t.lang}/${n}.webp" width="720" height="1477" alt="${T(alt)}" loading="lazy" decoding="async"></div></div>`;
  const demo = (cls = '', label = t.cta.demo) => `<a class="btn ${cls}" href="${LINKS.demo}" ${ext}>${T(label)}</a>`;
  const u = t.ui, h = t.hero, w = t.ways, f = t.fees, b = t.bank;
  const max = Math.max(...t.figures.days.map(d => d[2]));
  const nf = n => typo(new Intl.NumberFormat(t.lang === 'en' ? 'en-GB' : 'fr-FR').format(n), t.lang);

  return `<!DOCTYPE html>
<html lang="${t.lang}" dir="${t.dir}">
<head>
<meta charset="utf-8">
<script>${HEAD_JS}</script>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${csp()}">
<title>${T(t.title)}</title>
<meta name="description" content="${T(t.desc)}">
<meta name="theme-color" content="#F3F6FB">
<link rel="canonical" href="${url(t)}">
${other.map(l => `<link rel="alternate" hreflang="${l.lang}" href="${url(l)}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${LINKS.site}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="NexaPay">
<meta property="og:locale" content="${t.og}">
<meta property="og:title" content="${T(t.title)}">
<meta property="og:description" content="${T(t.desc)}">
<meta property="og:url" content="${url(t)}">
<meta property="og:image" content="${LINKS.site}assets/share-${t.lang}.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${A}logo.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${A}icon-180.png">
<link rel="preload" href="${A}fonts/readex-pro-${t.lang === 'ar' ? 'arabic' : 'latin'}-full.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${up}site.css?v=${stamp}">
<script src="${up}site.js?v=${stamp}" defer></script>
</head>
<body>
${SPRITE}
<a class="skip" href="#main">${T(t.skip)}</a>
<header class="top" id="top">
  <div class="wrap top-in">
    <a class="brand" href="#top" aria-label="${T(t.home)}">${logo(26)}<span>${word(18.6)}</span></a>
    <div class="nav" id="nav">
      <nav aria-label="${T(t.menu)}">${Object.entries(t.nav).map(([id, s]) => `<a href="#${id}">${T(s)}</a>`).join('')}</nav>
      <div class="langs" role="group" aria-label="${T(t.langs)}">${other.map(l => `<a href="${rel(l)}" hreflang="${l.lang}" lang="${l.lang}" aria-label="${esc(l.name)}"${l.lang === t.lang ? ' aria-current="true"' : ''}>${esc(l.short)}</a>`).join('')}</div>
    </div>
    ${demo('btn-s', t.cta.top || t.cta.demo)}
    <button class="burger" type="button" aria-expanded="false" aria-controls="nav" aria-label="${T(t.menu)}"><i></i><i></i></button>
  </div>
</header>

<main id="main">
<section class="hero">
  ${facets('hero-n')}
  <div class="wrap hero-in">
    <div class="hero-t">
      <h1><span>${T(h.h1[0])}</span> <span>${T(h.h1[1])}</span></h1>
      <p class="lead">${T(h.lead)}</p>
      <div class="acts">${demo()}<a class="btn btn-2" href="#film">${T(t.cta.film)}</a></div>
      <p class="note">${T(h.note)}</p>
    </div>
    <div class="play" data-state="idle">
      <div class="say"><b>${T(h.client)}</b><p role="status" data-idle="${T(h.hint)}" data-paid="${T(h.done)}">${T(h.hint)}</p><button type="button" class="again" hidden>${T(h.again)}</button></div>
      <div class="ph ph-c" style="--sb:#FFF3DC"><div class="scr">
        ${statusBar}
        <div class="c-demo">${T(u.demo)}</div>
        <div class="c-pay">
          <div class="c-top">${logo(26)}<span><b>NexaPay</b>${T(u.demoS)}</span></div>
          <div class="c-slab"><div class="c-shop"><i>ML</i><span><b>Maison Lina</b>${T(u.city)}</span></div><span class="c-l">${T(u.total)}</span><strong class="fig">${T(u.amount)}</strong><div class="c-line"><b>${T(u.item)}</b></div><div class="c-line c-ref"><span>${T(u.ref)}</span><b dir="ltr">PR-0165</b></div></div>
          <div class="c-form"><b>${T(u.who)}</b><span>${T(u.name)}</span><em>${T(u.payer)}</em><span>${T(u.card)}</span><em dir="ltr">4242 4242 4242 4242</em></div>
          <div class="c-bar"><button type="button" class="c-btn" data-paying="${T(u.paying)}" data-pay="${T(u.pay)}">${T(u.pay)}</button></div>
        </div>
        <div class="c-done" aria-hidden="true"><div class="c-rec"><svg class="tick" viewBox="0 0 48 48"><circle cx="24" cy="24" r="22"/><path d="M15 24.5l6.3 6.3L33.5 18"/></svg><b>${T(u.paid)}</b><strong class="fig">${T(u.amount)}</strong><p>${T(u.told)}</p><dl><dt>${T(u.shop)}</dt><dd>Maison Lina</dd><dt>${T(u.what)}</dt><dd>${T(u.item)}</dd><dt>${T(u.payerL)}</dt><dd>${T(u.payer)}</dd></dl></div></div>
      </div></div>
      <div class="ph ph-s" aria-hidden="true"><div class="scr">
        ${statusBar}
        <div class="s-qr">
          <div class="s-top"><span>${ic('x', 16, 2.2)}${T(u.close)}</span><i dir="ltr">PR-0165</i></div>
          <b class="s-h">${T(u.show)}</b><span class="s-shop">Maison Lina</span><strong class="fig">${T(u.amount)}</strong><span class="s-shop">${T(u.item)}</span>
          <div class="s-card"><svg><use href="#qr"/></svg><span>${ic('qr', 16, 2)}${T(u.scan)}</span></div>
          <div class="s-live"><i></i><span><b>${T(u.wait)}</b><span class="w1">${T(u.wait1)}</span><span class="w2">${T(u.wait2)}</span></span></div>
          <div class="s-exp">${ic('clock', 15, 2)}${T(u.exp)}</div>
        </div>
        <div class="s-paid">${statusBar}<div class="s-top"><span>${ic('x', 16, 2.2)}${T(u.close)}</span><i dir="ltr">PR-0165</i></div><div class="s-ok"><svg class="tick" viewBox="0 0 48 48"><circle cx="24" cy="24" r="22"/><path d="M15 24.5l6.3 6.3L33.5 18"/></svg><b>${T(u.paid)}</b><strong class="fig">${T(u.amount)}</strong><span>${T(u.by)}</span><em>${T(u.demo)}</em></div><div class="s-new">${ic('qr', 17, 2)}${T(u.again)}</div></div>
      </div></div>
      <b class="tag-s">${T(h.seller)}</b>
    </div>
  </div>
</section>

<section class="slab pb" aria-labelledby="h-pb">
  <div class="wrap pb-in">
    <div class="pb-t"><h2 id="h-pb">${T(t.problem.h2)}</h2><p>${T(t.problem.p)} <a class="src" href="#sources">${T(t.foot.src)}</a></p></div>
    <ol class="chat" data-in>${t.problem.chat.map((m, i) => `<li class="${i % 2 ? 'out' : 'in'}${i === 2 ? ' pic' : ''}">${i === 2 ? `<span class="photo" aria-hidden="true"><i></i><i></i><i></i><i></i><em dir="ltr">${esc(t.problem.photo)}</em></span>` : ''}${T(m)}</li>`).join('')}</ol>
    <div class="pb-q"><p>${T(t.problem.ask)}</p><ul>${t.problem.q.map(q => `<li>${T(q)}</li>`).join('')}</ul></div>
  </div>
</section>

<section class="sec idea" id="idea" aria-labelledby="h-idea">
  <div class="wrap">
    <h2 id="h-idea" class="wide">${T(t.idea.h2)}</h2>
    <div class="cols"><p>${T(t.idea.p1)}</p><p>${T(t.idea.p2)}</p></div>
    <div class="field" data-n="205" data-in data-label="${T(t.idea.dots)}">
      <div class="dots" role="img" aria-label="205 ${T(t.idea.dots)}">${dots}</div>
      <div class="counts" role="group" aria-label="${T(t.idea.group)}">${t.idea.counts.map(([n, s], i) => `<button type="button" data-n="${n}" aria-pressed="${i === 0}"><b class="fig">${n}</b><span>${T(s)}</span></button>`).join('')}</div>
    </div>
    <div class="cols end"><p class="big">${T(t.idea.why)}</p><p class="small">${T(t.idea.method)}</p></div>
  </div>
</section>

<section class="sec how" id="how" aria-labelledby="h-how">
  <div class="wrap">
    <h2 id="h-how">${T(t.how.h2)}</h2>
    <ol class="steps">${t.how.steps.map(([a, p, alt], i) => `<li${i === 2 ? ' class="cust"' : ''}><div class="st"><span class="st-n">${i + 1}</span><em>${T(i === 2 ? t.how.client : t.how.you)}</em></div><h3>${T(a)}</h3><p>${T(p)}</p>${phone(['new', 'qr', 'client', 'paid'][i], alt)}</li>`).join('')}</ol>
  </div>
</section>

<section class="sec film" id="film" aria-labelledby="h-film">
  <div class="wrap">
    <div class="head"><h2 id="h-film">${T(t.film.h2)}</h2><p>${T(t.film.p)}</p></div>
    <div class="screen">
      <video preload="none" playsinline poster="${A}film/poster.webp?v=${film}" width="1920" height="1080" title="${T(t.film.title)}">
        <source src="${A}film/nexapay.mp4?v=${film}" type="video/mp4">
        ${other.map(l => `<track kind="subtitles" src="${A}film/${l.lang}.vtt?v=${film}" srclang="${l.lang}" label="${esc(l.name)}"${l.lang === t.lang && t.lang !== 'fr' ? ' default' : ''}>`).join('\n        ')}
      </video>
      <button class="go" type="button"><svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.2v13.6c0 .8.9 1.3 1.6.8l10-6.8c.6-.4.6-1.2 0-1.6l-10-6.8c-.7-.5-1.6 0-1.6.8z" fill="currentColor"/></svg><span>${T(t.film.play)}</span></button>
    </div>
    <p class="credit">${T(t.film.title)}</p>
  </div>
</section>

<section class="sec ways" aria-labelledby="h-ways">
  <div class="wrap">
    <h2 id="h-ways">${T(w.h2)}</h2>
    <div class="bento">
      <article class="spot"><div><h3>${T(w.spot[0])}</h3><p>${T(w.spot[1])}</p></div><a class="qr" href="${LINKS.demo}" ${ext} aria-label="${T(t.cta.demo)}"><svg aria-hidden="true"><use href="#qr"/></svg></a><p class="try">${T(w.try)}</p></article>
      <article class="far"><div class="far-t"><h3>${T(w.far[0])}</h3><p>${T(w.far[1])}</p><p class="bub">${T(w.msg)}</p></div>
        <div class="map" aria-hidden="true"><svg viewBox="-10 -10 ${MAP.w + 20} ${MAP.h + 20}"><path class="m-d" d="${MAP.dots}"/><path class="m-r" pathLength="100" d="M${MAP.oran.join(' ')}Q${MAP.tam[0] + 46} ${MAP.oran[1] + 100} ${MAP.tam.join(' ')}"/><circle cx="${MAP.oran[0]}" cy="${MAP.oran[1]}" r="11"/><circle cx="${MAP.tam[0]}" cy="${MAP.tam[1]}" r="11"/></svg><b class="p-o">${T(w.oran)}</b><b class="p-t">${T(w.tam)}</b></div>
      </article>
      <article class="inv"><div class="inv-t"><h3>${T(w.inv[0])}</h3><p>${T(w.inv[1])}</p></div>
        <div class="slip" aria-hidden="true"><span class="sl-r">${T(w.doc[0])}</span><b>${T(w.doc[1])}</b><span>${T(w.doc[2])}</span><strong class="fig">${T(w.doc[3])}</strong><span class="sl-d">${ic('clock', 17, 2)}${T(w.doc[4])}</span><div class="due">${w.due.map((d, i) => `<i${i === 3 ? ' class="on"' : ''}>${T(d)}</i>`).join('')}</div></div>
      </article>
      <article class="cash"><div><h3>${T(w.cash[0])}</h3><p>${T(w.cash[1])}</p></div><dl><div><dt class="v">${ic('shield', 18, 2)}${T(w.ver[0])}</dt><dd>${T(w.ver[1])}</dd></div><div><dt class="d">${T(w.dec[0])}</dt><dd>${T(w.dec[1])}</dd></div></dl></article>
    </div>
  </div>
</section>

<section class="sec more" aria-labelledby="h-more">
  <div class="wrap more-in">
    <h2 id="h-more">${T(t.more.h2)}</h2>
    <div class="acc">${t.more.items.map(([id, a, p], i) => `<div class="it${i ? '' : ' on'}"><h3><button type="button" aria-expanded="${!i}" aria-controls="m-${id}">${ic({ credits: 'book', stock: 'box', clients: 'users', receipt: 'receipt', dark: 'globe' }[id], 24)}<span>${T(a)}</span></button></h3><div class="it-b" id="m-${id}"><div><p>${T(p)}</p></div></div><div class="it-p">${phone(id, a)}</div></div>`).join('')}</div>
  </div>
</section>

<section class="slab fg" aria-labelledby="h-fg">
  <div class="wrap">
    <div class="fg-t"><div><h2 id="h-fg">${T(t.figures.h2)}</h2><p>${T(t.figures.p)}</p></div>
      <ul class="adv">${t.figures.advice.map(([a, p], i) => `<li>${ic(['box', 'clock', 'trend'][i], 22)}<div><b>${T(a)}</b><span>${T(p)}</span></div></li>`).join('')}</ul></div>
    <div class="fg-n"><div><span>${T(t.figures.today)}</span><strong class="fig">${nf(30600)} <small>${T(t.figures.cur)}</small></strong></div><div><span>${T(t.figures.week)}</span><strong class="fig">${nf(83800)} <small>${T(t.figures.cur)}</small></strong><em>${ic('trend', 17, 2)}${T(t.figures.trend)}</em></div></div>
    <ol class="bars" data-in aria-label="${T(t.figures.chart)}">${t.figures.days.map(([d, s, v]) => `<li${v === max ? ' class="now"' : ''} style="--v:${(v / max).toFixed(3)}"><b class="fig">${v ? nf(v) : '<span aria-label="0"></span>'}</b><i></i><span><span class="l">${T(d)}</span><span class="s" aria-hidden="true">${T(s)}</span></span></li>`).join('')}</ol>
    <p class="fg-x">${T(t.figures.note)}</p>
  </div>
</section>

<section class="sec file" aria-labelledby="h-file">
  <div class="wrap file-in">
    <div class="file-v"><img class="a4" src="${A}img/${t.lang}/dossier.webp" width="1100" height="1556" alt="${T(t.file.alt)}" loading="lazy" decoding="async">${phone('verify', t.file.altV)}</div>
    <div class="file-t"><h2 id="h-file">${T(t.file.h2)}</h2><p>${T(t.file.p)}</p><dl>${t.file.facts.map(([a, p]) => `<div><dt>${T(a)}</dt><dd>${T(p)}</dd></div>`).join('')}</dl><p class="small">${T(t.file.note)}</p></div>
  </div>
</section>

<section class="sec fees" id="fees" aria-labelledby="h-fees">
  <div class="wrap">
    <div class="head"><h2 id="h-fees">${T(f.h2)}</h2><p>${T(f.p)}</p></div>
    <p class="now">${ic('check', 20, 2.2)}<span>${T(f.now)}</span></p>
    <div class="plans">
      ${[f.a, f.b].map((p, i) => `<article class="${i ? 'plus' : 'ess'}"><h3>${T(p.name)}</h3><p class="tag">${T(p.tag)}</p><p class="price"><strong class="fig">${T(p.price)}</strong><span>${T(p.per)}</span></p><p class="rate">${T(f.rate)}</p><ul>${p.list.map(x => `<li>${ic('check', 20, 2.2)}<span>${T(x)}</span></li>`).join('')}${(p.soon || []).map(x => `<li class="soon">${ic('clock', 20, 1.9)}<span>${T(x)} <em>${T(f.soon)}</em></span></li>`).join('')}</ul>${p.offer ? `<p class="offer">${T(p.offer)}</p>` : ''}</article>`).join('\n      ')}
    </div>
    <div class="calc" data-rate="${FEES.rate}" data-plus="${FEES.plus}" data-keep="${T(f.calc.keep)}" data-cur="${T(f.calc.cur)}">
      <div class="calc-in"><h3>${T(f.calc.h3)}</h3><label for="vol">${T(f.calc.label)}</label><div class="vol"><input id="vol" class="fig" type="text" inputmode="numeric" autocomplete="off" value="${nf(FEES.start)}" dir="ltr"><span>${T(f.calc.cur)}</span></div><input id="rng" type="range" min="0" max="100" step="1" value="39" aria-label="${T(f.calc.slide)}"><p>${T(f.calc.ex)}</p></div>
      <div class="calc-out" aria-live="polite">${[f.a, f.b].map((p, i) => { const fee = FEES.start * FEES.rate + (i ? FEES.plus : 0); return `<div data-plan="${i}"><span>${T(p.name)}</span><strong><b class="fig">${nf(fee)}</b> ${T(f.calc.cur)} <small>${T(f.calc.fee)}</small></strong><i style="--f:${(fee / FEES.start).toFixed(4)}"></i><em>${T(f.calc.keep.replace('{v}', nf(FEES.start - fee) + ' ' + f.calc.cur))}</em></div>`; }).join('')}</div>
    </div>
  </div>
</section>

<section class="sec bank" aria-labelledby="h-bank">
  <div class="wrap">
    <div class="head"><h2 id="h-bank">${T(b.h2)}</h2><p>${T(b.p)}</p></div>
    <div class="flow">
      ${[['n1', 'client', 'user'], ['n2', 'psp', 'bank'], ['n3', 'acc', 'card'], ['n4', 'nexa', ''], ['n5', 'tel', 'phone']].map(([c, k, i]) => `<div class="nd ${c}">${i ? ic(i, 26) : logo(30)}<div><b>${T(b.n[k][0])}</b><span>${T(b.n[k][1])}</span></div></div>`).join('\n      ')}
      <div class="ln l1"><span>${T(b.money)}</span></div><div class="ln l2"><span>${T(b.money)}</span></div><div class="ln l3 i"><span>${T(b.info)}</span></div><div class="ln l4 i"><span>${T(b.info)}</span></div>
    </div>
    <ul class="nos">${b.no.map(x => `<li>${T(x)}</li>`).join('')}</ul>
  </div>
</section>

<section class="sec road" aria-labelledby="h-road">
  <div class="wrap">
    <h2 id="h-road">${T(t.road.h2)}</h2>
    <ol>${t.road.items.map(([y, a, p], i) => `<li${i ? '' : ' class="on"'}><span class="yr">${T(y)}</span><h3>${T(a)}</h3><p>${T(p)}</p></li>`).join('')}</ol>
  </div>
</section>

<section class="sec team" id="team" aria-labelledby="h-team">
  <div class="wrap">
    <div class="head"><h2 id="h-team">${T(t.team.h2)}</h2><p>${T(t.team.p)}</p></div>
    <ul class="ppl">${t.team.people.map(([n, r, d]) => `<li><b dir="ltr">${esc(n)}</b><span><i dir="ltr">${esc(r)}</i>${T(d)}</span></li>`).join('')}</ul>
    <div class="seek"><div><h3>${T(t.team.look)}</h3><ul>${t.team.list.map(x => `<li>${T(x)}</li>`).join('')}</ul></div>
      <div class="quiz"><h3>${T(t.team.quiz[0])}</h3><p>${T(t.team.quiz[1])}</p><a class="btn" href="${LINKS.quiz}" ${ext}>${T(t.cta.quiz)}</a>${LINKS.contact ? `<a class="btn btn-2" href="${esc(LINKS.contact)}">${T(t.cta.contact)}</a>` : ''}</div></div>
  </div>
</section>

<section class="sec faq" id="faq" aria-labelledby="h-faq">
  <div class="wrap faq-in">
    <h2 id="h-faq">${T(t.faq.h2)}</h2>
    <div>${t.faq.items.map(([q, a]) => `<details><summary>${T(q)}${ic('plus', 22, 2)}</summary><p>${T(a)}</p></details>`).join('')}</div>
  </div>
</section>

<section class="slab fin" aria-labelledby="h-end">
  ${facets('fin-n')}
  <div class="wrap fin-in">
    <div><h2 id="h-end">${T(t.end.h2)}</h2><p>${T(t.end.p)}</p>${demo('btn-w')}<p class="note">${T(h.note)}</p></div>
    <div class="fin-q"><a class="qr" href="${LINKS.demo}" ${ext} aria-label="${T(t.cta.demo)}"><svg aria-hidden="true"><use href="#qr"/></svg></a><p>${T(t.end.qr)}</p></div>
  </div>
</section>
</main>

<footer class="foot">
  <div class="wrap foot-in">
    <div><a class="brand" href="#top" aria-label="${T(t.home)}">${logo(26)}<span>${word(18.6)}</span></a><p>${T(t.foot.legal)}</p></div>
    <div id="sources"><h2>${T(t.foot.src)}</h2><ul><li><a href="${LINKS.unctad}" ${ext}>${T(t.foot.s1)}</a></li><li><a href="${LINKS.gie}" ${ext}>${T(t.foot.s2)}</a></li><li>${T(t.foot.s3)}</li></ul></div>
    <div><p>${T(t.foot.cookies)}</p><p>${T(t.foot.credits)}</p><p class="langs2">${other.map(l => `<a href="${rel(l)}" hreflang="${l.lang}" lang="${l.lang}"${l.lang === t.lang ? ' aria-current="true"' : ''}>${esc(l.name)}</a>`).join('')}</p></div>
  </div>
</footer>
</body>
</html>
`;
}

/* first line of every page: a folder opened without its last "/" would lose its styles, and "js" allows the movements */
const HEAD_JS = "(function(l){if(!/(\\/|\\.html)$/.test(l.pathname))l.replace(l.pathname+'/'+l.search+l.hash);document.documentElement.className='js'})(location)";
const csp = () => `default-src 'none'; script-src 'self' 'sha256-${require('crypto').createHash('sha256').update(HEAD_JS).digest('base64')}'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'`;

module.exports = { render, typo };
