// assets/js/admin/ubicacion.js
// Ubicación en el almacén (campo "location" del producto): asignar, buscar y ver en la Caja.
(function () {
  'use strict';
  var AKS = window.AKS;
  if (!AKS || window.__aksUbi) return;
  window.__aksUbi = true;
  var mapa = null;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return AKS.esc(s); }
  function say(m) { if (window.aksToast) window.aksToast(m); else alert(m); }

  // Solo lee los productos que ya tienen ubicación
  async function cargar(force) {
    if (mapa && !force) return;
    var snap = await AKS.db().collection('products').where('location', '>', '').get(), m = {};
    snap.forEach(function (d) { m[d.id] = String(d.data().location); });
    mapa = m;
  }
  // El buscador interno también encuentra por ubicación
  var buscar = AKS.searchProducts;
  AKS.searchProducts = function (q, limit) {
    var res = buscar(q, limit), n = AKS.norm(q), max = limit || 12;
    if (!mapa || !n) return res;
    AKS.products.forEach(function (p) {
      if (res.length < max && res.indexOf(p) === -1 && mapa[p.id] && AKS.norm(mapa[p.id]).indexOf(n) !== -1) res.push(p);
    });
    return res;
  };
  // Muestra la ubicación en cada línea de la factura
  function enCaja() {
    if (!mapa || !AKS.caja) return;
    var cart = AKS.caja.getCart();
    Array.prototype.forEach.call(document.querySelectorAll('.kpos-line'), function (line) {
      var l = cart[Number(line.getAttribute('data-i'))], u = l && mapa[l.productId];
      if (!u || line.querySelector('.ubi')) return;
      var s = document.createElement('div');
      s.className = 'ubi aks-pill';
      s.textContent = 'Ubicación: ' + u;
      line.firstChild.appendChild(s);
    });
  }
  function pintar() {
    var q = $('ubQ').value.trim();
    var list = q ? AKS.searchProducts(q, 30) : AKS.products.filter(function (p) { return !mapa[p.id]; }).slice(0, 30);
    $('ubL').innerHTML = list.map(function (p) {
      return '<div class="aks-row" data-id="' + esc(p.id) + '"><span>' + esc(p.code + ' · ' + p.name) + '</span><span>' +
        '<input type="text" maxlength="30" placeholder="Ej: Estante B-3" value="' + esc(mapa[p.id] || '') + '"> ' +
        '<button type="button" class="btn btn-secondary">Guardar</button></span></div>';
    }).join('') || '<div class="aks-muted">Sin resultados.</div>';
  }
  async function guardar(e) {
    if (e.target.tagName !== 'BUTTON') return;
    var row = e.target.closest('[data-id]'), id = row.getAttribute('data-id'), v = row.querySelector('input').value.trim();
    e.target.disabled = true;
    try {
      await AKS.db().collection('products').doc(id).update({ location: v, updatedAt: new Date().toISOString() });
      if (v) mapa[id] = v; else delete mapa[id];
      say('Ubicación guardada');
    } catch (err) { say('No se pudo guardar: ' + err.message); }
    e.target.disabled = false;
  }
  AKS.init(function () {
    var root = AKS.addSection('ubicaciones', '<h2 class="section-title">Ubicaciones en el almacén</h2><input type="search" id="ubQ" class="aks-search" placeholder="Buscar producto o ubicación"><div class="aks-muted">Sin escribir, se muestran productos sin ubicación.</div><div id="ubL" class="admin-card"></div>');
    if (!root) return;
    $('ubQ').addEventListener('input', pintar);
    root.addEventListener('click', guardar);
    if (AKS.role !== 'cajero') AKS.addMenuItem('Ubicaciones para conteo', 'ubicaciones', async function () {
      if (AKS.role === 'cajero') return;
      try { await AKS.loadProducts(false); await cargar(true); pintar(); } catch (e) { say(e.message); }
    });
    var iv = setInterval(function () {
      if (!firebase.auth().currentUser) return;
      clearInterval(iv);
      cargar().catch(function () {});
    }, 1000);
    setInterval(enCaja, 700);
  });
})();
