# Gestión Académica · SENA

Aplicación web de **capa de cliente** construida con HTML, CSS y JavaScript estándar que
consume una API REST simulada con `json-server`. Permite administrar aprendices, consultar la
oferta académica, registrar matrículas y revisar el historial de calificaciones de un centro
de formación.

El proyecto no usa frameworks ni bundler: el navegador ejecuta los tres archivos JavaScript
tal como se escriben, y toda la persistencia ocurre en `db.json` a través de la API local.

![Vista de aprendices](docs/capturas/01-aprendices.png)

---

## 1. Arquitectura por capas

La separación es estricta y verificable archivo por archivo:

| Capa | Archivo | Responsabilidad | No hace |
| --- | --- | --- | --- |
| Vista | `public/index.html` | Estructura semántica de la interfaz | No contiene estilos ni lógica |
| Presentación | `public/css/fuentes.css`, `public/css/styles.css` | Sistema visual, estados, responsive | No conoce la API |
| Presentación | `public/js/ui.js` | Único archivo que lee y escribe el DOM | No ejecuta `fetch` |
| Servicio | `public/js/api.js` | Único archivo que ejecuta `fetch` | No conoce el DOM |
| Lógica de aplicación | `public/js/app.js` | Une eventos, servicio y presentación | No hace `fetch` ni crea nodos |

```
public/
├── index.html
├── css/
│   ├── fuentes.css      # fuentes autoalojadas
│   └── styles.css       # sistema visual completo
├── fonts/
│   ├── archivo-var.woff2
│   └── public-sans-var.woff2
└── js/
    ├── api.js           # capa de servicio
    ├── ui.js            # capa de presentación
    └── app.js           # orquestador
```

`api.js` devuelve siempre `{ datos, estado }` y lanza un `ErrorHttp` con el código real del
servidor cuando la respuesta es 4xx o 5xx. La interfaz decide qué mostrar; el servicio nunca
sabe si existe una tabla en pantalla.

---

## 2. Requisitos

- Node.js 18 o superior (probado con Node 26)
- npm 9 o superior
- Navegador moderno con soporte de `fetch` y `Intl`

---

## 3. Puesta en marcha

```bash
# 1. Instalar la dependencia del servidor de pruebas
npm install

# 2. Levantar la API y el cliente en el mismo puerto
npm start
```

Abre **http://localhost:3000**.

El script `npm start` ejecuta:

```bash
json-server --watch db.json --port 3000 --static public
```

`--static public` hace que el mismo servidor entregue el cliente. Así el navegador y los
registros de actividad de la API quedan en la misma ejecución, sin problemas de CORS.

### Modo con dos terminales (alternativa)

Si prefieres separar cliente y servidor:

```bash
# Terminal 1 — API en el puerto 3000
npm run api

# Terminal 2 — cliente con cualquier servidor estático, por ejemplo Live Server de VS Code
# sobre la carpeta public/, en el puerto 5500
```

La API habilita CORS, por lo que el cliente funciona servido desde otro puerto. La constante
`BASE_URL` de `public/js/api.js` apunta a `http://localhost:3000`.

---

## 4. Colecciones expuestas por la API

| Colección | Ruta | Registros iniciales |
| --- | --- | --- |
| Programas | `GET /programas` | 2 |
| Aprendices | `GET /aprendices` | 3 |
| Instructores | `GET /instructores` | 2 |
| Cursos | `GET /cursos` | 3 |
| Matrículas | `GET /matriculas` | 4 |
| Calificaciones | `GET /calificaciones` | 3 |

Cada curso referencia su programa con `programaId`, su instructor con `instructorId`, y declara
`horas` totales e `intensidadHoraria` semanal. Las matrículas unen aprendices y cursos; las
calificaciones se asocian a una matrícula.

---

## 5. Operaciones implementadas

### Gestión de aprendices

| Operación | Método y ruta | Detalle |
| --- | --- | --- |
| Consulta | `GET /aprendices` | Tabla con documento, nombre completo, ciudad y estado |
| Búsqueda | *Filtro local* | Filtra la planilla ya cargada por documento, nombres o apellidos, sin tildes y sin repetir la consulta |
| Registro | `GET /aprendices?documento=…` + `POST /aprendices` | Valida campos, edad mínima de **14 años cumplidos** (normativa SENA, sin tope máximo de edad) y verifica documento duplicado **antes** de enviar el `POST` |
| Actualización de estado | `PATCH /aprendices/:id` | Alterna entre `Activo` e `Inactivo` |
| Eliminación | `DELETE /aprendices/:id` | Confirmación en la misma fila antes de borrar |

### Oferta académica

`GET /programas` + `GET /cursos` + `GET /instructores`. Cada programa muestra su nivel y
duración en meses; cada curso muestra instructor, horas totales, intensidad horaria semanal y
estado.

### Matrícula

`POST /matriculas`. Las listas desplegables se llenan con `GET /aprendices` y `GET /cursos`;
el formulario envía `aprendizId`, `cursoId`, `fechaMatricula` y `estado`. Antes de enviar el
`POST` se consulta `GET /matriculas` y se rechaza una segunda matrícula del mismo aprendiz en
el mismo curso.

### Historial de notas

`GET /calificaciones` + `GET /matriculas` + `GET /aprendices` + `GET /cursos`. La tabla
resuelve las relaciones y **resalta en rojo toda fila con nota inferior a 3.0**, con una
etiqueta «Bajo 3.0».

---

## 6. Manejo de códigos de estado

Cada operación muestra un aviso con el código HTTP que devolvió el servidor:

| Código | Cuándo aparece | Retroalimentación |
| --- | --- | --- |
| `200 OK` | Consultas, `PATCH` y `DELETE` | Aviso verde con el detalle de la operación |
| `201 Created` | `POST` de aprendiz o matrícula | Aviso verde con el identificador creado |
| `404 Not Found` | Recurso inexistente | Aviso rojo con el detalle del error, sin bloquear la aplicación |
| `500 Server Error` | Falla del servidor | Aviso rojo con opción de reintentar |
| Sin conexión | `json-server` detenido | Indicador «Sin conexión con la API» en la barra superior |

### Prueba controlada del 404

El botón **«Probar recurso inexistente»**, disponible en la barra superior, ejecuta
`GET /aprendices/9999`. El servidor responde `404`, la capa de servicio lanza `ErrorHttp`, la
interfaz captura el error y lo informa sin romper la vista:

![Prueba controlada del 404](docs/capturas/09-protocolo-404.png)

---

## 7. Evidencias de ejecución

### Cliente y API en ejecución simultánea

Un único proceso sirve el cliente y registra cada petición en la consola de `json-server`, mientras
la interfaz muestra los avisos dinámicos con el código de respuesta devuelto por el servidor:

![Cliente de gestión académica](docs/capturas/01-aprendices.png)

Captura real de la consola del servidor (`npm start`) registrando las consultas `GET 200`, la
validación previa de documento, el ciclo CRUD (`POST 201`, `PATCH 200`, `DELETE 200`) y la prueba
controlada del recurso inexistente (`GET /aprendices/9999 404`):

![Consola del servidor json-server](docs/capturas/15-consola-servidor.png)

### Registro de un aprendiz

![Formulario de registro](docs/capturas/02-formulario-aprendiz.png)

El documento duplicado se rechaza en el cliente antes de enviar el `POST`:

![Validación de documento duplicado](docs/capturas/03-duplicado.png)

Registro exitoso con respuesta `201 Created`:

![Registro exitoso](docs/capturas/04-registro-exitoso.png)

### Confirmación de eliminación

![Confirmación de eliminación](docs/capturas/05-confirmacion-eliminar.png)

### Oferta académica

![Oferta académica](docs/capturas/06-oferta.png)

### Matrícula

El historial se actualiza con el `201` y la matrícula recién creada:

![Matrícula](docs/capturas/07-matricula.png)

Si se repite el mismo aprendiz en el mismo curso, la petición `POST` no se envía:

![Matrícula duplicada](docs/capturas/14-matricula-duplicada.png)

### Historial de notas

La nota `2.5` queda resaltada porque está por debajo del umbral de 3.0:

![Historial de notas](docs/capturas/08-notas.png)

### Búsqueda en la planilla

El filtro trabaja sobre los registros ya cargados y compara sin tildes: «perez» encuentra a
«Pérez». Cuando no hay coincidencias, la tabla lo indica sin borrar el resumen:

![Búsqueda de aprendices](docs/capturas/13-buscador.png)

### Vista móvil

Las tablas se convierten en fichas con la etiqueta de cada columna; el historial de
matrículas conserva aprendiz, curso, fecha y estado sin desplazamiento horizontal:

| Aprendices | Matrículas | Notas |
| --- | --- | --- |
| ![Aprendices en móvil](docs/capturas/10-movil-aprendices.png) | ![Matrículas en móvil](docs/capturas/12-movil-matricula.png) | ![Notas en móvil](docs/capturas/11-movil-notas.png) |

---

## 8. Persistencia verificada

`json-server` escribe cada cambio directamente en `db.json`. Para comprobarlo:

1. Ejecuta `npm start` y abre `http://localhost:3000`.
2. Registra un aprendiz desde la interfaz.
3. Abre `db.json` en el editor: el nuevo objeto aparece en la colección `aprendices` con su
   `id` asignado y `estado: "Activo"`.
4. Alterna su estado y elimínalo: el archivo refleja ambos cambios.

La consola del servidor registra cada petición con su código de respuesta y `git diff db.json`
permite comprobar el cambio escrito en disco tras registrar un aprendiz (`POST /aprendices 201`)
y cambiar su estado (`PATCH /aprendices/4 200`):

![Persistencia verificada en db.json](docs/capturas/16-persistencia-db.png)

---

## 9. Estructura del repositorio

```
gestion-academica-practica/
├── db.json                 # base de datos de la API simulada
├── package.json
├── .gitignore
├── README.md
├── docs/
│   └── capturas/           # evidencias de ejecución
└── public/
    ├── index.html
    ├── css/
    ├── fonts/
    └── js/
```

---

## 10. Flujo de trabajo con ramas

El repositorio sigue un flujo **Git Flow** basado en `main` y `develop`: la configuración inicial
nace en `main`, desde allí se desprende `develop` como rama de integración, cada bloque se
desarrolla en su propia rama corta creada desde `develop` y se integra mediante **Pull Request**
en GitHub. Al cerrar todos los módulos, `develop` se integra en `main` con un Pull Request de
entrega final.

| Rama | Tipo | Contenido |
| --- | --- | --- |
| `main` | base / entrega | Configuración inicial (`.gitignore`, `package.json`, `package-lock.json`) y versión final integrada desde `develop` |
| `develop` | integración | Rama principal de desarrollo donde convergen todos los Pull Requests |
| `feat/db` | `feat` | `db.json` con las seis colecciones iniciales |
| `feat/api` | `feat` | `public/js/api.js` (capa de servicio REST y `ErrorHttp`) |
| `feat/vista-html` | `feat` | `public/index.html` (estructura semántica de las cinco vistas) |
| `style/sistema-visual` | `style` | `public/fonts/`, `public/css/fuentes.css` y `public/css/styles.css` |
| `feat/ui` | `feat` | `public/js/ui.js` (capa de presentación DOM y avisos HTTP) |
| `feat/app` | `feat` | `public/js/app.js` (orquestador, validaciones, matrículas y prueba 404) |
| `docs/readme` | `docs` | `README.md` y capturas de evidencia en `docs/capturas/` |
| `fix/feedback-get` | `fix` | Retroalimentación visual `200 OK` en las consultas `GET` de las vistas |
| `docs/evidencias-consola` | `docs` | Capturas de consola del servidor (`15-consola-servidor.png`) y persistencia en `db.json` (`16-persistencia-db.png`) |
| `fix/concurrencia-botones` | `fix` | Restauración correcta del texto en `botonOcupado` y bloqueo de doble clic en acciones `PATCH`/`DELETE`/`POST` |
| `fix/responsive-movil` | `fix` | Tarjetas móviles en Oferta académica, barra inferior fija de 5 vistas, cabecera `54px`, tope de 1 toast y `<select>` limpio |
| `refactor/limpiar-actividad` | `refactor` | Retiro del panel lateral de actividad reciente conservando los avisos flotantes HTTP |
| `refactor/protocolo-codigos` | `refactor` | Simplificación de Protocolo HTTP conservando la tabla de códigos (`200`, `201`, `404`, `500`) |
| `style/paleta-azul-marino` | `style` | Renovación a la paleta Académico Azul Marino (`#0F2442`, `#1D4ED8`, `#F8FAFC`) con contraste AA+ |
| `docs/actualizar-cambios-ui` | `docs` | Actualización del `README.md` con los cambios de interfaz y el registro de ramas |
| `feat/validacion-edad` | `feat` | Validación dinámica de edad mínima (14 años cumplidos según normativa SENA) y referencias en `README.md` |
| `docs/actualizar-capturas` | `docs` | Actualización de las 14 capturas de interfaz al diseño Académico Azul Marino y retiro de `00-registro-actividad.png` |

Patrón seguido en cada bloque:

```bash
git checkout -b feat/db develop
git add db.json
git commit -m "feat(db): agregar base de datos simulada con colecciones iniciales"
git push -u origin feat/db
gh pr create --base develop --head feat/db
gh pr merge --merge
git checkout develop && git pull origin develop
```

Todas las ramas se conservan en el repositorio remoto como trazabilidad del proceso de desarrollo
y cada integración queda registrada en la pestaña de **Pull Requests**.

---

## 11. Decisiones técnicas

- **Sin frameworks.** El brief exige tecnologías estándar; la interfaz se resuelve con
  delegación de eventos y plantillas de cadena.
- **Scripts clásicos** (`defer`) en lugar de módulos ES, para que el cliente funcione incluso
  abierto como archivo local.
- **Validación de duplicado con `GET /aprendices?documento=…`** en lugar de un `POST` y
  confiar en el servidor: así el usuario recibe el error antes de modificar la base de datos.
- **Fuentes autoalojadas**: `Archivo` para titulares y `Public Sans` para texto y cifras
  tabulares. La aplicación no depende de un CDN para verse correctamente.
- **`json-server` 0.17.x**: genera identificadores numéricos incrementales, lo que hace
  verificable la respuesta `404` sobre un `id` inexistente.
- **Restricción de edad basada en normativa SENA**: el formulario de registro calcula la edad
  exacta en calendario local (año, mes y día) y exige al menos **14 años cumplidos**, fijando
  dinámicamente `max` en `#ap-fecha` al iniciar la aplicación. No se restringe una edad máxima
  (acorde con el SENA); el atributo `min="1900-01-01"` actúa únicamente como control técnico de
  validez de fecha.

### Referencias normativas (SENA)

- **Acuerdo 009 de 2024 — Reglamento del Aprendiz SENA** y disposiciones de ingreso a la
  Formación Profesional Integral compiladas en el **Normograma SENA**
  (https://normograma.sena.edu.co/) y el portal institucional (https://www.sena.edu.co/):
  - **Edad mínima general de ingreso:** **14 años cumplidos** para los programas de formación
    profesional integral (algunas convocatorias presenciales o diseños curriculares específicos
    pueden exigir 16 años, y los menores de 18 años requieren autorización de acudiente para
    formalizar matrícula y etapa productiva).
  - **Edad máxima:** el SENA **no establece límite de edad máxima** para sus programas de
    formación.

---

## Autor

Kevin Zúñiga · Análisis y Desarrollo de Software (ADSO) · SENA
