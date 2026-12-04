// assets/js/admin/compras.js
// Compras / facturas de proveedor + historial de costos y precios.
// Requiere sistema-core.js (window.AKS). Script clásico.
(function () {
  'use strict';
  var AKS = window.AKS;
  if (!AKS) { console.error('compras.js: falta sistema-core.js'); return; }

  var MAX_ITEMS = 80; // 4 escrituras por ítem, límite de 500 por transacción
  var items = [];
  var rate = 0;      // tasa BCV
  var usdtRate = 0;  // tasa USDT (Bs por USDT)
  var saving = false;
  var root = null;

  // Métodos de pago según la moneda de la factura
  var METHOD_OPTS = {
    usdt: [['usdt', 'USDT']],
    usd: [['efectivo_usd', 'Efectivo $'], ['zelle', 'Zelle $'],
      ['efectivo_bs', 'Efectivo Bs (a tasa BCV)'], ['pago_movil', 'Pago móvil Bs (a tasa BCV)'],
      ['punto', 'Punto de venta Bs (a tasa BCV)'], ['transferencia', 'Transferencia Bs (a tasa BCV)']],
    bs: [['efectivo_bs', 'Efectivo Bs'], ['pago_movil', 'Pago móvil Bs'],
      ['punto', 'Punto de venta Bs'], ['transferencia', 'Transferencia Bs']]
  };
  var CUR_NAME = { usdt: 'USDT', usd: 'Dólares ($)', bs: 'Bolívares (Bs)' };

  // ----------------------------------------------------------
  // HTML base de la sección
  // ----------------------------------------------------------
  function html() {
    return '' +
      '<h2 class="section-title">Compras y facturas de proveedor</h2>' +
      '<div class="alert-info">Registra aquí la factura que te entrega ' +
      'el proveedor. Al guardar, el sistema <strong>suma el stock</strong>, ' +
      '<strong>actualiza el costo</strong> de cada producto, te sugiere ' +
      'el precio de venta según tu ganancia y guarda el cambio en el ' +
      'historial. Elige si la factura es en <strong>USDT, dólares o bolívares</strong> ' +
      'y, si te dieron descuento, escríbelo. Si compras en USDT, el precio se calcula ' +
      'sobre el <strong>costo real</strong> (costo × USDT ÷ BCV), igual que en ' +
      '"Precios y reposición".' +
      '</div>' +

      '<div class="admin-card"><h3>Nueva factura de compra</h3>' +
      '<div class="form-row-3">' +
      '<div class="form-group"><label>Proveedor *</label>' +
      '<input type="text" id="aksC-supplier" list="aksC-suppliers" ' +
      'placeholder="Ej: Repuestos Orinoco" maxlength="80">' +
      '<datalist id="aksC-suppliers"></datalist></div>' +
      '<div class="form-group"><label>N° de factura *</label>' +
      '<input type="text" id="aksC-invoice" maxlength="40" ' +
      'placeholder="Ej: 00012345"></div>' +
      '<div class="form-group"><label>Fecha de la factura *</label>' +
      '<input type="date" id="aksC-date"></div>' +
      '</div>' +

      '<div class="form-row-3">' +
      '<div class="form-group"><label>Moneda de la factura *</label>' +
      '<select id="aksC-cur"><option value="usdt">USDT</option>' +
      '<option value="usd">Dólares ($)</option>' +
      '<option value="bs">Bolívares (Bs)</option></select></div>' +
      '<div class="form-group" id="aksC-brateBox" style="display:none">' +
      '<label>Tasa usada (Bs por $)</label>' +
      '<input type="number" id="aksC-brate" min="0" step="0.01"></div>' +
      '<div class="form-group"><label>Descuento del proveedor</label>' +
      '<div class="aks-inline"><select id="aksC-dtype"><option value="pct">%</option>' +
      '<option value="amt">Monto</option></select>' +
      '<input type="number" id="aksC-dval" min="0" step="any" placeholder="0" style="width:110px"></div></div>' +
      '</div>' +
      '<div id="aksC-hint" class="aks-muted" style="margin:.2rem 0 .8rem"></div>' +

      '<div class="form-row-3">' +
      '<div class="form-group"><label>Condición de pago *</label>' +
      '<select id="aksC-cond"><option value="paid">Pagada (contado)</option>' +
      '<option value="credit">A crédito (queda por pagar)</option></select></div>' +
      '<div class="form-group" id="aksC-methodBox"><label>Método de pago</label>' +
      '<select id="aksC-method"></select></div>' +
      '<div class="form-group" id="aksC-dueBox" style="display:none"><label>Vence el</label>' +
      '<input type="date" id="aksC-due"></div>' +
      '</div>' +

      '<div class="form-group"><label>Agregar producto (nombre, ' +
      'código, marca o N° de parte)</label>' +
      '<input type="text" id="aksC-search" class="aks-search" ' +
      'placeholder="Escribe para buscar..." autocomplete="off">' +
      '<div id="aksC-results" class="aks-results"></div></div>' +

      '<div class="aks-wrap"><table class="aks-table">' +
      '<thead><tr><th>Producto</th><th>Cant.</th>' +
      '<th id="aksC-thcost">Costo unit.</th><th>Costo anterior ($)</th>' +
      '<th>Costo real ($)</th>' +
      '<th>Ganancia real (%)</th><th>Precio venta ($)</th>' +
      '<th>Total línea</th><th></th></tr></thead>' +
      '<tbody id="aksC-body"></tbody></table></div>' +
      '<div id="aksC-empty" class="aks-muted" ' +
      'style="padding:.8rem 0;">Aún no agregaste productos.</div>' +

      '<div class="aks-total">' +
      '<div class="aks-row"><span class="aks-muted">Subtotal</span><span id="aksC-sub">-</span></div>' +
      '<div class="aks-row"><span class="aks-muted">Descuento</span><span id="aksC-dsc">-</span></div>' +
      '<div class="aks-row"><span>Total factura</span>' +
      '<span class="big" id="aksC-total">$0.00</span></div>' +
      '<div class="aks-row"><span class="aks-muted">Equivalencia</span>' +
      '<span class="sub" id="aksC-totalBs">-</span></div></div>' +

      '<div class="form-group"><label>Notas (opcional)</label>' +
      '<input type="text" id="aksC-notes" maxlength="200"></div>' +
      '<div class="aks-inline">' +
      '<button class="btn btn-primary" id="aksC-save">' +
      'Guardar factura y actualizar inventario</button>' +
      '<button class="btn btn-secondary" id="aksC-clear">' +
      'Limpiar</button></div></div>' +

      '<div class="admin-card"><h3>Facturas registradas</h3>' +
      '<div id="aksC-list" class="aks-muted">Cargando...</div></div>' +

      '<div class="admin-card"><h3>Historial de costos y precios ' +
      'por producto</h3>' +
      '<div class="form-group"><label>Buscar producto</label>' +
      '<input type="text" id="aksC-hsearch" class="aks-search" ' +
      'placeholder="Nombre o código..." autocomplete="off">' +
      '<div id="aksC-hresults" class="aks-results"></div></div>' +
      '<div id="aksC-history"></div></div>';
  }

  function $(id) { return document.getElementById(id); }

  // ----------------------------------------------------------
  // Moneda, descuento y costo real
  // ----------------------------------------------------------
  function cur() { var e = $('aksC-cur'); return e ? e.value : 'usdt'; }
  function fmtCur(c, v) {
    v = Number(v) || 0;
    if (c === 'usdt') return v.toFixed(2) + ' USDT';
    if (c === 'bs') return AKS.bs(v);
    return AKS.usd(v);
  }
  function fmtC(v) { return fmtCur(cur(), v); }
  // Tasa Bs por $ de esta factura (solo cuando la factura es en Bs)
  function brate() {
    var e = $('aksC-brate'), v = e ? AKS.num(e.value) : 0;
    return v > 0 ? v : rate;
  }
  // Costo real: solo en USDT (costo × USDT ÷ BCV), igual que "Precios y reposición"
  function factorOf(c) {
    return c === 'usdt' && usdtRate > rate && rate > 0 ? usdtRate / rate : 1;
  }
  function factor() { return factorOf(cur()); }

  function lineTotal(it) { return AKS.r2(it.qty * it.unitCost); } // en la moneda de la factura
  function subtotal() {
    var s = 0;
    items.forEach(function (it) { s += lineTotal(it); });
    return AKS.r2(s);
  }
  function discountAmt() {
    var sub = subtotal(), v = AKS.num($('aksC-dval') ? $('aksC-dval').value : 0);
    if (!(v > 0) || !(sub > 0)) return 0;
    var t = $('aksC-dtype').value;
    return AKS.r2(t === 'pct' ? sub * Math.min(v, 100) / 100 : Math.min(v, sub));
  }
  function totalCur() { return AKS.r2(subtotal() - discountAmt()); }
  function kDisc() { var s = subtotal(); return s > 0 ? totalCur() / s : 1; }
  function toUsd(v) { return cur() === 'bs' ? v / brate() : v; }
  // Costo unitario guardado en el producto ($, ya con descuento)
  function netCostUsd(it) { return AKS.r2(toUsd(it.unitCost) * kDisc()); }
  // Costo real de reposición
  function realCost(it) { return netCostUsd(it) * factor(); }

  // ----------------------------------------------------------
  // Cálculos de una línea
  // ----------------------------------------------------------
  function marginOf(price, cost) {
    if (!(price > 0)) return 0;
    return (price - cost) / price * 100;
  }

  // Precio = costo real / (1 - ganancia%/100). La ganancia la escribe el dueño.
  function priceFrom(it) {
    var m = it.margin;
    if (!(m >= 0 && m < 100)) return 0;
    return AKS.r2(realCost(it) / (1 - m / 100));
  }

  // ----------------------------------------------------------
  // Render de la tabla (solo cuando cambia la lista)
  // ----------------------------------------------------------
  function renderItems() {
    var body = $('aksC-body');
    if (!body) return;
    var h = '';
    items.forEach(function (it, i) {
      h += '<tr data-i="' + i + '">' +
        '<td><strong>' + AKS.esc(it.name) + '</strong><br>' +
        '<span class="aks-muted">' + AKS.esc(it.code) +
        ' · stock actual: ' + it.stock + '</span></td>' +
        '<td><input type="number" class="qty" min="0.001" step="any" ' +
        'data-f="qty" value="' + it.qty + '"></td>' +
        '<td><input type="number" min="0" step="0.01" ' +
        'data-f="cost" value="' + (it.unitCost || '') + '"></td>' +
        '<td>' + AKS.usd(it.prevCost) + '</td>' +
        '<td id="aksC-real-' + i + '"></td>' +
        '<td><input type="number" min="0" max="99.99" step="any" ' +
        'data-f="margin" value="' + it.margin + '"></td>' +
        '<td><strong id="aksC-price-' + i + '">' + AKS.usd(it.newPrice) +
        '</strong><br><span class="aks-muted">antes: ' +
        AKS.usd(it.prevPrice) + '</span>' +
        '<span id="aksC-margin-' + i + '"></span></td>' +
        '<td id="aksC-line-' + i + '"></td>' +
        '<td><button class="btn btn-danger btn-small" ' +
        'data-act="remove">Quitar</button></td></tr>';
    });
    body.innerHTML = h;
    $('aksC-empty').style.display = items.length ? 'none' : 'block';
    items.forEach(function (it, i) { refreshRow(i); });
    refreshTotals();
  }

  function refreshRow(i) {
    var it = items[i];
    if (!it) return;
    var pr = $('aksC-price-' + i);
    if (pr) pr.textContent = AKS.usd(it.newPrice);
    var cell = $('aksC-margin-' + i);
    if (cell) {
      cell.innerHTML = it.newPrice < realCost(it)
        ? '<br><span class="aks-bad">bajo el costo</span>' : '';
    }
    var rc = $('aksC-real-' + i);
    if (rc) {
      var net = netCostUsd(it), real = realCost(it);
      rc.innerHTML = AKS.usd(real) +
        (Math.abs(net - it.unitCost) > 0.004 || cur() === 'bs'
          ? '<br><span class="aks-muted">neto ' + AKS.usd(net) + '</span>' : '');
    }
    var l = $('aksC-line-' + i);
    if (l) l.textContent = fmtC(lineTotal(it));
  }

  function refreshTotals() {
    var sub = subtotal(), d = discountAmt(), tot = AKS.r2(sub - d), c = cur();
    $('aksC-sub').textContent = fmtC(sub);
    $('aksC-dsc').textContent = d > 0 ? '-' + fmtC(d) : '-';
    $('aksC-total').textContent = fmtC(tot);
    var eq;
    if (c === 'bs') eq = 'Equivale a ' + AKS.usd(tot / brate()) + ' (tasa ' + brate().toFixed(2) + ')';
    else if (c === 'usdt') eq = usdtRate > 0
      ? AKS.bs(tot * usdtRate) + ' (USDT a ' + usdtRate.toFixed(2) + ')'
      : 'Configura la Tasa USDT';
    else eq = rate ? AKS.bs(tot * rate) + ' (BCV ' + rate.toFixed(2) + ')' : '-';
    $('aksC-totalBs').textContent = eq;
  }

  function recomputeAll() {
    items.forEach(function (it) { it.newPrice = priceFrom(it); });
    items.forEach(function (it, i) { refreshRow(i); });
    refreshTotals();
  }

  // Cambia etiquetas, métodos de pago y ayudas según la moneda elegida
  function updateCurrencyUi() {
    var c = cur();
    var th = $('aksC-thcost');
    if (th) th.textContent = c === 'usdt' ? 'Costo unit. (USDT)' : (c === 'bs' ? 'Costo unit. (Bs)' : 'Costo unit. ($)');
    $('aksC-brateBox').style.display = c === 'bs' ? '' : 'none';
    if (c === 'bs' && !$('aksC-brate').value && rate) $('aksC-brate').value = rate.toFixed(2);
    var sel = $('aksC-method'), keep = sel.value;
    sel.innerHTML = METHOD_OPTS[c].map(function (o) {
      return '<option value="' + o[0] + '">' + o[1] + '</option>';
    }).join('');
    if (METHOD_OPTS[c].some(function (o) { return o[0] === keep; })) sel.value = keep;
    var hint = '';
    if (c === 'usdt') {
      hint = usdtRate > 0 && rate > 0
        ? 'Tasa USDT ' + usdtRate.toFixed(2) + ' · BCV ' + rate.toFixed(2) +
          (usdtRate > rate ? ' → costo real = costo × ' + factor().toFixed(4) : ' (la USDT no es mayor que la BCV: costo real = costo)')
        : '<span class="aks-bad">Falta la Tasa USDT (menú Tasa USDT). Sin ella el costo real sale igual al costo.</span>';
    } else if (c === 'bs') {
      hint = 'Escribe los costos en Bs; se convierten a $ con la tasa indicada.';
    } else {
      hint = 'Dólares: el costo real es igual al costo.';
    }
    $('aksC-hint').innerHTML = hint;
  }

  // ----------------------------------------------------------
  // Agregar producto a la factura
  // ----------------------------------------------------------
  async function addItem(p) {
    var existing = items.filter(function (x) {
      return x.productId === p.id;
    })[0];
    if (existing) {
      // Sube al primer lugar para verlo y editarlo sin bajar
      existing.qty += 1;
      items.splice(items.indexOf(existing), 1);
      items.unshift(existing);
      renderItems();
      return;
    }
    if (items.length >= MAX_ITEMS) {
      alert('Máximo ' + MAX_ITEMS + ' productos por factura. ' +
        'Divide la factura en dos.');
      return;
    }
    var prevCost = 0, prevMargin = null, prevCur = 'usdt';
    try {
      var c = await AKS.db().collection('productCosts').doc(p.id).get();
      if (c.exists) {
        prevCost = Number(c.data().costPrice) || 0;
        prevMargin = Number(c.data().margin);
        if (!isFinite(prevMargin)) prevMargin = null;
        if (c.data().costCurrency) prevCur = c.data().costCurrency;
      }
    } catch (e) { console.error('productCosts:', e); }
    if (prevMargin === null) {
      var prevReal = prevCost * factorOf(prevCur);
      prevMargin = (prevCost > 0 && p.price > 0)
        ? marginOf(p.price, prevReal) : 30;
    }
    var it = {
      productId: p.id, code: p.code, name: p.name, stock: p.stock,
      qty: 1, unitCost: cur() === 'bs' ? AKS.r2(prevCost * brate()) : prevCost,
      prevCost: prevCost,
      prevPrice: p.price, prevMargin: prevMargin,
      margin: AKS.r2(prevMargin >= 0 && prevMargin < 100 ? prevMargin : 30),
      newPrice: p.price
    };
    if (it.unitCost > 0) it.newPrice = priceFrom(it);
    items.unshift(it); // el último agregado aparece de primero
    renderItems();
  }

  // ----------------------------------------------------------
  // Búsqueda de productos (para agregar a la factura)
  // ----------------------------------------------------------
  function renderResults(boxId, q, onPick) {
    var box = $(boxId);
    if (!box) return;
    var found = AKS.searchProducts(q, 10);
    if (!q.trim()) { box.innerHTML = ''; return; }
    if (!found.length) {
      box.innerHTML = '<div class="aks-muted">Sin resultados.</div>';
      return;
    }
    box.innerHTML = found.map(function (p) {
      return '<div class="aks-result" data-id="' + AKS.esc(p.id) + '">' +
        '<div><strong>' + AKS.esc(p.name) + '</strong>' +
        '<small>' + AKS.esc(p.code) + ' · ' + AKS.esc(p.brand) +
        ' · stock ' + p.stock + '</small></div>' +
        '<div><strong>' + AKS.usd(p.price) + '</strong></div></div>';
    }).join('');
    Array.prototype.forEach.call(
      box.querySelectorAll('.aks-result'),
      function (el) {
        el.addEventListener('click', function () {
          var id = el.getAttribute('data-id');
          var p = AKS.products.filter(function (x) {
            return x.id === id;
          })[0];
          if (p) onPick(p);
        });
      }
    );
  }

  // ----------------------------------------------------------
  // Guardar factura (transacción: lecturas primero, luego escrituras)
  // ----------------------------------------------------------
  async function save() {
    if (saving) return;
    var supplier = $('aksC-supplier').value.trim();
    var invoice = $('aksC-invoice').value.trim();
    var date = $('aksC-date').value;
    var notes = $('aksC-notes').value.trim();

    if (!supplier) { alert('Escribe el proveedor'); return; }
    if (!invoice) { alert('Escribe el número de factura'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      alert('Elige la fecha de la factura'); return;
    }
    if (!items.length) { alert('Agrega al menos un producto'); return; }
    var cond = $('aksC-cond').value, method = $('aksC-method').value, due = $('aksC-due').value;
    if (cond === 'credit' && !/^\d{4}-\d{2}-\d{2}$/.test(due)) {
      alert('Elige la fecha de vencimiento de la deuda'); return;
    }
    var cc = cur();
    if (cc === 'bs' && !(brate() > 0)) {
      alert('Escribe la tasa usada (Bs por $)'); return;
    }
    var dtype = $('aksC-dtype').value, dval = AKS.num($('aksC-dval').value);
    if (dval < 0) { alert('El descuento no puede ser negativo'); return; }
    if (dval > 0 && dtype === 'pct' && dval >= 100) {
      alert('El descuento debe ser menor a 100%'); return;
    }
    if (dval > 0 && dtype === 'amt' && dval >= subtotal()) {
      alert('El descuento no puede ser igual o mayor al total de la factura'); return;
    }

    var below = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!(Number.isInteger(it.qty) && it.qty >= 1)) {
        alert('Cantidad inválida en "' + it.name + '"'); return;
      }
      if (!(it.unitCost > 0) || !(netCostUsd(it) > 0)) {
        alert('Costo inválido en "' + it.name + '"'); return;
      }
      if (!(it.margin >= 0 && it.margin < 100) || !(it.newPrice > 0)) {
        alert('Ganancia (%) inválida en "' + it.name + '"'); return;
      }
      if (it.newPrice < realCost(it)) below.push(it.name);
    }
    if (below.length &&
        !confirm('Estos productos quedan con precio de venta por ' +
          'DEBAJO del costo:\n\n' + below.join('\n') +
          '\n\n¿Guardar de todas formas?')) return;

    saving = true;
    var btn = $('aksC-save');
    btn.disabled = true;
    btn.textContent = 'Guardando...';
    var db = AKS.db();

    try {
      // Factura repetida del mismo proveedor
      var supplierKey = AKS.norm(supplier);
      var dup = await db.collection('purchases')
        .where('supplierKey', '==', supplierKey)
        .where('invoiceNumber', '==', invoice).get();
      var dupActive = false;
      dup.forEach(function (d) {
        if (d.data().status !== 'voided') dupActive = true;
      });
      if (dupActive) {
        alert('Esa factura ya fue registrada para este proveedor.');
        return;
      }

      var purchaseRef = db.collection('purchases').doc();
      var nowIso = new Date().toISOString();
      var user = AKS.userLabel();
      var subC = subtotal(), discC = discountAmt(), totalC = totalCur();
      var totalUsd = cc === 'bs' ? AKS.r2(totalC / brate()) : totalC; // $ (cara) de la factura
      var rateUsed = cc === 'bs' ? brate() : 0;
      var fct = factor();
      // Monto que sale de la caja, en la moneda del método de pago
      var payAmount = totalC;
      if (cond === 'paid' && cc === 'usd' && /^(efectivo_bs|pago_movil|punto|transferencia)$/.test(method)) {
        payAmount = AKS.r2(totalC * await AKS.getRate());
      }
      var calc = items.map(function (x) {
        return { net: netCostUsd(x), real: realCost(x) };
      });

      await db.runTransaction(async function (tx) {
        // ---- LECTURAS ----
        var prodSnaps = [], costSnaps = [];
        for (var a = 0; a < items.length; a++) {
          prodSnaps.push(await tx.get(
            db.collection('products').doc(items[a].productId)));
        }
        for (var b = 0; b < items.length; b++) {
          costSnaps.push(await tx.get(
            db.collection('productCosts').doc(items[b].productId)));
        }
        for (var c = 0; c < items.length; c++) {
          if (!prodSnaps[c].exists) {
            throw new Error('El producto "' + items[c].name +
              '" ya no existe.');
          }
        }

        // ---- ESCRITURAS ----
        var lines = [];
        for (var k = 0; k < items.length; k++) {
          var x = items[k];
          var pd = prodSnaps[k].data();
          var stockBefore = Number(pd.stock) || 0;
          var stockAfter = AKS.q(stockBefore + x.qty);
          var costBefore = costSnaps[k].exists
            ? (Number(costSnaps[k].data().costPrice) || 0) : 0;
          var priceBefore = Number(pd.price) || 0;
          var margin = AKS.r2(Math.max(0, Math.min(99.99, x.margin)));
          var costNet = calc[k].net;

          tx.update(db.collection('products').doc(x.productId), {
            stock: stockAfter,
            price: x.newPrice,
            updatedAt: nowIso
          });
          tx.set(db.collection('productCosts').doc(x.productId), {
            costPrice: costNet,
            margin: margin,
            costCurrency: cc,
            updatedAt: nowIso
          }, { merge: true });
          tx.set(db.collection('costHistory').doc(), {
            productId: x.productId, code: x.code, name: x.name,
            type: 'compra', refId: purchaseRef.id,
            supplier: supplier, invoiceNumber: invoice,
            costBefore: costBefore, costAfter: costNet,
            priceBefore: priceBefore, priceAfter: x.newPrice,
            currency: cc,
            qty: x.qty, dateKey: date, user: user, createdAt: nowIso
          });
          AKS.movement(tx, {
            productId: x.productId, code: x.code, name: x.name,
            type: 'compra', qty: x.qty,
            stockBefore: stockBefore, stockAfter: stockAfter,
            refType: 'purchase', refId: purchaseRef.id
          });
          lines.push({
            productId: x.productId, code: x.code, name: x.name,
            qty: x.qty, unitCost: costNet,
            unitCostInvoice: x.unitCost, currency: cc,
            costBefore: costBefore,
            priceBefore: priceBefore, priceAfter: x.newPrice,
            lineTotal: AKS.r2(x.qty * costNet)
          });
        }
        tx.set(purchaseRef, {
          supplier: supplier, supplierKey: supplierKey,
          invoiceNumber: invoice, invoiceDate: date,
          items: lines, itemCount: lines.length,
          currency: cc, subtotalCur: subC,
          discountType: discC > 0 ? dtype : '', discountValue: discC > 0 ? dval : 0,
          discountAmount: discC, totalCur: totalC,
          rateBs: rateUsed, usdtRate: cc === 'usdt' ? usdtRate : 0, realFactor: fct,
          totalUsd: totalUsd, notes: notes, status: 'active',
          paymentStatus: cond === 'paid' ? 'paid' : 'pending',
          paymentMethod: cond === 'paid' ? method : '',
          paidAmount: cond === 'paid' ? payAmount : 0,
          paidDateKey: cond === 'paid' ? AKS.dateKey() : '',
          dueDate: cond === 'credit' ? due : '',
          user: user, createdAt: nowIso
        });
        if (cond === 'credit') {
          tx.set(db.collection('expenses').doc(), {
            dateKey: date, category: 'Proveedor (deuda)',
            description: 'Factura ' + invoice + ' - ' + supplier,
            amountUsd: totalUsd, status: 'pending', dueDate: due, paidAt: '',
            purchaseId: purchaseRef.id, user: user, createdAt: nowIso });
        }
      });

      alert(cond === 'credit' ? 'Factura guardada. Quedó en "Gastos / por pagar".' : 'Factura guardada. Inventario y costos actualizados.');
      items = [];
      $('aksC-supplier').value = '';
      $('aksC-invoice').value = '';
      $('aksC-notes').value = '';
      $('aksC-dval').value = '';
      renderItems();
      AKS.refreshAdminProducts();
      await loadList();
    } catch (e) {
      console.error('Error guardando factura:', e);
      alert('No se pudo guardar la factura: ' + e.message);
    } finally {
      saving = false;
      btn.disabled = false;
      btn.textContent = 'Guardar factura y actualizar inventario';
    }
  }

  // ----------------------------------------------------------
  // Lista de facturas
  // ----------------------------------------------------------
  async function loadList() {
    var box = $('aksC-list');
    if (!box) return;
    try {
      var snap = await AKS.db().collection('purchases')
        .orderBy('createdAt', 'desc').limit(40).get();
      if (snap.empty) {
        box.innerHTML = 'Todavía no hay facturas registradas.';
        return;
      }
      var suppliers = {};
      var h = '<div class="aks-wrap"><table class="aks-table"><thead><tr>' +
        '<th>Fecha</th><th>Proveedor</th><th>Factura</th>' +
        '<th>Productos</th><th>Total</th><th></th></tr></thead><tbody>';
      snap.forEach(function (d) {
        var p = d.data();
        suppliers[p.supplier] = true;
        h += '<tr><td>' + AKS.esc(AKS.fmtDate(p.invoiceDate)) + '</td>' +
          '<td>' + AKS.esc(p.supplier) + '</td>' +
          '<td>' + AKS.esc(p.invoiceNumber) + '</td>' +
          '<td>' + (p.itemCount || 0) + '</td>' +
          '<td>' + (p.currency
            ? fmtCur(p.currency, p.totalCur !== undefined ? p.totalCur : p.totalUsd)
            : AKS.usd(p.totalUsd)) + '</td>' +
          '<td>' + (p.status === 'voided'
            ? '<span class="aks-bad">Anulada</span> ' : '') +
          '<button class="btn btn-secondary btn-small" ' +
          'data-act="detail" data-id="' + d.id + '">Ver</button> ' +
          (p.status === 'voided' ? '' :
            '<button class="btn btn-danger btn-small" data-act="void" ' +
            'data-id="' + d.id + '">Anular</button>') + '</td></tr>' +
          '<tr id="aksC-d-' + d.id + '" style="display:none"><td colspan="6">' +
          detailHtml(p) + '</td></tr>';
      });
      h += '</tbody></table></div>';
      box.innerHTML = h;
      var dl = $('aksC-suppliers');
      if (dl) {
        dl.innerHTML = Object.keys(suppliers).map(function (s) {
          return '<option value="' + AKS.esc(s) + '">';
        }).join('');
      }
    } catch (e) {
      console.error('Error cargando facturas:', e);
      box.innerHTML = '<span class="aks-bad">No se pudieron cargar ' +
        'las facturas: ' + AKS.esc(e.message) + '</span>';
    }
  }

  async function voidPurchase(id) {
    if (!confirm('Anular esta factura quita del inventario las unidades ' +
      'que sumó. Los costos y precios NO se revierten (corrígelos ' +
      'en Productos si hace falta). ¿Continuar?')) return;
    var reason = prompt('Motivo de la anulación:');
    if (!reason || !reason.trim()) return;
    var db = AKS.db();
    try {
      await db.runTransaction(async function (tx) {
        var ref = db.collection('purchases').doc(id);
        var cur = await tx.get(ref);
        if (!cur.exists || cur.data().status === 'voided') {
          throw new Error('La factura ya está anulada.');
        }
        var its = cur.data().items || [];
        var snaps = [];
        for (var i = 0; i < its.length; i++) {
          snaps.push(await tx.get(
            db.collection('products').doc(its[i].productId)));
        }
        for (var j = 0; j < its.length; j++) {
          if (!snaps[j].exists) continue;
          var st = Number(snaps[j].data().stock) || 0;
          if (st < its[j].qty) {
            throw new Error('No se puede anular: "' + its[j].name +
              '" tiene stock ' + st + ' y la factura sumó ' + its[j].qty +
              ' (ya se vendieron).');
          }
        }
        for (var k = 0; k < its.length; k++) {
          if (!snaps[k].exists) continue;
          var before = Number(snaps[k].data().stock) || 0;
          var after = AKS.q(before - its[k].qty);
          tx.update(db.collection('products').doc(its[k].productId), {
            stock: after, updatedAt: new Date().toISOString() });
          AKS.movement(tx, { productId: its[k].productId,
            code: its[k].code, name: its[k].name,
            type: 'anulacion_compra', qty: -its[k].qty,
            stockBefore: before, stockAfter: after,
            refType: 'purchase', refId: id });
        }
        tx.update(ref, { status: 'voided', voidReason: reason.trim(),
          voidedBy: AKS.userLabel(),
          voidedAt: new Date().toISOString() });
      });
      AKS.log('compra_anulada', 'Compra ' + id + '. Motivo: ' + reason.trim());
      // Si la factura estaba a crédito y sin pagar, se quita la deuda
      try {
        var dq = await db.collection('expenses').where('purchaseId', '==', id).get();
        for (var di = 0; di < dq.docs.length; di++) {
          if (dq.docs[di].data().status === 'pending') await dq.docs[di].ref.delete();
        }
      } catch (e2) { console.error('deuda:', e2); }
      AKS.refreshAdminProducts();
      await loadList();
    } catch (e) {
      console.error(e);
      alert('No se pudo anular: ' + e.message);
    }
  }

  function detailHtml(p) {
    var h = '<div class="aks-detail">';
    h += '<div class="aks-muted">Registrada por ' + AKS.esc(p.user) +
      ' el ' + AKS.esc(AKS.fmtDateTime(p.createdAt)) + '</div>';
    if (p.currency) {
      h += '<div>Moneda: <strong>' + AKS.esc(CUR_NAME[p.currency] || p.currency) + '</strong>' +
        (p.currency === 'bs' && p.rateBs ? ' · Tasa: ' + Number(p.rateBs).toFixed(2) : '') +
        (p.currency === 'usdt' && p.usdtRate ? ' · USDT a ' + Number(p.usdtRate).toFixed(2) : '') +
        (p.discountAmount > 0
          ? ' · Descuento: <strong>' + fmtCur(p.currency, p.discountAmount) + '</strong>' +
            (p.discountType === 'pct' ? ' (' + p.discountValue + '%)' : '')
          : '') +
        (p.paymentMethod ? ' · Pagada con: ' + AKS.esc(p.paymentMethod) : '') + '</div>';
    }
    if (p.notes) h += '<div>Notas: ' + AKS.esc(p.notes) + '</div>';
    h += '<table class="aks-table"><thead><tr><th>Producto</th>' +
      '<th>Cant.</th><th>Costo</th><th>Costo antes</th>' +
      '<th>Precio antes → después</th></tr></thead><tbody>';
    (p.items || []).forEach(function (x) {
      h += '<tr><td>' + AKS.esc(x.name) + '<br><span class="aks-muted">' +
        AKS.esc(x.code) + '</span></td><td>' + x.qty + '</td><td>' +
        AKS.usd(x.unitCost) + '</td><td>' + AKS.usd(x.costBefore) +
        '</td><td>' + AKS.usd(x.priceBefore) + ' → ' +
        AKS.usd(x.priceAfter) + '</td></tr>';
    });
    h += '</tbody></table></div>';
    return h;
  }

  // ----------------------------------------------------------
  // Historial de costos / precios de un producto
  // ----------------------------------------------------------
  function chartSvg(rows) {
    var W = 640, H = 200, P = 34;
    var vals = [];
    rows.forEach(function (r) {
      vals.push(r.costAfter, r.priceAfter);
    });
    var max = Math.max.apply(null, vals), min = Math.min.apply(null, vals);
    if (max === min) { max = max + 1; min = Math.max(0, min - 1); }
    function X(i) {
      return rows.length === 1 ? W / 2
        : P + (W - 2 * P) * i / (rows.length - 1);
    }
    function Y(v) { return H - P - (H - 2 * P) * (v - min) / (max - min); }
    function line(key, color) {
      var pts = rows.map(function (r, i) {
        return X(i).toFixed(1) + ',' + Y(r[key]).toFixed(1);
      }).join(' ');
      var dots = rows.map(function (r, i) {
        return '<circle cx="' + X(i).toFixed(1) + '" cy="' +
          Y(r[key]).toFixed(1) + '" r="3.5" fill="' + color + '"/>';
      }).join('');
      return '<polyline fill="none" stroke="' + color +
        '" stroke-width="2.5" points="' + pts + '"/>' + dots;
    }
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" ' +
      'style="width:100%;max-width:680px;background:#fff;' +
      'border:1px solid #eee;border-radius:10px" role="img" ' +
      'aria-label="Evolución del costo y del precio de venta">' +
      '<text x="6" y="14" font-size="11" fill="#777">$' +
      max.toFixed(2) + '</text>' +
      '<text x="6" y="' + (H - P + 14) + '" font-size="11" ' +
      'fill="#777">$' + min.toFixed(2) + '</text>' +
      line('costAfter', '#FF6B1A') + line('priceAfter', '#111111') +
      '</svg>' +
      '<div class="aks-muted" style="margin:.3rem 0 .8rem">' +
      '<span style="color:#FF6B1A;font-weight:700">● Costo</span> &nbsp; ' +
      '<span style="color:#111;font-weight:700">● Precio de venta</span>' +
      '</div>';
  }

  async function showHistory(p) {
    var box = $('aksC-history');
    box.innerHTML = '<div class="aks-muted">Cargando historial...</div>';
    try {
      var snap = await AKS.db().collection('costHistory')
        .where('productId', '==', p.id).get();
      var rows = [];
      snap.forEach(function (d) { rows.push(d.data()); });
      rows.sort(function (a, b) {
        return String(a.createdAt).localeCompare(String(b.createdAt));
      });
      var h = '<h3 style="margin:.6rem 0">' + AKS.esc(p.name) +
        ' <span class="aks-muted">(' + AKS.esc(p.code) + ')</span></h3>';
      if (!rows.length) {
        box.innerHTML = h + '<div class="aks-muted">Este producto ' +
          'todavía no tiene cambios registrados. Se guardan al ' +
          'registrar facturas de compra o al editar costos y precios.</div>';
        return;
      }
      h += chartSvg(rows);
      h += '<div class="aks-wrap"><table class="aks-table"><thead><tr>' +
        '<th>Fecha</th><th>Origen</th><th>Costo</th><th>Var. costo</th>' +
        '<th>Precio venta</th><th>Proveedor / Factura</th></tr></thead><tbody>';
      rows.slice().reverse().forEach(function (r) {
        var varPct = r.costBefore > 0
          ? ((r.costAfter - r.costBefore) / r.costBefore * 100) : null;
        var varTxt = varPct === null ? '-' :
          '<span class="' + (varPct > 0 ? 'aks-bad' : 'aks-ok') + '">' +
          (varPct > 0 ? '+' : '') + varPct.toFixed(1) + '%</span>';
        var origen = r.type === 'compra' ? 'Factura de compra'
          : (r.type === 'alta' ? 'Alta del producto'
            : (r.type === 'precio_lote' ? 'Cambio de precio (lote)'
              : (r.type === 'precio_sugerido' ? 'Precio sugerido aplicado' : 'Edición manual')));
        h += '<tr><td>' + AKS.esc(AKS.fmtDateTime(r.createdAt)) + '</td>' +
          '<td>' + origen + '</td>' +
          '<td>' + AKS.usd(r.costBefore) + ' → ' + AKS.usd(r.costAfter) +
          '</td><td>' + varTxt + '</td>' +
          '<td>' + AKS.usd(r.priceBefore) + ' → ' + AKS.usd(r.priceAfter) +
          '</td><td>' + AKS.esc(r.supplier || '') +
          (r.invoiceNumber ? ' · ' + AKS.esc(r.invoiceNumber) : '') +
          '</td></tr>';
      });
      h += '</tbody></table></div>';
      box.innerHTML = h;
    } catch (e) {
      console.error('Historial:', e);
      box.innerHTML = '<span class="aks-bad">No se pudo cargar: ' +
        AKS.esc(e.message) + '</span>';
    }
  }

  // ----------------------------------------------------------
  // Eventos
  // ----------------------------------------------------------
  function bind() {
    root.addEventListener('input', function (ev) {
      var t = ev.target;
      if (t.id === 'aksC-search') {
        renderResults('aksC-results', t.value, function (p) {
          addItem(p);
          t.value = '';
          $('aksC-results').innerHTML = '';
        });
        return;
      }
      if (t.id === 'aksC-hsearch') {
        renderResults('aksC-hresults', t.value, function (p) {
          $('aksC-hresults').innerHTML = '';
          t.value = '';
          showHistory(p);
        });
        return;
      }
      if (t.id === 'aksC-dval' || t.id === 'aksC-brate') {
        recomputeAll();
        return;
      }
      var f = t.getAttribute('data-f');
      if (!f) return;
      var tr = t.closest('tr');
      var i = tr ? parseInt(tr.getAttribute('data-i'), 10) : -1;
      var it = items[i];
      if (!it) return;
      if (f === 'qty') {
        it.qty = AKS.q(parseFloat(String(t.value).replace(',', '.')));
        recomputeAll();
        return;
      } else if (f === 'cost') {
        it.unitCost = AKS.r2(AKS.num(t.value));
        recomputeAll();
        return;
      } else if (f === 'margin') {
        it.margin = AKS.num(t.value);
        it.newPrice = priceFrom(it);
      }
      refreshRow(i);
      refreshTotals();
    });

    root.addEventListener('click', function (ev) {
      var t = ev.target;
      var act = t.getAttribute && t.getAttribute('data-act');
      if (act === 'remove') {
        var tr = t.closest('tr');
        var i = parseInt(tr.getAttribute('data-i'), 10);
        items.splice(i, 1);
        renderItems();
        recomputeAll();
      } else if (act === 'void') {
        voidPurchase(t.getAttribute('data-id'));
      } else if (act === 'detail') {
        var row = $('aksC-d-' + t.getAttribute('data-id'));
        if (row) {
          row.style.display = row.style.display === 'none' ? '' : 'none';
        }
      } else if (t.id === 'aksC-save') {
        save();
      } else if (t.id === 'aksC-clear') {
        if (!items.length || confirm('¿Vaciar la factura actual?')) {
          items = [];
          renderItems();
        }
      }
    });
  }

  // ----------------------------------------------------------
  // Apertura de la sección
  // ----------------------------------------------------------
  async function open() {
    try {
      await AKS.loadProducts(true);
      rate = await AKS.getRate(true);
    } catch (e) {
      console.error(e);
      alert(e.message);
    }
    try {
      var u = await AKS.db().collection('settings').doc('usdtRate').get();
      usdtRate = u.exists ? (Number(u.data().value) || 0) : 0;
    } catch (e) { usdtRate = 0; }
    if (!$('aksC-date').value) $('aksC-date').value = AKS.dateKey();
    updateCurrencyUi();
    renderItems();
    recomputeAll();
    loadList();
  }

  AKS.init(function () {
    root = AKS.addSection('compras', html());
    if (!root) return;
    bind();
    updateCurrencyUi();
    root.addEventListener('change', function (ev) {
      var id = ev.target.id;
      if (id === 'aksC-cond') {
        var credit = ev.target.value === 'credit';
        $('aksC-methodBox').style.display = credit ? 'none' : '';
        $('aksC-dueBox').style.display = credit ? '' : 'none';
        if (credit && !$('aksC-due').value) {
          $('aksC-due').value = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
        }
      } else if (id === 'aksC-cur') {
        updateCurrencyUi();
        recomputeAll();
        if (items.length) {
          alert('Cambiaste la moneda de la factura. Los costos que ya escribiste no se convierten: revísalos.');
        }
      } else if (id === 'aksC-dtype' || id === 'aksC-brate' || id === 'aksC-dval') {
        recomputeAll();
      }
    });
    AKS.addMenuItem('Compras / Facturas', 'compras', open, 'inventario');
  });

  // Exponer para pruebas
  AKS.compras = { open: open, save: save, addItem: addItem,
    getItems: function () { return items; } };
})();
