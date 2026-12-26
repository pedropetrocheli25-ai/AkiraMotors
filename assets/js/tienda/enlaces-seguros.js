// Tienda: bloquea enlaces que ejecutan código (javascript:, data:, vbscript:)
// en el carrusel, redes sociales o cualquier otro enlace. Se inyecta desde worker.js.
(function () {
  'use strict';
  function revisar(e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    // a.protocol ya viene normalizado (mayúsculas, espacios y saltos no lo engañan)
    if (a && /^(javascript|data|vbscript):$/.test(a.protocol)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }
  document.addEventListener('click', revisar, true);
  document.addEventListener('auxclick', revisar, true);
})();
