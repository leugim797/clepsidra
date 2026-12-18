// Temporizador y ciclo Pomodoro, en funciones puras: reciben el estado y la hora (ms) y no modifican la entrada.
// estado = { enCurso, contador }. Las acciones devuelven { estado, sesion, evento }, salvo elegirAsignatura,
// que devuelve el estado. La interfaz copia el estado devuelto con Object.assign(datos, estado) y, si viene
// una sesión (puede venir de cualquier acción, si la fase ya había vencido), la añade a datos.sesiones.
(function () {
  const MS_POR_MINUTO = 60000;
  const AJUSTES_INICIALES = Object.freeze({ estudio: 25, descanso: 5, descansoLargo: 15, sesionesPorCiclo: 4 });

  // Límites de cada ajuste: los usan el cambio desde Ajustes y la validación de lo guardado.
  const LIMITES_AJUSTES = Object.freeze({
    estudio: { minimo: 1, maximo: 120, mensaje: 'El tiempo de estudio tiene que ser un número entero de 1 a 120 minutos.' },
    descanso: { minimo: 1, maximo: 120, mensaje: 'El descanso tiene que ser un número entero de 1 a 120 minutos.' },
    descansoLargo: { minimo: 1, maximo: 120, mensaje: 'El descanso largo tiene que ser un número entero de 1 a 120 minutos.' },
    sesionesPorCiclo: { minimo: 1, maximo: 12, mensaje: '"Cada cuántas sesiones" tiene que ser un número entero de 1 a 12.' },
  });

  function ajusteValido(nombre, valor) {
    const { minimo, maximo } = LIMITES_AJUSTES[nombre];
    return Number.isInteger(valor) && valor >= minimo && valor <= maximo;
  }

  // cambios trae uno o varios ajustes (números); si alguno falla no se aplica ninguno.
  // No toca la fase ni el contador: una fase empezada lleva su duración y una propuesta lee los ajustes al momento.
  // Antes de llamarla hay que pasar por actualizar, para que una fase ya vencida termine con los ajustes antiguos.
  function cambiarAjustes(ajustes, cambios) {
    const nombres = Object.keys(LIMITES_AJUSTES).filter((nombre) => Object.hasOwn(cambios, nombre));
    const errores = nombres
      .filter((nombre) => !ajusteValido(nombre, cambios[nombre]))
      .map((nombre) => ({ campo: nombre, motivo: 'fueraDeLimites', mensaje: LIMITES_AJUSTES[nombre].mensaje }));
    if (errores.length > 0) return { ok: false, errores };
    const nuevos = { ...ajustes };
    for (const nombre of nombres) nuevos[nombre] = cambios[nombre];
    return { ok: true, cambios: { ajustes: nuevos } };
  }

  // Botones − y + del temporizador: del valor que haya (52, 1...) al múltiplo de 5 anterior (-1) o siguiente (1),
  // sin salir de los límites del estudio.
  function saltoEstudio(minutos, sentido) {
    const PASO = 5;
    const multiplo = sentido < 0 ? Math.ceil(minutos / PASO) - 1 : Math.floor(minutos / PASO) + 1;
    const { minimo, maximo } = LIMITES_AJUSTES.estudio;
    return Math.min(maximo, Math.max(minimo, multiplo * PASO));
  }

  // Fase propuesta y sin empezar: la duración se toma de los ajustes al empezarla.
  function faseLista(fase, asignaturaId) {
    return {
      fase,
      situacion: 'lista',
      asignaturaId,
      duracionMs: null,
      inicio: null,
      finPrevisto: null,
      restanteMs: null,
      pausas: 0,
      marca: null,
    };
  }

  function estadoInicial() {
    return { enCurso: faseLista('estudio', null), contador: { dia: null, completadas: 0 } };
  }

  function resultado(estado, sesion = null, evento = null) {
    return { estado, sesion, evento };
  }

  // Día en hora local: el contador cambia a las 00:00 del usuario, no a las de UTC.
  function claveDia(ahora) {
    const fecha = new Date(ahora);
    const dosCifras = (numero) => String(numero).padStart(2, '0');
    return `${fecha.getFullYear()}-${dosCifras(fecha.getMonth() + 1)}-${dosCifras(fecha.getDate())}`;
  }

  function contadorDelDia(contador, ahora) {
    const hoy = claveDia(ahora);
    return contador.dia === hoy ? contador : { dia: hoy, completadas: 0 };
  }

  // El "n" de "sesión n de 4". Una sesión de estudio ya empezada conserva su número aunque pase la medianoche.
  function numeroSesion(estado, ahora, ajustes) {
    const { enCurso, contador } = estado;
    const estudioEmpezado = enCurso.fase === 'estudio' && enCurso.situacion !== 'lista';
    const vigente = estudioEmpezado ? contador : contadorDelDia(contador, ahora);
    return (vigente.completadas % ajustes.sesionesPorCiclo) + 1;
  }

  // Siempre sale de la hora de fin (nunca de contar ticks); se acota por si cambia el reloj del equipo.
  function restanteMs(estado, ahora, ajustes) {
    const { enCurso } = estado;
    if (enCurso.situacion === 'lista') return ajustes[enCurso.fase] * MS_POR_MINUTO;
    if (enCurso.situacion === 'enPausa') return enCurso.restanteMs;
    return Math.min(enCurso.duracionMs, Math.max(0, enCurso.finPrevisto - ahora));
  }

  function haVencido(enCurso, ahora) {
    return enCurso.situacion === 'enMarcha' && ahora >= enCurso.finPrevisto;
  }

  function crearSesion(enCurso, duracionRealMs, completada) {
    return {
      asignaturaId: enCurso.asignaturaId,
      inicio: enCurso.inicio,
      duracionMs: duracionRealMs,
      completada,
      pausas: enCurso.pausas,
    };
  }

  // La fase ha llegado a su hora de fin con la pestaña abierta.
  function terminarFase(estado, ajustes) {
    const { enCurso, contador } = estado;
    if (enCurso.fase !== 'estudio') {
      return resultado({ enCurso: faseLista('estudio', enCurso.asignaturaId), contador }, null, 'finDescanso');
    }
    const completadas = contador.completadas + 1;
    const descanso = completadas % ajustes.sesionesPorCiclo === 0 ? 'descansoLargo' : 'descanso';
    return resultado(
      { enCurso: faseLista(descanso, enCurso.asignaturaId), contador: { ...contador, completadas } },
      crearSesion(enCurso, enCurso.duracionMs, true),
      'finEstudio',
    );
  }

  // Tick con la pestaña abierta: aunque la hora haya saltado sin ticks, la fase terminó a su hora de fin.
  // Pausar, abandonar y marcar pasan por aquí primero: una fase vencida ya no admite esas acciones.
  function actualizar(estado, ahora, ajustes) {
    return haVencido(estado.enCurso, ahora) ? terminarFase(estado, ajustes) : resultado(estado);
  }

  // Cambia solo la fase en curso.
  function conEnCurso(estado, cambios) {
    return { ...estado, enCurso: { ...estado.enCurso, ...cambios } };
  }

  // Solo se elige entre fases: antes de empezar o en un descanso sin empezar o empezado.
  function elegirAsignatura(estado, asignaturaId) {
    const { fase, situacion } = estado.enCurso;
    if (fase === 'estudio' && situacion !== 'lista') return estado;
    return conEnCurso(estado, { asignaturaId });
  }

  function empezar(estado, ahora, ajustes) {
    const { fase, situacion, asignaturaId } = estado.enCurso;
    if (situacion !== 'lista' || (fase === 'estudio' && !asignaturaId)) return resultado(estado);
    const duracionMs = ajustes[fase] * MS_POR_MINUTO;
    const nuevo = conEnCurso(estado, { situacion: 'enMarcha', duracionMs, inicio: ahora, finPrevisto: ahora + duracionMs, marca: ahora });
    if (fase === 'estudio') nuevo.contador = contadorDelDia(estado.contador, ahora);
    return resultado(nuevo);
  }

  // Sirve para cualquier fase: si el descanso se puede pausar lo decide la interfaz.
  function pausar(estado, ahora, ajustes) {
    if (haVencido(estado.enCurso, ahora)) return terminarFase(estado, ajustes);
    if (estado.enCurso.situacion !== 'enMarcha') return resultado(estado);
    return resultado(conEnCurso(estado, {
      situacion: 'enPausa',
      restanteMs: restanteMs(estado, ahora, ajustes),
      finPrevisto: null,
      pausas: estado.enCurso.pausas + 1,
      marca: ahora,
    }));
  }

  function reanudar(estado, ahora) {
    if (estado.enCurso.situacion !== 'enPausa') return resultado(estado);
    return resultado(conEnCurso(estado, {
      situacion: 'enMarcha',
      finPrevisto: ahora + estado.enCurso.restanteMs,
      restanteMs: null,
      marca: ahora,
    }));
  }

  // Vuelve a proponer estudio sin avanzar el contador. Con menos de 1 minuto estudiado no hay sesión que guardar.
  function cerrarComoAbandonada(estado, duracionRealMs, evento) {
    const { enCurso, contador } = estado;
    return resultado(
      { enCurso: faseLista('estudio', enCurso.asignaturaId), contador },
      duracionRealMs < MS_POR_MINUTO ? null : crearSesion(enCurso, duracionRealMs, false),
      evento,
    );
  }

  // Lo estudiado hoy: todas las sesiones empezadas hoy, también las abandonadas.
  function estudiadoHoy(sesiones, ahora) {
    const hoy = claveDia(ahora);
    const deHoy = sesiones.filter((sesion) => claveDia(sesion.inicio) === hoy);
    return { totalMs: deHoy.reduce((total, sesion) => total + sesion.duracionMs, 0), cantidad: deHoy.length };
  }

  // Reloj mm:ss. Redondea hacia arriba: 00:00 solo aparece cuando de verdad no queda nada.
  function formatoReloj(ms, cifrasMinutos = 2) {
    const segundos = Math.ceil(ms / 1000);
    const minutos = String(Math.floor(segundos / 60)).padStart(cifrasMinutos, '0');
    return `${minutos}:${String(segundos % 60).padStart(2, '0')}`;
  }

  // "1 h 35 min", "2 h" o "35 min", sin contar los segundos sueltos.
  function formatoDuracion(ms) {
    const total = Math.floor(ms / MS_POR_MINUTO);
    const horas = Math.floor(total / 60);
    const minutos = total % 60;
    if (horas === 0) return `${minutos} min`;
    return minutos === 0 ? `${horas} h` : `${horas} h ${minutos} min`;
  }

  // Título de la pestaña. finReciente ('finEstudio', 'finDescanso' o null) solo cuenta mientras la fase
  // siguiente no ha empezado: es el aviso de lo que acaba de terminar.
  function tituloPestana(estado, nombreAsignatura, ahora, ajustes, finReciente = null) {
    const { fase, situacion } = estado.enCurso;
    if (situacion === 'lista') {
      if (finReciente === 'finEstudio' && fase !== 'estudio') return '¡Descanso! · Clepsidra';
      if (finReciente === 'finDescanso' && fase === 'estudio') return 'A estudiar · Clepsidra';
      return 'Clepsidra';
    }
    const reloj = formatoReloj(restanteMs(estado, ahora, ajustes));
    const texto = `${reloj} · ${fase === 'estudio' ? nombreAsignatura : 'Descanso'}`;
    return situacion === 'enPausa' ? `Pausa ${texto}` : texto;
  }

  // Se llama al confirmar; cancelar es no llamarla.
  function abandonar(estado, ahora, ajustes) {
    if (haVencido(estado.enCurso, ahora)) return terminarFase(estado, ajustes);
    const { fase, situacion, duracionMs } = estado.enCurso;
    if (fase !== 'estudio' || situacion === 'lista') return resultado(estado);
    return cerrarComoAbandonada(estado, duracionMs - restanteMs(estado, ahora, ajustes), 'abandonada');
  }

  function saltarDescanso(estado) {
    const { fase, asignaturaId } = estado.enCurso;
    if (fase === 'estudio') return resultado(estado);
    return resultado({ ...estado, enCurso: faseLista('estudio', asignaturaId) });
  }

  // Última señal de vida: la interfaz la llama periódicamente y al cerrar, y después guarda.
  // Quien la llama tiene la pestaña abierta, así que una fase vencida cuenta como terminada.
  function ponerMarca(estado, ahora, ajustes) {
    if (haVencido(estado.enCurso, ahora)) return terminarFase(estado, ajustes);
    if (estado.enCurso.situacion !== 'enMarcha') return resultado(estado);
    return resultado(conEnCurso(estado, { marca: ahora }));
  }

  // Solo al cargar la página, antes que cualquier otra función: la pestaña ha estado cerrada.
  function recuperar(estado, ahora) {
    const { enCurso } = estado;
    if (enCurso.situacion !== 'enMarcha') return resultado(estado);
    if (!haVencido(enCurso, ahora)) return resultado(conEnCurso(estado, { marca: ahora }));
    if (enCurso.fase !== 'estudio') {
      return resultado({ ...estado, enCurso: faseLista('estudio', enCurso.asignaturaId) }, null, 'descansoVencido');
    }
    // Solo cuenta hasta la marca: de lo posterior no se sabe si se estudió.
    const pendienteEnLaMarca = Math.min(enCurso.duracionMs, Math.max(0, enCurso.finPrevisto - enCurso.marca));
    return cerrarComoAbandonada(estado, enCurso.duracionMs - pendienteEnLaMarca, 'recuperadaAbandonada');
  }

  const api = {
    MS_POR_MINUTO,
    AJUSTES_INICIALES,
    LIMITES_AJUSTES,
    ajusteValido,
    cambiarAjustes,
    saltoEstudio,
    estadoInicial,
    claveDia,
    numeroSesion,
    restanteMs,
    elegirAsignatura,
    empezar,
    pausar,
    reanudar,
    abandonar,
    saltarDescanso,
    actualizar,
    ponerMarca,
    recuperar,
    estudiadoHoy,
    formatoReloj,
    formatoDuracion,
    tituloPestana,
  };

  // En Node (pruebas) se exporta como módulo; en el navegador se suma a Clepsidra sin pisar lo ya puesto.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    globalThis.Clepsidra = Object.assign(globalThis.Clepsidra || {}, api);
  }
})();
