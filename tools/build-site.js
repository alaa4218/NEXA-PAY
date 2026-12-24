// Writes the website in projet/ from its sources in tools/site/ (words in content.js, page in page.js, look in site.css).
// Usage: node tools/build-site.js
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const content = require('./site/content'), { render } = require('./site/page');

function build() {
  const read = f => fs.readFileSync(path.join(__dirname, 'site', f), 'utf8'), css = read('site.css'), js = read('site.js');
  const stamp = crypto.createHash('sha256').update(css + js).digest('hex').slice(0, 8), out = { 'site.css': css, 'site.js': js }; // a new stamp makes browsers fetch the new files
  for (const t of Object.values(content.LANGS)) out[(t.dirName ? t.dirName + '/' : '') + 'index.html'] = render(t, content, stamp);
  return out;
}
module.exports = { build };

if (require.main === module) {
  const dir = path.join(__dirname, '..', 'projet');
  for (const [f, body] of Object.entries(build())) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), body); console.log('projet/' + f, (Buffer.byteLength(body) / 1024).toFixed(1) + ' KB'); }
}
