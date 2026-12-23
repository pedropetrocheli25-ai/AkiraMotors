// assets/js/admin/precios-cliente.js
// Precios por tipo de cliente: Detal (precio de lista), Taller y Mayorista (descuento % sobre la lista).
// - Pantalla "Precios por cliente": el dueño define los % y marca qué clientes son de taller o mayoristas.
// - En la Caja: al elegir a un cliente de taller/mayorista, los precios de la factura se ajustan solos.
//   Un producto que ya tiene una oferta mejor conserva esa oferta, y nunca se baja del costo.
//   Si el cajero cambia un precio a mano, ese precio no se toca.
(function () {
  'use strict';
  var AKS = window.AKS;
  if (!AKS || window.__aksPrecCli) return;
  window.__aksPrecCli = true;

  function $(id) { return document.getElementById(id); }
  function val(id) { var e = $(id); return e ? String(e.value || '').trim() : ''; }
  function esc(s) { return AKS.esc(s); }
  function say(m, k) { if (typeof window.aksToast === 'function') window.aksToast(m, k); else alert(m); }
  function normDoc(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function digits(s) { return String(s || '').replace(/\D/g, ''); }

  var NAMES = { taller: 'Taller', mayorista: 'Mayorista' };
  var pct = { taller: 0, mayorista: 0 };
  var tiered = [];     // clientes con precio especial: {id, name, doc, phone, tier}
  var costs = null;    // costo por producto (para no vender por debajo)
  var costsTried = false;
  var applying = false;

  // ---------------------------------------------------------------- datos
  async function loadConfig() {
    try {
      var d = await AKS.db().collection('settings').doc('preciosCliente').get();
      var x = d.exists ? d.data() : {};
      pct.taller = Math.min(90, Math.max(0, Number(x.taller) || 0));
      pct.mayorista = Math.min(90, Math.max(0, Number(x.mayorista) || 0));
    } catch (e) { /* sin configuración todavía */ }
  }
  async function loadTiered() {
    try {
      var q = await AKS.db().collection('clients').where('tier', 'in', ['taller', 'mayorista']).get();
      tiered = [];
      q.forEach(function (d) {
        var c = d.data();
        tiered.push({ id: d.id, name: c.name || '', doc: c.doc || '', phone: c.phone || '', tier: c.tier });
      });
    } catch (e) { console.warn('Clientes con precio especial:', e && e.message); }
  }
  async function loadCosts() {
    if (costs || costsTried) return;
    costsTried = true;
    try {
      var cs = await AKS.db().collection('productCosts').get();
      costs = {};
      cs.forEach(function (d) { costs[d.id] = Number(d.data().costPrice) || 0; });
      apply();
    } catch (e) { costs = null; }
  }

  function findClient(doc, phone) {
    var d = normDoc(doc), dd = digits(doc), ph = digits(phone);
    for (var i = 0; i < tiered.length; i++) {
      var c = tiered[i];
      if (d && (normDoc(c.doc) === d || (dd.length >= 5 && digits(c.doc) === dd))) return c;
      if (ph.length >= 10 && digits(c.phone) === ph) return c;
    }
    return null;
  }

  // ---------------------------------------------------------------- Caja
  function badge(c, p) {
    var host = $('aksK-cres');
    if (!host) return;
    var b = $('aksTier');
    if (!b) {
      host.insertAdjacentHTML('afterend', '<div id="aksTier" style="font-size:.8rem;font-weight:700;margin-top:.2rem"></div>');
      b = $('aksTier');
    }
    if (!b) return;
    b.style.color = '#0f8f7e';
    b.textContent = c && p > 0 ? 'Cliente ' + NAMES[c.tier] + ': ' + p + '% menos que el precio de lista' : '';
  }

  function apply() {
    if (applying || !AKS.caja || !AKS.caja.getCart || !$('aksK-lines')) return;
    var c = findClient(val('aksK-cdoc'), val('aksK-cphone')), tier = c ? c.tier : '';
    var p = tier ? (pct[tier] || 0) : 0;
    badge(c, p);
    if (p > 0 && costs === null) loadCosts();
    var cart = AKS.caja.getCart(), changed = false;
    cart.forEach(function (l, i) {
      if (l.override) return; // precio editado a mano: no se toca
      if (l._list === undefined) l._list = l.basePrice;
      var np = l._list;
      if (p > 0) {
        var prod = (AKS.products || []).filter(function (x) { return x.id === l.productId; })[0];
        if (prod) {
          var tp = AKS.r2(Number(prod.price) * (1 - p / 100)), cost = costs ? costs[l.productId] : 0;
          if (cost > 0 && tp < cost) tp = AKS.r2(cost);
          np = Math.min(l._list, tp);
        }
      }
      var tag = (p > 0 && np < l._list) ? tier : '';
      if (np !== l.unitPrice || (l._tier || '') !== tag) {
        l.unitPrice = np; l.basePrice = np; l._tier = tag; changed = true;
        var inp = document.querySelector('#aksK-lines .kpos-line[data-i="' + i + '"] input[data-f="price"]');
        if (inp) inp.value = np;
      }
    });
    if (changed) { // la caja recalcula los totales al recibir este evento
      var disc = $('aksK-disc');
      if (disc) { applying = true; disc.dispatchEvent(new Event('input', { bubbles: true })); applying = false; }
    }
  }

  function watchCaja() {
    var lines = $('aksK-lines');
    if (!lines || lines.getAttribute('data-tier')) return !!lines;
    lines.setAttribute('data-tier', '1');
    new MutationObserver(apply).observe(lines, { childList: true, subtree: true });
    ['aksK-cname', 'aksK-cdoc', 'aksK-cphone'].forEach(function (id) {
      var e = $(id);
      if (e) { e.addEventListener('input', apply); e.addEventListener('change', apply); }
    });
    document.addEventListener('click', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('[data-client]')) setTimeout(apply, 0);
    });
    return true;
  }

  // ---------------------------------------------------------------- pantalla del dueño
  function html() {
    return '<h2 class="section-title">Precios por cliente</h2>' +
      '<div class="alert-info">Define cuánto descuento reciben los clientes de <strong>taller</strong> y los <strong>mayoristas</strong> sobre el precio de lista. ' +
      'En la Caja, al elegir a ese cliente, los precios de la factura se ajustan solos. ' +
      'Si un producto ya tiene una oferta mejor, se respeta esa oferta, y nunca se vende por debajo del costo.</div>' +
      '<div class="admin-card"><h3>Descuentos</h3><div class="form-row">' +
      '<div class="form-group"><label>Taller: % menos que el precio de lista</label><input type="number" id="pcTaller" min="0" max="90" step="0.5" inputmode="decimal" placeholder="Ej: 10"></div>' +
      '<div class="form-group"><label>Mayorista: % menos que el precio de lista</label><input type="number" id="pcMay" min="0" max="90" step="0.5" inputmode="decimal" placeholder="Ej: 15"></div></div>' +
      '<button type="button" class="btn btn-primary" id="pcSave">Guardar descuentos</button></div>' +
      '<div class="admin-card"><h3>Mis clientes</h3>' +
      '<div class="form-group" style="max-width:320px"><input type="text" id="pcQ" class="aks-search" placeholder="Buscar por nombre, cédula o teléfono" autocomplete="off"></div>' +
      '<div id="pcList" class="aks-muted">Cargando...</div></div>';
  }

  function tierOf(id) {
    for (var i = 0; i < tiered.length; i++) if (tiered[i].id === id) return tiered[i].tier;
    return '';
  }

  function renderList() {
    var q = AKS.norm(val('pcQ')), list = (AKS.clientes && AKS.clientes.getList ? AKS.clientes.getList() : []).slice();
    list = list.filter(function (c) { return !q || AKS.norm(c.name + ' ' + c.doc + ' ' + c.phone).indexOf(q) !== -1; });
    // primero los que ya tienen precio especial
    list.sort(function (a, b) { return (tierOf(b.id) ? 1 : 0) - (tierOf(a.id) ? 1 : 0) || String(a.name).localeCompare(String(b.name), 'es'); });
    if (!list.length) { $('pcList').innerHTML = '<div class="aks-muted">No hay clientes' + (q ? ' con esa búsqueda' : ' registrados todavía') + '.</div>'; return; }
    $('pcList').innerHTML = '<div class="aks-wrap"><table class="aks-table"><thead><tr><th>Cliente</th><th>Cédula / RIF</th><th>Teléfono</th><th>Tipo</th></tr></thead><tbody>' +
      list.slice(0, 100).map(function (c) {
        var t = tierOf(c.id);
        return '<tr><td><strong>' + esc(c.name) + '</strong></td><td>' + esc(c.doc) + '</td><td>' + esc(c.phone) + '</td><td>' +
          '<select data-pc="' + esc(c.id) + '"><option value=""' + (!t ? ' selected' : '') + '>Detal (precio de lista)</option>' +
          '<option value="taller"' + (t === 'taller' ? ' selected' : '') + '>Taller</option>' +
          '<option value="mayorista"' + (t === 'mayorista' ? ' selected' : '') + '>Mayorista</option></select></td></tr>';
      }).join('') + '</tbody></table></div>' + (list.length > 100 ? '<div class="aks-muted">Se muestran 100. Usa el buscador.</div>' : '');
  }

  async function setTier(id, tier, sel) {
    try {
      await AKS.db().collection('clients').doc(id).update({ tier: tier });
      var c = (AKS.clientes.getList() || []).filter(function (x) { return x.id === id; })[0];
      tiered = tiered.filter(function (x) { return x.id !== id; });
      if (tier && c) tiered.push({ id: id, name: c.name, doc: c.doc, phone: c.phone, tier: tier });
      AKS.log('precio_cliente', (c ? c.name : id) + ' → ' + (tier ? NAMES[tier] : 'Detal'), { clientId: id });
      say('Guardado: ' + (c ? c.name : 'cliente') + ' → ' + (tier ? NAMES[tier] : 'Detal'), 'ok');
      apply();
    } catch (e) {
      console.error(e);
      say('No se pudo guardar: ' + e.message, 'error');
      if (sel) sel.value = tierOf(id);
    }
  }

  async function saveConfig() {
    var t = Number(val('pcTaller') || 0), m = Number(val('pcMay') || 0);
    if (!(t >= 0 && t <= 90) || !(m >= 0 && m <= 90)) { say('Escribe porcentajes entre 0 y 90', 'error'); return; }
    try {
      await AKS.db().collection('settings').doc('preciosCliente').set({ taller: t, mayorista: m, updatedAt: new Date().toISOString() });
      pct.taller = t; pct.mayorista = m;
      AKS.log('precio_cliente_config', 'Taller ' + t + '% · Mayorista ' + m + '%');
      say('Descuentos guardados', 'ok');
      apply();
    } catch (e) { say('No se pudo guardar: ' + e.message, 'error'); }
  }

  async function open() {
    if (AKS.role === 'cajero') { $('pcList').innerHTML = '<span class="aks-bad">Solo el dueño puede cambiar los precios por cliente.</span>'; return; }
    await loadConfig();
    $('pcTaller').value = pct.taller || '';
    $('pcMay').value = pct.mayorista || '';
    try { if (AKS.clientes) await AKS.clientes.load(true); } catch (e) { /* ignorar */ }
    await loadTiered();
    renderList();
  }

  AKS.init(function () {
    var root = AKS.addSection('preciosCliente', html());
    if (root) {
      var deb = 0;
      root.addEventListener('input', function (e) { if (e.target.id === 'pcQ') { clearTimeout(deb); deb = setTimeout(renderList, 200); } });
      root.addEventListener('change', function (e) {
        var id = e.target.getAttribute && e.target.getAttribute('data-pc');
        if (id) setTier(id, e.target.value, e.target);
      });
      root.addEventListener('click', function (e) { if (e.target.id === 'pcSave') saveConfig(); });
      AKS.addMenuItem('Precios por cliente', 'preciosCliente', open, 'clientes');
    }
    // La Caja los usa aunque nunca se abra esta pantalla
    setTimeout(function () { loadConfig().then(loadTiered).then(apply); }, 2500);
    var tries = 0, iv = setInterval(function () { if (watchCaja() || ++tries > 20) clearInterval(iv); }, 1000);
  });
})();
