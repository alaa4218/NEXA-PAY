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
/* the "Facettes" mark, on a 48-unit grid */
function mark(g, x, y, s) {
  const k = s / 48, p = (d, fill) => { g.fillStyle = fill; g.beginPath(); d.forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](x + a * k, y + b * k)); g.closePath(); g.fill(); };
  const bg = g.createLinearGradient(x, y, x + s, y + s); bg.addColorStop(0, '#2B66EA'); bg.addColorStop(1, '#0A1838');
  g.fillStyle = bg; box(g, x, y, s, s, 13 * k); g.fill();
  p([[12.5, 12], [19.5, 12], [19.5, 36], [12.5, 36]], '#6FD3FF'); p([[28.5, 12], [35.5, 12], [35.5, 36], [28.5, 36]], '#2B5FE8');
  p([[12.5, 12], [19.5, 12], [35.5, 36], [28.5, 36]], '#FFFFFF'); p([[28.5, 36], [35.5, 25.5], [35.5, 36]], '#1546C8');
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
  mark(g, d.rtl ? start - 88 : start, M + 56, 88);
  g.fillStyle = '#fff'; g.textAlign = 'start'; font(600, 46); g.fillText('NexaPay', d.rtl ? start - 112 : start + 112, M + 98);
  g.fillStyle = C.soft; font(400, 32); g.fillText(d.kind, d.rtl ? start - 112 : start + 112, M + 142);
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
