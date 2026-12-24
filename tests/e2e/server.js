// Static file server for the browser tests: serves the repository like GitHub Pages does.
const fs = require('fs');
const path = require('path');
const http = require('http');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.json': 'application/json', '.css': 'text/css; charset=utf-8',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4', '.vtt': 'text/vtt; charset=utf-8',
};

function startServer(root, port) {
  const base = path.resolve(root);
  const server = http.createServer((req, res) => {
    let p = path.join(base, decodeURIComponent(req.url.split('?')[0]));
    if (p.startsWith(base) && fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html'); // a folder URL serves its index.html
    if (!p.startsWith(base) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(res);
  });
  server.listen(port);
  return server;
}

module.exports = { startServer };
