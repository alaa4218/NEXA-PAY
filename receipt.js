/* NexaPay receipt: draws a demo receipt as a picture, to share or to keep.
   Used by the merchant app and by the customer page. Every receipt says, twice, that it is a demonstration. */
'use strict';
globalThis.NexaReceipt = (() => {
const W = 1080, M = 48, PAD = 72, FONT = '"Readex Pro",system-ui,Arial,sans-serif';
const C = { back: '#E4ECF9', paper: '#FFFFFF', ink: '#0B1B33', ink2: '#5B6880', line: '#D5DEEC', ok: '#087F5B', okBg: '#E3F7EE', warn: '#5E3D00', warnBg: '#FFF3DC', navy: '#13305F', navy2: '#081430', soft: '#C9D8F2' };

function box(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function lines(g, text, max) {
  const out = []; let cur = '';
  for (const word of String(text).split(/\s+/)) {
    const next = cur ? cur + ' ' + word : word;
    if (cur && g.measureText(next).width > max) { out.push(cur); cur = word; } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}
/* the NexaPay logo on the navy header: the mark (an N whose second half is a check mark), then the name in its own letters. h: height of the mark */
const MARK = ['M9.16 8.13Q9.35 7.34 10.16 7.34L24.2 7.34Q24.88 7.34 25.14 7.97L29.23 17.81Q29.57 18.64 28.79 19.09L16.99 25.72L12.04 47.21Q11.85 48 11.05 48L1.28 48Q0 48 .29 46.76Z', 'M40.79 .79Q40.97 0 41.78 0L51.54 0Q52.82 0 52.53 1.24L41.97 47.21Q41.78 48 40.97 48L26.93 48Q26.25 48 25.99 47.37L18.52 29.4Q18.17 28.57 18.96 28.12L29.76 22.05Q30.76 21.49 31.2 22.55L34.15 29.64Z'];
const WORD_D = 'M0 33.6V0H8.1L22.8 20.5V0H30.6V33.6H22.8L7.7 12.5V33.6ZM111.2 33.6V0H124.4Q128.1 0 130.9 1.5Q133.7 2.9 135.3 5.5Q136.9 8.1 136.9 11.5Q136.9 14.8 135.4 17.4Q133.8 20 131 21.5Q128.3 23 124.7 23H118.9V33.6ZM46.4 34.2Q42.6 34.2 39.7 32.6Q36.9 31 35.2 28.1Q33.6 25.3 33.6 21.6Q33.6 17.9 35.3 15Q36.9 12.2 39.8 10.6Q42.7 9 46.5 9Q49.9 9 52.6 10.7Q55.3 12.3 57 15.5Q58.6 18.7 58.6 23.5H41.4Q41.6 25.6 43.1 26.8Q44.5 28 46.6 28Q48.3 28 49.6 27.2Q50.8 26.4 51.3 25.2L57.9 27.5Q56.9 29.8 55.2 31.2Q53.4 32.7 51.2 33.5Q48.9 34.2 46.4 34.2ZM169 43.8Q167.4 43.8 165.7 43.2Q164 42.6 162.9 42L165.6 35.9Q166.3 36.3 167 36.6Q167.6 36.8 168.1 36.8Q169.1 36.8 169.8 36.4Q170.5 35.9 170.9 34.9L171.6 33.2L160.6 9.6H168.9L175 24.8L180.8 9.6H189.1L178.5 35Q177.5 37.6 176.3 39.6Q175.2 41.6 173.4 42.7Q171.7 43.8 169 43.8ZM146.2 34.2Q141.9 34.2 139.5 32.3Q137.2 30.3 137.2 26.8Q137.2 23 139.6 21.2Q142.1 19.3 146.5 19.3H152.4Q152.1 17.4 151.2 16.3Q150.3 15.2 148.4 15.2Q147 15.2 146 15.8Q145 16.5 144.3 17.6L137.8 15.4Q138.6 13.6 140 12.2Q141.4 10.8 143.5 9.9Q145.5 9 148.3 9Q152 9 154.6 10.4Q157.2 11.8 158.5 14.3Q159.8 16.8 159.8 20.2L159.7 33.6H152.7L152.6 31.2Q151.6 32.6 150 33.4Q148.4 34.2 146.2 34.2ZM93.6 34.2Q89.4 34.2 87 32.3Q84.7 30.3 84.7 26.8Q84.7 23 87.1 21.2Q89.6 19.3 94 19.3H99.8Q99.6 17.4 98.7 16.3Q97.8 15.2 95.9 15.2Q94.5 15.2 93.5 15.8Q92.5 16.5 91.8 17.6L85.2 15.4Q86.1 13.6 87.5 12.2Q88.9 10.8 91 9.9Q93 9 95.8 9Q99.5 9 102.1 10.4Q104.7 11.8 106 14.3Q107.3 16.8 107.3 20.2L107.2 33.6H100.2L100.1 31.2Q99.1 32.6 97.5 33.4Q95.9 34.2 93.6 34.2ZM58.3 33.6 67.3 21.2 58.9 9.6H67.8L71.4 15.1L75 9.6H83.9L75.6 21.2L84.4 33.6H75.6L71.4 27.3L67.2 33.6ZM118.9 15.9H124.5Q126.5 15.9 127.8 14.7Q129 13.4 129 11.5Q129 9.5 127.7 8.3Q126.4 7.1 124.2 7.1H118.9ZM41.6 18.5H50.7Q50.5 17.1 49.8 16.2Q49.1 15.4 48.1 15Q47.2 14.7 46.2 14.7Q45.3 14.7 44.3 15Q43.3 15.4 42.6 16.2Q41.8 17.1 41.6 18.5ZM95.3 28.5Q96.7 28.5 97.7 27.9Q98.8 27.4 99.4 26.4Q100 25.4 100 24.2V24.1H96.8Q94.4 24.1 93.4 24.8Q92.3 25.4 92.3 26.6Q92.3 27.5 93.1 28Q93.9 28.5 95.3 28.5ZM147.8 28.5Q149.2 28.5 150.2 27.9Q151.3 27.4 151.9 26.4Q152.5 25.4 152.5 24.2V24.1H149.3Q146.9 24.1 145.9 24.8Q144.8 25.4 144.8 26.6Q144.8 27.5 145.6 28Q146.4 28.5 147.8 28.5Z';
const LOGO_W = 1.1004 + .3 + 4.0782; // width of the whole logo for a mark 1 high
function logo(g, x, y, h) {
  const put = (d, dx, dy, k, fill) => { g.save(); g.translate(x + dx, y + dy); g.scale(k, k); g.fillStyle = fill; g.fill(new Path2D(d)); g.restore(); };
  const cap = h / 1.38;
  put(MARK[0], 0, 0, h / 48, '#FFFFFF'); put(MARK[1], 0, 0, h / 48, '#6FD3FF');
  put(WORD_D, h * 1.4004, (h - cap) / 2, cap / 33.6, '#FFFFFF');
}
/* d: { rtl, kind, title, amount, rows: [[label, value]], note, stamp } , every text already in the reader's language */
async function draw(d) {
  const all = [d.kind, d.title, d.amount, d.note, d.stamp, 'NexaPay', ...d.rows.flat()].join(' ');
  if (document.fonts) await Promise.all([400, 600].map(w => document.fonts.load(`${w} 40px "Readex Pro"`, all))).catch(() => { /* the phone's own font then */ });
  const cv = document.createElement('canvas'), g = cv.getContext('2d'), dir = d.rtl ? 'rtl' : 'ltr';
  const start = d.rtl ? W - M - PAD : M + PAD, end = W - start, inner = W - 2 * (M + PAD);
  const font = (w, s) => { g.font = `${w} ${s}px ${FONT}`; };
  const rows = [];
  font(600, 36); d.rows.forEach(([k, v]) => rows.push({ k, v: lines(g, v, inner * 0.6) }));
  font(400, 32); const note = lines(g, d.note, inner - 64);
  const headH = 200, topH = 500, rowsH = rows.reduce((s, r) => s + 28 + r.v.length * 48, 0) + 20, noteH = note.length * 46 + 52, H = M + headH + topH + rowsH + noteH + 72 + M;
  cv.width = W; cv.height = H;
  g.direction = dir; g.textBaseline = 'alphabetic';
  g.fillStyle = C.back; g.fillRect(0, 0, W, H);
  // the ticket, with its navy header and a notch on each side
  g.save(); box(g, M, M, W - 2 * M, H - 2 * M, 48); g.clip();
  g.fillStyle = C.paper; g.fillRect(M, M, W, H);
  const nav = g.createLinearGradient(0, M, 0, M + headH); nav.addColorStop(0, C.navy); nav.addColorStop(1, C.navy2);
  g.fillStyle = nav; g.fillRect(M, M, W, headH);
  // the word "demonstration" across the paper, under the text
  g.save(); g.translate(W / 2, M + headH + topH); g.rotate(-0.42); g.fillStyle = 'rgba(11,27,51,.045)'; g.textAlign = 'center'; font(600, 92);
  for (let y = -900; y <= 900; y += 190) g.fillText(`${d.stamp}   ${d.stamp}   ${d.stamp}`, 0, y);
  g.restore(); g.restore();
  const cutY = M + headH + topH;
  g.fillStyle = C.back; [M, W - M].forEach(x => { g.beginPath(); g.arc(x, cutY, 26, 0, 7); g.fill(); });
  g.strokeStyle = C.line; g.lineWidth = 4; g.setLineDash([14, 14]); g.beginPath(); g.moveTo(M + 52, cutY); g.lineTo(W - M - 52, cutY); g.stroke(); g.setLineDash([]);
  // header
  logo(g, d.rtl ? start - 58 * LOGO_W : start, M + 46, 58);
  g.fillStyle = C.soft; g.textAlign = 'start'; font(400, 32); g.fillText(d.kind, start, M + 156);
  // check, title, amount
  const cx = W / 2, cy = M + headH + 128;
  g.fillStyle = C.okBg; g.beginPath(); g.arc(cx, cy, 84, 0, 7); g.fill();
  g.fillStyle = C.ok; g.beginPath(); g.arc(cx, cy, 64, 0, 7); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 12; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(cx - 28, cy + 2); g.lineTo(cx - 8, cy + 22); g.lineTo(cx + 28, cy - 20); g.stroke();
  g.textAlign = 'center'; g.fillStyle = C.ok; font(600, 48); g.fillText(d.title, cx, cy + 162);
  let size = 104; do { font(600, size); size -= 6; } while (g.measureText(d.amount).width > inner && size > 40);
  g.fillStyle = C.ink; g.fillText(d.amount, cx, cy + 286);
  // rows
  let y = cutY + 44;
  rows.forEach(r => {
    y += 28; font(400, 36); g.fillStyle = C.ink2; g.textAlign = 'start'; g.fillText(r.k, start, y + 20);
    font(600, 36); g.fillStyle = C.ink; g.textAlign = 'end'; r.v.forEach((l, i) => g.fillText(l, end, y + 20 + i * 48));
    y += r.v.length * 48;
  });
  y += 20;
  g.fillStyle = C.warnBg; box(g, M + PAD - 20, y, inner + 40, noteH, 28); g.fill();
  g.fillStyle = C.warn; g.textAlign = 'center'; font(400, 32); note.forEach((l, i) => g.fillText(l, cx, y + 60 + i * 46));
  return new Promise((ok, ko) => cv.toBlob(b => (b ? ok(b) : ko(new Error('receipt'))), 'image/png'));
}
const asFile = (blob, name) => new File([blob], name, { type: 'image/png' });
/* can this device hand a picture to another app (WhatsApp, e-mail…)? */
function canShare() { try { return !!navigator.canShare && navigator.canShare({ files: [asFile(new Blob(['x'], { type: 'image/png' }), 'x.png')] }); } catch (_) { return false; } }
/* 'shared' | 'closed' (the person changed their mind) | 'failed' */
async function share(blob, name, text) {
  try { await navigator.share({ files: [asFile(blob, name)], text }); return 'shared'; } catch (e) { return e && e.name === 'AbortError' ? 'closed' : 'failed'; }
}
function save(blob, name) {
  const a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
return { draw, canShare, share, save };
})();
