import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const OCR = require('../js/ocr-parser.js');

test('parsea una credencial con etiquetas y ruido de OCR', () => {
  const raw = [
    'Directorio Educativo - Credencial de ejemplo',
    'NOMBRE',
    '3 Camila Torres Vega',
    'AS ] PUESTO',
    "D' y) Coordinadora de Programas",
    '> Mi. ORGANIZACION',
    'puse: Centro de Innovación Educativa Demo',
  ].join('\n');

  const parsed = OCR.parse(raw);
  assert.equal(parsed.nombre, 'Camila Torres Vega');
  assert.equal(parsed.puesto, 'Coordinadora de Programas');
  assert.equal(parsed.org, 'Centro de Innovación Educativa Demo');
});

test('parsea etiquetas y valores en la misma línea con dos puntos', () => {
  const raw = [
    'CREDENCIAL DE EJEMPLO',
    'Nombre completo: Valentina Cruz Herrera',
    'Cargo: Analista de Datos',
    'Organización: Observatorio de Educación Abierta',
  ].join('\n');

  const parsed = OCR.parse(raw);
  assert.equal(parsed.nombre, 'Valentina Cruz Herrera');
  assert.equal(parsed.puesto, 'Analista de Datos');
  assert.equal(parsed.org, 'Observatorio de Educación Abierta');
});

test('usa heurísticas cuando el OCR no devuelve etiquetas', () => {
  const raw = [
    'Directorio Educativo',
    'Mateo Rivas Salazar',
    'Docente de Matemáticas',
    'Instituto de Formación Docente Norte',
  ].join('\n');

  const parsed = OCR.parse(raw);
  assert.equal(parsed.nombre, 'Mateo Rivas Salazar');
  assert.equal(parsed.puesto, 'Docente de Matemáticas');
  assert.equal(parsed.org, 'Instituto de Formación Docente Norte');
});

test('no confunde encabezados con nombres y tolera texto vacío', () => {
  assert.deepEqual(OCR.parse(''), {
    texto: '',
    nombre: '',
    puesto: '',
    org: '',
    lineas: [],
  });
  const parsed = OCR.parse('Directorio Educativo\nCredencial de ejemplo\nPUESTO\nDirector de Comunicación');
  assert.equal(parsed.nombre, '');
  assert.equal(parsed.puesto, 'Director de Comunicación');
});

test('limpia prefijos de ruido en puesto y organización', () => {
  assert.equal(OCR.cleanRole('CV - Coordinadora de Programas'), 'Coordinadora de Programas');
  assert.equal(OCR.cleanRole("D' y) Coordinadora de Programas"), 'Coordinadora de Programas');
  assert.equal(OCR.cleanOrg('Á “ Centro de Innovación Educativa Demo'), 'Centro de Innovación Educativa Demo');
});
