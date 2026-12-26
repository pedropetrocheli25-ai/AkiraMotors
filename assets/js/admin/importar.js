// assets/js/admin/importar.js
// Importar productos desde un archivo CSV (Excel > Guardar como > CSV).
// Solo crea productos nuevos; si el código ya existe, esa fila se omite.
(function () {
  'use strict';
  var AKS = window.AKS;
  if (!AKS) { console.error('importar.js: falta sistema-core.js'); return; }

  // Todas las columnas que entiende el importador (el orden no importa, el nombre sí)
  var HEAD = ['codigo', 'nombre', 'categoria', 'subcategoria', 'marca', 'costo', 'precio', 'stock', 'descuento',
    'parte', 'posicion', 'lado', 'condicion', 'compatibilidad', 'especificaciones', 'busqueda', 'moneda', 'ubicacion', 'descripcion'];
  var TPL = HEAD.filter(function (h) { return h !== 'descripcion'; }); // la descripción ya no se pide
  var REQ = ['codigo', 'nombre', 'categoria', 'costo', 'precio'];
  var POS = ['Delantero', 'Trasero', 'Ambos'];
  var SIDE = ['Izquierdo', 'Derecho', 'Ambos Lados'];
  var COND = ['Nuevo', 'Reacondicionado', 'Usado'];
  var MAX_VEH = 40, MAX_SPEC = 30;
  var root = null, good = [];
  function $(id) { return document.getElementById(id); }

  function html() {
    return '<h2 class="section-title">Importar productos</h2>' +
      '<div class="admin-card"><div class="alert-info">1) Descarga la plantilla y llénala en Excel (una fila por producto). ' +
      '2) Guárdala como <strong>CSV</strong> (en Excel: Guardar como &gt; <em>CSV UTF-8</em>). 3) Súbela aquí, revisa la vista previa y confirma. ' +
      'Solo se crean productos nuevos: si el código ya existe, esa fila se omite. La categoría (y subcategoría, marcas y modelos) deben existir en Catálogo.</div>' +
      '<div class="aks-inline"><button class="btn btn-secondary" id="aksI-tpl">Descargar plantilla</button>' +
      '<input type="file" id="aksI-file" accept=".csv,text/csv"></div>' +
      '<details style="margin-top:.8rem"><summary><strong>¿Cómo armar el Excel? Ver columnas</strong></summary>' + guide() + '</details>' +
      '<div id="aksI-out" class="aks-muted" style="margin-top:.8rem"></div>' +
      '<button class="btn btn-primary" id="aksI-go" style="display:none;margin-top:.6rem">Importar</button></div>';
  }

  function guide() {
    var rows = [
      ['codigo', 'Sí', 'Código único del producto. Si ya existe, la fila se omite.', 'A-001'],
      ['nombre', 'Sí', 'Nombre del producto.', 'Pastilla de freno delantera'],
      ['categoria', 'Sí', 'Debe existir en Catálogo, escrita igual.', 'Frenos'],
      ['subcategoria', 'No', 'Debe existir dentro de esa categoría.', 'Pastillas'],
      ['marca', 'No', 'Marca del repuesto.', 'Bosch'],
      ['costo', 'Sí', 'Lo que te cuesta, en $ o USDT (según la columna moneda).', '6,50'],
      ['precio', 'Sí', 'Precio de venta en $. No puede ser menor al costo.', '10,00'],
      ['stock', 'No', 'Cantidad en inventario. Vacío = 0.', '5'],
      ['descuento', 'No', 'Porcentaje de 0 a 100. Vacío = 0.', '0'],
      ['parte', 'No', 'N° de parte / OEM.', '04465-0K090'],
      ['posicion', 'No', 'Delantero, Trasero o Ambos.', 'Delantero'],
      ['lado', 'No', 'Izquierdo, Derecho o Ambos Lados.', 'Ambos Lados'],
      ['condicion', 'No', 'Nuevo, Reacondicionado o Usado. Vacío = Nuevo.', 'Nuevo'],
      ['compatibilidad', 'No', 'Vehículos como Marca|Modelo|Tipo. Varios se separan con + (el Tipo es opcional).', 'Chevrolet|Optra|Design + Mitsubishi|Lancer|CB1'],
      ['especificaciones', 'No', 'Pares Nombre:Valor separados con +.', 'Material:Cerámica + Ancho:120 mm'],
      ['busqueda', 'No', 'Palabras extra para que lo encuentren en la tienda.', 'pastillas frenos'],
      ['moneda', 'No', 'USDT o USD: en qué moneda compraste. Vacío = USDT.', 'USDT'],
      ['ubicacion', 'No', 'Dónde está en el almacén (máximo 30 letras).', 'Estante B-3']
    ];
    return '<div class="aks-wrap" style="margin-top:.6rem"><table class="aks-table"><thead><tr><th>Columna</th><th>Obligatoria</th><th>Qué poner</th><th>Ejemplo</th></tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td><strong>' + r[0] + '</strong></td><td>' + r[1] + '</td><td>' + AKS.esc(r[2]) + '</td><td>' + AKS.esc(r[3]) + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="aks-muted" style="margin-top:.4rem">Los títulos de las columnas deben quedar tal cual. Puedes dejar vacías las opcionales. ' +
      'Los decimales pueden ir con coma o punto.</div>';
  }

  function parseCSV(text) {
    text = text.replace(/^\uFEFF/, '');
    var first = text.split(/\r?\n/)[0] || '';
    var d = (first.split(';').length > first.split(',').length) ? ';' : ',';
    var rows = [], row = [], cur = '', q = false, i, c;
    for (i = 0; i < text.length; i++) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c;
      } else if (c === '"') q = true;
      else if (c === d) { row.push(cur); cur = ''; }
      else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
      else if (c !== '\r') cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return { rows: rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ''; }); }), d: d };
  }
  function numOf(s, d) {
    s = String(s || '').trim().replace(/\s|\$/g, '');
    if (d === ';' || (s.indexOf(',') !== -1 && s.indexOf('.') === -1)) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
    return s === '' ? NaN : Number(s);
  }

  // Busca un valor en una lista sin importar mayúsculas ni tildes; devuelve el nombre oficial
  function pick(list, v) {
    var n = AKS.norm(v);
    for (var i = 0; i < list.length; i++) if (AKS.norm(list[i]) === n) return list[i];
    return null;
  }

  // "Chevrolet|Optra|Design + Mitsubishi|Lancer|CB1" -> [{brand, model, type}]
  function parseCompat(txt, catObj) {
    var out = [], seen = {}, veh = (catObj && catObj.vehiculos) || [];
    var parts = txt.split('+');
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i].trim();
      if (!part) continue;
      var f = part.split('|').map(function (s) { return s.trim(); });
      if (f.length < 2 || f.length > 3 || !f[0] || !f[1]) {
        return { err: 'compatibilidad mal escrita en "' + part + '" (usa Marca|Modelo|Tipo)' };
      }
      var brand = f[0], model = f[1], type = (f[2] || '').slice(0, 40);
      if (veh.length) {
        var vb = null;
        veh.forEach(function (v) { if (!vb && AKS.norm(v.marca) === AKS.norm(brand)) vb = v; });
        if (!vb) return { err: 'la marca "' + brand + '" no está en Catálogo > ' + catObj.nombre };
        var m = pick(vb.modelos || [], model);
        if (!m) return { err: 'el modelo "' + model + '" de ' + vb.marca + ' no está en Catálogo' };
        brand = vb.marca; model = m;
      }
      var k = [brand, model, type].join('|').toLowerCase();
      if (seen[k]) continue;
      seen[k] = 1;
      out.push({ brand: brand, model: model, type: type, notes: '' });
    }
    if (out.length > MAX_VEH) return { err: 'máximo ' + MAX_VEH + ' vehículos por producto' };
    return { list: out };
  }

  // "Material:Cerámica + Ancho:120 mm" -> [{key, value}]
  function parseSpecs(txt) {
    var out = [], parts = txt.split('+');
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i].trim();
      if (!part) continue;
      var p = part.indexOf(':');
      var k = p > 0 ? part.slice(0, p).trim() : '', v = p > 0 ? part.slice(p + 1).trim() : '';
      if (!k || !v) return { err: 'especificación mal escrita en "' + part + '" (usa Nombre:Valor)' };
      out.push({ key: k, value: v });
    }
    if (out.length > MAX_SPEC) return { err: 'máximo ' + MAX_SPEC + ' especificaciones por producto' };
    return { list: out };
  }

  function csvCell(v) {
    v = String(v == null ? '' : v);
    return /[;"\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }

  function template() {
    var ex = [
      ['A-001', 'Pastilla de freno delantera', 'Frenos', 'Pastillas', 'Bosch', '6,50', '10,00', '5', '0', '04465-0K090', 'Delantero', 'Ambos Lados', 'Nuevo',
        'Chevrolet|Optra|Design + Mitsubishi|Lancer|CB1', 'Material:Cerámica + Ancho:120 mm', 'pastillas frenos', 'USDT', 'Estante B-3'],
      ['A-002', 'Filtro de aceite', 'Filtros', '', 'Wix', '2,00', '4,00', '12', '0', '', '', '', 'Nuevo',
        'Toyota|Corolla', 'Rosca:3/4-16', 'filtro aceite', 'USDT', '']
    ];
    var lines = [TPL.join(';')].concat(ex.map(function (r) { return r.map(csvCell).join(';'); }));
    var csv = '\uFEFF' + lines.join('\r\n') + '\r\n';
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'Plantilla_productos_AkiraMotors.csv';
    document.body.appendChild(a); a.click(); a.remove();
  }

  async function preview(file) {
    good = []; $('aksI-go').style.display = 'none';
    var text = await file.text();
    var P = parseCSV(text), rows = P.rows;
    if (rows.length < 2) { $('aksI-out').innerHTML = '<span class="aks-bad">El archivo está vacío.</span>'; return; }
    var head = rows[0].map(function (h) { return AKS.norm(h).replace(/[^a-z]/g, ''); });
    var idx = {}; HEAD.forEach(function (h) { idx[h] = head.indexOf(h); });
    var miss = REQ.filter(function (h) { return idx[h] === -1; });
    if (miss.length) { $('aksI-out').innerHTML = '<span class="aks-bad">Faltan columnas: ' + miss.join(', ') + '. Usa la plantilla.</span>'; return; }
    var catalog = [];
    try {
      var cs = await AKS.db().collection('settings').doc('catalogo').get();
      if (cs.exists) catalog = cs.data().categorias || [];
    } catch (e) { $('aksI-out').innerHTML = '<span class="aks-bad">No se pudo leer el catálogo: ' + AKS.esc(e.message) + '</span>'; return; }
    var cats = catalog.map(function (c) { return c.nombre; });
    await AKS.loadProducts(true);
    var codes = {}; AKS.products.forEach(function (p) { codes[AKS.norm(p.code)] = 1; });
    var errs = [], seen = {};
    for (var r = 1; r < rows.length; r++) {
      var g = function (k) { return idx[k] === -1 ? '' : String(rows[r][idx[k]] || '').trim(); };
      var code = g('codigo'), name = g('nombre'), cat = g('categoria');
      var cost = numOf(g('costo'), P.d), price = numOf(g('precio'), P.d);
      var stock = g('stock') === '' ? 0 : numOf(g('stock'), P.d), disc = g('descuento') === '' ? 0 : numOf(g('descuento'), P.d);
      var why = '';
      if (!code || !name) why = 'falta código o nombre';
      else if (codes[AKS.norm(code)] || seen[AKS.norm(code)]) why = 'el código ya existe';
      else if (cats.indexOf(cat) === -1) why = 'categoría "' + cat + '" no existe en Catálogo';
      else if (!(price > 0)) why = 'precio inválido';
      else if (isNaN(cost) || cost < 0) why = 'costo inválido';
      else if (price < cost) why = 'precio menor que el costo';
      else if (!(stock >= 0)) why = 'stock inválido';
      else if (!(disc >= 0 && disc <= 100)) why = 'descuento inválido';

      var catObj = catalog.filter(function (c) { return c.nombre === cat; })[0] || null;
      var sub = '', pos = '', side = '', cond = 'Nuevo', cur = 'usdt', compat = [], specs = [];
      if (!why && g('subcategoria')) {
        sub = pick((catObj && catObj.subcategorias) || [], g('subcategoria'));
        if (!sub) { why = 'subcategoría "' + g('subcategoria') + '" no existe en ' + cat; sub = ''; }
      }
      if (!why && g('posicion')) { pos = pick(POS, g('posicion')); if (!pos) { why = 'posición debe ser Delantero, Trasero o Ambos'; pos = ''; } }
      if (!why && g('lado')) { side = pick(SIDE, g('lado')); if (!side) { why = 'lado debe ser Izquierdo, Derecho o Ambos Lados'; side = ''; } }
      if (!why && g('condicion')) { cond = pick(COND, g('condicion')); if (!cond) { why = 'condición debe ser Nuevo, Reacondicionado o Usado'; cond = 'Nuevo'; } }
      if (!why && g('moneda')) {
        var mn = AKS.norm(g('moneda'));
        if (mn === 'usdt') cur = 'usdt';
        else if (/^(usd|dolar|dolares|\$)$/.test(mn)) cur = 'usd';
        else why = 'moneda debe ser USDT o USD';
      }
      if (!why && g('ubicacion').length > 30) why = 'ubicación muy larga (máximo 30 letras)';
      if (!why && g('compatibilidad')) {
        var pc = parseCompat(g('compatibilidad'), catObj);
        if (pc.err) why = pc.err; else compat = pc.list;
      }
      if (!why && g('especificaciones')) {
        var ps = parseSpecs(g('especificaciones'));
        if (ps.err) why = ps.err; else specs = ps.list;
      }
      if (why) { errs.push('Fila ' + (r + 1) + ' (' + AKS.esc(code || '?') + '): ' + AKS.esc(why)); continue; }
      seen[AKS.norm(code)] = 1;
      good.push({ code: code, name: name, cat: cat, sub: sub, brand: g('marca'), cost: cost, price: price, stock: stock,
        disc: disc, desc: g('descripcion'), part: g('parte'), pos: pos, side: side, cond: cond, cur: cur,
        compat: compat, specs: specs, terms: g('busqueda'), loc: g('ubicacion') });
    }
    var h = '<strong>' + good.length + '</strong> producto(s) listos para importar · <span class="aks-bad">' + errs.length + ' omitido(s)</span>';
    if (errs.length) h += '<div style="margin-top:.4rem">' + errs.slice(0, 50).join('<br>') + (errs.length > 50 ? '<br>...' : '') + '</div>';
    if (good.length) {
      h += '<div class="aks-wrap" style="margin-top:.6rem"><table class="aks-table"><thead><tr><th>Código</th><th>Nombre</th><th>Categoría</th><th>Costo</th><th>Precio</th><th>Stock</th><th>Ubicación</th><th>Vehículos</th></tr></thead><tbody>' +
        good.slice(0, 20).map(function (x) {
          var veh = x.compat.map(function (c) { return c.brand + ' ' + c.model + (c.type ? ' ' + c.type : ''); }).join(', ');
          return '<tr><td>' + AKS.esc(x.code) + '</td><td>' + AKS.esc(x.name) + '</td><td>' + AKS.esc(x.cat) + (x.sub ? ' › ' + AKS.esc(x.sub) : '') + '</td><td>' + AKS.usd(x.cost) +
            '</td><td>' + AKS.usd(x.price) + '</td><td>' + x.stock + '</td><td>' + (x.loc ? AKS.esc(x.loc) : '-') + '</td><td>' + (veh ? AKS.esc(veh) : '-') + '</td></tr>';
        }).join('') + '</tbody></table></div>' + (good.length > 20 ? '<div class="aks-muted">Vista previa de los primeros 20.</div>' : '');
      $('aksI-go').style.display = '';
    }
    $('aksI-out').innerHTML = h;
  }

  async function run() {
    if (!good.length || !confirm('¿Importar ' + good.length + ' producto(s)?')) return;
    var db = AKS.db(), now = new Date().toISOString(), user = AKS.userLabel(), done = 0;
    $('aksI-go').disabled = true;
    try {
      for (var i = 0; i < good.length; i += 90) {
        var b = db.batch();
        good.slice(i, i + 90).forEach(function (x) {
          var ref = db.collection('products').doc();
          var margin = x.price > 0 ? AKS.r2((x.price - x.cost) / x.price * 100) : 0;
          var prod = { code: x.code, brand: x.brand, name: x.name, description: x.desc, price: x.price, discount: x.disc,
            stock: x.stock, category: x.cat, subcategory: x.sub, recommended: false,
            attributes: { category: x.cat, subcategory: x.sub, brand: x.brand, partNumber: x.part, position: x.pos, side: x.side, condition: x.cond },
            specifications: x.specs, compatibility: x.compat, searchTerms: x.terms, thumbnail: null, image: null, images: null,
            createdAt: now, updatedAt: now };
          if (x.loc) prod.location = x.loc; // mismo campo que usa "Ubicaciones"
          b.set(ref, prod);
          b.set(db.collection('productCosts').doc(ref.id), { costPrice: x.cost, margin: margin, costCurrency: x.cur, updatedAt: now });
          b.set(db.collection('costHistory').doc(), { productId: ref.id, code: x.code, name: x.name, type: 'alta', refId: '',
            supplier: '', invoiceNumber: '', costBefore: 0, costAfter: x.cost, priceBefore: 0, priceAfter: x.price,
            qty: 0, dateKey: now.slice(0, 10), createdAt: now, user: user });
          b.set(db.collection('stockMovements').doc(), { productId: ref.id, code: x.code, name: x.name, type: 'alta',
            qty: x.stock, stockBefore: 0, stockAfter: x.stock, refType: 'import', refId: ref.id, createdAt: now, user: user });
        });
        await b.commit(); done = Math.min(good.length, i + 90);
      }
      alert('Importados: ' + done + ' producto(s). Las fotos se agregan después, editando cada producto.');
    } catch (e) { console.error(e); alert('Se importaron ' + done + ' antes del error: ' + e.message); }
    good = []; $('aksI-go').style.display = 'none'; $('aksI-go').disabled = false; $('aksI-file').value = '';
    $('aksI-out').innerHTML = '';
    AKS.refreshAdminProducts();
  }

  AKS.init(function () {
    root = AKS.addSection('importar', html());
    if (!root) return;
    $('aksI-tpl').addEventListener('click', template);
    $('aksI-go').addEventListener('click', run);
    $('aksI-file').addEventListener('change', function (ev) {
      if (ev.target.files[0]) preview(ev.target.files[0]).catch(function (e) { $('aksI-out').innerHTML = '<span class="aks-bad">' + AKS.esc(e.message) + '</span>'; });
    });
    AKS.addMenuItem('Importar productos', 'importar', function () {}, 'inventario');
  });
})();
