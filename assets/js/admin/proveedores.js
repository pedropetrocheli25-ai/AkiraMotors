// assets/js/admin/proveedores.js
// Directorio de proveedores: WhatsApp, condiciones, cuánto se les ha comprado y cuánto se les debe.
// Los datos de compras salen de las facturas (se juntan por el nombre del proveedor).
(function () {
  'use strict';
  var AKS = window.AKS;
  if (!AKS || window.__aksProv) return;
  window.__aksProv = true;

  function $(id) { return document.getElementById(id); }
  function val(id) { var e = $(id); return e ? String(e.value || '').trim() : ''; }
  function setv(id, v) { var e = $(id); if (e) e.value = v; }
  function esc(s) { return AKS.esc(s); }
  function say(m, k) { if (typeof window.aksToast === 'function') window.aksToast(m, k); else alert(m); }
  function isCajero() { return AKS.role === 'cajero'; }
  var CUR = { usdt: 'USDT', usd: 'Dólares', bs: 'Bolívares' };

  var list = [], stats = {}, editing = '';

  function html() {
    return '<h2 class="section-title">Proveedores</h2>' +
      '<div class="alert-info">Tu directorio de proveedores: WhatsApp, condiciones, cuánto les has comprado y cuánto les debes. ' +
      'Para que se junten los datos, el nombre debe ser el mismo que escribes en las facturas de compra.</div>' +
      '<div class="admin-card"><h3 id="pvTitle">Nuevo proveedor</h3>' +
      '<div class="form-row-3">' +
      '<div class="form-group"><label>Nombre *</label><input type="text" id="pvName" maxlength="80" placeholder="Ej: Repuestos Orinoco"></div>' +
      '<div class="form-group"><label>WhatsApp / teléfono</label><input type="tel" id="pvPhone" inputmode="tel" maxlength="20" placeholder="04141234567"></div>' +
      '<div class="form-group"><label>Moneda habitual</label><select id="pvCur"><option value="usdt">USDT</option><option value="usd">Dólares ($)</option><option value="bs">Bolívares</option></select></div>' +
      '</div><div class="form-group"><label>Qué vende / condiciones</label>' +
      '<input type="text" id="pvNotes" maxlength="200" placeholder="Ej: frenos y suspensión, 8 días de crédito, entrega en tienda"></div>' +
      '<div class="aks-inline"><button type="button" class="btn btn-primary" id="pvSave">Guardar proveedor</button>' +
      '<button type="button" class="btn btn-secondary" id="pvCancel" style="display:none">Cancelar edición</button></div></div>' +
      '<div class="admin-card"><h3>Mis proveedores</h3>' +
      '<div class="form-group" style="max-width:300px"><input type="text" id="pvQ" class="aks-search" placeholder="Buscar..." autocomplete="off"></div>' +
      '<div id="pvList" class="aks-muted">Cargando...</div></div>';
  }

  function waNumber(raw) {
    var d = String(raw || '').replace(/\D/g, '');
    if (/^04\d{9}$/.test(d)) return '58' + d.slice(1);
    return d;
  }
  function waLink(p) {
    var n = waNumber(p.phone);
    if (!n) return '';
    return 'https://wa.me/' + n + '?text=' + encodeURIComponent('Hola, soy de Akira Motors. Quisiera consultar disponibilidad y precios de repuestos.');
  }

  async function load() {
    var db = AKS.db();
    try {
      var d = await db.collection('settings').doc('proveedores').get();
      list = d.exists ? (d.data().list || []) : [];
    } catch (e) { list = []; say('No se pudo leer el directorio: ' + e.message, 'error'); }
    stats = {};
    try {
      var ps = await db.collection('purchases').orderBy('createdAt', 'desc').limit(500).get();
      ps.forEach(function (x) {
        var p = x.data();
        if (p.status === 'voided') return;
        var k = AKS.norm(p.supplier || '');
        if (!k) return;
        var s = stats[k] || (stats[k] = { name: p.supplier, total: 0, n: 0, debt: 0, last: '' });
        s.total += Number(p.totalUsd) || 0; s.n++;
        if (p.paymentStatus === 'pending') s.debt += Number(p.totalUsd) || 0;
        if (String(p.invoiceDate || '') > s.last) s.last = p.invoiceDate;
      });
    } catch (e) { /* sin permiso o sin facturas */ }
    render();
  }

  function render() {
    var q = AKS.norm(val('pvQ')), rows = [], seen = {};
    list.forEach(function (p) {
      var k = AKS.norm(p.name), s = stats[k] || { total: 0, n: 0, debt: 0, last: '' };
      seen[k] = 1;
      rows.push({ p: p, s: s, ficha: true });
    });
    Object.keys(stats).forEach(function (k) {
      if (!seen[k]) rows.push({ p: { id: '', name: stats[k].name, phone: '', notes: '', cur: '' }, s: stats[k], ficha: false });
    });
    rows = rows.filter(function (r) { return !q || AKS.norm(r.p.name + ' ' + (r.p.notes || '')).indexOf(q) !== -1; });
    rows.sort(function (a, b) { return b.s.total - a.s.total; });
    if (!rows.length) { $('pvList').innerHTML = '<div class="aks-muted">Todavía no hay proveedores. Agrega el primero arriba.</div>'; return; }
    $('pvList').innerHTML = '<div class="aks-wrap"><table class="aks-table"><thead><tr><th>Proveedor</th><th>Contacto</th><th>Comprado</th><th>Deuda</th><th>Última factura</th><th></th></tr></thead><tbody>' +
      rows.map(function (r) {
        var p = r.p, s = r.s, w = waLink(p);
        return '<tr><td><strong>' + esc(p.name) + '</strong>' + (r.ficha ? '' : ' <span class="aks-muted">(sin ficha)</span>') +
          (p.notes ? '<br><span class="aks-muted">' + esc(p.notes) + '</span>' : '') +
          (p.cur ? '<br><span class="aks-muted">Paga en ' + esc(CUR[p.cur] || p.cur) + '</span>' : '') + '</td>' +
          '<td>' + (p.phone ? esc(p.phone) : '<span class="aks-muted">-</span>') + '</td>' +
          '<td>' + AKS.usd(s.total) + '<br><span class="aks-muted">' + s.n + ' factura(s)</span></td>' +
          '<td class="' + (s.debt > 0 ? 'aks-bad' : '') + '">' + (s.debt > 0 ? AKS.usd(s.debt) : '-') + '</td>' +
          '<td>' + (s.last ? esc(AKS.fmtDate(s.last)) : '-') + '</td><td>' +
          (w ? '<a class="btn btn-secondary btn-small" href="' + esc(w) + '" target="_blank" rel="noopener">WhatsApp</a> ' : '') +
          (r.ficha
            ? '<button type="button" class="btn btn-secondary btn-small" data-pv="edit" data-id="' + esc(p.id) + '">Editar</button> ' +
              '<button type="button" class="btn btn-danger btn-small" data-pv="del" data-id="' + esc(p.id) + '">Quitar</button>'
            : '<button type="button" class="btn btn-secondary btn-small" data-pv="fill" data-name="' + esc(p.name) + '">Crear ficha</button>') +
          '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  async function persist(msg) {
    await AKS.db().collection('settings').doc('proveedores').set({ list: list, updatedAt: new Date().toISOString() });
    AKS.log('proveedor', msg);
    render();
  }

  function resetForm() {
    editing = '';
    ['pvName', 'pvPhone', 'pvNotes'].forEach(function (i) { setv(i, ''); });
    setv('pvCur', 'usdt');
    $('pvTitle').textContent = 'Nuevo proveedor';
    $('pvCancel').style.display = 'none';
  }

  async function save() {
    if (isCajero()) { say('Solo el dueño puede cambiar el directorio.', 'error'); return; }
    var name = val('pvName');
    if (!name) { say('Escribe el nombre del proveedor', 'error'); $('pvName').focus(); return; }
    var dup = list.filter(function (p) { return AKS.norm(p.name) === AKS.norm(name) && p.id !== editing; })[0];
    if (dup) { say('Ya existe un proveedor con ese nombre', 'error'); return; }
    var item = { id: editing || ('p' + Date.now().toString(36)), name: name, phone: val('pvPhone'), notes: val('pvNotes'), cur: val('pvCur') || 'usdt' };
    var i = list.findIndex(function (p) { return p.id === item.id; });
    if (i >= 0) list[i] = item; else list.push(item);
    try { await persist((i >= 0 ? 'Editado: ' : 'Nuevo: ') + name); say('Proveedor guardado: ' + name, 'ok'); resetForm(); }
    catch (e) { say('No se pudo guardar: ' + e.message, 'error'); }
  }

  function bind(root) {
    var deb = 0;
    root.addEventListener('input', function (e) { if (e.target.id === 'pvQ') { clearTimeout(deb); deb = setTimeout(render, 200); } });
    root.addEventListener('click', async function (e) {
      var t = e.target, a = t.getAttribute && t.getAttribute('data-pv');
      if (t.id === 'pvSave') save();
      else if (t.id === 'pvCancel') resetForm();
      else if (a === 'edit') {
        var p = list.filter(function (x) { return x.id === t.getAttribute('data-id'); })[0];
        if (!p) return;
        editing = p.id; setv('pvName', p.name); setv('pvPhone', p.phone || ''); setv('pvNotes', p.notes || ''); setv('pvCur', p.cur || 'usdt');
        $('pvTitle').textContent = 'Editar proveedor'; $('pvCancel').style.display = '';
        $('pvName').focus();
      } else if (a === 'fill') { resetForm(); setv('pvName', t.getAttribute('data-name')); $('pvPhone').focus(); }
      else if (a === 'del') {
        var id = t.getAttribute('data-id'), q = list.filter(function (x) { return x.id === id; })[0];
        if (!q || !confirm('¿Quitar a "' + q.name + '" del directorio? Sus facturas no se borran.')) return;
        list = list.filter(function (x) { return x.id !== id; });
        try { await persist('Quitado: ' + q.name); } catch (er) { say('No se pudo quitar: ' + er.message, 'error'); }
      }
    });
  }

  // En Compras, el cuadro "Proveedor" también sugiere los del directorio
  document.addEventListener('focusin', function (e) {
    if (!e.target || e.target.id !== 'aksC-supplier') return;
    var dl = $('aksC-suppliers');
    if (!dl || !list.length) return;
    var have = {};
    Array.prototype.forEach.call(dl.querySelectorAll('option'), function (o) { have[AKS.norm(o.value)] = 1; });
    list.forEach(function (p) {
      if (have[AKS.norm(p.name)]) return;
      var o = document.createElement('option'); o.value = p.name; dl.appendChild(o);
    });
  });
  // El directorio se lee una vez al iniciar (no solo al abrir la pantalla), para sugerir en Compras
  setTimeout(function () {
    AKS.db().collection('settings').doc('proveedores').get().then(function (d) { if (d.exists && !list.length) list = d.data().list || []; }).catch(function () {});
  }, 4000);

  AKS.init(function () {
    var root = AKS.addSection('proveedores', html());
    if (!root) return;
    bind(root);
    AKS.addMenuItem('Proveedores', 'proveedores', function () {
      if (isCajero()) { $('pvList').innerHTML = '<span class="aks-bad">Solo el dueño puede ver los proveedores.</span>'; return; }
      return load();
    }, 'inventario');
  });
})();
