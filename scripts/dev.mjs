// Local dev server: serves public/ and routes /api/<name> to the TypeScript handlers.
// Run with: npm run dev   (uses an in-memory database unless DATABASE_URL is set)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

import { pathToFileURL } from 'node:url';


try { const { config } = await import('dotenv'); config(); } catch {}
if (!process.env.FAMILY_PASSWORD) { process.env.FAMILY_PASSWORD = 'family'; console.log('[dev] FAMILY_PASSWORD not set, using "family"'); }

const root = resolve('.');
const pub = join(root, 'public');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const handlers = new Map();

async function handler(name) {
  if (!handlers.has(name)) {
    const file = join(root, 'api', name + '.ts');
    if (!existsSync(file)) return null;
    handlers.set(name, (await import(pathToFileURL(file).href)).default);
  }
  return handlers.get(name);
}

function wrapRes(res) {
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); return res; };
  res.send = (s) => { res.end(s); return res; };
  return res;
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) {
    const h = await handler(url.pathname.slice(5).replace(/[^a-z0-9_-]/gi, ''));
    if (!h) { res.statusCode = 404; return res.end('no such api'); }
    let raw = ''; for await (const c of req) raw += c;
    req.query = Object.fromEntries(url.searchParams);
    req.body = raw ? (() => { try { return JSON.parse(raw); } catch { return raw; } })() : undefined;
    return h(req, wrapRes(res));
  }
  let p = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = join(pub, p);
  if (!file.startsWith(pub) || !existsSync(file)) { res.statusCode = 404; return res.end('not found'); }
  res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
  res.end(await readFile(file));
}).listen(process.env.PORT || 3000, () => console.log('[dev] http://localhost:' + (process.env.PORT || 3000)));
