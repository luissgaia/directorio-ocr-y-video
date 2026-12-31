// Extrae nombre, puesto y organización del texto devuelto por Tesseract (OCR).
// Funciona en el navegador (window.DirectorioOCR) y en Node (module.exports) para pruebas.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.DirectorioOCR = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  // Las etiquetas pueden venir solas ("NOMBRE") o con ruido del OCR delante ("A ORGANIZACION").
  const LABELS = [
    { key: 'nombre', re: /(?:^|[^a-záéíóúüñ])(nombre(?:\s+completo)?|nombres?)\s*[:\-–]?\s*/i },
    { key: 'puesto', re: /(?:^|[^a-záéíóúüñ])(puesto|cargo|rol|ocupaci[oó]n)\s*[:\-–]?\s*/i },
    { key: 'org', re: /(?:^|[^a-záéíóúüñ])(organizaci[oó]n|instituci[oó]n|institucion|empresa|dependencia|[aá]rea|departamento)\s*[:\-–]?\s*/i },
  ];

  const ROLE_HINT =
    /\b(coordinador|coordinadora|director|directora|docente|profesor|profesora|analista|investigador|investigadora|asesor|asesora|desarrollador|desarrolladora|gerente|jefe|jefa|responsable|secretari[oa]|t[eé]cnico|t[eé]cnica|tutor|tutora|orientador|orientadora|administrador|administradora)\b/i;

  const ORG_HINT =
    /\b(centro|instituto|universidad|fundaci[oó]n|observatorio|laboratorio|red|escuela|colegio|empresa|organizaci[oó]n|secretar[ií]a|dependencia|asociaci[oó]n|academia|consejo|comit[eé]|cl[uú]ster|cooperativa|consultor[ií]a)\b/i;

  function normalizeSpaces(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function stripAccents(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function cleanValue(value) {
    return normalizeSpaces(value)
      .replace(/^[\s\d|·•,;:!?>'"()[\]{}.\-–—]+/, '')
      .replace(/[\s|·•,;:\-–—]+$/, '')
      .trim();
  }

  function cleanRole(value) {
    let result = cleanValue(value);
    const match = result.match(ROLE_HINT);
    if (match && match.index !== undefined && match.index > 0) {
      result = cleanValue(result.slice(match.index));
    }
    return result;
  }

  function cleanOrg(value) {
    let result = cleanValue(value);
    const match = result.match(ORG_HINT);
    if (match && match.index !== undefined && match.index > 0) {
      result = cleanValue(result.slice(match.index));
    }
    return result;
  }

  function labelOf(line) {
    for (const label of LABELS) {
      const match = line.match(label.re);
      if (match) {
        const end = (match.index || 0) + match[0].length;
        return { key: label.key, rest: line.slice(end).trim() };
      }
    }
    return null;
  }

  function isHeaderLine(line) {
    const s = stripAccents(line).toLowerCase();
    if (!s) return true;
    if (/\b(credencial|constancia|ejemplo|directorio educativo|datos personales|identificacion|fotografia|firma)\b/.test(s)) {
      return true;
    }
    if (/^[-=_*\s]+$/.test(s)) return true;
    return false;
  }

  function isNoise(line) {
    const s = line.trim();
    if (!s) return true;
    if (!/[a-záéíóúüñ]/i.test(s)) return true;
    if (/^[\d\s\-/.:()]+$/.test(s)) return true;
    if (/^(https?:\/\/|www\.)/i.test(s) || /@/.test(s)) return true;
    return false;
  }

  function isLikelyName(line) {
    if (isNoise(line) || isHeaderLine(line) || labelOf(line)) return false;
    const cleaned = cleanValue(line);
    const words = cleaned.split(/\s+/).filter(Boolean);
    if (words.length < 2 || words.length > 5) return false;
    if (/\d/.test(cleaned)) return false;
    if (ORG_HINT.test(stripAccents(cleaned)) || ROLE_HINT.test(stripAccents(cleaned))) return false;
    const letterWords = words.filter((w) => /^[a-záéíóúüñ'’.-]+$/i.test(w));
    return letterWords.length === words.length;
  }

  function parse(raw) {
    const normalized = String(raw || '')
      .replace(/\r/g, '')
      .split('\n')
      .map((line) => normalizeSpaces(line))
      .filter(Boolean);

    const fields = { nombre: '', puesto: '', org: '' };
    const consumed = new Set();

    // 1) Campos con etiqueta explícita: "NOMBRE", "PUESTO:", "ORGANIZACION", etc.
    normalized.forEach((line, index) => {
      const info = labelOf(line);
      if (!info) return;
      consumed.add(index);
      if (fields[info.key]) return;

      const rest = cleanValue(info.rest);
      if (rest && !/^[\s\-–:]*$/.test(info.rest)) {
        fields[info.key] = rest;
        return;
      }

      // Valor en la siguiente línea útil que no sea otra etiqueta ni un encabezado.
      for (let j = index + 1; j < normalized.length; j++) {
        if (labelOf(normalized[j]) || isHeaderLine(normalized[j]) || isNoise(normalized[j])) continue;
        fields[info.key] = normalized[j];
        consumed.add(j);
        break;
      }
    });

    // 2) Si faltó algún campo, usar heurísticas sobre las líneas restantes.
    const remaining = normalized.filter(
      (line, index) => !consumed.has(index) && !isHeaderLine(line) && !labelOf(line),
    );

    if (!fields.nombre) {
      const candidate = remaining.find(isLikelyName);
      if (candidate) fields.nombre = cleanValue(candidate);
    }
    if (!fields.puesto) {
      const candidate = remaining.find(
        (line) => line !== fields.nombre && ROLE_HINT.test(stripAccents(line)),
      );
      if (candidate) fields.puesto = candidate;
    }
    if (!fields.org) {
      const candidate = remaining.find(
        (line) =>
          line !== fields.nombre &&
          line !== fields.puesto &&
          ORG_HINT.test(stripAccents(line)),
      );
      if (candidate) fields.org = candidate;
    }

    fields.nombre = cleanValue(fields.nombre);
    fields.puesto = cleanRole(fields.puesto);
    fields.org = cleanOrg(fields.org);

    return {
      texto: normalized.join('\n'),
      nombre: fields.nombre,
      puesto: fields.puesto,
      org: fields.org,
      lineas: normalized,
    };
  }

  return { parse, cleanValue, cleanRole, cleanOrg };
});
