// Cloudflare Workers: las rutas dinámicas van a las funciones; el resto son archivos estáticos.
import { onRequest } from './functions/api/[name].js';

export default {
  fetch(request, env) {
    const p = new URL(request.url).pathname;
    const dinamica = p.startsWith('/api/') || p.startsWith('/p/') || p === '/sitemap.xml' || p === '/robots.txt';
    return dinamica ? onRequest({ request, env }) : env.ASSETS.fetch(request);
  }
};
