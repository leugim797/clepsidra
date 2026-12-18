// Vista Ajustes: ciclo, asignaturas y sonido. Las reglas las pone la lógica; guardar y repintar, inicio.js.
(function () {
  const Clepsidra = globalThis.Clepsidra;
  // La lista se llena por columnas: a partir de esta posición la fila está en la columna derecha.
  const FILAS_LISTA = 6;
  const ICONOS = {
    cambiar: 'M4 20h4L19 9l-4-4L4 16z',
    borrar: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  };
  const SVG = 'http://www.w3.org/2000/svg';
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

  function crearBotonIcono(accion) {
    const boton = crear('button', 'ico');
    boton.type = 'button';
    boton.dataset.accion = accion;
    const dibujo = document.createElementNS(SVG, 'svg');
    dibujo.setAttribute('viewBox', '0 0 24 24');
    dibujo.setAttribute('aria-hidden', 'true');
    const trazo = document.createElementNS(SVG, 'path');
    trazo.setAttribute('d', ICONOS[accion]);
    dibujo.append(trazo);
    boton.append(dibujo);
    return boton;
  }

  // datos es el objeto vivo de la app; aplicarCambios copia, guarda y repinta; actualizar pone al día la fase.
  function crearAjustes({ datos, aplicarCambios, actualizar }) {
    const lista = porId('lista-asignaturas');
    const campoNueva = porId('campo-nueva-asignatura');
    const camposCiclo = [...document.querySelectorAll('[data-ajuste]')];
    // Último borrado que se puede deshacer. No se guarda: se pierde al salir o recargar.
    let borrado = null;
    // Cambio de nombre abierto: { id, campo } o null.
    let edicion = null;
    let listaPintada = '';

    const activas = () => datos.asignaturas.filter((asignatura) => !asignatura.borrada);
    const buscar = (id) => datos.asignaturas.find((asignatura) => asignatura.id === id);
    const filaDe = (id) => [...lista.children].find((fila) => fila.dataset.asignatura === id);
    const enfocarCambiar = (id) => filaDe(id)?.querySelector('[data-accion="cambiar"]').focus();

    function ponerError(campo, cajaError, mensaje) {
      campo.setAttribute('aria-invalid', String(Boolean(mensaje)));
      cajaError.hidden = !mensaje;
      ponerTexto(cajaError, mensaje);
    }

    // Ciclo: "change" salta una sola vez, al pulsar Intro o al salir del campo, y solo si se ha tocado.
    for (const campo of camposCiclo) {
      campo.addEventListener('change', () => {
        // Una fase ya vencida debe terminar con los ajustes antiguos.
        actualizar();
        const nombre = campo.dataset.ajuste;
        // Solo cifras, porque Number() también aceptaría "0x10" o "1e1". Lo demás, vacío incluido, se rechaza.
        const texto = campo.value.trim();
        const valor = /^\d+$/.test(texto) ? Number(texto) : NaN;
        const resultado = Clepsidra.cambiarAjustes(datos.ajustes, { [nombre]: valor });
        ponerError(campo, porId(`error-${nombre}`), resultado.ok ? '' : resultado.errores[0].mensaje);
        if (!resultado.ok) return;
        campo.value = resultado.cambios.ajustes[nombre];
        aplicarCambios(resultado.cambios);
      });
    }

    // Filas: normal (nombre y dos botones) o en edición (campo y contador).
    function rellenarFila(fila) {
      const asignatura = buscar(fila.dataset.asignatura);
      const muestra = crear('i', `m ${asignatura.color}`);
      muestra.setAttribute('aria-hidden', 'true');
      fila.classList.remove('edit');
      fila.replaceChildren(muestra, crear('span', 'nombre'), crearBotonIcono('cambiar'), crearBotonIcono('borrar'));
      actualizarFila(fila);
    }

    // Se cambia sin rehacer los botones: así no se pierde el clic que ha hecho salir de otro campo.
    function actualizarFila(fila) {
      const { nombre } = buscar(fila.dataset.asignatura);
      const texto = fila.querySelector('.nombre');
      if (!texto) return;
      ponerTexto(texto, nombre);
      texto.title = nombre;
      for (const [accion, rotulo] of [['cambiar', `Cambiar nombre de ${nombre}`], ['borrar', `Borrar ${nombre}`]]) {
        const boton = fila.querySelector(`[data-accion="${accion}"]`);
        boton.setAttribute('aria-label', rotulo);
        boton.title = rotulo;
      }
    }

    // La lista solo se rehace si entra o sale una asignatura.
    function pintarLista() {
      const asignaturas = activas();
      const firma = asignaturas.map((asignatura) => asignatura.id).join();
      if (firma === listaPintada) {
        for (const fila of lista.children) actualizarFila(fila);
        return;
      }
      listaPintada = firma;
      edicion = null;
      lista.replaceChildren(...asignaturas.map((asignatura, posicion) => {
        const fila = crear('li', posicion >= FILAS_LISTA ? 'segunda-columna' : '');
        fila.dataset.asignatura = asignatura.id;
        rellenarFila(fila);
        return fila;
      }));
    }

    function pintar() {
      pintarLista();
      const cantidad = activas().length;
      const llena = cantidad >= Clepsidra.MAXIMO_ACTIVAS;
      ponerTexto(porId('cuenta-asignaturas'), `${cantidad} de ${Clepsidra.MAXIMO_ACTIVAS}`);
      campoNueva.disabled = llena;
      porId('boton-anadir').disabled = llena;
      porId('pista-maximo').hidden = !llena;
      porId('interruptor-sonido').setAttribute('aria-checked', String(datos.sonido));
      ponerTexto(porId('estado-sonido'), datos.sonido ? 'Activado' : 'Desactivado');
    }

    // Cierra la edición dejando el nombre que esté guardado. Se anota antes de tocar la página porque
    // quitar el campo con el foco vuelve a lanzar "blur".
    function cerrarEdicion() {
      if (!edicion) return;
      const { id } = edicion;
      edicion = null;
      const fila = filaDe(id);
      if (fila) rellenarFila(fila);
    }

    // Para saber si un guardado al salir del campo viene de un clic que aún no ha terminado.
    let punteroPulsado = false;
    document.addEventListener('pointerdown', () => { punteroPulsado = true; }, true);
    for (const tipo of ['pointerup', 'pointercancel']) {
      document.addEventListener(tipo, () => { punteroPulsado = false; }, true);
    }

    // Quitar el aviso sube el formulario: con el botón del ratón pulsado se perdería el clic. Se espera a que
    // llegue y se vacía antes de que lo atienda su botón, que puede escribir un aviso nuevo.
    function caducarAviso() {
      const vaciar = () => ponerTexto(porId('mensaje-lista'), '');
      if (punteroPulsado) document.addEventListener('click', vaciar, { capture: true, once: true });
      else vaciar();
    }

    // Devuelve el resultado de la lógica; si no vale, no cambia nada. Sin cambios no se guarda.
    function guardarNombre() {
      const { id, campo } = edicion;
      const resultado = Clepsidra.renombrarAsignatura(datos.asignaturas, id, campo.value);
      if (!resultado.ok) return resultado;
      const nuevo = resultado.cambios.asignaturas.find((asignatura) => asignatura.id === id).nombre;
      const cambia = nuevo !== buscar(id).nombre;
      if (cambia) {
        aplicarCambios(resultado.cambios);
        // Un motivo de "no se puede deshacer" puede haber dejado de ser cierto.
        caducarAviso();
      }
      cerrarEdicion();
      return resultado;
    }

    function empezarEdicion(id) {
      cerrarEdicion();
      const asignatura = buscar(id);
      const fila = filaDe(id);
      const editor = crear('div', 'editor');
      const campo = crear('input');
      campo.type = 'text';
      campo.id = 'campo-nombre';
      campo.autocomplete = 'off';
      campo.value = asignatura.nombre;
      campo.setAttribute('aria-label', `Nombre nuevo de ${asignatura.nombre}`);
      campo.setAttribute('aria-describedby', 'contador-nombre error-nombre');
      const contador = crear('span', 'peq contador');
      contador.id = 'contador-nombre';
      const error = crear('p', 'peq error-nombre');
      error.id = 'error-nombre';
      error.setAttribute('role', 'alert');
      error.hidden = true;
      // Sin maxlength: cuenta unidades UTF-16 y cortaría un nombre con emojis antes de los 30.
      const ajustarEditor = () => {
        const largo = Clepsidra.largoNombre(campo.value);
        ponerTexto(contador, `${largo}/${Clepsidra.LARGO_MAXIMO_NOMBRE}`);
        contador.classList.toggle('excedido', largo > Clepsidra.LARGO_MAXIMO_NOMBRE);
        // Si el nombre no cabe en su columna, el campo ocupa las dos para no recortarlo.
        editor.classList.remove('ancho');
        editor.classList.toggle('ancho', campo.scrollWidth > campo.clientWidth);
      };
      campo.addEventListener('input', () => {
        ponerError(campo, error, '');
        ajustarEditor();
      });
      campo.addEventListener('keydown', (evento) => {
        if (evento.isComposing || (evento.key !== 'Enter' && evento.key !== 'Escape')) return;
        // Sin esto, el mismo Intro pulsaría el botón que recibe el foco y reabriría la edición.
        evento.preventDefault();
        if (evento.key === 'Escape') {
          cerrarEdicion();
          return enfocarCambiar(id);
        }
        const resultado = guardarNombre();
        if (resultado.ok) enfocarCambiar(id);
        else ponerError(campo, error, resultado.mensaje);
      });
      campo.addEventListener('blur', () => {
        // Al cambiar de ventana el campo conserva el foco: la edición sigue abierta.
        if (edicion?.campo !== campo || document.activeElement === campo) return;
        if (!guardarNombre().ok) cerrarEdicion();
      });
      editor.append(fila.firstElementChild, campo, contador);
      fila.classList.add('edit');
      fila.replaceChildren(editor, error);
      edicion = { id, campo };
      ajustarEditor();
      campo.focus();
      campo.select();
    }

    // Borrar sin confirmación. El mensaje de la lista no cambia a mitad de un clic, para no mover botones.
    function borrar(id, conTeclado) {
      actualizar();
      const { nombre } = buscar(id);
      const resultado = Clepsidra.borrarAsignatura(datos, id);
      ponerTexto(porId('mensaje-lista'), resultado.ok ? '' : resultado.mensaje);
      if (!resultado.ok) return;
      borrado = resultado.borrado;
      ponerTexto(porId('texto-borrado'), `Has borrado "${nombre}"`);
      porId('boton-deshacer').hidden = false;
      aplicarCambios(resultado.cambios);
      if (conTeclado) porId('boton-deshacer').focus();
    }

    function olvidarBorrado() {
      borrado = null;
      ponerTexto(porId('texto-borrado'), '');
      porId('boton-deshacer').hidden = true;
    }

    lista.addEventListener('click', (evento) => {
      const boton = evento.target.closest('[data-accion]');
      if (!boton) return;
      const id = boton.closest('li').dataset.asignatura;
      if (boton.dataset.accion === 'cambiar') empezarEdicion(id);
      else borrar(id, evento.detail === 0);
    });

    // Si se rechaza, el borrado se conserva para poder reintentarlo.
    porId('boton-deshacer').addEventListener('click', (evento) => {
      const resultado = Clepsidra.deshacerBorrado(datos.asignaturas, borrado);
      ponerTexto(porId('mensaje-lista'), resultado.ok ? '' : resultado.mensaje);
      if (!resultado.ok) return;
      const id = borrado.asignaturaId;
      olvidarBorrado();
      aplicarCambios(resultado.cambios);
      if (evento.detail === 0) enfocarCambiar(id);
    });

    // Añadir: el formulario nativo cubre el botón y la tecla Intro.
    porId('formulario-asignatura').addEventListener('submit', (evento) => {
      evento.preventDefault();
      // Con ratón el foco ya se ha soltado; con teclado está en el campo o en "Añadir".
      const conFoco = evento.target.contains(document.activeElement);
      const resultado = Clepsidra.anadirAsignatura(datos.asignaturas, campoNueva.value);
      ponerError(campoNueva, porId('error-nueva'), resultado.ok ? '' : resultado.mensaje);
      if (!resultado.ok) return;
      ponerTexto(porId('mensaje-lista'), '');
      campoNueva.value = '';
      aplicarCambios(resultado.cambios);
      // Con la lista llena el campo se desactiva: el foco pasa a la asignatura recién añadida.
      if (conFoco && campoNueva.disabled) enfocarCambiar(resultado.asignatura.id);
    });
    campoNueva.addEventListener('input', () => ponerError(campoNueva, porId('error-nueva'), ''));

    // Al entrar, los campos muestran lo guardado.
    function abrir() {
      for (const campo of camposCiclo) {
        campo.value = datos.ajustes[campo.dataset.ajuste];
        ponerError(campo, porId(`error-${campo.dataset.ajuste}`), '');
      }
    }

    // Al salir se descarta lo que no está guardado, incluido el deshacer.
    function cerrar() {
      cerrarEdicion();
      olvidarBorrado();
      campoNueva.value = '';
      ponerError(campoNueva, porId('error-nueva'), '');
      ponerTexto(porId('mensaje-lista'), '');
    }

    return { abrir, cerrar, pintar };
  }

  Clepsidra.crearAjustes = crearAjustes;
})();
