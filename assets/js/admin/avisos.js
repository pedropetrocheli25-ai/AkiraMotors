// assets/js/admin/avisos.js
// Avisos para el dueño: tasa desactualizada y respaldo semanal.
(function () {
  'use strict';
  var AKS = window.AKS;
  if (!AKS) { console.error('avisos.js: falta sistema-core.js'); return; }

  async function check() {
    if (AKS.role === 'cajero') return;
    try {
      var today = AKS.dateKey(), dow = new Date().getDay();
      var s = await AKS.db().collection('settings').doc('bcvRate').get();
      var upd = s.exists ? s.data().updatedAt : '';
      if (!upd) AKS.alertBar('tasa', 'Aún no hay tasa BCV registrada. Configúrala en Tasa BCV.');
      else if (dow !== 0 && AKS.dateKey(new Date(upd)) < today) {
        AKS.alertBar('tasa', 'La tasa BCV no se ha actualizado hoy (última: ' + AKS.fmtDateTime(upd) + '). Los precios en Bs pueden estar desactualizados.');
      }
    } catch (e) { /* sin permiso o sin red */ }
    try {
      var v = localStorage.getItem('aks_last_backup') || '';
      var days = v ? (Date.now() - new Date(v).getTime()) / 86400000 : 999;
      if (days > 7) AKS.alertBar('respaldo', v ? 'Hace ' + Math.floor(days) + ' días que no descargas un respaldo. Hazlo en Ajustes → Respaldo de datos.' : 'Todavía no has descargado ningún respaldo en este equipo. Hazlo en Ajustes → Respaldo de datos.');
    } catch (e) { /* ignorar */ }
  }
  AKS.init(function () { setTimeout(check, 6000); });
})();

// ------------------------------------------------------------
// Compatibilidad vehicular con 3 cuadros: Marca / Modelo / Tipo
// Ej.: Chevrolet · Optra · Design   |   Mitsubishi · Lancer · CB1
// Agrega el cuadro "Tipo" al formulario de producto y lo guarda
// en cada vehículo compatible (campo "type"). Es opcional.
// ------------------------------------------------------------
(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function typeInput() { return document.getElementById('compatTypeInput'); }

  // Sugerencias: los tipos que ya usaste en otros productos
  function refreshTypes() {
    var dl = document.getElementById('compatTypeList');
    if (!dl) return;
    var seen = {};
    try {
      (products || []).forEach(function (p) {
        (p.compatibility || []).forEach(function (c) {
          if (c.type) seen[c.type] = 1;
        });
      });
    } catch (e) { /* sin productos cargados todavía */ }
    dl.innerHTML = Object.keys(seen).sort(function (a, b) {
      return a.localeCompare(b, 'es');
    }).map(function (t) { return '<option value="' + esc(t) + '">'; }).join('');
  }

  function injectField() {
    if (typeInput()) return;
    var model = document.getElementById('compatModelSelect');
    if (!model || !model.closest) return;
    var group = model.closest('.form-group');
    if (!group || !group.parentNode) return;
    var g = document.createElement('div');
    g.className = 'form-group';
    g.innerHTML = '<label>Tipo</label>' +
      '<input type="text" id="compatTypeInput" list="compatTypeList" maxlength="40" ' +
      'placeholder="Ej: Design, CB1, GLS" autocomplete="off">' +
      '<datalist id="compatTypeList"></datalist>';
    group.insertAdjacentElement('afterend', g);
    group.parentNode.className = 'form-row-3';
    refreshTypes();
  }

  window.addCompatibility = function () {
    var marca = document.getElementById('compatBrandSelect').value;
    var modelo = document.getElementById('compatModelSelect').value;
    var tipo = (typeInput() ? typeInput().value : '').trim();
    if (!marca || !modelo) { alert('Selecciona marca y modelo'); return; }
    var existe = currentCompatibility.some(function (c) {
      return c.brand === marca && c.model === modelo &&
        String(c.type || '').toLowerCase() === tipo.toLowerCase();
    });
    if (existe) { alert('Ya agregado'); return; }
    currentCompatibility.push({ brand: marca, model: modelo, type: tipo, notes: '' });
    if (typeInput()) typeInput().value = '';
    window.renderCompatibility();
  };

  window.renderCompatibility = function () {
    var c = document.getElementById('compatibilityContainer');
    if (!c) return;
    refreshTypes();
    if (currentCompatibility.length === 0) {
      c.innerHTML = '<div style="color:#999;font-size:0.85rem;">Sin vehículos</div>';
      return;
    }
    var html = '';
    currentCompatibility.forEach(function (x, i) {
      html += '<div style="background:white;padding:0.6rem;border-radius:8px;' +
        'margin-bottom:0.4rem;border:1px solid #eee;display:flex;' +
        'justify-content:space-between;align-items:center;">' +
        '<div><strong>' + esc(x.brand) + ' ' + esc(x.model) +
        (x.type ? ' ' + esc(x.type) : '') + '</strong></div>' +
        '<button type="button" class="btn btn-small" onclick="removeCompatibility(' + i + ')"' +
        ' style="background:#999;color:white;">×</button></div>';
    });
    c.innerHTML = html;
  };

  // Al abrir "Agregar producto" el cuadro Tipo empieza vacío
  var openAdd = window.openAddProductModal;
  if (typeof openAdd === 'function') {
    window.openAddProductModal = function () {
      var r = openAdd.apply(this, arguments);
      if (typeInput()) typeInput().value = '';
      refreshTypes();
      return r;
    };
  }

  injectField();
})();

// ------------------------------------------------------------
// Descripción: ya no se pide en el formulario de producto (los datos
// van en atributos, especificaciones y compatibilidad). El cuadro se
// oculta y deja de ser obligatorio. Los productos que ya tienen
// descripción la conservan, y la tienda solo la muestra si existe.
// ------------------------------------------------------------
(function () {
  'use strict';
  var d = document.getElementById('productDescription');
  if (!d) return;
  d.required = false;
  var g = d.closest ? d.closest('.form-group') : null;
  if (g) g.style.display = 'none';
})();

// ------------------------------------------------------------
// Catálogo: los vehículos (marca → modelos) se cargan UNA sola vez y
// valen para todas las categorías (se copian a cada una al guardar).
// Productos: filtro por subcategoría (ej: Estopera / Empacadura).
// ------------------------------------------------------------
(function () {
  'use strict';
  if (typeof catalogo === 'undefined') return;
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function lc(s) { return String(s == null ? '' : s).toLowerCase().trim(); }
  function cmp(a, b) { return String(a).localeCompare(String(b), 'es', { numeric: true, sensitivity: 'base' }); }

  // El catálogo en sí y cada categoría guardan una copia de la lista de vehículos
  function holders() { return [catalogo].concat(catalogo.categorias || []); }
  function eachHolder(fn) {
    holders().forEach(function (h) { if (!Array.isArray(h.vehiculos)) h.vehiculos = []; fn(h); });
  }

  // Une todas las listas en una sola (sin repetir marcas ni modelos)
  function unionVeh() {
    var out = [], idx = {};
    holders().forEach(function (h) {
      (h.vehiculos || []).forEach(function (v) {
        var k = lc(v && v.marca);
        if (!k) return;
        var o = idx[k];
        if (!o) { o = idx[k] = { marca: String(v.marca).trim(), modelos: [] }; out.push(o); }
        (v.modelos || []).forEach(function (m) {
          var mk = lc(m);
          if (mk && !o.modelos.some(function (x) { return lc(x) === mk; })) o.modelos.push(String(m).trim());
        });
      });
    });
    out.sort(function (a, b) { return cmp(a.marca, b.marca); });
    out.forEach(function (o) { o.modelos.sort(cmp); });
    return out;
  }
  function syncVeh() {
    var u = unionVeh();
    holders().forEach(function (h) {
      h.vehiculos = u.map(function (v) { return { marca: v.marca, modelos: v.modelos.slice() }; });
    });
  }
  function needsSync() {
    var s = JSON.stringify(unionVeh());
    return holders().some(function (h) { return JSON.stringify(h.vehiculos || []) !== s; });
  }

  // Cada vez que se guarda el catálogo, todas las categorías (también las nuevas) quedan con los mismos vehículos
  var origSave = window.saveCatalogo;
  if (typeof origSave === 'function') {
    window.saveCatalogo = async function () {
      syncVeh();
      return origSave.apply(this, arguments);
    };
  }

  window.vehAgregarMarca = async function () {
    var inp = $('vehNewMarca'), nombre = inp ? inp.value.trim() : '';
    if (!nombre) return;
    if (unionVeh().some(function (v) { return lc(v.marca) === lc(nombre); })) { alert('Esa marca ya existe'); return; }
    eachHolder(function (h) { h.vehiculos.push({ marca: nombre, modelos: [] }); });
    inp.value = '';
    await window.saveCatalogo();
  };
  window.vehEliminarMarca = async function (i) {
    var v = (window.__vehU || [])[i];
    if (!v) return;
    if (!confirm('¿Eliminar la marca "' + v.marca + '" y todos sus modelos de TODAS las categorías?\n' +
      '(Los productos que ya la tengan en su compatibilidad no se borran.)')) return;
    eachHolder(function (h) {
      h.vehiculos = h.vehiculos.filter(function (x) { return lc(x.marca) !== lc(v.marca); });
    });
    await window.saveCatalogo();
  };
  window.vehAgregarModelo = async function (i) {
    var v = (window.__vehU || [])[i];
    if (!v) return;
    var inp = $('vehNewModel-' + i), nombre = inp ? inp.value.trim() : '';
    if (!nombre) return;
    if (v.modelos.some(function (m) { return lc(m) === lc(nombre); })) { alert('Ese modelo ya existe'); return; }
    eachHolder(function (h) {
      var b = h.vehiculos.filter(function (x) { return lc(x.marca) === lc(v.marca); })[0];
      if (!b) { b = { marca: v.marca, modelos: [] }; h.vehiculos.push(b); }
      if (!Array.isArray(b.modelos)) b.modelos = [];
      b.modelos.push(nombre);
    });
    inp.value = '';
    await window.saveCatalogo();
  };
  window.vehEliminarModelo = async function (i, mi) {
    var v = (window.__vehU || [])[i], m = v && v.modelos[mi];
    if (!m) return;
    if (!confirm('¿Eliminar el modelo "' + m + '" de ' + v.marca + ' en todas las categorías?')) return;
    eachHolder(function (h) {
      h.vehiculos.forEach(function (b) {
        if (lc(b.marca) === lc(v.marca)) b.modelos = (b.modelos || []).filter(function (x) { return lc(x) !== lc(m); });
      });
    });
    await window.saveCatalogo();
  };

  // Pantalla del catálogo: un solo bloque de vehículos + las categorías con sus subcategorías
  window.renderCatalogo = function () {
    var container = $('catalogoEditor');
    if (!container) return;
    var U = unionVeh();
    window.__vehU = U;
    var html = '<div class="cat-card"><div class="cat-header"><div class="cat-name">' +
      'Vehículos (para todas las categorías)</div></div><div class="cat-block">' +
      '<div style="color:#666;font-size:.85rem;margin-bottom:.6rem">Cárgalos aquí una sola vez (marca → modelos). ' +
      'Todas las categorías los usan, incluidas las que crees después.</div>';
    if (!U.length) html += '<p style="color:#666;margin-bottom:.6rem">Todavía no hay vehículos. Agrega una marca.</p>';
    U.forEach(function (v, i) {
      html += '<div class="brand-block"><div class="brand-block-header"><span>' + esc(v.marca) + '</span>' +
        '<button onclick="vehEliminarMarca(' + i + ')">×</button></div><div class="chip-list">';
      v.modelos.forEach(function (m, mi) {
        html += '<span class="chip">' + esc(m) + '<button onclick="vehEliminarModelo(' + i + ',' + mi + ')">×</button></span>';
      });
      html += '</div><div class="inline-add"><input type="text" id="vehNewModel-' + i + '" placeholder="Nuevo modelo">' +
        '<button class="btn btn-small btn-primary" onclick="vehAgregarModelo(' + i + ')">+ Modelo</button></div></div>';
    });
    html += '<div class="inline-add"><input type="text" id="vehNewMarca" placeholder="Nueva marca">' +
      '<button class="btn btn-small btn-primary" onclick="vehAgregarMarca()">+ Marca</button></div></div></div>';

    var cats = catalogo.categorias || [];
    if (!cats.length) html += '<p style="text-align:center;color:#666;padding:2rem;">No hay categorías.</p>';
    cats.forEach(function (cat, ci) {
      html += '<div class="cat-card"><div class="cat-header"><div class="cat-name">' + esc(cat.nombre) + '</div>' +
        '<div class="cat-controls">' +
        '<button class="alt" onclick="moverCategoria(' + ci + ',-1)">↑</button>' +
        '<button class="alt" onclick="moverCategoria(' + ci + ',1)">↓</button>' +
        '<button onclick="renombrarCategoria(' + ci + ')">✏️</button>' +
        '<button class="gray" onclick="eliminarCategoria(' + ci + ')">×</button></div></div>' +
        '<div class="cat-block"><div class="cat-block-title">Subcategorías</div><div class="chip-list">';
      (cat.subcategorias || []).forEach(function (sub, si) {
        html += '<span class="chip">' + esc(sub) + '<button onclick="eliminarSubcategoria(' + ci + ',' + si + ')">×</button></span>';
      });
      html += '</div><div class="inline-add"><input type="text" id="newSub-' + ci + '" placeholder="Nueva subcategoría">' +
        '<button class="btn btn-small btn-primary" onclick="agregarSubcategoria(' + ci + ')">+ Agregar</button></div></div></div>';
    });
    container.innerHTML = html;

    // Si alguna categoría quedó con otra lista (por ejemplo una recién creada), se iguala una vez
    if (!window.__vehSyncing && needsSync()) {
      window.__vehSyncing = true;
      Promise.resolve(window.saveCatalogo()).catch(function () { /* sin permiso */ }).then(function () {
        window.__vehSyncing = false;
      });
    }
  };

  var intro = document.querySelector('#section-catalogo .alert-info');
  if (intro) {
    intro.textContent = 'Aquí defines la estructura de tu tienda: las categorías con sus subcategorías, y los vehículos ' +
      '(marca → modelos), que se cargan una sola vez y los usan todas las categorías.';
  }

  // ---------- Productos: filtro por subcategoría ----------
  function refreshSubs() {
    var sel = $('filterProdSub');
    if (!sel) return;
    var catEl = $('filterProdCategory'), catV = catEl ? catEl.value : '';
    var keep = sel.value, counts = {}, subs = [], seen = {};
    var prods = (typeof products !== 'undefined' && products) || [];
    prods.forEach(function (p) {
      if (p.subcategory && (!catV || p.category === catV)) counts[p.subcategory] = (counts[p.subcategory] || 0) + 1;
    });
    (catalogo.categorias || []).forEach(function (c) {
      if (catV && c.nombre !== catV) return;
      (c.subcategorias || []).forEach(function (s) { if (!seen[s]) { seen[s] = 1; subs.push(s); } });
    });
    subs.sort(cmp);
    sel.innerHTML = '<option value="">Todas</option>' + subs.map(function (s) {
      return '<option value="' + esc(s) + '">' + esc(s) + ' (' + (counts[s] || 0) + ')</option>';
    }).join('');
    sel.value = subs.indexOf(keep) !== -1 ? keep : '';
  }

  function injectSubFilter() {
    var cat = $('filterProdCategory');
    if (!cat || $('filterProdSub') || !cat.closest) return;
    var grp = cat.closest('.form-group');
    if (!grp || !grp.parentNode) return;
    var g = document.createElement('div');
    g.className = 'form-group';
    g.style.margin = '0';
    g.innerHTML = '<label>Subcategoría</label><select id="filterProdSub"><option value="">Todas</option></select>';
    grp.insertAdjacentElement('afterend', g);
    grp.parentNode.classList.add('has-sub');
    var st = document.createElement('style');
    st.textContent = '.filters-bar.has-sub{grid-template-columns:2fr 1fr 1fr 1fr 1fr auto}' +
      '@media (max-width:768px){.filters-bar.has-sub{grid-template-columns:1fr}}';
    document.head.appendChild(st);
    refreshSubs();
  }

  var origApply = window.applyProductFilters;
  if (typeof origApply === 'function') {
    window.applyProductFilters = function () {
      origApply.apply(this, arguments);
      var sel = $('filterProdSub'), sub = sel ? sel.value : '';
      if (!sub) return;
      filteredProductsCache = filteredProductsCache.filter(function (p) { return p.subcategory === sub; });
      renderAdminProducts();
      renderProductsPagination();
    };
  }
  var origClear = window.clearProductFilters;
  if (typeof origClear === 'function') {
    window.clearProductFilters = function () {
      var s = $('filterProdSub');
      if (s) s.value = '';
      var r = origClear.apply(this, arguments);
      refreshSubs();
      return r;
    };
  }
  var origPop = window.populateAllFilters;
  if (typeof origPop === 'function') {
    window.populateAllFilters = function () {
      var r = origPop.apply(this, arguments);
      refreshSubs();
      return r;
    };
  }
  var origLoad = window.loadProducts;
  if (typeof origLoad === 'function') {
    window.loadProducts = async function () {
      var r = await origLoad.apply(this, arguments);
      refreshSubs();
      return r;
    };
  }
  document.addEventListener('change', function (e) {
    if (!e.target) return;
    if (e.target.id === 'filterProdCategory') {
      var s = $('filterProdSub');
      if (s) s.value = '';
      refreshSubs();
      window.applyProductFilters();
    } else if (e.target.id === 'filterProdSub') {
      window.applyProductFilters();
    }
  });
  injectSubFilter();
})();

// ------------------------------------------------------------
// Carga las mejoras del panel: primero los avisos sin bloqueo y atajos,
// después el escáner de códigos de barras con la cámara.
// ------------------------------------------------------------
(function () {
  ['mejoras.js', 'escaner.js'].forEach(function (f) {
    var s = document.createElement('script');
    s.src = 'assets/js/admin/' + f + '?v=1';
    s.async = false;
    s.onerror = function () { console.warn('No se pudo cargar ' + f); };
    document.body.appendChild(s);
  });
})();
