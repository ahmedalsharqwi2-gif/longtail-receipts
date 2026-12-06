// Local server: same routes as the hosted Worker plus static files from public/.
// Loads .env from the repo root (Node 20.12+); missing file is fine - the agent
// then runs keyless where possible and replay fixtures always work.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { handleApi } from './routes.js';

try { process.loadEnvFile(); } catch { /* no .env: keyless/replay mode */ }

const PORT = Number(process.env.PORT || 8787);
const PUB = path.resolve(process.cwd(), 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks);
      const request = new Request(`http://localhost:${PORT}${req.url}`, {
        method: req.method,
        headers: { 'content-type': req.headers['content-type'] || 'application/json' },
        body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
      });
      const response = await handleApi(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    let file = path.join(PUB, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
    if (!file.startsWith(PUB)) { res.writeHead(403); res.end(); return; }
    const data = await fs.readFile(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
  }
});

server.listen(PORT, () => console.log(`Receipts listening on http://localhost:${PORT}`));
