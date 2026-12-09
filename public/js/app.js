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

  const EDAD_MINIMA_SENA = 14;
  const FECHA_MINIMA_NACIMIENTO = "1900-01-01";

  function formatearFechaISO(fecha) {
    const anio = fecha.getFullYear();
    const mes = String(fecha.getMonth() + 1).padStart(2, "0");
    const dia = String(fecha.getDate()).padStart(2, "0");
    return `${anio}-${mes}-${dia}`;
  }

  function hoyISO() {
    return formatearFechaISO(new Date());
  }

  function fechaLimiteEdadMinima(anios) {
    const hoy = new Date();
    const anio = hoy.getFullYear() - anios;
    const mes = hoy.getMonth();
    const ultimoDia = new Date(anio, mes + 1, 0).getDate();
    const dia = Math.min(hoy.getDate(), ultimoDia);
    return formatearFechaISO(new Date(anio, mes, dia));
  }

  function parsearFechaLocal(valor) {
    const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
    if (!partes) return null;
    const anio = Number(partes[1]);
    const mes = Number(partes[2]);
    const dia = Number(partes[3]);
    const fecha = new Date(anio, mes - 1, dia);
    if (
      fecha.getFullYear() !== anio ||
      fecha.getMonth() !== mes - 1 ||
      fecha.getDate() !== dia
    ) {
      return null;
    }
    return fecha;
  }

  function calcularEdad(fechaNacimiento, referencia = new Date()) {
    let edad = referencia.getFullYear() - fechaNacimiento.getFullYear();
    const difMes = referencia.getMonth() - fechaNacimiento.getMonth();
    if (difMes < 0 || (difMes === 0 && referencia.getDate() < fechaNacimiento.getDate())) {
      edad -= 1;
    }
    return edad;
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

  async function cargarAprendices(notificar = true) {
    UI.aprendicesCargando();
    try {
      const { datos, estado } = await Api.aprendices.listar();
      UI.tablaAprendices(datos);
      if (notificar) {
        UI.mensaje(
          "exito",
          "Aprendices consultados",
          ` Se cargaron ${datos.length} ${datos.length === 1 ? "registro" : "registros"} desde la API.`,
          estado
        );
      }
    } catch (error) {
      UI.tablaAprendices([]);
      reportarError(error, "consultar los aprendices");
    }
  }

  async function cargarOferta() {
    try {
      const [programas, cursos, instructores] = await Promise.all([
        Api.programas.listar(),
        Api.cursos.listar(),
        Api.instructores.listar(),
      ]);
      UI.oferta(programas.datos, cursos.datos, instructores.datos);
      UI.mensaje(
        "exito",
        "Oferta académica consultada",
        ` ${programas.datos.length} programas y ${cursos.datos.length} cursos cargados.`,
        cursos.estado
      );
    } catch (error) {
      reportarError(error, "consultar la oferta académica");
    }
  }

  async function cargarMatriculas(notificar = true) {
    try {
      const [matriculas, aprendices, cursos] = await Promise.all([
        Api.matriculas.listar(),
        Api.aprendices.listar(),
        Api.cursos.listar(),
      ]);
      UI.opcionesAprendices(aprendices.datos);
      UI.opcionesCursos(cursos.datos);
      UI.tablaMatriculas(matriculas.datos, aprendices.datos, cursos.datos);
      if (notificar) {
        UI.mensaje(
          "exito",
          "Matrículas consultadas",
          ` Se cargaron ${matriculas.datos.length} ${matriculas.datos.length === 1 ? "matrícula" : "matrículas"} registradas.`,
          matriculas.estado
        );
      }
    } catch (error) {
      reportarError(error, "consultar las matrículas");
    }
  }

  async function cargarNotas() {
    try {
      const [calificaciones, matriculas, aprendices, cursos] = await Promise.all([
        Api.calificaciones.listar(),
        Api.matriculas.listar(),
        Api.aprendices.listar(),
        Api.cursos.listar(),
      ]);
      UI.tablaNotas(
        calificaciones.datos,
        matriculas.datos,
        aprendices.datos,
        cursos.datos
      );
      UI.mensaje(
        "exito",
        "Historial de notas consultado",
        ` Se cargaron ${calificaciones.datos.length} ${calificaciones.datos.length === 1 ? "calificación" : "calificaciones"} registradas.`,
        calificaciones.estado
      );
    } catch (error) {
      reportarError(error, "consultar las calificaciones");
    }
  }

  function cargarVista(nombre) {
    vistaActual = nombre;
    UI.cambiarVista(nombre);

    if (nombre === "aprendices") cargarAprendices();
    if (nombre === "oferta") cargarOferta();
    if (nombre === "matricula") cargarMatriculas();
    if (nombre === "notas") cargarNotas();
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
    } else {
      const fechaNac = parsearFechaLocal(limpio.fechaNacimiento);
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      const fechaMinima = parsearFechaLocal(FECHA_MINIMA_NACIMIENTO);

      if (!fechaNac) {
        errores.fechaNacimiento = "Ingresa una fecha de nacimiento válida.";
      } else if (fechaNac > hoy) {
        errores.fechaNacimiento = "La fecha no puede estar en el futuro.";
      } else if (fechaNac < fechaMinima) {
        errores.fechaNacimiento = "Ingresa una fecha de nacimiento válida (desde 1900).";
      } else if (calcularEdad(fechaNac, hoy) < EDAD_MINIMA_SENA) {
        errores.fechaNacimiento = `El aprendiz debe tener al menos ${EDAD_MINIMA_SENA} años cumplidos según el Reglamento del Aprendiz SENA.`;
      }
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
    if (boton && boton.disabled) return;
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
      await cargarAprendices(false);
    } catch (error) {
      reportarError(error, "registrar el aprendiz");
    } finally {
      UI.botonOcupado(boton, false);
    }
  }

  async function alternarEstado(id, estadoActual, boton) {
    if (boton && boton.disabled) return;
    const nuevoEstado = estadoActual === "Activo" ? "Inactivo" : "Activo";
    UI.botonOcupado(boton, true, "Actualizando…");
    try {
      const respuesta = await Api.aprendices.cambiarEstado(id, nuevoEstado);
      UI.mensaje(
        "exito",
        "Estado actualizado",
        ` El aprendiz ${respuesta.datos.nombres} ${respuesta.datos.apellidos} ahora está ${nuevoEstado.toLowerCase()}.`,
        respuesta.estado
      );
      await cargarAprendices(false);
    } catch (error) {
      reportarError(error, "cambiar el estado del aprendiz");
    } finally {
      UI.botonOcupado(boton, false);
    }
  }

  async function eliminarAprendiz(id, documento, boton) {
    if (boton && boton.disabled) return;
    try {
      UI.botonOcupado(boton, true, "Eliminando…");
      const respuesta = await Api.aprendices.eliminar(id);
      UI.mensaje(
        "exito",
        "Aprendiz eliminado",
        ` El registro con documento ${documento} se borró de db.json.`,
        respuesta.estado
      );
      await cargarAprendices(false);
    } catch (error) {
      reportarError(error, "eliminar el aprendiz");
    } finally {
      UI.botonOcupado(boton, false);
    }
  }

  /* ------------------------------ Matrícula ------------------------------ */

  async function registrarMatricula(evento) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const boton = document.querySelector("#btn-guardar-matricula");
    if (boton && boton.disabled) return;
    const datos = Object.fromEntries(new FormData(formulario).entries());

    const errores = {};
    if (!datos.aprendizId) errores.aprendizId = "Selecciona un aprendiz.";
    if (!datos.cursoId) errores.cursoId = "Selecciona un curso.";
    if (!datos.fechaMatricula) errores.fechaMatricula = "Selecciona la fecha de matrícula.";

    UI.limpiarErrores("form-matricula");

    if (Object.keys(errores).length) {
      UI.erroresFormulario("form-matricula", errores);
      UI.mensaje("error", "Matrícula incompleta", " Selecciona aprendiz, curso y fecha.", null);
      return;
    }

    UI.botonOcupado(boton, true, "Registrando…");

    try {
      // 1. Verificación previa: el aprendiz no debe tener ya ese curso.
      const { datos: matriculas } = await Api.matriculas.listar();
      const repetida = matriculas.some(
        (matricula) =>
          Number(matricula.aprendizId) === Number(datos.aprendizId) &&
          Number(matricula.cursoId) === Number(datos.cursoId)
      );

      if (repetida) {
        UI.erroresFormulario("form-matricula", {
          cursoId: "Este aprendiz ya está matriculado en este curso.",
        });
        UI.mensaje(
          "error",
          "Matrícula duplicada",
          " El aprendiz ya tiene una matrícula en el curso seleccionado. No se envió la petición POST.",
          null
        );
        return;
      }

      // 2. Registro real.
      const creada = await Api.matriculas.crear({
        aprendizId: Number(datos.aprendizId),
        cursoId: Number(datos.cursoId),
        fechaMatricula: datos.fechaMatricula,
        estado: datos.estado,
      });

      formulario.reset();
      document.querySelector("#ma-fecha").value = hoyISO();
      UI.mensaje(
        "exito",
        "Matrícula registrada",
        ` Se creó la matrícula ${creada.datos.id} con estado ${creada.datos.estado}.`,
        creada.estado
      );
      await cargarMatriculas(false);
    } catch (error) {
      reportarError(error, "registrar la matrícula");
    } finally {
      UI.botonOcupado(boton, false);
    }
  }

  /* -------------------------- Prueba de error 404 -------------------------- */

  async function probarRecursoInexistente() {
    try {
      const respuesta = await Api.diagnostico.recursoInexistente(9999);
      UI.mensaje(
        "exito",
        "Respuesta inesperada",
        ` El servidor respondió ${respuesta.estado}. El aprendiz 9999 existe en la base de datos.`,
        respuesta.estado
      );
    } catch (error) {
      if (error instanceof Api.ErrorHttp && error.estado === 404) {
        UI.mensaje(
          "error",
          "Recurso no encontrado",
          " GET /aprendices/9999 devolvió 404. Se capturó el error y la aplicación sigue disponible.",
          404
        );
      } else {
        reportarError(error, "completar la prueba de error");
      }
    }
  }

  /* ------------------------------- Eventos ------------------------------- */

  function conectarEventos() {
    document.querySelectorAll("[data-vista]").forEach((boton) => {
      boton.addEventListener("click", () => cargarVista(boton.dataset.vista));
    });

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
    document.querySelector("#form-matricula").addEventListener("submit", registrarMatricula);

    document.querySelector("#btn-recargar-oferta").addEventListener("click", async (evento) => {
      UI.botonOcupado(evento.currentTarget, true, "Consultando…");
      await cargarOferta();
      UI.botonOcupado(evento.currentTarget, false);
    });

    document.querySelector("#cuerpo-aprendices").addEventListener("click", (evento) => {
      const boton = evento.target.closest("button[data-accion]");
      if (!boton) return;

      const { accion, id, estado, documento } = boton.dataset;

      if (accion === "alternar") alternarEstado(id, estado, boton);
      if (accion === "eliminar") UI.pedirConfirmacionEliminacion(id, documento);
      if (accion === "cancelar-eliminar") UI.cancelarConfirmacion();
      if (accion === "confirmar-eliminar") eliminarAprendiz(id, documento, boton);
    });

    document
      .querySelector("#btn-probar-404")
      .addEventListener("click", probarRecursoInexistente);

    window.addEventListener("online", comprobarConexion);
  }

  /* -------------------------------- Arranque -------------------------------- */

  async function iniciar() {
    conectarEventos();

    const campoFechaNacimiento = document.querySelector("#ap-fecha");
    campoFechaNacimiento.min = FECHA_MINIMA_NACIMIENTO;
    campoFechaNacimiento.max = fechaLimiteEdadMinima(EDAD_MINIMA_SENA);
    document.querySelector("#ma-fecha").value = hoyISO();

    await comprobarConexion();
    await cargarAprendices();
  }

  document.addEventListener("DOMContentLoaded", iniciar);
})();
