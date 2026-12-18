// Pinta el estado en la página. No decide ni guarda nada: de eso se encarga inicio.js.
(function () {
  const Clepsidra = globalThis.Clepsidra;
  const NOMBRES_FASE = { estudio: 'Estudio', descanso: 'Descanso', descansoLargo: 'Descanso largo' };
  const ICONOS = { pausa: 'M9 5v14M15 5v14', seguir: 'M7 5l12 7-12 7z' };
  const porId = (id) => document.getElementById(id);

  // Solo se escribe lo que cambia: se repinta varias veces por segundo y así no se repiten anuncios ni se pierden clics.
  function ponerTexto(elemento, texto) {
    if (elemento.textContent !== texto) elemento.textContent = texto;
  }

  // Las fichas se rehacen solo si cambia la lista, para no quitar el foco a la que lo tenga.
  let listaPintada = '';
  function pintarFichas(asignaturas, elegidaId) {
    const contenedor = porId('fichas');
    const activas = asignaturas.filter((asignatura) => !asignatura.borrada);
    const firma = JSON.stringify(activas);
    if (firma !== listaPintada) {
      listaPintada = firma;
      const fichas = activas.map((asignatura) => {
        const ficha = document.createElement('button');
        ficha.type = 'button';
        ficha.className = 'ficha';
        ficha.dataset.asignatura = asignatura.id;
        const muestra = document.createElement('i');
        muestra.className = `m ${asignatura.color}`;
        muestra.setAttribute('aria-hidden', 'true');
        ficha.append(muestra, asignatura.nombre);
        return ficha;
      });
      contenedor.replaceChildren(porId('titulo-fichas'), ...fichas);
    }
    for (const ficha of contenedor.querySelectorAll('.ficha')) {
      ficha.setAttribute('aria-pressed', String(ficha.dataset.asignatura === elegidaId));
    }
  }

  // En cada tope se desactiva su botón. Si tenía el foco, pasa al otro: un botón desactivado lo perdería.
  function pintarTiempoEstudio(minutos, conFoco) {
    ponerTexto(porId('cifra-estudio'), `${minutos} min`);
    const { minimo, maximo } = Clepsidra.LIMITES_AJUSTES.estudio;
    const menos = porId('boton-menos-estudio');
    const mas = porId('boton-mas-estudio');
    menos.disabled = minutos <= minimo;
    mas.disabled = minutos >= maximo;
    if (conFoco === menos && menos.disabled) mas.focus();
    if (conFoco === mas && mas.disabled) menos.focus();
  }

  function textoDetalle(datos, ahora, mensaje) {
    const { fase, situacion, duracionMs, pausas } = datos.enCurso;
    const total = duracionMs ?? datos.ajustes[fase] * Clepsidra.MS_POR_MINUTO;
    const partes = [`de ${Clepsidra.formatoReloj(total, 1)}`];
    if (situacion !== 'lista' && pausas > 0) partes.push(pausas === 1 ? '1 pausa' : `${pausas} pausas`);
    const hoy = Clepsidra.estudiadoHoy(datos.sesiones, ahora);
    if (hoy.cantidad === 0) {
      partes.push('hoy aún no llevas ninguna sesión');
    } else {
      const sesiones = hoy.cantidad === 1 ? '1 sesión' : `${hoy.cantidad} sesiones`;
      partes.push(`hoy llevas ${Clepsidra.formatoDuracion(hoy.totalMs)} en ${sesiones}`);
    }
    if (fase === 'estudio' && situacion === 'lista' && !datos.enCurso.asignaturaId && !mensaje) {
      partes.push('elige una asignatura para empezar');
    }
    return partes.join(' · ');
  }

  let fasePintada = null;
  function pintar(datos, ahora, mensaje, finReciente) {
    const { fase, situacion, asignaturaId } = datos.enCurso;
    const esDescanso = fase !== 'estudio';
    const enPausa = situacion === 'enPausa';
    const estudioEmpezado = !esDescanso && situacion !== 'lista';
    const asignatura = datos.asignaturas.find((candidata) => candidata.id === asignaturaId);
    const temporizador = porId('temporizador');

    // Fundido solo al pasar de una fase a otra (pausar no cuenta).
    if (fasePintada !== null && fasePintada !== fase) {
      temporizador.classList.remove('fundido');
      void temporizador.offsetWidth; // obliga a reiniciar la animación
      temporizador.classList.add('fundido');
    }
    fasePintada = fase;
    temporizador.classList.toggle('en-pausa', enPausa);
    temporizador.classList.toggle('de-descanso', esDescanso);

    // Línea de fase: en descanso anuncia la sesión siguiente y la asignatura se elige en las fichas.
    const posicion = `sesión ${Clepsidra.numeroSesion(datos, ahora, datos.ajustes)} de ${datos.ajustes.sesionesPorCiclo}`;
    let nombreFase = NOMBRES_FASE[fase];
    if (enPausa) nombreFase = esDescanso ? `${nombreFase} en pausa` : 'En pausa';
    ponerTexto(porId('nombre-fase'), nombreFase);
    ponerTexto(porId('numero-sesion'), esDescanso ? `· luego, ${posicion}` : posicion);
    const muestra = porId('muestra-asignatura');
    muestra.hidden = esDescanso || !asignatura;
    muestra.className = `m ${asignatura?.color ?? ''}`;
    porId('nombre-asignatura').hidden = muestra.hidden;
    ponerTexto(porId('nombre-asignatura'), asignatura?.nombre ?? '');

    // Reloj y depósito: la altura es la parte del tiempo que queda.
    const restante = Clepsidra.restanteMs(datos, ahora, datos.ajustes);
    const total = datos.enCurso.duracionMs ?? restante;
    const porcentaje = (restante / total) * 100;
    ponerTexto(porId('reloj'), Clepsidra.formatoReloj(restante));
    porId('nivel-deposito').style.height = `${porcentaje}%`;
    const queda = `Queda el ${Math.ceil(porcentaje)} %`;
    porId('deposito').setAttribute('aria-label', queda);
    porId('deposito').title = queda;

    ponerTexto(porId('detalle'), textoDetalle(datos, ahora, mensaje));
    ponerTexto(porId('mensaje-fase'), mensaje);

    // Un único botón principal, siempre en el mismo sitio.
    let textoPrincipal = esDescanso ? 'Empezar descanso' : 'Empezar';
    if (situacion === 'enMarcha') textoPrincipal = 'Pausar';
    if (enPausa) textoPrincipal = 'Reanudar';
    ponerTexto(porId('texto-principal'), textoPrincipal);
    porId('icono-principal').setAttribute('d', situacion === 'enMarcha' ? ICONOS.pausa : ICONOS.seguir);
    const principal = porId('boton-principal');
    principal.disabled = !esDescanso && situacion === 'lista' && !asignatura;

    // Si el botón con el foco desaparece, el foco pasa al principal.
    const conFoco = document.activeElement;
    porId('boton-abandonar').hidden = !estudioEmpezado;
    porId('boton-saltar').hidden = !esDescanso;
    porId('pistas-teclado').hidden = !estudioEmpezado;
    ponerTexto(porId('accion-espacio'), enPausa ? 'reanuda' : 'pausa');
    porId('fichas').hidden = estudioEmpezado;
    porId('fila-estudio').hidden = estudioEmpezado;
    pintarTiempoEstudio(datos.ajustes.estudio, conFoco);
    if (conFoco && conFoco !== document.body && conFoco.closest('[hidden]') && !principal.disabled) principal.focus();

    ponerTexto(porId('titulo-fichas'), esDescanso ? 'Siguiente sesión' : 'Asignatura');
    pintarFichas(datos.asignaturas, asignaturaId);
    ponerTexto(porId('texto-sonido'), datos.sonido ? 'Sonido activado' : 'Sonido desactivado');

    // Título de la pestaña: se ve el tiempo sin tener que volver a ella.
    const titulo = Clepsidra.tituloPestana(datos, asignatura?.nombre ?? '', ahora, datos.ajustes, finReciente);
    if (document.title !== titulo) document.title = titulo;
  }

  Clepsidra.pintar = pintar;
})();
