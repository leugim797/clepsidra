// Único archivo que toca localStorage. Todo va en una sola clave: así cada guardado es completo o no se hace,
// y no puede quedar una sesión apuntada con la fase todavía en curso (se contaría dos veces).
(function () {
  const enNode = typeof module !== 'undefined' && Boolean(module.exports);
  const logica = enNode
    ? { ...require('./logica/asignaturas.js'), ...require('./logica/temporizador.js') }
    : globalThis.Clepsidra;

  const CLAVE_DATOS = 'clepsidra.datos';
  const CLAVE_COPIA = 'clepsidra.copiaDanada';
  const VERSION_DATOS = 1;

  function datosIniciales() {
    return {
      version: VERSION_DATOS,
      sesiones: [],
      asignaturas: logica.asignaturasIniciales(),
      ajustes: { ...logica.AJUSTES_INICIALES },
      sonido: true,
      ...logica.estadoInicial(),
    };
  }

  // Comprobaciones de forma y tipos: lo guardado puede venir roto o editado a mano.
  const esObjeto = (valor) => typeof valor === 'object' && valor !== null && !Array.isArray(valor);
  const esEntero = (valor, minimo, maximo = Number.MAX_SAFE_INTEGER) =>
    Number.isInteger(valor) && valor >= minimo && valor <= maximo;
  // El máximo es el último instante que admite Date.
  const esInstante = (valor) => esEntero(valor, 0, 8.64e15);

  function asignaturasValidas(asignaturas) {
    if (!Array.isArray(asignaturas)) return false;
    const todasBien = asignaturas.every((asignatura) =>
      esObjeto(asignatura) &&
      typeof asignatura.id === 'string' && asignatura.id !== '' &&
      typeof asignatura.nombre === 'string' && asignatura.nombre.trim() !== '' &&
      logica.largoNombre(asignatura.nombre) <= logica.LARGO_MAXIMO_NOMBRE &&
      logica.CLASES_COLOR.includes(asignatura.color) &&
      typeof asignatura.borrada === 'boolean');
    return todasBien &&
      new Set(asignaturas.map((asignatura) => asignatura.id)).size === asignaturas.length &&
      asignaturas.filter((asignatura) => !asignatura.borrada).length <= logica.MAXIMO_ACTIVAS;
  }

  function ajustesValidos(ajustes) {
    return esObjeto(ajustes) &&
      Object.keys(logica.LIMITES_AJUSTES).every((nombre) => logica.ajusteValido(nombre, ajustes[nombre]));
  }

  function sesionValida(sesion, idsConocidos) {
    return esObjeto(sesion) &&
      idsConocidos.has(sesion.asignaturaId) &&
      esInstante(sesion.inicio) &&
      esEntero(sesion.duracionMs, 0) &&
      typeof sesion.completada === 'boolean' &&
      esEntero(sesion.pausas, 0);
  }

  // Cada situación exige los campos que la lógica va a usar.
  function enCursoValido(enCurso, idsConocidos) {
    if (!esObjeto(enCurso) || !['estudio', 'descanso', 'descansoLargo'].includes(enCurso.fase)) return false;
    if (enCurso.asignaturaId !== null && !idsConocidos.has(enCurso.asignaturaId)) return false;
    if (!esEntero(enCurso.pausas, 0)) return false;
    if (enCurso.situacion === 'lista') return true;
    if (enCurso.fase === 'estudio' && enCurso.asignaturaId === null) return false;
    if (!esEntero(enCurso.duracionMs, 1) || !esInstante(enCurso.inicio)) return false;
    if (enCurso.situacion === 'enMarcha') return esInstante(enCurso.finPrevisto) && esInstante(enCurso.marca);
    return enCurso.situacion === 'enPausa' && esEntero(enCurso.restanteMs, 0, enCurso.duracionMs);
  }

  function contadorValido(contador) {
    return esObjeto(contador) &&
      (contador.dia === null || (typeof contador.dia === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(contador.dia))) &&
      esEntero(contador.completadas, 0);
  }

  function datosValidos(datos) {
    if (!esObjeto(datos) || datos.version !== VERSION_DATOS || !asignaturasValidas(datos.asignaturas)) return false;
    const idsConocidos = new Set(datos.asignaturas.map((asignatura) => asignatura.id));
    return Array.isArray(datos.sesiones) &&
      datos.sesiones.every((sesion) => sesionValida(sesion, idsConocidos)) &&
      ajustesValidos(datos.ajustes) &&
      typeof datos.sonido === 'boolean' &&
      enCursoValido(datos.enCurso, idsConocidos) &&
      contadorValido(datos.contador);
  }

  // Solo leer la propiedad ya puede lanzar un error si el navegador bloquea el almacenamiento.
  function almacenamientoDelNavegador() {
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  }

  // Las pruebas le pasan un almacenamiento falso; la app no le pasa nada.
  function crearAlmacen(almacenamiento = almacenamientoDelNavegador()) {
    function textoValido(texto) {
      try {
        return datosValidos(JSON.parse(texto));
      } catch {
        return false;
      }
    }

    // Antes de pisar datos dañados se copia su texto original en una clave libre (nunca sobre otra copia).
    // Un texto vacío no tiene nada que conservar. Si la copia falla, lanza y el original se queda como está.
    function conservarOriginalDanado() {
      const original = almacenamiento.getItem(CLAVE_DATOS);
      if (original === null || original === '' || textoValido(original)) return;
      let clave = CLAVE_COPIA;
      for (let numero = 2; ![null, original].includes(almacenamiento.getItem(clave)); numero += 1) {
        clave = `${CLAVE_COPIA}.${numero}`;
      }
      almacenamiento.setItem(clave, original);
    }

    // aviso: null, 'datosDanados' o 'inaccesible'. Nunca lanza y no escribe nada.
    function cargar() {
      let texto;
      try {
        texto = almacenamiento.getItem(CLAVE_DATOS);
      } catch {
        return { datos: datosIniciales(), aviso: 'inaccesible' };
      }
      if (texto === null) return { datos: datosIniciales(), aviso: null };
      try {
        const datos = JSON.parse(texto);
        if (datosValidos(datos)) return { datos, aviso: null };
      } catch {
        // JSON roto: se trata igual que una forma inválida.
      }
      return { datos: datosIniciales(), aviso: 'datosDanados' };
    }

    // error: null, 'datosInvalidos' (no pisa lo guardado), 'lleno' o 'inaccesible'. Nunca lanza.
    function guardar(datos) {
      if (!datosValidos(datos)) return { ok: false, error: 'datosInvalidos' };
      try {
        conservarOriginalDanado();
        almacenamiento.setItem(CLAVE_DATOS, JSON.stringify(datos));
        return { ok: true, error: null };
      } catch (fallo) {
        const lleno = fallo?.name === 'QuotaExceededError' || fallo?.name === 'NS_ERROR_DOM_QUOTA_REACHED';
        return { ok: false, error: lleno ? 'lleno' : 'inaccesible' };
      }
    }

    return { cargar, guardar };
  }

  const api = { CLAVE_DATOS, CLAVE_COPIA, datosIniciales, crearAlmacen };

  // En Node (pruebas) se exporta como módulo; en el navegador se suma a Clepsidra sin pisar lo ya puesto.
  if (enNode) {
    module.exports = api;
  } else {
    globalThis.Clepsidra = Object.assign(globalThis.Clepsidra || {}, api);
  }
})();
