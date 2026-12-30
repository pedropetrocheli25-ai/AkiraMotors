// assets/js/admin/escaner.js
// Escáner de códigos de barras con la cámara del teléfono (Chrome en Android).
// - Botón 📷 dentro de los buscadores (Caja, Compras, Conteo, Etiquetas, Cotizaciones, Productos)
// - Botón flotante "Consulta rápida": escaneas un producto y ves precio, stock y acciones
// Funciona con el lector del navegador (BarcodeDetector). Si el navegador no lo trae, queda
// la opción de escribir el código. Los lectores USB/Bluetooth siguen funcionando como siempre.
(function () {
  'use strict';
  if (window.__aksScanner) return;
  window.__aksScanner = true;

  var FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'codabar', 'qr_code', 'data_matrix'];
  var st = { ov: null, stream: null, detector: null, timer: 0, onCode: null, continuous: false, last: '', lastAt: 0, torch: false, ac: null, gen: 0 };

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function norm(s) {
    return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
  }
  function say(m, kind) {
    if (typeof window.aksToast === 'function') window.aksToast(m, kind);
  }

  // Producto por código exacto (código principal o códigos alternos separados por coma, punto y coma o espacio)
  function findByCode(code) {
    var AKS = window.AKS, n = norm(code);
    if (!AKS || !AKS.products || !n) return null;
    var list = AKS.products, i, p;
    for (i = 0; i < list.length; i++) { if (norm(list[i].code) === n) return list[i]; }
    for (i = 0; i < list.length; i++) {
      p = list[i];
      if (String(p.altCodes || '').split(/[,;\n]+/).some(function (c) { return norm(c) === n; })) return p;
    }
    return null;
  }

  function beep() {
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      var c = st.ac || (st.ac = new C()), o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = 1000; g.gain.value = 0.15;
      o.connect(g); g.connect(c.destination); o.start();
      setTimeout(function () { try { o.stop(); } catch (e) { /* ignorar */ } }, 90);
    } catch (e) { /* sin sonido */ }
  }

  function css() {
    if ($('aksScanCss')) return;
    var s = document.createElement('style');
    s.id = 'aksScanCss';
    s.textContent =
      '.aks-scanwrap{position:relative;display:block}' +
      '.aks-scan-btn{position:absolute;right:6px;top:50%;transform:translateY(-50%);border:1px solid #FF6B1A;' +
      'background:#fff;color:#FF6B1A;border-radius:8px;width:40px;height:34px;font-size:1.1rem;line-height:1;cursor:pointer;padding:0;min-height:0!important}' +
      '.aks-scan-btn.in-bar{position:static;transform:none;border-radius:0;border:0;border-left:1px solid #dfe5ec;height:auto;width:44px}' +
      '#aksScanFab{position:fixed;right:14px;bottom:14px;z-index:1300;width:56px;height:56px;border-radius:50%;border:0;' +
      'background:#FF6B1A;color:#fff;font-size:1.6rem;box-shadow:0 4px 14px rgba(0,0,0,.35);cursor:pointer;min-height:0!important}' +
      '@media(max-width:700px){#aksScanFab{bottom:76px}}' +
      '@media print{#aksScanFab,.aks-scan-btn{display:none!important}}';
    document.head.appendChild(s);
  }

  function overlay() {
    if (st.ov) return st.ov;
    var ov = document.createElement('div');
    ov.id = 'aksScan';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-label', 'Escanear código de barras');
    ov.style.cssText = 'position:fixed;inset:0;z-index:100001;background:#000;display:none;flex-direction:column;font-family:Arial,sans-serif;color:#fff';
    ov.innerHTML =
      '<div style="display:flex;align-items:center;gap:.6rem;padding:.7rem .9rem;background:#111">' +
      '<strong id="aksScanTitle" style="flex:1">Escanear código de barras</strong>' +
      '<button type="button" id="aksScanMode" style="padding:.5rem .8rem;border-radius:8px;border:1px solid #666;background:#222;color:#fff"></button>' +
      '<button type="button" id="aksScanTorch" style="display:none;padding:.5rem .8rem;border-radius:8px;border:1px solid #666;background:#222;color:#fff">Linterna</button>' +
      '<button type="button" id="aksScanClose" style="padding:.5rem .9rem;border-radius:8px;border:0;background:#dc3545;color:#fff;font-weight:700">Cerrar</button></div>' +
      '<div style="position:relative;flex:1;min-height:0;background:#000">' +
      '<video id="aksScanVideo" playsinline muted autoplay style="width:100%;height:100%;object-fit:cover"></video>' +
      '<div id="aksScanFrame" style="position:absolute;left:8%;right:8%;top:30%;height:32%;border:3px solid #FF6B1A;border-radius:12px;box-shadow:0 0 0 9999px rgba(0,0,0,.35);pointer-events:none"></div></div>' +
      '<div style="padding:.7rem .9rem;background:#111">' +
      '<div id="aksScanMsg" style="min-height:1.3rem;font-size:.95rem;margin-bottom:.5rem">Apunta la cámara al código de barras.</div>' +
      '<div style="display:flex;gap:.5rem"><input id="aksScanManual" type="text" placeholder="O escribe el código" autocomplete="off" ' +
      'style="flex:1;padding:.7rem;font-size:16px;border-radius:8px;border:0;color:#000">' +
      '<button type="button" id="aksScanOk" style="padding:.7rem 1rem;background:#FF6B1A;color:#fff;border:0;border-radius:8px;font-weight:700">OK</button></div></div>';
    document.body.appendChild(ov);
    ov.querySelector('#aksScanClose').onclick = close;
    ov.querySelector('#aksScanOk').onclick = manual;
    ov.querySelector('#aksScanTorch').onclick = toggleTorch;
    ov.querySelector('#aksScanMode').onclick = function () { st.continuous = !st.continuous; modeLabel(); };
    ov.querySelector('#aksScanManual').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); manual(); }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && st.ov && st.ov.style.display !== 'none') close();
    });
    st.ov = ov;
    return ov;
  }

  function setMsg(m) { var e = $('aksScanMsg'); if (e) e.textContent = m; }
  function modeLabel() { var b = $('aksScanMode'); if (b) b.textContent = st.continuous ? 'Continuo' : '1 lectura'; }

  function manual() {
    var inp = $('aksScanManual'), v = inp ? inp.value.trim() : '';
    if (!v) return;
    st.last = ''; // el código escrito a mano siempre se procesa
    handle(v);
    if (inp) inp.value = '';
  }

  function handle(code) {
    if (!code) return;
    var now = Date.now();
    if (code === st.last && now - st.lastAt < 2500) return; // evita leer el mismo código varias veces seguidas
    st.last = code; st.lastAt = now;
    beep();
    if (navigator.vibrate) { try { navigator.vibrate(60); } catch (e) { /* ignorar */ } }
    var res = '';
    try { res = st.onCode ? (st.onCode(code) || '') : ''; } catch (e) { console.error('Escáner:', e); }
    // en modo continuo sigue abierto aunque la cámara no esté disponible (código escrito a mano)
    if (st.continuous) setMsg('✔ ' + code + (res ? ' — ' + res : ''));
    else {
      close();
      if (res) say(res.charAt(0).toUpperCase() + res.slice(1), /no existe|no encontr/i.test(res) ? 'error' : 'ok');
    }
  }

  // gen identifica la apertura actual: cerrar o reabrir invalida todo lo pendiente
  function loop(my) {
    if (my !== st.gen || !st.stream) return;
    st.timer = setTimeout(async function () {
      if (my !== st.gen || !st.stream) return;
      try {
        var v = $('aksScanVideo');
        if (st.detector && v && v.readyState >= 2) {
          var codes = await st.detector.detect(v);
          if (my !== st.gen) return;
          if (codes && codes.length) handle(String(codes[0].rawValue || '').trim());
        }
      } catch (e) { /* fotograma sin código */ }
      loop(my);
    }, 160);
  }

  async function toggleTorch() {
    try {
      var tr = st.stream && st.stream.getVideoTracks()[0];
      if (!tr) return;
      st.torch = !st.torch;
      await tr.applyConstraints({ advanced: [{ torch: st.torch }] });
    } catch (e) { st.torch = false; }
  }

  function killTracks(stream) {
    if (stream) stream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) { /* ignorar */ } });
  }

  async function start() {
    stopStream();
    var my = st.gen;
    var video = $('aksScanVideo');
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
      setMsg('Este navegador no permite usar la cámara aquí. Escribe el código abajo.');
      return;
    }
    if (!('BarcodeDetector' in window)) {
      setMsg('Este navegador no puede leer códigos con la cámara. Usa Chrome en Android, un lector Bluetooth/USB, o escribe el código abajo.');
      return;
    }
    try {
      var formats = FORMATS;
      if (window.BarcodeDetector.getSupportedFormats) {
        var sup = await window.BarcodeDetector.getSupportedFormats();
        if (my !== st.gen) return;
        var f = FORMATS.filter(function (x) { return sup.indexOf(x) !== -1; });
        formats = f.length ? f : sup;
      }
      st.detector = new window.BarcodeDetector({ formats: formats });
    } catch (e) { st.detector = null; }
    if (my !== st.gen) return;
    if (!st.detector) { setMsg('No se pudo iniciar el lector de códigos. Escribe el código abajo.'); return; }
    var stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false
      });
    } catch (e) {
      if (my !== st.gen) return;
      setMsg(e && e.name === 'NotAllowedError'
        ? 'Permiso de cámara denegado. Actívalo en el candado junto a la dirección de la página y vuelve a intentar.'
        : 'No se pudo abrir la cámara: ' + (e && e.message ? e.message : e));
      return;
    }
    if (my !== st.gen) { killTracks(stream); return; } // se cerró o reabrió mientras pedía permiso
    st.stream = stream;
    video.srcObject = stream;
    try { await video.play(); } catch (e) { /* ignorar */ }
    if (my !== st.gen) return;
    try {
      var tr = stream.getVideoTracks()[0], caps = tr && tr.getCapabilities ? tr.getCapabilities() : {};
      $('aksScanTorch').style.display = caps && caps.torch ? '' : 'none';
    } catch (e) { /* sin linterna */ }
    setMsg(st.continuous ? 'Escanea uno tras otro. Pulsa Cerrar al terminar.' : 'Apunta la cámara al código de barras.');
    loop(my);
  }

  function stopStream() {
    st.gen++;
    clearTimeout(st.timer);
    killTracks(st.stream);
    st.stream = null; st.torch = false;
    var v = $('aksScanVideo');
    if (v) { try { v.pause(); } catch (e) { /* ignorar */ } v.srcObject = null; }
  }

  function close() {
    stopStream();
    if (st.ov) st.ov.style.display = 'none';
  }

  // opts: { title, continuous, onCode(code) -> texto opcional }
  function open(opts) {
    opts = opts || {};
    css();
    var ov = overlay();
    st.onCode = opts.onCode || null;
    st.continuous = !!opts.continuous;
    st.last = ''; st.lastAt = 0;
    $('aksScanTitle').textContent = opts.title || 'Escanear código de barras';
    modeLabel();
    setMsg('Abriendo la cámara...');
    $('aksScanTorch').style.display = 'none';
    ov.style.display = 'flex';
    start();
  }

  // ---------- Buscadores que reciben el código ----------
  // modo: caja (agrega a la factura) | lista (busca y elige el producto) | filtro | campo
  var TARGETS = {
    'aksK-search': { modo: 'caja' },
    'aksC-search': { modo: 'lista' },
    'aksC-hsearch': { modo: 'lista' },
    'aksE-q': { modo: 'lista' },
    'aksCot-q': { modo: 'lista' },
    'aksN-q': { modo: 'filtro' },
    'adminProductSearch': { modo: 'filtro' },
    'productCode': { modo: 'campo' },
    'productAltCodes': { modo: 'campo', agregar: true }
  };

  function fire(inp, type) { inp.dispatchEvent(new Event(type, { bubbles: true })); }

  function resultsBox(inp) {
    var w = inp.closest ? inp.closest('.aks-scanwrap') : null;
    var el = (w || inp).nextElementSibling;
    return el && el.classList && el.classList.contains('aks-results') ? el : null;
  }

  function run(id, inp) {
    var t = TARGETS[id], title = 'Escanear código de barras';
    if (t.modo === 'caja') {
      var bar = document.querySelector('#section-caja [data-mode="barcode"]');
      if (bar && !bar.classList.contains('on')) bar.click(); // modo "Código": avisa si el código no existe
      title = 'Escanear para la factura';
    }
    open({
      title: title,
      continuous: false,
      onCode: function (code) {
        var p = findByCode(code);
        if (t.modo === 'caja') {
          inp.value = p ? p.code : code; // la Caja compara el código tal como está guardado
          inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
          return p ? (p.stock > 0 ? 'agregado: ' + p.name : 'sin existencia: ' + p.name) : 'no existe en el inventario';
        }
        if (t.modo === 'lista') {
          inp.value = p ? p.code : code; fire(inp, 'input');
          var box = resultsBox(inp), el = null;
          if (box) {
            if (p) el = box.querySelector('.aks-result[data-id="' + p.id + '"]');
            if (!el) { var all = box.querySelectorAll('.aks-result'); if (all.length === 1) el = all[0]; }
          }
          if (el) { el.click(); if (st.continuous) { inp.value = ''; fire(inp, 'input'); } return p ? 'agregado: ' + p.name : 'listo'; }
          return p ? p.name : 'no encontré ese código';
        }
        if (t.modo === 'filtro') { inp.value = p ? p.code : code; fire(inp, 'input'); return ''; }
        // campo del formulario de producto
        if (t.agregar && inp.value.trim()) {
          var have = inp.value.split(/[,;\n]+/).map(norm);
          if (have.indexOf(norm(code)) === -1) inp.value = inp.value.replace(/[,;\s]+$/, '') + ', ' + code;
        } else { inp.value = code; }
        fire(inp, 'input'); fire(inp, 'change');
        if (id === 'productCode' && p) say('Ese código ya lo tiene: ' + p.name, 'error');
        return '';
      }
    });
  }

  function attach() {
    Object.keys(TARGETS).forEach(function (id) {
      var inp = $(id);
      if (!inp || inp.getAttribute('data-scan') || !inp.parentNode) return;
      inp.setAttribute('data-scan', '1');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'aks-scan-btn';
      btn.title = 'Escanear código de barras con la cámara';
      btn.setAttribute('aria-label', 'Escanear código de barras con la cámara');
      btn.textContent = '\uD83D\uDCF7';
      if (TARGETS[id].modo === 'caja') {
        btn.className += ' in-bar';
        inp.parentNode.insertBefore(btn, inp.nextSibling);
      } else {
        var wrap = document.createElement('span');
        wrap.className = 'aks-scanwrap';
        inp.parentNode.insertBefore(wrap, inp);
        wrap.appendChild(inp);
        wrap.appendChild(btn);
        inp.style.paddingRight = '52px';
      }
      btn.addEventListener('click', function () { run(id, inp); });
    });
  }

  // ---------- Consulta rápida (botón flotante) ----------
  function panel(html) {
    var old = $('aksQuick'); if (old) old.remove();
    var m = document.createElement('div');
    m.id = 'aksQuick';
    m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:100002;display:flex;align-items:center;justify-content:center;padding:1rem';
    m.innerHTML = '<div style="background:#fff;border-radius:14px;padding:1.1rem;max-width:420px;width:100%;font-family:Arial,sans-serif;max-height:90vh;overflow:auto">' + html + '</div>';
    m.addEventListener('click', function (e) { if (e.target === m) m.remove(); });
    document.body.appendChild(m);
    return m;
  }

  async function quick(code) {
    var AKS = window.AKS;
    try { if (AKS && (!AKS.products || !AKS.products.length)) await AKS.loadProducts(true); } catch (e) { /* ignorar */ }
    var p = findByCode(code);
    if (!p) {
      var m0 = panel('<h3 style="margin:0 0 .4rem">Código sin producto</h3>' +
        '<p style="margin:0 0 .8rem;color:#555">No hay ningún producto con el código <strong>' + esc(code) + '</strong>.</p>' +
        '<div style="display:flex;gap:.5rem"><button id="aksQx" style="flex:1;padding:.7rem">Cerrar</button>' +
        '<button id="aksQn" style="flex:1;padding:.7rem;background:#FF6B1A;color:#fff;border:0;font-weight:700;border-radius:8px">Crear producto con este código</button></div>');
      m0.querySelector('#aksQx').onclick = function () { m0.remove(); };
      m0.querySelector('#aksQn').onclick = function () {
        m0.remove();
        if (typeof window.showSection === 'function') window.showSection('products');
        if (typeof window.openAddProductModal === 'function') window.openAddProductModal();
        setTimeout(function () { var c = $('productCode'); if (c) { c.value = code; fire(c, 'input'); } }, 60);
      };
      return;
    }
    var rate = 0, cost = null;
    try { rate = await AKS.getRate(false); } catch (e) { /* sin tasa */ }
    var price = AKS.effectivePrice(p);
    if (AKS.role !== 'cajero') {
      try { var cs = await AKS.db().collection('productCosts').doc(p.id).get(); if (cs.exists) cost = Number(cs.data().costPrice) || 0; } catch (e) { /* sin permiso */ }
    }
    var low = p.stock <= 0 ? '#dc3545' : (p.stock <= p.minStock ? '#b45309' : '#198754');
    var m = panel('<div style="color:#777;font-size:.8rem">' + esc(p.code) + (p.brand ? ' · ' + esc(p.brand) : '') + '</div>' +
      '<h3 style="margin:.2rem 0 .6rem">' + esc(p.name) + '</h3>' +
      '<div style="font-size:1.6rem;font-weight:800;color:#FF6B1A">' + AKS.usd(price) + '</div>' +
      (rate ? '<div style="color:#777;margin-bottom:.4rem">' + AKS.bs(price * rate) + '</div>' : '') +
      '<div style="font-weight:700;color:' + low + ';margin:.4rem 0">Stock: ' + p.stock + (p.stock <= 0 ? ' (agotado)' : (p.stock <= p.minStock ? ' (bajo)' : '')) + '</div>' +
      (cost !== null ? '<div style="color:#555;font-size:.9rem">Costo: ' + AKS.usd(cost) + (price > 0 ? ' · ganancia ' + ((price - cost) / price * 100).toFixed(0) + '%' : '') + '</div>' : '') +
      (p.partNumber ? '<div style="color:#555;font-size:.9rem">OEM: ' + esc(p.partNumber) + '</div>' : '') +
      '<div style="display:flex;gap:.5rem;margin-top:.9rem"><button id="aksQx" style="flex:1;padding:.7rem">Cerrar</button>' +
      '<button id="aksQe" style="flex:1;padding:.7rem;background:#111;color:#fff;border:0;border-radius:8px;font-weight:700">Editar producto</button></div>');
    m.querySelector('#aksQx').onclick = function () { m.remove(); };
    m.querySelector('#aksQe').onclick = async function () {
      m.remove();
      if (typeof window.showSection === 'function') window.showSection('products');
      try { if (typeof window.loadProducts === 'function') await window.loadProducts(); } catch (e) { /* ignorar */ }
      if (typeof window.editProduct === 'function') window.editProduct(p.id);
    };
  }

  function fab() {
    if ($('aksScanFab')) return;
    var b = document.createElement('button');
    b.id = 'aksScanFab'; b.type = 'button';
    b.title = 'Consulta rápida: escanea un producto';
    b.setAttribute('aria-label', 'Consulta rápida: escanear un producto');
    b.textContent = '\uD83D\uDCF7';
    b.addEventListener('click', function () {
      var inCaja = document.querySelector('#section-caja.active'), cinp = $('aksK-search');
      if (inCaja && cinp) { run('aksK-search', cinp); return; }
      open({ title: 'Consulta rápida de producto', onCode: function (code) { quick(code); return ''; } });
    });
    document.body.appendChild(b);
  }

  // Módulos que dependen del panel ya cargado
  function extras() {
    ['correcciones', 'puente-telefono'].forEach(function (n) {
      var s = document.createElement('script');
      s.src = 'assets/js/admin/' + n + '.js?v=1';
      s.async = false;
      document.body.appendChild(s);
    });
  }

  function init() {
    css();
    attach();
    fab();
    extras();
    // La cámara se apaga al ocultar la página o cerrar la sesión
    document.addEventListener('visibilitychange', function () { if (document.hidden) close(); });
    window.addEventListener('pagehide', close);
    if (window.firebase && firebase.auth) firebase.auth().onAuthStateChanged(function (u) { if (!u) close(); });
    var pend = false;
    new MutationObserver(function () {
      if (pend) return;
      pend = true;
      requestAnimationFrame(function () { pend = false; attach(); });
    }).observe(document.body, { childList: true, subtree: true });
  }

  window.aksScan = { open: open, close: close, findByCode: findByCode, quick: quick };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
