// Cloudflare Workers: las rutas dinámicas van a las funciones; el resto son archivos estáticos.
import { onRequest } from './functions/api/[name].js';

// Añade las promociones a la tienda sin modificar index.html. Si no encuentra un punto, lo deja igual.
function conPromos(html) {
  const antes = (ancla, codigo) => { html = html.replace(ancla, () => codigo + ancla); };
  antes('</head>', '<script src="/assets/js/tienda/enlaces-seguros.js"></script>\n');
  antes('</head>', '<script src="/assets/js/tienda/promos-tienda.js"></script>\n');
  antes('products.push(obj);', 'if (window.akPromo) window.akPromo(obj, flashDoc);\n');
  antes("priceHtml += '<span class=\"product-price-bs\">Bs. ' +",
    "if (p._promoFin) priceHtml += '<span class=\"product-save\">Oferta hasta el ' + p._promoFin + '</span>';\n");
  antes("priceBox += '<div class=\"detail-price-old\">Antes: $' +",
    "if (product._promoFin) priceBox += '<div class=\"detail-price-bs\">Oferta hasta el ' + product._promoFin + '</div>';\n");
  // El carrito guardado toma el precio de hoy (así una promoción vencida no se queda)
  antes('updateWhatsAppLinks();', 'cart.forEach(function(i){var p=products.find(function(x){return x.id===i.id;});' +
    'if(p){var f=formatPrices(p.price,p.discount);i.price=f.finalPrice;i.priceBs=f.priceBs;}});saveCart();updateCartUI();\n');
  return html;
}

export default {
  async fetch(request, env) {
    const p = new URL(request.url).pathname;
    if (p.startsWith('/api/') || p.startsWith('/p/') || p === '/sitemap.xml' || p === '/robots.txt') {
      return onRequest({ request, env });
    }
    if (p !== '/' || request.method !== 'GET') return env.ASSETS.fetch(request);
    const limpia = new Request(request);
    limpia.headers.delete('If-None-Match');
    limpia.headers.delete('If-Modified-Since');
    const res = await env.ASSETS.fetch(limpia);
    if (res.status !== 200) return res;
    const out = new Response(conPromos(await res.text()), res);
    out.headers.delete('ETag');
    out.headers.delete('Content-Length');
    return out;
  }
};
