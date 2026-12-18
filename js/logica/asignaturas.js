// Asignaturas y sus colores. La función envolvente evita choques de nombres entre scripts clásicos.
(function () {
  const MAXIMO_ACTIVAS = 12;
  const LARGO_MAXIMO_NOMBRE = 30;
  // Nombres de las clases CSS de DESIGN.md: c1-c6 lisas y c7-c12 con rayas.
  const CLASES_COLOR = Array.from({ length: MAXIMO_ACTIVAS }, (_, indice) => `c${indice + 1}`);

  const NOMBRES_INICIALES = [
    'Programación',
    'Bases de datos',
    'Sistemas informáticos',
    'Lenguajes de marcas',
    'Entornos de desarrollo',
    'Itinerario empleabilidad I',
  ];

  // Se crea una lista nueva cada vez para que nadie modifique la de partida.
  function asignaturasIniciales() {
    return NOMBRES_INICIALES.map((nombre, indice) => ({
      id: `a${indice + 1}`,
      nombre,
      color: CLASES_COLOR[indice],
      borrada: false,
    }));
  }

  // Las borradas no reservan color. Devuelve null si ya no queda ninguno libre.
  function claseColorLibre(asignaturas) {
    const usadas = new Set(asignaturas.filter((asignatura) => !asignatura.borrada).map((asignatura) => asignatura.color));
    return CLASES_COLOR.find((clase) => !usadas.has(clase)) ?? null;
  }

  // Edición de la lista. Nada modifica la entrada: si sale bien devuelven { ok: true, cambios } (para copiar en
  // los datos y guardar); si no, { ok: false, motivo, mensaje } y no hay nada que guardar.
  const MENSAJES = {
    vacio: 'Escribe un nombre para la asignatura.',
    largo: `El nombre puede tener como máximo ${LARGO_MAXIMO_NOMBRE} caracteres.`,
    repetido: 'Ya hay una asignatura con ese nombre.',
    maximo: `Ya tienes ${MAXIMO_ACTIVAS} asignaturas, que es el máximo.`,
    noExiste: 'Esa asignatura ya no está en la lista.',
    enEstudio: 'No se puede borrar la asignatura del estudio en curso.',
    ultima: 'Tiene que quedar al menos una asignatura.',
    nadaQueDeshacer: 'No hay ningún borrado que deshacer.',
  };

  const rechazo = (motivo, mensaje = MENSAJES[motivo]) => ({ ok: false, motivo, mensaje });

  const activas = (asignaturas) => asignaturas.filter((asignatura) => !asignatura.borrada);

  const buscarActiva = (asignaturas, id) => activas(asignaturas).find((asignatura) => asignatura.id === id);

  // NFC para que una letra con tilde cuente como un solo carácter, venga como venga escrita.
  const limpiarNombre = (nombre) => nombre.normalize('NFC').replace(/\s+/g, ' ').trim();

  // Para comparar: sin mayúsculas ni tildes. Se parte por la ñ para que no se quede en n.
  const claveNombre = (nombre) => limpiarNombre(nombre)
    .toLowerCase()
    .split('ñ')
    .map((trozo) => trozo.normalize('NFD').replace(/\p{M}/gu, ''))
    .join('ñ');

  // Las borradas no reservan nombre.
  const nombreEnUso = (asignaturas, nombre) =>
    activas(asignaturas).some((asignatura) => claveNombre(asignatura.nombre) === claveNombre(nombre));

  // El largo es el de lo que se ve: un emoji, aunque ocupe varias unidades UTF-16, cuenta 1.
  const separadorCaracteres = new Intl.Segmenter('es', { granularity: 'grapheme' });
  // Lo usan el alta, el cambio de nombre, el contador y la validación de lo guardado: todos cuentan igual.
  const largoNombre = (nombre) => [...separadorCaracteres.segment(limpiarNombre(nombre))].length;

  // Motivo por el que no vale un nombre ya limpio, o null. "otras" no incluye la que se está renombrando.
  function motivoNombre(otras, nombre) {
    if (nombre === '') return 'vacio';
    if (largoNombre(nombre) > LARGO_MAXIMO_NOMBRE) return 'largo';
    return nombreEnUso(otras, nombre) ? 'repetido' : null;
  }

  // Cambia una sola asignatura de la lista.
  const conCambios = (asignaturas, id, cambios) =>
    asignaturas.map((asignatura) => (asignatura.id === id ? { ...asignatura, ...cambios } : asignatura));

  function anadirAsignatura(asignaturas, nombre) {
    if (activas(asignaturas).length >= MAXIMO_ACTIVAS) return rechazo('maximo');
    const limpio = limpiarNombre(nombre);
    const motivo = motivoNombre(asignaturas, limpio);
    if (motivo) return rechazo(motivo);
    // Las borradas siguen en la lista, así que un id nunca se reutiliza ni hereda su historial.
    const ids = new Set(asignaturas.map((asignatura) => asignatura.id));
    let numero = 1;
    while (ids.has(`a${numero}`)) numero += 1;
    const asignatura = { id: `a${numero}`, nombre: limpio, color: claseColorLibre(asignaturas), borrada: false };
    return { ok: true, cambios: { asignaturas: [...asignaturas, asignatura] }, asignatura };
  }

  function renombrarAsignatura(asignaturas, id, nombre) {
    if (!buscarActiva(asignaturas, id)) return rechazo('noExiste');
    const limpio = limpiarNombre(nombre);
    const motivo = motivoNombre(asignaturas.filter((asignatura) => asignatura.id !== id), limpio);
    if (motivo) return rechazo(motivo);
    return { ok: true, cambios: { asignaturas: conCambios(asignaturas, id, { nombre: limpio }) } };
  }

  // Solo se marca como borrada: sus sesiones siguen mostrando nombre y color.
  // "borrado" es lo que pide deshacerBorrado. No se guarda: quien llama conserva solo el último
  // y lo descarta (poniéndolo a null) al salir de Ajustes.
  function borrarAsignatura({ asignaturas, enCurso }, id) {
    if (!buscarActiva(asignaturas, id)) return rechazo('noExiste');
    const estudioEmpezado = enCurso.fase === 'estudio' && enCurso.situacion !== 'lista';
    if (estudioEmpezado && enCurso.asignaturaId === id) return rechazo('enEstudio');
    if (activas(asignaturas).length === 1) return rechazo('ultima');
    const cambios = { asignaturas: conCambios(asignaturas, id, { borrada: true }) };
    // Si era la elegida, hay que elegir otra antes de estudiar.
    if (enCurso.asignaturaId === id) cambios.enCurso = { ...enCurso, asignaturaId: null };
    return { ok: true, cambios, borrado: { asignaturaId: id } };
  }

  // Un rechazo no gasta el "borrado": se puede volver a intentar.
  function deshacerBorrado(asignaturas, borrado) {
    const asignatura = asignaturas.find((candidata) => candidata.id === borrado?.asignaturaId);
    if (!asignatura?.borrada) return rechazo('nadaQueDeshacer');
    if (activas(asignaturas).length >= MAXIMO_ACTIVAS) return rechazo('maximo');
    if (nombreEnUso(asignaturas, asignatura.nombre)) {
      return rechazo('repetido', `No se puede deshacer: ya hay otra asignatura llamada como "${asignatura.nombre}".`);
    }
    // Recupera su color salvo que ya lo use otra activa.
    const colorOcupado = activas(asignaturas).some((otra) => otra.color === asignatura.color);
    const color = colorOcupado ? claseColorLibre(asignaturas) : asignatura.color;
    return { ok: true, cambios: { asignaturas: conCambios(asignaturas, asignatura.id, { borrada: false, color }) } };
  }

  const api = {
    MAXIMO_ACTIVAS,
    LARGO_MAXIMO_NOMBRE,
    CLASES_COLOR,
    largoNombre,
    asignaturasIniciales,
    claseColorLibre,
    anadirAsignatura,
    renombrarAsignatura,
    borrarAsignatura,
    deshacerBorrado,
  };

  // En Node (pruebas) se exporta como módulo; en el navegador se suma a Clepsidra sin pisar lo ya puesto.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    globalThis.Clepsidra = Object.assign(globalThis.Clepsidra || {}, api);
  }
})();
