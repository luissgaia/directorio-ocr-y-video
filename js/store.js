// Almacén local del directorio educativo.
// Los datos viven en localStorage (o en memoria si no hay storage).
// No se conecta a ningún servicio externo ni guarda credenciales.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.DirectorioStore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const STORAGE_KEY = 'directorio_educativo_v1';
  const VERSION = 3;

  const PUESTO_LABELS = {
    direccion: 'Dirección',
    coordinacion: 'Coordinación',
    docencia: 'Docencia',
    investigacion: 'Investigación',
    tecnologia: 'Tecnología',
    comunicacion: 'Comunicación',
    operaciones: 'Operaciones',
    asesoria: 'Asesoría',
    otros: 'Otros',
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function normalize(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function tipoPuesto(persona) {
    const s = normalize(persona && (persona.puesto_actual || persona.puesto));
    if (!s) return 'otros';
    if (s.includes('director')) return 'direccion';
    if (s.includes('coordinador')) return 'coordinacion';
    if (s.includes('docen') || s.includes('profesor') || s.includes('maestr')) return 'docencia';
    if (s.includes('investig')) return 'investigacion';
    if (s.includes('desarroll') || s.includes('tecnolog') || s.includes('analista') || s.includes('sistemas')) return 'tecnologia';
    if (s.includes('comunic') || s.includes('prensa') || s.includes('marketing')) return 'comunicacion';
    if (s.includes('operacion') || s.includes('logistic')) return 'operaciones';
    if (s.includes('asesor')) return 'asesoria';
    return 'otros';
  }

  function sanitizeDescriptor(descriptor) {
    if (!Array.isArray(descriptor) || !descriptor.length) return null;
    const numbers = descriptor.map(Number);
    if (numbers.length !== 128 || numbers.some((n) => !Number.isFinite(n))) return null;
    return numbers;
  }

  function sanitizePersona(persona) {
    const p = persona || {};
    const id = Number(p.id);
    return {
      id: Number.isFinite(id) && id > 0 ? Math.trunc(id) : 0,
      nombre: String(p.nombre || '').trim() || 'Sin nombre',
      puesto_actual: String(p.puesto_actual || p.puesto || '').trim(),
      org: String(p.org || '').trim(),
      genero: p.genero === 'm' || p.genero === 'f' || p.genero === 'x' ? p.genero : '',
      area: String(p.area || '').trim(),
      notas: String(p.notas || '').trim(),
      origen: ['demo', 'ocr', 'manual'].includes(p.origen) ? p.origen : 'manual',
      estado: p.estado === 'oculto' ? 'oculto' : 'activo',
      foto_path: typeof p.foto_path === 'string' && p.foto_path ? p.foto_path : null,
      foto_data: typeof p.foto_data === 'string' && p.foto_data ? p.foto_data : null,
      descriptor: sanitizeDescriptor(p.descriptor),
      creado: typeof p.creado === 'string' && p.creado ? p.creado : null,
    };
  }

  function normalizeDataset(data) {
    const source = data && typeof data === 'object' ? data : {};
    return {
      version: VERSION,
      generado: typeof source.generado === 'string' ? source.generado : new Date().toISOString(),
      personas: (Array.isArray(source.personas) ? source.personas : []).map(sanitizePersona),
    };
  }

  function createStore(options = {}) {
    const storage = options.storage || null;
    const storageKey = options.storageKey || STORAGE_KEY;
    const snapshot = normalizeDataset(options.snapshot || { version: VERSION, personas: [] });

    function loadFromStorage() {
      if (!storage) return null;
      try {
        const raw = storage.getItem(storageKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.personas)) return null;
        return normalizeDataset(parsed);
      } catch {
        return null;
      }
    }

    // Los datos de demo son la base; los cambios locales se guardan como dataset completo.
    let dataset = loadFromStorage() || clone(snapshot);

    function persist() {
      if (!storage) return;
      try {
        storage.setItem(storageKey, JSON.stringify(dataset));
      } catch {
        // Si localStorage está lleno o bloqueado, la app sigue funcionando en memoria.
      }
    }

    function list(filters = {}) {
      const {
        q = '',
        genero = '',
        area = '',
        puesto = '',
        estado = 'activo',
        limit = 500,
      } = filters;
      const terms = normalize(q).split(/\s+/).filter(Boolean);

      return dataset.personas
        .filter((p) => (estado === 'todos' ? true : p.estado === estado))
        .filter((p) => (genero ? p.genero === genero : true))
        .filter((p) => (area ? p.area === area : true))
        .filter((p) => (puesto ? tipoPuesto(p) === puesto : true))
        .filter((p) => {
          if (!terms.length) return true;
          const hay = normalize([p.nombre, p.puesto_actual, p.org, p.area, p.notas].filter(Boolean).join(' '));
          return terms.every((term) => hay.includes(term));
        })
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }))
        .slice(0, limit)
        .map(clone);
    }

    function get(id) {
      const found = dataset.personas.find((p) => p.id === Number(id));
      return found ? clone(found) : null;
    }

    function stats() {
      const activos = dataset.personas.filter((p) => p.estado === 'activo');
      const areas = new Set(activos.map((p) => p.area).filter(Boolean));
      return {
        personas: activos.length,
        conRostro: activos.filter((p) => Array.isArray(p.descriptor) && p.descriptor.length).length,
        areas: areas.size,
        ocultos: dataset.personas.filter((p) => p.estado === 'oculto').length,
      };
    }

    function areas() {
      const counts = new Map();
      for (const p of dataset.personas) {
        if (p.estado !== 'activo' || !p.area) continue;
        counts.set(p.area, (counts.get(p.area) || 0) + 1);
      }
      return [...counts.entries()]
        .map(([area, count]) => ({ area, count }))
        .sort((a, b) => a.area.localeCompare(b.area, 'es', { sensitivity: 'base' }));
    }

    function puestos() {
      const counts = new Map();
      for (const p of dataset.personas) {
        if (p.estado !== 'activo') continue;
        const key = tipoPuesto(p);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
      return Object.keys(PUESTO_LABELS)
        .filter((key) => counts.has(key))
        .map((key) => ({ puesto: key, label: PUESTO_LABELS[key], count: counts.get(key) }));
    }

    function add(data) {
      const ids = dataset.personas.map((p) => p.id);
      const id = Math.max(0, ...ids) + 1;
      const persona = sanitizePersona({
        ...data,
        id,
        origen: data && data.origen ? data.origen : 'manual',
        estado: 'activo',
        creado: new Date().toISOString(),
      });
      dataset.personas.push(persona);
      dataset.generado = new Date().toISOString();
      persist();
      return clone(persona);
    }

    function update(id, patch) {
      const index = dataset.personas.findIndex((p) => p.id === Number(id));
      if (index === -1) return null;
      const current = dataset.personas[index];
      const next = sanitizePersona({
        ...current,
        ...patch,
        id: current.id,
        creado: current.creado,
        origen: current.origen,
      });
      // Permitir quitar explícitamente la foto o el descriptor con null.
      if (patch && patch.foto_data === null) next.foto_data = null;
      if (patch && patch.descriptor === null) next.descriptor = null;
      dataset.personas[index] = next;
      dataset.generado = new Date().toISOString();
      persist();
      return clone(next);
    }

    function remove(id) {
      const before = dataset.personas.length;
      dataset.personas = dataset.personas.filter((p) => p.id !== Number(id));
      if (dataset.personas.length === before) return false;
      dataset.generado = new Date().toISOString();
      persist();
      return true;
    }

    function setEstado(id, estado) {
      return update(id, { estado: estado === 'oculto' ? 'oculto' : 'activo' });
    }

    function exportData() {
      return {
        version: VERSION,
        generado: new Date().toISOString(),
        personas: clone(dataset.personas),
      };
    }

    function importData(data) {
      if (!data || !Array.isArray(data.personas)) {
        throw new Error('El archivo no contiene una lista de personas válida.');
      }
      dataset = normalizeDataset(data);
      dataset.personas = dataset.personas.filter((p) => p.id > 0);
      if (!dataset.personas.every((p) => p.id > 0)) {
        throw new Error('Hay personas sin identificador válido.');
      }
      // Reasignar ids duplicados o inválidos.
      const seen = new Set();
      let nextId = Math.max(0, ...dataset.personas.map((p) => p.id)) + 1;
      dataset.personas = dataset.personas.map((p) => {
        if (seen.has(p.id)) p.id = nextId++;
        seen.add(p.id);
        return p;
      });
      dataset.generado = new Date().toISOString();
      persist();
      return exportData();
    }

    function reset() {
      dataset = clone(snapshot);
      if (storage) {
        try {
          storage.removeItem(storageKey);
        } catch {
          // ignorar
        }
      }
      return exportData();
    }

    function all() {
      return dataset.personas.map(clone);
    }

    return {
      list,
      all,
      get,
      stats,
      areas,
      puestos,
      add,
      update,
      remove,
      setEstado,
      exportData,
      importData,
      reset,
      tipoPuesto,
    };
  }

  return { createStore, normalizeDataset, sanitizePersona, sanitizeDescriptor, tipoPuesto, PUESTO_LABELS, STORAGE_KEY, VERSION };
});
