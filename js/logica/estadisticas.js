// Estadísticas del Resumen semanal, en funciones puras. La vista solo da formato a lo que devuelve resumenSemanal.
(function () {
  const enNode = typeof module !== 'undefined' && Boolean(module.exports);
  // En el navegador, temporizador.js tiene que cargarse antes.
  const { claveDia, MS_POR_MINUTO } = enNode ? require('./temporizador.js') : globalThis.Clepsidra;

  const MS_POR_HORA = 60 * MS_POR_MINUTO;
  // En el orden en que se muestran si empatan.
  const FRANJAS = ['manana', 'tarde', 'noche'];

  // Se cambia el día del calendario, nunca se restan 24 h: con el cambio de hora hay días de 23 y de 25.
  function inicioDeDia(ahora, desplazamiento) {
    const fecha = new Date(ahora);
    return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() + desplazamiento).getTime();
  }

  // El mismo día de la semana anterior a la misma hora del reloj: con el cambio de hora no son 168 h justas.
  // Si esa hora no existió, Date la adelanta una; si se repitió, toma la primera.
  function mismaHoraSemanaAnterior(ahora) {
    const fecha = new Date(ahora);
    return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate() - 7,
      fecha.getHours(), fecha.getMinutes(), fecha.getSeconds(), fecha.getMilliseconds()).getTime();
  }

  // Posición en la semana: lunes 0, domingo 6 (getDay empieza en domingo).
  const posicionEnSemana = (ahora) => (new Date(ahora).getDay() + 6) % 7;

  // Cuenta la hora de inicio: mañana 6-14, tarde 14-21, noche 21-6.
  function franjaDe(inicio) {
    const horas = new Date(inicio).getHours();
    if (horas >= 6 && horas < 14) return 'manana';
    return horas >= 14 && horas < 21 ? 'tarde' : 'noche';
  }

  const sumaMs = (lista) => lista.reduce((total, elemento) => total + elemento.duracionMs, 0);

  // Cada sesión va entera al día en que empezó, aunque cruce la medianoche.
  function agruparPorDia(sesiones) {
    const porDia = new Map();
    for (const sesion of sesiones) {
      const clave = claveDia(sesion.inicio);
      if (!porDia.has(clave)) porDia.set(clave, []);
      porDia.get(clave).push(sesion);
    }
    return porDia;
  }

  // Solo las que tienen tiempo, de mayor a menor; los empates siguen el orden de la lista (sort es estable).
  // Se parte de todas las asignaturas, así las borradas conservan nombre y color.
  function totalesPorAsignatura(sesiones, asignaturas) {
    return asignaturas
      .map(({ id, nombre, color, borrada }) => ({
        asignaturaId: id, nombre, color, borrada,
        ms: sumaMs(sesiones.filter((sesion) => sesion.asignaturaId === id)),
      }))
      .filter((total) => total.ms > 0)
      .sort((primera, segunda) => segunda.ms - primera.ms);
  }

  function indiceConcentracion(sesiones) {
    const guardadas = sesiones.length;
    const completadas = sesiones.filter((sesion) => sesion.completada).length;
    return {
      // Hacia abajo: 100 % solo si están todas completadas. Se multiplica antes para no perder precisión.
      porcentaje: guardadas === 0 ? null : Math.floor((completadas * 100) / guardadas),
      completadas,
      guardadas,
      motivo: guardadas === 0 ? 'sinSesiones' : null,
    };
  }

  // Todas las franjas empatadas en el máximo de tiempo completado.
  function mejorFranja(sesiones) {
    const completadas = sesiones.filter((sesion) => sesion.completada);
    if (completadas.length === 0) {
      return { franjas: [], motivo: sesiones.length === 0 ? 'sinSesiones' : 'sinCompletadas' };
    }
    const totales = FRANJAS.map((franja) => ({
      franja,
      ms: sumaMs(completadas.filter((sesion) => franjaDe(sesion.inicio) === franja)),
    }));
    const maximo = Math.max(...totales.map((total) => total.ms));
    return { franjas: totales.filter((total) => total.ms === maximo), motivo: null };
  }

  // Si hoy aún no hay ninguna completada, se cuenta hasta ayer: la racha no se rompe hasta que acabe el día.
  function calcularRacha(sesiones, ahora) {
    const diasConCompletada = new Set(
      sesiones.filter((sesion) => sesion.completada).map((sesion) => claveDia(sesion.inicio)),
    );
    const cumple = (desplazamiento) => diasConCompletada.has(claveDia(inicioDeDia(ahora, desplazamiento)));
    const incluyeHoy = cumple(0);
    const primero = incluyeHoy ? 0 : -1;
    let dias = 0;
    while (cumple(primero - dias)) dias += 1;
    return { dias, incluyeHoy };
  }

  // Todos los tiempos en ms; las proporciones, de 0 a 1.
  function resumenSemanal(sesiones, asignaturas, ahora) {
    const hoy = posicionEnSemana(ahora);
    const porDia = agruparPorDia(sesiones);
    const sesionesDelDia = (desplazamiento) => porDia.get(claveDia(inicioDeDia(ahora, desplazamiento))) ?? [];

    // Lunes a domingo de la semana actual.
    const sesionesPorPosicion = Array.from({ length: 7 }, (_, posicion) => sesionesDelDia(posicion - hoy));
    const deLaSemana = sesionesPorPosicion.flat();
    const porAsignatura = totalesPorAsignatura(deLaSemana, asignaturas);
    const totalesDia = sesionesPorPosicion.map(sumaMs);
    const maximoDiaMs = Math.max(...totalesDia);
    // La gráfica tiene una línea por hora: el eje acaba en la hora entera que cubre el día más alto.
    const horasEje = Math.max(1, Math.ceil(maximoDiaMs / MS_POR_HORA));
    const proporcionEnEje = (ms) => ms / (horasEje * MS_POR_HORA);

    const dias = sesionesPorPosicion.map((delDia, posicion) => {
      const inicio = inicioDeDia(ahora, posicion - hoy);
      // Los tramos se apilan en el mismo orden todos los días: el del total semanal.
      const msPorId = new Map(totalesPorAsignatura(delDia, asignaturas).map((total) => [total.asignaturaId, total.ms]));
      const tramos = porAsignatura
        .filter((total) => msPorId.has(total.asignaturaId))
        .map((total) => {
          const ms = msPorId.get(total.asignaturaId);
          return { ...total, ms, proporcion: proporcionEnEje(ms) };
        });
      return {
        dia: claveDia(inicio),
        inicio,
        esHoy: posicion === hoy,
        esFuturo: posicion > hoy,
        totalMs: totalesDia[posicion],
        proporcion: proporcionEnEje(totalesDia[posicion]),
        tramos,
      };
    });

    // Mismo tramo en las dos semanas: de lunes a ahora. De la anterior cuenta entera la sesión empezada antes del corte.
    const diasComparados = Array.from({ length: hoy + 1 }, (_, posicion) => posicion);
    const corte = mismaHoraSemanaAnterior(ahora);
    const actualMs = sumaMs(diasComparados.flatMap((posicion) => sesionesPorPosicion[posicion]));
    const anteriorMs = sumaMs(diasComparados
      .flatMap((posicion) => sesionesDelDia(posicion - hoy - 7))
      .filter((sesion) => sesion.inicio < corte));
    const hayDatos = anteriorMs > 0;

    return {
      hayHistorial: sesiones.length > 0,
      dias,
      maximoDiaMs,
      horasEje,
      totalMs: sumaMs(deLaSemana),
      porAsignatura: porAsignatura.map((total) => ({ ...total, proporcion: total.ms / porAsignatura[0].ms })),
      comparacion: { hayDatos, actualMs, anteriorMs, diferenciaMs: hayDatos ? actualMs - anteriorMs : null },
      concentracion: indiceConcentracion(deLaSemana),
      mejorFranja: mejorFranja(deLaSemana),
      racha: calcularRacha(sesiones, ahora),
    };
  }

  const api = { resumenSemanal };

  // En Node (pruebas) se exporta como módulo; en el navegador se suma a Clepsidra sin pisar lo ya puesto.
  if (enNode) {
    module.exports = api;
  } else {
    globalThis.Clepsidra = Object.assign(globalThis.Clepsidra || {}, api);
  }
})();
