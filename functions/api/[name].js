// Cloudflare Pages: usa las mismas funciones de /api que usa Vercel.
import { Readable } from 'node:stream';
import bcv from '../../api/bcv.js';
import img from '../../api/img.js';
import p from '../../api/p.js';
import robots from '../../api/robots.js';
import sitemap from '../../api/sitemap.js';
import subirFoto from '../../api/subir-foto.js';

const rutas = { bcv, img, p, robots, sitemap, 'subir-foto': subirFoto };

export async function onRequest({ request, env }) {
  for (const k in env) if (typeof env[k] === 'string') process.env[k] = env[k];
  const url = new URL(request.url);
  const path = url.pathname;
  const name = path === '/sitemap.xml' ? 'sitemap' : path === '/robots.txt' ? 'robots'
    : path.startsWith('/p/') ? 'p' : path.slice('/api/'.length);
  if (!Object.hasOwn(rutas, name)) return new Response('No encontrado', { status: 404 });

  const body = Buffer.from(await request.arrayBuffer());
  const req = Readable.from(body.length ? [body] : []);
  req.method = request.method;
  req.headers = { host: url.host, ...Object.fromEntries(request.headers) };
  req.query = Object.fromEntries(url.searchParams);
  if (path.startsWith('/p/')) req.query.id = path.slice(3);

  const headers = new Headers({ 'X-Content-Type-Options': 'nosniff' });
  let status = 200, out = null;
  const res = {
    setHeader(k, v) { headers.set(k, v); return res; },
    status(n) { status = n; return res; },
    send(x) { if (x && typeof x === 'object' && !Buffer.isBuffer(x)) return res.json(x); out = x ?? null; return res; },
    json(x) { headers.set('Content-Type', 'application/json; charset=utf-8'); out = JSON.stringify(x); return res; },
    end(x) { if (x !== undefined) out = x; return res; },
    redirect(a, b) { status = b ? a : 307; headers.set('Location', b || a); return res; }
  };
  await rutas[name](req, res);
  return new Response(out, { status, headers });
}
