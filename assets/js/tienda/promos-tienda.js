// Aplica en la tienda las promociones con fecha creadas en el panel (settings/flashSales.promos).
// Gana el mayor descuento entre el propio del producto y la promoción; no se suman.
window.akPromo = function (p, flashDoc) {
  try {
    var list = (flashDoc && flashDoc.exists() && flashDoc.data().promos) || [];
    var d = new Date();
    var hoy = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    var nz = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(); };
    list.forEach(function (x) {
      var pct = Number(x.pct) || 0;
      if (hoy < x.from || hoy > x.to || pct <= (Number(p.discount) || 0) || pct > 90) return;
      var ok = x.type === 'productos' ? x.values.indexOf(p.id) !== -1
        : x.values.some(function (v) { return nz(v) === nz(x.type === 'marca' ? p.brand : p.category); });
      var f = /^(\d{4})-(\d{2})-(\d{2})$/.exec(x.to);
      if (ok) { p.discount = pct; p._promoFin = f ? f[3] + '/' + f[2] + '/' + f[1] : ''; }
    });
  } catch (e) { /* sin promociones */ }
};
