// Local testing only: serves the static site and /api/game on http://localhost:3000
const http = require('http'), fs = require('fs'), path = require('path');
const handler = require('./verify-guess');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml' };
http.createServer((req, res) => {
  if (req.url.startsWith('/api/game')) {
    let data = ''; req.on('data', d => data += d); req.on('end', () => { req.body = data; handler(req, res); }); return;
  }
  let p = req.url.split('?')[0]; if (p === '/') p = '/index.html';
  if (p.startsWith('/backend') || p.startsWith('/api') || p.includes('..')) { res.statusCode = 404; return res.end(); }
  fs.readFile(path.join(root, p), (e, buf) => {
    if (e) { res.statusCode = 404; return res.end('Not found'); }
    res.setHeader('Content-Type', types[path.extname(p)] || 'application/octet-stream'); res.end(buf);
  });
}).listen(3000, () => console.log('http://localhost:3000'));
