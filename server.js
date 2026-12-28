import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ROOT } from './lib/config.js';
import { handle } from './lib/api.js';

const PUBLIC = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const PORT = Number(process.env.PORT ?? 4173), HOST = process.env.HOST ?? '127.0.0.1';

http.createServer(async (req, res) => {
  req.url = req.url.replace(/^\/t\/(\d+)$/, '/api/t?pin=$1'); // vercel.json 의 rewrites 와 같다
  if (req.url.startsWith('/api/')) return handle(req, res);
  try {
    let name = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (name === '/') name = '/index.html';
    if (!path.extname(name)) name += '.html';
    const file = path.join(PUBLIC, name);
    if (!file.startsWith(PUBLIC + path.sep)) throw new Error('outside');
    const data = await fs.readFile(file);
    res.writeHead(200, { 'content-type': `${TYPES[path.extname(file)] ?? 'application/octet-stream'}; charset=utf-8`, 'cache-control': 'no-cache' }).end(data);
  } catch { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('페이지가 없어요.'); }
}).listen(PORT, HOST, () => {
  console.log(`축제 앱: http://localhost:${PORT}  (부스 담당 /staff, 관리자 /admin)`);
  if (HOST === '0.0.0.0') for (const n of Object.values(os.networkInterfaces()).flat()) if (n.family === 'IPv4' && !n.internal) console.log(`같은 와이파이의 휴대폰: http://${n.address}:${PORT}`);
});
