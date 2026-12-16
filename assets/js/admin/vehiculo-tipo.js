// assets/js/admin/vehiculo-tipo.js
// Auto y Moto separados en el catálogo: cada marca de vehículo tiene su tipo (Auto o Moto).
// Se guarda en catalogo.tipos = { yamaha: 'moto', chevrolet: 'auto' } (la tienda lo puede leer).
(function () {
  'use strict';
  if (typeof catalogo === 'undefined' || window.__aksTipoVeh) return;
  window.__aksTipoVeh = true;

  function $(id) { return document.getElementById(id); }
  function lc(s) { return String(s == null ? '' : s).toLowerCase().trim(); }
  function tipos() {
    if (!catalogo.tipos || typeof catalogo.tipos !== 'object') catalogo.tipos = {};
    return catalogo.tipos;
  }
  // 'auto' por defecto; solo las marcas marcadas como moto son motos
  window.aksTipoDe = function (marca) { return tipos()[lc(marca)] === 'moto' ? 'moto' : 'auto'; };

  var OPTS = '<option value="auto">\uD83D\uDE97 Auto</option><option value="moto">\uD83C\uDFCD\uFE0F Moto</option>';
  var STY = 'padding:.25rem .4rem;border:1px solid #ccc;border-radius:6px;font-size:.8rem;margin:0 .5rem;background:#fff';

  async function setTipo(marca, t) {
    tipos()[lc(marca)] = t;
    try { await window.saveCatalogo(); } catch (e) { console.error('Tipo de vehículo:', e); }
  }

  function decorate() {
    var U = window.__vehU || [];
    document.querySelectorAll('#catalogoEditor .brand-block').forEach(function (b, i) {
      var v = U[i], head = b.querySelector('.brand-block-header');
      if (!v || !head || head.querySelector('.tipo-sel')) return;
      var sel = document.createElement('select');
      sel.className = 'tipo-sel';
      sel.title = 'Tipo de vehículo de esta marca';
      sel.style.cssText = STY;
      sel.innerHTML = OPTS;
      sel.value = window.aksTipoDe(v.marca);
      sel.addEventListener('change', function () { setTipo(v.marca, sel.value); });
      head.insertBefore(sel, head.querySelector('button'));
    });
    var inp = $('vehNewMarca');
    if (inp && !$('vehNewTipo')) {
      var s2 = document.createElement('select');
      s2.id = 'vehNewTipo';
      s2.title = 'Tipo de la marca nueva';
      s2.style.cssText = STY;
      s2.innerHTML = OPTS;
      inp.parentNode.insertBefore(s2, inp.nextSibling);
    }
  }

  var origRender = window.renderCatalogo;
  if (typeof origRender === 'function') {
    window.renderCatalogo = function () {
      var r = origRender.apply(this, arguments);
      decorate();
      return r;
    };
  }

  // Al agregar una marca nueva se guarda con el tipo elegido
  var origAdd = window.vehAgregarMarca;
  if (typeof origAdd === 'function') {
    window.vehAgregarMarca = function () {
      var inp = $('vehNewMarca'), name = inp ? inp.value.trim() : '', s = $('vehNewTipo');
      var exists = (window.__vehU || []).some(function (v) { return lc(v.marca) === lc(name); });
      if (name && s && !exists) tipos()[lc(name)] = s.value;
      return origAdd.apply(this, arguments);
    };
  }

  decorate();
})();
