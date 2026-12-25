// assets/js/admin/vehiculos-clientes.js
// Vehículos por cliente (clients/{id}.vehicles), vista en Caja y recordatorios por producto.
(function () {
  'use strict';
  var AKS = window.AKS;
  if (!AKS || window.__aksVeh) return;
  window.__aksVeh = true;
  var found = [];
  function $(id) { return document.getElementById(id); }
  function esc(s) { return AKS.esc(s); }
  function say(m) { if (window.aksToast) window.aksToast(m); else alert(m); }
  function tel(p) { var d = String(p || '').replace(/\D/g, ''); if (/^0\d{10}$/.test(d)) return '58' + d.slice(1); return /^58\d{10}$/.test(d) ? d : ''; }
  function txt(v) { return [v.placa, v.marca, v.modelo, v.anio].filter(Boolean).join(' '); }
  // Última compra de un producto que coincide, por cliente, con al menos "dias" de antigüedad
  function pendientes(sales, palabra, dias, hoy) {
    var last = {}, q = AKS.norm(palabra);
    sales.forEach(function (s) {
      var key = s.clientId || s.customerPhone;
      if (s.status !== 'completed' || !key) return;
      (s.items || []).forEach(function (i) {
        if (AKS.norm(i.name).indexOf(q) === -1) return;
        if (!last[key] || s.dateKey > last[key].dateKey) last[key] = { dateKey: s.dateKey, name: s.customerName, phone: s.customerPhone, item: i.name };
      });
    });
    return Object.keys(last).map(function (k) {
      var c = last[k];
      c.dias = Math.round((Date.parse(hoy) - Date.parse(c.dateKey)) / 86400000);
      return c;
    }).filter(function (c) { return c.dias >= dias && tel(c.phone); }).sort(function (a, b) { return a.dias - b.dias; });
  }
  window.aksVeh = { pendientes: pendientes, tel: tel };

  function cliente() {
    var v = $('vcCli').value;
    return AKS.clientes.getList().filter(function (c) { return c.name + ' | ' + c.doc === v; })[0];
  }
  function lista() {
    var c = cliente();
    $('vcList').innerHTML = !c ? '' : (c.vehicles || []).map(function (v, i) {
      return '<div class="aks-row"><span>' + esc(txt(v)) + '</span><button type="button" class="btn btn-secondary" data-del="' + i + '">Quitar</button></div>';
    }).join('') || '<div class="aks-muted">Sin vehículos.</div>';
  }
  async function guardar(c, veh) {
    try {
      await AKS.db().collection('clients').doc(c.id).update({ vehicles: veh, updatedAt: new Date().toISOString() });
      c.vehicles = veh; lista(); say('Vehículos guardados');
    } catch (e) { say('No se pudo guardar: ' + e.message); }
  }
  async function buscar() {
    var palabra = $('vcProd').value.trim(), dias = parseInt($('vcDias').value, 10);
    if (!palabra || !(dias >= 0)) return say('Escribe el producto y los días.');
    $('vcOut').innerHTML = 'Buscando...';
    try {
      var snap = await AKS.db().collection('sales').where('dateKey', '>=', AKS.dateKey(new Date(Date.now() - 730 * 86400000))).get();
      var sales = [];
      snap.forEach(function (d) { sales.push(d.data()); });
      found = pendientes(sales, palabra, dias, AKS.dateKey());
      $('vcOut').innerHTML = found.map(function (c, i) {
        return '<div class="aks-row"><span><strong>' + esc(c.name || c.phone) + '</strong> · ' + esc(c.item) + ' · hace ' + c.dias +
          ' días</span><button type="button" class="btn btn-secondary" data-wa="' + i + '">WhatsApp</button></div>';
      }).join('') || '<div class="aks-muted">Nadie por recordar.</div>';
    } catch (e) { $('vcOut').textContent = e.message; }
  }

  // Muestra bajo el cliente de la Caja sus vehículos registrados
  function enCaja() {
    var doc = $('aksK-cdoc'), box = $('vcCaja');
    if (!doc || !AKS.clientes) return;
    if (!box) {
      box = document.createElement('div');
      box.id = 'vcCaja'; box.className = 'full aks-muted';
      doc.closest('.kpos-fields').appendChild(box);
    }
    var c = doc.value ? AKS.clientes.findByDoc(doc.value) : null;
    var t = c && c.vehicles && c.vehicles.length ? 'Vehículos: ' + c.vehicles.map(txt).join(' · ') : '';
    if (box.textContent !== t) box.textContent = t;
  }

  AKS.init(function () {
    var root = AKS.addSection('vehiculos', '<h2 class="section-title">Seguimiento por vehículo y producto</h2>' +
      '<div class="admin-card"><h3>Vehículos del cliente</h3><input type="text" id="vcCli" class="aks-search" list="vcClis" placeholder="Escribe y elige el cliente">' +
      '<datalist id="vcClis"></datalist><div id="vcList"></div><div class="aks-inline"><input type="text" id="vcPlaca" placeholder="Placa" maxlength="10">' +
      '<input type="text" id="vcMarca" placeholder="Marca" maxlength="30"><input type="text" id="vcModelo" placeholder="Modelo" maxlength="30">' +
      '<input type="text" id="vcAnio" placeholder="Año" maxlength="4" inputmode="numeric"><button type="button" class="btn btn-primary" id="vcAdd">Agregar vehículo</button></div></div>' +
      '<div class="admin-card"><h3>¿A quién recordar?</h3><div class="aks-inline"><input type="text" id="vcProd" placeholder="Producto: aceite, pastilla...">' +
      '<label class="aks-muted">comprado hace al menos <input type="number" id="vcDias" value="90" min="0" style="width:80px"> días</label>' +
      '<button type="button" class="btn btn-primary" id="vcGo">Buscar</button></div><div id="vcOut"></div></div>');
    if (!root) return;
    $('vcCli').addEventListener('input', lista);
    $('vcGo').addEventListener('click', buscar);
    $('vcAdd').addEventListener('click', function () {
      var c = cliente(), v = { placa: $('vcPlaca').value.trim().toUpperCase(), marca: $('vcMarca').value.trim(), modelo: $('vcModelo').value.trim(), anio: $('vcAnio').value.trim() };
      if (!c || !(v.placa || v.modelo)) return say('Elige el cliente y escribe al menos la placa o el modelo.');
      guardar(c, (c.vehicles || []).concat([v])).then(function () { ['vcPlaca', 'vcMarca', 'vcModelo', 'vcAnio'].forEach(function (k) { $(k).value = ''; }); });
    });
    root.addEventListener('click', function (e) {
      var d = e.target.getAttribute('data-del'), w = e.target.getAttribute('data-wa');
      if (d !== null) {
        var c = cliente();
        if (c && confirm('¿Quitar este vehículo?')) guardar(c, c.vehicles.filter(function (x, i) { return i !== Number(d); }));
      }
      if (w !== null) {
        var p = found[Number(w)];
        var m = 'Hola ' + String(p.name || '').split(' ')[0] + ', te escribimos de Akira Motors. Hace ' + p.dias + ' días compraste ' + p.item + '. ¿Te toca cambiarlo? Estamos para ayudarte.';
        window.open('https://wa.me/' + tel(p.phone) + '?text=' + encodeURIComponent(m), '_blank', 'noopener');
      }
    });
    AKS.addMenuItem('Seguimiento por vehículo y producto', 'vehiculos', async function () {
      try {
        await AKS.clientes.load(true);
        $('vcClis').innerHTML = AKS.clientes.getList().map(function (c) { return '<option value="' + esc(c.name + ' | ' + c.doc) + '">'; }).join('');
        lista();
      } catch (e) { say(e.message); }
    }, 'clientes');
    setInterval(enCaja, 800);
  });
})();
