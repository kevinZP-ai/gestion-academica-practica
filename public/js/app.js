/* ==========================================================================
   app.js — Orquestador de la interfaz.
   Conecta los eventos del usuario con la capa de servicio (Api) y con la
   capa de presentación (UI). Aquí vive la lógica de la aplicación, no el
   acceso a datos ni la manipulación directa del DOM.
   ========================================================================== */

(function () {
  "use strict";

  const { Api, UI } = window;

  let vistaActual = "aprendices";

  /* ------------------------------ Utilidades ------------------------------ */

  function hoyISO() {
    return new Date().toISOString().slice(0, 10);
  }

  function reportarError(error, contexto) {
    if (error instanceof Api.ErrorHttp) {
      if (error.estado === 0) {
        UI.conexion("error", "Sin conexión con la API");
      }
      UI.mensaje("error", `No se pudo ${contexto}`, ` ${error.message}`, error.estado || "sin red");
      return;
    }
    console.error(error);
    UI.mensaje("error", "Error inesperado", ` ${error.message}`, null);
  }

  /* -------------------------------- Cargas -------------------------------- */

  async function comprobarConexion() {
    UI.conexion("espera", "Conectando con la API…");
    try {
      await Api.diagnostico.estadoDelServidor();
      UI.conexion("ok", "API conectada · puerto 3000");
    } catch {
      UI.conexion("error", "Sin conexión con la API");
    }
  }

  async function cargarAprendices() {
    UI.aprendicesCargando();
    try {
      const { datos } = await Api.aprendices.listar();
      UI.tablaAprendices(datos);
    } catch (error) {
      UI.tablaAprendices([]);
      reportarError(error, "consultar los aprendices");
    }
  }

  /* ----------------------------- Aprendices ----------------------------- */

  function leerFormularioAprendiz(formulario) {
    const datos = Object.fromEntries(new FormData(formulario).entries());
    const limpio = Object.fromEntries(
      Object.entries(datos).map(([clave, valor]) => [clave, String(valor).trim()])
    );

    const errores = {};

    if (!/^\d{6,12}$/.test(limpio.documento)) {
      errores.documento = "El documento debe tener entre 6 y 12 dígitos, sin puntos ni espacios.";
    }
    if (limpio.nombres.length < 2) {
      errores.nombres = "Escribe al menos dos caracteres.";
    }
    if (limpio.apellidos.length < 2) {
      errores.apellidos = "Escribe al menos dos caracteres.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(limpio.correo)) {
      errores.correo = "Escribe un correo válido, por ejemplo nombre@dominio.com.";
    }
    if (!/^\d{7,10}$/.test(limpio.telefono)) {
      errores.telefono = "El teléfono debe tener entre 7 y 10 dígitos.";
    }
    if (!limpio.fechaNacimiento) {
      errores.fechaNacimiento = "Selecciona la fecha de nacimiento.";
    } else if (new Date(limpio.fechaNacimiento) > new Date()) {
      errores.fechaNacimiento = "La fecha no puede estar en el futuro.";
    }
    if (limpio.ciudad.length < 3) {
      errores.ciudad = "Escribe el nombre de la ciudad.";
    }

    return { limpio, errores };
  }

  async function registrarAprendiz(evento) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const boton = document.querySelector("#btn-guardar-aprendiz");
    const { limpio, errores } = leerFormularioAprendiz(formulario);

    UI.limpiarErrores("form-aprendiz");

    if (Object.keys(errores).length) {
      UI.erroresFormulario("form-aprendiz", errores);
      UI.mensaje(
        "error",
        "Revisa el formulario",
        ` ${Object.keys(errores).length} campo(s) necesitan corrección antes de enviar.`,
        null
      );
      return;
    }

    UI.botonOcupado(boton, true, "Verificando documento…");

    try {
      // 1. Verificación previa: el documento no debe existir.
      const existentes = await Api.aprendices.buscarPorDocumento(limpio.documento);

      if (Array.isArray(existentes.datos) && existentes.datos.length) {
        UI.erroresFormulario("form-aprendiz", {
          documento: "Ya existe un aprendiz con este documento.",
        });
        UI.mensaje(
          "error",
          "Documento duplicado",
          ` El documento ${limpio.documento} ya está registrado. No se envió la petición POST.`,
          null
        );
        return;
      }

      // 2. Registro real.
      UI.botonOcupado(boton, true, "Registrando…");
      const creado = await Api.aprendices.crear({ ...limpio, estado: "Activo" });

      UI.cerrarFormulario();
      UI.mensaje(
        "exito",
        "Aprendiz registrado",
        ` ${creado.datos.nombres} ${creado.datos.apellidos} quedó guardado con el documento ${creado.datos.documento}.`,
        creado.estado
      );
      await cargarAprendices();
    } catch (error) {
      reportarError(error, "registrar el aprendiz");
    } finally {
      UI.botonOcupado(boton, false);
    }
  }

  async function alternarEstado(id, estadoActual) {
    const nuevoEstado = estadoActual === "Activo" ? "Inactivo" : "Activo";
    try {
      const respuesta = await Api.aprendices.cambiarEstado(id, nuevoEstado);
      UI.mensaje(
        "exito",
        "Estado actualizado",
        ` El aprendiz ${respuesta.datos.nombres} ${respuesta.datos.apellidos} ahora está ${nuevoEstado.toLowerCase()}.`,
        respuesta.estado
      );
      await cargarAprendices();
    } catch (error) {
      reportarError(error, "cambiar el estado del aprendiz");
    }
  }

  async function eliminarAprendiz(id, documento, boton) {
    try {
      UI.botonOcupado(boton, true, "Eliminando…");
      const respuesta = await Api.aprendices.eliminar(id);
      UI.mensaje(
        "exito",
        "Aprendiz eliminado",
        ` El registro con documento ${documento} se borró de db.json.`,
        respuesta.estado
      );
      await cargarAprendices();
    } catch (error) {
      reportarError(error, "eliminar el aprendiz");
    }
  }

  /* ------------------------------- Eventos ------------------------------- */

  function conectarEventos() {
    document
      .querySelector("#busqueda-aprendices")
      .addEventListener("input", (evento) => {
        UI.filtrarAprendices(evento.target.value);
      });

    document.querySelector("#btn-abrir-formulario").addEventListener("click", () => {
      const panel = document.querySelector("#panel-formulario");
      if (panel.hidden) {
        UI.abrirFormulario();
      } else {
        UI.cerrarFormulario();
      }
    });

    document
      .querySelector("#btn-cancelar-formulario")
      .addEventListener("click", UI.cerrarFormulario);

    document.querySelector("#form-aprendiz").addEventListener("submit", registrarAprendiz);

    document.querySelector("#cuerpo-aprendices").addEventListener("click", (evento) => {
      const boton = evento.target.closest("button[data-accion]");
      if (!boton) return;

      const { accion, id, estado, documento } = boton.dataset;

      if (accion === "alternar") alternarEstado(id, estado);
      if (accion === "eliminar") UI.pedirConfirmacionEliminacion(id, documento);
      if (accion === "cancelar-eliminar") UI.cancelarConfirmacion();
      if (accion === "confirmar-eliminar") eliminarAprendiz(id, documento, boton);
    });

    window.addEventListener("online", comprobarConexion);
  }

  /* -------------------------------- Arranque -------------------------------- */

  async function iniciar() {
    Api.observar(UI.registrarActividad);
    conectarEventos();

    await comprobarConexion();
    await cargarAprendices();
  }

  document.addEventListener("DOMContentLoaded", iniciar);
})();
