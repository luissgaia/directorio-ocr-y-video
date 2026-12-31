---
name: directorio-ocr-y-video
description: >-
  Documentación operativa del repositorio público luissgaia/directorio-ocr-y-video:
  PWA educativa que crea un directorio con OCR (Tesseract.js), reconocimiento facial
  (face-api.js) y captura de fotogramas de video local, todo en el navegador y sin
  secretos. Úsala para trabajar en los flujos OCR/rostro/video, pruebas, datos demo
  sintéticos, aviso educativo y capturas reales.
version: 1
---

# directorio-ocr-y-video · Directorio Educativo

- **Repositorio:** https://github.com/luissgaia/directorio-ocr-y-video
- **Carpeta local:** `/home/luis/projects/directorio-ocr-y-video`
- **Tecnologías:** HTML5 + CSS + JavaScript vanilla · PWA (Service Worker + manifest) · **Tesseract.js 6** con `spa.traineddata.gz` y núcleos WASM locales · **face-api.js 0.22.2** con modelos TinyFaceDetector, FaceLandmark68Tiny y FaceRecognition (descriptor de 128 valores) · `localStorage` · Node.js `node:test` para pruebas unitarias · Playwright/Chromium para capturas.
- **Sin backend, sin APIs externas, sin claves:** todos los modelos y librerías están en `vendor/`; los datos viven en `localStorage` (`directorio_educativo_v1`).

## Datos demo y reglas

- 8 personas **ficticias** con rostros **sintéticos generados por IA** (`offline/fotos/p1.jpg`…`p8.jpg`), descriptores precargados en `offline/data.json` (regenerar `offline/data.js` con `npm run snapshot`).
- `demo/credencial-demo.png` (credencial ficticia), `demo/consulta-ejemplo.jpg` (foto de consulta ~89 % con la ficha 1) y `demo/video-demo.webm` (video local de ejemplo).
- **Nunca** incluir datos personales reales, fotos reales, videos de instituciones reales ni credenciales. Mantener visible el **aviso de uso exclusivamente educativo** en la app (banner, avisos de Escanear/Identificar, «Acerca de»), README y `CREDITOS.md`.
- Fuentes y licencias en `CREDITOS.md` y `vendor/README.md`.

## Estructura y flujos

- `app.js`: UI y flujos. **Escanear**: imagen/cámara o fotograma de video → preprocesado OCR (gris, umbral 170, reintento con original) → Tesseract → parser → formulario editable → guarda ficha con rostro recortado y descriptor. **Identificar**: face-api.js (tamaños 416/608/320, umbral de distancia 0.55, similitud `1 − distancia`). **Directorio**: lista/carrusel, búsqueda sin acentos, filtros, CRUD, ocultos, export/import/reset.
- `js/ocr-parser.js`: extrae nombre, puesto y organización con etiquetas ruidosas y heurísticas; pruebas en `tests/ocr-parser.test.mjs`.
- `js/store.js`: almacén local normalizado, CRUD, filtros, estadísticas, import/export/reset; pruebas en `tests/store.test.mjs`.
- `sw.js` y `manifest.webmanifest`: PWA offline (caché `directorio-educativo-v1`).
- `docs/capturas/`: 9 capturas reales documentadas en el README.

## Comandos

```bash
cd /home/luis/projects/directorio-ocr-y-video
python3 -m http.server 8080      # o: npm run serve → http://localhost:8080
npm test                         # 9 pruebas (node --test)
npm run snapshot                 # offline/data.json -> offline/data.js
```

## Capturas reales

![Directorio inicio](../../../docs/capturas/01-inicio.png)

![OCR de credencial](../../../docs/capturas/03-ocr-credencial.png)

![Identificación facial](../../../docs/capturas/05-identificar.png)

Archivos en `docs/capturas/`: `01-inicio.png`, `02-carrusel.png`, `03-ocr-credencial.png`, `04-ficha-ocr.png`, `05-identificar.png`, `06-video-local.png`, `07-datos-aviso.png`, `08-movil.png`, `09-movil-ocr.png`.

## Verificación y documentación

- `npm test` → 9/9 passed.
- E2E Playwright: OCR de credencial (campos exactos, 90 % confianza, rostro detectado), guardar ficha OCR (9 personas), OCR de fotograma de video, identificación 89 % (distancia 0.11), vista móvil, sin errores de consola.
- Documentación privada en `docs-repos/directorio-ocr-y-video/README.md`; si cambia la UI o los datos demo, regenera capturas y actualiza READMEs, `CREDITOS.md` y esta skill.
