// assets/js/admin/inventario-parado.js
// "Dinero parado": productos con existencia que no se han vendido en los últimos días,
// y ganancia por categoría. Se calcula con las ventas del período (según el costo anotado).
(function () {
  'use strict';
  var AKS = window.AKS;
  if (!AKS || window.__aksParado) return;
  window.__aksParado = true;

  function $(id) { return document.getElementById(id); }
  function esc(s) { return AKS.esc(s); }
  function say(m, k) { if (typeof window.aksToast === 'function') window.aksToast(m, k); else alert(m); }

  function html() {
    return '<h2 class="section-title">Dinero parado</h2>' +
      '<div class="alert-info">Ves qué productos están guardados sin venderse (dinero detenido en estantes) y cuánto ganas por categoría. ' +
      'Sirve para decidir qué rebajar, qué no volver a comprar y dónde está tu mejor negocio. La ganancia usa el costo anotado de cada producto.</div>' +
      '<div class="admin-card"><div class="aks-inline"><div class="form-group"><label>Período</label>' +
      '<select id="dpDays"><option value="30">Últimos 30 días</option><option value="60">Últimos 60 días</option>' +
      '<option value="90" selected>Últimos 90 días</option><option value="180">Últimos 180 días</option></select></div>' +
      '<button type="button" class="btn btn-primary" id="dpGo">Calcular</button></div>' +
      '<div class="aks-muted" id="dpMsg" style="margin-top:.5rem"></div></div>' +
      '<div id="dpOut"></div>';
  }

  function dateKeyBack(days) { return AKS.dateKey(new Date(Date.now() - days * 86400000)); }

  async function run() {
    if (AKS.role === 'cajero') { $('dpOut').innerHTML = '<div class="admin-card aks-bad">Solo el dueño puede ver este reporte.</div>'; return; }
    var days = parseInt($('dpDays').value, 10) || 90, msg = $('dpMsg');
    msg.textContent = 'Calculando...';
    $('dpGo').disabled = true;
    try {
      await AKS.loadProducts(true);
      var db = AKS.db(), costs = {};
      var cs = await db.collection('productCosts').get();
      cs.forEach(function (d) { costs[d.id] = Number(d.data().costPrice) || 0; });
      var d1 = dateKeyBack(days), d2 = AKS.dateKey();
      var ss = await db.collection('sales').where('dateKey', '>=', d1).where('dateKey', '<=', d2).get();
      var sold = {}, cat = {}, byId = {}, nSales = 0;
      (AKS.products || []).forEach(function (p) { byId[p.id] = p; });
      ss.forEach(function (d) {
        var s = d.data();
        if (s.status && s.status !== 'completed') return;
        nSales++;
        var k = Number(s.subtotal) > 0 && Number(s.totalUsd) > 0 ? Math.min(1, Number(s.totalUsd) / Number(s.subtotal)) : 1;
        (s.items || []).forEach(function (it) {
          var qty = Number(it.qty) || 0, rev = (Number(it.lineTotal) || 0) * k, cost = (Number(it.unitCost) || 0) * qty;
          if (it.productId) sold[it.productId] = (sold[it.productId] || 0) + qty;
          var p = byId[it.productId], c = (p && p.category) || 'Sin categoría';
          var o = cat[c] || (cat[c] = { rev: 0, cost: 0, qty: 0 });
          o.rev += rev; o.cost += cost; o.qty += qty;
        });
      });
      var dead = (AKS.products || []).filter(function (p) { return p.stock > 0 && !sold[p.id]; }).map(function (p) {
        var c = costs[p.id] || 0;
        return { p: p, cost: c, value: c * p.stock };
      }).sort(function (a, b) { return b.value - a.value; });
      var totalValue = dead.reduce(function (s, x) { return s + x.value; }, 0);
      var noCost = dead.filter(function (x) { return !(x.cost > 0); }).length;
      var cats = Object.keys(cat).map(function (c) { return { c: c, o: cat[c], g: cat[c].rev - cat[c].cost }; }).sort(function (a, b) { return b.g - a.g; });

      var h = '<div class="aks-kpis">' +
        '<div class="aks-kpi bad"><div class="v">' + AKS.usd(totalValue) + '</div><div class="l">Dinero parado</div><div class="s">' + dead.length + ' producto(s) sin venderse' + (noCost ? ' · ' + noCost + ' sin costo' : '') + '</div></div>' +
        '<div class="aks-kpi"><div class="v">' + nSales + '</div><div class="l">Ventas del período</div><div class="s">desde ' + esc(AKS.fmtDate(d1)) + '</div></div></div>';
      h += '<div class="admin-card"><h3>Ganancia por categoría</h3>' + (cats.length ? '<div class="aks-wrap"><table class="aks-table"><thead><tr><th>Categoría</th><th>Ventas</th><th>Ganancia</th><th>Margen</th><th>Unidades</th></tr></thead><tbody>' +
        cats.map(function (x) {
          var m = x.o.rev > 0 ? x.g / x.o.rev * 100 : 0;
          return '<tr><td><strong>' + esc(x.c) + '</strong></td><td>' + AKS.usd(x.o.rev) + '</td><td class="' + (x.g <= 0 ? 'aks-bad' : 'aks-ok') + '">' + AKS.usd(x.g) + '</td><td>' + m.toFixed(0) + '%</td><td>' + AKS.q(x.o.qty) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="aks-muted">No hay ventas en este período.</div>') + '</div>';
      h += '<div class="admin-card"><h3>Productos sin venderse en ' + days + ' días</h3>' + (dead.length ? '<div class="aks-wrap"><table class="aks-table"><thead><tr><th>Producto</th><th>Stock</th><th>Costo</th><th>Dinero parado</th></tr></thead><tbody>' +
        dead.slice(0, 100).map(function (x) {
          return '<tr><td><strong>' + esc(x.p.name) + '</strong><br><span class="aks-muted">' + esc(x.p.code) + (x.p.category ? ' · ' + esc(x.p.category) : '') + '</span></td><td>' + x.p.stock + '</td><td>' +
            (x.cost > 0 ? AKS.usd(x.cost) : '<span class="aks-muted">sin costo</span>') + '</td><td>' + (x.value > 0 ? AKS.usd(x.value) : '-') + '</td></tr>';
        }).join('') + '</tbody></table></div>' + (dead.length > 100 ? '<div class="aks-muted">Se muestran los 100 con más dinero parado.</div>' : '') : '<div class="aks-muted">Todo lo que tienes en existencia se ha vendido en este período.</div>') + '</div>';
      $('dpOut').innerHTML = h;
      msg.textContent = '';
    } catch (e) {
      console.error(e);
      msg.innerHTML = '<span class="aks-bad">No se pudo calcular: ' + esc(e.message) + '</span>';
    } finally { $('dpGo').disabled = false; }
  }

  AKS.init(function () {
    var root = AKS.addSection('parado', html());
    if (!root) return;
    root.addEventListener('click', function (e) { if (e.target.id === 'dpGo') return run(); });
    AKS.addMenuItem('Dinero parado', 'parado', function () {}, 'ventas');
  });
})();
