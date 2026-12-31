# Directorio Educativo · OCR, reconocimiento facial y video local

Aplicación web instalable (PWA) para **crear un directorio a partir de OCR y reconocimiento facial**, con captura opcional de fotogramas de video local. Todo el procesamiento ocurre **en el navegador**: sin backend, sin APIs externas, sin claves ni credenciales almacenadas.

Incluye **8 fichas ficticias** con rostros generados de forma sintética para probar el flujo completo: leer una credencial con OCR, revisar los campos detectados, guardar la ficha con su descriptor facial y localizar a la persona con otra foto.

> **Aviso educativo:** proyecto de demostración con fines **exclusivamente educativos**. No contiene datos personales reales ni debe usarse para identificar personas reales sin su consentimiento. Las fotos de ejemplo son rostros sintéticos generados por IA.

**Stack:** HTML5 + CSS moderno + JavaScript vanilla (PWA con Service Worker) · OCR con **Tesseract.js 6** (español) · Reconocimiento facial con **face-api.js 0.22.2** (TensorFlow.js, modelos TinyFaceDetector + FaceLandmark68Tiny + FaceRecognition, descriptores de 128 valores) · Pruebas con **Node.js `node:test`**.

---

## Capturas actuales

Capturas tomadas de la aplicación real servida en local y ejecutada con Chromium headless (Playwright), usando las 8 fichas demo y los archivos de `demo/`. Escritorio: 1440 × 1000 (video: 1440 × 1360); móvil: 390 × 844.

| Captura | Qué muestra |
|---|---|
| ![Directorio en vista de lista](docs/capturas/01-inicio.png) **01 · Inicio** `docs/capturas/01-inicio.png` | Vista principal con el aviso educativo visible, estadísticas (8 personas · 8 con rostro · 6 áreas), buscador, filtros por género/área/puesto y tarjetas con foto sintética, puesto, organización y chip «Rostro registrado». |
| ![Directorio en carrusel](docs/capturas/02-carrusel.png) **02 · Carrusel** `docs/capturas/02-carrusel.png` | Vista carrusel del directorio con tarjetas grandes de las fichas y sus etiquetas de área, género y reconocimiento facial. |
| ![OCR sobre credencial de ejemplo](docs/capturas/03-ocr-credencial.png) **03 · OCR de credencial** `docs/capturas/03-ocr-credencial.png` | Pestaña «Escanear» tras procesar `demo/credencial-demo.png`: OCR al 90 % de confianza, campos Nombre/Puesto/Organización completados, miniatura analizada y aviso «Rostro detectado». |
| ![Ficha creada con OCR](docs/capturas/04-ficha-ocr.png) **04 · Ficha creada con OCR** `docs/capturas/04-ficha-ocr.png` | Ficha guardada en el directorio: origen «Creada con OCR», rostro recortado automáticamente, etiquetas de área/género, «Rostro registrado» y aviso de que la comparación se hace solo en el dispositivo. |
| ![Identificación por reconocimiento facial](docs/capturas/05-identificar.png) **05 · Identificar persona** `docs/capturas/05-identificar.png` | Resultado real con la foto de consulta `demo/consulta-ejemplo.jpg`: coincidencia con Camila Torres Vega al 89 % (distancia 0.11), foto procesada y ficha sugerida. |
| ![Video local y fotograma con OCR](docs/capturas/06-video-local.png) **06 · Video local + OCR** `docs/capturas/06-video-local.png` | Modo «Fotograma de video» con `demo/video-demo.webm` reproducido en el navegador: captura del fotograma, OCR sobre la credencial (86 % de confianza) y formulario listo para guardar. |
| ![Datos locales y aviso educativo](docs/capturas/07-datos-aviso.png) **07 · Datos y aviso** `docs/capturas/07-datos-aviso.png` | Pestaña «Ocultos» con la gestión de personas ocultas, respaldo/importación JSON, restablecimiento de datos demo y tarjeta «Acerca de este proyecto» con el aviso educativo. |
| ![Vista móvil del directorio](docs/capturas/08-movil.png) **08 · Vista móvil** `docs/capturas/08-movil.png` | Diseño responsive en 390 × 844: cabecera, aviso educativo, buscador, filtros y tarjetas del directorio. |
| ![Vista móvil del OCR](docs/capturas/09-movil-ocr.png) **09 · Vista móvil del OCR** `docs/capturas/09-movil-ocr.png` | Flujo de OCR en móvil: credencial procesada, formulario con los datos detectados y miniatura de la imagen analizada. |

### Documentación de imágenes

- **Capturas de pantalla:** viven en `docs/capturas/` y corresponden a la interfaz actual. Si cambias el diseño o los datos demo, vuelve a generarlas.
- **Credencial de ejemplo:** `demo/credencial-demo.png` es una imagen ficticia generada para esta demo; contiene el nombre, puesto y organización de la primera ficha.
- **Rostros demo:** `offline/fotos/p1.jpg`…`p8.jpg` son rostros **sintéticos generados por IA**, recortados y usados solo como datos de ejemplo. Ver [`CREDITOS.md`](CREDITOS.md).
- **Foto de consulta:** `demo/consulta-ejemplo.jpg` es una variante recortada/ajustada del rostro de la ficha 1 para demostrar una coincidencia realista (~89 %).
- **Video demo:** `demo/video-demo.webm` muestra la credencial ficticia y se reproduce localmente para probar la captura de fotogramas.

---

## Funcionalidades

- **Directorio local:** listado y carrusel, búsqueda sin acentos por nombre, puesto, organización, área o notas, filtros por género, área y tipo de puesto, y ficha detallada con foto ampliable (zoom con rueda, pellizco y botones).
- **CRUD completo de fichas:** añadir manualmente, editar, cambiar foto (recalcula el descriptor facial), ocultar/reactivar y eliminar. Las personas ocultas se gestionan en su propia pestaña.
- **Crear fichas con OCR desde imagen o cámara:**
  - Selecciona una imagen, toma una foto o usa la credencial de ejemplo.
  - **Preprocesamiento para OCR:** escala a un máximo de 1600 px, convierte a escala de grises y binariza (umbral 170) con canvas para mejorar la lectura; si no se extraen campos, reintenta con la imagen original.
  - **Tesseract.js** reconoce texto en español (`spa`) localmente con un worker y un modelo `spa.traineddata.gz` incluidos en `vendor/`.
  - `js/ocr-parser.js` extrae **Nombre**, **Puesto** y **Organización** usando etiquetas (`NOMBRE`, `PUESTO`, `ORGANIZACION`…), valores en la misma línea o en la siguiente, y heurísticas para textos sin etiquetas; limpia ruido típico del OCR (prefijos, signos, `CV`, etc.).
  - Los campos quedan editables antes de guardar. Si la imagen contiene un rostro, se **recorta automáticamente** para el avatar y se calcula su descriptor facial.
- **Captura de fotogramas de video local:** elige un archivo de video (`video/*`), reprodúcelo en el propio navegador y pulsa «Capturar fotograma». El fotograma pasa por el mismo flujo de OCR/reconocimiento. El video nunca se sube a YouTube ni a un servidor.
- **Identificar persona por reconocimiento facial:**
  - Toma o sube una foto (o usa `demo/consulta-ejemplo.jpg`).
  - **face-api.js** detecta el rostro (probando tamaños de entrada 416, 608 y 320), calcula el descriptor de 128 valores y lo compara con los descriptores de las fichas activas mediante distancia euclidiana.
  - Si la distancia es ≤ 0.55 se muestra la coincidencia principal con porcentaje de similitud (`1 − distancia`), ficha enlazada y hasta 3 coincidencias cercanas; si no, se muestran los rostros más parecidos sin afirmar coincidencia.
- **Datos 100 % locales:** almacenamiento en `localStorage`; exportación e importación de respaldo JSON (incluye fotos en base64 y descriptores); restablecimiento a las 8 fichas demo.
- **Aviso educativo visible:** banner permanente en la cabecera, avisos en las pestañas de Escanear e Identificar, tarjeta «Acerca de» y documento en el README.
- **PWA sin conexión:** `manifest.webmanifest` + `sw.js` con caché de la interfaz, modelos, motor OCR, datos demo y fotos. Instalable en móvil/escritorio una vez servida por HTTP/HTTPS.
- **Ajustes:** mostrar/ocultar etiquetas y filtros de género, mostrar u ocultar las pestañas Escanear e Identificar (se guarda en `localStorage`).
- **Sin secretos ni APIs externas:** no hay `fetch` a servicios de terceros, ni tokens, API keys, cuentas, backend ni credenciales. Las librerías y modelos se sirven desde `vendor/`.

---

## Estructura del repositorio

```text
.
├── index.html                  # Interfaz PWA (Directorio, Escanear, Identificar, Ocultos)
├── app.js                      # UI, flujos de OCR/video/identificación y persistencia
├── styles.css                  # Tema oscuro responsive
├── sw.js                       # Service Worker (caché offline)
├── manifest.webmanifest        # Manifest PWA
├── icon-*.png / icon.svg       # Iconos de la app
├── js/
│   ├── ocr-parser.js           # Extracción de nombre/puesto/organización desde texto OCR
│   └── store.js                # Almacén local: CRUD, filtros, estadísticas, import/export
├── vendor/
│   ├── face-api.min.js         # face-api.js 0.22.2 (MIT)
│   ├── models/                 # Modelos TinyFaceDetector, FaceLandmark68Tiny, FaceRecognition
│   ├── tesseract.min.js        # Tesseract.js 6 (Apache-2.0)
│   ├── tesseract/
│   │   ├── worker.min.js
│   │   ├── tesseract-core-simd-lstm.wasm.js
│   │   ├── tesseract-core-lstm.wasm.js
│   │   └── lang/spa.traineddata.gz
│   └── README.md               # Créditos y licencias de terceros
├── offline/
│   ├── data.json               # Dataset demo editable (8 personas + descriptores)
│   ├── data.js                 # window.__DIRECTORIO__ generado desde data.json
│   └── fotos/p1.jpg … p8.jpg   # Rostros sintéticos demo
├── demo/
│   ├── credencial-demo.png     # Credencial ficticia para OCR
│   ├── consulta-ejemplo.jpg    # Foto de consulta para identificar
│   └── video-demo.webm         # Video local de ejemplo
├── docs/capturas/              # 9 capturas reales documentadas arriba
├── scripts/build-snapshot.mjs  # data.json -> data.js
├── tests/
│   ├── ocr-parser.test.mjs     # Pruebas del parser OCR
│   └── store.test.mjs          # Pruebas del almacén local
├── package.json                # Scripts de prueba/servidor (sin dependencias npm)
├── CREDITOS.md                 # Créditos de librerías, modelos y rostros sintéticos
└── README.md
```

---

## Cómo ejecutar

No requiere instalación, build ni backend. Solo necesitas servir la carpeta por HTTP (el Service Worker y los workers de Tesseract funcionan mejor así).

```bash
# Opción 1: Python
python3 -m http.server 8080

# Opción 2: script del package.json
npm run serve
```

Abre **http://localhost:8080/** en un navegador moderno (Chrome, Edge, Firefox o Safari recientes).

> La primera vez que uses OCR o reconocimiento facial se cargan los modelos locales (~7 MB de modelos + ~1 MB del idioma español) desde `vendor/`; después quedan en caché. No se descarga nada de internet.

### Pruebas

```bash
npm test
```

- `tests/ocr-parser.test.mjs`: etiquetas con ruido de OCR, etiquetas con dos puntos en la misma línea, heurísticas sin etiquetas, encabezados, texto vacío y limpieza de puesto/organización.
- `tests/store.test.mjs`: listado, búsqueda, filtros, estadísticas, alta/edición/ocultar/eliminar, persistencia, exportar/importar/restablecer y normalización de datos inválidos.

Resultado esperado: **9 pruebas aprobadas**.

### Regenerar la instantánea demo

Si editas `offline/data.json` (por ejemplo, cambias nombres o añades fichas), regenera `offline/data.js`:

```bash
npm run snapshot
```

### Verificación end-to-end realizada

Con Chromium headless (Playwright) contra la app servida en local:

- Carga inicial con 8 fichas demo y 8 descriptores faciales precargados.
- OCR de `demo/credencial-demo.png`: nombre «Camila Torres Vega», puesto «Coordinadora de Programas», organización «Centro de Innovación Educativa Demo»; rostro detectado y recortado.
- Guardado de la ficha OCR: pasa a 9 personas, 9 con rostro, y la ficha abre con origen «Creada con OCR».
- Captura de fotograma de `demo/video-demo.webm` + OCR: mismos campos detectados.
- Identificación con `demo/consulta-ejemplo.jpg`: coincidencia con Camila Torres Vega al 89 % (distancia 0.11).
- Navegación por pestañas, filtros, carrusel, vista móvil y ausencia de errores de consola.

---

## Cómo se usa

### Crear una ficha con OCR

1. Entra a **Escanear** → **Imagen o credencial**.
2. Pulsa **Elegir imagen** / **Tomar foto** o usa **Usar credencial de ejemplo** (esta última ejecuta el OCR automáticamente).
3. Pulsa **Leer texto con OCR** si elegiste tu propia imagen.
4. Revisa y corrige Nombre, Puesto, Organización, Género, Área y Notas.
5. Si se detectó un rostro, aparecerá «✓ Rostro detectado». Pulsa **Guardar en el directorio**. La ficha se crea con la foto recortada y su descriptor facial.

### Crear una ficha desde video local

1. En **Escanear**, elige **Fotograma de video**.
2. Selecciona un video local y reprodúcelo hasta el fotograma que quieras.
3. Pulsa **Capturar fotograma** y después **Leer texto con OCR**. El resto del flujo es igual que con una imagen.

### Identificar una persona

1. Entra a **Identificar**.
2. Usa **Tomar foto**, **Subir imagen** o **Probar con foto de ejemplo**.
3. La app detecta el rostro y muestra la coincidencia principal (o los rostros más parecidos si no supera el umbral). Toca la tarjeta para abrir la ficha.

### Respaldar o importar datos

En **Ocultos → Datos locales** puedes descargar un JSON con todas las fichas (fotos y descriptores incluidos), importarlo en otro navegador o restablecer las 8 fichas de ejemplo.

---

## Cómo funciona

### Reconocimiento facial (face-api.js)

- Modelos incluidos en `vendor/models/`: `tiny_face_detector_model`, `face_landmark_68_tiny_model` y `face_recognition_model`.
- Para cada foto se detecta un rostro, se alinean 68 puntos faciales y se calcula un **descriptor de 128 números**.
- Las fichas demo ya incluyen su descriptor en `offline/data.json`; las fichas nuevas lo calculan al guardar la foto (OCR, video o alta manual).
- La comparación usa la **distancia euclidiana** entre descriptores. El umbral de coincidencia es `0.55` (configurable en `MATCH_MAX_DISTANCE` dentro de `app.js`). La similitud mostrada es `1 − distancia`.
- La detección prueba tamaños de entrada `416`, `608` y `320` para tolerar rostros pequeños o muy cercanos.

### OCR (Tesseract.js)

- Motor local en `vendor/tesseract/` con `worker.min.js`, los núcleos WASM LSTM (SIMD y estándar) y `spa.traineddata.gz`.
- Antes de reconocer, la imagen se escala a ≤1600 px y se binariza en canvas (gris, umbral 170). Si el parser no obtiene ningún campo, se reintenta con la imagen original.
- El parser (`js/ocr-parser.js`) prioriza etiquetas explícitas y usa heurísticas de nombre/puesto/organización como respaldo.

### Almacenamiento local

- Clave de `localStorage`: `directorio_educativo_v1` (datos) y `directorio_educativo_settings_v1:*` (preferencias).
- Modelo de persona:

```json
{
  "id": 1,
  "nombre": "Camila Torres Vega",
  "puesto_actual": "Coordinadora de Programas",
  "org": "Centro de Innovación Educativa Demo",
  "genero": "f",
  "area": "Programas",
  "notas": "Ficha de ejemplo…",
  "origen": "demo",
  "estado": "activo",
  "foto_path": "offline/fotos/p1.jpg",
  "foto_data": null,
  "descriptor": [0.01, -0.02, "…128 valores…"],
  "creado": "2026-12-30T10:00:00.000Z"
}
```

- `origen` puede ser `demo`, `ocr` o `manual`; `estado` puede ser `activo` u `oculto`.
- Las fotos subidas o capturadas se guardan como data URL JPEG (máx. ~720 px) en `foto_data`; las demo usan `foto_path`.

---

## Privacidad, límites y avisos

- **Sin red:** toda la inferencia (OCR y rostros) y el almacenamiento ocurren en el dispositivo. No hay peticiones a APIs externas ni telemetría.
- **Sin secretos:** el repositorio no contiene tokens, claves, contraseñas, endpoints privados ni credenciales de ningún servicio.
- **Datos ficticios:** las 8 personas, sus organizaciones, la credencial y las fotos son de ejemplo. Los rostros son sintéticos (IA). No cargues fotos ni documentos personales reales en una demo pública.
- **Uso educativo:** el reconocimiento facial y el OCR son demostraciones didácticas; no son un sistema de seguridad ni un servicio de identificación profesional. No deben usarse para vigilar, identificar o clasificar personas reales sin base legal y consentimiento.
- **Precisión limitada:** el modelo TinyFaceDetector y Tesseract en el navegador pueden fallar con poca luz, ángulos, baja resolución, textos manuscritos o formatos complejos. Revisa siempre los campos antes de guardar.
- **Límite de `localStorage`:** normalmente ~5 MB por origen; las fotos se guardan comprimidas (~30–60 KB) y el respaldo JSON permite conservar los datos. Si se llena, la app sigue funcionando en memoria hasta recargar.
- **Sin autenticación ni multiusuario:** es una app local de una sola persona; si quisieras compartirla, necesitarías tu propio backend con autenticación y medidas de privacidad, sin guardar secretos en el repositorio.

---

## Variables de entorno y API

Este proyecto **no usa variables de entorno, claves ni API remota**. Todo se sirve como archivos estáticos y se procesa en el navegador. El único requisito es servir la carpeta por HTTP/HTTPS (`python3 -m http.server 8080` o cualquier hosting estático).

Para integrar un backend propio en el futuro, la app está separada en `js/store.js` (datos) y `app.js` (flujos); cualquier API debería configurarse fuera del repositorio y sin credenciales embebidas.

---

## Créditos

Consulta [`CREDITOS.md`](CREDITOS.md) y [`vendor/README.md`](vendor/README.md): face-api.js (MIT), Tesseract.js y tesseract.js-core (Apache-2.0), tessdata español (Apache-2.0), modelos de rostros sintéticos generados con IA para fines de demostración.

## Skill para agentes

El repositorio incluye [`.agents/skills/directorio-ocr-y-video/SKILL.md`](.agents/skills/directorio-ocr-y-video/SKILL.md), una skill operativa con tecnologías, comandos, flujos de OCR/rostro/video, reglas de datos ficticios y aviso educativo, verificación y capturas reales de la app. La documentación privada ampliada vive en `docs-repos/directorio-ocr-y-video/`.
