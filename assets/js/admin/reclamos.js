// assets/js/admin/reclamos.js
// Reclamos a proveedor por piezas defectuosas. Se guardan en settings/reclamos (solo escribe el dueño).
(function () {
  'use strict';
  var AKS = window.AKS;
  if (!AKS || window.__aksRec) return;
  window.__aksRec = true;
  var list = [];
  function $(id) { return document.getElementById(id); }
  function esc(s) { return AKS.esc(s); }
  function say(m) { if (window.aksToast) window.aksToast(m); else alert(m); }
  function num(v) { return Number(String(v || '0').replace(',', '.')); }

  // Guarda dentro de una transacción; "delta" suma o resta inventario y queda en el kárdex
  async function guardar(cambiar, productId, delta) {
    var db = AKS.db(), ref = db.collection('settings').doc('reclamos'), nueva;
    await db.runTransaction(async function (tx) {
      var snap = await tx.get(ref), pRef = delta ? db.collection('products').doc(productId) : null;
      var p = pRef ? await tx.get(pRef) : null;
      nueva = cambiar((snap.exists && snap.data().list) || []);
      if (p) {
        if (!p.exists) throw new Error('El producto ya no existe.');
        var antes = Number(p.data().stock) || 0, despues = AKS.q(antes + delta);
        if (despues < 0) throw new Error('El inventario no puede quedar negativo.');
        tx.update(pRef, { stock: despues, updatedAt: new Date().toISOString() });
        AKS.movement(tx, { productId: productId, code: p.data().code || '', name: p.data().name || '', type: 'reclamo_proveedor',
          qty: delta, stockBefore: antes, stockAfter: despues, refType: 'reclamo', refId: 'reclamos' });
      }
      // Tope: se descartan los resueltos más viejos
      while (nueva.length > 300) {
        var i = nueva.map(function (r) { return r.status; }).indexOf('Resuelto');
        if (i < 0) throw new Error('Hay 300 reclamos abiertos. Resuelve algunos.');
        nueva.splice(i, 1);
      }
      tx.set(ref, { list: nueva });
    });
    list = nueva;
    pintar();
  }
  // Fotos: se reducen en el teléfono y se suben a Supabase (solo el dueño)
  async function subirFoto(file) {
    var img = await createImageBitmap(file), k = Math.min(1, 1280 / Math.max(img.width, img.height));
    var c = document.createElement('canvas');
    c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    var blob = await new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.8); });
    var token = await firebase.auth().currentUser.getIdToken();
    var res = await fetch('/api/subir-foto', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'image/jpeg' }, body: blob });
    var j = await res.json().catch(function () { return {}; });
    if (!res.ok || !j.url) throw new Error('No se pudo subir la foto: ' + (j.error || res.status));
    return j.url;
  }
  function fotos(r) {
    return (r.photos || []).filter(function (u) { return /^https:\/\//.test(u); }).map(function (u, i) {
      return '<a href="' + esc(u) + '" target="_blank" rel="noopener">Ver foto ' + (i + 1) + '</a>';
    }).join(' · ');
  }
  // Reclamos dentro de la ficha de cada proveedor (pantalla "Proveedores")
  function enFicha() {
    var box = $('pvList');
    if (!box) return;
    Array.prototype.forEach.call(box.querySelectorAll('tbody tr'), function (tr) {
      var td = tr.cells[0], nom = td && td.querySelector('strong');
      if (!nom || td.querySelector('.rcFicha')) return;
      var mios = list.filter(function (r) { return AKS.norm(r.supplier) === AKS.norm(nom.textContent); });
      if (!mios.length) return;
      var abiertos = mios.filter(function (r) { return r.status !== 'Resuelto'; });
      var debe = abiertos.reduce(function (t, r) { return t + r.amount; }, 0);
      var d = document.createElement('details');
      d.className = 'rcFicha';
      d.innerHTML = '<summary>Reclamos: ' + abiertos.length + ' abierto(s), ' + esc(AKS.usd(AKS.r2(debe))) + '</summary>' +
        mios.slice(-10).reverse().map(function (r) {
          return '<div class="aks-muted">' + esc(AKS.fmtDate(r.date) + ' · ' + r.qty + ' x ' + r.name + ' · ' + r.status) + ' ' + fotos(r) + '</div>';
        }).join('');
      td.appendChild(d);
    });
  }
  async function leer() {
    var s = await AKS.db().collection('settings').doc('reclamos').get();
    list = (s.exists && s.data().list) || [];
  }
  function pintar() {
    var deben = {};
    list.forEach(function (r) { if (r.status !== 'Resuelto') deben[r.supplier] = AKS.r2((deben[r.supplier] || 0) + r.amount); });
    $('rcRes').innerHTML = Object.keys(deben).map(function (k) { return '<div><strong>' + esc(k) + '</strong>: ' + esc(AKS.usd(deben[k])) + ' por resolver</div>'; }).join('');
    $('rcList').innerHTML = list.slice().reverse().map(function (r) {
      var h = '<div class="admin-card" data-id="' + esc(r.id) + '"><strong>' + esc(r.qty + ' x ' + r.name) + '</strong> · ' + esc(r.supplier) +
        (r.invoice ? ' · Factura ' + esc(r.invoice) : '') + '<div class="aks-muted">' + esc(AKS.fmtDate(r.date)) + ' · ' + esc(r.reason) + ' · ' + esc(AKS.usd(r.amount)) + '</div>' +
        (r.photos && r.photos.length ? '<div>' + fotos(r) + '</div>' : '') +
        '<span class="aks-pill">' + esc(r.status) + (r.result ? ': ' + esc(r.result) : '') + '</span>';
      if (r.status !== 'Resuelto') h += '<div class="aks-inline">' + (r.status === 'Abierto' ? '<button type="button" class="btn btn-secondary" data-a="enviar">Marcar enviado</button>' : '') +
        '<select data-f="res"><option>Cambio</option><option>Nota de crédito</option><option>Reembolso</option></select>' +
        '<label class="aks-muted">Inventario (+ entra, − sale) <input type="number" step="any" value="0" data-f="delta" style="width:80px"></label>' +
        '<button type="button" class="btn btn-primary" data-a="resolver">Resolver</button></div>';
      return h + '</div>';
    }).join('') || '<div class="aks-muted">No hay reclamos.</div>';
  }
  async function crear() {
    var v = $('rcProd').value;
    var p = AKS.products.filter(function (x) { return x.code + ' | ' + x.name === v; })[0];
    var r = { id: String(Date.now()), date: AKS.dateKey(), qty: num($('rcQty').value), supplier: $('rcProv').value.trim(), invoice: $('rcFac').value.trim(),
      reason: $('rcMot').value.trim(), amount: num($('rcMonto').value), status: 'Abierto', result: '' };
    if (!p || !(r.qty > 0) || !r.supplier || !r.reason || !(r.amount >= 0)) return say('Falta el producto (elígelo de la lista), cantidad, proveedor, motivo o un monto válido.');
    r.productId = p.id; r.name = p.name;
    var files = Array.prototype.slice.call($('rcFotos').files || []);
    if (files.length > 3) return say('Máximo 3 fotos por reclamo.');
    var btn = $('rcSave');
    btn.disabled = true;
    try {
      r.photos = [];
      for (var i = 0; i < files.length; i++) r.photos.push(await subirFoto(files[i]));
      await guardar(function (l) { return l.concat([r]); });
      AKS.log('reclamo_crear', r.name + ' a ' + r.supplier);
      ['rcProd', 'rcQty', 'rcFac', 'rcMot', 'rcMonto', 'rcFotos'].forEach(function (k) { $(k).value = ''; });
      say('Reclamo guardado');
    } catch (e) { say('No se pudo guardar: ' + e.message); }
    btn.disabled = false;
  }
  async function clic(e) {
    var a = e.target.getAttribute('data-a'), box = e.target.closest('[data-id]');
    if (!a || !box) return;
    var id = box.getAttribute('data-id'), r = list.filter(function (x) { return x.id === id; })[0];
    var res = a === 'resolver' ? box.querySelector('[data-f="res"]').value : '';
    var delta = a === 'resolver' ? num(box.querySelector('[data-f="delta"]').value) || 0 : 0;
    if (res && !confirm('¿Resolver con ' + res + (delta ? ' y mover ' + delta + ' en inventario' : '') + '?')) return;
    e.target.disabled = true;
    try {
      await guardar(function (l) {
        return l.map(function (x) {
          if (x.id !== id) return x;
          if (x.status === 'Resuelto') throw new Error('Ya estaba resuelto.');
          return Object.assign({}, x, res ? { status: 'Resuelto', result: res, resolvedAt: AKS.dateKey() } : { status: 'Enviado' });
        });
      }, r.productId, delta);
      AKS.log('reclamo_' + a, r.name + ' · ' + r.supplier + (res ? ' · ' + res : '') + (delta ? ' · inventario ' + delta : ''));
      if (delta) await AKS.loadProducts(true);
    } catch (err) { e.target.disabled = false; say('No se pudo: ' + err.message); }
  }
  async function abrir() {
    if (AKS.role === 'cajero') return;
    try {
      await AKS.loadProducts(false);
      $('rcProds').innerHTML = AKS.products.map(function (p) { return '<option value="' + esc(p.code + ' | ' + p.name) + '">'; }).join('');
      await leer();
      pintar();
    } catch (e) { say(e.message); }
  }
  AKS.init(function () {
    function f(id, ph, extra) { return '<input type="text" id="' + id + '" placeholder="' + ph + '" maxlength="120"' + (extra || '') + '>'; }
    var root = AKS.addSection('reclamos', '<h2 class="section-title">Reclamos a proveedores</h2><div class="admin-card"><div class="aks-inline">' +
      f('rcProd', 'Producto (elige de la lista)', ' list="rcProds"') + '<datalist id="rcProds"></datalist>' + f('rcQty', 'Cantidad', ' inputmode="decimal"') +
      f('rcProv', 'Proveedor') + f('rcFac', 'Factura de compra') + f('rcMot', 'Motivo') + f('rcMonto', 'Monto $', ' inputmode="decimal"') +
      '<label class="aks-muted">Fotos (máx. 3) <input type="file" id="rcFotos" accept="image/*" multiple></label>' +
      '<button type="button" class="btn btn-primary" id="rcSave">Registrar reclamo</button></div></div><div id="rcRes" class="admin-card"></div><div id="rcList"></div>');
    if (!root) return;
    $('rcSave').addEventListener('click', crear);
    root.addEventListener('click', clic);
    if (AKS.role !== 'cajero') AKS.addMenuItem('Reclamos a proveedores', 'reclamos', abrir);
    // La lista de proveedores se redibuja sola: cada vez, se le añaden sus reclamos
    setTimeout(function () {
      var box = $('pvList');
      if (!box || AKS.role === 'cajero') return;
      new MutationObserver(function () {
        if (!box.querySelector('tbody') || box.querySelector('.rcFicha')) return;
        leer().then(enFicha).catch(function () {});
      }).observe(box, { childList: true });
    }, 1500);
  });
})();
