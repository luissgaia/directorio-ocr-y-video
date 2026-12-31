import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createStore, tipoPuesto } = require('../js/store.js');

function fakeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    _map: map,
  };
}

const descriptor = Array.from({ length: 128 }, (_, i) => i / 128);

function snapshot() {
  return {
    version: 3,
    generado: '2026-12-30T10:00:00.000Z',
    personas: [
      {
        id: 1,
        nombre: 'Camila Torres Vega',
        puesto_actual: 'Coordinadora de Programas',
        org: 'Centro de Innovación Educativa Demo',
        genero: 'f',
        area: 'Programas',
        notas: 'Demo',
        origen: 'demo',
        estado: 'activo',
        foto_path: 'offline/fotos/p1.jpg',
        descriptor,
      },
      {
        id: 2,
        nombre: 'Mateo Rivas Salazar',
        puesto_actual: 'Docente de Matemáticas',
        org: 'Instituto de Formación Docente Norte',
        genero: 'm',
        area: 'Docencia',
        origen: 'demo',
        estado: 'activo',
        descriptor: null,
      },
    ],
  };
}

test('lista, busca y filtra por género, área y tipo de puesto', () => {
  const store = createStore({ snapshot: snapshot() });
  assert.equal(store.list().length, 2);
  assert.equal(store.list({ q: 'camila' })[0].nombre, 'Camila Torres Vega');
  assert.equal(store.list({ q: 'DOCENCIA' }).length, 1);
  assert.equal(store.list({ genero: 'f' }).length, 1);
  assert.equal(store.list({ area: 'Docencia' })[0].nombre, 'Mateo Rivas Salazar');
  assert.equal(store.list({ puesto: 'coordinacion' })[0].nombre, 'Camila Torres Vega');
  assert.equal(store.stats().personas, 2);
  assert.equal(store.stats().conRostro, 1);
  assert.deepEqual(
    store.puestos().map((p) => p.puesto).sort(),
    ['coordinacion', 'docencia'],
  );
});

test('agrega, actualiza, oculta y elimina personas', () => {
  const store = createStore({ snapshot: snapshot() });
  const created = store.add({
    nombre: 'Renata Flores Ibarra',
    puesto_actual: 'Investigadora Educativa',
    org: 'Centro de Estudios Pedagógicos',
    genero: 'f',
    area: 'Investigación',
    origen: 'ocr',
    descriptor,
  });
  assert.equal(created.id, 3);
  assert.equal(created.origen, 'ocr');
  assert.equal(created.estado, 'activo');
  assert.equal(store.get(3).nombre, 'Renata Flores Ibarra');

  const updated = store.update(3, { puesto_actual: 'Directora de Investigación', notas: 'Actualizada' });
  assert.equal(updated.puesto_actual, 'Directora de Investigación');
  assert.equal(updated.origen, 'ocr');

  store.setEstado(3, 'oculto');
  assert.equal(store.get(3).estado, 'oculto');
  assert.equal(store.list({ estado: 'activo' }).length, 2);
  assert.equal(store.list({ estado: 'oculto' }).length, 1);
  assert.equal(store.stats().ocultos, 1);

  store.setEstado(3, 'activo');
  assert.equal(store.list().length, 3);
  assert.equal(store.remove(3), true);
  assert.equal(store.get(3), null);
  assert.equal(store.remove(99), false);
});

test('persiste en storage y permite exportar, importar y restablecer', () => {
  const storage = fakeStorage();
  const store = createStore({ snapshot: snapshot(), storage });
  store.add({ nombre: 'Persona Nueva', puesto_actual: 'Analista de Datos', area: 'Tecnología' });
  assert.ok(storage._map.has('directorio_educativo_v1'));

  const reloaded = createStore({ snapshot: snapshot(), storage });
  assert.equal(reloaded.list().length, 3);
  assert.equal(reloaded.get(3).nombre, 'Persona Nueva');

  const backup = reloaded.exportData();
  assert.equal(backup.personas.length, 3);
  assert.equal(reloaded.importData(backup).personas.length, 3);
  assert.throws(() => reloaded.importData({ foo: 'bar' }), /lista de personas/);

  reloaded.reset();
  assert.equal(reloaded.list().length, 2);
  assert.equal(storage._map.has('directorio_educativo_v1'), false);
});

test('normaliza datos inválidos y clasifica puestos', () => {
  const store = createStore({
    snapshot: {
      version: 3,
      personas: [
        { id: 7, nombre: '  ', puesto_actual: 'Directora de Comunicación', genero: 'z', descriptor: [1, 2, 3] },
      ],
    },
  });
  const p = store.get(7);
  assert.equal(p.nombre, 'Sin nombre');
  assert.equal(p.genero, '');
  assert.equal(p.descriptor, null);
  assert.equal(p.estado, 'activo');
  assert.equal(tipoPuesto({ puesto_actual: 'Desarrollador de Contenidos' }), 'tecnologia');
  assert.equal(tipoPuesto({ puesto_actual: 'Asesor Pedagógico' }), 'asesoria');
  assert.equal(tipoPuesto({}), 'otros');
});
