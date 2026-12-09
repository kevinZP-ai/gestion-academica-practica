/* ==========================================================================
   api.js — Capa de servicio.
   Único archivo del proyecto que habla con el servidor mediante fetch.
   No conoce el DOM, no crea elementos y no muestra mensajes.
   Devuelve siempre { datos, estado } y falla con ErrorHttp cuando el
   servidor responde 4xx o 5xx.
   ========================================================================== */

(function (global) {
  "use strict";

  const BASE_URL = "http://localhost:3000";

  /** Error con el código HTTP real para que la interfaz decida qué mostrar. */
  class ErrorHttp extends Error {
    constructor(mensaje, estado, datos, metodo, ruta) {
      super(mensaje);
      this.name = "ErrorHttp";
      this.estado = estado;
      this.datos = datos;
      this.metodo = metodo;
      this.ruta = ruta;
    }
  }

  /* --- Observadores: la interfaz se suscribe para dibujar el registro --- */
  const observadores = new Set();

  function observar(callback) {
    observadores.add(callback);
    return () => observadores.delete(callback);
  }

  function avisar(registro) {
    observadores.forEach((callback) => {
      try {
        callback(registro);
      } catch (error) {
        console.error("Fallo un observador de actividad:", error);
      }
    });
  }

  const MENSAJES_ESTADO = {
    400: "La solicitud tiene datos inválidos.",
    404: "El recurso solicitado no existe en el servidor.",
    409: "Ya existe un registro con esos datos.",
    500: "El servidor encontró un error interno.",
  };

  function describirEstado(estado) {
    return MENSAJES_ESTADO[estado] || `El servidor respondió con el código ${estado}.`;
  }

  /**
   * Ejecuta una petición HTTP y normaliza la respuesta.
   * @param {string} metodo  GET | POST | PATCH | PUT | DELETE
   * @param {string} ruta    Ruta relativa, por ejemplo "/aprendices?documento=123"
   * @param {object} [cuerpo] Datos que se envían en el cuerpo
   * @returns {Promise<{datos: any, estado: number}>}
   */
  async function peticion(metodo, ruta, cuerpo) {
    const opciones = {
      method: metodo,
      headers: { Accept: "application/json" },
      cache: "no-store",
    };

    if (cuerpo !== undefined) {
      opciones.headers["Content-Type"] = "application/json";
      opciones.body = JSON.stringify(cuerpo);
    }

    let respuesta;
    try {
      respuesta = await fetch(BASE_URL + ruta, opciones);
    } catch (error) {
      avisar({ metodo, ruta, estado: 0, ok: false });
      throw new ErrorHttp(
        "No se pudo contactar el servidor. Verifica que json-server esté corriendo en el puerto 3000.",
        0,
        null,
        metodo,
        ruta
      );
    }

    const texto = await respuesta.text();
    let datos = null;
    if (texto) {
      try {
        datos = JSON.parse(texto);
      } catch {
        datos = texto;
      }
    }

    avisar({ metodo, ruta, estado: respuesta.status, ok: respuesta.ok });

    if (!respuesta.ok) {
      throw new ErrorHttp(
        describirEstado(respuesta.status),
        respuesta.status,
        datos,
        metodo,
        ruta
      );
    }

    return { datos, estado: respuesta.status };
  }

  const consultar = (ruta) => peticion("GET", ruta);

  /* ------------------------------ Recursos ------------------------------ */

  const aprendices = {
    listar: () => consultar("/aprendices"),
    obtener: (id) => consultar(`/aprendices/${id}`),
    buscarPorDocumento: (documento) =>
      consultar(`/aprendices?documento=${encodeURIComponent(documento)}`),
    crear: (datos) => peticion("POST", "/aprendices", datos),
    cambiarEstado: (id, estado) => peticion("PATCH", `/aprendices/${id}`, { estado }),
    eliminar: (id) => peticion("DELETE", `/aprendices/${id}`),
  };

  const programas = {
    listar: () => consultar("/programas"),
  };

  const instructores = {
    listar: () => consultar("/instructores"),
  };

  const cursos = {
    listar: () => consultar("/cursos"),
  };

  const matriculas = {
    listar: () => consultar("/matriculas"),
    crear: (datos) => peticion("POST", "/matriculas", datos),
  };

  const calificaciones = {
    listar: () => consultar("/calificaciones"),
  };

  /**
   * Consulta un recurso que no existe para evidenciar el manejo del 404.
   * El identificador se pide como parámetro para dejar claro que es una prueba.
   */
  const diagnostico = {
    recursoInexistente: (id = 9999) => consultar(`/aprendices/${id}`),
    estadoDelServidor: () => consultar("/programas"),
  };

  global.Api = {
    BASE_URL,
    ErrorHttp,
    observar,
    peticion,
    aprendices,
    programas,
    instructores,
    cursos,
    matriculas,
    calificaciones,
    diagnostico,
  };
})(window);
