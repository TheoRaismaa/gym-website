// Local stand-in for GitHub Pages plus Supabase's gateway: static files, /auth/v1 and /rest/v1.
import { createServer, request } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const routes = { '/auth/v1': ['gym-auth', 9999], '/rest/v1': ['gym-rest', 3000] };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization, apikey, content-type, prefer, x-client-info, x-supabase-api-version, accept-profile, content-profile', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'access-control-expose-headers': '*' };

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  const prefix = Object.keys(routes).find((p) => path.startsWith(p));
  if (prefix) {
    if (req.method === 'OPTIONS') return res.writeHead(204, cors).end();
    const [host, port] = routes[prefix];
    const headers = { ...req.headers, host };
    if (!headers.authorization && headers.apikey) headers.authorization = `Bearer ${headers.apikey}`;
    const upstream = request({ host, port, method: req.method, path: req.url.slice(prefix.length) || '/', headers }, (r) => {
      res.writeHead(r.statusCode, { ...r.headers, ...cors });
      r.pipe(res);
    });
    upstream.on('error', () => res.writeHead(502, cors).end());
    return req.pipe(upstream);
  }
  const file = normalize(path === '/' ? '/index.html' : path);
  try {
    const body = await readFile(join('/dist', file));
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' }).end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(4173, () => console.log('ready'));
