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
