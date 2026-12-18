// Arranque y conexión: comprueba que no haya otra pestaña, carga los datos y une botones, lógica y guardado.
(function () {
  const Clepsidra = globalThis.Clepsidra;
  const NOMBRE_CANDADO = 'clepsidra.pestana-activa';
  const ESPERA_CANDADO_MS = 1000;
  const INTERVALO_PANTALLA_MS = 250;
  const INTERVALO_MARCA_MS = 5000;
  const AVISOS_GUARDADO = {
    lleno: 'No se ha podido guardar: el almacenamiento del navegador está lleno.',
    inaccesible: 'No se puede guardar: el navegador no deja usar su almacenamiento.',
    datosInvalidos: 'No se ha podido guardar: hay datos no válidos.',
  };
  const porId = (id) => document.getElementById(id);

  // Todo lo que lee o escribe datos está aquí dentro: una pestaña bloqueada nunca llega a ejecutarlo.
  function arrancar() {
    const almacen = Clepsidra.crearAlmacen();
    const { datos, aviso: avisoCarga } = almacen.cargar();
    const dialogo = porId('dialogo-abandono');
    let mensaje = '';
    // Vista en pantalla. No se guarda: al recargar se vuelve al temporizador.
    let vistaActual = 'temporizador';
    // Última fase terminada con la pestaña abierta, para el título. No se guarda: al recargar ya no es reciente.
    let finReciente = null;
    // Al sonar se actualiza ya: en segundo plano el siguiente tick puede tardar mucho.
    const aviso = Clepsidra.crearAviso({ alSonar: () => actualizar() });

    function mostrarErrorGuardado(error) {
      const caja = porId('aviso-guardado');
      caja.hidden = !error;
      const texto = error ? `${AVISOS_GUARDADO[error]} Si cierras la pestaña, perderás los últimos cambios.` : '';
      if (caja.textContent !== texto) caja.textContent = texto;
    }

    function guardar() {
      mostrarErrorGuardado(almacen.guardar(datos).error);
    }

    function nombreAsignatura(id) {
      return datos.asignaturas.find((asignatura) => asignatura.id === id)?.nombre ?? '';
    }

    // Aviso en pantalla de lo que acaba de pasar con una fase.
    function textoEvento(evento, sesion) {
      const resumen = sesion ? `${Clepsidra.formatoDuracion(sesion.duracionMs)} de ${nombreAsignatura(sesion.asignaturaId)}` : '';
      if (evento === 'finEstudio') return `Sesión terminada y guardada: ${resumen}`;
      if (evento === 'finDescanso') return 'Descanso terminado.';
      if (evento === 'descansoVencido') return 'El descanso terminó con la pestaña cerrada.';
      const tardia = evento === 'recuperadaAbandonada';
      if (!sesion) return `${tardia ? 'La sesión anterior' : 'La sesión'} duró menos de 1 minuto: no se ha guardado.`;
      return `${tardia ? 'La sesión anterior se' : 'Se'} ha guardado como abandonada: ${resumen}`;
    }

    // Aviso de fin de fase fuera del temporizador. Solo se escribe al llegar el evento, nunca al repintar:
    // así se anuncia una vez y conserva el texto aunque luego se renombre la asignatura. Sin texto, se quita.
    function ponerAvisoFinFase(texto) {
      const pildora = document.createElement('p');
      pildora.className = 'aviso';
      pildora.textContent = texto;
      porId('estado-fin-fase').replaceChildren(...(texto ? [pildora] : []));
    }

    function repintar() {
      const { fase, situacion, finPrevisto } = datos.enCurso;
      // Si la fase termina con la confirmación abierta, ya no hay nada que abandonar.
      if (dialogo.open && (fase !== 'estudio' || situacion === 'lista')) dialogo.close();
      // El temporizador se pinta siempre (de él sale el título); el resumen, solo si se está viendo.
      Clepsidra.pintar(datos, Date.now(), mensaje, finReciente);
      if (vistaActual === 'resumen') Clepsidra.pintarResumen(datos, Date.now());
      if (vistaActual === 'ajustes') ajustes.pintar();
      aviso.sincronizar(situacion === 'enMarcha' ? finPrevisto : null, datos.sonido);
      // El sonido no se ve: la hora programada queda en la página para poder comprobarla.
      document.documentElement.dataset.avisoProgramado = aviso.horaProgramada() ?? '';
    }

    // Copia el resultado de una acción de la lógica en los datos.
    function aplicar({ estado, sesion, evento }) {
      Object.assign(datos, estado);
      if (sesion) datos.sesiones.push(sesion);
      if (evento) {
        mensaje = textoEvento(evento, sesion);
        finReciente = evento === 'finEstudio' || evento === 'finDescanso' ? evento : null;
        // En el temporizador ya se lee en su propia línea: ponerlo también aquí lo anunciaría dos veces.
        if (vistaActual !== 'temporizador') ponerAvisoFinFase(mensaje);
      }
    }

    // Acción del usuario: se aplica, se guarda y se repinta.
    function ejecutar(resultado) {
      aplicar(resultado);
      guardar();
      repintar();
    }

    // Tick y marcas: solo actúan (y guardan) cuando hay algo que cambiar.
    function actualizar() {
      const resultado = Clepsidra.actualizar(datos, Date.now(), datos.ajustes);
      if (resultado.evento) ejecutar(resultado);
      else repintar();
    }

    function ponerMarca() {
      if (datos.enCurso.situacion !== 'enMarcha') return;
      ejecutar(Clepsidra.ponerMarca(datos, Date.now(), datos.ajustes));
    }

    porId('boton-principal').addEventListener('click', () => {
      const { fase, situacion } = datos.enCurso;
      const ahora = Date.now();
      if (situacion === 'enMarcha') return ejecutar(Clepsidra.pausar(datos, ahora, datos.ajustes));
      if (situacion === 'enPausa') return ejecutar(Clepsidra.reanudar(datos, ahora));
      // Al empezar a estudiar, el aviso anterior ya no interesa.
      if (fase === 'estudio') mensaje = '';
      finReciente = null;
      ejecutar(Clepsidra.empezar(datos, ahora, datos.ajustes));
    });

    porId('boton-saltar').addEventListener('click', () => {
      mensaje = '';
      finReciente = null;
      ejecutar(Clepsidra.saltarDescanso(datos));
    });

    // Cambios hechos en Ajustes: la lógica no guarda sola.
    function aplicarCambios(cambios) {
      Object.assign(datos, cambios);
      guardar();
      repintar();
    }
    const ajustes = Clepsidra.crearAjustes({ datos, aplicarCambios, actualizar });

    // Tiempo de estudio desde el temporizador: una fase ya vencida termina antes, con los ajustes antiguos.
    for (const [idBoton, sentido] of [['boton-menos-estudio', -1], ['boton-mas-estudio', 1]]) {
      porId(idBoton).addEventListener('click', () => {
        actualizar();
        const estudio = Clepsidra.saltoEstudio(datos.ajustes.estudio, sentido);
        aplicarCambios(Clepsidra.cambiarAjustes(datos.ajustes, { estudio }).cambios);
      });
    }
    // Intro mantenido no repite: al llegar al tope el foco pasa al otro botón y desharía el camino.
    porId('fila-estudio').addEventListener('keydown', (evento) => {
      if (evento.repeat && evento.key === 'Enter') evento.preventDefault();
    });

    // El silencio se guarda con el resto de datos, así se recuerda al recargar.
    const alternarSonido = () => aplicarCambios({ sonido: !datos.sonido });
    porId('boton-sonido').addEventListener('click', alternarSonido);
    porId('interruptor-sonido').addEventListener('click', alternarSonido);

    // Vistas: solo cambian lo que se ve; el temporizador y el aviso siguen igual.
    const BOTONES_VISTA = { temporizador: 'pestana-temporizador', resumen: 'pestana-resumen', ajustes: 'boton-ajustes' };
    function mostrarVista(vista) {
      // Entrar otra vez en Ajustes no debe borrar lo que hay a medias.
      if (vista !== vistaActual) {
        ponerAvisoFinFase('');
        if (vistaActual === 'ajustes') ajustes.cerrar();
        if (vista === 'ajustes') ajustes.abrir();
      }
      vistaActual = vista;
      for (const [nombre, idBoton] of Object.entries(BOTONES_VISTA)) {
        porId(nombre).hidden = nombre !== vista;
        if (nombre === vista) porId(idBoton).setAttribute('aria-current', 'page');
        else porId(idBoton).removeAttribute('aria-current');
      }
      // Sin esto, el fundido del último cambio de fase se repetiría al volver a mostrar el temporizador.
      porId('temporizador').classList.remove('fundido');
      repintar();
    }
    porId('pestana-temporizador').addEventListener('click', () => mostrarVista('temporizador'));
    porId('pestana-resumen').addEventListener('click', () => mostrarVista('resumen'));
    porId('boton-ajustes').addEventListener('click', () => mostrarVista('ajustes'));
    porId('boton-volver').addEventListener('click', (evento) => {
      mostrarVista('temporizador');
      // Con teclado, el foco vuelve al botón que abre Ajustes.
      if (evento.detail === 0) porId('boton-ajustes').focus();
    });
    porId('boton-primera-sesion').addEventListener('click', (evento) => {
      mostrarVista('temporizador');
      // Con teclado, el botón desaparece y el foco pasa a su pestaña. Con ratón no: Espacio sigue siendo el atajo.
      if (evento.detail === 0) porId('pestana-temporizador').focus();
    });

    // Cualquier clic o tecla sirve de gesto para activar el audio (en captura: antes de la acción).
    const activarAudio = () => aviso.desbloquear();
    document.addEventListener('pointerdown', activarAudio, true);
    document.addEventListener('keydown', activarAudio, true);

    // Con ratón (detail > 0; con teclado es 0) se suelta el foco para que Espacio siga siendo el atajo.
    // En captura, antes de la acción: así la vista no lo pasa a otro botón y el diálogo no lo devuelve al cerrarse.
    document.addEventListener('click', (evento) => {
      if (evento.detail > 0) evento.target.closest('button, a[href], .fila')?.blur();
    }, true);

    // Atajos: Espacio pulsa el botón principal y Escape el de abandonar. Reutilizan sus mismas acciones.
    document.addEventListener('keydown', (evento) => {
      if (evento.ctrlKey || evento.altKey || evento.metaKey) return;
      // En el Resumen y en Ajustes no hay atajos: las teclas hacen solo lo que haga el navegador.
      if (vistaActual !== 'temporizador') return;
      if (evento.code === 'Space') {
        // Con el diálogo abierto o el foco en un control, la pulsación es suya (así no se dispara dos veces).
        if (dialogo.open || evento.target.closest('button, a[href], input, select, textarea, [contenteditable]')) return;
        evento.preventDefault(); // la página no debe desplazarse
        if (!evento.repeat) porId('boton-principal').click();
      } else if (evento.key === 'Escape') {
        // Una tecla mantenida no puede cerrar el diálogo que acaba de abrir.
        if (evento.repeat) return evento.preventDefault();
        // Abierto: lo cierra el propio navegador y aquí no se reabre.
        if (dialogo.open || porId('boton-abandonar').hidden) return;
        // Sin esto, el mismo Escape cerraría el diálogo recién abierto.
        evento.preventDefault();
        porId('boton-abandonar').click();
      }
    });

    porId('fichas').addEventListener('click', (evento) => {
      const ficha = evento.target.closest('.ficha');
      if (!ficha) return;
      Object.assign(datos, Clepsidra.elegirAsignatura(datos, ficha.dataset.asignatura));
      guardar();
      repintar();
    });

    // Abandono con confirmación: el tiempo sigue mientras está abierta y cancelar no toca nada.
    porId('boton-abandonar').addEventListener('click', () => dialogo.showModal());
    porId('boton-seguir').addEventListener('click', () => dialogo.close());
    porId('boton-confirmar').addEventListener('click', () => {
      dialogo.close();
      ejecutar(Clepsidra.abandonar(datos, Date.now(), datos.ajustes));
    });

    porId('boton-cerrar-aviso').addEventListener('click', () => { porId('aviso-datos').hidden = true; });

    // Recuperación tras tener la pestaña cerrada: solo aquí y antes de cualquier otra acción.
    const recuperado = Clepsidra.recuperar(datos, Date.now());
    aplicar(recuperado);
    porId('aviso-datos').hidden = avisoCarga !== 'datosDanados';
    porId('app').hidden = false;
    // Sin nada en marcha no se escribe: así unos datos dañados siguen intactos hasta que el usuario haga algo.
    if (recuperado.evento || datos.enCurso.situacion === 'enMarcha') guardar();
    if (avisoCarga === 'inaccesible') mostrarErrorGuardado('inaccesible');
    repintar();

    setInterval(actualizar, INTERVALO_PANTALLA_MS);
    setInterval(ponerMarca, INTERVALO_MARCA_MS);
    // Al volver a la pestaña o tras suspender el equipo se pone al día sin esperar al tick.
    // Se usa actualizar: recuperar es solo para la carga, aquí la pestaña no se ha cerrado.
    document.addEventListener('visibilitychange', actualizar);
    window.addEventListener('focus', actualizar);
    window.addEventListener('pageshow', actualizar);
    window.addEventListener('pagehide', ponerMarca);
  }

  function bloquear() {
    porId('pantalla-bloqueada').hidden = false;
  }

  // Una sola pestaña activa con Web Locks: el navegador suelta el candado solo al cerrar, recargar o caerse,
  // así que no puede quedarse "pillado". Se espera un momento porque al recargar la página anterior puede
  // tardar en soltarlo; si no llega, se abandona la cola (no se desbloquea sola más tarde).
  function pedirTurno() {
    if (!navigator.locks) return arrancar(); // navegador sin Web Locks: no se puede detectar
    const limite = new AbortController();
    const temporizadorLimite = setTimeout(() => limite.abort(), ESPERA_CANDADO_MS);
    let concedido = false;
    navigator.locks.request(NOMBRE_CANDADO, { signal: limite.signal }, () => {
      concedido = true;
      clearTimeout(temporizadorLimite);
      arrancar();
      return new Promise(() => {}); // no se resuelve: el candado dura lo que dure la pestaña
    }).catch((fallo) => {
      if (concedido) throw fallo;
      if (fallo.name === 'AbortError') bloquear();
      else arrancar();
    });
  }

  pedirTurno();
})();
