# Créditos y licencias

## Librerías y modelos incluidos en `vendor/`

| Componente | Versión | Licencia | Origen |
|---|---|---|---|
| `face-api.js` | 0.22.2 | MIT | https://github.com/justadudewhohacks/face-api.js |
| Modelos TinyFaceDetector, FaceLandmark68Tiny, FaceRecognition | 0.22.2 | MIT | https://github.com/justadudewhohacks/face-api.js/tree/master/weights |
| `tesseract.js` | 6.0.1 | Apache-2.0 | https://github.com/naptha/tesseract.js |
| `tesseract.js-core` (WASM LSTM SIMD y estándar) | 6.1.2 | Apache-2.0 | https://github.com/naptha/tesseract.js-core |
| `spa.traineddata` (tessdata_fast) | 4.x | Apache-2.0 | https://github.com/tesseract-ocr/tessdata_fast |

Los archivos se copian sin modificar en `vendor/`. Los textos de licencia completos están disponibles en los repositorios oficiales de cada proyecto.

## Datos demo

- **Personas, puestos, organizaciones y notas:** ficticios, creados para esta demostración. Cualquier parecido con personas u organizaciones reales es coincidencia.
- **Rostros demo (`offline/fotos/p1.jpg`…`p8.jpg`) y foto de consulta (`demo/consulta-ejemplo.jpg`):** rostros **sintéticos generados por IA** obtenidos de https://this-person-does-not-exist.com para uso educativo, recortados y recompuestos en este repositorio. No corresponden a personas reales.
- **Credencial de ejemplo (`demo/credencial-demo.png`):** imagen ficticia creada para probar el OCR.
- **Video de ejemplo (`demo/video-demo.webm`):** animación de la credencial ficticia creada para probar la captura de fotogramas.
- **Iconos:** reutilizados del proyecto original de interfaz oscura; si los publicas en otro proyecto, sustitúyelos por iconos propios.

## Uso educativo

Este proyecto se distribuye con fines **exclusivamente educativos**. El reconocimiento facial y el OCR son demostraciones técnicas locales; no deben emplearse para identificar personas reales sin su consentimiento ni para vigilancia.
