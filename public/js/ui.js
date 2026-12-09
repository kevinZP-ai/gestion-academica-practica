/* ==========================================================================
   ui.js — Capa de presentación.
   Único archivo que lee y escribe el DOM. No conoce fetch ni las rutas de
   la API: recibe datos ya resueltos y los dibuja.
   ========================================================================== */

(function (global) {
  "use strict";

  const $ = (selector, raiz = document) => raiz.querySelector(selector);
  const $$ = (selector, raiz = document) => Array.from(raiz.querySelectorAll(selector));

  /** Escapa texto para insertarlo como HTML sin romper el marcado. */
  function esc(valor) {
    return String(valor ?? "").replace(/[&<>"']/g, (caracter) => {
      const mapa = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
      return mapa[caracter];
    });
  }

  /** Minúsculas y sin tildes, para comparar búsquedas con naturalidad. */
  function normalizar(valor) {
    return String(valor ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  }

  const formatoFecha = new Intl.DateTimeFormat("es-CO", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

  function fecha(valor) {
    if (!valor) return "—";
    const fechaValida = new Date(`${valor}T00:00:00`);
    return Number.isNaN(fechaValida.getTime()) ? esc(valor) : formatoFecha.format(fechaValida);
  }

  function numero(valor) {
    return typeof valor === "number" ? valor.toFixed(1) : "—";
  }

  /* --------------------------- Estado del API --------------------------- */

  function conexion(estado, texto) {
    const contenedor = $("#estado-api");
    if (!contenedor) return;
    contenedor.dataset.estado = estado;
    $("#estado-api-texto").textContent = texto;
  }

  /* ------------------------------- Avisos ------------------------------- */

  function mensaje(tipo, titulo, detalle, estadoHttp) {
    const contenedor = $("#mensajes");
    if (!contenedor) return;

    const aviso = document.createElement("div");
    aviso.className = "mensaje";
    aviso.dataset.tipo = tipo;

    const sello = document.createElement("span");
    const codigo = Number(estadoHttp);
    sello.className = `sello ${
      codigo >= 200 && codigo < 300 ? "sello--ok" : codigo ? "sello--error" : "sello--neutro"
    }`;
    sello.textContent = codigo ? String(codigo) : "—";

    const cuerpo = document.createElement("div");
    cuerpo.className = "mensaje__texto";
    const tituloEl = document.createElement("strong");
    tituloEl.textContent = titulo;
    cuerpo.append(tituloEl, document.createTextNode(detalle || ""));

    const cerrar = document.createElement("button");
    cerrar.type = "button";
    cerrar.className = "mensaje__cerrar";
    cerrar.setAttribute("aria-label", "Cerrar aviso");
    cerrar.textContent = "×";
    cerrar.addEventListener("click", () => retirar(aviso));

    aviso.append(sello, cuerpo, cerrar);
    contenedor.append(aviso);

    // Se conservan sólo los tres avisos más recientes para no tapar la planilla.
    while (contenedor.children.length > 3) {
      contenedor.firstElementChild.remove();
    }

    const temporizador = setTimeout(() => retirar(aviso), 6500);
    aviso.addEventListener("mouseenter", () => clearTimeout(temporizador));
    aviso._temporizador = temporizador;
  }

  function retirar(aviso) {
    clearTimeout(aviso._temporizador);
    aviso.classList.add("mensaje--saliendo");
    aviso.addEventListener("animationend", () => aviso.remove(), { once: true });
  }

  /* ------------------------- Registro de actividad ------------------------- */

  let totalPeticiones = 0;
  let listaAprendicesActual = [];
  let filtroAprendices = "";

  function registrarActividad(registro) {
    const lista = $("#registro-lista");
    if (!lista) return;

    totalPeticiones += 1;
    $("#registro-cuenta").textContent = String(totalPeticiones);

    const vacio = $(".registro__vacio", lista);
    if (vacio) vacio.remove();

    const fila = document.createElement("li");
    fila.className = "registro__fila";

    const metodo = document.createElement("span");
    metodo.className = "registro__metodo";
    metodo.textContent = registro.metodo;

    const ruta = document.createElement("span");
    ruta.className = "registro__ruta";
    ruta.textContent = registro.ruta;
    ruta.title = registro.ruta;

    const sello = document.createElement("span");
    const codigo = Number(registro.estado);
    sello.className = `sello ${
      registro.ok ? "sello--ok" : codigo ? "sello--error" : "sello--neutro"
    }`;
    sello.textContent = codigo ? String(codigo) : "sin red";

    fila.append(metodo, ruta, sello);
    lista.prepend(fila);

    while (lista.children.length > 30) {
      lista.lastElementChild.remove();
    }
  }

  /* ------------------------------ Aprendices ------------------------------ */

  function resumenAprendices(lista) {
    const activos = lista.filter((aprendiz) => aprendiz.estado === "Activo").length;
    $("#resumen-aprendices").textContent =
      `${lista.length} ${lista.length === 1 ? "aprendiz registrado" : "aprendices registrados"} · ` +
      `${activos} ${activos === 1 ? "activo" : "activos"} · ` +
      `${lista.length - activos} ${lista.length - activos === 1 ? "inactivo" : "inactivos"}`;

    const hora = new Date().toLocaleTimeString("es-CO", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    $("#pie-aprendices").innerHTML =
      `<span>Los cambios se guardan directamente en <code>db.json</code> a través de la API.</span>` +
      `<span class="pie-tabla__sello">Planilla sincronizada · ${hora}</span>`;
  }

  function aprendicesCargando() {
    $("#cuerpo-aprendices").innerHTML =
      '<tr class="fila-carga"><td colspan="5"><span class="cargando">Consultando aprendices…</span></td></tr>';
    $("#resumen-aprendices").textContent = "Cargando registros…";
  }

  const ICONO_ALTERNAR =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v9"/><path d="M6.4 6.6a8 8 0 1 0 11.2 0"/></svg>';
  const ICONO_ELIMINAR =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9.5 7V5h5v2"/><path d="M6.5 7l.8 12h9.4l.8-12"/><path d="M10 11v5M14 11v5"/></svg>';

  function tablaAprendices(lista) {
    const cuerpo = $("#cuerpo-aprendices");
    if (!cuerpo) return;

    listaAprendicesActual = lista;
    resumenAprendices(lista);

    const termino = normalizar(filtroAprendices.trim());
    const visibles = termino
      ? lista.filter((aprendiz) =>
          normalizar(
            `${aprendiz.documento} ${aprendiz.nombres} ${aprendiz.apellidos}`
          ).includes(termino)
        )
      : lista;

    if (!lista.length) {
      cuerpo.innerHTML =
        '<tr class="fila-vacia"><td colspan="5"><strong>No hay aprendices registrados</strong>Usa «Inscribir aprendiz» para crear el primer registro.</td></tr>';
      return;
    }

    if (!visibles.length) {
      cuerpo.innerHTML = `<tr class="fila-vacia"><td colspan="5"><strong>Sin coincidencias</strong>Ningún aprendiz coincide con «${esc(
        filtroAprendices.trim()
      )}». Borra la búsqueda para ver la planilla completa.</td></tr>`;
      return;
    }

    cuerpo.innerHTML = visibles
      .slice()
      .sort((a, b) => a.documento.localeCompare(b.documento))
      .map((aprendiz) => {
        const activo = aprendiz.estado === "Activo";
        const nombreCompleto = `${aprendiz.nombres} ${aprendiz.apellidos}`;
        return `
          <tr data-id="${esc(aprendiz.id)}">
            <td class="celda-documento" data-etiqueta="Documento">${esc(aprendiz.documento)}</td>
            <td class="celda-nombre" data-etiqueta="Nombre completo">${esc(nombreCompleto)}</td>
            <td class="celda-ciudad" data-etiqueta="Ciudad">${esc(aprendiz.ciudad)}</td>
            <td data-etiqueta="Estado">
              <span class="insignia insignia--${activo ? "activo" : "inactivo"}">${esc(
          aprendiz.estado
        )}</span>
            </td>
            <td class="celda-acciones" data-etiqueta="Acciones">
              <button type="button" class="btn btn--icono" data-accion="alternar"
                      data-id="${esc(aprendiz.id)}" data-estado="${esc(aprendiz.estado)}"
                      aria-label="${activo ? "Inactivar" : "Activar"} a ${esc(nombreCompleto)}">
                ${ICONO_ALTERNAR}<span>${activo ? "Inactivar" : "Activar"}</span>
              </button>
              <button type="button" class="btn btn--icono btn--peligro" data-accion="eliminar"
                      data-id="${esc(aprendiz.id)}" data-documento="${esc(aprendiz.documento)}"
                      aria-label="Eliminar a ${esc(nombreCompleto)}">
                ${ICONO_ELIMINAR}<span>Eliminar</span>
              </button>
            </td>
          </tr>`;
      })
      .join("");
  }

  /** Filtra la planilla ya cargada por documento o nombre. No consulta la API. */
  function filtrarAprendices(texto) {
    filtroAprendices = String(texto ?? "");
    tablaAprendices(listaAprendicesActual);
  }

  /** Cambia la celda de acciones por una confirmación en la misma fila. */
  function pedirConfirmacionEliminacion(id, documento) {
    const fila = $_(id);
    if (!fila) return;
    const celda = $(".celda-acciones", fila);
    celda.innerHTML = `
      <span class="confirmacion">
        <span class="confirmacion__texto">¿Eliminar el registro?</span>
        <button type="button" class="btn btn--icono btn--peligro confirmacion__si"
                data-accion="confirmar-eliminar" data-id="${esc(id)}"
                data-documento="${esc(documento)}">Sí, eliminar</button>
        <button type="button" class="btn btn--icono" data-accion="cancelar-eliminar">
          Cancelar
        </button>
      </span>`;
    $(".confirmacion__si", celda).focus();
  }

  function $_(id) {
    return $(`#cuerpo-aprendices tr[data-id="${id}"]`);
  }

  function cancelarConfirmacion() {
    tablaAprendices(listaAprendicesActual);
  }

  /* -------------------------------- Oferta -------------------------------- */

  function oferta(programas, cursos, instructores) {
    const contenedor = $("#lista-oferta");
    const totalCursos = cursos.length;

    $("#resumen-oferta").textContent =
      `${programas.length} ${programas.length === 1 ? "programa" : "programas"} · ` +
      `${totalCursos} ${totalCursos === 1 ? "curso disponible" : "cursos disponibles"}`;

    if (!programas.length) {
      contenedor.innerHTML =
        '<p class="oferta--cargando">No hay programas registrados en el servidor.</p>';
      return;
    }

    contenedor.innerHTML = programas
      .map((programa) => {
        const propios = cursos.filter((curso) => Number(curso.programaId) === Number(programa.id));
        const filas = propios.length
          ? `
            <div class="tabla-envoltura">
              <table class="tabla">
                <caption class="visualmente-oculto">Cursos del programa ${esc(programa.nombre)}</caption>
                <thead>
                  <tr>
                    <th scope="col">Curso</th>
                    <th scope="col">Instructor</th>
                    <th scope="col">Duración</th>
                    <th scope="col">Intensidad</th>
                    <th scope="col">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  ${propios
                    .map((curso) => {
                      const instructor = instructores.find(
                        (item) => Number(item.id) === Number(curso.instructorId)
                      );
                      return `
                        <tr>
                          <td data-etiqueta="Curso">
                            <span class="celda-nombre">${esc(curso.nombre)}</span>
                            <span class="curso__descripcion">${esc(curso.descripcion || "")}</span>
                          </td>
                          <td class="celda-ciudad" data-etiqueta="Instructor">${
                            instructor ? esc(`${instructor.nombres} ${instructor.apellidos}`) : "Sin asignar"
                          }</td>
                          <td class="celda-horas" data-etiqueta="Duración"><strong>${esc(curso.horas)}</strong> horas<span>totales</span></td>
                          <td class="celda-horas" data-etiqueta="Intensidad"><strong>${esc(curso.intensidadHoraria ?? "—")}</strong> h/semana<span>presencial</span></td>
                          <td data-etiqueta="Estado"><span class="insignia insignia--${
                            curso.estado === "Disponible" ? "activo" : "inactivo"
                          }">${esc(curso.estado)}</span></td>
                        </tr>`;
                    })
                    .join("")}
                </tbody>
              </table>
            </div>`
          : '<p class="programa__vacio">Este programa todavía no tiene cursos asignados.</p>';

        return `
          <article class="programa">
            <header class="programa__cabecera">
              <div class="programa__identidad">
                <span class="programa__codigo">${esc(programa.codigo)}</span>
                <div>
                  <h2 class="programa__nombre">${esc(programa.nombre)}</h2>
                  <p class="programa__nivel">${esc(programa.nivel)} · ${
          propios.length
        } ${propios.length === 1 ? "curso" : "cursos"}</p>
                </div>
              </div>
              <div class="programa__datos">
                <div class="dato">
                  <span class="dato__valor">${esc(programa.duracion)}</span>
                  <span class="dato__etiqueta">meses</span>
                </div>
                <div class="dato">
                  <span class="dato__valor">${propios.reduce(
                    (total, curso) => total + Number(curso.horas || 0),
                    0
                  )}</span>
                  <span class="dato__etiqueta">horas de curso</span>
                </div>
              </div>
            </header>
            ${filas}
          </article>`;
      })
      .join("");
  }

  /* ------------------------------ Matrículas ------------------------------ */

  function opcionesAprendices(lista) {
    const select = $("#ma-aprendiz");
    if (!select) return;
    const seleccion = select.value;
    select.innerHTML =
      '<option value="">Seleccione un aprendiz…</option>' +
      lista
        .slice()
        .sort((a, b) => a.apellidos.localeCompare(b.apellidos))
        .map(
          (aprendiz) =>
            `<option value="${esc(aprendiz.id)}">${esc(
              `${aprendiz.apellidos}, ${aprendiz.nombres} · ${aprendiz.documento}`
            )}</option>`
        )
        .join("");
    if (seleccion) select.value = seleccion;
  }

  function opcionesCursos(lista) {
    const select = $("#ma-curso");
    if (!select) return;
    const seleccion = select.value;
    select.innerHTML =
      '<option value="">Seleccione un curso…</option>' +
      lista
        .map(
          (curso) =>
            `<option value="${esc(curso.id)}">${esc(curso.nombre)} — ${esc(
              curso.horas
            )} h</option>`
        )
        .join("");
    if (seleccion) select.value = seleccion;
  }

  function tablaMatriculas(matriculas, aprendices, cursos) {
    const cuerpo = $("#cuerpo-matriculas");
    if (!cuerpo) return;

    $("#resumen-matricula").textContent =
      `${matriculas.length} ${matriculas.length === 1 ? "matrícula registrada" : "matrículas registradas"}`;

    if (!matriculas.length) {
      cuerpo.innerHTML =
        '<tr class="fila-vacia"><td colspan="4"><strong>Sin matrículas</strong>Registra la primera con el formulario.</td></tr>';
      return;
    }

    cuerpo.innerHTML = matriculas
      .map((matricula) => {
        const aprendiz = aprendices.find(
          (item) => Number(item.id) === Number(matricula.aprendizId)
        );
        const curso = cursos.find((item) => Number(item.id) === Number(matricula.cursoId));
        return `
          <tr>
            <td class="celda-nombre" data-etiqueta="Aprendiz">${
              aprendiz ? esc(`${aprendiz.nombres} ${aprendiz.apellidos}`) : "Aprendiz eliminado"
            }</td>
            <td class="celda-ciudad" data-etiqueta="Curso">${
              curso ? esc(curso.nombre) : "Curso no disponible"
            }</td>
            <td class="celda-horas" data-etiqueta="Fecha">${fecha(matricula.fechaMatricula)}</td>
            <td data-etiqueta="Estado"><span class="insignia insignia--${esc(
              String(matricula.estado).toLowerCase()
            )}">${esc(matricula.estado)}</span></td>
          </tr>`;
      })
      .join("");
  }

  /* --------------------------------- Notas --------------------------------- */

  const UMBRAL = 3.0;

  function tablaNotas(calificaciones, matriculas, aprendices, cursos) {
    const cuerpo = $("#cuerpo-notas");
    if (!cuerpo) return;

    const registros = calificaciones.map((calificacion) => {
      const matricula = matriculas.find(
        (item) => Number(item.id) === Number(calificacion.matriculaId)
      );
      const aprendiz = matricula
        ? aprendices.find((item) => Number(item.id) === Number(matricula.aprendizId))
        : null;
      const curso = matricula
        ? cursos.find((item) => Number(item.id) === Number(matricula.cursoId))
        : null;

      return {
        ...calificacion,
        aprendiz: aprendiz ? `${aprendiz.nombres} ${aprendiz.apellidos}` : "Aprendiz no disponible",
        curso: curso ? curso.nombre : "Curso no disponible",
      };
    });

    const bajas = registros.filter((registro) => Number(registro.nota) < UMBRAL).length;
    const promedio = registros.length
      ? registros.reduce((total, registro) => total + Number(registro.nota), 0) / registros.length
      : 0;

    $("#resumen-notas").textContent =
      `${registros.length} ${registros.length === 1 ? "calificación" : "calificaciones"} · ` +
      `promedio ${promedio.toFixed(1)} · ` +
      `${bajas} ${bajas === 1 ? "nota por debajo" : "notas por debajo"} de ${UMBRAL.toFixed(1)}`;

    $("#pie-notas").textContent =
      "Las filas resaltadas corresponden a calificaciones inferiores a 3.0.";

    if (!registros.length) {
      cuerpo.innerHTML =
        '<tr class="fila-vacia"><td colspan="5"><strong>Sin calificaciones</strong>El servidor no tiene notas registradas.</td></tr>';
      return;
    }

    cuerpo.innerHTML = registros
      .map((registro) => {
        const baja = Number(registro.nota) < UMBRAL;
        return `
          <tr class="${baja ? "fila-baja" : ""}">
            <td class="celda-nombre" data-etiqueta="Aprendiz">${esc(registro.aprendiz)}</td>
            <td class="celda-ciudad" data-etiqueta="Curso">${esc(registro.curso)}</td>
            <td class="col-numero" data-etiqueta="Nota">
              <span class="nota">${numero(Number(registro.nota))}<span class="nota__escala">/ 5.0</span></span>
              ${baja ? '<span class="etiqueta-baja">Bajo 3.0</span>' : ""}
            </td>
            <td class="celda-observacion" data-etiqueta="Observación">${esc(registro.observacion || "Sin observación")}</td>
            <td class="celda-horas" data-etiqueta="Fecha">${fecha(registro.fecha)}</td>
          </tr>`;
      })
      .join("");
  }

  /* ----------------------------- Formularios ----------------------------- */

  function abrirFormulario() {
    const panel = $("#panel-formulario");
    panel.hidden = false;
    $("#btn-abrir-formulario").setAttribute("aria-expanded", "true");
    $("#ap-documento").focus();
  }

  function cerrarFormulario() {
    const panel = $("#panel-formulario");
    const estabaAbierto = !panel.hidden;
    panel.hidden = true;
    $("#btn-abrir-formulario").setAttribute("aria-expanded", "false");
    $("#form-aprendiz").reset();
    limpiarErrores("form-aprendiz");
    // El foco vuelve a quien abrió el panel para no perderlo en el documento.
    if (estabaAbierto) $("#btn-abrir-formulario").focus();
  }

  function limpiarErrores(idFormulario) {
    $$(`#${idFormulario} .campo`).forEach((campo) => {
      campo.classList.remove("campo--error");
      const error = $(".campo__error", campo);
      if (error) error.textContent = "";
    });
  }

  /**
   * Muestra los errores de validación bajo cada campo.
   * @param {string} idFormulario
   * @param {Record<string, string>} errores  nombre del campo -> mensaje
   */
  function erroresFormulario(idFormulario, errores) {
    limpiarErrores(idFormulario);
    let primero = null;

    Object.entries(errores).forEach(([campo, texto]) => {
      const input = $(`#${idFormulario} [name="${campo}"]`);
      const contenedor = input ? input.closest(".campo") : null;
      if (!contenedor) return;
      contenedor.classList.add("campo--error");
      const salida = $(".campo__error", contenedor);
      if (salida) salida.textContent = texto;
      if (!primero) primero = input;
    });

    if (primero) primero.focus();
  }

  function botonOcupado(boton, ocupado, textoOcupado) {
    if (!boton) return;
    const objetivo = $("span", boton) || boton;
    if (ocupado) {
      if (!boton.dataset.textoOriginal) {
        boton.dataset.textoOriginal = objetivo.textContent.trim();
      }
      boton.disabled = true;
      objetivo.textContent = textoOcupado;
    } else {
      boton.disabled = false;
      if (boton.dataset.textoOriginal) {
        objetivo.textContent = boton.dataset.textoOriginal;
        delete boton.dataset.textoOriginal;
      }
    }
  }

  /* -------------------------------- Vistas -------------------------------- */

  function cambiarVista(nombre) {
    $$("[data-vista-panel]").forEach((panel) => {
      panel.hidden = panel.dataset.vistaPanel !== nombre;
    });

    $$(".riel__item").forEach((item) => {
      if (item.dataset.vista === nombre) {
        item.setAttribute("aria-current", "page");
      } else {
        item.removeAttribute("aria-current");
      }
    });

    $("#contenido").focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resultadoPrueba404(tipo, contenido) {
    const salida = $("#resultado-404");
    if (!salida) return;
    salida.dataset.tipo = tipo;
    salida.innerHTML = contenido;
  }

  global.UI = {
    conexion,
    mensaje,
    registrarActividad,
    aprendicesCargando,
    tablaAprendices,
    filtrarAprendices,
    oferta,
    opcionesAprendices,
    opcionesCursos,
    tablaMatriculas,
    tablaNotas,
    abrirFormulario,
    cerrarFormulario,
    pedirConfirmacionEliminacion,
    cancelarConfirmacion,
    limpiarErrores,
    erroresFormulario,
    botonOcupado,
    cambiarVista,
    resultadoPrueba404,
  };
})(window);
