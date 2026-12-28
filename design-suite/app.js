/* Civil Design Suite: inputs, units, saved work and results for each module. */
(function () {
  'use strict';

  const ce = window.calculationEngine;
  const ui = window.ui;
  const { $, esc, num, pct, mark } = ui;
  const STORE = 'civilSuite.v2';

  /* ---------- units ----------
     Everything is stored and calculated in metric. "k" converts metric to the display unit.
     Section sizes, cover and bar sizes stay in mm in both systems (IS 456 detailing). */
  const UNITS = {
    metric: {
      system: 'metric', length: 'm', force: 'kN', moment: 'kNm', deflection: 'mm',
      lineLoad: 'kN/m', areaLoad: 'kN/m²', momentPerWidth: 'kNm/m', forcePerWidth: 'kN/m',
      k: { length: 1, force: 1, moment: 1, deflection: 1, lineLoad: 1, areaLoad: 1, momentPerWidth: 1, forcePerWidth: 1 },
    },
    imperial: {
      system: 'imperial', length: 'ft', force: 'kips', moment: 'kip-ft', deflection: 'in',
      lineLoad: 'kips/ft', areaLoad: 'psf', momentPerWidth: 'kip-ft/ft', forcePerWidth: 'kips/ft',
      k: { length: 3.28084, force: 0.224809, moment: 0.737562, deflection: 0.0393701, lineLoad: 0.0685218, areaLoad: 20.8854, momentPerWidth: 0.224809, forcePerWidth: 0.0685218 },
    },
  };

  const GRADES_C = [['20', 'M20'], ['25', 'M25'], ['30', 'M30'], ['35', 'M35'], ['40', 'M40']];
  const GRADES_S = [['415', 'Fe415'], ['500', 'Fe500']];

  /* ---------- input definitions (metric defaults and limits) ---------- */
  const FIELDS = {
    beam: [
      { group: 'Geometry' },
      { key: 'type', label: 'Support', options: [['simply-supported', 'Simply supported'], ['cantilever', 'Cantilever'], ['fixed', 'Fixed both ends']], def: 'simply-supported' },
      { key: 'L', label: 'Span', q: 'length', def: 6, min: 0.5, max: 30, step: 0.1 },
      { key: 'b', label: 'Width', unit: 'mm', def: 230, min: 150, max: 1000, step: 5, pair: 1 },
      { key: 'D', label: 'Overall depth', unit: 'mm', def: 450, min: 150, max: 2000, step: 5, pair: 2 },
      { key: 'cover', label: 'Clear cover', unit: 'mm', def: 25, min: 20, max: 75, step: 5 },
      { group: 'Loads (service, per metre)' },
      { key: 'DL', label: 'Dead load', q: 'lineLoad', def: 10, min: 0, max: 500, step: 0.5, pair: 1 },
      { key: 'LL', label: 'Live load', q: 'lineLoad', def: 15, min: 0, max: 500, step: 0.5, pair: 2 },
      { key: 'selfWeight', label: 'Add self-weight of the beam', check: true, def: true },
      { group: 'Point load (optional, service)' },
      { key: 'P', label: 'Point load', q: 'force', def: 0, min: 0, max: 5000, step: 1, pair: 1 },
      { key: 'a', label: 'Distance from left end', q: 'length', def: 3, min: 0, max: 30, step: 0.1, pair: 2 },
      { group: 'Materials' },
      { key: 'fck', label: 'Concrete', options: GRADES_C, def: '25', pair: 1 },
      { key: 'fy', label: 'Steel', options: GRADES_S, def: '500', pair: 2 },
    ],
    column: [
      { group: 'Geometry' },
      { key: 'shape', label: 'Shape', options: [['rectangular', 'Rectangular'], ['square', 'Square'], ['circular', 'Circular']], def: 'rectangular' },
      { key: 'b', label: 'Width (or diameter)', unit: 'mm', def: 300, min: 200, max: 1500, step: 5, pair: 1 },
      { key: 'D', label: 'Depth', unit: 'mm', def: 450, min: 200, max: 1500, step: 5, pair: 2, only: (s) => s.shape === 'rectangular' },
      { key: 'height', label: 'Unsupported length', q: 'length', def: 3, min: 1, max: 15, step: 0.1, pair: 1 },
      { key: 'kEff', label: 'End condition', options: [['0.65', 'Fixed both ends (0.65)'], ['0.8', 'Fixed, pinned (0.80)'], ['1', 'Pinned both ends (1.0)'], ['1.2', 'Fixed, partly free (1.2)'], ['2', 'Fixed, free top (2.0)']], def: '1', pair: 2 },
      { key: 'cover', label: 'Clear cover', unit: 'mm', def: 40, min: 25, max: 75, step: 5 },
      { group: 'Factored loads' },
      { key: 'Pu', label: 'Axial load Pu', q: 'force', def: 1000, min: 10, max: 30000, step: 10 },
      { key: 'Mux', label: 'Moment Mux', q: 'moment', def: 50, min: 0, max: 5000, step: 1, pair: 1 },
      { key: 'Muy', label: 'Moment Muy', q: 'moment', def: 30, min: 0, max: 5000, step: 1, pair: 2 },
      { group: 'Materials' },
      { key: 'fck', label: 'Concrete', options: GRADES_C, def: '25', pair: 1 },
      { key: 'fy', label: 'Steel', options: GRADES_S, def: '500', pair: 2 },
    ],
    slab: [
      { group: 'Geometry' },
      { key: 'type', label: 'Slab type', options: [['one-way', 'One-way, simply supported'], ['two-way', 'Two-way, simply supported'], ['cantilever', 'Cantilever']], def: 'two-way' },
      { key: 'Lx', label: 'Short span (cantilever length)', q: 'length', def: 3.5, min: 0.5, max: 12, step: 0.1, pair: 1 },
      { key: 'Ly', label: 'Long span (width)', q: 'length', def: 4.5, min: 0.5, max: 20, step: 0.1, pair: 2 },
      { key: 't', label: 'Thickness', unit: 'mm', def: 150, min: 75, max: 400, step: 5, pair: 1 },
      { key: 'cover', label: 'Clear cover', unit: 'mm', def: 20, min: 15, max: 50, step: 5, pair: 2 },
      { group: 'Loads (service)' },
      { key: 'DL', label: 'Floor finish and other dead load', q: 'areaLoad', def: 1.5, min: 0, max: 50, step: 0.1 },
      { key: 'LL', label: 'Live load', q: 'areaLoad', def: 3, min: 0, max: 50, step: 0.1 },
      { group: 'Materials' },
      { key: 'fck', label: 'Concrete', options: GRADES_C, def: '25', pair: 1 },
      { key: 'fy', label: 'Steel', options: GRADES_S, def: '500', pair: 2 },
    ],
    footing: [
      { group: 'Column and load' },
      { key: 'colA', label: 'Column size along x', unit: 'mm', def: 300, min: 150, max: 2000, step: 5, pair: 1 },
      { key: 'colB', label: 'Column size along y', unit: 'mm', def: 450, min: 150, max: 2000, step: 5, pair: 2 },
      { key: 'P', label: 'Column load (service)', q: 'force', def: 1000, min: 10, max: 20000, step: 10 },
      { group: 'Soil and materials' },
      { key: 'sbc', label: 'Safe bearing capacity of soil', q: 'areaLoad', def: 200, min: 20, max: 2000, step: 5 },
      { key: 'cover', label: 'Clear cover', unit: 'mm', def: 50, min: 40, max: 100, step: 5 },
      { key: 'fck', label: 'Concrete', options: GRADES_C, def: '25', pair: 1 },
      { key: 'fy', label: 'Steel', options: GRADES_S, def: '500', pair: 2 },
    ],
  };
  const MODULES = ['beam', 'column', 'slab', 'footing'];

  const NUMERIC_SELECTS = ['fck', 'fy', 'kEff'];

  function defaults(module) {
    const o = {};
    FIELDS[module].forEach((f) => { if (f.key) o[f.key] = f.def; });
    return o;
  }

  /* ---------- state and saving in the browser ---------- */
  const state = {
    units: 'metric',
    tab: 'beam',
    beam: defaults('beam'),
    column: defaults('column'),
    slab: defaults('slab'),
    footing: defaults('footing'),
    bbs: { project: '', bars: [] },
    history: [],
  };
  const results = {};

  // Copy only known keys with the right type, so a bad file cannot break the page.
  function cleanModule(module, src) {
    const out = defaults(module);
    if (!src || typeof src !== 'object') return out;
    FIELDS[module].forEach((f) => {
      if (!f.key || !(f.key in src)) return;
      const v = src[f.key];
      if (f.check) out[f.key] = !!v;
      else if (f.options) { if (f.options.some(([val]) => val === String(v))) out[f.key] = String(v); }
      else if (typeof v === 'number' && isFinite(v)) out[f.key] = Math.min(Math.max(v, f.min), f.max);
    });
    return out;
  }
  function cleanBars(list) {
    if (!Array.isArray(list)) return [];
    const shapes = ['straight', 'L', 'U', 'stirrup', 'crank'];
    return list.slice(0, 500).map((b, i) => ({
      id: Date.now() + i,
      description: String(b.description || '').slice(0, 80),
      dia: [6, 8, 10, 12, 16, 20, 25, 32].includes(Number(b.dia)) ? Number(b.dia) : 12,
      shape: shapes.includes(b.shape) ? b.shape : 'straight',
      length: isFinite(b.length) && b.length > 0 ? Math.min(Number(b.length), 24) : 1,
      qty: isFinite(b.qty) && b.qty > 0 ? Math.min(Math.round(b.qty), 10000) : 1,
    }));
  }

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE) || 'null');
      if (!s) return;
      state.units = s.units === 'imperial' ? 'imperial' : 'metric';
      state.tab = [...MODULES, 'bbs', 'history'].includes(s.tab) ? s.tab : 'beam';
      MODULES.forEach((m) => { state[m] = cleanModule(m, s[m]); });
      state.bbs = { project: String((s.bbs && s.bbs.project) || '').slice(0, 80), bars: cleanBars(s.bbs && s.bbs.bars) };
      state.history = Array.isArray(s.history) ? s.history.slice(0, 50).filter((h) => FIELDS[h.module]).map((h) => ({
        id: h.id, time: h.time, module: h.module, ok: !!h.ok, summary: String(h.summary || '').slice(0, 200), inputs: cleanModule(h.module, h.inputs),
      })) : [];
    } catch (e) { /* ignore a damaged save */ }
  }
  let saveTimer;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ }
    }, 250);
  }

  const U = () => UNITS[state.units];

  /* ---------- building the input forms ---------- */
  function fieldHTML(module, f) {
    const id = `${module}-${f.key}`;
    const v = state[module][f.key];
    if (f.check) {
      return `<label class="check"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}> ${esc(f.label)}</label>`;
    }
    if (f.options) {
      const opts = f.options.map(([val, text]) => `<option value="${esc(val)}" ${String(v) === val ? 'selected' : ''}>${esc(text)}</option>`).join('');
      return `<label class="field"><span>${esc(f.label)}</span><select id="${id}">${opts}</select></label>`;
    }
    const unit = f.q ? U()[f.q] : f.unit;
    const k = f.q ? U().k[f.q] : 1;
    const shown = +(v * k).toFixed(f.q ? 3 : 0);
    return `<label class="field"><span>${esc(f.label)} <span class="unit">(${esc(unit)})</span></span>` +
      `<input type="number" id="${id}" value="${shown}" min="${+(f.min * k).toFixed(3)}" max="${+(f.max * k).toFixed(3)}" step="any" inputmode="decimal"><span class="err" hidden></span></label>`;
  }

  function buildFields(module) {
    const box = $(`fields-${module}`);
    const s = state[module];
    let html = '';
    const list = FIELDS[module];
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (f.group) { html += `<p class="group-title">${esc(f.group)}</p>`; continue; }
      if (f.only && !f.only(s)) continue;
      const next = list[i + 1];
      if (f.pair === 1 && next && next.pair === 2 && (!next.only || next.only(s))) {
        html += `<div class="pair">${fieldHTML(module, f)}${fieldHTML(module, next)}</div>`;
        i++;
      } else {
        html += fieldHTML(module, f);
      }
    }
    box.innerHTML = html;
    list.forEach((f) => {
      if (!f.key) return;
      const el = $(`${module}-${f.key}`);
      if (!el) return;
      const handler = () => onField(module, f, el);
      el.addEventListener(f.check || f.options ? 'change' : 'input', handler);
    });
  }

  function onField(module, f, el) {
    const s = state[module];
    if (f.check) s[f.key] = el.checked;
    else if (f.options) s[f.key] = el.value;
    else {
      const k = f.q ? U().k[f.q] : 1;
      const raw = parseFloat(el.value);
      const err = el.parentElement.querySelector('.err');
      const v = raw / k;
      if (!isFinite(raw) || v < f.min - 1e-9 || v > f.max + 1e-9) {
        el.classList.add('invalid');
        if (err) { err.hidden = false; err.textContent = `Enter ${+(f.min * k).toFixed(2)} to ${+(f.max * k).toFixed(2)}`; }
        ui.status(`${module}-status`, 'warn', 'Check the highlighted input.', 'Results below are for the last valid values.');
        return;
      }
      el.classList.remove('invalid');
      if (err) err.hidden = true;
      s[f.key] = v;
    }
    // shape changes which fields show
    if (module === 'column' && f.key === 'shape') buildFields('column');
    run(module);
    save();
  }

  const asNumbers = (s) => {
    const o = { ...s };
    NUMERIC_SELECTS.forEach((k) => { if (k in o) o[k] = Number(o[k]); });
    return o;
  };

  /* ---------- BEAM ---------- */
  function runBeam() {
    const s = asNumbers(state.beam);
    const r = ce.beam(s);
    results.beam = { s, r };
    const u = U(), k = u.k;
    $('beam-visual').innerHTML = ui.beamSVG(s.type, s.P > 0 ? Math.min(s.a, s.L) / s.L : null);

    const problems = [];
    if (!r.checks.flexOK) problems.push('bending');
    if (!r.checks.shearOK) problems.push('shear');
    if (!r.checks.deflOK) problems.push('deflection');
    if (r.ok) ui.status('beam-status', 'pass', 'Section is adequate.', `Highest check uses ${pct(r.utilization)} of capacity.`);
    else ui.status('beam-status', 'fail', `Section fails in ${problems.join(', ')}.`, 'Increase the depth or width, or use a higher concrete grade.');

    ui.setText('beam-k-shear', `${num(r.Vmax * k.force, 1)} ${u.force}`);
    ui.setText('beam-k-moment', `${num(r.Mmax * k.moment, 1)} ${u.moment}`);
    ui.setText('beam-k-defl', `${num(r.deflection * k.deflection, state.units === 'imperial' ? 2 : 1)} ${u.deflection}`);
    ui.setText('beam-k-util', pct(r.utilization));

    const f = (v, q, d = 1) => `${num(v * k[q], d)} ${esc(u[q])}`;
    const bottomTxt = `${ce.barsText(r.bottom)} (${num(r.bottom.area, 0)} mm²)${r.bottom.nominal ? ', hanger bars' : ''}`;
    const topTxt = `${ce.barsText(r.top)} (${num(r.top.area, 0)} mm²)${r.top.nominal ? ', hanger bars' : ''}`;
    ui.rows('beam-rows', [
      ['Factored load wu', `${f(r.loads.wu, 'lineLoad', 2)}`],
      ['Self-weight included', s.selfWeight ? f(r.loads.selfWeight, 'lineLoad', 2) : 'No'],
      r.loads.Ps > 0 ? ['Point load Pu', `${f(r.loads.Pu, 'force')} at ${f(r.loads.a, 'length', 2)} from the left end`] : null,
      ['Effective depth d', `${num(r.d, 0)} mm`],
      ['Sagging moment', r.Msag > 0 ? f(r.Msag, 'moment') : '-'],
      ['Hogging moment', r.Mhog > 0 ? f(r.Mhog, 'moment') : '-'],
      ['Bottom steel', bottomTxt],
      ['Top steel', topTxt],
      ['Section type', r.sag.doubly || r.hog.doubly ? 'Doubly reinforced' : 'Singly reinforced'],
      ['Moment capacity', [r.capSag ? `${f(r.capSag, 'moment')} sag` : '', r.capHog ? `${f(r.capHog, 'moment')} hog` : ''].filter(Boolean).join(', ')],
      ['Bending check', mark(r.checks.flexOK)],
      ['Shear stress τv / τc', `${num(r.shear.tv)} / ${num(r.shear.tc)} N/mm²`],
      ['Shear links', `2-legged T${r.shear.links.dia} @ ${r.shear.links.sv} mm c/c`],
      ['Shear capacity', f(r.shear.Vcap, 'force')],
      ['Shear check', mark(r.checks.shearOK)],
      ['Deflection / limit (span/250)', `${num(r.deflection * k.deflection, 2)} / ${num(r.deflLimit * k.deflection, 2)} ${esc(u.deflection)}`],
      ['Deflection check', mark(r.checks.deflOK)],
      ['Span / depth (basic limit)', `${num(r.spanDepth, 1)} (${r.basicLd}) ${r.checks.spanDepthOK ? '' : '<span class="no">over</span>'}`],
      ['Development length Ld', `${num(r.Ld, 0)} mm`],
    ]);
    materialsRows('beam-materials', r.materials, s.fck);
    if (window.chartManager) window.chartManager.render(r.diagrams, u);
  }

  /* ---------- COLUMN ---------- */
  function runColumn() {
    const s = asNumbers(state.column);
    const r = ce.column(s);
    results.column = { s, r };
    const u = U(), k = u.k;
    const f = (v, q, d = 1) => `${num(v * k[q], d)} ${esc(u[q])}`;
    $('column-visual').innerHTML = ui.columnSVG(s.shape, r.b, r.D, r.r ? r.r.bars : [], r.r ? r.r.dia : 12);

    if (r.tooSlender) ui.status('column-status', 'fail', 'Column is too slender.', 'Effective length is over 60 times the least dimension (IS 456 cl. 25.3.1). Brace it or enlarge the section.');
    else if (r.ok) ui.status('column-status', 'pass', 'Section is adequate.', `Uses ${pct(r.utilization)} of capacity with ${r.r.n} T${r.r.dia}.`);
    else ui.status('column-status', 'fail', 'No bar arrangement up to 4% steel works.', 'Increase the section size or the concrete grade.');

    ui.setText('column-k-bars', r.r ? `${r.r.n} T${r.r.dia}` : '-');
    ui.setText('column-k-pct', r.r ? `${num(r.r.pct, 2)}%` : '-');
    ui.setText('column-k-ties', r.r ? `T${r.tieDia} @ ${r.tieSpacing}` : '-');
    ui.setText('column-k-util', isFinite(r.utilization) ? pct(r.utilization) : 'Over 100%');

    const shapeName = s.shape === 'circular' ? `${num(r.b, 0)} mm diameter` : `${num(r.b, 0)} × ${num(r.D, 0)} mm`;
    ui.rows('column-rows', [
      ['Section', shapeName],
      ['Gross area', `${num(r.Ag, 0)} mm²`],
      ['Slenderness lex/D, ley/b', `${num(r.slX, 1)}, ${num(r.slY, 1)} ${r.slender ? '(slender)' : '(short)'}`],
      ['Minimum eccentricity ex, ey', `${num(r.eminX, 0)}, ${num(r.eminY, 0)} mm`],
      ['Design moment Mux', f(r.Mux, 'moment')],
      ['Design moment Muy', f(r.Muy, 'moment')],
      r.MaX || r.MaY ? ['Added slender moments', `${f(r.MaX, 'moment')}, ${f(r.MaY, 'moment')}`] : null,
      ['Longitudinal bars', r.r ? `${r.r.n} T${r.r.dia} (${num(r.r.As, 0)} mm²)` : '-'],
      ['Steel percentage', r.r ? `${num(r.r.pct, 2)}% (0.8% to 4%)` : '-'],
      ['Puz', r.r ? f(r.r.Puz, 'force', 0) : '-'],
      ['Moment capacity Mux1, Muy1', r.r ? `${f(r.r.Mux1, 'moment')}, ${f(r.r.Muy1, 'moment')}` : '-'],
      [s.shape === 'circular' ? 'Resultant moment ratio' : `Biaxial check (αn = ${r.r ? num(r.r.an, 2) : '-'})`, r.r && isFinite(r.r.interaction) ? `${num(r.r.interaction, 2)} ≤ 1.00 ${r.r.interaction <= 1 ? mark(true) : mark(false)}` : mark(false)],
      ['Lateral ties', r.r ? `T${r.tieDia} @ ${r.tieSpacing} mm c/c` : '-'],
      ['Development length (tension)', r.r ? `${num(r.Ld, 0)} mm` : '-'],
      ['Lap length (compression)', r.r ? `${num(r.lap, 0)} mm` : '-'],
    ]);
    materialsRows('column-materials', r.materials, s.fck);
  }

  /* ---------- SLAB ---------- */
  function runSlab() {
    const s = asNumbers(state.slab);
    const r = ce.slab(s);
    results.slab = { s, r };
    const u = U(), k = u.k;
    const f = (v, q, d = 2) => `${num(v * k[q], d)} ${esc(u[q])}`;

    const problems = [];
    if (!r.checks.flexOK) problems.push('bending');
    if (!r.checks.shearOK) problems.push('shear');
    if (!r.checks.deflOK) problems.push('deflection (span/depth)');
    if (r.ok) ui.status('slab-status', 'pass', 'Slab is adequate.', `Highest check uses ${pct(r.utilization)} of capacity.`);
    else ui.status('slab-status', 'fail', `Slab fails in ${problems.join(', ')}.`, r.checks.deflOK ? 'Increase the thickness or the concrete grade.' : `Increase the thickness to about ${Math.ceil(((r.span * 1000) / r.defl.allowed + s.cover + 5) / 5) * 5} mm.`);

    const useTwo = s.type === 'two-way';
    ui.setText('slab-k-moment', `${num(r.Mx * k.momentPerWidth, 2)} ${u.momentPerWidth}`);
    ui.setText('slab-k-main', `T${r.main.dia} @ ${r.main.s}`);
    ui.setText('slab-k-ld', `${num(r.defl.actual, 1)} / ${num(r.defl.allowed, 1)}`);
    ui.setText('slab-k-util', pct(r.utilization));
    ui.rows('slab-rows', [
      ['Self-weight', f(r.loads.selfWeight, 'areaLoad')],
      ['Factored load wu', f(r.loads.wu, 'areaLoad')],
      useTwo ? ['Ly / Lx', `${num(r.ratio, 2)}${r.ratio > 2 ? ' (acts mostly one-way)' : ''}`] : null,
      useTwo ? ['αx, αy (Table 27)', `${num(r.alpha.ax, 3)}, ${num(r.alpha.ay, 3)}`] : null,
      ['Moment, short span', f(r.Mx, 'momentPerWidth')],
      useTwo ? ['Moment, long span', f(r.My, 'momentPerWidth')] : null,
      ['Effective depth d', `${num(r.dx, 0)} mm`],
      ['Steel required, short span', `${num(r.AstxReq, 0)} mm²/m`],
      ['Main steel', `T${r.main.dia} @ ${r.main.s} mm c/c (${num(r.main.area, 0)} mm²/m)`],
      [r.secondLabel, `T${r.second.dia} @ ${r.second.s} mm c/c (${num(r.second.area, 0)} mm²/m)`],
      ['Minimum steel', `${num(r.Astmin, 0)} mm²/m`],
      ['Bending check', mark(r.checks.flexOK)],
      ['Shear τv / k·τc', `${num(r.shear.tv)} / ${num(r.shear.tc)} N/mm²`],
      ['Shear check (no shear steel)', mark(r.checks.shearOK)],
      ['Span / depth, actual / allowed', `${num(r.defl.actual, 1)} / ${num(r.defl.allowed, 1)}`],
      ['Modification factor kt', num(r.defl.kt, 2)],
      ['Deflection check', mark(r.checks.deflOK)],
      ['Crack control', `Bar spacing within ${Math.round(Math.min(3 * r.dx, 300))} mm (cl. 26.3.3) ${mark(true)}`],
    ]);
    materialsRows('slab-materials', r.materials, s.fck);
  }

  /* ---------- FOOTING ---------- */
  function runFooting() {
    const s = asNumbers(state.footing);
    const r = ce.footing(s);
    results.footing = { s, r };
    const u = U(), k = u.k;
    const f = (v, q, d = 2) => `${num(v * k[q], d)} ${esc(u[q])}`;
    $('footing-visual').innerHTML = ui.footingSVG(r.L, r.B, s.colA, s.colB, r.barsL.s, r.barsB.s);

    const problems = [];
    if (!r.checks.pressureOK) problems.push('soil pressure');
    if (!r.checks.shearOK) problems.push('one-way shear');
    if (!r.checks.punchOK) problems.push('punching shear');
    if (!r.checks.ldOK) problems.push('bar anchorage');
    if (!r.checks.bearingOK) problems.push('bearing under the column');
    if (r.ok) ui.status('footing-status', 'pass', 'Footing is adequate.', `Highest check uses ${pct(r.utilization)} of capacity.`);
    else ui.status('footing-status', 'fail', `Footing fails in ${problems.join(', ')}.`, r.checks.ldOK ? 'Enlarge the column or use a higher concrete grade.' : 'Use smaller bars, hooks at the ends, or a bigger footing.');

    const size = `${num(r.L * k.length, 2)} × ${num(r.B * k.length, 2)} ${esc(u.length)}`;
    ui.setText('footing-k-size', `${num(r.L * k.length, 2)} × ${num(r.B * k.length, 2)} ${u.length}`);
    ui.setText('footing-k-depth', `${num(r.D, 0)} mm`);
    ui.setText('footing-k-bars', `T${r.barsL.dia} @ ${r.barsL.s}`);
    ui.setText('footing-k-util', pct(r.utilization));
    const band = r.bandShare < 0.98
      ? ['Short direction band', `Put ${pct(r.bandShare)} of the bars along ${r.shortDir} in the central ${num(Math.min(r.L, r.B) * k.length, 2)} ${esc(u.length)} (cl. 34.3.1)`]
      : null;
    ui.rows('footing-rows', [
      ['Footing size (x × y)', size],
      ['Area provided / needed', `${num(r.area * k.length * k.length, 2)} / ${num(r.Areq * k.length * k.length, 2)} ${state.units === 'imperial' ? 'ft²' : 'm²'}`],
      ['Soil pressure / safe bearing', `${f(r.grossPressure, 'areaLoad', 1)} / ${f(s.sbc, 'areaLoad', 1)} ${mark(r.checks.pressureOK)}`],
      ['Net factored pressure qu', f(r.qu, 'areaLoad', 1)],
      ['Overall depth D', `${num(r.D, 0)} mm (d = ${num(r.d, 0)} mm)`],
      ['Moment at column face, x / y', `${f(r.MuL, 'moment', 1)} / ${f(r.MuB, 'moment', 1)}`],
      ['Bars along x', `${r.barsL.n} T${r.barsL.dia} @ ${r.barsL.s} mm c/c, ${f(r.barsL.length, 'length')} long`],
      ['Bars along y', `${r.barsB.n} T${r.barsB.dia} @ ${r.barsB.s} mm c/c, ${f(r.barsB.length, 'length')} long`],
      band,
      ['One-way shear x: τv / τc', `${num(r.oneWay.tvL, 2)} / ${num(r.oneWay.tcL, 2)} N/mm² ${mark(r.oneWay.tvL <= r.oneWay.tcL)}`],
      ['One-way shear y: τv / τc', `${num(r.oneWay.tvB, 2)} / ${num(r.oneWay.tcB, 2)} N/mm² ${mark(r.oneWay.tvB <= r.oneWay.tcB)}`],
      ['Punching shear τv / ks·0.25√fck', `${num(r.punching.tv, 2)} / ${num(r.punching.tc, 2)} N/mm² ${mark(r.checks.punchOK)}`],
      ['Development length x / y', `${num(r.LdL, 0)} / ${num(r.LdB, 0)} mm, available ${num(r.cx * 1000 - s.cover, 0)} / ${num(r.cy * 1000 - s.cover, 0)} mm ${mark(r.checks.ldOK)}`],
      ['Bearing under the column', `${num(r.bearingStress, 2)} / ${num(r.bearingAllow, 2)} N/mm² ${mark(r.checks.bearingOK)}`],
    ]);
    materialsRows('footing-materials', r.materials, s.fck);
  }

  function materialsRows(id, m, fck) {
    ui.rows(id, [
      ['Concrete', `${num(m.volume, 3)} m³`],
      ['Reinforcement', `${num(m.steelKg, 1)} kg`],
      ['Formwork', `${num(m.formwork, 2)} m²`],
      [`Cement (nominal ${m.mix.ratio})`, `${m.mix.cementBags} bags of 50 kg`],
      ['Sand', `${num(m.mix.sand, 3)} m³`],
      ['Coarse aggregate', `${num(m.mix.aggregate, 3)} m³`],
      ['Steel per m³ of concrete', `${num(m.steelKg / m.volume, 0)} kg/m³`],
    ]);
    const card = $(id).parentElement;
    let note = card.querySelector('.note');
    if (!note) { note = document.createElement('p'); note.className = 'note'; card.appendChild(note); }
    note.textContent = fck > 20
      ? 'Mix shown as 1:1:2 for planning only. IS 456 calls for a design mix above M20, so order to the approved mix design.'
      : 'Nominal mix to IS 456 Table 9, dry volume factor 1.54. Steel includes anchorage and links, without wastage.';
  }

  function run(module) {
    try {
      if (module === 'beam') runBeam();
      else if (module === 'column') runColumn();
      else if (module === 'slab') runSlab();
      else if (module === 'footing') runFooting();
    } catch (e) {
      console.error(e);
      ui.toast('Could not calculate with these inputs', 'error');
    }
  }

  /* ---------- history ---------- */
  function summary(module) {
    const { s, r } = results[module];
    const u = U(), k = u.k;
    if (module === 'beam') return `${s.type.replace('-', ' ')}, ${num(s.L * k.length, 2)} ${u.length} span, ${s.b}×${s.D} mm, bottom ${ce.barsText(r.bottom)}`;
    if (module === 'column') return `${s.shape}, ${s.b}${s.shape === 'rectangular' ? '×' + s.D : ''} mm, Pu ${num(s.Pu * k.force, 0)} ${u.force}, ${r.r ? r.r.n + ' T' + r.r.dia : 'no arrangement'}`;
    if (module === 'footing') return `${num(r.L * k.length, 2)} × ${num(r.B * k.length, 2)} ${u.length}, ${r.D} mm deep, P ${num(s.P * k.force, 0)} ${u.force}, T${r.barsL.dia} @ ${r.barsL.s}`;
    return `${s.type}, ${num(s.Lx * k.length, 2)} × ${num(s.Ly * k.length, 2)} ${u.length}, ${s.t} mm, T${r.main.dia} @ ${r.main.s}`;
  }
  function saveHistory(module) {
    if (!results[module]) return;
    state.history.unshift({ id: Date.now(), time: new Date().toISOString(), module, ok: results[module].r.ok, summary: summary(module), inputs: { ...state[module] } });
    state.history = state.history.slice(0, 50);
    renderHistory();
    save();
    ui.toast('Saved to history');
  }
  function renderHistory() {
    const list = $('history-list');
    const badge = $('history-count');
    badge.hidden = state.history.length === 0;
    badge.textContent = state.history.length;
    if (!state.history.length) { list.innerHTML = '<li class="meta">Nothing saved yet. Use Save to history on any design.</li>'; return; }
    const names = { beam: 'Beam', column: 'Column', slab: 'Slab', footing: 'Footing' };
    list.innerHTML = state.history.map((h) => `
      <li>
        <div><strong>${names[h.module]}</strong> <span class="pill ${h.ok ? 'pass' : 'fail'}">${h.ok ? 'PASS' : 'FAIL'}</span>
          <div class="meta">${esc(h.summary)} · ${esc(new Date(h.time).toLocaleString())}</div></div>
        <div class="row"><button class="btn ghost small" data-open="${h.id}" type="button">Open</button><button class="link-btn del" data-del="${h.id}" type="button">Delete</button></div>
      </li>`).join('');
  }

  /* ---------- bar bending schedule ---------- */
  const SHAPES = { straight: 'Straight', L: 'L-bar', U: 'U-bar', stirrup: 'Stirrup / tie', crank: 'Cranked' };
  let editing = null;
  function renderBBS() {
    const body = $('bbs-body'), foot = $('bbs-foot');
    $('bbsProject').value = state.bbs.project;
    const bars = state.bbs.bars;
    if (!bars.length) {
      body.innerHTML = '<tr><td colspan="9" class="empty">No bars yet. Add one with the form.</td></tr>';
      foot.innerHTML = '';
      ui.rows('bbs-summary', [['Total', '0.00 kg']]);
      return;
    }
    let totalLen = 0, totalKg = 0;
    const bySize = {};
    body.innerHTML = bars.map((b, i) => {
      const len = b.length * b.qty;
      const kg = len * ce.barWeightPerM(b.dia);
      totalLen += len; totalKg += kg;
      bySize[b.dia] = (bySize[b.dia] || 0) + kg;
      return `<tr><td>B${i + 1}</td><td>${esc(b.description)}</td><td class="num">${b.dia}</td><td>${SHAPES[b.shape]}</td><td class="num">${num(b.length, 2)}</td><td class="num">${b.qty}</td><td class="num">${num(len, 2)}</td><td class="num">${num(kg, 2)}</td>
        <td><button class="link-btn" data-edit="${b.id}" type="button">Edit</button><button class="link-btn del" data-remove="${b.id}" type="button">Delete</button></td></tr>`;
    }).join('');
    foot.innerHTML = `<tr><td colspan="6">Total</td><td class="num">${num(totalLen, 2)}</td><td class="num">${num(totalKg, 2)}</td><td></td></tr>`;
    ui.rows('bbs-summary', [
      ...Object.keys(bySize).map(Number).sort((a, b) => a - b).map((d) => [`T${d}`, `${num(bySize[d], 2)} kg`]),
      ['Total', `${num(totalKg, 2)} kg (${num(totalKg / 1000, 3)} t)`],
    ]);
  }
  function bbsSubmit(e) {
    e.preventDefault();
    const length = parseFloat($('bbsLength').value);
    const qty = parseInt($('bbsQty').value, 10);
    if (!(length > 0 && length <= 24)) return ui.toast('Enter a cutting length between 0.1 and 24 m', 'error');
    if (!(qty >= 1 && qty <= 10000)) return ui.toast('Enter a number of bars from 1 to 10,000', 'error');
    const bar = {
      id: editing || Date.now(),
      description: $('bbsDescription').value.trim().slice(0, 80) || 'Bar',
      dia: Number($('bbsDia').value), shape: $('bbsShape').value, length, qty,
    };
    if (editing) {
      state.bbs.bars = state.bbs.bars.map((b) => (b.id === editing ? bar : b));
      editing = null;
      $('bbs-submit').textContent = 'Add bar';
      $('bbs-cancel').hidden = true;
      ui.toast('Bar updated');
    } else {
      state.bbs.bars.push(bar);
      ui.toast(`Added ${qty} × T${bar.dia}`);
    }
    renderBBS();
    save();
  }
  function bbsEdit(id) {
    const b = state.bbs.bars.find((x) => x.id === id);
    if (!b) return;
    editing = id;
    $('bbsDescription').value = b.description;
    $('bbsDia').value = String(b.dia);
    $('bbsShape').value = b.shape;
    $('bbsLength').value = b.length;
    $('bbsQty').value = b.qty;
    $('bbs-submit').textContent = 'Update bar';
    $('bbs-cancel').hidden = false;
    $('bbsDescription').focus();
  }
  function bbsCSV() {
    if (!state.bbs.bars.length) return ui.toast('Add a bar first', 'error');
    const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
    const lines = [['Mark', 'Description', 'Dia (mm)', 'Shape', 'Cutting length (m)', 'No. of bars', 'Total length (m)', 'Weight (kg)'].join(',')];
    state.bbs.bars.forEach((b, i) => {
      const len = b.length * b.qty;
      lines.push([`B${i + 1}`, q(b.description), b.dia, q(SHAPES[b.shape]), b.length.toFixed(2), b.qty, len.toFixed(2), (len * ce.barWeightPerM(b.dia)).toFixed(2)].join(','));
    });
    const name = (state.bbs.project || 'bar-bending-schedule').replace(/[^\w-]+/g, '-').slice(0, 60);
    ui.download(`${name}.csv`, lines.join('\r\n'), 'text/csv');
  }

  function bbsXLSX() {
    if (!state.bbs.bars.length) return ui.toast('Add a bar first', 'error');
    if (!window.xlsxWriter) return bbsCSV();
    const rows = [['Mark', 'Description', 'Dia (mm)', 'Shape', 'Cutting length (m)', 'No. of bars', 'Total length (m)', 'Weight (kg)']];
    let totalLen = 0, totalKg = 0;
    const bySize = {};
    state.bbs.bars.forEach((b, i) => {
      const len = Math.round(b.length * b.qty * 100) / 100;
      const kg = Math.round(len * ce.barWeightPerM(b.dia) * 100) / 100;
      totalLen += len; totalKg += kg;
      bySize[b.dia] = (bySize[b.dia] || 0) + kg;
      rows.push([`B${i + 1}`, b.description, b.dia, SHAPES[b.shape], b.length, b.qty, len, kg]);
    });
    rows.push(['Total', '', '', '', '', '', Math.round(totalLen * 100) / 100, Math.round(totalKg * 100) / 100]);
    const title = state.bbs.project ? [[`Project: ${state.bbs.project}`], []] : [];
    const summary = [['Bar size', 'Weight (kg)'], ...Object.keys(bySize).map(Number).sort((a, b) => a - b).map((d) => [`T${d}`, Math.round(bySize[d] * 100) / 100]), ['Total', Math.round(totalKg * 100) / 100], [], ['Weight uses d²/162 kg per metre.']];
    const bytes = window.xlsxWriter.build([
      { name: 'Bar bending schedule', rows: [...title, ...rows], widths: [8, 34, 10, 14, 18, 12, 16, 12], boldRows: [0, title.length, title.length + rows.length - 1] },
      { name: 'Weight by size', rows: summary, widths: [14, 14], boldRows: [0, summary.length - 3] },
    ]);
    const name = (state.bbs.project || 'bar-bending-schedule').replace(/[^\w-]+/g, '-').slice(0, 60);
    ui.download(`${name}.xlsx`, bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  }

  /* ---------- printable reports ---------- */
  function reportHTML(module) {
    const u = U();
    const date = new Date().toLocaleString();
    const head = (title) => `<h1>${esc(title)}</h1><p class="sub">Structural Design Suite · IS 456:2000 limit state method · ${esc(date)} · Units: ${u.system === 'metric' ? 'metric' : 'US customary'}</p>`;
    const table = (id) => {
      const rowsEl = $(id);
      const items = [...rowsEl.querySelectorAll('div')].map((d) => `<tr><th>${d.querySelector('dt').innerHTML}</th><td>${d.querySelector('dd').innerHTML}</td></tr>`);
      return `<table>${items.join('')}</table>`;
    };
    const inputs = (m) => {
      const s = state[m];
      return `<table>${FIELDS[m].filter((f) => f.key && (!f.only || f.only(s))).map((f) => {
        let v = s[f.key];
        if (f.check) v = v ? 'Yes' : 'No';
        else if (f.options) v = (f.options.find(([val]) => val === String(v)) || [0, v])[1];
        else v = `${num(v * (f.q ? u.k[f.q] : 1), f.q ? 2 : 0)} ${f.q ? u[f.q] : f.unit}`;
        return `<tr><th>${esc(f.label)}</th><td>${esc(v)}</td></tr>`;
      }).join('')}</table>`;
    };
    const verdict = (id) => `<div class="verdict">${esc($(id).textContent.trim())}</div>`;
    const foot = '<p class="foot">Prepared with the Structural Design Suite for preliminary design. A licensed engineer should verify the design before construction.</p>';

    if (module === 'beam') {
      const imgs = ['sfd', 'bmd', 'defl'].map((k) => window.chartManager.toImage(k)).filter(Boolean).map((src) => `<img src="${src}" alt="">`).join('');
      return head('Beam design report') + verdict('beam-status') + '<h2>Inputs</h2>' + inputs('beam') + '<h2>Results</h2>' + table('beam-rows') + '<h2>Diagrams</h2>' + imgs +
        '<h2>Material quantities</h2>' + table('beam-materials') +
        '<h2>Assumptions</h2><ul><li>Uniform load over the full span, plus the point load if entered, load factor 1.5 (IS 456 Table 18).</li><li>Effective depth assumes T8 links and T16 main bars.</li><li>Deflection is short-term on the uncracked section under service load; long-term effects are not included.</li><li>Shear is checked at the support face; links fy taken as 415 or less.</li></ul>' + foot;
    }
    if (module === 'column') {
      return head('Column design report') + verdict('column-status') + '<h2>Inputs</h2>' + inputs('column') + '<h2>Results</h2>' + table('column-rows') + '<h2>Material quantities</h2>' + table('column-materials') +
        '<h2>Assumptions</h2><ul><li>Loads entered are factored.</li><li>Moment capacity by strain compatibility (IS 456 cl. 39.1) with bars spread around the faces; biaxial check by cl. 39.6.</li><li>Slender column additional moments by cl. 39.7.1 with reduction factor k = 1.</li></ul>' + foot;
    }
    if (module === 'slab') {
      return head('Slab design report') + verdict('slab-status') + '<h2>Inputs</h2>' + inputs('slab') + '<h2>Results</h2>' + table('slab-rows') + '<h2>Material quantities</h2>' + table('slab-materials') +
        '<h2>Assumptions</h2><ul><li>Moments per metre width. Two-way coefficients from IS 456 Table 27, corners not held down.</li><li>Deflection by span/effective depth (cl. 23.2.1) with the tension steel modification factor.</li></ul>' + foot;
    }
    if (module === 'footing') {
      return head('Isolated footing design report') + verdict('footing-status') + '<h2>Inputs</h2>' + inputs('footing') + '<h2>Results</h2>' + table('footing-rows') + '<h2>Material quantities</h2>' + table('footing-materials') +
        '<h2>Assumptions</h2><ul><li>Axial load only, no moment at the column base. Footing self-weight and soil above taken as 10% of the column load.</li><li>Uniform depth; bending at the column face, one-way shear at d and punching shear at d/2 from the face (IS 456 cl. 34.2).</li><li>Minimum steel 0.12% each way; depth chosen so no shear steel is needed.</li></ul>' + foot;
    }
    // bbs
    const rowsHtml = state.bbs.bars.map((b, i) => {
      const len = b.length * b.qty;
      return `<tr><td>B${i + 1}</td><td>${esc(b.description)}</td><td>${b.dia}</td><td>${SHAPES[b.shape]}</td><td>${num(b.length, 2)}</td><td>${b.qty}</td><td>${num(len, 2)}</td><td>${num(len * ce.barWeightPerM(b.dia), 2)}</td></tr>`;
    }).join('');
    return head(`Bar bending schedule${state.bbs.project ? ': ' + state.bbs.project : ''}`) +
      `<table><tr><th>Mark</th><th>Description</th><th>Dia (mm)</th><th>Shape</th><th>Length (m)</th><th>No.</th><th>Total (m)</th><th>Weight (kg)</th></tr>${rowsHtml}</table>` +
      '<h2>Weight by bar size</h2>' + table('bbs-summary') + foot;
  }
  function printReport(module) {
    if (module === 'bbs' && !state.bbs.bars.length) return ui.toast('Add a bar first', 'error');
    ui.printReport(reportHTML(module));
  }

  /* ---------- project files ---------- */
  function exportProject() {
    const data = { type: 'civil-suite-project', version: 2, saved: new Date().toISOString(), units: state.units, beam: state.beam, column: state.column, slab: state.slab, footing: state.footing, bbs: state.bbs };
    ui.download(`design-suite-project-${new Date().toISOString().slice(0, 10)}.civiljson`, JSON.stringify(data, null, 2), 'application/json');
  }
  function importProject(file) {
    if (!file) return;
    if (file.size > 2e6) return ui.toast('That file is too large to be a project file', 'error');
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const d = JSON.parse(reader.result);
        if (d.type !== 'civil-suite-project') throw new Error('type');
        // version 1 files (older suite) kept beam inputs with the same names
        state.beam = cleanModule('beam', d.beam || (d.state && d.state.beam));
        state.column = cleanModule('column', d.column);
        state.slab = cleanModule('slab', d.slab);
        state.footing = cleanModule('footing', d.footing);
        state.bbs = { project: String((d.bbs && (d.bbs.project || d.bbs.projectName)) || '').slice(0, 80), bars: cleanBars(d.bbs && d.bbs.bars) };
        state.units = d.units === 'imperial' ? 'imperial' : 'metric';
        $('unit-system').value = state.units;
        rebuildAll();
        save();
        ui.toast('Project opened');
      } catch (e) {
        ui.toast('That file is not a Design Suite project', 'error');
      }
    };
    reader.readAsText(file);
  }

  function rebuildAll() {
    MODULES.forEach((m) => { buildFields(m); run(m); });
    renderBBS();
    renderHistory();
  }

  /* ---------- start ---------- */
  function start() {
    load();
    $('year').textContent = new Date().getFullYear();
    $('unit-system').value = state.units;
    const showTab = ui.initTabs((name) => {
      state.tab = name;
      save();
      // charts size themselves only when visible
      if (name === 'beam' && window.chartManager) window.chartManager.refresh();
    });
    ui.initTheme(() => window.chartManager && window.chartManager.refresh());

    $('unit-system').addEventListener('change', (e) => {
      state.units = e.target.value === 'imperial' ? 'imperial' : 'metric';
      rebuildAll();
      save();
    });
    document.querySelectorAll('[data-save]').forEach((b) => b.addEventListener('click', () => saveHistory(b.dataset.save)));
    document.querySelectorAll('[data-report]').forEach((b) => b.addEventListener('click', () => printReport(b.dataset.report)));
    $('export-project').addEventListener('click', exportProject);
    $('import-project-button').addEventListener('click', () => $('import-project').click());
    $('import-project').addEventListener('change', (e) => { importProject(e.target.files[0]); e.target.value = ''; });

    $('history-list').addEventListener('click', (e) => {
      const open = e.target.closest('[data-open]');
      const del = e.target.closest('[data-del]');
      if (open) {
        const h = state.history.find((x) => String(x.id) === open.dataset.open);
        if (!h) return;
        state[h.module] = cleanModule(h.module, h.inputs);
        buildFields(h.module);
        run(h.module);
        showTab(h.module);
        save();
      } else if (del) {
        state.history = state.history.filter((x) => String(x.id) !== del.dataset.del);
        renderHistory();
        save();
      }
    });
    $('clear-history').addEventListener('click', () => {
      if (!state.history.length || !confirm('Clear all saved designs?')) return;
      state.history = [];
      renderHistory();
      save();
    });

    $('bbs-form').addEventListener('submit', bbsSubmit);
    $('bbs-cancel').addEventListener('click', () => { editing = null; $('bbs-submit').textContent = 'Add bar'; $('bbs-cancel').hidden = true; });
    $('bbsProject').addEventListener('input', (e) => { state.bbs.project = e.target.value.slice(0, 80); save(); });
    $('bbs-body').addEventListener('click', (e) => {
      const ed = e.target.closest('[data-edit]');
      const rm = e.target.closest('[data-remove]');
      if (ed) bbsEdit(Number(ed.dataset.edit));
      if (rm && confirm('Delete this bar?')) {
        state.bbs.bars = state.bbs.bars.filter((b) => b.id !== Number(rm.dataset.remove));
        renderBBS();
        save();
      }
    });
    $('bbs-csv').addEventListener('click', bbsCSV);
    $('bbs-xlsx').addEventListener('click', bbsXLSX);
    $('bbs-clear').addEventListener('click', () => {
      if (!state.bbs.bars.length || !confirm('Clear the whole schedule?')) return;
      state.bbs.bars = [];
      renderBBS();
      save();
    });

    // keyboard: Ctrl/Cmd + P prints the open module's report
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p' && [...MODULES, 'bbs'].includes(state.tab)) {
        e.preventDefault();
        printReport(state.tab);
      }
    });

    rebuildAll();
    showTab(state.tab);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
