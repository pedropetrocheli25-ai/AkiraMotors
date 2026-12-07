// assets/js/admin/facturas-fotos.js
// Fotos de las facturas de compra (hasta 3): tomar foto con la cámara o elegir de la galería.
// - En "Nueva factura de compra": se suben al momento y se guardan junto con la factura.
// - En "Facturas registradas > Ver": se pueden agregar o quitar fotos después.
// Usa el mismo almacenamiento que las fotos de productos (/api/subir-foto, con Cloudinary de respaldo).
(function () {
  'use strict';
  var AKS = window.AKS;
  if (!AKS || window.__aksFacFotos) return;
  window.__aksFacFotos = true;

  var MAX = 3, photos = [], uploading = 0, pending = null, detPid = '';

  function $(id) { return document.getElementById(id); }
  function val(id) { var e = $(id); return e ? String(e.value || '').trim() : ''; }
  function esc(s) { return AKS.esc(s); }
  function say(m, k) { if (typeof window.aksToast === 'function') window.aksToast(m, k); else alert(m); }
  function safeUrl(u) { return /^https:\/\/[^\s"'<>]+$/i.test(String(u || '')) ? u : ''; }

  // ---------- Foto -> WebP liviana (la factura lleva letra pequeña: hasta 1600 px) ----------
  function toWebp(file, maxW, quality) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, h = img.naturalHeight;
        if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('No se pudo convertir la foto')); }, 'image/webp', quality);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la foto')); };
      img.src = url;
    });
  }
  async function prepararFoto(file) {
    var tries = [[1600, 0.82], [1400, 0.7], [1100, 0.6]]; // el servidor acepta hasta 3 MB
    for (var i = 0; i < tries.length; i++) {
      var b = await toWebp(file, tries[i][0], tries[i][1]);
      if (b.size <= 2.8 * 1024 * 1024) return b;
    }
    throw new Error('La foto es demasiado pesada');
  }

  var cloudCfg = null;
  async function getCloudCfg() {
    if (cloudCfg) return cloudCfg;
    try {
      var s = await AKS.db().collection('settings').doc('adminSettings').get();
      var c = s.exists ? (s.data().cloudinary || {}) : {};
      if (c.cloudName && c.preset) cloudCfg = c;
    } catch (e) { console.warn('cloudinary cfg:', e.message); }
    return cloudCfg;
  }
  async function subirFoto(file) {
    var blob = await prepararFoto(file);
    var token = await firebase.auth().currentUser.getIdToken();
    var r = await fetch('/api/subir-foto', { method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/octet-stream' }, body: blob });
    var j = {};
    try { j = await r.json(); } catch (e) { /* sin cuerpo */ }
    if (r.ok && j.url) return j.url;
    if (r.status === 503 && j.code === 'no_config') {
      var cfg = await getCloudCfg();
      if (!cfg) throw new Error('No hay almacenamiento de fotos configurado (el mismo que usas para las fotos de productos).');
      var fd = new FormData();
      fd.append('file', blob, 'factura.webp');
      fd.append('upload_preset', cfg.preset);
      fd.append('folder', 'akira/facturas');
      var r2 = await fetch('https://api.cloudinary.com/v1_1/' + encodeURIComponent(cfg.cloudName) + '/image/upload', { method: 'POST', body: fd });
      var j2 = await r2.json();
      if (!r2.ok || !j2.secure_url) throw new Error((j2.error && j2.error.message) || 'Error de Cloudinary');
      return j2.secure_url;
    }
    throw new Error(j.error || 'Error al subir la foto');
  }

  // ---------- Nueva factura: bloque de fotos ----------
  var THUMB = 'width:92px;height:92px;object-fit:cover;border-radius:8px;border:1px solid #ddd';
  var XBTN = 'position:absolute;top:-6px;right:-6px;width:24px;height:24px;border-radius:50%;border:0;background:#c0392b;color:#fff;cursor:pointer;line-height:1;min-height:0;padding:0';

  function injectUi() {
    var notes = $('aksC-notes');
    if (!notes || $('aksF-box') || !notes.closest) return;
    var grp = notes.closest('.form-group');
    if (!grp || !grp.parentNode) return;
    var box = document.createElement('div');
    box.className = 'form-group';
    box.id = 'aksF-box';
    box.innerHTML = '<label>Fotos de la factura (opcional, hasta 3)</label>' +
      '<div class="aks-inline"><button type="button" class="btn btn-secondary" id="aksF-cam">\uD83D\uDCF7 Tomar foto</button>' +
      '<button type="button" class="btn btn-secondary" id="aksF-gal">Elegir de la galería</button></div>' +
      '<div id="aksF-photos" style="display:flex;gap:.6rem;flex-wrap:wrap;margin-top:.6rem"></div>' +
      '<div id="aksF-msg" class="aks-muted"></div>';
    grp.parentNode.insertBefore(box, grp.nextSibling);
    renderPhotos();
  }

  function ensureInputs() {
    if ($('aksF-fcam')) return;
    var h = document.createElement('div');
    h.style.display = 'none';
    h.innerHTML = '<input type="file" id="aksF-fcam" accept="image/*" capture="environment">' +
      '<input type="file" id="aksF-fgal" accept="image/*" multiple>' +
      '<input type="file" id="aksF-fdet" accept="image/*">';
    document.body.appendChild(h);
    h.addEventListener('change', function (e) {
      var id = e.target.id, files = e.target.files;
      if (id === 'aksF-fcam' || id === 'aksF-fgal') addPhotos(files);
      else if (id === 'aksF-fdet') addToPurchase(files && files[0]);
      e.target.value = ''; // permite elegir la misma foto otra vez
    });
  }

  function renderPhotos() {
    var box = $('aksF-photos');
    if (!box) return;
    box.innerHTML = photos.map(function (u, i) {
      return '<div style="position:relative"><a href="' + esc(u) + '" target="_blank" rel="noopener">' +
        '<img src="' + esc(u) + '" alt="Foto de la factura ' + (i + 1) + '" style="' + THUMB + '"></a>' +
        '<button type="button" data-aksf="rm" data-i="' + i + '" aria-label="Quitar foto" style="' + XBTN + '">&times;</button></div>';
    }).join('');
    var m = $('aksF-msg');
    if (m) m.textContent = uploading ? 'Subiendo ' + uploading + ' foto(s)...' : (photos.length ? photos.length + ' de ' + MAX + ' fotos' : '');
    var full = photos.length + uploading >= MAX;
    ['aksF-cam', 'aksF-gal'].forEach(function (id) { var b = $(id); if (b) b.disabled = full; });
  }

  async function addPhotos(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    for (var i = 0; i < files.length; i++) {
      if (photos.length + uploading >= MAX) { say('Máximo ' + MAX + ' fotos por factura', 'error'); break; }
      var f = files[i];
      if (f.type && !/^image\//.test(f.type)) continue;
      if (f.size > 25 * 1024 * 1024) { say('La foto "' + f.name + '" pesa demasiado', 'error'); continue; }
      uploading++; renderPhotos();
      try {
        var url = await subirFoto(f);
        if (safeUrl(url)) photos.push(url);
      } catch (e) {
        console.error('Foto de factura:', e);
        say('No se pudo subir la foto: ' + e.message, 'error');
      } finally { uploading--; renderPhotos(); }
    }
  }

  // ---------- Enganche con el guardado de la factura ----------
  // 1) Al pulsar "Guardar factura" se recuerda qué factura es y qué fotos tiene.
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || t.id !== 'aksC-save') return;
    if (uploading) {
      e.stopImmediatePropagation(); e.preventDefault();
      say('Espera a que termine de subirse la foto de la factura', 'error');
      return;
    }
    pending = { key: AKS.norm(val('aksC-supplier')), inv: val('aksC-invoice'), photos: photos.slice(0, MAX) };
  }, true);

  // 2) Cuando el sistema avisa que la factura se guardó, se le adjuntan las fotos.
  var prevAlert = window.alert;
  window.alert = function (m) {
    prevAlert.apply(this, arguments);
    if (pending && /^Factura guardada/.test(String(m))) onSaved();
  };

  async function onSaved() {
    var p = pending; pending = null;
    if (!p || !p.photos.length) return;
    try {
      var q = await AKS.db().collection('purchases').where('supplierKey', '==', p.key).where('invoiceNumber', '==', p.inv).get();
      var found = null;
      q.forEach(function (d) {
        var x = d.data();
        if (x.status !== 'voided' && (!found || String(x.createdAt) > String(found.data().createdAt))) found = d;
      });
      if (!found) { say('La factura se guardó, pero no pude adjuntar las fotos. Agrégalas desde "Ver".', 'error'); return; }
      await found.ref.update({ photos: p.photos });
      AKS.log('factura_foto', p.photos.length + ' foto(s) en la factura ' + p.inv, { purchaseId: found.id });
      photos = []; renderPhotos();
      say('Fotos guardadas en la factura', 'ok');
    } catch (e) {
      console.error(e);
      say('La factura se guardó, pero no se pudieron adjuntar las fotos: ' + e.message, 'error');
    }
  }

  // ---------- Facturas registradas: ver, agregar y quitar fotos ----------
  function renderDetail(id, list, voided) {
    var row = $('aksC-d-' + id);
    if (!row) return;
    var host = row.querySelector('.aks-detail') || row.firstChild;
    if (!host || !host.insertBefore) return;
    var g = $('aksF-det-' + id);
    if (!g) { g = document.createElement('div'); g.id = 'aksF-det-' + id; g.style.margin = '.5rem 0'; host.insertBefore(g, host.firstChild ? host.firstChild.nextSibling : null); }
    var ph = (list || []).map(safeUrl).filter(Boolean);
    var h = '<strong>Fotos de la factura</strong> <span class="aks-muted">(' + ph.length + ' de ' + MAX + ')</span>' +
      '<div style="display:flex;gap:.6rem;flex-wrap:wrap;margin-top:.4rem;align-items:flex-start">';
    ph.forEach(function (u, i) {
      h += '<div style="position:relative"><a href="' + esc(u) + '" target="_blank" rel="noopener"><img src="' + esc(u) +
        '" alt="Foto de la factura ' + (i + 1) + '" loading="lazy" style="' + THUMB + '"></a>' +
        '<button type="button" data-aksf="rmdet" data-id="' + esc(id) + '" data-i="' + i + '" aria-label="Quitar foto" style="' + XBTN + '">&times;</button></div>';
    });
    if (ph.length < MAX && !voided) h += '<button type="button" class="btn btn-secondary btn-small" data-aksf="add" data-id="' + esc(id) + '">\uD83D\uDCF7 Agregar foto</button>';
    if (!ph.length && voided) h += '<span class="aks-muted">Sin fotos</span>';
    g.innerHTML = h + '</div>';
  }

  async function loadDetail(id) {
    try {
      var d = await AKS.db().collection('purchases').doc(id).get();
      if (d.exists) renderDetail(id, d.data().photos || [], d.data().status === 'voided');
    } catch (e) { console.warn('Fotos de factura:', e.message); }
  }

  async function addToPurchase(file) {
    if (!detPid || !file) return;
    var id = detPid, ref = AKS.db().collection('purchases').doc(id);
    try {
      var cur = ((await ref.get()).data() || {}).photos || [];
      if (cur.length >= MAX) { say('Esta factura ya tiene ' + MAX + ' fotos', 'error'); return; }
      var url; uploading++;
      try { url = await subirFoto(file); } finally { uploading--; }
      var fresh = ((await ref.get()).data() || {}).photos || [];
      if (fresh.length >= MAX) { say('Esta factura ya tiene ' + MAX + ' fotos', 'error'); return; }
      await ref.update({ photos: fresh.concat([url]) });
      AKS.log('factura_foto', 'Foto agregada a la factura ' + id, { purchaseId: id });
      say('Foto agregada a la factura', 'ok');
      loadDetail(id);
    } catch (e) { console.error(e); say('No se pudo agregar la foto: ' + e.message, 'error'); }
  }

  async function removeFromPurchase(id, i) {
    if (!confirm('¿Quitar esta foto de la factura?')) return;
    var ref = AKS.db().collection('purchases').doc(id);
    try {
      var cur = ((await ref.get()).data() || {}).photos || [];
      cur.splice(i, 1);
      await ref.update({ photos: cur });
      AKS.log('factura_foto', 'Foto quitada de la factura ' + id, { purchaseId: id });
      loadDetail(id);
    } catch (e) { say('No se pudo quitar la foto: ' + e.message, 'error'); }
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.getAttribute) return;
    var a = t.getAttribute('data-aksf');
    if (a === 'rm') { photos.splice(parseInt(t.getAttribute('data-i'), 10), 1); renderPhotos(); }
    else if (a === 'add') { detPid = t.getAttribute('data-id'); var f = $('aksF-fdet'); if (f) f.click(); }
    else if (a === 'rmdet') removeFromPurchase(t.getAttribute('data-id'), parseInt(t.getAttribute('data-i'), 10));
    else if (t.id === 'aksF-cam') { var c = $('aksF-fcam'); if (c) c.click(); }
    else if (t.id === 'aksF-gal') { var g = $('aksF-fgal'); if (g) g.click(); }
    else if (t.getAttribute('data-act') === 'detail') {
      // el sistema abre o cierra el detalle; si quedó abierto, se cargan sus fotos
      var id = t.getAttribute('data-id');
      setTimeout(function () { var row = $('aksC-d-' + id); if (row && row.style.display !== 'none') loadDetail(id); }, 50);
    }
  });

  // ---------- Arranque ----------
  ensureInputs();
  injectUi();
  var pend = false;
  new MutationObserver(function () {
    if (pend) return;
    pend = true;
    requestAnimationFrame(function () { pend = false; injectUi(); });
  }).observe(document.body, { childList: true, subtree: true });
})();
