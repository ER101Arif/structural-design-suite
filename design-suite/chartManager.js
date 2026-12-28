/* Civil Design Suite: beam diagrams (shear force, bending moment, deflected shape).
   Plots true x–y data on a linear distance axis, marks the peak values and
   redraws in the right colours when the theme or units change. */
(function () {
  'use strict';

  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  class ChartManager {
    constructor() {
      this.charts = {};
      this.last = null;
    }

    palette() {
      return {
        text: css('--ink') || '#15191c',
        mute: css('--mute') || '#5b6469',
        grid: css('--line') || '#e3e6e2',
        sfd: css('--chart-sfd') || '#c2410c',
        bmd: css('--chart-bmd') || '#1d6a86',
        defl: css('--chart-defl') || '#6d28d9',
        card: css('--card') || '#ffffff',
      };
    }

    // data: { sfd, bmd, defl } arrays of {x, y} in metric; units: display units
    render(data, units) {
      if (typeof Chart === 'undefined') return;
      this.last = { data, units };
      const u = units;
      const conv = (pts, k) => pts.map((p) => ({ x: p.x * u.k.length, y: p.y * k }));
      this.draw('sfd-chart', 'sfd', conv(data.sfd, u.k.force), `Shear force (${u.force})`, u.force, u.length);
      this.draw('bmd-chart', 'bmd', conv(data.bmd, u.k.moment), `Bending moment (${u.moment})`, u.moment, u.length);
      this.draw('defl-chart', 'defl', conv(data.defl, u.k.deflection), `Deflection (${u.deflection})`, u.deflection, u.length);
    }

    refresh() {
      if (this.last) this.render(this.last.data, this.last.units);
    }

    draw(canvasId, key, points, yTitle, yUnit, xUnit) {
      const el = document.getElementById(canvasId);
      if (!el) return;
      const c = this.palette();
      const color = c[key];
      if (this.charts[key]) this.charts[key].destroy();

      // peak (largest absolute value) for the label
      let peak = points[0];
      for (const p of points) if (Math.abs(p.y) > Math.abs(peak.y)) peak = p;
      const digits = Math.abs(peak.y) >= 100 ? 1 : 2;

      const peakLabel = {
        id: 'peakLabel',
        afterDatasetsDraw(chart) {
          if (!peak || Math.abs(peak.y) < 1e-9) return;
          const { ctx, scales } = chart;
          const px = scales.x.getPixelForValue(peak.x);
          const py = scales.y.getPixelForValue(peak.y);
          ctx.save();
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(px, py, 4, 0, Math.PI * 2);
          ctx.fill();
          const text = `${peak.y.toFixed(digits)} ${yUnit} at ${peak.x.toFixed(2)} ${xUnit}`;
          ctx.font = '600 12px Manrope, system-ui, sans-serif';
          const w = ctx.measureText(text).width;
          let tx = px + 8;
          if (tx + w > chart.chartArea.right) tx = px - w - 8;
          const ty = peak.y >= 0 ? py - 10 : py + 18;
          ctx.fillStyle = c.text;
          ctx.fillText(text, tx, Math.min(Math.max(ty, chart.chartArea.top + 12), chart.chartArea.bottom - 4));
          ctx.restore();
        },
      };

      this.charts[key] = new Chart(el, {
        type: 'line',
        data: {
          datasets: [{
            data: points,
            borderColor: color,
            backgroundColor: color + '22',
            borderWidth: 2.5,
            pointRadius: 0,
            pointHoverRadius: 4,
            fill: 'origin',
            tension: 0,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: false,
          parsing: false,
          interaction: { mode: 'nearest', axis: 'x', intersect: false },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                title: (items) => `x = ${items[0].parsed.x.toFixed(2)} ${xUnit}`,
                label: (item) => `${item.parsed.y.toFixed(digits)} ${yUnit}`,
              },
            },
          },
          scales: {
            x: {
              type: 'linear',
              min: 0,
              max: points[points.length - 1].x,
              title: { display: true, text: `Distance along beam (${xUnit})`, color: c.mute, font: { weight: '600' } },
              grid: { color: c.grid },
              ticks: { color: c.mute, maxTicksLimit: 8 },
            },
            y: {
              title: { display: true, text: yTitle, color: c.mute, font: { weight: '600' } },
              grid: { color: (ctx) => (ctx.tick && ctx.tick.value === 0 ? c.mute : c.grid) },
              ticks: { color: c.mute, maxTicksLimit: 7 },
              grace: '12%',
            },
          },
        },
        plugins: [peakLabel],
      });
    }

    toImage(key) {
      return this.charts[key] ? this.charts[key].toBase64Image('image/png', 1) : null;
    }
  }

  window.chartManager = new ChartManager();
})();
