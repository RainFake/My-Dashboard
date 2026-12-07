/* Grafik monokrom (Chart.js). Satu sumbu Y per grafik, garis tipis, tooltip saat hover. */
const INK = '#0b0b0b', GREY = '#a3a39c', GRID = '#ebebe5', MUTED = '#6f6f6a', PAPER = '#ffffff';

const Charts = {
  list: [],
  destroy() { this.list.forEach((c) => c.destroy()); this.list = []; },
  ok() { return typeof window.Chart !== 'undefined'; },

  setup() {
    if (!this.ok()) return;
    Chart.defaults.font.family = "'Inter Tight', system-ui, sans-serif";
    Chart.defaults.font.size = 12;
    Chart.defaults.color = MUTED;
  },

  tooltip(extra = {}) {
    return {
      backgroundColor: INK, titleColor: '#fff', bodyColor: '#e8e8e2',
      titleFont: { family: "'JetBrains Mono', monospace", size: 11, weight: '500' },
      bodyFont: { size: 12 }, padding: 12, cornerRadius: 4, boxPadding: 6,
      usePointStyle: true, caretSize: 5, ...extra,
    };
  },

  axes(yOpts = {}) {
    return {
      x: { grid: { display: false }, border: { color: INK }, ticks: { font: { family: "'JetBrains Mono', monospace", size: 10.5 } } },
      y: { beginAtZero: true, grid: { color: GRID }, border: { display: false }, ticks: { padding: 8 }, ...yOpts },
    };
  },

  /** Completion rate per periode (1 seri). series = [{rate,done,tot}] */
  line(canvas, labels, series) {
    if (!this.ok() || !canvas) return;
    const ctx = canvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, canvas.parentElement.clientHeight || 260);
    g.addColorStop(0, 'rgba(11,11,11,0.10)'); g.addColorStop(1, 'rgba(11,11,11,0)');
    this.list.push(new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          label: 'Completion rate', data: series.map((s) => (s.rate == null ? null : Math.round(s.rate))),
          borderColor: INK, borderWidth: 2, cubicInterpolationMode: 'monotone', fill: 'origin', backgroundColor: g,
          pointRadius: 4, pointHoverRadius: 6, pointBackgroundColor: INK, pointBorderColor: PAPER, pointBorderWidth: 2,
          pointHitRadius: 14, spanGaps: false,
        }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: this.tooltip({
            displayColors: false,
            callbacks: {
              label: (c) => {
                const s = series[c.dataIndex];
                return s.rate == null ? 'Tidak ada item jatuh tempo' : `${Math.round(s.rate)}%  ·  ${s.done} dari ${s.tot} selesai`;
              },
            },
          }),
        },
        scales: this.axes({ max: 100, ticks: { stepSize: 25, padding: 8, callback: (v) => v + '%' } }),
      },
    }));
  },

  /** Request masuk vs ditangani (2 seri, batang berdampingan). */
  bars(canvas, labels, series) {
    if (!this.ok() || !canvas) return;
    const common = { borderRadius: { topLeft: 4, topRight: 4 }, borderSkipped: 'bottom', barPercentage: 0.86, categoryPercentage: 0.62, borderColor: PAPER, borderWidth: { left: 1, right: 1 } };
    this.list.push(new Chart(canvas, {
      type: 'bar',
      data: {
        labels,
        datasets: [
          { label: 'Masuk', data: series.map((s) => s.inn), backgroundColor: INK, hoverBackgroundColor: '#2c2c2a', ...common },
          { label: 'Ditangani', data: series.map((s) => s.out), backgroundColor: GREY, hoverBackgroundColor: '#8a8a83', ...common },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { display: false }, tooltip: this.tooltip({ callbacks: { label: (c) => ` ${c.dataset.label}: ${c.raw} request` } }) },
        scales: this.axes({ ticks: { precision: 0, padding: 8 } }),
      },
    }));
  },
};
