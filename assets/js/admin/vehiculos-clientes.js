// assets/js/admin/vehiculos-clientes.js
// CRM de clientes: se llena solo con las ventas. Vehículo, nota y próxima fecha son opcionales.
(function () {
  'use strict';
  var AKS = window.AKS;
  if (!AKS || window.__aksVeh) return;
  window.__aksVeh = true;
  var todos = [], vista = [], filtro = 'tocar', abierto = '';
  function $(id) { return document.getElementById(id); }
  function esc(s) { return AKS.esc(s); }
  function say(m) { if (window.aksToast) window.aksToast(m); else alert(m); }
  function tel(p) { var d = String(p || '').replace(/\D/g, ''); if (/^0\d{10}$/.test(d)) return '58' + d.slice(1); return /^58\d{10}$/.test(d) ? d : ''; }
  function txt(v) { return [v.placa, v.marca, v.modelo, v.anio].filter(Boolean).join(' '); }
  function dias(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }

  // Une clientes y ventas. "tocar": fecha agendada cumplida, o 60+ días sin comprar ni ser contactado en 30
  function armar(clients, sales, hoy) {
    var map = {}, porTel = {};
    clients.forEach(function (c) {
      var r = map[c.id] = { id: c.id, c: c, name: c.name, phone: c.phone, n: 0, total: 0, last: '', items: [] };
      if (tel(c.phone)) porTel[tel(c.phone)] = r;
    });
    sales.forEach(function (s) {
      if (s.status !== 'completed') return;
      var t = tel(s.customerPhone), r = map[s.clientId] || porTel[t];
      if (!r) { if (!t) return; r = porTel[t] = map[t] = { id: t, name: s.customerName || s.customerPhone, phone: s.customerPhone, n: 0, total: 0, last: '', items: [] }; }
      r.n++; r.total += Number(s.totalUsd) || 0;
      if (s.dateKey >= r.last) { r.last = s.dateKey; r.items = (s.items || []).map(function (i) { return i.name; }); }
    });
    return Object.keys(map).map(function (k) {
      var r = map[k], c = r.c || {};
      r.dias = r.last ? dias(r.last, hoy) : null;
      var contactado = c.lastContactAt && dias(c.lastContactAt.slice(0, 10), hoy) < 30;
      r.tocar = !!tel(r.phone) && (c.followDate ? c.followDate <= hoy : (r.dias !== null && r.dias >= 60 && !contactado));
      return r;
    }).sort(function (a, b) { return String(b.last).localeCompare(String(a.last)); });
  }
  window.aksVeh = { armar: armar, tel: tel };

  function pintar() {
    var q = AKS.norm($('crmQ').value);
    var grupos = { tocar: function (r) { return r.tocar; }, todos: function () { return true; },
      recientes: function (r) { return r.dias !== null && r.dias < 60; }, perdidos: function (r) { return r.dias !== null && r.dias >= 180; } };
    var nombres = { tocar: 'Por contactar', recientes: 'Recientes', perdidos: 'Hace 6 meses o más', todos: 'Todos' };
    $('crmF').innerHTML = Object.keys(nombres).map(function (k) {
      return '<button type="button" class="btn ' + (k === filtro ? 'btn-primary' : 'btn-secondary') + '" data-f="' + k + '">' + nombres[k] + ' (' + todos.filter(grupos[k]).length + ')</button>';
    }).join(' ');
    vista = todos.filter(q ? function (r) {
      return AKS.norm([r.name, r.phone, r.items.join(' '), ((r.c || {}).vehicles || []).map(txt).join(' ')].join(' ')).indexOf(q) !== -1;
    } : grupos[filtro]);
    $('crmL').innerHTML = vista.slice(0, 60).map(function (r, i) {
      var c = r.c || {}, h = '<div class="admin-card" data-i="' + i + '"><strong>' + esc(r.name) + '</strong> <span class="aks-muted">' + esc(r.phone || 'sin teléfono') + '</span><div>' +
        (r.last ? 'Compró hace ' + r.dias + ' días: ' + esc(r.items.slice(0, 3).join(', ')) + ' · ' + r.n + ' compra(s), ' + esc(AKS.usd(r.total)) : 'Sin compras registradas') + '</div>';
      if (c.vehicles && c.vehicles.length) h += '<div>Vehículo: ' + esc(c.vehicles.map(txt).join(' · ')) + '</div>';
      if (c.followNote || c.followDate) h += '<div class="aks-muted">' + esc(c.followNote || '') + (c.followDate ? ' · Volver a contactar: ' + esc(AKS.fmtDate(c.followDate)) : '') + '</div>';
      h += '<div class="aks-inline">' + (tel(r.phone) ? '<button type="button" class="btn btn-primary" data-a="wa">WhatsApp</button>' : '') +
        (r.c ? '<button type="button" class="btn btn-secondary" data-a="ficha">Anotar</button>' : '') + '</div>';
      if (r.c && abierto === r.id) h += '<div class="aks-inline"><input type="text" id="crmNota" maxlength="200" placeholder="Nota" value="' + esc(c.followNote || '') + '">' +
        '<label class="aks-muted">Volver a contactar <input type="date" id="crmFecha" value="' + esc(c.followDate || '') + '"></label>' +
        '<input type="text" id="crmVeh" maxlength="40" placeholder="Agregar vehículo (opcional)"><button type="button" class="btn btn-primary" data-a="ok">Guardar</button></div>';
      return h + '</div>';
    }).join('') || '<div class="aks-muted">Nadie en esta lista.</div>';
  }
  async function guardar(r, datos) {
    try {
      await AKS.db().collection('clients').doc(r.id).update(datos);
      Object.assign(r.c, datos);
    } catch (e) { say('No se pudo guardar: ' + e.message); }
  }
  async function abrir() {
    $('crmL').textContent = 'Cargando...';
    try {
      await AKS.clientes.load(true);
      var snap = await AKS.db().collection('sales').where('dateKey', '>=', AKS.dateKey(new Date(Date.now() - 730 * 86400000))).get();
      var sales = [];
      snap.forEach(function (d) { sales.push(d.data()); });
      todos = armar(AKS.clientes.getList(), sales, AKS.dateKey());
      pintar();
    } catch (e) { $('crmL').textContent = e.message; }
  }
  async function clic(e) {
    var f = e.target.getAttribute('data-f'), a = e.target.getAttribute('data-a');
    if (f) { filtro = f; $('crmQ').value = ''; return pintar(); }
    if (!a) return;
    var r = vista[Number(e.target.closest('[data-i]').getAttribute('data-i'))];
    if (a === 'wa') {
      var m = 'Hola ' + String(r.name || '').split(' ')[0] + ', te escribimos de Akira Motors.' + (r.items[0] ? ' ¿Cómo te fue con ' + r.items[0] + '?' : '') + ' Estamos para ayudarte con tu vehículo.';
      window.open('https://wa.me/' + tel(r.phone) + '?text=' + encodeURIComponent(m), '_blank', 'noopener');
      if (r.c) await guardar(r, { lastContactAt: new Date().toISOString(), followDate: '' });
      r.tocar = false;
    } else if (a === 'ficha') {
      abierto = abierto === r.id ? '' : r.id;
    } else {
      var datos = { followNote: $('crmNota').value.trim(), followDate: $('crmFecha').value }, v = $('crmVeh').value.trim();
      if (v) datos.vehicles = (r.c.vehicles || []).concat([{ placa: '', marca: '', modelo: v, anio: '' }]);
      await guardar(r, datos);
      r.tocar = !!tel(r.phone) && !!datos.followDate && datos.followDate <= AKS.dateKey();
      abierto = ''; say('Guardado');
    }
    pintar();
  }
  // Muestra bajo el cliente de la Caja sus vehículos registrados
  function enCaja() {
    var doc = $('aksK-cdoc'), box = $('vcCaja');
    if (!doc || !AKS.clientes) return;
    if (!box) { box = document.createElement('div'); box.id = 'vcCaja'; box.className = 'full aks-muted'; doc.closest('.kpos-fields').appendChild(box); }
    var c = doc.value ? AKS.clientes.findByDoc(doc.value) : null;
    var t = c && c.vehicles && c.vehicles.length ? 'Vehículos: ' + c.vehicles.map(txt).join(' · ') : '';
    if (box.textContent !== t) box.textContent = t;
  }
  AKS.init(function () {
    var root = AKS.addSection('vehiculos', '<h2 class="section-title">CRM de clientes</h2><input type="search" id="crmQ" class="aks-search" placeholder="Buscar por nombre, teléfono, producto o vehículo"><div id="crmF" class="aks-inline"></div><div id="crmL"></div>');
    if (!root) return;
    $('crmQ').addEventListener('input', pintar);
    root.addEventListener('click', clic);
    AKS.addMenuItem('CRM y seguimiento', 'vehiculos', abrir, 'clientes');
    setInterval(enCaja, 800);
  });
})();
