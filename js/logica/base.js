// Función envolvente: los scripts clásicos comparten ámbito global y así no chocan sus nombres.
(function () {
  const api = {
    NOMBRE_APP: 'Clepsidra',
  };

  // En Node (pruebas) se exporta como módulo; en el navegador se suma a Clepsidra sin pisar lo ya puesto.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    globalThis.Clepsidra = Object.assign(globalThis.Clepsidra || {}, api);
  }
})();
