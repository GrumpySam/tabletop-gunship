// Static server for local play. Binds to this computer only.
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url))), port = Number(process.env.PORT ?? 8080);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };
http.createServer(async (q, r) => {
  try {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.resolve(root, '.' + p);
    if (!f.startsWith(root + path.sep) || path.relative(root, f).split(path.sep).some((s) => s.startsWith('.'))) throw 0;
    const body = await readFile(f);
    r.writeHead(200, { 'content-type': (types[path.extname(f)] ?? 'application/octet-stream') + '; charset=utf-8', 'cache-control': 'no-store' }); r.end(body);
  } catch { r.writeHead(404); r.end('Not found'); }
}).listen(port, '127.0.0.1', () => console.log(`Tabletop Gunship: http://localhost:${port}`));
