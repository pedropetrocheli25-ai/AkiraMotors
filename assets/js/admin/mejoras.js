// assets/js/admin/mejoras.js
// Mejoras de manejo del panel: avisos que no bloquean, Ctrl+K, resumen útil en el Dashboard,
// duplicar producto, avisos en el formulario de producto y menú fijo en pantallas grandes.
(function () {
  'use strict';
  if (window.__aksMejoras) return;
  window.__aksMejoras = true;

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; }

  // ---------- Avisos que no bloquean (reemplazan alert) ----------
  var ERR = /no se pudo|error|inv[aá]lid|falta|debes|elige|escribe|no existe|no tiene|insuficiente|permiso|ya existe|ya fue|ya se|m[aá]ximo|incorrect|permite/i;
  var OKR = /guardad|importad|actualizad|agregad|copiad|registrad|aplicad|duplicad|listo/i;

  function toast(msg, kind) {
    msg = String(msg == null ? '' : msg);
    if (!document.body) return;
    var box = $('aksToasts');
    if (!box) {
      box = document.createElement('div');
      box.id = 'aksToasts';
      box.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:100050;' +
        'width:min(92vw,520px);display:flex;flex-direction:column;gap:8px;pointer-events:none';
      document.body.appendChild(box);
    }
    var k = kind || (ERR.test(msg) ? 'error' : (OKR.test(msg) ? 'ok' : 'info'));
    var t = document.createElement('div');
    t.setAttribute('role', k === 'error' ? 'alert' : 'status');
    t.style.cssText = 'pointer-events:auto;white-space:pre-line;font:14px/1.4 Arial,sans-serif;color:#fff;padding:.7rem .9rem;' +
      'border-radius:10px;box-shadow:0 4px 16px rgba(0,0,0,.35);cursor:pointer;background:' +
      (k === 'error' ? '#b02a37' : (k === 'ok' ? '#198754' : '#222'));
    t.textContent = msg;
    t.title = 'Toca para cerrar';
    t.onclick = function () { t.remove(); };
    box.appendChild(t);
    while (box.children.length > 4) box.removeChild(box.firstChild);
    setTimeout(function () { if (t.parentNode) t.remove(); }, Math.min(14000, 3500 + msg.length * 45));
  }
  window.aksToast = toast;
  window.alert = function (m) { toast(m); };

  // ---------- Ir a una opción del menú por su nombre ----------
  function go(label, exact) {
    var items = document.querySelectorAll('.admin-menu-item');
    for (var i = 0; i < items.length; i++) {
      var t = items[i].textContent.trim().toLowerCase();
      if (exact ? t === label : t.indexOf(label) !== -1) { items[i].click(); return true; }
    }
    return false;
  }

  // ---------- Ctrl/Cmd + K: ir al buscador ----------
  function focusSearch() {
    var sec = document.querySelector('.admin-section.active');
    var el = sec ? sec.querySelector('#aksK-search, #aksC-search, #adminProductSearch, .aks-search') : null;
    if (el && el.offsetParent) { el.focus(); if (el.select) el.select(); return; }
    go('productos', true);
    setTimeout(function () { var s = $('adminProductSearch'); if (s) s.focus(); }, 200);
  }
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') { e.preventDefault(); focusSearch(); }
  });

  // ---------- Estilos ----------
  var st = document.createElement('style');
  st.textContent =
    // Menú siempre visible en pantallas grandes
    '@media (min-width:1100px){' +
    '.admin-sidebar{position:sticky!important;top:0;transform:none!important;box-shadow:none!important;width:260px!important;max-width:none!important;flex-shrink:0}' +
    '#menuBtn,#menuOverlay{display:none!important}' +
    '.admin-content{padding-top:2rem!important}}' +
    '#aksAtencion .aks-kpi{cursor:default}' +
    '#aksAtencion .aks-kpi.warn .v{color:#b45309}#aksAtencion .aks-kpi.bad .v{color:#b02a37}#aksAtencion .aks-kpi.good .v{color:#198754}' +
    '.aks-chip{display:inline-block;padding:.2rem .6rem;border-radius:12px;color:#fff;font-size:.74rem;font-weight:700}';
  document.head.appendChild(st);

  // ---------- Dashboard: resumen útil ----------
  var busy = false;
  async function renderAttention() {
    var AKS = window.AKS, dash = $('section-dashboard');
    if (!AKS || !dash || busy) return;
    busy = true;
    try {
      ['statOrdersPending', 'statCustomers'].forEach(function (id) { // restos de la tienda anterior
        var el = $(id), card = el && el.closest ? el.closest('.stat-card') : null;
        if (card) card.style.display = 'none';
      });
      var host = $('aksAtencion');
      if (!host) {
        host = document.createElement('div');
        host.id = 'aksAtencion';
        host.className = 'admin-card';
        var grid = dash.querySelector('.stats-grid');
        if (grid && grid.parentNode) grid.parentNode.insertBefore(host, grid.nextSibling); else dash.appendChild(host);
        host.addEventListener('click', function (e) {
          var b = e.target.closest ? e.target.closest('[data-go]') : null;
          if (!b) return;
          var w = b.getAttribute('data-go');
          if (w === 'scan') { if (window.aksScan) window.aksScan.open({ title: 'Consulta rápida de producto', onCode: function (c) { window.aksScan.quick(c); return ''; } }); }
          else if (w === 'nuevo') { if (typeof window.showSection === 'function') window.showSection('products'); if (typeof window.openAddProductModal === 'function') window.openAddProductModal(); }
          else go(w);
        });
      }
      await AKS.loadProducts(false);
      var list = AKS.products || [], owner = AKS.role !== 'cajero';
      var out = 0, low = 0, nophoto = 0, noprice = 0;
      list.forEach(function (p) {
        if (p.stock <= 0) out++; else if (p.stock <= p.minStock) low++;
        if (!p.thumb) nophoto++;
        if (!(p.price > 0)) noprice++;
      });
      var nocost = null, rates = '';
      if (owner) {
        try {
          var cs = await AKS.db().collection('productCosts').get(), has = {};
          cs.forEach(function (d) { if ((Number(d.data().costPrice) || 0) > 0) has[d.id] = 1; });
          nocost = list.filter(function (p) { return !has[p.id]; }).length;
        } catch (e) { nocost = null; }
        try {
          var b = await AKS.db().collection('settings').doc('bcvRate').get();
          var u = await AKS.db().collection('settings').doc('usdtRate').get();
          var bv = b.exists ? Number(b.data().value) || 0 : 0, uv = u.exists ? Number(u.data().value) || 0 : 0;
          var upd = b.exists && b.data().updatedAt ? AKS.fmtDateTime(b.data().updatedAt) : '';
          rates = '<div class="aks-kpi ' + (bv ? 'good' : 'bad') + '"><div class="v">' + (bv ? bv.toFixed(2) : '—') + '</div><div class="l">Tasa BCV</div><div class="s">' + esc(upd) + '</div></div>' +
            '<div class="aks-kpi ' + (uv ? 'good' : 'warn') + '"><div class="v">' + (uv ? uv.toFixed(2) : '—') + '</div><div class="l">Tasa USDT</div><div class="s">' + (uv ? '' : 'sin configurar') + '</div></div>';
        } catch (e) { rates = ''; }
      }
      function kpi(v, l, cls, s) { return '<div class="aks-kpi ' + cls + '"><div class="v">' + v + '</div><div class="l">' + l + '</div>' + (s ? '<div class="s">' + s + '</div>' : '') + '</div>'; }
      var html = '<h3>Resumen y atención</h3><div class="aks-kpis">' + rates +
        kpi(out, 'Agotados', out ? 'bad' : 'good') +
        kpi(low, 'Con stock bajo', low ? 'warn' : 'good') +
        kpi(nophoto, 'Sin foto', nophoto ? 'warn' : 'good') +
        kpi(noprice, 'Sin precio', noprice ? 'bad' : 'good') +
        (nocost !== null ? kpi(nocost, 'Sin costo', nocost ? 'warn' : 'good') : '') + '</div>' +
        '<div class="aks-inline"><button class="btn btn-primary" data-go="caja">Nueva venta</button>' +
        (owner ? '<button class="btn btn-secondary" data-go="compras">Factura de compra</button>' : '') +
        '<button class="btn btn-secondary" data-go="nuevo">Nuevo producto</button>' +
        (owner ? '<button class="btn btn-secondary" data-go="tasa">Tasa BCV</button>' : '') +
        '<button class="btn btn-secondary" data-go="scan">Escanear producto</button></div>';
      host.innerHTML = html;
    } catch (e) {
      console.warn('Dashboard:', e && e.message);
    } finally { busy = false; }
  }
  document.addEventListener('click', function (e) {
    var it = e.target.closest ? e.target.closest('.admin-menu-item') : null;
    if (it && it.textContent.trim().toLowerCase() === 'dashboard') setTimeout(renderAttention, 250);
  });

  // ---------- Formulario de producto: avisos y duplicar ----------
  function hints() {
    var h = $('aksProdHints');
    if (!h) return;
    var cost = num(($('productCostPrice') || {}).value), price = num(($('productPrice') || {}).value), margin = num(($('productMargin') || {}).value);
    var out = [];
    var imgs = typeof currentProductImages !== 'undefined' ? currentProductImages : null;
    var thumb = typeof currentProductThumb !== 'undefined' ? currentProductThumb : '';
    if (imgs && !imgs.length && !thumb) out.push(['Sin foto', '#b45309']);
    if (!(cost > 0)) out.push(['Costo en $0', '#b45309']);
    else if (!(margin > 0)) out.push(['Margen 0%', '#b45309']);
    if (!(price > 0)) out.push(['Sin precio', '#b02a37']);
    else if (cost > 0 && price < cost) out.push(['Precio menor al costo', '#b02a37']);
    h.innerHTML = out.map(function (x) { return '<span class="aks-chip" style="background:' + x[1] + '">' + esc(x[0]) + '</span>'; }).join('');
  }

  function duplicateProduct() {
    var id = $('editProductId');
    if (!id || !id.value) return;
    id.value = '';
    $('productCode').value = '';
    var n = $('productName');
    n.value = n.value.replace(/\s*\(copia\)\s*$/i, '') + ' (copia)';
    if ($('productStock')) $('productStock').value = '';
    var t = $('productModalTitle'); if (t) t.textContent = 'Agregar Producto (copia)';
    try { currentProductImages = []; currentProductImagesBig = []; currentProductThumb = ''; } catch (e) { /* ignorar */ }
    var ic = $('productImagesContainer'); if (ic) ic.innerHTML = '';
    try { lockCost(false); } catch (e) { /* ignorar */ }
    try { fillPackOptions(null, null, null); } catch (e) { /* ignorar */ }
    var d = $('aksProdDup'); if (d) d.style.display = 'none';
    hints();
    toast('Producto duplicado: escribe el código nuevo y revisa los datos. Todavía no se ha guardado.', 'ok');
    $('productCode').focus();
  }

  function setupProductForm() {
    var modal = $('productModal'), form = modal ? modal.querySelector('form') : null;
    if (!form || $('aksProdHints')) return;
    var h = document.createElement('div');
    h.id = 'aksProdHints';
    h.style.cssText = 'display:flex;flex-wrap:wrap;gap:.4rem;margin:.4rem 0';
    form.insertBefore(h, form.firstChild);
    var sub = form.querySelector('button[type="submit"]');
    if (sub && sub.parentNode) {
      var d = document.createElement('button');
      d.type = 'button'; d.id = 'aksProdDup';
      d.className = 'btn btn-secondary btn-block';
      d.style.cssText = 'display:none;margin-bottom:.5rem';
      d.textContent = 'Duplicar producto (crear uno parecido)';
      d.addEventListener('click', duplicateProduct);
      sub.parentNode.insertBefore(d, sub);
    }
    new MutationObserver(function () {
      if (!modal.classList.contains('active')) return;
      var eid = $('editProductId'), dd = $('aksProdDup');
      if (dd) dd.style.display = eid && eid.value ? '' : 'none';
      hints();
    }).observe(modal, { attributes: true, attributeFilter: ['class'] });
    ['productCostPrice', 'productMargin', 'productPrice'].forEach(function (x) {
      var el = $(x); if (el) el.addEventListener('input', hints);
    });
    var ic = $('productImagesContainer');
    if (ic) new MutationObserver(hints).observe(ic, { childList: true, subtree: true });
  }

  // ---------- Módulos extra del panel (menu-orden.js va al final para ordenar todo lo demás) ----------
  ['inventario-rapido.js', 'facturas-fotos.js', 'vehiculo-tipo.js', 'proveedores.js', 'inventario-parado.js', 'precios-cliente.js', 'promos.js', 'vehiculos-clientes.js', 'reclamos.js', 'ubicacion.js', 'menu-orden.js'].forEach(function (f) {
    var sc = document.createElement('script');
    sc.src = 'assets/js/admin/' + f + '?v=1';
    sc.async = false;
    sc.onerror = function () { console.warn('No se pudo cargar ' + f); };
    document.body.appendChild(sc);
  });

  function init() {
    setupProductForm();
    setTimeout(renderAttention, 3000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
