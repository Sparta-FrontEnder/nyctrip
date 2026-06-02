const http = require('http');
const fs   = require('fs');
const path = require('path');
const os   = require('os');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css' : 'text/css; charset=utf-8',
  '.js'  : 'application/javascript; charset=utf-8',
  '.png' : 'image/png',
  '.jpg' : 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg' : 'image/svg+xml',
  '.ico' : 'image/x-icon',
  '.json': 'application/json',
};

const server = http.createServer((req, res) => {
  // Default to index.html
  const urlPath = req.url.split('?')[0];
  let filePath = path.join(ROOT, urlPath === '/' ? 'index.html' : urlPath);

  // Prevent directory traversal
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403);
    return res.end('403 Forbidden');
  }

  // If directory requested, serve index.html inside it
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500);
      return res.end(err.code === 'ENOENT' ? '404 Not Found' : '500 Server Error');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
});

function getLocalIPs() {
  const result = [];
  for (const ifaces of Object.values(os.networkInterfaces())) {
    for (const iface of ifaces) {
      if (iface.family === 'IPv4' && !iface.internal) result.push(iface.address);
    }
  }
  return result;
}

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLocalIPs();
  const lines = [
    '',
    '  纽约三日行程 — 本地服务已启动',
    '',
    `  本机访问      http://localhost:${PORT}`,
    ...ips.map(ip => `  局域网访问    http://${ip}:${PORT}`),
    '',
    '  同一 WiFi 下的手机/平板输入上方局域网地址即可预览',
    '  按 Ctrl+C 停止服务器',
    '',
  ];
  const width = Math.max(...lines.map(l => l.length)) + 2;
  const bar = '─'.repeat(width);
  console.log('\n┌' + bar + '┐');
  lines.forEach(l => console.log('│' + l.padEnd(width) + '│'));
  console.log('└' + bar + '┘\n');
});
