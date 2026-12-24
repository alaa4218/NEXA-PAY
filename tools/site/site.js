/* NexaPay website: menu, "play the customer", the 309 dots, film, sections that open, fee calculator. No library, no tracking. */
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, lang = document.documentElement.lang;
  /* run something once, when an element is really on the screen */
  const once = (el, fn, part = 0.45) => {
    if (!el) return;
    if (!('IntersectionObserver' in window)) return fn();
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); fn(); } }, { threshold: Math.min(part, innerHeight * 0.6 / Math.max(1, el.offsetHeight)) });
    io.observe(el);
  };

  /* ----- top bar ----- */
  const top = $('.top'), nav = $('#nav'), burger = $('.burger');
  const line = () => top.classList.toggle('on', scrollY > 12);
  addEventListener('scroll', line, { passive: true }); line();
  const menu = open => { burger.setAttribute('aria-expanded', open); nav.classList.toggle('open', open); };
  burger.addEventListener('click', () => menu(burger.getAttribute('aria-expanded') !== 'true'));
  nav.addEventListener('click', e => { if (e.target.closest('a')) menu(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { menu(false); burger.focus(); } });
  document.addEventListener('click', e => { if (nav.classList.contains('open') && !top.contains(e.target)) menu(false); });
  /* the same place on the page in another language */
  $$('[hreflang]').filter(a => a.tagName === 'A').forEach(a => a.addEventListener('click', () => { if (location.hash) a.hash = location.hash; }));

  /* ----- the customer pays, the seller's phone turns green ----- */
  const play = $('.play'), pay = $('.c-btn'), say = $('.say p'), again = $('.again'); let timers = [], touched = false;
  const state = s => {
    play.dataset.state = s; pay.textContent = s === 'paying' ? pay.dataset.paying : pay.dataset.pay; pay.disabled = s !== 'idle';
    again.hidden = s !== 'paid'; if (s !== 'paying') say.textContent = say.dataset[s];
    $('.c-done').setAttribute('aria-hidden', String(s !== 'paid')); $('.c-pay').inert = s === 'paid';
  };
  /* on a small screen the seller's phone is lower down: bring the green moment into view */
  const follow = () => { const r = $('.ph-s').getBoundingClientRect(), y = r.top + r.height * 0.72 - innerHeight; if (y > 0) scrollBy({ top: y, behavior: calm ? 'auto' : 'smooth' }); };
  const run = () => { if (play.dataset.state !== 'idle') return; state('paying'); timers.push(setTimeout(() => { state('paid'); if (touched) follow(); }, calm ? 300 : 1050)); };
  pay.addEventListener('click', () => { const key = pay.matches(':focus-visible'); touched = true; run(); if (key) timers.push(setTimeout(() => again.focus(), 1150)); });
  again.addEventListener('click', () => { touched = true; timers.forEach(clearTimeout); timers = []; state('idle'); if (again.matches(':focus-visible')) pay.focus(); });
  /* nobody pressed after a while: show it once */
  if (!calm) once($('.ph-s'), () => setTimeout(() => { const r = play.getBoundingClientRect(); if (!touched && !document.hidden && r.bottom > 200 && r.top < innerHeight - 200) run(); }, 9000), 0.5);

  /* ----- 309 accounts ----- */
  const field = $('.field'), dots = $('.dots'), steps = $$('.counts button'); let auto = [];
  const count = b => {
    field.dataset.n = b.dataset.n; steps.forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    dots.setAttribute('aria-label', b.dataset.n + ' ' + field.dataset.label);
  };
  steps.forEach(b => b.addEventListener('click', () => { auto.forEach(clearTimeout); auto = []; count(b); }));
  if (!calm) once(dots, () => { auto = steps.slice(1).map((b, i) => setTimeout(() => count(b), 1500 + i * 1500)); }, 0.7);

  /* ----- things that move once when they arrive on the screen ----- */
  $$('.chat,.bars').forEach(el => once(el, () => el.classList.add('seen')));

  /* ----- film ----- */
  const screen = $('.screen'), video = $('video', screen), start = () => { screen.classList.add('playing'); video.controls = true; video.play().catch(() => {}); };
  $('.go').addEventListener('click', () => { start(); video.focus(); });
  $$('a[href="#film"]').forEach(a => a.addEventListener('click', () => { if (!calm) setTimeout(start, 700); }));

  /* ----- the rest of the shop: one subject open at a time ----- */
  const items = $$('.it');
  items.forEach(it => $('button', it).addEventListener('click', () => {
    const phone = matchMedia('(max-width:760px)').matches, close = phone && it.classList.contains('on');
    items.forEach(x => { const on = x === it && !close; x.classList.toggle('on', on); $('button', x).setAttribute('aria-expanded', String(on)); });
    if (phone && !close) { const y = it.getBoundingClientRect().top; if (y < 70 || y > innerHeight * 0.6) scrollBy({ top: y - 84, behavior: calm ? 'auto' : 'smooth' }); }
  }));

  /* ----- fees: 1.5 % of what goes through a link or a QR code, plus the monthly price of "Plus" ----- */
  const calc = $('.calc'), vol = $('#vol'), rng = $('#rng'), RATE = +calc.dataset.rate, PLUS = +calc.dataset.plus, MAX = 100000000;
  const f = new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'fr-FR', { maximumFractionDigits: 0 }), nf = n => f.format(n).replace(/\s/g, '\u202f');
  const LO = 10000, HI = 2000000; // the slider goes from 10 000 to 2 000 000, finer at the start
  const at = p => { const v = LO * Math.pow(HI / LO, p / 100), s = v < 50000 ? 1000 : v < 200000 ? 5000 : v < 1000000 ? 10000 : 50000; return Math.round(v / s) * s; };
  const pos = v => Math.max(0, Math.min(100, Math.log(Math.max(v, LO) / LO) / Math.log(HI / LO) * 100));
  const show = v => $$('[data-plan]', calc).forEach(el => {
    const fee = Math.round(v * RATE + 1e-9) + (el.dataset.plan === '1' ? PLUS : 0), keep = v - fee;
    $('b', el).textContent = nf(fee); $('i', el).style.setProperty('--f', v ? Math.min(1, fee / v).toFixed(4) : 0);
    $('em', el).textContent = calc.dataset.keep.replace('{v}', (keep < 0 ? '−' : '') + nf(Math.abs(keep)) + '\u00a0' + calc.dataset.cur);
  });
  const slide = v => { rng.value = pos(v); rng.style.setProperty('--p', pos(v) + '%'); rng.setAttribute('aria-valuetext', nf(v) + ' ' + calc.dataset.cur); };
  const read = () => Math.min(MAX, +vol.value.replace(/\D/g, '') || 0);
  vol.addEventListener('input', () => { const v = read(); vol.value = v ? nf(v) : ''; show(v); slide(v); });
  vol.addEventListener('blur', () => { vol.value = nf(read()); });
  rng.addEventListener('input', () => { const v = at(+rng.value); vol.value = nf(v); rng.style.setProperty('--p', rng.value + '%'); rng.setAttribute('aria-valuetext', nf(v) + ' ' + calc.dataset.cur); show(v); });
  slide(read()); show(read());
})();
