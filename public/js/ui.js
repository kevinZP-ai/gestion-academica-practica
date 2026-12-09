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

  global.UI = {
    conexion,
    mensaje,
    registrarActividad,
    aprendicesCargando,
    tablaAprendices,
    filtrarAprendices,
    pedirConfirmacionEliminacion,
    cancelarConfirmacion,
  };
})(window);
