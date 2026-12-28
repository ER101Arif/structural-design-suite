/* Civil Design Suite: page helpers (tabs, theme, messages, result rows, drawings, printing). */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function num(v, digits = 2) {
    if (v === null || v === undefined || !isFinite(v)) return '-';
    return Number(v).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  const pct = (v) => (isFinite(v) ? `${(v * 100).toFixed(0)}%` : '-');
  const mark = (ok) => (ok ? '<span class="ok">OK</span>' : '<span class="no">Not OK</span>');

  function toast(message, type = 'info') {
    const box = $('toast-container');
    if (!box) return;
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.textContent = message;
    box.appendChild(t);
    setTimeout(() => t.remove(), 3000);
  }

  // rows: [[label, valueHtml], ...]; values are built by this app, labels are plain text
  function rows(id, list) {
    const el = $(id);
    if (!el) return;
    el.innerHTML = list
      .filter(Boolean)
      .map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`)
      .join('');
  }

  function status(id, kind, title, detail) {
    const el = $(id);
    if (!el) return;
    el.className = `status ${kind}`;
    el.innerHTML = `<div>${esc(title)}${detail ? `<small>${esc(detail)}</small>` : ''}</div>`;
  }

  function setText(id, text) {
    const el = $(id);
    if (el) el.textContent = text;
  }

  /* tabs */
  function initTabs(onChange) {
    const tabs = [...document.querySelectorAll('.module-tabs .tab')];
    const show = (name, focus) => {
      tabs.forEach((t) => {
        const on = t.dataset.tab === name;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        if (on && focus) t.focus();
        const panel = $(`panel-${t.dataset.tab}`);
        if (panel) panel.hidden = !on;
      });
      onChange(name);
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => show(t.dataset.tab));
      t.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        show(next.dataset.tab, true);
      });
    });
    return show;
  }

  /* theme */
  function initTheme(onChange) {
    const btn = $('theme-toggle');
    if (!btn) return;
    btn.addEventListener('click', () => {
      const now = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', now);
      try { localStorage.setItem('site.theme', now); } catch (e) { /* private mode */ }
      onChange();
    });
  }

  /* drawings */
  function beamSVG(type) {
    const support = (x) => `<path d="M${x - 12} 78 L${x} 60 L${x + 12} 78 Z" fill="none" stroke="currentColor" stroke-width="2"/>`;
    const roller = (x) => `<path d="M${x - 12} 74 L${x} 60 L${x + 12} 74 Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="${x - 6}" cy="79" r="3.5" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="${x + 6}" cy="79" r="3.5" fill="none" stroke="currentColor" stroke-width="1.6"/>`;
    const wall = (x, dir) => {
      let s = `<line x1="${x}" y1="30" x2="${x}" y2="90" stroke="currentColor" stroke-width="3"/>`;
      for (let y = 34; y <= 86; y += 9) s += `<line x1="${x}" y1="${y}" x2="${x + dir * 9}" y2="${y + 7}" stroke="currentColor" stroke-width="1.4"/>`;
      return s;
    };
    let arrows = '';
    const x0 = type === 'cantilever' ? 34 : 40, x1 = 280;
    for (let x = x0 + 8; x <= x1 - 4; x += 20) arrows += `<line x1="${x}" y1="22" x2="${x}" y2="44" stroke="var(--accent)" stroke-width="1.6"/><path d="M${x - 3.5} 40 L${x} 46 L${x + 3.5} 40" fill="none" stroke="var(--accent)" stroke-width="1.6"/>`;
    const beamRect = `<rect x="${x0}" y="48" width="${x1 - x0}" height="12" rx="2" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="1.5"/>`;
    let ends = '';
    if (type === 'cantilever') ends = wall(34, -1);
    else if (type === 'fixed') ends = wall(40, -1) + wall(280, 1);
    else ends = support(48) + roller(272);
    return `<svg viewBox="0 0 320 100" role="img"><line x1="${x0}" y1="21" x2="${x1}" y2="21" stroke="var(--accent)" stroke-width="1.6"/>${arrows}${beamRect}${ends}</svg>`;
  }

  function columnSVG(shape, b, D, bars, barDia) {
    const size = 150;
    const W = shape === 'circular' || shape === 'square' ? b : b;
    const H = shape === 'circular' || shape === 'square' ? b : D;
    const s = (size - 20) / Math.max(W, H);
    const cx = size / 2, cy = size / 2;
    let out = shape === 'circular'
      ? `<circle cx="${cx}" cy="${cy}" r="${(W * s) / 2}" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="1.5"/>`
      : `<rect x="${cx - (W * s) / 2}" y="${cy - (H * s) / 2}" width="${W * s}" height="${H * s}" rx="2" fill="var(--accent-soft)" stroke="var(--accent)" stroke-width="1.5"/>`;
    (bars || []).forEach((p) => {
      out += `<circle cx="${cx + p.x * s}" cy="${cy - p.y * s}" r="${Math.max(2.2, (barDia * s) / 2)}" fill="currentColor"/>`;
    });
    return `<svg viewBox="0 0 ${size} ${size}" role="img" style="max-width:190px;margin:0 auto">${out}</svg>`;
  }

  /* print: fills #report, prints, then empties it */
  function printReport(html) {
    const box = $('report');
    box.innerHTML = html;
    document.body.classList.add('printing');
    const done = () => {
      document.body.classList.remove('printing');
      box.innerHTML = '';
      window.removeEventListener('afterprint', done);
    };
    window.addEventListener('afterprint', done);
    // let images decode before the print dialog opens
    setTimeout(() => window.print(), 150);
  }

  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  window.ui = { $, esc, num, pct, mark, toast, rows, status, setText, initTabs, initTheme, beamSVG, columnSVG, printReport, download };
})();
