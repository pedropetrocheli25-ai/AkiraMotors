// assets/js/admin/promos.js
// Promociones con fecha. Copia principal en settings/promos; copia pública en settings/flashSales.promos.
(function () {
  'use strict';
  var AKS = window.AKS;
  if (!AKS || window.__aksPromos) return;
  window.__aksPromos = true;
  var list = [], sel = [], ready = false, root = null;
  var TIPOS = { productos: 'Productos', categoria: 'Categoría', marca: 'Marca' };
  function $(id) { return document.getElementById(id); }
  function esc(s) { return AKS.esc(s); }
  function doc(id) { return AKS.db().collection('settings').doc(id); }
  function say(m) { if (window.aksToast) window.aksToast(m); else alert(m); }
  function key(l) { return JSON.stringify((l || []).map(function (x) { return [x.id, x.name, x.pct, x.from, x.to, x.type, x.values]; })); }

  // Mejor % vigente; no se acumula con el descuento propio
  var base = AKS.effectivePrice;
  AKS.effectivePrice = function (p) {
    var hoy = AKS.dateKey(), best = 0;
    list.forEach(function (x) {
      if (hoy < x.from || hoy > x.to) return;
      var v = x.type === 'productos' ? p.id : AKS.norm(x.type === 'marca' ? p.brand : p.category);
      var ok = x.values.some(function (y) { return (x.type === 'productos' ? y : AKS.norm(y)) === v; });
      if (ok) best = Math.max(best, Number(x.pct) || 0);
    });
    return best > (Number(p.discount) || 0) ? AKS.r2(Number(p.price) * (1 - best / 100)) : base(p);
  };

  function label(type, v) {
    if (type !== 'productos') return v;
    var p = (AKS.products || []).filter(function (x) { return x.id === v; })[0];
    return p ? p.code + ' | ' + p.name : v;
  }
  function options() {
    var t = $('prType').value, seen = {};
    (AKS.products || []).forEach(function (p) {
      var v = t === 'productos' ? p.code + ' | ' + p.name : (t === 'marca' ? p.brand : p.category);
      if (v) seen[v] = p.id;
    });
    $('prOpts').innerHTML = Object.keys(seen).sort().map(function (v) { return '<option value="' + esc(v) + '">'; }).join('');
    return seen;
  }
  function chips() {
    var t = $('prType').value;
    $('prSel').innerHTML = sel.map(function (v, i) {
      return '<button type="button" class="btn btn-secondary" data-q="' + i + '">' + esc(label(t, v)) + ' &times;</button>';
    }).join(' ');
  }
  function render() {
    if (!root) return;
    var hoy = AKS.dateKey();
    $('prList').innerHTML = list.length ? list.map(function (x) {
      var st = hoy < x.from ? 'Programada' : (hoy > x.to ? 'Vencida' : 'Vigente');
      return '<div class="aks-row"><span><strong>' + esc(x.name) + '</strong> · ' + esc(x.pct) + '% · ' + esc(AKS.fmtDate(x.from)) + ' al ' +
        esc(AKS.fmtDate(x.to)) + ' · ' + TIPOS[x.type] + ': ' + esc(x.values.map(function (v) { return label(x.type, v); }).join(', ')) +
        ' <span class="aks-pill">' + st + '</span></span><button type="button" class="btn btn-secondary" data-del="' + esc(x.id) + '">Quitar</button></div>';
    }).join('') : '<div class="aks-muted">No hay promociones. Crea la primera arriba.</div>';
  }
  async function save(next) {
    await doc('promos').set({ list: next, updatedAt: new Date().toISOString() });
    list = next;
    await doc('flashSales').set({ promos: next }, { merge: true });
    render();
  }
  async function create() {
    var x = { id: String(Date.now()), name: $('prName').value.trim(), pct: Number($('prPct').value.replace(',', '.')),
      from: $('prFrom').value, to: $('prTo').value, type: $('prType').value, values: sel.slice() };
    if (!x.name || !(x.pct > 0 && x.pct <= 90) || !x.from || !x.to || x.from > x.to || !x.values.length) {
      return say('Falta algo: nombre, descuento de 1 a 90, fechas en orden y al menos un elemento.');
    }
    if (list.length >= 50) return say('Máximo 50 promociones: quita las vencidas.');
    try {
      await save(list.concat([x]));
      AKS.log('promo_crear', x.name + ' ' + x.pct + '%');
      sel = []; chips(); $('prName').value = ''; say('Promoción guardada');
    } catch (e) { say('No se pudo guardar: ' + e.message); }
  }

  AKS.init(function () {
    root = AKS.addSection('promos', '<h2 class="section-title">Promociones</h2>' +
      '<div class="alert-info">Por ahora aplican en Caja, cotizaciones, etiquetas y escáner. <strong>La tienda web todavía no las muestra.</strong></div>' +
      '<div class="admin-card"><div class="form-group"><label>Nombre</label><input type="text" id="prName" maxlength="60"></div>' +
      '<div class="form-row"><div class="form-group"><label>Descuento %</label><input type="text" id="prPct" inputmode="decimal"></div>' +
      '<div class="form-group"><label>Desde</label><input type="date" id="prFrom"></div><div class="form-group"><label>Hasta (incluido)</label><input type="date" id="prTo"></div></div>' +
      '<div class="form-group"><label>Se aplica a</label><select id="prType"><option value="productos">Productos elegidos</option><option value="categoria">Una categoría</option><option value="marca">Una marca</option></select></div>' +
      '<div class="form-group"><input type="text" id="prPick" list="prOpts" placeholder="Escribe y elige de la lista"><datalist id="prOpts"></datalist></div>' +
      '<div id="prSel"></div><button type="button" class="btn btn-primary" id="prSave">Guardar promoción</button></div>' +
      '<div class="admin-card" id="prList"></div>');
    if (!root) return;
    root.addEventListener('change', function (e) {
      if (e.target.id === 'prType') { sel = []; chips(); options(); }
      if (e.target.id !== 'prPick') return;
      var t = $('prType').value, seen = options(), v = e.target.value;
      if (!seen[v]) return;
      var val = t === 'productos' ? seen[v] : v;
      if (t !== 'productos') sel = [val]; else if (sel.indexOf(val) === -1 && sel.length < 100) sel.push(val);
      e.target.value = ''; chips();
    });
    root.addEventListener('click', function (e) {
      var q = e.target.getAttribute('data-q'), d = e.target.getAttribute('data-del');
      if (e.target.id === 'prSave') create();
      if (q !== null) { sel.splice(Number(q), 1); chips(); }
      if (d && confirm('¿Quitar esta promoción?')) save(list.filter(function (x) { return x.id !== d; })).catch(function (er) { say('No se pudo quitar: ' + er.message); });
    });
    // "marcas" en el nombre hace que el menú ordenado la ponga en Tienda web
    if (AKS.role !== 'cajero') AKS.addMenuItem('Promociones de productos y marcas', 'promos', function () {
      if (AKS.role === 'cajero') { root.innerHTML = 'Solo el dueño puede ver esta pantalla.'; return; }
      AKS.loadProducts(false).then(function () { options(); render(); });
    });
    var iv = setInterval(function () {
      if (!firebase.auth().currentUser) return;
      clearInterval(iv);
      doc('promos').onSnapshot(function (s) { list = (s.exists && s.data().list) || []; ready = true; render(); }, function () {});
      // Si "Ofertas" sobrescribe el documento público, se reponen las promociones
      doc('flashSales').onSnapshot(function (s) {
        if (ready && AKS.role !== 'cajero' && key(s.exists && s.data().promos) !== key(list)) {
          doc('flashSales').set({ promos: list }, { merge: true }).catch(function () {});
        }
      }, function () {});
    }, 1000);
  });
})();
