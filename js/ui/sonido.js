// Aviso sonoro con Web Audio. Se programa de antemano a la hora de fin: así suena puntual aunque la pestaña esté
// en segundo plano y sus temporizadores vayan frenados.
(function () {
  const NOTAS_HZ = [659.25, 880]; // dos notas suaves, mi y la
  const SEPARACION_NOTAS_S = 0.35;
  const DURACION_NOTA_S = 0.9;
  const VOLUMEN = 0.2;
  const DESFASE_MAXIMO_MS = 500;

  // Los parámetros solo los usan las pruebas. alSonar se llama cuando el aviso termina de sonar.
  function crearAviso({ Contexto = globalThis.AudioContext, reloj = Date.now, alSonar } = {}) {
    let contexto = null;
    let programado = null; // { fin (hora del equipo, ms), inicioAudio (reloj del audio, s), osciladores }

    // Sin Web Audio la app sigue funcionando, solo que en silencio.
    function obtenerContexto() {
      if (!contexto && Contexto) {
        try {
          contexto = new Contexto();
        } catch {
          return null;
        }
      }
      return contexto;
    }

    // El navegador no deja sonar sin un gesto del usuario (p. ej. tras recargar): se llama en cada clic o tecla.
    function desbloquear() {
      const audio = obtenerContexto();
      if (audio && audio.state !== 'running') audio.resume().catch(() => {});
    }

    function tocarNota(frecuencia, cuando) {
      const oscilador = contexto.createOscillator();
      const volumen = contexto.createGain();
      oscilador.frequency.value = frecuencia;
      // Entrada y salida graduales para que no chasquee.
      volumen.gain.setValueAtTime(0, cuando);
      volumen.gain.linearRampToValueAtTime(VOLUMEN, cuando + 0.05);
      volumen.gain.exponentialRampToValueAtTime(0.001, cuando + DURACION_NOTA_S);
      oscilador.connect(volumen).connect(contexto.destination);
      oscilador.start(cuando);
      oscilador.stop(cuando + DURACION_NOTA_S);
      return oscilador;
    }

    function cancelar() {
      for (const oscilador of programado?.osciladores ?? []) {
        oscilador.onended = null;
        oscilador.stop();
        oscilador.disconnect();
      }
      programado = null;
    }

    // Se llama en cada repintado con lo que debería haber programado: fin = hora a la que acaba la fase en marcha,
    // o null si no hay ninguna. Así pausar, reanudar, abandonar, saltar, silenciar y recargar salen de un solo sitio.
    function sincronizar(fin, activado) {
      if (!activado) return cancelar();
      if (programado) {
        const sonando = contexto.currentTime >= programado.inicioAudio - DESFASE_MAXIMO_MS / 1000;
        if (reloj() >= programado.fin && sonando) {
          // Ya está sonando o ya sonó: no se corta.
          if (fin === null || fin === programado.fin) return;
          programado = null;
        } else {
          // El reloj del audio se para si se suspende el equipo: si se ha desviado, se programa de nuevo.
          const desfaseMs = (programado.inicioAudio - contexto.currentTime) * 1000 - (programado.fin - reloj());
          if (fin === programado.fin && Math.abs(desfaseMs) <= DESFASE_MAXIMO_MS) return;
          cancelar();
        }
      }
      // Una fase ya vencida no se programa: nunca suena con retraso.
      if (fin === null || fin <= reloj()) return;
      // Hasta que el audio esté en marcha no se programa (su reloj parado retrasaría el aviso); se reintenta solo.
      if (obtenerContexto()?.state !== 'running') return;
      const inicioAudio = contexto.currentTime + (fin - reloj()) / 1000;
      const osciladores = NOTAS_HZ.map((frecuencia, posicion) =>
        tocarNota(frecuencia, inicioAudio + posicion * SEPARACION_NOTAS_S));
      if (alSonar) osciladores.at(-1).onended = alSonar;
      programado = { fin, inicioAudio, osciladores };
    }

    // Hora para la que hay un aviso pendiente o recién sonado; sirve para comprobarlo sin oírlo.
    const horaProgramada = () => programado?.fin ?? null;

    return { desbloquear, sincronizar, horaProgramada };
  }

  // En Node (pruebas) se exporta como módulo; en el navegador se suma a Clepsidra sin pisar lo ya puesto.
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { crearAviso };
  } else {
    globalThis.Clepsidra = Object.assign(globalThis.Clepsidra || {}, { crearAviso });
  }
})();
