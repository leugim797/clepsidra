// Vista Resumen: da formato a lo que calcula resumenSemanal. No decide ni guarda nada.
(function () {
  const Clepsidra = globalThis.Clepsidra;
  const NOMBRES_DIA = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  const ETIQUETAS_DIA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const FRANJAS = {
    manana: { nombre: 'mañana', horario: 'de 6 a 14 h' },
    tarde: { nombre: 'tarde', horario: 'de 14 a 21 h' },
    noche: { nombre: 'noche', horario: 'de 21 a 6 h' },
  };
  // Con la rejilla de 1 h, a partir de aquí las etiquetas del eje se pisarían: se ponen salteadas.
  const MAXIMO_ETIQUETAS_EJE = 8;
  // Dos columnas de 7 como en el diseño; con más borradas las columnas crecen en vez de salir una tercera.
  const FILAS_RANKING = 7;
  const porId = (id) => document.getElementById(id);

  function ponerTexto(elemento, texto) {
    if (elemento.textContent !== texto) elemento.textContent = texto;
  }

  // Todo texto entra con textContent: los nombres de asignatura los escribe el usuario.
  function crear(etiqueta, clase = '', texto = '') {
    const elemento = document.createElement(etiqueta);
    if (clase) elemento.className = clase;
    if (texto) elemento.textContent = texto;
    return elemento;
  }

  const nombreCompleto = (total) => (total.borrada ? `${total.nombre} (borrada)` : total.nombre);

  // En la gráfica y el ranking hay poco sitio: "1 h 45" en vez de "1 h 45 min".
  const duracionCorta = (ms) => Clepsidra.formatoDuracion(ms).replace(/(h \d+) min$/, '$1');

  function textoSemana(dias) {
    const primero = new Date(dias[0].inicio);
    const ultimo = new Date(dias[6].inicio);
    const mes = (fecha) => fecha.toLocaleDateString('es-ES', { month: 'long' });
    const mesPrimero = primero.getMonth() === ultimo.getMonth() ? '' : ` de ${mes(primero)}`;
    return `lunes ${primero.getDate()}${mesPrimero} a domingo ${ultimo.getDate()} de ${mes(ultimo)}`;
  }

  // Cuatro indicadores.
  function pintarIndicadores({ totalMs, comparacion, concentracion, mejorFranja, racha }) {
    ponerTexto(porId('kpi-total'), Clepsidra.formatoDuracion(totalMs));

    let textoComparacion = 'sin datos de la semana anterior';
    let sube = false;
    if (comparacion.hayDatos) {
      const diferencia = comparacion.diferenciaMs;
      // Menos de un minuto de diferencia se leería como "0 min más".
      if (Math.abs(diferencia) < Clepsidra.MS_POR_MINUTO) {
        textoComparacion = 'Igual que la semana pasada a estas alturas';
      } else {
        sube = diferencia > 0;
        textoComparacion = `${Clepsidra.formatoDuracion(Math.abs(diferencia))} ${sube ? 'más' : 'menos'} que la semana pasada a estas alturas`;
      }
    }
    ponerTexto(porId('texto-comparacion'), textoComparacion);
    // Al alza: flecha además del color. Un SVG no tiene la propiedad hidden, se usa el atributo.
    porId('flecha-comparacion').toggleAttribute('hidden', !sube);
    porId('comparacion').classList.toggle('sube', sube);

    const { porcentaje, completadas, guardadas } = concentracion;
    ponerTexto(porId('kpi-concentracion'), porcentaje === null ? '—' : `${porcentaje} %`);
    ponerTexto(porId('detalle-concentracion'), porcentaje === null
      ? 'sin sesiones esta semana'
      : `${completadas} de ${guardadas} ${guardadas === 1 ? 'sesión completada' : 'sesiones completadas'}`);

    // Con empate se nombran todas ("Mañana, tarde y noche") y la cifra se hace más pequeña para que quepa.
    const nombres = mejorFranja.franjas.map(({ franja }) => FRANJAS[franja].nombre);
    let valorFranja = '—';
    let detalleFranja = 'sin sesiones completadas';
    if (nombres.length > 0) {
      const ultima = nombres.pop();
      valorFranja = nombres.length ? `${nombres.join(', ')} y ${ultima}` : ultima;
      valorFranja = valorFranja[0].toUpperCase() + valorFranja.slice(1);
      const [primera] = mejorFranja.franjas;
      const tiempo = Clepsidra.formatoDuracion(primera.ms);
      detalleFranja = nombres.length ? `${tiempo} cada una` : `${FRANJAS[primera.franja].horario}, ${tiempo}`;
    }
    ponerTexto(porId('kpi-franja'), valorFranja);
    porId('kpi-franja').classList.toggle('largo', mejorFranja.franjas.length > 1);
    porId('kpi-franja').classList.toggle('triple', mejorFranja.franjas.length > 2);
    ponerTexto(porId('detalle-franja'), detalleFranja);

    ponerTexto(porId('kpi-racha'), racha.dias === 1 ? '1 día' : `${racha.dias} días`);
    ponerTexto(porId('detalle-racha'), `${racha.dias === 1 ? 'seguido' : 'seguidos'} con una sesión completada`);
  }

  // Gráfica de barras apiladas: cada tramo es una caja con su altura en % del eje.
  function pintarGrafica({ dias, horasEje, totalMs }) {
    porId('zona-grafica').style.setProperty('--horas', horasEje);
    const paso = Math.ceil(horasEje / MAXIMO_ETIQUETAS_EJE);
    const etiquetas = [];
    for (let horas = horasEje; horas >= paso; horas -= paso) etiquetas.push(horas);
    etiquetas.push(0);
    porId('eje-grafica').replaceChildren(...etiquetas.map((horas) => {
      const etiqueta = crear('span', 'eje', horas ? `${horas} h` : '0');
      etiqueta.style.top = `${100 - (horas / horasEje) * 100}%`;
      return etiqueta;
    }));

    // El primer tramo queda abajo (column-reverse) y el total, que va el último, encima.
    porId('barras').replaceChildren(...dias.map((dia) => {
      const barra = crear('div', 'bar');
      barra.append(...dia.tramos.map((tramo) => {
        const caja = crear('i', tramo.color);
        caja.dataset.asignatura = tramo.asignaturaId;
        caja.style.height = `${tramo.proporcion * 100}%`;
        caja.title = `${nombreCompleto(tramo)}: ${Clepsidra.formatoDuracion(tramo.ms)}`;
        return caja;
      }));
      if (dia.totalMs > 0) barra.append(crear('b', '', duracionCorta(dia.totalMs)));
      return barra;
    }));
    porId('grafica-vacia').hidden = totalMs > 0;

    porId('dias-grafica').replaceChildren(...dias.map((dia, posicion) =>
      crear('span', dia.esHoy ? 'hoy' : '', `${ETIQUETAS_DIA[posicion]}${dia.esHoy ? ' (hoy)' : ''}`)));

    // Alternativa accesible: la misma información en una tabla que solo leen los lectores de pantalla.
    porId('tabla-dias').replaceChildren(...dias.map((dia, posicion) => {
      const fila = crear('tr');
      const cabecera = crear('th', '', `${NOMBRES_DIA[posicion]} ${new Date(dia.inicio).getDate()}${dia.esHoy ? ' (hoy)' : ''}`);
      cabecera.scope = 'row';
      const sinTiempo = dia.esFuturo ? 'aún no ha llegado' : 'sin tiempo';
      const detalle = dia.tramos
        .map((tramo) => `${nombreCompleto(tramo)} ${Clepsidra.formatoDuracion(tramo.ms)}`)
        .join(', ');
      fila.append(cabecera,
        crear('td', '', dia.totalMs ? Clepsidra.formatoDuracion(dia.totalMs) : sinTiempo),
        crear('td', '', detalle || '—'));
      return fila;
    }));
  }

  // Resaltado: el ratón manda sobre el foco; al quitar el ratón vuelve el de la fila enfocada.
  let idConRaton = null;
  let idConFoco = null;
  function resaltar() {
    const elegida = idConRaton ?? idConFoco;
    porId('barras').classList.toggle('resaltando', elegida !== null);
    for (const tramo of porId('barras').querySelectorAll('i')) {
      tramo.classList.toggle('resaltado', tramo.dataset.asignatura === elegida);
    }
  }

  // Ranking "Por asignatura": filas enfocables con teclado.
  function pintarRanking({ porAsignatura }) {
    const lista = porId('ranking');
    const enfocada = lista.contains(document.activeElement) ? document.activeElement.dataset.asignatura : null;
    lista.style.setProperty('--filas', Math.max(FILAS_RANKING, Math.ceil(porAsignatura.length / 2)));
    const filas = porAsignatura.map((total) => {
      const fila = crear('li', total.borrada ? 'fila borrada' : 'fila');
      fila.tabIndex = 0;
      fila.dataset.asignatura = total.asignaturaId;
      const muestra = crear('i', `m ${total.color}`);
      muestra.setAttribute('aria-hidden', 'true');
      // "(borrada)" va aparte para que los puntos suspensivos de un nombre largo no se lo coman.
      const nombre = crear('span', 'nombre');
      nombre.title = nombreCompleto(total);
      nombre.append(crear('span', 'recorte', total.nombre));
      if (total.borrada) nombre.append(crear('span', '', ' (borrada)'));
      const pista = crear('span', 'barra');
      pista.setAttribute('aria-hidden', 'true');
      const relleno = crear('i', total.color);
      relleno.style.width = `${total.proporcion * 100}%`;
      pista.append(relleno);
      fila.append(muestra, nombre, crear('b', '', duracionCorta(total.ms)), pista);
      return fila;
    });
    idConRaton = null;
    idConFoco = null;
    lista.replaceChildren(...filas);
    // Si se rehace con una fila enfocada, el foco vuelve a la misma asignatura.
    filas.find((fila) => fila.dataset.asignatura === enfocada)?.focus();
    porId('ranking-vacio').hidden = filas.length > 0;
    resaltar();
  }

  const idDeFila = (elemento) => elemento?.closest('.fila')?.dataset.asignatura ?? null;
  function escucharRanking() {
    const lista = porId('ranking');
    const conRaton = (id) => { idConRaton = id; resaltar(); };
    const conFoco = (id) => { idConFoco = id; resaltar(); };
    lista.addEventListener('pointerover', (evento) => conRaton(idDeFila(evento.target)));
    lista.addEventListener('pointerleave', () => conRaton(null));
    lista.addEventListener('focusin', (evento) => conFoco(idDeFila(evento.target)));
    lista.addEventListener('focusout', () => conFoco(null));
  }

  // Se llama en cada tick, pero solo recalcula si cambia el minuto (día nuevo o corte de la comparación),
  // se guarda una sesión o cambian las asignaturas; la gráfica y el ranking solo se rehacen si cambian.
  let claveCalculada = '';
  let firmaDibujada = '';
  let escuchando = false;
  function pintarResumen(datos, ahora) {
    const clave = JSON.stringify([Math.floor(ahora / Clepsidra.MS_POR_MINUTO), datos.sesiones.length, datos.asignaturas]);
    if (clave === claveCalculada) return;
    claveCalculada = clave;
    if (!escuchando) {
      escuchando = true;
      escucharRanking();
    }

    const resumen = Clepsidra.resumenSemanal(datos.sesiones, datos.asignaturas, ahora);
    porId('resumen-vacio').hidden = resumen.hayHistorial;
    porId('resumen-datos').hidden = !resumen.hayHistorial;
    if (!resumen.hayHistorial) return;

    ponerTexto(porId('semana-resumen'), textoSemana(resumen.dias));
    pintarIndicadores(resumen);
    const firma = JSON.stringify([resumen.dias, resumen.porAsignatura, resumen.horasEje]);
    if (firma === firmaDibujada) return;
    firmaDibujada = firma;
    pintarGrafica(resumen);
    pintarRanking(resumen);
  }

  Clepsidra.pintarResumen = pintarResumen;
})();
