// Correcciones de la auditoría: códigos con guiones, stock que no pisa ventas,
// moneda del costo, anulación con datos frescos y ayudas del alta rápida.
(function () {
  if (window.AKS_FIX) return; window.AKS_FIX = true;
  function $(id) { return document.getElementById(id); }
  function db() { return firebase.firestore(); }
  function toast(m) { AKS.ui && AKS.ui.toast ? AKS.ui.toast(m) : alert(m); }

  function codeKey(s) { return AKS.norm(s).replace(/[^a-z0-9]/g, ''); }
  function keysOf(p) {
    return [p.code].concat(String(p.altCodes || '').split(/[,;\n]+/), [p.partNumber])
      .map(codeKey).filter(Boolean);
  }
  function alternos(p) { return String(p.altCodes || '').split(/[,;\n]+/).map(codeKey); }
  // Primero el código propio, luego los alternos y por último el número de parte
  function findByKey(code, list) {
    var k = codeKey(code), l = list || AKS.products || [];
    if (!k) return null;
    return l.find(function (p) { return codeKey(p.code) === k; }) ||
      l.find(function (p) { return alternos(p).indexOf(k) !== -1; }) ||
      l.find(function (p) { return codeKey(p.partNumber) === k; }) || null;
  }
  AKS.codeKey = codeKey;
  AKS.findByCode = findByKey;

  // Búsqueda: además de lo normal, coincide ignorando guiones y espacios
  var buscar = AKS.searchProducts;
  if (buscar) {
    AKS.searchProducts = function (q, limit) {
      var res = buscar.apply(this, arguments) || [];
      var k = codeKey(q);
      if (k.length < 3) return res;
      var extra = (AKS.products || []).filter(function (p) {
        return res.indexOf(p) === -1 && keysOf(p).some(function (c) { return c.indexOf(k) !== -1; });
      });
      var todo = extra.concat(res);
      return limit ? todo.slice(0, limit) : todo;
    };
  }

  // Caja (lector USB): "AB123" encuentra "AB-123"
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.target.id !== 'aksK-search') return;
    var v = AKS.norm(e.target.value.trim());
    var exacto = (AKS.products || []).some(function (p) {
      return [p.code].concat(String(p.altCodes || '').split(',')).some(function (c) { return AKS.norm(c).trim() === v; });
    });
    var p = !exacto && findByKey(e.target.value);
    if (p && p.code) e.target.value = p.code;
  }, true);

  // Anular: siempre con las líneas actuales del servidor
  if (AKS.caja && AKS.caja.voidSale) {
    var anular = AKS.caja.voidSale;
    AKS.caja.voidSale = async function (s, done) {
      try {
        var snap = await db().collection('sales').doc(s._id).get();
        if (!snap.exists) return alert('La venta ya no existe.');
        var fresca = snap.data(); fresca._id = s._id;
        return anular.call(this, fresca, done);
      } catch (err) { alert('No se pudo anular: ' + err.message); }
    };
    document.addEventListener('click', async function (e) {
      var b = e.target.closest && e.target.closest('#section-caja [data-act="void"]');
      if (!b) return;
      e.stopPropagation(); e.preventDefault();
      var fila = b.closest('tr') ? b.closest('tr').textContent : '';
      try {
        var snap = await db().collection('sales').where('dateKey', '==', AKS.dateKey(new Date())).get();
        var doc = snap.docs.filter(function (d) { return d.data().saleNumber && fila.indexOf(d.data().saleNumber) !== -1; })
          .sort(function (x, y) { return y.data().saleNumber.length - x.data().saleNumber.length; })[0];
        if (!doc) return alert('No se encontró la venta. Anúlala desde Facturas.');
        var s = doc.data(); s._id = doc.id;
        AKS.caja.voidSale(s);
      } catch (err) { alert('No se pudo anular: ' + err.message); }
    }, true);
  }

  // Edición rápida: el stock se aplica como diferencia sobre el valor actual del servidor
  document.addEventListener('change', async function (e) {
    var inp = e.target;
    if (!inp.getAttribute || !inp.getAttribute('data-k') || !inp.closest('#section-edicion')) return;
    if (inp.dataset.listo) { delete inp.dataset.listo; return; }
    var tr = inp.closest('tr[data-id]');
    var p = tr && (AKS.products || []).find(function (x) { return x.id === tr.getAttribute('data-id'); });
    if (!p) return;
    e.stopPropagation();
    try {
      var snap = await db().collection('products').doc(p.id).get();
      var actual = parseFloat(snap.data().stock) || 0;
      var sinp = tr.querySelector('input[data-k="stock"]');
      var escrito = parseFloat(String(sinp.value).replace(',', '.'));
      var mostrado = parseFloat(p.stock) || 0;
      if (!isNaN(escrito)) sinp.value = AKS.q(Math.max(0, actual + (escrito - mostrado)));
      p.stock = actual;
      inp.dataset.listo = '1';
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (err) { toast('No se guardó: ' + err.message); }
  }, true);

  // Formulario completo: stock por diferencia, moneda del costo y códigos duplicados
  var abierto = null;
  var editar = window.editProduct, guardar = window.saveProduct;
  if (editar) {
    window.editProduct = async function (id) {
      abierto = null;
      var r = await editar.apply(this, arguments);
      abierto = { id: String(id), stock: parseFloat($('productStock').value) || 0, code: $('productCode').value };
      return r;
    };
  }
  if (guardar) {
    var guardando = false;
    window.saveProduct = async function (event) {
      if (event && event.preventDefault) event.preventDefault();
      if (guardando) return;
      guardando = true;
      try {
        var id = $('editProductId') ? $('editProductId').value : '';
        var previo = id && abierto && abierto.id === String(id) ? abierto : null;
        var code = $('productCode').value.trim();
        var cambioCodigo = !previo || codeKey(previo.code) !== codeKey(code);
        var lista = typeof products !== 'undefined' && products.length ? products : (AKS.products || []);
        var choque = cambioCodigo && lista.find(function (x) { return String(x.id) !== String(id) && codeKey(x.code) === codeKey(code); });
        if (choque) {
          return alert('Ese código ya lo tiene: ' + choque.name + ' (' + choque.code + ')');
        }
        var pid = id;
        var moneda = null;
        if (pid) {
          var res = await Promise.all([db().collection('products').doc(pid).get(), db().collection('productCosts').doc(pid).get()]);
          if (res[0].exists && previo) {
            var actual = parseFloat(res[0].data().stock) || 0;
            var escrito = parseFloat($('productStock').value) || 0;
            $('productStock').value = AKS.q(Math.max(0, actual + (escrito - previo.stock)));
            var local = (typeof products !== 'undefined' ? products : []).find(function (x) { return String(x.id) === String(pid); });
            if (local) local.stock = actual;
            previo.stock = parseFloat($('productStock').value) || 0;
          }
          if (res[1].exists) moneda = res[1].data().costCurrency || null;
        }
        await guardar.call(this, event);
        if (pid && moneda) await db().collection('productCosts').doc(pid).set({ costCurrency: moneda }, { merge: true });
      } catch (err) {
        alert('No se pudo guardar: ' + err.message);
      } finally { guardando = false; }
    };
  }

  // Alta rápida: duplicados, categoría sugerida, atajos y borrador
  var CAMPOS = ['qpCode', 'qpName', 'qpCost', 'qpPrice', 'qpStock', 'qpPart'];
  var SUGERIR = [
    [/rotula|tripoide|meseta|terminal/, /tren delantero/],
    [/espiral|amortiguador/, /suspensi/],
    [/cajetin|bomba de direccion|direccion/, /direccion/]
  ];
  function claveBorrador() {
    var u = firebase.auth().currentUser;
    return 'aks-borrador-' + (u ? u.uid : 'x');
  }
  function borrarBorrador() { try { localStorage.removeItem(claveBorrador()); } catch (e) { /* sin almacenamiento */ } }
  var recuperado = false;

  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    if (e.target.closest('#qpClear')) return borrarBorrador();
    if (!e.target.closest('#qpSave')) return;
    var k = codeKey($('qpCode').value);
    var p = k && (AKS.products || []).find(function (x) { return codeKey(x.code) === k || alternos(x).indexOf(k) !== -1; });
    if (p) { e.stopPropagation(); e.preventDefault(); toast('Ese código ya existe: ' + p.name + ' (' + p.code + ')'); }
  }, true);

  document.addEventListener('input', function (e) {
    var id = e.target.id;
    if (CAMPOS.indexOf(id) === -1) return;
    var datos = {};
    CAMPOS.forEach(function (c) { datos[c] = $(c) ? $(c).value : ''; });
    try { localStorage.setItem(claveBorrador(), JSON.stringify(datos)); } catch (err) { /* sin almacenamiento */ }
    if (id !== 'qpName') return;
    var cat = $('qpCat');
    if (!cat || (cat.value && cat.dataset.auto !== cat.value)) return;
    var texto = AKS.norm(e.target.value);
    var regla = SUGERIR.find(function (r) { return r[0].test(texto); });
    var op = regla && Array.prototype.find.call(cat.options, function (o) { return o.value && regla[1].test(AKS.norm(o.value)); });
    if (op && cat.value !== op.value) {
      cat.value = op.value; cat.dataset.auto = op.value;
      cat.dispatchEvent(new Event('change', { bubbles: true }));
    }
  });

  document.addEventListener('focusin', function (e) {
    if (recuperado || (e.target.id !== 'qpCode' && e.target.id !== 'qpName')) return;
    recuperado = true;
    var d = null;
    try { d = JSON.parse(localStorage.getItem(claveBorrador())); } catch (err) { /* borrador ilegible */ }
    if (!d || $('qpCode').value || $('qpName').value || !(d.qpCode || d.qpName)) return;
    CAMPOS.forEach(function (c) { if ($(c) && d[c]) $(c).value = d[c]; });
    toast('Borrador recuperado. "Limpiar todo" lo descarta.');
  });

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || !e.target.closest || !e.target.closest('#section-rapido')) return;
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); $('qpSave').click(); return; }
    var orden = ['qpCode', 'qpName', 'qpCat', 'qpCost', 'qpPrice', 'qpStock'];
    if (orden.indexOf(e.target.id) === -1) return;
    var sig = $(orden[orden.indexOf(e.target.id) + 1]);
    if (sig) { e.preventDefault(); sig.focus(); }
  });

  // El borrador se descarta cuando el producto se guarda
  var vigia = setInterval(function () {
    var done = $('qpDone');
    if (!done) return;
    clearInterval(vigia);
    new MutationObserver(function () { if (done.children.length) borrarBorrador(); }).observe(done, { childList: true });
  }, 1000);
})();
