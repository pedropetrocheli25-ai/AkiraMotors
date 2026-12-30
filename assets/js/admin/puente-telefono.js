// Teléfono como escáner de la PC. Ambos entran al panel con la MISMA cuenta.
// Las lecturas viajan por Firestore: scanSessions/{uid}/events
(function () {
  'use strict';
  var AKS = window.AKS;
  if (!AKS || window.AKS_PUENTE) return;
  window.AKS_PUENTE = true;

  function $(id) { return document.getElementById(id); }
  function toast(m) { AKS.ui && AKS.ui.toast ? AKS.ui.toast(m) : alert(m); }
  function eventos() {
    var u = firebase.auth().currentUser;
    if (!u) throw new Error('Inicia sesión primero');
    return firebase.firestore().collection('scanSessions').doc(u.uid).collection('events');
  }
  var parar = null, pendientes = 0, ocupado = Promise.resolve();

  var html = '<h2 class="section-title">Teléfono escáner</h2>' +
    '<div class="alert-info">Entra al panel en el teléfono y en la PC con la <strong>misma cuenta</strong>. ' +
    'En la PC pulsa "Recibir en esta PC" y en el teléfono "Escanear con este teléfono".</div>' +
    '<div class="admin-card"><h3>En la PC</h3><div class="aks-inline">' +
    '<button type="button" class="btn btn-primary" id="ptRecibir">Recibir en esta PC</button></div>' +
    '<div id="ptEstado" class="aks-muted" style="margin-top:.6rem">Desactivado</div>' +
    '<div id="ptUltimo" style="font-size:1.6rem;font-weight:700;margin-top:.4rem"></div></div>' +
    '<div class="admin-card"><h3>En el teléfono</h3><div class="aks-inline">' +
    '<button type="button" class="btn btn-primary" id="ptEscanear">Escanear con este teléfono</button></div>' +
    '<label style="display:flex;gap:.5rem;margin-top:.6rem"><input type="checkbox" id="ptContinuo" checked> Modo continuo (sin marcar: una lectura y pausa)</label>' +
    '<div id="ptTel" class="aks-muted" style="margin-top:.6rem"></div></div>';

  // ---------- PC ----------
  async function entregar(code) {
    await AKS.loadProducts(false);
    var p = AKS.findByCode ? AKS.findByCode(code) : null;
    var activa = document.querySelector('#section-caja.active, #section-rapido.active');
    if (activa && activa.id === 'section-caja') {
      if (!p) return 'No existe: ' + code;
      if (!(p.stock > 0)) return 'Sin existencia: ' + p.name;
      AKS.caja.addProduct(p);
      return 'Agregado: ' + p.name;
    }
    if (activa && $('qpCode')) {
      $('qpCode').value = code;
      $('qpCode').dispatchEvent(new Event('input', { bubbles: true }));
      return p ? 'Ya existe: ' + p.name : 'Código puesto en Producto rápido';
    }
    var id = { products: 'adminProductSearch', edicion: 'edQ', conteo: 'aksN-q' };
    var sec = document.querySelector('.admin-section.active');
    var campo = sec && $(id[sec.id.replace('section-', '')]);
    if (campo) {
      campo.value = p ? p.code : code;
      campo.dispatchEvent(new Event('input', { bubbles: true }));
    }
    return p ? p.name : 'No existe: ' + code;
  }

  async function procesar(doc) {
    var ref = doc.ref, d = doc.data();
    // Solo una pestaña de la PC toma cada lectura
    var mia = await firebase.firestore().runTransaction(async function (tx) {
      var s = await tx.get(ref);
      if (!s.exists || s.data().done) return false;
      tx.update(ref, { done: true });
      return true;
    });
    if (!mia) return;
    var res;
    if (d.enCola && !confirm('Lectura guardada sin conexión: ' + d.code + '. ¿Aplicarla ahora?')) res = 'Descartada en la PC';
    else res = await entregar(d.code);
    $('ptUltimo').textContent = d.code + ' · ' + res;
    toast(res);
    await ref.update({ result: res });
  }

  function detener() {
    if (parar) parar();
    parar = null;
    $('ptRecibir').textContent = 'Recibir en esta PC';
    $('ptEstado').textContent = 'Desactivado';
  }

  async function recibir() {
    if (parar) return detener();
    try {
      // Lo que quedó pendiente de antes no se aplica solo
      var viejos = await eventos().where('done', '==', false).get();
      await Promise.all(viejos.docs.map(function (d) { return d.ref.delete(); }));
      parar = eventos().where('done', '==', false).onSnapshot(function (snap) {
        snap.docChanges().forEach(function (c) {
          if (c.type !== 'added') return;
          ocupado = ocupado.then(function () { return procesar(c.doc); })
            .catch(function (e) { toast('Lectura no aplicada: ' + e.message); });
        });
      }, function (e) { detener(); $('ptEstado').textContent = 'Error: ' + e.message; });
      $('ptRecibir').textContent = 'Desactivar';
      $('ptEstado').textContent = 'Recibiendo. Abre Caja, Producto rápido o un buscador.';
    } catch (e) { $('ptEstado').textContent = 'No se pudo activar: ' + e.message + ' (¿publicaste las reglas de Firestore?)'; }
  }

  // ---------- Teléfono ----------
  function estadoTel(m) {
    $('ptTel').textContent = m + (pendientes ? ' · pendientes de enviar: ' + pendientes : '');
  }
  function enviar(code) {
    var ref;
    try { ref = eventos().doc(); } catch (e) { return e.message; }
    var sinRed = !navigator.onLine;
    pendientes++;
    // Firestore guarda el envío y lo reintenta solo mientras la pestaña siga abierta
    ref.set({ code: String(code).slice(0, 120), done: false, result: '', enCola: sinRed, createdAt: new Date().toISOString() })
      .then(function () {
        pendientes--;
        var listo = false;
        var off = ref.onSnapshot(function (s) {
          var r = s.exists && s.data().result;
          if (!r) return;
          listo = true; off(); estadoTel(r); toast(r);
          if (navigator.vibrate) navigator.vibrate([40, 60, 40]);
        });
        setTimeout(function () { if (!listo) { off(); estadoTel('La PC no respondió. Revisa que esté recibiendo.'); } }, 20000);
      })
      .catch(function (e) { pendientes--; estadoTel('No se envió: ' + e.message); });
    estadoTel((sinRed ? 'Sin conexión, en cola: ' : 'Enviado: ') + code);
    return sinRed ? 'En cola' : 'Enviado';
  }
  function escanear() {
    if (!window.aksScan) return toast('El escáner todavía no está listo');
    window.aksScan.open({ title: 'Enviar a la PC', continuous: $('ptContinuo').checked, onCode: enviar });
  }

  AKS.init(function () {
    var root = AKS.addSection('puente', html);
    if (!root) return;
    AKS.addMenuItem('Teléfono escáner', 'puente', function () {}, 'inventario');
    $('ptRecibir').addEventListener('click', recibir);
    $('ptEscanear').addEventListener('click', escanear);
    firebase.auth().onAuthStateChanged(function (u) { if (!u && parar) detener(); });
  });
})();
