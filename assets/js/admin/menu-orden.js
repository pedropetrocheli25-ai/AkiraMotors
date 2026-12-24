// assets/js/admin/menu-orden.js
// Ordena el menú lateral por el flujo de trabajo: Vender, Comprar, Inventario, Clientes, Dinero, Tienda web y Configuración.
// Solo cambia el orden y los títulos de los grupos; las opciones y sus permisos siguen igual.
(function () {
  'use strict';
  if (window.__aksMenuOrden) return;
  window.__aksMenuOrden = true;

  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); }

  // [grupo, [patrones en el orden en que aparecen]]
  var PLAN = [
    ['Vender', [/^caja/, /cotizaci/, /facturas realizadas/, /cuentas por cobrar/]],
    ['Comprar', [/^compras/, /proveedores/, /gastos/, /precios y reposici/]],
    ['Inventario', [/^productos$/, /producto rapido/, /edicion rapida/, /^catalogo$/, /importar/, /conteo/, /etiquetas/, /bajo stock/, /alertas de inventario/, /dinero parado/]],
    ['Clientes', [/^clientes$/, /precios por cliente/, /seguimiento/]],
    ['Dinero', [/apertura|cierre/, /conciliar/, /reportes/, /tasa bcv/, /tasa usdt/]],
    ['Tienda web', [/marcas/, /carrusel/, /quienes somos/, /pie de pagina/]],
    ['Configuración', [/ajustes/, /control interno/]]
  ];

  // Devuelve [{titulo, items:[...]}, ...] con los elementos del menú ya agrupados
  function plan(items) {
    var used = {}, out = [];
    PLAN.forEach(function (g) {
      var picked = [];
      g[1].forEach(function (re) {
        items.forEach(function (it, i) {
          if (!used[i] && re.test(norm(it.textContent))) { used[i] = 1; picked.push(it); }
        });
      });
      if (picked.length) out.push({ titulo: g[0], items: picked });
    });
    var rest = items.filter(function (it, i) { return !used[i]; });
    if (rest.length) out.push({ titulo: 'Otros', items: rest });
    return out;
  }
  window.aksMenuPlan = plan; // para pruebas

  function reorder() {
    var menu = document.querySelector('.admin-menu');
    if (!menu) return;
    var kids = Array.prototype.slice.call(menu.children);
    var items = kids.filter(function (k) { return k.classList.contains('admin-menu-item'); });
    var dash = items.filter(function (k) { return norm(k.textContent) === 'dashboard'; })[0];
    var logout = items.filter(function (k) { return /logoutAdmin/.test(k.getAttribute('onclick') || '') || norm(k.textContent) === 'salir'; })[0];
    var oldHeads = kids.filter(function (k) { return k.classList.contains('admin-menu-group') && !k.hasAttribute('data-nuevo'); });
    var mid = items.filter(function (k) { return k !== dash && k !== logout; });
    if (!mid.length) return;

    // Quita los grupos nuevos de una pasada anterior y los vuelve a armar
    kids.forEach(function (k) { if (k.hasAttribute('data-nuevo')) k.remove(); });
    var frag = document.createDocumentFragment();
    if (dash) frag.appendChild(dash);
    plan(mid).forEach(function (g) {
      var h = document.createElement('div');
      h.className = 'admin-menu-group';
      h.setAttribute('data-nuevo', '1');
      h.textContent = g.titulo;
      frag.appendChild(h);
      g.items.forEach(function (it) { frag.appendChild(it); });
    });
    // Los grupos viejos quedan ocultos al final: el sistema los usa para ubicar las opciones nuevas
    oldHeads.forEach(function (h) { h.style.display = 'none'; frag.appendChild(h); });
    if (logout) frag.appendChild(logout);
    menu.appendChild(frag);
    hideEmptyGroups(menu);
  }

  // Un grupo sin opciones visibles (por ejemplo, para el cajero) se esconde
  function hideEmptyGroups(menu) {
    var heads = menu.querySelectorAll('.admin-menu-group[data-nuevo]');
    Array.prototype.forEach.call(heads, function (h) {
      var any = false, n = h.nextElementSibling;
      while (n && !n.classList.contains('admin-menu-group')) {
        if (n.classList.contains('admin-menu-item') && n.style.display !== 'none') any = true;
        n = n.nextElementSibling;
      }
      h.style.display = any ? '' : 'none';
    });
  }

  function run() { try { reorder(); } catch (e) { console.warn('Menú:', e && e.message); } }
  // Se repite porque otras partes del panel agregan opciones y aplican permisos un poco después
  [0, 1200, 3500].forEach(function (ms) { setTimeout(run, ms); });
})();
