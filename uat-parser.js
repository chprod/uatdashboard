/* Lectura y cálculo del dashboard UAT. Todo se procesa localmente en el navegador. */
(function () {
  'use strict';
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[_\n\r\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  const isEmpty = v => v == null || (typeof v === 'string' && v.trim() === '');
  const toNum = v => {
    if (v == null) return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    if (typeof v === 'boolean' || v instanceof Date) return null;
    const s = String(v).trim().replace(/\s/g, '').replace(/,/g, '');
    if (!/^-?\d+(\.\d+)?%?$/.test(s)) return null;
    return parseFloat(s);
  };
  const pct = (n, d) => (d > 0 && n != null ? (n / d) * 100 : null);
  const fmtN = n => (n == null ? '—' : new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(n));
  const fmtP = p => (p == null || !isFinite(p) ? '—' : p.toLocaleString('es-MX', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %');
  const fmtDT = iso => { if (!iso) return '—'; const d = new Date(iso); return isNaN(d) ? '—' : d.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }); };
  const fmtD = iso => { const d = new Date(iso); return isNaN(d) ? '—' : d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short' }); };
  const q = s => '“' + s + '”';

  const HIST_RE = /historia|user ?stor|^hu\b|\bhus?\b/;
  const TOTAL_RE = /^(total|totales|gran total|total general|suma|sumatoria|subtotal)\b/;
  const SHORT_RE = /^(s ?[1-4]|sev ?[1-4]|severidad ?[1-4]|total|cantidad|casos|num|no\.?|#|%|critica|criticas|alta|altas|media|medias|baja|bajas)$/;
  const SEV = [
    { code: 'S1', key: 's1', name: 'Crítica', color: '#B42318' },
    { code: 'S2', key: 's2', name: 'Alta', color: '#D4570F' },
    { code: 'S3', key: 's3', name: 'Media', color: '#B98900' },
    { code: 'S4', key: 's4', name: 'Baja', color: '#6B7A90' }
  ];

  const REG_SPECS = [
    { key: 'historia', name: 'Historia de usuario', inc: HIST_RE },
    { key: 's1', name: 'Fallados S1', inc: /\bs ?1\b|sev(eridad)? ?1\b|\bcritic/ },
    { key: 's2', name: 'Fallados S2', inc: /\bs ?2\b|sev(eridad)? ?2\b|\balta/ },
    { key: 's3', name: 'Fallados S3', inc: /\bs ?3\b|sev(eridad)? ?3\b|\bmedia/ },
    { key: 's4', name: 'Fallados S4', inc: /\bs ?4\b|sev(eridad)? ?4\b|\bbaja/ },
    { key: 'pv', name: 'Pendientes por validar', inc: /(pendiente|pend)s?\b.*valid|por validar|sin validar/ },
    { key: 'pe', name: 'Pendientes por ejecutar', inc: /(pendiente|pend)s?\b.*ejecut|por ejecutar|sin ejecutar|no ejecutad/ },
    { key: 'aprob', name: 'Aprobación / visto bueno', inc: /visto bueno|\bvo\.? ?bo\b|aprobacion|liberacion|sign ?off|autorizacion/ },
    { key: 'dis', name: 'Casos diseñados', inc: /disenad|planead|programad|casos totales|total (de )?casos|^casos$/, exc: /%|porcentaje/ },
    { key: 'eje', name: 'Casos ejecutados', inc: /ejecutad/, exc: /pendiente|por ejecutar|sin ejecutar|no ejecutad|%|porcentaje|avance/ },
    { key: 'exi', name: 'Casos exitosos', inc: /exitos|pasad|\bpass|\bok\b|aprobad|satisfactori/, exc: /%|tasa|porcentaje/ },
    { key: 'fal', name: 'Total fallados', inc: /fallad|fallid|\bfail|rechazad/, exc: /\bs ?[1-4]\b|sev(eridad)? ?[1-4]|corregid|%|tasa|porcentaje|critic|\balta|\bmedia|\bbaja/, prefer: /total/ },
    { key: 'valid', name: 'Validación', inc: /validacion|validado|^estatus|^estado/, exc: /pendiente|por validar|sin validar/ }
  ];
  const DEF_SPECS = [
    { key: 'historia', name: 'Historia de usuario', inc: HIST_RE },
    { key: 'fechaCorr', name: 'Fecha de corrección', inc: /fecha.*(correc|cierre|solucion|resol)/ },
    { key: 'fecha', name: 'Fecha', inc: /fecha|\bdate\b/ },
    { key: 's1', name: 'S1', inc: /^s ?1$|\bs ?1\b/ },
    { key: 's2', name: 'S2', inc: /^s ?2$|\bs ?2\b/ },
    { key: 's3', name: 'S3', inc: /^s ?3$|\bs ?3\b/ },
    { key: 's4', name: 'S4', inc: /^s ?4$|\bs ?4\b/ },
    { key: 'sev', name: 'Severidad', inc: /severidad|^sev\b|criticidad|prioridad|impacto/ },
    { key: 'estado', name: 'Estado', inc: /estado|estatus|status|situacion/ },
    { key: 'corr', name: 'Corregido', inc: /corregid|resuelt|solucionad|cerrad/, exc: /fecha/ },
    { key: 'abiN', name: 'Abiertos', inc: /abiert|sin corregir|por corregir/, exc: /fecha/ },
    { key: 'falN', name: 'Fallados', inc: /fallad|fallid|detectad/, exc: /fecha|corregid/ },
    { key: 'id', name: 'ID', inc: /^(id|folio|no|num|numero|#|clave|ticket|bug)\b|\bid\b/ },
    { key: 'desc', name: 'Descripción', inc: /descripcion|detalle|titulo|resumen|hallazgo|observacion|comentario|defecto|falla\b|caso/ }
  ];

  function findSheet(wb, keys) {
    const ns = keys.map(norm);
    return wb.SheetNames.find(n => ns.includes(norm(n))) || wb.SheetNames.find(n => ns.some(k => norm(n).includes(k))) || null;
  }
  const getRows = ws => (ws && ws['!ref'] ? XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true, blankrows: true }) : []);
  const rangeStart = ws => { try { return XLSX.utils.decode_range(ws['!ref']).s; } catch (e) { return { r: 0, c: 0 }; } };
  function fillMerges(ws, rows, from, to) {
    const s = rangeStart(ws);
    (ws['!merges'] || []).forEach(m => {
      const sr = m.s.r - s.r, sc = m.s.c - s.c, er = m.e.r - s.r, ec = m.e.c - s.c;
      if (er < from || sr > to) return;
      const v = (rows[sr] || [])[sc];
      if (isEmpty(v)) return;
      for (let r = Math.max(sr, from); r <= Math.min(er, to); r++) {
        rows[r] = rows[r] || [];
        for (let c = sc; c <= ec; c++) if (isEmpty(rows[r][c])) rows[r][c] = v;
      }
    });
  }
  const strCount = r => (r || []).filter(c => typeof c === 'string' && c.trim()).length;
  const hasNumbers = r => (r || []).some(c => typeof c === 'number' || c instanceof Date);
  function findHeaderRow(rows, test, max) {
    for (let i = 0; i < Math.min(rows.length, max || 40); i++) if (test(rows[i] || [])) return i;
    return -1;
  }
  function buildLabels(rows, h) {
    const top = rows[h] || [], sub = rows[h + 1] || [], above = h > 0 ? rows[h - 1] || [] : [];
    const subIs = strCount(sub) >= 2 && !hasNumbers(sub);
    const n = Math.max(top.length, subIs ? sub.length : 0);
    const labels = [], raw = [];
    for (let c = 0; c < n; c++) {
      const parts = [], t = norm(top[c]);
      if (t && SHORT_RE.test(t) && typeof above[c] === 'string' && above[c].trim()) parts.push(above[c]);
      if (!isEmpty(top[c])) parts.push(top[c]);
      if (subIs && !isEmpty(sub[c])) parts.push(sub[c]);
      const uniq = [];
      parts.forEach(p => { const np = norm(p); if (np && !uniq.some(u => norm(u) === np)) uniq.push(String(p).trim()); });
      raw.push(uniq.join(' · '));
      labels.push(norm(uniq.join(' ')));
    }
    return { labels, raw, start: h + (subIs ? 2 : 1) };
  }
  function assign(labels, specs) {
    const used = new Set(), out = {};
    specs.forEach(sp => {
      const c = [];
      labels.forEach((l, i) => { if (!used.has(i) && l && sp.inc.test(l) && !(sp.exc && sp.exc.test(l))) c.push(i); });
      if (!c.length) return;
      let idx = c[0];
      if (sp.prefer) { const p = c.find(i => sp.prefer.test(labels[i])); if (p != null) idx = p; }
      used.add(idx); out[sp.key] = idx;
    });
    return out;
  }
  function sevOf(v) {
    const s = norm(v);
    if (!s) return null;
    const m = s.match(/(?:^|[^a-z0-9])s ?([1-4])\b/) || s.match(/^([1-4])\b/) || s.match(/sev(?:eridad)? ?([1-4])/);
    if (m) return 'S' + m[1];
    if (/critic|bloque|urgent/.test(s)) return 'S1';
    if (/\balta|\bhigh|mayor/.test(s)) return 'S2';
    if (/media|medium|moderad/.test(s)) return 'S3';
    if (/baja|\blow|menor|cosmet/.test(s)) return 'S4';
    return null;
  }
  function statusOf(estado, corr, fechaCorr) {
    const e = norm(estado);
    if (e) {
      if (/no corregid|sin corregir|por corregir|reabiert|no resuelt|sin resolver/.test(e)) return 'abierto';
      if (/corregid|cerrad|resuelt|solucionad|fixed|closed|done|liberad|atendid|terminad|finalizad/.test(e)) return 'corregido';
      if (/abiert|pendient|proceso|curso|nuev|activ|open|revision|analisis|asignad|rechazad|bloquead/.test(e)) return 'abierto';
    }
    if (!isEmpty(corr)) {
      if (corr === true || corr instanceof Date) return 'corregido';
      if (corr === false) return 'abierto';
      const c = norm(corr);
      if (/^(si|yes|x|ok|true|corregido|corregida|1)$/.test(c)) return 'corregido';
      if (/^(no|false|0|pendiente)$/.test(c)) return 'abierto';
    }
    if (fechaCorr instanceof Date && !isNaN(fechaCorr)) return 'corregido';
    return null;
  }
  function toISO(v) {
    if (v instanceof Date && !isNaN(v)) return v.toISOString();
    if (typeof v === 'string') {
      const m = v.trim().match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
      if (m) { const d = new Date(+m[3], +m[2] - 1, +m[1]); if (!isNaN(d)) return d.toISOString(); }
    }
    return null;
  }
  const sameStory = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.startsWith(y + ' ') || y.startsWith(x + ' ')); };

  function parseRegistro(wb, errors, warnings) {
    const name = findSheet(wb, ['registro']);
    if (!name) { errors.push(`Falta la hoja ${q('Registro')}. Hojas encontradas: ${wb.SheetNames.map(q).join(', ') || 'ninguna'}.`); return null; }
    const ws = wb.Sheets[name], rows = getRows(ws), rs = rangeStart(ws);
    const h = findHeaderRow(rows, r => r.some(c => typeof c === 'string' && HIST_RE.test(norm(c))) && strCount(r) >= 3);
    if (h < 0) { errors.push(`En la hoja ${q(name)} no se encontró la fila de encabezados con la columna ${q('Historia de usuario')}.`); return null; }
    fillMerges(ws, rows, Math.max(0, h - 1), h + 1);
    const L = buildLabels(rows, h), col = assign(L.labels, REG_SPECS);
    const missing = ['historia', 'dis', 'eje', 'exi'].filter(k => col[k] == null);
    if (missing.length) {
      errors.push(`En ${q(name)} faltan columnas obligatorias: ${missing.map(k => REG_SPECS.find(s => s.key === k).name).join(', ')}.`);
      errors.push(`Encabezados encontrados en ${q(name)}: ${L.raw.filter(Boolean).map(q).join(', ') || 'ninguno'}.`);
      return null;
    }
    const has = { sevKeys: SEV.filter(s => col[s.key] != null).map(s => s.key), fal: col.fal != null, pv: col.pv != null, valid: col.valid != null, aprob: col.aprob != null };
    has.sev = has.sevKeys.length > 0;
    const val = (r, k) => (col[k] == null ? null : toNum(r[col[k]]));
    const stories = []; let totalRow = null;
    for (let i = L.start; i < rows.length; i++) {
      const r = rows[i] || [];
      if (r.every(isEmpty)) continue;
      const nm = r[col.historia], nn = norm(nm), excelRow = i + rs.r + 1;
      const rec = { dis: val(r, 'dis'), eje: val(r, 'eje'), exi: val(r, 'exi'), falCol: val(r, 'fal'), pv: val(r, 'pv'), s1: val(r, 's1'), s2: val(r, 's2'), s3: val(r, 's3'), s4: val(r, 's4') };
      if (TOTAL_RE.test(nn) || r.slice(0, col.historia + 1).some(c => TOTAL_RE.test(norm(c)))) { totalRow = Object.assign({ excelRow }, rec); continue; }
      if (isEmpty(nm)) continue;
      const s = {
        name: String(nm).trim(), excelRow,
        dis: rec.dis || 0, eje: rec.eje || 0, exi: rec.exi || 0,
        s1: rec.s1 || 0, s2: rec.s2 || 0, s3: rec.s3 || 0, s4: rec.s4 || 0,
        falCol: rec.falCol, pv: rec.pv || 0,
        valid: col.valid != null && !isEmpty(r[col.valid]) ? String(r[col.valid]).trim() : '',
        aprob: col.aprob != null && !isEmpty(r[col.aprob]) ? String(r[col.aprob]).trim() : '',
        issues: []
      };
      s.sevSum = s.s1 + s.s2 + s.s3 + s.s4;
      s.fal = has.fal ? (s.falCol || 0) : has.sev ? s.sevSum : null;
      s.pe = Math.max(0, s.dis - s.eje);
      stories.push(s);
    }
    if (!stories.length) { errors.push(`La hoja ${q(name)} no tiene filas de historias de usuario con datos.`); return null; }

    const W = (story, text) => { warnings.push({ kind: 'datos', story: story ? story.name : null, text }); if (story) story.issues.push(text); };
    stories.forEach(s => {
      ['dis', 'eje', 'exi', 'pv'].forEach(k => { if (s[k] < 0) W(s, `${q(s.name)} (fila ${s.excelRow}): valor negativo en ${REG_SPECS.find(x => x.key === k).name}.`); });
      if (s.eje > s.dis) W(s, `${q(s.name)} (fila ${s.excelRow}): ejecutados (${fmtN(s.eje)}) superan a diseñados (${fmtN(s.dis)}).`);
      if (s.fal != null && s.exi + s.fal !== s.eje) W(s, `${q(s.name)} (fila ${s.excelRow}): ejecutados (${fmtN(s.eje)}) no equivale a exitosos (${fmtN(s.exi)}) + fallados (${fmtN(s.fal)}).`);
      if (has.fal && has.sevKeys.length === 4 && (s.falCol || 0) !== s.sevSum) W(s, `${q(s.name)} (fila ${s.excelRow}): total fallados (${fmtN(s.falCol || 0)}) no coincide con S1–S4 (${fmtN(s.sevSum)}).`);
    });
    const seen = {};
    stories.forEach(s => { const k = norm(s.name); if (seen[k]) W(null, `La historia ${q(s.name)} aparece más de una vez en ${q(name)} (filas ${seen[k]} y ${s.excelRow}).`); else seen[k] = s.excelRow; });
    const miss = SEV.filter(s => col[s.key] == null).map(s => s.code);
    if (miss.length) W(null, `En ${q(name)} no se encontraron las columnas de severidad: ${miss.join(', ')}.`);
    if (!has.fal && !has.sev) W(null, `En ${q(name)} no se encontró una columna de casos fallados.`);
    if (!has.pv) W(null, `En ${q(name)} no se encontró la columna ${q('Pendientes por validar')}.`);
    if (!has.valid) warnings.push({ kind: 'info', text: `En ${q(name)} no se encontró la columna ${q('Validación')}.` });
    if (totalRow) {
      const sums = { dis: 0, eje: 0, exi: 0, pv: 0, s1: 0, s2: 0, s3: 0, s4: 0, falCol: 0 };
      stories.forEach(s => Object.keys(sums).forEach(k => { sums[k] += s[k] || 0; }));
      const lbl = { dis: 'Diseñados', eje: 'Ejecutados', exi: 'Exitosos', pv: 'Pendientes por validar', s1: 'S1', s2: 'S2', s3: 'S3', s4: 'S4', falCol: 'Total fallados' };
      const diffs = Object.keys(sums).filter(k => totalRow[k] != null && Math.abs(totalRow[k] - sums[k]) > 1e-6);
      if (diffs.length) W(null, `La fila de total del Excel (fila ${totalRow.excelRow}) no coincide con la suma de historias en: ${diffs.map(k => `${lbl[k]} (Excel ${fmtN(totalRow[k])} vs. suma ${fmtN(sums[k])})`).join('; ')}.`);
      else warnings.push({ kind: 'info', text: `La fila de total general (fila ${totalRow.excelRow}) se excluyó del cálculo y coincide con la suma de historias.` });
    }
    const cols = REG_SPECS.map(sp => ({ field: sp.name, header: col[sp.key] != null ? L.raw[col[sp.key]] : '' }));
    return { name, stories, has, cols, totalRowExcel: totalRow ? totalRow.excelRow : null };
  }

  function parseAvance(wb, stories, warnings) {
    const name = findSheet(wb, ['avance']);
    if (!name) { warnings.push({ kind: 'datos', text: `No se encontró la hoja ${q('Avance')}; no se pudieron contrastar los porcentajes por historia.` }); return { found: false }; }
    const ws = wb.Sheets[name], rows = getRows(ws);
    const h = findHeaderRow(rows, r => r.some(c => typeof c === 'string' && HIST_RE.test(norm(c))));
    if (h < 0) { warnings.push({ kind: 'datos', text: `En ${q(name)} no se encontró la columna de historia de usuario para contrastar porcentajes.` }); return { found: true, name, usable: false }; }
    fillMerges(ws, rows, Math.max(0, h - 1), h + 1);
    const L = buildLabels(rows, h), hc = L.labels.findIndex(l => HIST_RE.test(l)), pc = {};
    L.labels.forEach((l, i) => {
      if (i === hc || !l || !/avance|%|porcentaje|progreso/.test(l)) return;
      const t = /exit|pasad/.test(l) ? 'exito' : /fall/.test(l) ? 'falla' : 'avance';
      if (pc[t] == null) pc[t] = i;
    });
    if (pc.avance == null) { warnings.push({ kind: 'datos', text: `En ${q(name)} no se encontró una columna de porcentaje de avance.` }); return { found: true, name, usable: false }; }
    const recs = [];
    for (let i = L.start; i < rows.length; i++) {
      const r = rows[i] || [], nm = r[hc];
      if (isEmpty(nm) || TOTAL_RE.test(norm(nm))) continue;
      recs.push({ name: nm, av: r[pc.avance], ex: pc.exito != null ? r[pc.exito] : null });
    }
    const scaleOf = k => { const v = recs.map(x => x[k]).filter(x => typeof x === 'number'); return v.length && v.every(x => Math.abs(x) <= 1.0001) ? 100 : 1; };
    const sc = { av: scaleOf('av'), ex: scaleOf('ex') };
    const toP = (v, k) => { if (typeof v === 'number') return v * sc[k]; if (typeof v === 'string') { const n = toNum(v); if (n == null) return null; return v.trim().endsWith('%') ? n : n * sc[k]; } return null; };
    const notFound = [];
    stories.forEach(s => {
      const a = recs.find(x => norm(x.name) === norm(s.name));
      if (!a) { notFound.push(s.name); return; }
      s.avHoja = toP(a.av, 'av'); s.exHoja = toP(a.ex, 'ex');
      const c1 = pct(s.eje, s.dis), c2 = pct(s.exi, s.eje);
      if (s.avHoja != null && c1 != null && Math.abs(s.avHoja - c1) > 0.5) { s.avMismatch = true; const t = `${q(s.name)}: la hoja ${q(name)} indica ${fmtP(s.avHoja)} de avance; con Registro se calcula ${fmtP(c1)} (${fmtN(s.eje)}/${fmtN(s.dis)}).`; warnings.push({ kind: 'datos', story: s.name, text: t }); s.issues.push(t); }
      if (s.exHoja != null && c2 != null && Math.abs(s.exHoja - c2) > 0.5) { const t = `${q(s.name)}: la hoja ${q(name)} indica ${fmtP(s.exHoja)} de éxito; con Registro se calcula ${fmtP(c2)}.`; warnings.push({ kind: 'datos', story: s.name, text: t }); s.issues.push(t); }
    });
    if (notFound.length) warnings.push({ kind: 'info', text: `${notFound.length} historia(s) de Registro no aparecen en ${q(name)}: ${notFound.slice(0, 6).map(q).join(', ')}${notFound.length > 6 ? '…' : ''}.` });
    return { found: true, name, usable: true, cols: [L.raw[hc], L.raw[pc.avance], pc.exito != null ? L.raw[pc.exito] : null].filter(Boolean) };
  }

  function parseDefects(wb, warnings) {
    const name = findSheet(wb, ['fallados y corregidos', 'fallados', 'corregidos', 'defectos']);
    if (!name) { warnings.push({ kind: 'datos', text: `No se encontró la hoja ${q('Fallados y corregidos')}; no se puede identificar el estado de los defectos.` }); return { found: false }; }
    const ws = wb.Sheets[name], rows = getRows(ws), rs = rangeStart(ws);
    const KEY = /severidad|estado|estatus|status|defecto|bug|incidencia|hallazgo|historia|corregid|descripcion|fecha|^id\b|folio|fallad/;
    const h = findHeaderRow(rows, r => r.filter(c => typeof c === 'string' && KEY.test(norm(c))).length >= 2);
    if (h < 0) { warnings.push({ kind: 'datos', text: `En ${q(name)} no se identificaron encabezados (severidad, estado, historia…).` }); return { found: true, name, usable: false, cols: [] }; }
    fillMerges(ws, rows, Math.max(0, h - 1), h + 1);
    const L = buildLabels(rows, h), col = assign(L.labels, DEF_SPECS);
    const cols = DEF_SPECS.filter(s => col[s.key] != null).map(s => ({ field: s.name, header: L.raw[col[s.key]] }));
    const data = [];
    for (let i = L.start; i < rows.length; i++) {
      const r = rows[i] || [];
      if (r.every(isEmpty)) continue;
      if (r.slice(0, 3).some(c => TOTAL_RE.test(norm(c)))) continue;
      data.push({ r, excelRow: i + rs.r + 1 });
    }
    const numRatio = c => { const v = data.map(x => x.r[c]).filter(x => !isEmpty(x)); return v.length ? v.filter(x => typeof x === 'number').length / v.length : 0; };
    const g = (r, k) => (col[k] == null ? null : r[col[k]]);
    const isCount = col.falN != null && numRatio(col.falN) > 0.6 && col.sev == null && col.estado == null;
    if (isCount) {
      const hasCorr = col.corr != null && numRatio(col.corr) > 0.6, hasAbi = col.abiN != null && numRatio(col.abiN) > 0.6;
      const items = data.filter(x => !isEmpty(g(x.r, 'historia')) || toNum(g(x.r, 'falN')) != null).map(x => {
        const fal = toNum(g(x.r, 'falN')) || 0, corr = hasCorr ? toNum(g(x.r, 'corr')) || 0 : null, abi = hasAbi ? toNum(g(x.r, 'abiN')) || 0 : (corr != null ? Math.max(0, fal - corr) : null);
        return { historia: isEmpty(g(x.r, 'historia')) ? '' : String(g(x.r, 'historia')).trim(), fal, corr: corr != null ? corr : (abi != null ? Math.max(0, fal - abi) : null), abi, excelRow: x.excelRow };
      });
      const statusAvailable = hasCorr || hasAbi;
      if (!statusAvailable) warnings.push({ kind: 'info', text: `${q(name)} no incluye columnas para distinguir defectos corregidos de pendientes.` });
      return { found: true, name, usable: true, mode: 'count', items, cols, statusAvailable, sevKnown: false, hasHist: col.historia != null };
    }
    const items = data.map(x => {
      const r = x.r;
      const sevRaw = g(r, 'sev'), est = g(r, 'estado');
      const it = {
        excelRow: x.excelRow,
        id: isEmpty(g(r, 'id')) ? '' : String(g(r, 'id')).trim(),
        historia: isEmpty(g(r, 'historia')) ? '' : String(g(r, 'historia')).trim(),
        sev: col.sev != null ? sevOf(sevRaw) : null, sevRaw: isEmpty(sevRaw) ? '' : String(sevRaw).trim(),
        estado: statusOf(est, g(r, 'corr'), g(r, 'fechaCorr')),
        estadoRaw: !isEmpty(est) ? String(est).trim() : (!isEmpty(g(r, 'corr')) ? (g(r, 'corr') instanceof Date ? 'Corregido ' + fmtD(g(r, 'corr').toISOString()) : String(g(r, 'corr')).trim()) : ''),
        desc: isEmpty(g(r, 'desc')) ? '' : String(g(r, 'desc')).trim(),
        fecha: toISO(g(r, 'fecha'))
      };
      return it;
    }).filter(it => it.id || it.desc || it.sevRaw || it.estadoRaw || it.historia);
    const statusCols = col.estado != null || col.corr != null || col.fechaCorr != null;
    const statusAvailable = statusCols && items.some(i => i.estado);
    if (!statusAvailable) warnings.push({ kind: 'info', text: `${q(name)} no indica el estado de corrección de los defectos; no se muestra el resumen de corregidos y pendientes.` });
    const unk = items.filter(i => !i.estado).length;
    if (statusAvailable && unk) warnings.push({ kind: 'info', text: `${unk} defecto(s) de ${q(name)} no tienen un estado reconocible; se consideran sin corrección confirmada.` });
    const noSev = col.sev != null ? items.filter(i => !i.sev).length : 0;
    if (noSev) warnings.push({ kind: 'info', text: `${noSev} defecto(s) de ${q(name)} tienen una severidad no reconocida o vacía.` });
    const dates = new Set(items.map(i => i.fecha && i.fecha.slice(0, 10)).filter(Boolean));
    return { found: true, name, usable: true, mode: 'list', items, cols, statusAvailable, sevKnown: col.sev != null, hasHist: col.historia != null, hasId: col.id != null, hasDesc: col.desc != null, hasDate: dates.size >= 2, dateCol: col.fecha != null ? L.raw[col.fecha] : '' };
  }

  function parse(wb, fileName) {
    const errors = [], warnings = [];
    if (!wb || !wb.SheetNames || !wb.SheetNames.length) return { errors: ['El archivo no contiene hojas legibles.'] };
    const reg = parseRegistro(wb, errors, warnings);
    if (!reg) return { errors };
    const avance = parseAvance(wb, reg.stories, warnings);
    const defects = parseDefects(wb, warnings);
    const graf = findSheet(wb, ['graficas', 'grafica', 'graficos']);
    if (graf) warnings.push({ kind: 'info', text: `Hoja ${q(graf)} detectada solo como referencia visual; las cifras se calculan desde las hojas de datos.` });
    if (defects.found && defects.usable) {
      const regFal = reg.stories.reduce((a, s) => a + (s.fal || 0), 0);
      const defTot = defects.mode === 'count' ? defects.items.reduce((a, i) => a + i.fal, 0) : defects.items.length;
      if (defTot !== regFal) warnings.push({ kind: 'info', text: `${q(defects.name)} registra ${fmtN(defTot)} defecto(s); ${q(reg.name)} reporta ${fmtN(regFal)} caso(s) fallado(s).` });
    }
    return {
      errors: [],
      data: {
        version: 1, fileName, sheetNames: wb.SheetNames.slice(),
        sheets: { registro: reg.name, avance: avance.found ? avance.name : null, fallados: defects.found ? defects.name : null, graficas: graf },
        stories: reg.stories, has: reg.has, regCols: reg.cols, totalRowExcel: reg.totalRowExcel,
        avance, defects, warnings
      }
    };
  }

  /* ---------- Vista ---------- */
  function totals(list) {
    const t = { dis: 0, eje: 0, exi: 0, fal: 0, s1: 0, s2: 0, s3: 0, s4: 0, pv: 0, pe: 0, falKnown: false };
    list.forEach(s => { ['dis', 'eje', 'exi', 's1', 's2', 's3', 's4', 'pv', 'pe'].forEach(k => { t[k] += s[k] || 0; }); if (s.fal != null) { t.fal += s.fal; t.falKnown = true; } });
    t.sevSum = t.s1 + t.s2 + t.s3 + t.s4;
    return t;
  }
  function defInfo(D, histName) {
    if (!D || !D.found || !D.usable) return { available: false };
    let items = D.items;
    if (histName && D.hasHist) items = items.filter(i => sameStory(i.historia, histName));
    if (D.mode === 'count') {
      const total = items.reduce((a, i) => a + i.fal, 0);
      if (!D.statusAvailable) return { available: false, total };
      return { available: true, total, open: items.reduce((a, i) => a + (i.abi || 0), 0), corrected: items.reduce((a, i) => a + (i.corr || 0), 0), unknown: 0, crit: null, items };
    }
    const out = { total: items.length, items };
    if (!D.statusAvailable) return Object.assign(out, { available: false });
    out.available = true;
    out.open = items.filter(i => i.estado === 'abierto').length;
    out.corrected = items.filter(i => i.estado === 'corregido').length;
    out.unknown = items.filter(i => !i.estado).length;
    out.crit = D.sevKnown ? items.filter(i => (i.sev === 'S1' || i.sev === 'S2') && i.estado !== 'corregido') : null;
    return out;
  }
  const storyState = (s, k) => k === 'pe' ? s.pe > 0 : k === 'pv' ? s.pv > 0 : k === 'fal' ? (s.fal || 0) > 0 : k === 'ok' ? s.pe === 0 && s.pv === 0 && !((s.fal || 0) > 0) : k === 'inc' ? s.issues.length > 0 : true;

  const STATUS = {
    revisar: { label: 'Revisar datos', glyph: '?', fg: '#6B4600', bg: '#FFF4DB', border: '#E3B95C' },
    riesgo: { label: 'En riesgo', glyph: '!', fg: '#9A1B12', bg: '#FDECEA', border: '#EBA59E' },
    curso: { label: 'En curso', glyph: '›', fg: '#163A6B', bg: '#E8EEF8', border: '#A9BBD8' },
    completo: { label: 'Completo', glyph: '✓', fg: '#155C34', bg: '#E6F4EC', border: '#9FD0B2' }
  };

  function view(d, f, o) {
    f = f || {}; o = o || {};
    const has = d.has, D = d.defects || { found: false }, all = d.stories;
    const G = totals(all), gD = defInfo(D, null);
    const datosW = d.warnings.filter(w => w.kind === 'datos');
    let risk = false, riskText = '';
    if (D.mode === 'list' && gD.available && gD.crit) {
      risk = gD.crit.length > 0;
      riskText = `${fmtN(gD.crit.length)} falla(s) S1/S2 sin corrección confirmada en ${q(D.name)}`;
    } else if (G.s1 + G.s2 > 0 && !(gD.available && gD.open + gD.unknown === 0)) {
      risk = true;
      riskText = `${fmtN(G.s1 + G.s2)} falla(s) S1/S2 registradas; el archivo no permite confirmar su corrección`;
    }
    const fallasOk = (G.falKnown && G.fal === 0 && G.sevSum === 0) || (gD.available && gD.open + gD.unknown === 0);
    const reasons = [];
    if (datosW.length) reasons.push(`${fmtN(datosW.length)} validación(es) del archivo requieren revisión`);
    if (risk) reasons.push(riskText);
    if (G.pe > 0) reasons.push(`${fmtN(G.pe)} caso(s) pendientes por ejecutar`);
    if (has.pv && G.pv > 0) reasons.push(`${fmtN(G.pv)} caso(s) pendientes por validar`);
    if (!fallasOk && !risk) reasons.push(gD.available ? `${fmtN(gD.open + gD.unknown)} falla(s) sin corrección confirmada` : 'El archivo no indica si las fallas registradas están corregidas');
    let code = datosW.length ? 'revisar' : risk ? 'riesgo' : (G.pe > 0 || G.pv > 0 || !fallasOk) ? 'curso' : 'completo';
    if (code === 'completo') reasons.push('Todos los casos están ejecutados, sin pendientes por validar ni fallas abiertas');
    const listo = code === 'completo' && has.aprob && all.every(s => /^(si|aprobad|ok|liberad|visto bueno|autorizad|x|true)/.test(norm(s.aprob)));
    const status = Object.assign({ code, reasons: reasons.map(t => ({ t })), listo }, STATUS[code]);

    // filtros
    const sevSel = f.sev || [];
    let list = all.filter(s => !f.hist || norm(s.name) === norm(f.hist));
    if (sevSel.length) list = list.filter(s => sevSel.some(c => (s[c.toLowerCase()] || 0) > 0));
    if (f.story) list = list.filter(s => storyState(s, f.story));
    const F = totals(list), fD = defInfo(D, f.hist || null);
    const filtered = !!(f.hist || sevSel.length || f.story || f.def);

    const avP = pct(F.eje, F.dis);
    const kpi = {
      ejeTxt: fmtN(F.eje), disTxt: fmtN(F.dis), avTxt: fmtP(avP), avW: Math.min(100, avP || 0) + '%',
      exiTxt: fmtN(F.exi), exiRate: fmtP(pct(F.exi, F.eje)),
      falTxt: F.falKnown ? fmtN(F.fal) : '—', falRate: F.falKnown ? fmtP(pct(F.fal, F.eje)) : '—',
      peTxt: fmtN(F.pe), pvTxt: has.pv ? fmtN(F.pv) : '—', pvSub: has.pv ? 'Ejecutados que esperan validación' : 'Columna no encontrada en el archivo',
      s1Txt: has.sevKeys.includes('s1') ? fmtN(F.s1) : '—', s2Txt: has.sevKeys.includes('s2') ? fmtN(F.s2) : '—'
    };
    if (!D.found) { kpi.openTxt = '—'; kpi.openSub = `Sin hoja ${q('Fallados y corregidos')}`; }
    else if (!fD.available) { kpi.openTxt = '—'; kpi.openSub = 'El archivo no indica el estado de corrección'; }
    else { kpi.openTxt = fmtN(fD.open); kpi.openSub = `${fmtN(fD.corrected)} corregida(s)` + (fD.unknown ? ` · ${fmtN(fD.unknown)} sin estado` : '') + (f.hist && !D.hasHist ? ' · sin filtro por historia' : ''); }
    kpi.critSub = fD.available && fD.crit ? `Sin corrección confirmada: S1 ${fmtN(fD.crit.filter(i => i.sev === 'S1').length)} · S2 ${fmtN(fD.crit.filter(i => i.sev === 'S2').length)}` : 'Registradas en Registro';

    // barras
    const maxDis = Math.max(1, ...list.map(s => Math.max(s.dis, s.eje)));
    const abs = o.barMode === 'absolute';
    const bars = list.map(s => {
      const base = Math.max(s.dis, s.eje, 1), fal = Math.max(0, Math.min(s.fal || 0, s.eje));
      const w = n => (n / base * 100).toFixed(2) + '%';
      return {
        name: s.name, track: abs ? (base / maxDis * 100).toFixed(2) + '%' : '100%',
        wExi: w(Math.min(s.exi, s.eje)), wFal: w(fal), wOther: w(Math.max(0, s.eje - Math.min(s.exi, s.eje) - fal)), wPe: w(s.pe),
        summary: `${fmtN(s.eje)} / ${fmtN(s.dis)} · ${fmtP(pct(s.eje, s.dis))}`,
        detail: `Diseñados ${fmtN(s.dis)} · Ejecutados ${fmtN(s.eje)} · Exitosos ${fmtN(s.exi)} · Fallados ${s.fal == null ? '—' : fmtN(s.fal)} · Pend. ejecutar ${fmtN(s.pe)}`,
        flag: s.issues.length > 0, noDis: s.dis === 0
      };
    });

    // severidad
    const sevTot = F.sevSum;
    const sev = SEV.map(x => ({ code: x.code, name: x.name, color: x.color, n: fmtN(F[x.key]), p: fmtP(pct(F[x.key], sevTot)), w: (sevTot ? F[x.key] / sevTot * 100 : 0).toFixed(2) + '%', avail: has.sevKeys.includes(x.key), na: !has.sevKeys.includes(x.key) }));

    // alertas (globales)
    const alerts = [];
    const A = (lvl, title, detail) => alerts.push(Object.assign({ title, detail }, lvl));
    const L1 = { tag: 'S1', level: 'Crítica', fg: '#FFFFFF', bg: '#B42318', row: '#FDECEA' };
    const L2 = { tag: 'S2', level: 'Alta', fg: '#FFFFFF', bg: '#B3460C', row: '#FDF0E7' };
    const LD = { tag: 'DATOS', level: 'Revisar datos', fg: '#4A3200', bg: '#F2C04D', row: '#FFF8E6' };
    const LP = { tag: 'PEND', level: 'Pendiente', fg: '#FFFFFF', bg: '#163A6B', row: '#F2F5F9' };
    const LV = { tag: 'VALID', level: 'Por validar', fg: '#163A6B', bg: '#D3DDEC', row: '#F2F5F9' };
    ['S1', 'S2'].forEach(code => {
      const lvl = code === 'S1' ? L1 : L2;
      if (D.mode === 'list' && gD.available && gD.crit) {
        gD.crit.filter(i => i.sev === code).forEach(i => A(lvl, `${i.id ? i.id + ' · ' : ''}${i.historia || 'Defecto sin historia asignada'}`, [i.desc, i.estado ? 'Estado: ' + i.estadoRaw : 'Sin estado de corrección indicado'].filter(Boolean).join(' — ')));
      } else if (risk) {
        all.filter(s => s[code.toLowerCase()] > 0).forEach(s => A(lvl, s.name, `${fmtN(s[code.toLowerCase()])} falla(s) ${code} registradas · corrección no confirmada en el archivo`));
      }
    });
    datosW.forEach(w => A(LD, w.story || 'Validación del archivo', w.text));
    all.filter(s => s.pe > 0).sort((a, b) => b.pe - a.pe).forEach(s => A(LP, s.name, `${fmtN(s.pe)} caso(s) pendientes por ejecutar · avance ${fmtP(pct(s.eje, s.dis))}`));
    if (has.pv) all.filter(s => s.pv > 0).sort((a, b) => b.pv - a.pv).forEach(s => A(LV, s.name, `${fmtN(s.pv)} caso(s) pendientes por validar`));
    const lim = o.allAlerts ? alerts.length : (o.alertLimit || 6);

    // tabla
    const cols = [{ l: 'Historia de usuario', a: 'left' }, { l: 'Diseñados' }, { l: 'Ejecutados' }, { l: 'Avance' }];
    const avOk = d.avance && d.avance.usable;
    if (avOk) cols.push({ l: 'Avance (hoja Avance)' });
    cols.push({ l: 'Exitosos' }, { l: 'Tasa de éxito' });
    if (has.fal || has.sev) cols.push({ l: 'Fallados' });
    cols.push({ l: 'Pend. por ejecutar' });
    if (has.pv) cols.push({ l: 'Pend. por validar' });
    if (has.sev) cols.push({ l: 'Severidad', a: 'left' });
    if (has.valid) cols.push({ l: 'Validación', a: 'left' });
    if (has.aprob) cols.push({ l: 'Aprobación', a: 'left' });
    const C = (t, x) => { const o = Object.assign({ t, a: 'right', c: '#0A1F44', w: '400', flag: false }, x || {}); o.ws = o.a === 'right' ? 'nowrap' : 'normal'; return o; };
    const sevTxt = s => has.sevKeys.map(k => `${k.toUpperCase()} ${fmtN(s[k])}`).join(' · ');
    const rowOf = (s, isTot) => {
      const r = [C(s.name, { a: 'left', w: '600', flag: !isTot && s.issues.length > 0 }), C(fmtN(s.dis)), C(fmtN(s.eje), { c: s.eje > s.dis ? '#9A1B12' : '#0A1F44', w: s.eje > s.dis ? '700' : '400' }), C(fmtP(pct(s.eje, s.dis)), { w: '600' })];
      if (avOk) r.push(C(isTot ? '' : fmtP(s.avHoja), { c: s.avMismatch ? '#9A1B12' : '#44546E', w: s.avMismatch ? '700' : '400' }));
      r.push(C(fmtN(s.exi)), C(fmtP(pct(s.exi, s.eje))));
      if (has.fal || has.sev) r.push(C(s.fal == null ? '—' : fmtN(s.fal), { c: (s.fal || 0) > 0 ? '#9A1B12' : '#0A1F44' }));
      r.push(C(fmtN(s.pe), { w: s.pe > 0 ? '600' : '400' }));
      if (has.pv) r.push(C(fmtN(s.pv), { w: s.pv > 0 ? '600' : '400' }));
      if (has.sev) r.push(C(sevTxt(s), { a: 'left', c: '#44546E' }));
      if (has.valid) r.push(C(isTot ? '' : (s.valid || '—'), { a: 'left' }));
      if (has.aprob) r.push(C(isTot ? '' : (s.aprob || '—'), { a: 'left' }));
      return { cells: r, bg: isTot ? '#E8EEF8' : '#FFFFFF' };
    };
    const rows = list.map(s => rowOf(s, false));
    const totRow = rowOf(Object.assign({ name: filtered ? 'Total (filtrado)' : 'Total calculado', issues: [] }, F, { fal: F.falKnown ? F.fal : null }), true);

    // defectos
    const def = { missing: !D.found, unusable: D.found && !D.usable, name: D.name || 'Fallados y corregidos', colsTxt: (D.cols || []).map(c => c.header).join(', ') || 'ninguna reconocida' };
    def.noStatus = D.found && D.usable && !D.statusAvailable;
    def.showSummary = !!fD.available;
    if (fD.available) {
      const tot = fD.open + fD.corrected + fD.unknown;
      def.tiles = [
        { l: 'Registrados', n: fmtN(tot), s: D.mode === 'count' ? 'Suma de fallados en la hoja' : 'Filas de defectos en la hoja' },
        { l: 'Corregidos', n: fmtN(fD.corrected), s: fmtP(pct(fD.corrected, tot)) + ' del total' },
        { l: 'Pendientes de corregir', n: fmtN(fD.open), s: fmtP(pct(fD.open, tot)) + ' del total' },
        { l: 'Sin estado indicado', n: fmtN(fD.unknown), s: fD.unknown ? 'No se asumen corregidos' : 'Todos tienen estado' }
      ];
      def.wCorr = (tot ? fD.corrected / tot * 100 : 0).toFixed(2) + '%';
      def.wOpen = (tot ? fD.open / tot * 100 : 0).toFixed(2) + '%';
      def.wUnk = (tot ? fD.unknown / tot * 100 : 0).toFixed(2) + '%';
    }
    def.bySevShow = D.mode === 'list' && D.sevKnown && fD.available;
    if (def.bySevShow) {
      const groups = SEV.map(x => ({ code: x.code, name: x.name, color: x.color, f: i => i.sev === x.code })).concat([{ code: '—', name: 'Sin severidad', color: '#C5CFDC', f: i => !i.sev }]);
      def.bySev = groups.map(g => { const it = fD.items.filter(g.f); return { code: g.code, name: g.name, color: g.color, tot: fmtN(it.length), corr: fmtN(it.filter(i => i.estado === 'corregido').length), open: fmtN(it.filter(i => i.estado === 'abierto').length), unk: fmtN(it.filter(i => !i.estado).length), zero: it.length === 0 }; }).filter(g => !(g.code === '—' && g.zero));
    }
    def.showList = D.found && D.usable && D.mode === 'list';
    if (def.showList) {
      let it = D.items;
      if (f.hist && D.hasHist) it = it.filter(i => sameStory(i.historia, f.hist));
      if (sevSel.length && D.sevKnown) it = it.filter(i => sevSel.includes(i.sev));
      if (f.def) it = it.filter(i => f.def === 'none' ? !i.estado : i.estado === f.def);
      const lc = [];
      if (D.hasId) lc.push('ID'); if (D.hasHist) lc.push('Historia'); if (D.sevKnown) lc.push('Severidad'); if (D.statusAvailable || it.some(i => i.estadoRaw)) lc.push('Estado'); if (D.hasDesc) lc.push('Descripción'); if (D.hasDate) lc.push('Fecha');
      def.listCols = lc.map(l => ({ l }));
      const EST = { abierto: ['Pendiente', '#9A1B12'], corregido: ['Corregido', '#155C34'] };
      def.list = it.map(i => {
        const cells = [];
        if (D.hasId) cells.push({ t: i.id || '—', c: '#0A1F44', w: '600' });
        if (D.hasHist) cells.push({ t: i.historia || '—', c: '#0A1F44', w: '400' });
        if (D.sevKnown) cells.push({ t: i.sev ? `${i.sev} · ${SEV.find(x => x.code === i.sev).name}` : (i.sevRaw || '—'), c: i.sev === 'S1' ? '#9A1B12' : i.sev === 'S2' ? '#A3400B' : '#0A1F44', w: i.sev === 'S1' || i.sev === 'S2' ? '700' : '400' });
        if (lc.includes('Estado')) { const e = EST[i.estado]; cells.push({ t: e ? `${e[0]}${i.estadoRaw && norm(i.estadoRaw) !== norm(e[0]) ? ' (' + i.estadoRaw + ')' : ''}` : (i.estadoRaw ? i.estadoRaw + ' (no reconocido)' : 'Sin estado'), c: e ? e[1] : '#6B4600', w: '600' }); }
        if (D.hasDesc) cells.push({ t: i.desc || '—', c: '#44546E', w: '400' });
        if (D.hasDate) cells.push({ t: i.fecha ? fmtD(i.fecha) : '—', c: '#44546E', w: '400' });
        return { cells };
      });
      def.listCount = `${fmtN(it.length)} de ${fmtN(D.items.length)} defecto(s)`;
      def.listEmpty = it.length === 0;
    }
    def.showCount = D.found && D.usable && D.mode === 'count';
    if (def.showCount) {
      const it = (f.hist && D.hasHist) ? D.items.filter(i => sameStory(i.historia, f.hist)) : D.items;
      def.countRows = it.map(i => ({ h: i.historia || '—', f: fmtN(i.fal), c: i.corr == null ? '—' : fmtN(i.corr), o: i.abi == null ? '—' : fmtN(i.abi) }));
    }
    def.showTrend = D.found && D.usable && D.mode === 'list' && D.hasDate;
    if (def.showTrend) {
      const by = {};
      D.items.forEach(i => { if (i.fecha) { const k = i.fecha.slice(0, 10); by[k] = (by[k] || 0) + 1; } });
      const keys = Object.keys(by).sort(), mx = Math.max(1, ...keys.map(k => by[k]));
      def.trend = keys.map(k => ({ n: fmtN(by[k]), h: (by[k] / mx * 100).toFixed(1) + '%', d: fmtD(k + 'T12:00:00') }));
      def.trendCol = D.dateCol;
    }

    const opts = [];
    const seen = new Set();
    all.forEach(s => { const k = norm(s.name); if (!seen.has(k)) { seen.add(k); opts.push({ value: s.name, label: s.name }); } });

    const sheetRow = (label, nm, role) => ({ label, found: !!nm, mark: nm ? '✓' : '✕', name: nm ? q(nm) : 'No encontrada', role, c: nm ? '#155C34' : '#9A1B12' });
    return {
      status, kpi, bars, sev, sevTotal: fmtN(sevTot), sevAvail: has.sev, sevNA: !has.sev,
      alerts: alerts.slice(0, lim), alertsCount: alerts.length, alertsMore: alerts.length > lim, alertsHidden: alerts.length - lim, alertsNone: alerts.length === 0, alertsAll: !!o.allAlerts && alerts.length > (o.alertLimit || 6),
      cols, rows, totRow, rowsEmpty: rows.length === 0, def,
      histOptions: opts, sevFilterAvail: has.sev || (D.mode === 'list' && D.sevKnown), defFilterAvail: D.mode === 'list' && D.statusAvailable,
      filtered, shownTxt: `Mostrando ${fmtN(list.length)} de ${fmtN(all.length)} historias`,
      fileName: d.fileName, loadedTxt: fmtDT(d.loadedAt), fileModTxt: d.fileModified ? fmtDT(d.fileModified) : '—',
      sheets: [sheetRow('Registro', d.sheets.registro, 'Fuente principal de resultados'), sheetRow('Avance', d.sheets.avance, 'Contraste de porcentajes por historia'), sheetRow('Fallados y corregidos', d.sheets.fallados, 'Estado y severidad de defectos'), sheetRow('Gráficas', d.sheets.graficas, 'Solo referencia visual')],
      regCols: d.regCols.map(c => ({ field: c.field, header: c.header || 'No encontrada', c: c.header ? '#0A1F44' : '#9A1B12' })),
      defCols: (D.cols || []).map(c => ({ field: c.field, header: c.header })), defColsAny: !!(D.cols && D.cols.length),
      warnDatos: datosW.map(w => ({ t: w.text })), warnInfo: d.warnings.filter(w => w.kind === 'info').map(w => ({ t: w.text })),
      warnDatosAny: datosW.length > 0, warnInfoAny: d.warnings.some(w => w.kind === 'info'), warnDatosN: fmtN(datosW.length),
      storiesN: fmtN(all.length)
    };
  }

  window.UATParser = { parse, view, fmtDT, norm };
})();
