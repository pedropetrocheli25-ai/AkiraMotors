// assets/js/admin/inventario-rapido.js
// Dos pantallas para trabajar más rápido el inventario:
//  1) Producto rápido: crear un repuesto en pocos segundos (con escáner, vehículos y "guardar y seguir").
//  2) Edición rápida: cambiar precio y stock directo en la lista + lista de reposición por WhatsApp.
(function () {
  'use strict';
  var AKS = window.AKS;
  if (!AKS) return;

  function $(id) { return document.getElementById(id); }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(n) ? n : 0; }
  function val(id) { var e = $(id); return e ? String(e.value || '').trim() : ''; }
  function setv(id, v) { var e = $(id); if (e) e.value = v; }
  function lc(s) { return String(s == null ? '' : s).toLowerCase().trim(); }
  function cmp(a, b) { return String(a).localeCompare(String(b), 'es', { numeric: true, sensitivity: 'base' }); }
  function esc(s) { return AKS.esc(s); }
  function say(m, k) { if (typeof window.aksToast === 'function') window.aksToast(m, k); else alert(m); }
  function fire(el, t) { if (el) el.dispatchEvent(new Event(t, { bubbles: true })); }
  function isCajero() { return AKS.role === 'cajero'; }

  var refreshTimer = 0;
  // Recarga las listas del panel un rato después del último cambio (evita leer todo en cada guardado)
  function scheduleRefresh() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () {
      Promise.resolve(AKS.packSync && AKS.packSync()).catch(function () {}).then(function () {
        AKS.loadProducts(true).catch(function () {});
        if (typeof window.loadProducts === 'function') { try { window.loadProducts(); } catch (e) { /* ignorar */ } }
      });
    }, 5000);
  }

  function scanInto(inputId) {
    if (!window.aksScan) { say('El escáner todavía no está listo. Prueba de nuevo en unos segundos.', 'error'); return; }
    window.aksScan.open({
      title: 'Escanear código de barras',
      onCode: function (code) { setv(inputId, code); fire($(inputId), 'input'); fire($(inputId), 'change'); return ''; }
    });
  }

  // =====================================================================
  // 1) PRODUCTO RÁPIDO
  // =====================================================================
  var cat = { categorias: [], veh: [] }, rates = { bcv: 0, usdt: 0 }, compat = [], lastSaved = null;

  function unionVeh(c) {
    var holders = [c].concat(c.categorias || []), out = [], idx = {};
    holders.forEach(function (h) {
      (h.vehiculos || []).forEach(function (v) {
        var k = lc(v && v.marca); if (!k) return;
        var o = idx[k]; if (!o) { o = idx[k] = { marca: String(v.marca).trim(), modelos: [] }; out.push(o); }
        (v.modelos || []).forEach(function (m) {
          var mk = lc(m); if (mk && !o.modelos.some(function (x) { return lc(x) === mk; })) o.modelos.push(String(m).trim());
        });
      });
    });
    out.sort(function (a, b) { return cmp(a.marca, b.marca); });
    out.forEach(function (o) { o.modelos.sort(cmp); });
    return out;
  }

  function quickHtml() {
    return '<h2 class="section-title">Producto rápido</h2>' +
      '<div class="alert-info">Carga un repuesto en pocos segundos. Los datos que se repiten (categoría, marca, ganancia, vehículos) ' +
      'se quedan para el siguiente. Las fotos se agregan después, editando el producto.</div>' +
      '<div class="admin-card" id="qpCard">' +
      '<div class="form-row">' +
      '<div class="form-group"><label>Código *</label><div class="aks-inline"><input type="text" id="qpCode" maxlength="40" placeholder="Escanea o escribe" style="flex:1">' +
      '<button type="button" class="btn btn-secondary" id="qpScan" aria-label="Escanear código">\uD83D\uDCF7</button></div>' +
      '<div class="aks-muted" id="qpCodeMsg"></div></div>' +
      '<div class="form-group"><label>Nombre *</label><input type="text" id="qpName" maxlength="120" placeholder="Ej: Pastilla de freno delantera"></div>' +
      '</div>' +
      '<div class="form-row-3">' +
      '<div class="form-group"><label>Categoría *</label><select id="qpCat"><option value="">Selecciona</option></select></div>' +
      '<div class="form-group"><label>Subcategoría</label><select id="qpSub"><option value="">Ninguna</option></select></div>' +
      '<div class="form-group"><label>Marca del repuesto</label><input type="text" id="qpBrand" list="qpBrands" maxlength="40" placeholder="Ej: Bosch"><datalist id="qpBrands"></datalist></div>' +
      '</div>' +
      '<div class="form-row-4">' +
      '<div class="form-group"><label>Costo</label><input type="number" id="qpCost" min="0" step="0.01" inputmode="decimal" placeholder="0.00"></div>' +
      '<div class="form-group"><label>Moneda del costo</label><select id="qpCur"><option value="usdt">USDT</option><option value="usd">Dólares ($)</option></select></div>' +
      '<div class="form-group"><label>Ganancia %</label><input type="number" id="qpMargin" min="0" max="99.99" step="any" inputmode="decimal" placeholder="30"></div>' +
      '<div class="form-group"><label>Precio venta ($) *</label><input type="number" id="qpPrice" min="0" step="0.01" inputmode="decimal" placeholder="0.00"></div>' +
      '</div>' +
      '<div id="qpHint" class="aks-muted" style="margin:-.3rem 0 .8rem"></div>' +
      '<div class="form-row-3">' +
      '<div class="form-group"><label>Stock</label><input type="number" id="qpStock" min="0" step="any" inputmode="decimal" placeholder="0"></div>' +
      '<div class="form-group"><label>Stock mínimo (aviso)</label><input type="number" id="qpMin" min="0" step="any" inputmode="decimal" placeholder="4"></div>' +
      '<div class="form-group"><label>N° de parte / OEM</label><input type="text" id="qpPart" maxlength="40"></div>' +
      '</div>' +
      '<div class="form-group"><label>Vehículos compatibles</label>' +
      '<div class="form-row-4">' +
      '<select id="qpVBrand"><option value="">Marca</option></select>' +
      '<select id="qpVModel" disabled><option value="">Modelo</option></select>' +
      '<input type="text" id="qpVType" maxlength="40" placeholder="Tipo (ej: Design)">' +
      '<button type="button" class="btn btn-secondary" id="qpVAdd">+ Agregar</button></div>' +
      '<div id="qpChips" style="display:flex;flex-wrap:wrap;gap:.4rem;margin-top:.5rem"></div></div>' +
      '<details style="margin:.4rem 0 .8rem"><summary><strong>Más detalles (opcional)</strong></summary>' +
      '<div class="form-row-3" style="margin-top:.6rem">' +
      '<div class="form-group"><label>Códigos alternos</label><input type="text" id="qpAlt" maxlength="120" placeholder="Separados por coma"></div>' +
      '<div class="form-group"><label>Palabras de búsqueda</label><input type="text" id="qpTerms" maxlength="160" placeholder="Ej: pastillas frenos"></div>' +
      '<div class="form-group"><label>Condición</label><select id="qpCond"><option>Nuevo</option><option>Reacondicionado</option><option>Usado</option></select></div>' +
      '</div><div class="form-row">' +
      '<div class="form-group"><label>Posición</label><select id="qpPos"><option value="">-</option><option>Delantero</option><option>Trasero</option><option>Ambos</option></select></div>' +
      '<div class="form-group"><label>Lado</label><select id="qpSide"><option value="">-</option><option>Izquierdo</option><option>Derecho</option><option>Ambos Lados</option></select></div>' +
      '</div></details>' +
      '<label style="display:flex;gap:.5rem;align-items:center;margin:.3rem 0 .8rem;font-size:.9rem"><input type="checkbox" id="qpKeep" checked> ' +
      'Mantener categoría, marca, ganancia y vehículos para el siguiente producto</label>' +
      '<div class="aks-inline"><button type="button" class="btn btn-primary" id="qpSave">Guardar producto</button>' +
      '<button type="button" class="btn btn-secondary" id="qpClear">Limpiar todo</button></div>' +
      '<div id="qpDone" class="aks-muted" style="margin-top:.6rem"></div></div>';
  }

  function fillCats() {
    var s = $('qpCat'), keep = s.value;
    s.innerHTML = '<option value="">Selecciona</option>' + (cat.categorias || []).map(function (c) {
      return '<option value="' + esc(c.nombre) + '">' + esc(c.nombre) + '</option>';
    }).join('');
    s.value = keep;
    fillSubs();
    var vb = $('qpVBrand'), vk = vb.value;
    vb.innerHTML = '<option value="">Marca</option>' + cat.veh.map(function (v) {
      return '<option value="' + esc(v.marca) + '">' + esc(v.marca) + '</option>';
    }).join('');
    vb.value = vk; fillModels();
    var seen = {}, bl = [];
    (AKS.products || []).forEach(function (p) { if (p.brand && !seen[lc(p.brand)]) { seen[lc(p.brand)] = 1; bl.push(p.brand); } });
    bl.sort(cmp);
    $('qpBrands').innerHTML = bl.map(function (b) { return '<option value="' + esc(b) + '">'; }).join('');
  }
  function fillSubs() {
    var c = (cat.categorias || []).filter(function (x) { return x.nombre === val('qpCat'); })[0], s = $('qpSub'), keep = s.value;
    s.innerHTML = '<option value="">Ninguna</option>' + ((c && c.subcategorias) || []).map(function (x) {
      return '<option value="' + esc(x) + '">' + esc(x) + '</option>';
    }).join('');
    s.value = keep;
  }
  function fillModels() {
    var b = cat.veh.filter(function (v) { return v.marca === val('qpVBrand'); })[0], s = $('qpVModel');
    s.innerHTML = '<option value="">Modelo</option>' + ((b && b.modelos) || []).map(function (m) {
      return '<option value="' + esc(m) + '">' + esc(m) + '</option>';
    }).join('');
    s.disabled = !b;
  }
  function renderChips() {
    $('qpChips').innerHTML = compat.map(function (c, i) {
      return '<span class="aks-pill" style="font-size:.82rem;padding:.3rem .7rem">' + esc(c.brand + ' ' + c.model + (c.type ? ' ' + c.type : '')) +
        ' <a href="#" data-rm="' + i + '" style="margin-left:.4rem;color:#c0392b;text-decoration:none" aria-label="Quitar">&times;</a></span>';
    }).join('') || '<span class="aks-muted">Sin vehículos (opcional)</span>';
  }

  function hints() {
    var c = num(val('qpCost')), p = num(val('qpPrice')), out = [];
    if (c > 0 && p > 0) {
      out.push('Ganancia anotada ' + ((p - c) / p * 100).toFixed(1) + '%');
      if (val('qpCur') === 'usdt' && rates.usdt > rates.bcv && rates.bcv > 0) {
        var real = c * rates.usdt / rates.bcv;
        out.push('costo real ' + AKS.usd(real) + ' → ganancia real ' + ((p - real) / p * 100).toFixed(1) + '%');
      }
      if (p < c) out.push('<span class="aks-bad">El precio es menor que el costo</span>');
    }
    $('qpHint').innerHTML = out.join(' · ');
  }
  function fromCostOrMargin() {
    var c = num(val('qpCost')), m = num(val('qpMargin'));
    if (c > 0 && m >= 0 && m < 100) setv('qpPrice', AKS.r2(c / (1 - m / 100)));
    hints();
  }
  function fromPrice() {
    var c = num(val('qpCost')), p = num(val('qpPrice'));
    if (p > 0 && c > 0) setv('qpMargin', AKS.r2((p - c) / p * 100));
    hints();
  }
  function checkCode() {
    var code = val('qpCode'), m = $('qpCodeMsg');
    if (!code) { m.textContent = ''; return true; }
    var n = AKS.norm(code), dup = (AKS.products || []).filter(function (p) {
      return AKS.norm(p.code) === n || String(p.altCodes || '').split(/[,;\n]+/).some(function (a) { return AKS.norm(a) === n; });
    })[0];
    if (dup) { m.innerHTML = '<span class="aks-bad">Ya existe: ' + esc(dup.name) + '</span>'; return false; }
    m.textContent = ''; return true;
  }

  function resetForm(keep) {
    ['qpCode', 'qpName', 'qpCost', 'qpPrice', 'qpStock', 'qpMin', 'qpPart', 'qpAlt', 'qpTerms'].forEach(function (i) { setv(i, ''); });
    if (!keep) {
      ['qpMargin', 'qpBrand', 'qpVType'].forEach(function (i) { setv(i, ''); });
      setv('qpCat', ''); fillSubs(); setv('qpPos', ''); setv('qpSide', ''); setv('qpCond', 'Nuevo');
      compat = []; renderChips();
    }
    $('qpCodeMsg').textContent = ''; $('qpHint').textContent = '';
    $('qpCode').focus();
  }

  async function saveQuick() {
    if (isCajero()) { say('Solo el dueño puede crear productos.', 'error'); return; }
    var code = val('qpCode'), name = val('qpName'), category = val('qpCat'), price = num(val('qpPrice'));
    if (!code) { say('Escribe o escanea el código', 'error'); $('qpCode').focus(); return; }
    if (!name) { say('Escribe el nombre del producto', 'error'); $('qpName').focus(); return; }
    if (!category) { say('Elige la categoría', 'error'); return; }
    if (!(price > 0)) { say('Escribe el precio de venta', 'error'); $('qpPrice').focus(); return; }
    if (!checkCode()) { say('Ese código ya existe en otro producto', 'error'); return; }
    var cost = num(val('qpCost')), stock = AKS.q(num(val('qpStock')));
    if (stock < 0 || cost < 0) { say('Costo y stock no pueden ser negativos', 'error'); return; }
    if (cost > 0 && price < cost && !confirm('El precio de venta es menor que el costo. ¿Guardar de todas formas?')) return;
    var btn = $('qpSave'); btn.disabled = true; btn.textContent = 'Guardando...';
    try {
      var db = AKS.db(), now = new Date().toISOString(), user = AKS.userLabel(), cur = val('qpCur') || 'usdt';
      var margin = price > 0 ? AKS.r2((price - cost) / price * 100) : 0;
      var ref = db.collection('products').doc(), sub = val('qpSub'), brand = val('qpBrand');
      var doc = {
        code: code, brand: brand, name: name, description: '', price: AKS.r2(price), discount: 0, stock: stock,
        category: category, subcategory: sub, recommended: false,
        attributes: { category: category, subcategory: sub, brand: brand, partNumber: val('qpPart'), position: val('qpPos'), side: val('qpSide'), condition: val('qpCond') || 'Nuevo' },
        specifications: [], compatibility: compat.map(function (c) { return { brand: c.brand, model: c.model, type: c.type || '', notes: '' }; }),
        searchTerms: val('qpTerms'), altCodes: val('qpAlt'), thumbnail: null, image: null, images: null, createdAt: now, updatedAt: now
      };
      if (val('qpMin') !== '') doc.minStock = num(val('qpMin'));
      var b = db.batch();
      b.set(ref, doc);
      b.set(db.collection('productCosts').doc(ref.id), { costPrice: cost, margin: margin, costCurrency: cur, updatedAt: now });
      b.set(db.collection('costHistory').doc(), { productId: ref.id, code: code, name: name, type: 'alta', refId: '', supplier: '', invoiceNumber: '',
        costBefore: 0, costAfter: cost, priceBefore: 0, priceAfter: AKS.r2(price), qty: 0, dateKey: now.slice(0, 10), createdAt: now, user: user });
      b.set(db.collection('stockMovements').doc(), { productId: ref.id, code: code, name: name, type: 'alta', qty: stock, stockBefore: 0, stockAfter: stock,
        refType: 'producto_rapido', refId: ref.id, createdAt: now, user: user });
      await b.commit();
      AKS.log('producto_creado', code + ' · ' + name, { productId: ref.id });
      AKS.products.push({ id: ref.id, code: code, name: name, brand: brand, category: category, partNumber: val('qpPart'), searchTerms: val('qpTerms'),
        altCodes: val('qpAlt'), warrantyDays: 0, compat: compat.map(function (c) { return c.brand + ' ' + c.model; }).join(' '),
        price: AKS.r2(price), discount: 0, stock: stock, minStock: val('qpMin') !== '' ? num(val('qpMin')) : 4, thumb: '' });
      lastSaved = ref.id;
      $('qpDone').innerHTML = '\u2714 Guardado: <strong>' + esc(code) + '</strong> · ' + esc(name) +
        ' — <a href="#" id="qpEditLast">editar para agregar fotos</a>';
      say('Producto guardado: ' + code, 'ok');
      resetForm($('qpKeep').checked);
      scheduleRefresh();
    } catch (e) {
      console.error(e);
      say('No se pudo guardar: ' + e.message, 'error');
    } finally { btn.disabled = false; btn.textContent = 'Guardar producto'; }
  }

  async function openQuick() {
    if (isCajero()) { $('qpCard').innerHTML = '<p class="aks-bad">Solo el dueño puede crear productos.</p>'; return; }
    try { await AKS.loadProducts(false); } catch (e) { /* ignorar */ }
    try {
      var c = await AKS.db().collection('settings').doc('catalogo').get();
      var data = c.exists ? c.data() : { categorias: [] };
      cat.categorias = data.categorias || [];
      cat.veh = unionVeh(data);
    } catch (e) { say('No se pudo leer el catálogo: ' + e.message, 'error'); }
    try {
      var b = await AKS.db().collection('settings').doc('bcvRate').get();
      var u = await AKS.db().collection('settings').doc('usdtRate').get();
      rates = { bcv: b.exists ? Number(b.data().value) || 0 : 0, usdt: u.exists ? Number(u.data().value) || 0 : 0 };
    } catch (e) { rates = { bcv: 0, usdt: 0 }; }
    fillCats(); renderChips(); hints();
    setTimeout(function () { var el = $('qpCode'); if (el) el.focus(); }, 150);
  }

  function bindQuick(root) {
    root.addEventListener('input', function (e) {
      var id = e.target.id;
      if (id === 'qpCost' || id === 'qpMargin') fromCostOrMargin();
      else if (id === 'qpPrice') fromPrice();
      else if (id === 'qpCode') checkCode();
    });
    root.addEventListener('change', function (e) {
      var id = e.target.id;
      if (id === 'qpCat') fillSubs();
      else if (id === 'qpVBrand') fillModels();
      else if (id === 'qpCur') hints();
      else if (id === 'qpCode') checkCode();
    });
    root.addEventListener('click', function (e) {
      var t = e.target, id = t.id;
      if (t.getAttribute && t.getAttribute('data-rm') !== null) { e.preventDefault(); compat.splice(parseInt(t.getAttribute('data-rm'), 10), 1); renderChips(); return; }
      if (id === 'qpScan') scanInto('qpCode');
      else if (id === 'qpSave') saveQuick();
      else if (id === 'qpClear') { if (confirm('¿Limpiar todos los campos?')) resetForm(false); }
      else if (id === 'qpVAdd') {
        var br = val('qpVBrand'), mo = val('qpVModel'), ty = val('qpVType');
        if (!br || !mo) { say('Elige marca y modelo', 'error'); return; }
        if (compat.some(function (c) { return c.brand === br && c.model === mo && lc(c.type) === lc(ty); })) { say('Ya agregado', 'error'); return; }
        compat.push({ brand: br, model: mo, type: ty }); setv('qpVType', ''); renderChips();
      } else if (id === 'qpEditLast') {
        e.preventDefault();
        if (typeof window.showSection === 'function') window.showSection('products');
        Promise.resolve(typeof window.loadProducts === 'function' ? window.loadProducts() : null).catch(function () {}).then(function () {
          if (typeof window.editProduct === 'function' && lastSaved) window.editProduct(lastSaved);
        });
      }
    });
    root.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.id !== 'qpVType') { e.preventDefault(); }
    });
  }

  // =====================================================================
  // 2) EDICIÓN RÁPIDA
  // =====================================================================
  var costs = {}, filter = 'all', shown = 100, rowsCache = [];

  function editHtml() {
    return '<h2 class="section-title">Edición rápida</h2>' +
      '<div class="alert-info">Cambia el <strong>precio</strong> o el <strong>stock</strong> directo en la lista: se guarda al salir del cuadro. ' +
      'Cada cambio queda en el historial. Con el filtro de stock bajo arma tu lista de reposición para el proveedor.</div>' +
      '<div class="admin-card"><div class="aks-inline">' +
      '<div class="form-group" style="flex:1;min-width:200px"><label>Buscar</label><input type="text" id="edQ" class="aks-search" placeholder="Nombre, código o marca" autocomplete="off"></div>' +
      '<button type="button" class="btn btn-secondary" id="edScan" aria-label="Escanear">\uD83D\uDCF7</button>' +
      '<div class="form-group"><label>Categoría</label><select id="edCat"><option value="">Todas</option></select></div></div>' +
      '<div class="aks-inline" id="edChips" style="margin:.6rem 0"></div>' +
      '<div class="aks-inline"><button type="button" class="btn btn-secondary" id="edWa">Compartir reposición por WhatsApp</button>' +
      '<button type="button" class="btn btn-secondary" id="edCopy">Copiar lista de reposición</button></div>' +
      '<div class="aks-muted" id="edCount" style="margin:.6rem 0"></div>' +
      '<div class="aks-wrap"><table class="aks-table"><thead><tr><th>Código</th><th>Producto</th><th>Precio $</th><th>Stock</th><th>Ganancia</th><th></th></tr></thead>' +
      '<tbody id="edBody"></tbody></table></div>' +
      '<div style="text-align:center;margin-top:.8rem"><button type="button" class="btn btn-secondary" id="edMore" style="display:none">Mostrar más</button></div></div>';
  }

  function chipDefs() {
    return [['all', 'Todos'], ['low', 'Stock bajo'], ['out', 'Agotados'], ['nophoto', 'Sin foto'], ['noprice', 'Sin precio'], ['nocost', 'Sin costo']];
  }
  function matches(p) {
    if (filter === 'low') return p.stock > 0 && p.stock <= p.minStock;
    if (filter === 'out') return p.stock <= 0;
    if (filter === 'nophoto') return !p.thumb;
    if (filter === 'noprice') return !(p.price > 0);
    if (filter === 'nocost') return !(costs[p.id] > 0);
    return true;
  }
  function renderChips2() {
    var list = AKS.products || [];
    $('edChips').innerHTML = chipDefs().map(function (c) {
      var n = list.filter(function (p) { var f = filter; filter = c[0]; var r = matches(p); filter = f; return r; }).length;
      return '<button type="button" class="btn btn-small ' + (filter === c[0] ? 'btn-primary' : 'btn-secondary') + '" data-f="' + c[0] + '">' + c[1] + (c[0] === 'all' ? '' : ' (' + n + ')') + '</button>';
    }).join('');
  }
  function currentRows() {
    var q = val('edQ'), c = val('edCat');
    var base = q ? AKS.searchProducts(q, 2000) : (AKS.products || []).slice();
    return base.filter(function (p) { return (!c || p.category === c) && matches(p); });
  }
  function marginTxt(p) {
    var c = costs[p.id], pr = AKS.effectivePrice(p);
    if (!(c > 0) || !(pr > 0)) return '<span class="aks-muted">-</span>';
    var m = (pr - c) / pr * 100;
    return '<span class="' + (m <= 0 ? 'aks-bad' : (m < 10 ? '' : 'aks-ok')) + '">' + m.toFixed(0) + '%</span>';
  }
  function renderRows() {
    rowsCache = currentRows();
    var part = rowsCache.slice(0, shown);
    $('edBody').innerHTML = part.map(function (p) {
      return '<tr data-id="' + esc(p.id) + '"><td>' + esc(p.code) + '</td><td><strong>' + esc(p.name) + '</strong><br><span class="aks-muted">' + esc(p.brand) +
        (p.category ? ' · ' + esc(p.category) : '') + '</span></td>' +
        '<td><input type="number" min="0" step="0.01" inputmode="decimal" data-k="price" value="' + p.price + '"></td>' +
        '<td><input type="number" min="0" step="any" inputmode="decimal" class="qty" data-k="stock" value="' + p.stock + '"></td>' +
        '<td data-m>' + marginTxt(p) + '</td><td data-s class="aks-muted"></td></tr>';
    }).join('') || '<tr><td colspan="6" class="aks-muted">No hay productos con ese filtro.</td></tr>';
    $('edCount').textContent = rowsCache.length + ' producto(s)' + (rowsCache.length > shown ? ' · mostrando ' + shown : '');
    $('edMore').style.display = rowsCache.length > shown ? '' : 'none';
    renderChips2();
  }

  async function saveRow(tr) {
    var id = tr.getAttribute('data-id'), p = (AKS.products || []).filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    var price = AKS.r2(num(tr.querySelector('[data-k="price"]').value)), stock = AKS.q(num(tr.querySelector('[data-k="stock"]').value));
    var st = tr.querySelector('[data-s]');
    if (price === p.price && stock === p.stock) return;
    if (!(price > 0)) { st.innerHTML = '<span class="aks-bad">Precio inválido</span>'; return; }
    if (stock < 0) { st.innerHTML = '<span class="aks-bad">Stock inválido</span>'; return; }
    if (costs[id] > 0 && price < costs[id] && !confirm('"' + p.name + '": el precio queda por debajo del costo. ¿Guardar?')) {
      tr.querySelector('[data-k="price"]').value = p.price; return;
    }
    st.textContent = 'Guardando...';
    try {
      var db = AKS.db(), ref = db.collection('products').doc(id), cref = db.collection('productCosts').doc(id);
      await db.runTransaction(async function (tx) {
        var s = await tx.get(ref), c = await tx.get(cref);
        if (!s.exists) throw new Error('El producto ya no existe');
        var d = s.data(), now = new Date().toISOString(), upd = { updatedAt: now };
        var oldPrice = Number(d.price) || 0, oldStock = Number(d.stock) || 0, cost = c.exists ? (Number(c.data().costPrice) || 0) : 0;
        if (price !== oldPrice) upd.price = price;
        if (stock !== oldStock) upd.stock = stock;
        if (upd.price === undefined && upd.stock === undefined) return;
        tx.update(ref, upd);
        if (upd.price !== undefined) {
          tx.set(db.collection('costHistory').doc(), { productId: id, code: d.code || '', name: d.name || '', type: 'precio_manual', refId: '',
            supplier: '', invoiceNumber: '', costBefore: cost, costAfter: cost, priceBefore: oldPrice, priceAfter: price, qty: 0,
            dateKey: now.slice(0, 10), createdAt: now, user: AKS.userLabel() });
        }
        if (upd.stock !== undefined) {
          AKS.movement(tx, { productId: id, code: d.code, name: d.name, type: 'ajuste_manual', qty: AKS.q(stock - oldStock),
            stockBefore: oldStock, stockAfter: stock, refType: 'edicion_rapida', refId: id });
        }
      });
      p.price = price; p.stock = stock;
      tr.querySelector('[data-m]').innerHTML = marginTxt(p);
      st.innerHTML = '<span class="aks-ok">\u2714 Guardado</span>';
      AKS.log('edicion_rapida', p.code + ' · precio ' + price + ' · stock ' + stock, { productId: id });
      scheduleRefresh();
      renderChips2();
    } catch (e) {
      console.error(e);
      st.innerHTML = '<span class="aks-bad">' + esc(e.message) + '</span>';
    }
  }

  function reorderText() {
    var low = (AKS.products || []).filter(function (p) { return p.stock <= p.minStock; })
      .sort(function (a, b) { return cmp(a.brand, b.brand) || cmp(a.name, b.name); }).slice(0, 120);
    if (!low.length) return '';
    var d = new Date(), t = 'Reposición - AKIRA MOTORS (' + AKS.fmtDate(AKS.dateKey(d)) + ')\n\n';
    low.forEach(function (p) { t += '- ' + p.code + ' · ' + p.name + (p.brand ? ' (' + p.brand + ')' : '') + ' — hay ' + p.stock + ', mínimo ' + p.minStock + '\n'; });
    return t + '\nPor favor confírmenme disponibilidad y precios.';
  }

  async function openEdit() {
    if (isCajero()) { $('edBody').innerHTML = '<tr><td colspan="6" class="aks-bad">Solo el dueño puede editar precios y stock.</td></tr>'; return; }
    try { await AKS.loadProducts(true); } catch (e) { say('No se pudieron cargar los productos: ' + e.message, 'error'); }
    try {
      var cs = await AKS.db().collection('productCosts').get(); costs = {};
      cs.forEach(function (d) { costs[d.id] = Number(d.data().costPrice) || 0; });
    } catch (e) { costs = {}; }
    var seen = {}, cl = [];
    (AKS.products || []).forEach(function (p) { if (p.category && !seen[p.category]) { seen[p.category] = 1; cl.push(p.category); } });
    cl.sort(cmp);
    var keep = val('edCat');
    $('edCat').innerHTML = '<option value="">Todas</option>' + cl.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('');
    setv('edCat', keep);
    shown = 100; renderRows();
  }

  function bindEdit(root) {
    var deb = 0;
    root.addEventListener('input', function (e) {
      if (e.target.id === 'edQ') { clearTimeout(deb); deb = setTimeout(function () { shown = 100; renderRows(); }, 250); }
    });
    root.addEventListener('change', function (e) {
      if (e.target.id === 'edCat') { shown = 100; renderRows(); }
      else if (e.target.getAttribute && e.target.getAttribute('data-k')) { var tr = e.target.closest('tr'); if (tr) saveRow(tr); }
    });
    root.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.getAttribute && e.target.getAttribute('data-k')) { e.preventDefault(); e.target.blur(); }
    });
    root.addEventListener('click', function (e) {
      var t = e.target, f = t.getAttribute && t.getAttribute('data-f');
      if (f) { filter = f; shown = 100; renderRows(); return; }
      if (t.id === 'edMore') { shown += 100; renderRows(); }
      else if (t.id === 'edScan') scanInto('edQ');
      else if (t.id === 'edWa' || t.id === 'edCopy') {
        var txt = reorderText();
        if (!txt) { say('No hay productos con stock bajo.', 'ok'); return; }
        if (t.id === 'edWa') window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank', 'noopener');
        else if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { say('Lista copiada', 'ok'); }, function () { say('No se pudo copiar', 'error'); });
      }
    });
  }

  AKS.init(function () {
    var r1 = AKS.addSection('rapido', quickHtml());
    if (r1) { bindQuick(r1); AKS.addMenuItem('Producto rápido', 'rapido', openQuick, 'inventario'); }
    var r2 = AKS.addSection('edicion', editHtml());
    if (r2) { bindEdit(r2); AKS.addMenuItem('Edición rápida', 'edicion', openEdit, 'inventario'); }
  });
})();
