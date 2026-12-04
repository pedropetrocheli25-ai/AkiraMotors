// assets/js/admin/precios.js
// Reposición (costo real hoy vs precio) y cambio de precios por lote.
(function () {
  'use strict';
  var AKS = window.AKS;
  if (!AKS) { console.error('precios.js: falta sistema-core.js'); return; }
  function $(id) { return document.getElementById(id); }
  var rows = [], factor = 1, rates = { bcv: 0, usdt: 0 }, root = null;

  function html() {
    return '<h2 class="section-title">Precios y reposición</h2>' +
      '<div class="admin-card"><div class="alert-info">Compras en USDT cuestan más que la tasa BCV. Aquí ves cuánto te cuesta <strong>de verdad</strong> reponer cada producto ' +
      '(costo × USDT ÷ BCV), tu ganancia real y qué precio pondrías para mantener la ganancia que quieres. Con el botón <strong>Aplicar</strong> pones el precio sugerido ' +
      'en un producto, o puedes cambiar precios en lote con vista previa. Las compras en dólares o bolívares no llevan el recargo de USDT.</div>' +
      '<div id="aksP-rates" class="aks-muted"></div>' +
      '<div id="aksP-usdtbox"></div>' +
      '<div class="aks-inline" style="margin-top:.5rem"><input id="aksP-q" placeholder="Buscar producto, código o marca" style="flex:1;min-width:160px">' +
      '<select id="aksP-cat"><option value="">Todas las categorías</option></select>' +
      '<select id="aksP-brand"><option value="">Todas las marcas</option></select>' +
      '<label class="aks-muted"><input type="checkbox" id="aksP-low"> Solo con ganancia real menor a</label>' +
      '<input type="number" id="aksP-lowv" value="15" style="width:70px"> %</div></div>' +
      '<div class="admin-card"><h3>Cambio por lote</h3><div class="aks-inline">' +
      '<label class="aks-muted">Método <select id="aksP-mode"><option value="pct">Subir/bajar precio un %</option><option value="margin">Ganancia real objetivo %</option><option value="sug">Precio sugerido (mantener mi ganancia con el costo real)</option></select></label>' +
      '<label class="aks-muted">Valor <input type="number" id="aksP-val" step="0.01" style="width:90px"></label>' +
      '<button class="btn btn-secondary" id="aksP-prev">Ver vista previa</button>' +
      '<button class="btn btn-primary" id="aksP-apply" disabled>Aplicar a los productos mostrados</button></div>' +
      '<div class="aks-muted" id="aksP-st" style="margin-top:.4rem"></div></div>' +
      '<div class="admin-card" id="aksP-out"></div>';
  }

  // Costo real: las compras en USDT llevan el factor USDT ÷ BCV; en $ o Bs no.
  // Los productos sin moneda registrada se tratan como USDT (como antes).
  function effCost(r) { return r.cost * (r.cur === 'usdt' ? factor : 1); }
  function realMargin(price, r) { return price > 0 ? (price - effCost(r)) / price * 100 : 0; }

  // Precio efectivo sugerido: mantiene la ganancia anotada pero sobre el costo real
  function sugOf(r) {
    var p = r.p, eff = p.price * (1 - p.discount / 100);
    var mNom = eff > 0 ? (eff - r.cost) / eff * 100 : 0;
    return AKS.r2(effCost(r) / (1 - Math.max(mNom, 0) / 100));
  }
  // Precio de lista que deja ese precio efectivo (si hay descuento)
  function sugList(r) {
    var s = sugOf(r), d = Number(r.p.discount) || 0;
    return AKS.r2(d > 0 && d < 100 ? s / (1 - d / 100) : s);
  }

  async function load() {
    $('aksP-out').innerHTML = '<div class="aks-muted">Cargando...</div>';
    try {
      await AKS.loadProducts(true);
      var bcv = await AKS.getRate(true), us = 0;
      try { var u = await AKS.db().collection('settings').doc('usdtRate').get(); us = u.exists ? Number(u.data().value) || 0 : 0; } catch (e) { /* sin tasa */ }
      rates = { bcv: bcv, usdt: us };
      factor = us > bcv ? us / bcv : 1;
      $('aksP-rates').textContent = 'BCV ' + AKS.num(bcv).toFixed(2) + ' · USDT ' + (us ? us.toFixed(2) : 'sin configurar') +
        ' → tu costo real de reposición en USDT es el costo × ' + factor.toFixed(4);
      $('aksP-usdtbox').innerHTML = (us > bcv
        ? '<div class="aks-muted" style="margin:.4rem 0">Cambiar la tasa USDT:</div>'
        : '<div class="aks-bad" style="margin:.4rem 0">La tasa USDT ' + (us ? '(' + us.toFixed(2) + ') no es mayor que la BCV' : 'no está configurada') +
          ': por eso el costo real sale igual al costo y no hay precio sugerido. Escríbela aquí:</div>') +
        '<div class="aks-inline"><input type="number" id="aksP-usdtv" min="0" step="0.01" placeholder="Bs por USDT, ej: 45.00" style="max-width:210px">' +
        '<button class="btn btn-secondary" id="aksP-usdts">Guardar tasa USDT</button></div>';
      var costs = {};
      var cs = await AKS.db().collection('productCosts').get();
      cs.forEach(function (d) { costs[d.id] = { cost: Number(d.data().costPrice) || 0, cur: d.data().costCurrency || 'usdt' }; });
      rows = AKS.products.map(function (p) {
        var c = costs[p.id] || { cost: 0, cur: 'usdt' };
        return { p: p, cost: c.cost, cur: c.cur };
      }).filter(function (r) { return r.cost > 0; });
      var cats = {}, brs = {};
      AKS.products.forEach(function (p) { if (p.category) cats[p.category] = 1; if (p.brand) brs[p.brand] = 1; });
      var keep = [$('aksP-cat').value, $('aksP-brand').value];
      $('aksP-cat').innerHTML = '<option value="">Todas las categorías</option>' + Object.keys(cats).sort().map(function (c) { return '<option>' + AKS.esc(c) + '</option>'; }).join('');
      $('aksP-brand').innerHTML = '<option value="">Todas las marcas</option>' + Object.keys(brs).sort().map(function (c) { return '<option>' + AKS.esc(c) + '</option>'; }).join('');
      $('aksP-cat').value = keep[0]; $('aksP-brand').value = keep[1];
      draw();
    } catch (e) { $('aksP-out').innerHTML = '<div class="aks-bad">' + AKS.esc(e.message) + '</div>'; }
  }

  async function saveUsdt() {
    var v = AKS.num($('aksP-usdtv').value);
    if (!(v > 0) || v > 100000) { alert('Escribe una tasa válida (Bs por USDT)'); return; }
    try {
      AKS.log('tasa_usdt', 'Tasa USDT a ' + v.toFixed(2) + ' (desde Precios y reposición)', { value: v });
      await AKS.db().collection('settings').doc('usdtRate').set({ value: v, updatedAt: new Date().toISOString() });
      preview = null; $('aksP-apply').disabled = true;
      await load();
    } catch (e) { alert('No se pudo guardar: ' + e.message); }
  }

  function filtered() {
    var q = AKS.norm($('aksP-q').value), c = $('aksP-cat').value, b = $('aksP-brand').value;
    var low = $('aksP-low').checked, lv = AKS.num($('aksP-lowv').value);
    return rows.filter(function (r) {
      var p = r.p;
      if (c && p.category !== c) return false;
      if (b && p.brand !== b) return false;
      if (q && AKS.norm(p.code + ' ' + p.name + ' ' + p.brand + ' ' + p.partNumber).indexOf(q) === -1) return false;
      if (low && !(realMargin(p.price * (1 - p.discount / 100), r) < lv)) return false;
      return true;
    });
  }

  // calcula el precio nuevo (de lista) para una fila según el método
  function newPrice(r) {
    var mode = $('aksP-mode').value;
    if (mode === 'sug') return sugList(r);
    var v = AKS.num($('aksP-val').value);
    if (!(v || v === 0) || $('aksP-val').value === '') return null;
    var p = r.p, disc = Number(p.discount) || 0;
    if (mode === 'pct') return AKS.r2(p.price * (1 + v / 100));
    if (v >= 100 || v < 0) return null;
    var eff = effCost(r) / (1 - v / 100);
    return AKS.r2(disc > 0 && disc < 100 ? eff / (1 - disc / 100) : eff);
  }

  var preview = null;
  function draw() {
    var all = filtered(), list = all.slice(0, 300), prev = preview;
    $('aksP-out').innerHTML = '<div class="aks-muted">' + all.length + ' productos con costo' + (all.length > 300 ? ' (se muestran 300)' : '') + '</div>' +
      '<div style="overflow-x:auto"><table class="admin-table"><thead><tr><th>Código</th><th>Producto</th><th>Costo</th><th>Costo real</th><th>Precio</th><th>Ganancia<br>anotada</th><th>Ganancia<br>real</th><th>Precio sugerido</th>' + (prev ? '<th>Nuevo precio</th>' : '') + '</tr></thead><tbody>' +
      list.map(function (r) {
        var p = r.p, eff = p.price * (1 - p.discount / 100), mNom = eff > 0 ? (eff - r.cost) / eff * 100 : 0, mReal = realMargin(eff, r);
        var sug = sugOf(r), diff = Math.abs(sug - eff) > 0.005;
        var np = prev ? newPrice(r) : null;
        return '<tr><td>' + AKS.esc(p.code) + '</td><td>' + AKS.esc(p.name) + '</td><td>' + AKS.usd(r.cost) +
          (r.cur !== 'usdt' ? '<br><span class="aks-muted">' + (r.cur === 'bs' ? 'compra en Bs' : 'compra en $') + '</span>' : '') +
          '</td><td>' + AKS.usd(effCost(r)) + '</td><td>' + AKS.usd(eff) + '</td><td>' + mNom.toFixed(1) + '%</td>' +
          '<td class="' + (mReal < 10 ? 'aks-bad' : '') + '">' + mReal.toFixed(1) + '%</td><td>' +
          (diff ? AKS.usd(sug) + '<br><button class="btn btn-secondary btn-small" data-sug="' + AKS.esc(p.id) + '">Aplicar</button>' : '-') + '</td>' +
          (prev ? '<td><strong>' + (np === null ? '-' : AKS.usd(np)) + '</strong></td>' : '') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  // Aplica el precio sugerido a un solo producto
  async function applyOne(id) {
    var r = rows.filter(function (x) { return x.p.id === id; })[0];
    if (!r) return;
    var np = sugList(r);
    if (!(np > 0) || Math.abs(np - r.p.price) < 0.005) return;
    if (!confirm('Cambiar el precio de "' + r.p.name + '" de ' + AKS.usd(r.p.price) + ' a ' + AKS.usd(np) + '?')) return;
    var db = AKS.db(), now = new Date().toISOString();
    try {
      var b = db.batch();
      b.update(db.collection('products').doc(id), { price: np, updatedAt: now });
      b.set(db.collection('costHistory').doc(), { productId: id, code: r.p.code, name: r.p.name, type: 'precio_sugerido', refId: '',
        costBefore: r.cost, costAfter: r.cost, priceBefore: r.p.price, priceAfter: np, qty: 0, dateKey: AKS.dateKey(), user: AKS.userLabel(), createdAt: now });
      await b.commit();
      AKS.log('precio_sugerido', 'Precio sugerido aplicado a ' + r.p.name + ': ' + r.p.price + ' → ' + np, { productId: id });
      r.p.price = np;
      preview = null; $('aksP-apply').disabled = true;
      draw();
      if (AKS.refreshAdminProducts) AKS.refreshAdminProducts();
    } catch (e) { alert('No se pudo cambiar el precio: ' + e.message); }
  }

  function doPreview() {
    var list = filtered();
    if (!list.length) { $('aksP-st').textContent = 'No hay productos con ese filtro.'; return; }
    if ($('aksP-mode').value !== 'sug' && $('aksP-val').value === '') { $('aksP-st').textContent = 'Escribe el valor del cambio.'; return; }
    preview = true; draw();
    var n = list.filter(function (r) { var np = newPrice(r); return np !== null && np > 0 && Math.abs(np - r.p.price) > 0.004; }).length;
    $('aksP-st').textContent = 'Se cambiarían ' + n + ' precios. Revisa la columna "Nuevo precio" y aplica si estás de acuerdo.';
    $('aksP-apply').disabled = !n;
  }

  async function apply() {
    var list = filtered().filter(function (r) { var np = newPrice(r); return np !== null && np > 0 && Math.abs(np - r.p.price) > 0.004; });
    if (!list.length) return;
    if (!confirm('Vas a cambiar el precio de ' + list.length + ' productos. ¿Continuar?')) return;
    var db = AKS.db(), now = new Date().toISOString(), user = AKS.userLabel(), done = 0;
    $('aksP-apply').disabled = true;
    try {
      for (var i = 0; i < list.length; i += 150) {
        var b = db.batch();
        list.slice(i, i + 150).forEach(function (r) {
          var np = newPrice(r);
          b.update(db.collection('products').doc(r.p.id), { price: np, updatedAt: now });
          b.set(db.collection('costHistory').doc(), { productId: r.p.id, code: r.p.code, name: r.p.name, type: 'precio_lote', refId: '',
            costBefore: r.cost, costAfter: r.cost, priceBefore: r.p.price, priceAfter: np, qty: 0, dateKey: AKS.dateKey(), user: user, createdAt: now });
          r.newP = np;
        });
        await b.commit(); done = Math.min(list.length, i + 150);
        $('aksP-st').textContent = 'Aplicando... ' + done + ' de ' + list.length;
      }
      AKS.log('precios_lote', 'Cambio de precios por lote: ' + list.length + ' productos (' + $('aksP-mode').value + ' ' + $('aksP-val').value + ')', { count: list.length });
      $('aksP-st').textContent = 'Listo: ' + list.length + ' precios actualizados.';
      preview = null; await load();
    } catch (e) {
      $('aksP-st').textContent = 'Se detuvo en ' + done + ' de ' + list.length + ': ' + e.message + '. Los anteriores sí se guardaron.';
      preview = null; load();
    }
  }

  AKS.init(function () {
    root = AKS.addSection('precios', html());
    if (!root) return;
    ['aksP-q', 'aksP-cat', 'aksP-brand', 'aksP-low', 'aksP-lowv'].forEach(function (id) {
      $(id).addEventListener(id === 'aksP-q' || id === 'aksP-lowv' ? 'input' : 'change', function () { preview = null; $('aksP-apply').disabled = true; draw(); });
    });
    ['aksP-mode', 'aksP-val'].forEach(function (id) {
      $(id).addEventListener('input', function () {
        $('aksP-val').disabled = $('aksP-mode').value === 'sug';
        preview = null; $('aksP-apply').disabled = true; draw();
      });
    });
    $('aksP-prev').addEventListener('click', doPreview);
    $('aksP-apply').addEventListener('click', apply);
    root.addEventListener('click', function (ev) {
      var t = ev.target;
      if (t.id === 'aksP-usdts') saveUsdt();
      else if (t.getAttribute && t.getAttribute('data-sug')) applyOne(t.getAttribute('data-sug'));
    });
    AKS.addMenuItem('Precios y reposición', 'precios', load, 'inventario');
  });
})();
