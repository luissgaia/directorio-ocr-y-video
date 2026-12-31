/* Directorio Educativo · OCR + reconocimiento facial + video local
 * Todo el procesamiento (Tesseract.js y face-api.js) ocurre en el navegador.
 * No hay APIs externas, credenciales ni secretos almacenados.
 */
(() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const { createStore, PUESTO_LABELS } = window.DirectorioStore;
  const OCR = window.DirectorioOCR;

  let storage = null;
  try {
    storage = window.localStorage;
  } catch {
    storage = null;
  }

  const store = createStore({
    snapshot: window.__DIRECTORIO__ || { version: 3, personas: [] },
    storage,
  });

  const VIEWS = ['directorio', 'escanear', 'identificar', 'ocultos'];
  const MATCH_MAX_DISTANCE = 0.55;
  const SETTINGS_KEY = 'directorio_educativo_settings_v1';

  const state = {
    view: 'directorio',
    q: '',
    genero: '',
    area: '',
    puesto: '',
    current: null,
    viewMode: readSetting('viewMode') || 'list',
    mostrarGenero: readSetting('mostrarGenero') !== '0',
    mostrarEscanear: readSetting('mostrarEscanear') !== '0',
    mostrarIdentificar: readSetting('mostrarIdentificar') !== '0',
    scanMode: 'imagen',
    scanImage: null,
    scanDescriptor: null,
    scanPhotoData: null,
    scanBusy: false,
    videoUrl: null,
    facePromise: null,
    faceReady: false,
    ocrWorkerPromise: null,
    identifySeq: 0,
    identifyBusy: false,
  };

  function readSetting(key) {
    try {
      return window.localStorage.getItem(SETTINGS_KEY + ':' + key);
    } catch {
      return null;
    }
  }

  function writeSetting(key, value) {
    try {
      window.localStorage.setItem(SETTINGS_KEY + ':' + key, value);
    } catch {
      // sin almacenamiento disponible: se mantiene solo en memoria
    }
  }

  // ---------- utilidades ----------

  function esc(value = '') {
    return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function initials(name = '') {
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }

  function assetUrl(url) {
    if (!url) return url;
    if (/^(data:|blob:|https?:|\/)/i.test(url)) return url;
    return url;
  }

  function avatar(persona, cls = 'avatar', zoomable = false) {
    const src = persona && (persona.foto_data || persona.foto_path);
    if (src) {
      const url = assetUrl(src);
      return `<img class="${cls}${zoomable ? ' zoomable' : ''}" src="${esc(url)}" alt="" loading="lazy"${
        zoomable ? ` data-zoom="${esc(url)}"` : ''
      }>`;
    }
    return `<div class="${cls} initial">${esc(initials(persona && persona.nombre))}</div>`;
  }

  function toast(message) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('No se pudo cargar la imagen'));
      img.src = src;
    });
  }

  async function downscaleSource(source, maxSize = 720, quality = 0.82) {
    let url = source;
    let revoke = false;
    if (source instanceof Blob) {
      url = URL.createObjectURL(source);
      revoke = true;
    }
    try {
      const img = await loadImage(url);
      const scale = Math.min(1, maxSize / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
      canvas.height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#120d1c';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', quality);
    } finally {
      if (revoke) URL.revokeObjectURL(url);
    }
  }

  function euclideanDistance(a, b) {
    let sum = 0;
    for (let i = 0; i < a.length; i++) {
      const diff = a[i] - b[i];
      sum += diff * diff;
    }
    return Math.sqrt(sum);
  }

  function similitud(distancia) {
    return Math.max(0, Math.min(0.99, 1 - distancia));
  }

  function fmtDate(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('es-MX', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  const ORIGEN_LABEL = { demo: 'Demo', ocr: 'Creada con OCR', manual: 'Manual' };

  // ---------- motor de reconocimiento facial ----------

  function ensureFaceEngine() {
    if (!state.facePromise) {
      state.facePromise = (async () => {
        if (!window.faceapi) throw new Error('No se cargó face-api.js');
        const models = new URL('vendor/models', location.href).href.replace(/\/$/, '');
        await faceapi.nets.tinyFaceDetector.loadFromUri(models);
        await faceapi.nets.faceLandmark68TinyNet.loadFromUri(models);
        await faceapi.nets.faceRecognitionNet.loadFromUri(models);
        state.faceReady = true;
        return window.faceapi;
      })().catch((err) => {
        state.facePromise = null;
        throw err;
      });
    }
    return state.facePromise;
  }

  async function detectFace(source) {
    const api = await ensureFaceEngine();
    // Probar varios tamaños: rostros muy cerca o cuerpos completos pueden fallar en un solo tamaño.
    for (const inputSize of [416, 608, 320]) {
      const options = new api.TinyFaceDetectorOptions({
        inputSize,
        scoreThreshold: inputSize === 416 ? 0.4 : 0.35,
      });
      const result = await api
        .detectSingleFace(source, options)
        .withFaceLandmarks(true)
        .withFaceDescriptor();
      if (result && result.descriptor) {
        const box = result.detection.box;
        return {
          descriptor: Array.from(result.descriptor),
          box: {
            x: box.x ?? box._x,
            y: box.y ?? box._y,
            width: box.width ?? box._width,
            height: box.height ?? box._height,
          },
        };
      }
    }
    return null;
  }

  async function detectDescriptor(source) {
    const result = await detectFace(source);
    return result ? result.descriptor : null;
  }

  async function cropFaceToDataUrl(source, box, size = 720) {
    const img = source instanceof HTMLImageElement ? source : await loadImage(source);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    let side = Math.max(box.width, box.height) * 1.05;
    side = Math.min(side, width, height);
    if (!Number.isFinite(side) || side < 40) side = Math.min(width, height);
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2 - side * 0.04;
    const sx = Math.max(0, Math.min(width - side, cx - side / 2));
    const sy = Math.max(0, Math.min(height - side, cy - side / 2));
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#120d1c';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.84);
  }

  async function descriptorFromSource(source) {
    const img = await loadImage(source);
    return detectDescriptor(img);
  }

  // ---------- navegación ----------

  function navigate() {
    const hash = location.hash || '#/';
    const personMatch = hash.match(/^#\/p\/(\d+)$/);
    const rawView = personMatch ? 'directorio' : VIEWS.find((v) => hash.startsWith(`#/${v}`)) || 'directorio';
    let view = rawView;
    if (view === 'escanear' && !state.mostrarEscanear) view = 'directorio';
    if (view === 'identificar' && !state.mostrarIdentificar) view = 'directorio';
    if (view !== rawView) history.replaceState(null, '', '#/');
    state.view = view;

    $$('.view').forEach((el) => el.classList.toggle('hidden', el.id !== `view-${view}`));
    $$('.tab').forEach((a) => a.classList.toggle('active', a.dataset.route === view));
    $('#searchWrap').classList.toggle('hidden', view !== 'directorio');
    $('#filters').classList.toggle('hidden', view !== 'directorio');

    if (view === 'directorio') loadList();
    if (view === 'ocultos') loadHidden();
    if (view === 'identificar') {
      ensureFaceEngine().then(updateFaceStatus).catch(showFaceError);
    }

    if (personMatch) openPerson(Number(personMatch[1]));
    else if (state.current && !$('#sheet').classList.contains('hidden')) closeSheet();
  }

  window.addEventListener('hashchange', navigate);

  function applySectionSettings() {
    const tabEscanear = $('.tab[data-route="escanear"]');
    const tabIdentificar = $('.tab[data-route="identificar"]');
    if (tabEscanear) tabEscanear.classList.toggle('hidden', !state.mostrarEscanear);
    if (tabIdentificar) tabIdentificar.classList.toggle('hidden', !state.mostrarIdentificar);
    if (
      (!state.mostrarEscanear && state.view === 'escanear') ||
      (!state.mostrarIdentificar && state.view === 'identificar')
    ) {
      location.hash = '#/';
    }
  }

  function applyGeneroSetting() {
    $$('.fchip').forEach((el) => el.classList.toggle('hidden', !state.mostrarGenero));
    if (!state.mostrarGenero) {
      state.genero = '';
      $$('.fchip').forEach((el) => el.classList.toggle('active', el.dataset.genero === ''));
    }
  }

  // ---------- estadísticas, directorio y filtros ----------

  function loadStats() {
    const s = store.stats();
    const el = $('#stats');
    el.textContent = `${s.personas} persona${s.personas === 1 ? '' : 's'} · ${s.conRostro} con rostro · ${s.areas} área${s.areas === 1 ? '' : 's'}`;
    el.classList.toggle('offline', s.ocultos > 0);
  }

  function loadList() {
    state.persons = store.list({
      q: state.q,
      genero: state.genero,
      area: state.area,
      puesto: state.puesto,
      limit: 200,
    });
    renderList();
    loadAreas();
    loadPuestos();
  }

  function chipsPersona(p) {
    const out = [];
    if (p.area) out.push(`<span class="chip">${esc(p.area)}</span>`);
    if (state.mostrarGenero && p.genero === 'f') out.push('<span class="chip">Mujer</span>');
    if (state.mostrarGenero && p.genero === 'm') out.push('<span class="chip">Hombre</span>');
    if (p.genero === 'x' && state.mostrarGenero) out.push('<span class="chip">Otro</span>');
    if (p.descriptor) out.push('<span class="chip accent">Rostro registrado</span>');
    if (p.origen !== 'demo') out.push(`<span class="chip">${esc(ORIGEN_LABEL[p.origen] || p.origen)}</span>`);
    return out.join('');
  }

  function renderList() {
    const list = $('#list');
    const empty = $('#empty');
    const carousel = state.viewMode === 'carousel';
    const persons = state.persons || [];
    list.classList.toggle('carousel', carousel && persons.length > 0);
    $('#resultCount').textContent = persons.length
      ? `${persons.length} persona${persons.length === 1 ? '' : 's'}`
      : '';

    if (!persons.length) {
      list.innerHTML = '';
      empty.classList.remove('hidden');
      empty.textContent = state.q
        ? `Sin resultados para “${state.q}”.`
        : 'Todavía no hay personas. Crea una ficha con OCR en la pestaña Escanear o usa ＋ para añadirla manualmente.';
      updateCarouselCounter();
      return;
    }
    empty.classList.add('hidden');

    list.innerHTML = persons
      .map((p) => {
        const puesto = [p.puesto_actual, p.org].filter(Boolean).join(' · ');
        const chips = chipsPersona(p);
        if (carousel) {
          const fotoSrc = p.foto_data || p.foto_path;
          const foto = fotoSrc
            ? `<img class="slide-photo" src="${esc(assetUrl(fotoSrc))}" alt="" loading="lazy">`
            : `<div class="slide-photo initial">${esc(initials(p.nombre))}</div>`;
          return `
          <div class="card slide" data-id="${p.id}">
            ${foto}
            <div class="card-body">
              <div class="name">${esc(p.nombre)}</div>
              <div class="role">${esc(puesto || 'Sin puesto')}</div>
              <div class="chips">${chips}</div>
            </div>
          </div>`;
        }
        return `
        <div class="card" data-id="${p.id}">
          ${avatar(p)}
          <div class="card-body">
            <div class="name">${esc(p.nombre)}</div>
            <div class="role">${esc(puesto || 'Sin puesto')}</div>
            <div class="chips">${chips}</div>
          </div>
        </div>`;
      })
      .join('');

    updateCarouselCounter();
  }

  function updateCarouselCounter() {
    const el = $('#carouselCount');
    const list = $('#list');
    const persons = state.persons || [];
    if (state.viewMode !== 'carousel' || !persons.length) {
      el.classList.add('hidden');
      return;
    }
    const item = list.querySelector('.slide');
    if (!item) {
      el.classList.add('hidden');
      return;
    }
    const step = item.offsetWidth + 12;
    const i = Math.min(persons.length, Math.round(list.scrollLeft / step) + 1);
    el.textContent = `${i} / ${persons.length}`;
    el.classList.remove('hidden');
  }

  function loadAreas() {
    const sel = $('#areaSel');
    const current = state.area;
    const items = store.areas();
    sel.innerHTML =
      '<option value="">Todas las áreas</option>' +
      items.map((a) => `<option value="${esc(a.area)}">${esc(a.area)} (${a.count})</option>`).join('');
    if (items.some((a) => a.area === current)) sel.value = current;
    else state.area = '';
  }

  function loadPuestos() {
    const sel = $('#puestoSel');
    const current = state.puesto;
    const items = store.puestos();
    sel.innerHTML =
      '<option value="">Todos los puestos</option>' +
      items
        .map((p) => `<option value="${esc(p.puesto)}">${esc(p.label || PUESTO_LABELS[p.puesto] || p.puesto)} (${p.count})</option>`)
        .join('');
    if (items.some((p) => p.puesto === current)) sel.value = current;
    else state.puesto = '';
  }

  $('#list').addEventListener('scroll', () => {
    if (state.viewMode === 'carousel') updateCarouselCounter();
  });

  $('#viewToggle').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-view]');
    if (!btn) return;
    state.viewMode = btn.dataset.view;
    writeSetting('viewMode', state.viewMode);
    $$('#viewToggle [data-view]').forEach((b) => b.classList.toggle('active', b === btn));
    renderList();
  });

  $('#list').addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (card) location.hash = `#/p/${card.dataset.id}`;
  });

  let searchTimer;
  $('#q').addEventListener('input', () => {
    state.q = $('#q').value.trim();
    $('#clear').classList.toggle('hidden', !state.q);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadList, 160);
  });
  $('#clear').addEventListener('click', () => {
    $('#q').value = '';
    state.q = '';
    $('#clear').classList.add('hidden');
    loadList();
    $('#q').focus();
  });

  $('#filters').addEventListener('click', (e) => {
    const chip = e.target.closest('.fchip');
    if (!chip) return;
    $$('.fchip').forEach((c) => c.classList.toggle('active', c === chip));
    state.genero = chip.dataset.genero;
    loadList();
  });
  $('#areaSel').addEventListener('change', (e) => {
    state.area = e.target.value;
    loadList();
  });
  $('#puestoSel').addEventListener('change', (e) => {
    state.puesto = e.target.value;
    loadList();
  });

  // ---------- ficha de persona ----------

  function renderDetail() {
    const p = state.current;
    if (!p) return;
    const puesto = [p.puesto_actual, p.org].filter(Boolean).join(' · ');
    const faceInfo = p.descriptor
      ? '<div class="face-info face-ok">Rostro registrado para reconocimiento facial. La comparación se hace solo en este dispositivo.</div>'
      : '<div class="face-info face-warn">Sin descriptor facial. Añade una foto donde se vea el rostro para habilitar la identificación.</div>';

    $('#sheetCard').innerHTML = `
      <div class="grabber"></div>
      <button class="sheet-close" data-close="1" aria-label="Cerrar">✕</button>
      <div class="detail-head">
        ${avatar(p, 'avatar', true)}
        <div style="min-width:0">
          <div class="name">${esc(p.nombre)}</div>
          <div class="role">${esc(puesto || 'Sin puesto')}</div>
          <div class="chips">${chipsPersona(p)}</div>
        </div>
      </div>
      <div class="row-actions">
        <button class="ghost" data-photo-direct="1">${p.foto_data || p.foto_path ? 'Cambiar foto' : 'Añadir foto'}</button>
        <button class="ghost" data-ficha="1">Editar ficha</button>
        <button class="ghost" data-ocultar="1">Ocultar del directorio</button>
        <button class="danger" data-delete-person="1">Eliminar</button>
      </div>
      <div id="fichaForm"></div>
      <div class="detail-meta">
        <div><span>Origen</span><b>${esc(ORIGEN_LABEL[p.origen] || p.origen)}</b></div>
        <div><span>Área</span><b>${esc(p.area || 'Sin área')}</b></div>
        <div><span>Creada</span><b>${esc(fmtDate(p.creado) || '—')}</b></div>
      </div>
      ${faceInfo}
      ${
        p.notas
          ? `<div class="section-title">Notas</div><p class="detail-notes">${esc(p.notas)}</p>`
          : ''
      }
    `;
  }

  function openPerson(id) {
    const persona = store.get(id);
    if (!persona) {
      toast('No se encontró la persona');
      return;
    }
    state.current = persona;
    renderDetail();
    $('#sheet').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeSheet() {
    $('#sheet').classList.add('hidden');
    $('#sheetCard').innerHTML = '';
    document.body.style.overflow = '';
    state.current = null;
    if (location.hash.startsWith('#/p/')) history.replaceState(null, '', '#/');
  }

  async function changePersonPhoto(persona, file) {
    if (!file) return;
    try {
      const dataUrl = await downscaleSource(file, 720, 0.82);
      toast('Analizando rostro…');
      let descriptor = null;
      try {
        descriptor = await descriptorFromSource(dataUrl);
      } catch (err) {
        console.warn('No se pudo analizar el rostro', err);
      }
      const updated = store.update(persona.id, { foto_data: dataUrl, foto_path: null, descriptor });
      state.current = updated;
      toast(descriptor ? 'Foto y rostro actualizados' : 'Foto actualizada (sin rostro detectable)');
      renderDetail();
      loadList();
      loadStats();
    } catch (err) {
      toast(err.message || 'No se pudo guardar la foto');
    }
  }

  function pickPersonPhoto(persona) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.hidden = true;
    input.addEventListener('cancel', () => input.remove());
    input.onchange = async () => {
      const file = input.files && input.files[0];
      input.remove();
      await changePersonPhoto(persona, file);
    };
    document.body.appendChild(input);
    input.click();
  }

  function renderFichaForm() {
    const p = state.current;
    $('#fichaForm').innerHTML = `
      <div class="form sheet-form">
        <div class="photo-edit">
          <div id="fichaFotoPreview">${avatar(p, 'avatar ficha-photo')}</div>
          <div class="photo-edit-body">
            <div class="photo-edit-actions">
              <button type="button" class="ghost" data-photo-pick="1">Cambiar foto</button>
            </div>
            <p class="photo-hint" id="fichaFaceStatus">${
              p.descriptor ? 'Rostro registrado. Cambia la foto para recalcular el descriptor.' : 'Sin rostro registrado. Usa una foto frontal.'
            }</p>
          </div>
          <input type="file" accept="image/*" data-photo-input hidden>
        </div>
        <label>Nombre <input name="nombre" value="${esc(p.nombre)}"></label>
        <label>Puesto <input name="puesto" value="${esc(p.puesto_actual || '')}"></label>
        <label>Organización <input name="org" value="${esc(p.org || '')}"></label>
        <div class="two">
          <label>Género
            <select name="genero">
              <option value="" ${!p.genero ? 'selected' : ''}>Sin especificar</option>
              <option value="f" ${p.genero === 'f' ? 'selected' : ''}>Mujer</option>
              <option value="m" ${p.genero === 'm' ? 'selected' : ''}>Hombre</option>
              <option value="x" ${p.genero === 'x' ? 'selected' : ''}>Otro</option>
            </select>
          </label>
          <label>Área <input name="area" value="${esc(p.area || '')}" placeholder="Programas, Docencia…"></label>
        </div>
        <label>Notas <textarea name="notas" rows="2">${esc(p.notas || '')}</textarea></label>
        <div class="row">
          <button class="primary" data-save-ficha="1">Guardar</button>
          <button class="ghost" data-cancel-ficha="1">Cancelar</button>
        </div>
      </div>`;

    const form = $('#fichaForm');
    const input = $('[data-photo-input]', form);
    const preview = $('#fichaFotoPreview', form);
    const faceStatus = $('#fichaFaceStatus', form);
    let newPhoto;

    $('[data-photo-pick]', form).onclick = () => input.click();
    input.onchange = async () => {
      const file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      try {
        const dataUrl = await downscaleSource(file, 720, 0.82);
        preview.innerHTML = `<img class="avatar ficha-photo" src="${dataUrl}" alt="">`;
        faceStatus.textContent = 'Analizando rostro…';
        let descriptor = null;
        try {
          descriptor = await descriptorFromSource(dataUrl);
        } catch (err) {
          console.warn(err);
        }
        newPhoto = { dataUrl, descriptor };
        faceStatus.textContent = descriptor
          ? 'Rostro detectado: se actualizará el descriptor facial.'
          : 'No se detectó rostro; la ficha se guardará sin reconocimiento facial.';
      } catch {
        toast('No se pudo leer la imagen');
      }
    };

    $('#fichaForm [data-cancel-ficha]').onclick = () => ($('#fichaForm').innerHTML = '');
    $('#fichaForm [data-save-ficha]').onclick = () => {
      const f = $('#fichaForm');
      const payload = {
        nombre: $('input[name=nombre]', f).value.trim(),
        puesto_actual: $('input[name=puesto]', f).value.trim(),
        org: $('input[name=org]', f).value.trim(),
        genero: $('select[name=genero]', f).value,
        area: $('input[name=area]', f).value.trim(),
        notas: $('textarea[name=notas]', f).value.trim(),
      };
      if (!payload.nombre) {
        toast('Escribe al menos el nombre');
        return;
      }
      if (newPhoto) {
        payload.foto_data = newPhoto.dataUrl;
        payload.foto_path = null;
        payload.descriptor = newPhoto.descriptor;
      }
      state.current = store.update(state.current.id, payload);
      toast('Ficha actualizada');
      renderDetail();
      loadList();
      loadStats();
    };
  }

  function confirmDeletePerson(onCancel = () => renderDetail()) {
    const p = state.current;
    if (!p) return;
    $('#sheetCard').innerHTML = `
      <div class="grabber"></div>
      <button class="sheet-close" data-close="1" aria-label="Cerrar">✕</button>
      <h2 class="h2">Eliminar persona</h2>
      <p class="hint">¿Eliminar definitivamente a <b>${esc(p.nombre)}</b>? Esta acción no se puede deshacer.</p>
      <div class="row-actions">
        <button class="danger" id="confirmDeleteBtn">Sí, eliminar</button>
        <button class="ghost" id="cancelDeleteBtn">Cancelar</button>
      </div>`;
    $('#sheet').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    $('#confirmDeleteBtn').onclick = () => {
      store.remove(p.id);
      toast('Persona eliminada');
      closeSheet();
      loadList();
      loadStats();
      if (state.view === 'ocultos') loadHidden();
    };
    $('#cancelDeleteBtn').onclick = onCancel;
  }

  function confirmActivateHidden(id) {
    const p = store.get(id);
    if (!p) {
      toast('No se pudo cargar la persona');
      return;
    }
    state.current = p;
    $('#sheetCard').innerHTML = `
      <div class="grabber"></div>
      <button class="sheet-close" data-close="1" aria-label="Cerrar">✕</button>
      <h2 class="h2">Activar persona</h2>
      <p class="hint">¿Activar a <b>${esc(p.nombre)}</b>? Volverá a aparecer en el directorio.</p>
      <div class="row-actions">
        <button class="primary" id="confirmActivateBtn">Sí, activar</button>
        <button class="ghost" id="cancelActivateBtn">Cancelar</button>
      </div>`;
    $('#sheet').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    $('#confirmActivateBtn').onclick = () => {
      store.setEstado(p.id, 'activo');
      toast('Persona activada');
      closeSheet();
      loadHidden();
      loadStats();
      loadList();
    };
    $('#cancelActivateBtn').onclick = () => closeSheet();
  }

  $('#sheetCard').addEventListener('click', async (e) => {
    const zoomTarget = e.target.closest('[data-zoom]');
    if (zoomTarget) {
      e.preventDefault();
      e.stopPropagation();
      openImageModal(zoomTarget.dataset.zoom);
      return;
    }
    const cerrar = e.target.closest('[data-close]');
    if (cerrar) return closeSheet();
    const photoDirect = e.target.closest('[data-photo-direct]');
    if (photoDirect) return pickPersonPhoto(state.current);
    const ficha = e.target.closest('[data-ficha]');
    if (ficha) return renderFichaForm();
    const eliminar = e.target.closest('[data-delete-person]');
    if (eliminar) return confirmDeletePerson();
    const ocultar = e.target.closest('[data-ocultar]');
    if (ocultar) {
      store.setEstado(state.current.id, 'oculto');
      toast('Persona oculta');
      closeSheet();
      loadList();
      loadStats();
    }
  });

  // ---------- ocultos ----------

  function loadHidden() {
    const rows = store.list({ estado: 'oculto', limit: 500 });
    const list = $('#hiddenList');
    $('#hiddenEmpty').classList.toggle('hidden', rows.length > 0);
    list.innerHTML = rows
      .map(
        (p) => `
      <div class="card" data-id="${p.id}" data-hidden="1">
        ${avatar(p)}
        <div class="card-body">
          <div class="name">${esc(p.nombre)}</div>
          <div class="role">${esc([p.puesto_actual, p.org].filter(Boolean).join(' · ') || 'Sin datos')}</div>
        </div>
        <div class="hidden-actions">
          <button class="ghost" data-activar="${p.id}">Activar</button>
          <button class="danger" data-eliminar="${p.id}">Eliminar</button>
        </div>
      </div>`,
      )
      .join('');
  }

  $('#hiddenList').addEventListener('click', (e) => {
    const act = e.target.closest('[data-activar]');
    if (act) {
      e.stopPropagation();
      confirmActivateHidden(Number(act.dataset.activar));
      return;
    }
    const del = e.target.closest('[data-eliminar]');
    if (del) {
      e.stopPropagation();
      const p = store.get(Number(del.dataset.eliminar));
      if (!p) return;
      state.current = p;
      confirmDeletePerson(() => closeSheet());
      return;
    }
    const card = e.target.closest('.card');
    if (card) location.hash = `#/p/${card.dataset.id}`;
  });

  // ---------- datos: exportar / importar / restablecer ----------

  $('#exportData').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(store.exportData(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'directorio-educativo-datos.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Respaldo descargado');
  });

  $('#importData').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const imported = store.importData(data);
      toast(`Respaldo importado: ${imported.personas.length} personas`);
      loadStats();
      loadList();
      if (state.view === 'ocultos') loadHidden();
    } catch (err) {
      toast('No se pudo importar: ' + err.message);
    }
  });

  $('#resetDemo').addEventListener('click', () => {
    if (!window.confirm('¿Restablecer el directorio a las 8 fichas de ejemplo? Se borrarán tus cambios locales.')) return;
    store.reset();
    toast('Datos de ejemplo restablecidos');
    loadStats();
    loadList();
    loadHidden();
    location.hash = '#/';
  });

  // ---------- añadir persona manualmente ----------

  function openAddPerson() {
    state.current = null;
    const draft = { nombre: '', puesto_actual: '', org: '', genero: '', area: '', notas: '' };
    $('#sheetCard').innerHTML = `
      <div class="grabber"></div>
      <button class="sheet-close" data-close="1" aria-label="Cerrar">✕</button>
      <h2 class="h2">Añadir persona</h2>
      <p class="hint">Los datos se guardan solo en este navegador. No introduzcas información personal real en esta demo educativa.</p>
      <div class="form sheet-form">
        <div class="photo-edit">
          <div id="fichaFotoPreview">${avatar(draft, 'avatar ficha-photo')}</div>
          <div class="photo-edit-body">
            <div class="photo-edit-actions">
              <button type="button" class="ghost" data-photo-pick="1">Añadir foto</button>
              <button type="button" class="ghost" data-photo-clear="1" hidden>Quitar</button>
            </div>
            <p class="photo-hint" id="addFaceStatus">Opcional. Si la foto tiene un rostro, se habilitará el reconocimiento facial.</p>
          </div>
          <input type="file" accept="image/*" data-photo-input hidden>
        </div>
        <label>Nombre <input name="nombre" autocomplete="off" placeholder="Nombre completo"></label>
        <label>Puesto <input name="puesto" autocomplete="off" placeholder="Coordinadora, Docente, Analista…"></label>
        <label>Organización <input name="org" autocomplete="off" placeholder="Institución u organización"></label>
        <div class="two">
          <label>Género
            <select name="genero">
              <option value="">Sin especificar</option>
              <option value="f">Mujer</option>
              <option value="m">Hombre</option>
              <option value="x">Otro</option>
            </select>
          </label>
          <label>Área <input name="area" autocomplete="off" placeholder="Programas, Docencia…"></label>
        </div>
        <label>Notas <textarea name="notas" rows="2" placeholder="Opcional"></textarea></label>
        <div class="row">
          <button class="primary" data-add-save="1">Guardar</button>
          <button class="ghost" data-close="1">Cancelar</button>
        </div>
      </div>`;
    $('#sheet').classList.remove('hidden');
    document.body.style.overflow = 'hidden';

    const form = $('#sheetCard');
    const input = $('[data-photo-input]', form);
    const preview = $('#fichaFotoPreview', form);
    const clear = $('[data-photo-clear]', form);
    const faceStatus = $('#addFaceStatus', form);
    const nameInput = $('input[name=nombre]', form);
    let fotoData = null;
    let descriptor = null;

    const refreshInitials = () => {
      if (preview.querySelector('img')) return;
      preview.innerHTML = `<div class="avatar ficha-photo initial">${esc(initials(nameInput.value))}</div>`;
    };
    nameInput.addEventListener('input', refreshInitials);

    $('[data-photo-pick]', form).onclick = () => input.click();
    input.onchange = async () => {
      const file = input.files && input.files[0];
      input.value = '';
      if (!file) return;
      try {
        const dataUrl = await downscaleSource(file, 720, 0.82);
        fotoData = dataUrl;
        descriptor = null;
        preview.innerHTML = `<img class="avatar ficha-photo" src="${dataUrl}" alt="">`;
        clear.hidden = false;
        faceStatus.textContent = 'Analizando rostro…';
        try {
          descriptor = await descriptorFromSource(dataUrl);
        } catch (err) {
          console.warn(err);
        }
        faceStatus.textContent = descriptor
          ? 'Rostro detectado: se guardará el descriptor facial.'
          : 'No se detectó rostro; la ficha se guardará sin reconocimiento facial.';
      } catch {
        toast('No se pudo leer la imagen');
      }
    };
    clear.onclick = () => {
      fotoData = null;
      descriptor = null;
      preview.innerHTML = '';
      refreshInitials();
      clear.hidden = true;
      faceStatus.textContent = 'Opcional. Si la foto tiene un rostro, se habilitará el reconocimiento facial.';
    };

    $('[data-add-save]', form).onclick = () => {
      const payload = {
        nombre: $('input[name=nombre]', form).value.trim(),
        puesto_actual: $('input[name=puesto]', form).value.trim(),
        org: $('input[name=org]', form).value.trim(),
        genero: $('select[name=genero]', form).value,
        area: $('input[name=area]', form).value.trim(),
        notas: $('textarea[name=notas]', form).value.trim(),
        origen: 'manual',
        foto_data: fotoData,
        descriptor,
      };
      if (!payload.nombre) {
        toast('Escribe al menos el nombre');
        return;
      }
      const created = store.add(payload);
      toast('Persona añadida');
      closeSheet();
      loadList();
      loadStats();
      if (created && created.id) location.hash = `#/p/${created.id}`;
    };
  }

  // ---------- ajustes ----------

  function openSettings() {
    state.current = null;
    $('#sheetCard').innerHTML = `
      <div class="grabber"></div>
      <button class="sheet-close" data-close="1" aria-label="Cerrar">✕</button>
      <h2 class="h2">Ajustes</h2>
      <div class="setting-row">
        <div class="setting-copy">
          <div class="setting-title">Mostrar género</div>
          <div class="setting-desc">Muestra u oculta etiquetas de género y los filtros Mujeres/Hombres.</div>
        </div>
        <label class="switch"><input type="checkbox" id="generoToggle" ${state.mostrarGenero ? 'checked' : ''}><span class="switch-track"></span></label>
      </div>
      <div class="setting-row">
        <div class="setting-copy">
          <div class="setting-title">Mostrar Escanear</div>
          <div class="setting-desc">Muestra la pestaña para crear fichas con OCR desde imágenes o video local.</div>
        </div>
        <label class="switch"><input type="checkbox" id="escanearToggle" ${state.mostrarEscanear ? 'checked' : ''}><span class="switch-track"></span></label>
      </div>
      <div class="setting-row">
        <div class="setting-copy">
          <div class="setting-title">Mostrar Identificar</div>
          <div class="setting-desc">Muestra la pestaña de reconocimiento facial por foto.</div>
        </div>
        <label class="switch"><input type="checkbox" id="identificarToggle" ${state.mostrarIdentificar ? 'checked' : ''}><span class="switch-track"></span></label>
      </div>
      <div class="about-mini">
        <b>Proyecto educativo.</b> OCR y reconocimiento facial en el navegador con datos ficticios. Sin APIs externas ni secretos.
      </div>`;
    $('#sheet').classList.remove('hidden');
    document.body.style.overflow = 'hidden';

    $('#generoToggle').onchange = (e) => {
      state.mostrarGenero = e.target.checked;
      writeSetting('mostrarGenero', state.mostrarGenero ? '1' : '0');
      applyGeneroSetting();
      loadList();
      toast(state.mostrarGenero ? 'Género visible' : 'Género oculto');
    };
    $('#escanearToggle').onchange = (e) => {
      state.mostrarEscanear = e.target.checked;
      writeSetting('mostrarEscanear', state.mostrarEscanear ? '1' : '0');
      applySectionSettings();
      toast(state.mostrarEscanear ? 'Escanear visible' : 'Escanear oculto');
    };
    $('#identificarToggle').onchange = (e) => {
      state.mostrarIdentificar = e.target.checked;
      writeSetting('mostrarIdentificar', state.mostrarIdentificar ? '1' : '0');
      applySectionSettings();
      toast(state.mostrarIdentificar ? 'Identificar visible' : 'Identificar oculto');
    };
  }

  // ---------- escanear: OCR sobre imagen o fotograma de video ----------

  function setOcrStatus(text, isError = false) {
    const el = $('#ocrStatus');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('error-text', !!isError);
  }

  function resetScanResult() {
    state.scanDescriptor = null;
    state.scanPhotoData = null;
    $('#ocrResult').classList.add('hidden');
    $('#scanImageWrap').classList.remove('compact');
    setOcrStatus('');
  }

  function setScanImage(source, label = '') {
    state.scanImage = source;
    state.scanFileName = label;
    $('#scanPreview').src = source;
    $('#scanImageWrap').classList.remove('hidden');
    $('#runOcrBtn').disabled = false;
    resetScanResult();
    setOcrStatus(
      source.startsWith('demo/')
        ? 'Credencial de ejemplo cargada. Pulsa «Leer texto con OCR».'
        : 'Imagen lista. Pulsa «Leer texto con OCR».',
    );
  }

  function clearScan() {
    state.scanImage = null;
    state.scanDescriptor = null;
    state.scanPhotoData = null;
    state.scanFileName = '';
    $('#scanPreview').removeAttribute('src');
    $('#ocrThumb').removeAttribute('src');
    $('#ocrRaw').textContent = '';
    $('#scanImageWrap').classList.add('hidden');
    $('#ocrResult').classList.add('hidden');
    $('#ocrFile').value = '';
    $('#ocrCamera').value = '';
    $('#scanFaceInfo').innerHTML = '';
    setOcrStatus('');
  }

  async function handleScanFile(file) {
    if (!file) return;
    try {
      setOcrStatus('Preparando imagen…');
      const dataUrl = await downscaleSource(file, 1800, 0.9);
      setScanImage(dataUrl, file.name || 'imagen');
    } catch (err) {
      setOcrStatus(err.message || 'No se pudo leer la imagen', true);
      toast('No se pudo leer la imagen');
    }
  }

  function selectScanMode(mode) {
    state.scanMode = mode === 'video' ? 'video' : 'imagen';
    $$('#scanMode [data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === state.scanMode));
    $('#scanPanelImagen').classList.toggle('hidden', state.scanMode !== 'imagen');
    $('#scanPanelVideo').classList.toggle('hidden', state.scanMode !== 'video');
  }

  $('#scanMode').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mode]');
    if (btn) selectScanMode(btn.dataset.mode);
  });

  $('#ocrFile').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    handleScanFile(file);
  });
  $('#ocrCamera').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    handleScanFile(file);
  });

  $('#ocrDemoBtn').addEventListener('click', async () => {
    selectScanMode('imagen');
    setScanImage('demo/credencial-demo.png', 'credencial-demo.png');
    await runOcrScan();
  });

  $('#clearScanBtn').addEventListener('click', clearScan);
  $('#discardScanBtn').addEventListener('click', clearScan);

  // Video local: solo se reproduce en el navegador.
  $('#videoFile').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (state.videoUrl) URL.revokeObjectURL(state.videoUrl);
    state.videoUrl = URL.createObjectURL(file);
    const video = $('#videoPreview');
    video.src = state.videoUrl;
    video.classList.remove('hidden');
    $('#captureFrameBtn').disabled = true;
    video.onloadedmetadata = () => {
      try {
        video.currentTime = Math.min(0.2, (video.duration || 1) / 2);
      } catch {
        // ignorar
      }
      $('#captureFrameBtn').disabled = false;
    };
  });

  $('#captureFrameBtn').addEventListener('click', () => {
    const video = $('#videoPreview');
    if (!video.videoWidth || !video.videoHeight) {
      toast('El video todavía no está listo');
      return;
    }
    const maxWidth = 1600;
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    setScanImage(canvas.toDataURL('image/jpeg', 0.9), 'fotograma-video.jpg');
    toast('Fotograma capturado. Pulsa «Leer texto con OCR».');
  });

  function getOcrWorker() {
    if (!state.ocrWorkerPromise) {
      if (!window.Tesseract) {
        return Promise.reject(new Error('No se cargó Tesseract.js'));
      }
      const abs = (p) => new URL(p, location.href).href;
      state.ocrWorkerPromise = Tesseract.createWorker('spa', 1, {
        workerPath: abs('vendor/tesseract/worker.min.js'),
        corePath: abs('vendor/tesseract'),
        langPath: abs('vendor/tesseract/lang'),
        logger: (m) => {
          if (!m || !m.status) return;
          if (m.status === 'recognizing text') {
            setOcrStatus(`Reconociendo texto… ${Math.round((m.progress || 0) * 100)}%`);
          } else if (/loading|initializing|initialized/i.test(m.status)) {
            setOcrStatus('Cargando motor OCR…');
          }
        },
      }).catch((err) => {
        state.ocrWorkerPromise = null;
        throw err;
      });
    }
    return state.ocrWorkerPromise;
  }

  async function preprocessForOcr(source) {
    const img = await loadImage(source);
    const maxSide = 1600;
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
    canvas.height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const value = gray > 170 ? 255 : 0;
      data[i] = data[i + 1] = data[i + 2] = value;
    }
    ctx.putImageData(imageData, 0, 0);
    return canvas.toDataURL('image/png');
  }

  function parsedScore(parsed) {
    return (parsed.nombre ? 2 : 0) + (parsed.puesto ? 1 : 0) + (parsed.org ? 1 : 0);
  }

  async function runOcrScan() {
    if (!state.scanImage || state.scanBusy) return;
    state.scanBusy = true;
    const runBtn = $('#runOcrBtn');
    runBtn.disabled = true;
    $('#ocrResult').classList.add('hidden');
    setOcrStatus('Preparando OCR y análisis de rostro…');

    try {
      const source = state.scanImage;
      const facePromise = (async () => {
        try {
          const img = await loadImage(source);
          const detected = await detectFace(img);
          if (!detected) return null;
          let photoData = null;
          try {
            photoData = await cropFaceToDataUrl(img, detected.box, 720);
          } catch (err) {
            console.warn('No se pudo recortar el rostro', err);
          }
          return { descriptor: detected.descriptor, photoData };
        } catch (err) {
          console.warn('No se pudo analizar el rostro', err);
          return null;
        }
      })();

      const worker = await getOcrWorker();
      setOcrStatus('Reconociendo texto…');

      let ocrData;
      let parsed;
      try {
        const processed = await preprocessForOcr(source);
        ocrData = (await worker.recognize(processed)).data;
        parsed = OCR.parse(ocrData.text || '');
      } catch (err) {
        console.warn('No se pudo preprocesar la imagen para OCR', err);
        ocrData = (await worker.recognize(source)).data;
        parsed = OCR.parse(ocrData.text || '');
      }

      // Si la binarización no encontró campos, reintentar con la imagen original.
      if (!parsed.nombre && !parsed.puesto && !parsed.org) {
        setOcrStatus('Reintentando OCR con la imagen original…');
        try {
          const retry = (await worker.recognize(source)).data;
          const retryParsed = OCR.parse(retry.text || '');
          const retryConf = retry.confidence || 0;
          if (
            parsedScore(retryParsed) > parsedScore(parsed) ||
            (parsedScore(retryParsed) === parsedScore(parsed) && retryConf > (ocrData.confidence || 0))
          ) {
            ocrData = retry;
            parsed = retryParsed;
          }
        } catch (err) {
          console.warn('No se pudo reintentar el OCR', err);
        }
      }

      const data = ocrData;
      const raw = data.text || '';
      const faceResult = await facePromise;
      const descriptor = faceResult ? faceResult.descriptor : null;
      state.scanDescriptor = descriptor;
      state.scanPhotoData = faceResult ? faceResult.photoData : null;

      $('#scanNombre').value = parsed.nombre || '';
      $('#scanPuesto').value = parsed.puesto || '';
      $('#scanOrg').value = parsed.org || '';
      $('#scanGenero').value = '';
      $('#scanArea').value = '';
      $('#scanNotas').value = '';
      $('#ocrRaw').textContent = parsed.texto || '(sin texto detectado)';
      $('#ocrThumb').src = source;
      $('#scanFaceInfo').innerHTML = descriptor
        ? `<span class="face-ok">✓ Rostro detectado.</span> Se usará para el reconocimiento facial de esta ficha.`
        : `<span class="face-warn">No se detectó un rostro claro.</span> La ficha se guardará sin reconocimiento facial.`;
      $('#ocrResult').classList.remove('hidden');
      $('#scanImageWrap').classList.add('compact');

      const conf = Math.round(data.confidence || 0);
      if (!parsed.nombre && !parsed.puesto && !parsed.org) {
        setOcrStatus(`OCR terminado (${conf}% de confianza), pero no se reconocieron campos. Revisa el texto o escríbelos a mano.`, true);
      } else {
        setOcrStatus(`OCR terminado (${conf}% de confianza). Revisa los datos y guarda la ficha.`);
      }
      const result = $('#ocrResult');
      if (result.scrollIntoView) result.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) {
      console.error(err);
      setOcrStatus('No se pudo completar el OCR: ' + (err.message || err), true);
      toast('No se pudo completar el OCR');
    } finally {
      state.scanBusy = false;
      runBtn.disabled = false;
    }
  }

  $('#runOcrBtn').addEventListener('click', runOcrScan);

  $('#saveScanBtn').addEventListener('click', async () => {
    const nombre = $('#scanNombre').value.trim();
    if (!nombre) {
      toast('Escribe al menos el nombre');
      $('#scanNombre').focus();
      return;
    }
    const btn = $('#saveScanBtn');
    btn.disabled = true;
    try {
      let fotoData = state.scanPhotoData || null;
      if (!fotoData && state.scanImage) {
        try {
          fotoData = await downscaleSource(state.scanImage, 720, 0.82);
        } catch (err) {
          console.warn('No se pudo guardar la miniatura', err);
        }
      }
      const created = store.add({
        nombre,
        puesto_actual: $('#scanPuesto').value.trim(),
        org: $('#scanOrg').value.trim(),
        genero: $('#scanGenero').value,
        area: $('#scanArea').value.trim(),
        notas: $('#scanNotas').value.trim(),
        origen: 'ocr',
        foto_data: fotoData,
        descriptor: state.scanDescriptor || null,
      });
      toast('Ficha creada con OCR');
      clearScan();
      loadStats();
      loadList();
      location.hash = `#/p/${created.id}`;
    } catch (err) {
      toast(err.message || 'No se pudo guardar la ficha');
    } finally {
      btn.disabled = false;
    }
  });

  // ---------- identificar (reconocimiento facial) ----------

  function updateFaceStatus() {
    if (state.identifyBusy) return;
    const el = $('#faceStatus');
    if (!el) return;
    if (state.faceReady) {
      el.textContent = 'Motor de reconocimiento facial listo. Toma o sube una foto para buscar coincidencias.';
    } else {
      el.textContent = 'Cargando motor de reconocimiento facial…';
    }
  }

  function showFaceError(err) {
    const el = $('#faceStatus');
    if (el) el.textContent = 'No se pudo cargar el motor de reconocimiento: ' + (err && err.message ? err.message : err);
  }

  function renderNoFace(previewUrl) {
    $('#recogResult').innerHTML = `
      ${previewUrl ? `<img class="recog-photo" src="${previewUrl}" alt="Foto analizada">` : ''}
      <p class="verdict">No se detectó ningún rostro en la foto. Prueba con una imagen frontal y con buena luz.</p>`;
  }

  async function runIdentifySource(source) {
    const seq = ++state.identifySeq;
    state.identifyBusy = true;
    const resultBox = $('#recogResult');
    resultBox.innerHTML = '<p class="verdict">Analizando rostro…</p>';
    $('#faceStatus').textContent = 'Detectando rostro y comparando con el directorio…';

    try {
      await ensureFaceEngine();
      const dataUrl = await downscaleSource(source, 900, 0.85);
      const descriptor = await descriptorFromSource(dataUrl);
      if (seq !== state.identifySeq) return;

      if (!descriptor) {
        renderNoFace(dataUrl);
        $('#faceStatus').textContent = 'No se detectó un rostro en la imagen.';
        return;
      }

      const candidates = store
        .list({ estado: 'activo', limit: 500 })
        .filter((p) => Array.isArray(p.descriptor) && p.descriptor.length === 128)
        .map((p) => {
          const distancia = euclideanDistance(descriptor, p.descriptor);
          return { ...p, distancia, similitud: similitud(distancia) };
        })
        .sort((a, b) => a.distancia - b.distancia);

      const best = candidates[0];
      const others = candidates.slice(1, 4);

      if (best && best.distancia <= MATCH_MAX_DISTANCE) {
        const fotoBest =
          best.foto_data || best.foto_path
            ? `<img class="match-photo" src="${esc(assetUrl(best.foto_data || best.foto_path))}" alt="">`
            : `<div class="match-photo initial">${esc(initials(best.nombre))}</div>`;
        const puestoBest = [best.puesto_actual, best.org].filter(Boolean).join(' · ');
        const pct = Math.round(best.similitud * 100);
        const othersHtml = others.length
          ? `<details class="recog-other"><summary>Otras coincidencias cercanas</summary>${others
              .map(
                (m) => `
              <div class="match" data-id="${m.id}">
                ${avatar(m)}
                <div class="card-body">
                  <div class="name">${esc(m.nombre)}</div>
                  <div class="role">${esc([m.puesto_actual, m.org].filter(Boolean).join(' · ') || '')}</div>
                </div>
                <span class="score low">${Math.round(m.similitud * 100)}%</span>
              </div>`,
              )
              .join('')}</details>`
          : '';

        resultBox.innerHTML = `
          <img class="recog-photo" src="${dataUrl}" alt="Foto analizada">
          <div class="match-card" data-open="${best.id}">
            ${fotoBest}
            <div class="match-badge">✓ Coincidencia encontrada</div>
            <div class="match-name">${esc(best.nombre)}</div>
            ${puestoBest ? `<div class="match-role">${esc(puestoBest)}</div>` : ''}
            <div class="match-score">${pct}% de similitud · distancia ${best.distancia.toFixed(2)}</div>
            <div class="match-hint">Toca para ver la ficha</div>
          </div>
          ${othersHtml}`;
        $('#faceStatus').textContent = `Coincidencia con ${best.nombre} (${pct}% de similitud).`;
      } else {
        const rows = candidates
          .slice(0, 3)
          .map(
            (m) => `
          <div class="match" data-id="${m.id}">
            ${avatar(m)}
            <div class="card-body">
              <div class="name">${esc(m.nombre)}</div>
              <div class="role">${esc([m.puesto_actual, m.org].filter(Boolean).join(' · ') || '')}</div>
            </div>
            <span class="score low">${Math.round(m.similitud * 100)}%</span>
          </div>`,
          )
          .join('');
        resultBox.innerHTML = `
          <img class="recog-photo" src="${dataUrl}" alt="Foto analizada">
          <p class="verdict">No hay una coincidencia clara en el directorio. Los rostros más parecidos:</p>
          <div class="list">${rows || '<p class="empty small">No hay fichas con rostro registrado.</p>'}</div>`;
        $('#faceStatus').textContent = 'Sin coincidencia clara. Puedes crear una ficha nueva desde Escanear.';
      }
    } catch (err) {
      console.error(err);
      resultBox.innerHTML = `<p class="verdict">${esc(err.message || 'No se pudo analizar la imagen')}</p>`;
      $('#faceStatus').textContent = 'Error al analizar la imagen.';
    } finally {
      state.identifyBusy = false;
    }
  }

  async function runIdentifyFile(file) {
    if (!file) return;
    await runIdentifySource(file);
  }

  $('#camInput').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    runIdentifyFile(file);
  });
  $('#identFile').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    runIdentifyFile(file);
  });
  $('#identDemoBtn').addEventListener('click', () => runIdentifySource('demo/consulta-ejemplo.jpg'));

  $('#recogResult').addEventListener('click', (e) => {
    const card = e.target.closest('[data-open]');
    if (card) {
      location.hash = `#/p/${card.dataset.open}`;
      return;
    }
    const match = e.target.closest('.match');
    if (match && match.dataset.id) location.hash = `#/p/${match.dataset.id}`;
  });

  // ---------- modal de imagen con zoom ----------

  let imgScale = 1;
  let imgX = 0;
  let imgY = 0;
  const imgPointers = new Map();
  let imgPinchStart = 0;
  let imgPinchScale = 1;
  let imgPanStart = null;

  function imgApply() {
    $('#imageModalImg').style.transform = `translate(${imgX}px, ${imgY}px) scale(${imgScale})`;
  }

  function imgSetScale(next) {
    imgScale = Math.max(1, Math.min(5, next));
    if (imgScale === 1) {
      imgX = 0;
      imgY = 0;
    }
    imgApply();
  }

  function imgReset() {
    imgScale = 1;
    imgX = 0;
    imgY = 0;
    imgApply();
  }

  function openImageModal(src) {
    $('#imageModalImg').src = src;
    imgReset();
    $('#imageModal').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function closeImageModal() {
    $('#imageModal').classList.add('hidden');
    $('#imageModalImg').removeAttribute('src');
    imgReset();
    if ($('#sheet').classList.contains('hidden')) document.body.style.overflow = '';
  }

  const imgStage = $('#imageModalStage');
  imgStage.addEventListener('pointerdown', (e) => {
    if ($('#imageModal').classList.contains('hidden')) return;
    try {
      imgStage.setPointerCapture(e.pointerId);
    } catch {
      // ignorar
    }
    imgPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (imgPointers.size === 2) {
      const [a, b] = [...imgPointers.values()];
      imgPinchStart = Math.hypot(a.x - b.x, a.y - b.y);
      imgPinchScale = imgScale;
      imgPanStart = null;
    } else if (imgPointers.size === 1) {
      imgPanStart = { x: e.clientX, y: e.clientY, ix: imgX, iy: imgY };
    }
  });
  imgStage.addEventListener('pointermove', (e) => {
    if (!imgPointers.has(e.pointerId)) return;
    imgPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (imgPointers.size === 2) {
      const [a, b] = [...imgPointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (imgPinchStart > 0) imgSetScale(imgPinchScale * (dist / imgPinchStart));
    } else if (imgPointers.size === 1 && imgPanStart && imgScale > 1) {
      imgX = imgPanStart.ix + (e.clientX - imgPanStart.x);
      imgY = imgPanStart.iy + (e.clientY - imgPanStart.y);
      imgApply();
    }
  });
  const imgPointerEnd = (e) => {
    imgPointers.delete(e.pointerId);
    if (imgPointers.size < 2) imgPinchStart = 0;
    if (imgPointers.size === 1) {
      const [a] = [...imgPointers.values()];
      imgPanStart = { x: a.x, y: a.y, ix: imgX, iy: imgY };
    } else if (imgPointers.size === 0) {
      imgPanStart = null;
    }
  };
  imgStage.addEventListener('pointerup', imgPointerEnd);
  imgStage.addEventListener('pointercancel', imgPointerEnd);
  imgStage.addEventListener('dblclick', () => {
    if ($('#imageModal').classList.contains('hidden')) return;
    if (imgScale > 1) imgReset();
    else imgSetScale(2.5);
  });
  imgStage.addEventListener(
    'wheel',
    (e) => {
      if ($('#imageModal').classList.contains('hidden')) return;
      e.preventDefault();
      imgSetScale(imgScale + (e.deltaY < 0 ? 0.25 : -0.25));
    },
    { passive: false },
  );
  $('#imageModalClose').onclick = closeImageModal;
  $('#imageZoomIn').onclick = () => imgSetScale(imgScale + 0.5);
  $('#imageZoomOut').onclick = () => imgSetScale(imgScale - 0.5);
  $('#imageZoomReset').onclick = () => imgReset();

  // ---------- cierre de hojas y teclado ----------

  $('#sheet').addEventListener('click', (e) => {
    if (e.target === $('#sheet')) closeSheet();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('#imageModal').classList.contains('hidden')) {
      closeImageModal();
      return;
    }
    if (!$('#sheet').classList.contains('hidden')) closeSheet();
  });

  $('#addPersonBtn').onclick = openAddPerson;
  $('#settingsBtn').onclick = openSettings;

  // ---------- arranque ----------

  $$('#viewToggle [data-view]').forEach((b) =>
    b.classList.toggle('active', b.dataset.view === state.viewMode),
  );
  applyGeneroSetting();
  applySectionSettings();
  loadStats();
  navigate();
  updateFaceStatus();

  // Precargar el motor de reconocimiento en segundo plano.
  ensureFaceEngine()
    .then(() => {
      updateFaceStatus();
      window.__DIRECTORIO_READY__ = true;
    })
    .catch((err) => {
      console.warn('Motor de reconocimiento facial no disponible:', err);
      showFaceError(err);
      window.__DIRECTORIO_READY__ = false;
    });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }
})();
