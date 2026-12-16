// Recompute the Content-Security-Policy hashes of admin.html after any edit
// to its inline <script> or <style>.  Usage:  node tools/admin-csp.mjs
// (Without this, the browser refuses to run an edited admin page: that is the point.)
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const file = new URL('../admin.html', import.meta.url);
let html = readFileSync(file, 'utf8');
const sha = s => 'sha256-' + createHash('sha256').update(s, 'utf8').digest('base64');

const style = html.match(/<style>([\s\S]*?)<\/style>/);
const script = html.match(/<script>([\s\S]*?)<\/script>/); // the inline one (the library tag has src=)
if (!style || !script) throw new Error('inline <style> or <script> not found');

html = html.replace(/script-src '[^']*'/, `script-src '${sha(script[1])}'`)
           .replace(/style-src '[^']*'/, `style-src '${sha(style[1])}'`);
writeFileSync(file, html);
console.log('script', sha(script[1]));
console.log('style ', sha(style[1]));
