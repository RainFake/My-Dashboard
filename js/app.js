/* =========================================================
   STATE
   ========================================================= */
const App = {
  view: 'dashboard', range: '8w', loaded: false, loading: false, errors: {}, syncedAt: null,
  data: { todo: [], plan: [], request: [], std: null },
  f: {}, sort: {}, stdF: { q: '', state: 'all' },
};

const VIEWS = {
  dashboard: { title: 'Dashboard', eyebrow: 'Ringkasan Kinerja', n: '01' },
  todo:      { title: 'To-Do', eyebrow: 'Daftar Tugas', n: '02' },
  plan:      { title: 'Plan', eyebrow: 'Rencana Kerja', n: '03' },
  request:   { title: 'Request', eyebrow: 'Permintaan Masuk', n: '04' },
  standar:   { title: 'Monitoring Standar', eyebrow: 'Alat Standar Kalibrasi', n: '05' },
  settings:  { title: 'Pengaturan', eyebrow: 'Koneksi & Konfigurasi', n: '06' },
};
const RANGES = { '8w': '8 Minggu', '12w': '12 Minggu', '6m': '6 Bulan' };

/* =========================================================
   LOGIKA DOMAIN
   ========================================================= */
const isClosed = (t, o) => SCHEMAS[t].closed.includes(o.status);
const isDone = (t, o) => o.status === SCHEMAS[t].done;
const dueOf = (t, o) => parseDate(o[SCHEMAS[t].due]);
const isLate = (t, o) => { const d = dueOf(t, o); return !isClosed(t, o) && o.status !== 'Ditunda' && !!d && daysFrom(d) < 0; };

function buckets(range, back = 0) {
  const now = sod(new Date()), out = [];
  if (range === '6m') {
    for (let i = 5; i >= 0; i--) {
      const s = new Date(now.getFullYear(), now.getMonth() - i - 6 * back, 1);
      out.push({ s, e: new Date(s.getFullYear(), s.getMonth() + 1, 1), label: s.toLocaleDateString('id-ID', { month: 'short', year: '2-digit' }) });
    }
  } else {
    const n = range === '12w' ? 12 : 8;
    const mon = addDays(now, -((now.getDay() + 6) % 7));
    for (let i = n - 1; i >= 0; i--) {
      const s = addDays(mon, -7 * (i + n * back));
      out.push({ s, e: addDays(s, 7), label: s.getDate() + ' ' + s.toLocaleDateString('id-ID', { month: 'short' }) });
    }
  }
  return out;
}

/** Completion rate: item To-Do & Plan yang jatuh tempo di periode tsb (s.d. hari ini) yang sudah selesai. */
function completionSeries(bk) {
  const today = sod(new Date());
  const items = [...App.data.todo.map((o) => ['todo', o]), ...App.data.plan.map((o) => ['plan', o])];
  return bk.map((b) => {
    let tot = 0, done = 0;
    items.forEach(([t, o]) => {
      if (o.status === 'Ditunda') return;
      const d = dueOf(t, o) || parseDate(o.dibuat);
      if (!d || d < b.s || d >= b.e) return;
      const dn = isDone(t, o);
      if (d > today && !dn) return;
      tot++; if (dn) done++;
    });
    return { tot, done, rate: tot ? (done / tot) * 100 : null };
  });
}
function requestSeries(bk) {
  return bk.map((b) => {
    let inn = 0, out = 0;
    App.data.request.forEach((o) => {
      const m = parseDate(o.masuk); if (m && m >= b.s && m < b.e) inn++;
      const s = parseDate(o.selesai); if (s && s >= b.s && s < b.e && isClosed('request', o)) out++;
    });
    return { inn, out };
  });
}

function stdInfo() {
  const std = App.data.std; if (!std) return null;
  const st = Settings.get(), H = std.headers.map((h) => h.toLowerCase());
  let di = st.stdDueCol ? H.indexOf(st.stdDueCol.trim().toLowerCase()) : -1;
  if (di < 0) di = H.findIndex((h) => /jatuh\s*tempo|due|kalibrasi\s*(ber)?ikut|next\s*cal|re-?cal|berlaku|expir/.test(h));
  let ni = H.findIndex((h) => /nama/.test(h));
  if (ni < 0) ni = H.findIndex((h) => /standar|alat|instrumen|equipment|deskripsi/.test(h));
  if (ni < 0) ni = Math.min(1, H.length - 1);
  let ci = H.findIndex((h) => /kode|code|^id\b/.test(h));
  if (ci < 0) ci = 0;
  const rows = std.rows.map((r) => {
    const d = di >= 0 ? parseDate(r.cells[di], st.stdMDY) : null;
    const n = d ? daysFrom(d) : null;
    return { ...r, due: d, days: n, state: n == null ? 'none' : n < 0 ? 'late' : n <= 30 ? 'soon' : 'ok' };
  });
  return { ...std, di, ni, ci, rows };
}

/* =========================================================
   LOAD DATA
   ========================================================= */
async function loadAll() {
  App.loading = true; render();
  const st = Settings.get(), B = Store.backend();
  const jobs = {
    todo: B.list('todo'), plan: B.list('plan'), request: B.list('request'),
    std: st.mode === 'demo' || st.stdId ? B.loadStd() : Promise.resolve(null),
  };
  const keys = Object.keys(jobs);
  const res = await Promise.allSettled(Object.values(jobs));
  App.errors = {};
  let authLost = false;
  res.forEach((r, i) => {
    const k = keys[i];
    if (r.status === 'fulfilled') App.data[k] = r.value;
    else { App.errors[k] = r.reason.message; if (r.reason.auth) authLost = true; }
  });
  if (authLost) Auth.logout();
  App.loading = false; App.loaded = !authLost; App.syncedAt = new Date();
  render();
}
async function reload(k) {
  const B = Store.backend();
  try { App.data[k] = k === 'std' ? await B.loadStd() : await B.list(k); delete App.errors[k]; }
  catch (e) { App.errors[k] = e.message; if (e.auth) { Auth.logout(); App.loaded = false; } }
  App.syncedAt = new Date(); render();
}
function handleErr(e) {
  toast(e.message, 'err');
  if (e.auth) { Auth.logout(); App.loaded = false; render(); }
}
function invalidate() { SheetBackend.reset(); App.loaded = false; App.errors = {}; App.data = { todo: [], plan: [], request: [], std: null }; }

/* =========================================================
   ROUTER & SHELL
   ========================================================= */
function route() { const v = location.hash.slice(1); App.view = VIEWS[v] ? v : 'dashboard'; closeModal(); render(); window.scrollTo(0, 0); }

function render() {
  Charts.destroy();
  const v = VIEWS[App.view], st = Settings.get();
  $('#pageTitle').textContent = v.title;
  $('#eyebrow').innerHTML = `<span>N°${v.n}</span> ${esc(v.eyebrow)}`;
  document.title = v.title + ' · Work Monitor';
  renderNav(); renderSideFoot();
  $('#syncInfo').textContent = App.syncedAt ? 'Sinkron ' + App.syncedAt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '';
  $('#refreshBtn').hidden = App.view === 'settings';

  const el = $('#view');
  el.className = 'view view-' + App.view;
  if (App.view === 'settings') return renderSettings(el);
  if (st.mode === 'sheets' && !Auth.valid()) return renderConnect(el);
  if (!App.loaded) { el.innerHTML = `<div class="loading"><span class="spinner"></span>Memuat data…</div>`; if (!App.loading) loadAll(); return; }

  if (App.view === 'dashboard') renderDashboard(el);
  else if (App.view === 'standar') renderStandar(el);
  else renderModule(el, App.view);
}

function renderNav() {
  const si = App.loaded ? stdInfo() : null;
  const cnt = {
    todo: App.data.todo.filter((o) => !isClosed('todo', o)).length,
    plan: App.data.plan.filter((o) => !isClosed('plan', o)).length,
    request: App.data.request.filter((o) => !isClosed('request', o)).length,
    standar: si ? si.rows.filter((r) => r.state === 'late' || r.state === 'soon').length : 0,
  };
  $('#nav').innerHTML = Object.entries(VIEWS).map(([k, v]) => `
    <a href="#${k}" class="${App.view === k ? 'active' : ''}">
      <span class="n">${v.n}</span><span>${esc(v.title)}</span>
      ${App.loaded && cnt[k] ? `<span class="count ${k === 'standar' ? 'warn' : ''}">${cnt[k]}</span>` : ''}
    </a>`).join('');
}

function renderSideFoot() {
  const st = Settings.get();
  let html = `<div class="mode-tag">${st.mode === 'demo' ? 'Mode Demo' : 'Google Sheets'}</div>`;
  if (st.mode === 'sheets') {
    html += Auth.valid()
      ? `<div class="conn on"><span class="dot"></span>Terhubung</div><button class="link-btn" data-act="logout">Keluar</button>`
      : `<div class="conn"><span class="dot"></span>Belum masuk</div><button class="link-btn" data-act="login">Masuk dengan Google</button>`;
  } else {
    html += `<div class="conn demo"><span class="dot"></span>Data contoh lokal</div><a class="link-btn" href="#settings">Hubungkan spreadsheet</a>`;
  }
  $('#sideFoot').innerHTML = html;
}

function renderConnect(el) {
  const st = Settings.get();
  const ready = st.clientId && st.mainId;
  el.innerHTML = `
  <div class="connect">
    <div class="connect-mark">G</div>
    <h2>Hubungkan akun Google</h2>
    <p>Dashboard membaca dan menulis langsung ke spreadsheet Anda. Masuk dengan akun Google yang punya akses edit ke spreadsheet.</p>
    ${ready
      ? `<button class="btn primary lg" data-act="login">Masuk dengan Google ${ICON.arrow}</button>`
      : `<p class="warn-text">Client ID dan ID spreadsheet belum diisi.</p><a class="btn primary lg" href="#settings">Buka Pengaturan ${ICON.arrow}</a>`}
    <button class="link-btn" data-act="use-demo">atau coba Mode Demo dulu</button>
  </div>`;
}

function errBanner(keys) {
  const list = keys.filter((k) => App.errors[k]);
  if (!list.length) return '';
  const label = { todo: 'To-Do', plan: 'Plan', request: 'Request', std: 'Monitoring Standar' };
  return `<div class="banner err"><strong>Gagal memuat data</strong>${list.map((k) => `<div><span class="mono">${label[k]}</span> — ${esc(App.errors[k])}</div>`).join('')}</div>`;
}

/* =========================================================
   DASHBOARD
   ========================================================= */
function renderDashboard(el) {
  const { todo, plan, request } = App.data;
  const si = stdInfo();
  const h = new Date().getHours();
  const greet = h < 11 ? 'Selamat pagi' : h < 15 ? 'Selamat siang' : h < 18 ? 'Selamat sore' : 'Selamat malam';

  const tOpen = todo.filter((o) => !isClosed('todo', o)), tLate = todo.filter((o) => isLate('todo', o)), tDone = todo.filter((o) => isDone('todo', o));
  const pRun = plan.filter((o) => o.status === 'Berjalan'), pAct = plan.filter((o) => !isClosed('plan', o) && o.status !== 'Ditunda');
  const avgProg = pAct.length ? Math.round(sum(pAct.map((o) => +o.progress || 0)) / pAct.length) : 0;
  const rAct = request.filter((o) => !isClosed('request', o)), rDone = request.filter((o) => isClosed('request', o)), rLate = request.filter((o) => isLate('request', o));
  const sLate = si ? si.rows.filter((r) => r.state === 'late') : [], sSoon = si ? si.rows.filter((r) => r.state === 'soon') : [];

  const bk = buckets(App.range), pv = buckets(App.range, 1);
  const cs = completionSeries(bk), ps = completionSeries(pv);
  const cT = sum(cs.map((x) => x.tot)), cD = sum(cs.map((x) => x.done));
  const pT = sum(ps.map((x) => x.tot)), pD = sum(ps.map((x) => x.done));
  const rate = cT ? (cD / cT) * 100 : null, prate = pT ? (pD / pT) * 100 : null;
  const delta = rate != null && prate != null ? Math.round(rate - prate) : null;
  const rs = requestSeries(bk), rin = sum(rs.map((x) => x.inn)), rout = sum(rs.map((x) => x.out));
  const handled = rin ? Math.round((rout / rin) * 100) : null;

  // agenda: item terbuka dengan deadline <= 7 hari
  const agenda = [];
  ['todo', 'plan', 'request'].forEach((t) => App.data[t].forEach((o) => {
    if (isClosed(t, o) || o.status === 'Ditunda') return;
    const d = dueOf(t, o); if (!d) return;
    const n = daysFrom(d); if (n <= 7) agenda.push({ t, o, n });
  }));
  agenda.sort((a, b) => a.n - b.n);

  const kpi = (n, label, big, sub, flag, href) => `
    <a class="kpi" href="#${href}">
      <div class="kpi-top"><span class="kpi-n">${n}</span><span class="kpi-label">${label}</span><span class="kpi-go">${ICON.arrow}</span></div>
      <div class="kpi-num">${big}</div>
      <div class="kpi-sub">${sub}</div>
      <div class="kpi-flag ${flag ? 'on' : ''}">${flag || '&nbsp;'}</div>
    </a>`;

  el.innerHTML = `
  ${errBanner(['todo', 'plan', 'request', 'std'])}
  <div class="greet"><span class="serif-i">${greet}.</span> <span class="muted">${new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span></div>

  <section class="kpis">
    ${kpi('01', 'To-Do aktif', tOpen.length, `dari ${todo.length} tugas · <b>${tDone.length}</b> selesai`, tLate.length ? `${tLate.length} terlambat` : '', 'todo')}
    ${kpi('02', 'Plan berjalan', pRun.length, `rata-rata progres <b>${avgProg}%</b> · ${plan.length} total`, plan.filter((o) => isLate('plan', o)).length ? `${plan.filter((o) => isLate('plan', o)).length} lewat target` : '', 'plan')}
    ${kpi('03', 'Request aktif', rAct.length, `<b>${rDone.length}</b> ditangani · ${request.length} total`, rLate.length ? `${rLate.length} terlambat` : '', 'request')}
    ${kpi('04', 'Standar', si ? si.rows.length : '—', si ? `<b>${sSoon.length}</b> jatuh tempo ≤ 30 hari` : (App.errors.std ? 'gagal dimuat' : 'belum dihubungkan'), sLate.length ? `${sLate.length} lewat jatuh tempo` : '', 'standar')}
  </section>

  <div class="section-bar">
    <h3 class="section-title">Performa <em>keaktifan</em></h3>
    <div class="seg" role="tablist">${Object.entries(RANGES).map(([k, v]) => `<button class="${App.range === k ? 'on' : ''}" data-act="range" data-v="${k}">${v}</button>`).join('')}</div>
  </div>

  <section class="grid-hero">
    <div class="hero">
      <div class="hero-label">Completion rate · ${RANGES[App.range]}</div>
      <div class="hero-num">${rate == null ? '—' : Math.round(rate)}<span>%</span></div>
      <div class="hero-delta">${delta == null ? 'Belum ada pembanding periode sebelumnya' : `${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)} poin <span>vs ${RANGES[App.range].toLowerCase()} sebelumnya</span>`}</div>
      <div class="hero-rule"></div>
      <div class="hero-stats">
        <div><div class="hs-num">${cD}<small>/${cT}</small></div><div class="hs-label">To-Do & Plan selesai</div></div>
        <div><div class="hs-num">${rout}<small>/${rin}</small></div><div class="hs-label">Request ditangani</div></div>
        <div><div class="hs-num">${handled == null ? '—' : handled + '<small>%</small>'}</div><div class="hs-label">Rasio penanganan</div></div>
      </div>
    </div>
    <div class="card chart-card">
      <div class="card-head">
        <div><h4>Completion rate</h4><p>Item To-Do & Plan yang jatuh tempo pada periode tersebut dan sudah selesai</p></div>
      </div>
      <div class="chart-box">${Charts.ok() ? '<canvas id="chLine"></canvas>' : '<div class="empty">Library grafik gagal dimuat.</div>'}</div>
    </div>
  </section>

  <section class="grid-2">
    <div class="card chart-card">
      <div class="card-head">
        <div><h4>Request ditangani</h4><p>Request masuk dibanding yang diselesaikan / ditolak per periode</p></div>
        <div class="legend"><span><i class="sw ink"></i>Masuk</span><span><i class="sw grey"></i>Ditangani</span></div>
      </div>
      <div class="chart-box">${Charts.ok() ? '<canvas id="chBars"></canvas>' : '<div class="empty">Library grafik gagal dimuat.</div>'}</div>
    </div>
    <div class="card">
      <div class="card-head"><div><h4>Agenda & deadline</h4><p>Terlambat dan jatuh tempo dalam 7 hari</p></div><span class="badge-count">${agenda.length}</span></div>
      <ul class="agenda">
        ${agenda.slice(0, 8).map(({ t, o, n }) => `
          <li class="${n < 0 ? 'late' : ''}">
            <span class="tag">${SCHEMAS[t].title}</span>
            <a href="#${t}" class="ag-title">${esc(o.judul)}</a>
            <span class="ag-when">${relDays(n)}</span>
          </li>`).join('') || '<li class="empty-li">Tidak ada deadline dekat. Kerja bagus.</li>'}
      </ul>
      ${agenda.length > 8 ? `<div class="card-foot">+${agenda.length - 8} lainnya</div>` : ''}
    </div>
  </section>

  <section class="grid-2 even">
    <div class="card">
      <div class="card-head"><div><h4>Progres plan aktif</h4><p>Urut berdasarkan target terdekat</p></div><a class="more" href="#plan">Semua ${ICON.arrow}</a></div>
      <ul class="plist">
        ${pAct.sort((a, b) => (dueOf('plan', a) || 9e15) - (dueOf('plan', b) || 9e15)).slice(0, 6).map((o) => `
          <li>
            <div class="pl-top"><span class="pl-title">${esc(o.judul)}</span><span class="mono">${+o.progress || 0}%</span></div>
            <div class="bar"><i style="width:${Math.min(100, +o.progress || 0)}%"></i></div>
            <div class="pl-meta">${esc(o.periode || '')} · target ${fmtDate(o.target)}${isLate('plan', o) ? ' · <b class="red">lewat target</b>' : ''}</div>
          </li>`).join('') || '<li class="empty-li">Belum ada plan aktif.</li>'}
      </ul>
    </div>
    <div class="card">
      <div class="card-head"><div><h4>Standar perlu perhatian</h4><p>Lewat atau ≤ 30 hari menuju jatuh tempo</p></div><a class="more" href="#standar">Semua ${ICON.arrow}</a></div>
      ${!si ? `<div class="empty">${App.errors.std ? 'Gagal memuat spreadsheet standar.' : 'Spreadsheet standar belum dihubungkan.'} <a href="#settings">Pengaturan</a></div>`
        : si.di < 0 ? `<div class="empty">Kolom jatuh tempo tidak terdeteksi. Atur di <a href="#settings">Pengaturan</a>.</div>`
        : `<ul class="agenda">${[...sLate, ...sSoon].sort((a, b) => a.days - b.days).slice(0, 7).map((r) => `
          <li class="${r.state === 'late' ? 'late' : ''}">
            <span class="tag">${esc(r.cells[si.ci] || '')}</span>
            <span class="ag-title">${esc(r.cells[si.ni])}</span>
            <span class="ag-when">${r.days < 0 ? `Lewat ${-r.days} hari` : relDays(r.days)}</span>
          </li>`).join('') || '<li class="empty-li">Semua standar masih aman.</li>'}</ul>`}
    </div>
  </section>`;

  Charts.line($('#chLine'), bk.map((b) => b.label), cs);
  Charts.bars($('#chBars'), bk.map((b) => b.label), rs);
}

/* =========================================================
   MODUL To-Do / Plan / Request
   ========================================================= */
function cell(t, f, o) {
  const v = o[f.k];
  if (f.k === 'judul') return `<div class="c-title">${esc(v)}</div>${o.deskripsi ? `<div class="c-desc">${esc(o.deskripsi)}</div>` : ''}`;
  if (f.k === 'id') return `<span class="mono muted">${esc(v)}</span>`;
  if (f.k === 'status') return statusPill(t, o);
  if (f.k === 'prioritas') { const lv = { Tinggi: 3, Sedang: 2, Rendah: 1 }[v] || 0; return `<span class="prio p${lv}"><i></i><i></i><i></i>${esc(v)}</span>`; }
  if (f.k === 'progress') { const p = Math.min(100, +v || 0); return `<div class="pcell"><div class="bar"><i style="width:${p}%"></i></div><span class="mono">${p}%</span></div>`; }
  if (f.t === 'date' || f.t === 'created' || f.t === 'donedate') {
    if (!v) return '<span class="muted">—</span>';
    if (f.k === SCHEMAS[t].due && !isClosed(t, o) && o.status !== 'Ditunda') {
      const n = daysFrom(parseDate(v));
      return `<div>${fmtDate(v)}</div><div class="c-rel ${n < 0 ? 'red' : n <= 3 ? 'warn' : ''}">${relDays(n)}</div>`;
    }
    return fmtDate(v);
  }
  return esc(v);
}
function statusPill(t, o) {
  const s = o.status;
  let cls = 'open';
  if (isDone(t, o)) cls = 'done';
  else if (s === 'Ditolak' || s === 'Ditunda') cls = 'mute';
  else if (s === 'Proses' || s === 'Diproses' || s === 'Berjalan') cls = 'prog';
  return `<span class="pill ${cls}">${esc(s || '—')}</span>${isLate(t, o) ? '<span class="pill late">Terlambat</span>' : ''}`;
}

function filtered(t) {
  const s = SCHEMAS[t], f = App.f[t] || (App.f[t] = { q: '', status: 'all' });
  const so = App.sort[t] || { k: null, dir: 1 };
  let rows = App.data[t].slice();
  if (f.status === 'late') rows = rows.filter((o) => isLate(t, o));
  else if (f.status === 'open') rows = rows.filter((o) => !isClosed(t, o));
  else if (f.status !== 'all') rows = rows.filter((o) => o.status === f.status);
  if (f.q) { const q = f.q.toLowerCase(); rows = rows.filter((o) => s.fields.some((x) => String(o[x.k] || '').toLowerCase().includes(q))); }
  if (so.k) {
    const fd = s.fields.find((x) => x.k === so.k);
    const val = (o) => fd.t === 'date' ? (parseDate(o[so.k]) || new Date(8.64e15)).getTime() : fd.t === 'number' ? +o[so.k] || 0 : fd.k === 'prioritas' ? ({ Tinggi: 0, Sedang: 1, Rendah: 2 }[o[so.k]] ?? 3) : String(o[so.k] || '').toLowerCase();
    rows.sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * so.dir);
  } else {
    rows.sort((a, b) => (isClosed(t, a) - isClosed(t, b)) || ((dueOf(t, a) || 8.64e15) - (dueOf(t, b) || 8.64e15)));
  }
  return rows;
}

function renderModule(el, t) {
  const s = SCHEMAS[t], f = App.f[t] || (App.f[t] = { q: '', status: 'open' });
  const all = App.data[t];
  const statuses = s.fields.find((x) => x.k === 'status').o;
  const chips = [['open', 'Aktif', all.filter((o) => !isClosed(t, o)).length], ['all', 'Semua', all.length],
    ...statuses.map((x) => [x, x, all.filter((o) => o.status === x).length]),
    ['late', 'Terlambat', all.filter((o) => isLate(t, o)).length]];
  const cols = s.cols.map((k) => s.fields.find((x) => x.k === k));
  const so = App.sort[t] || {};

  el.innerHTML = `
  ${errBanner([t])}
  <div class="toolbar">
    <div class="chips">${chips.map(([k, l, n]) => `<button class="chip ${f.status === k ? 'on' : ''} ${k === 'late' && n ? 'chip-late' : ''}" data-act="chip" data-v="${esc(k)}">${esc(l)}<span>${n}</span></button>`).join('')}</div>
    <div class="tool-right">
      <label class="search">${ICON.search}<input id="q" type="search" placeholder="Cari ${s.title.toLowerCase()}…" value="${esc(f.q)}"></label>
      <button class="btn primary" data-act="add">${ICON.plus} Tambah ${s.title}</button>
    </div>
  </div>
  <div class="card table-card">
    <div class="table-wrap">
      <table class="tbl">
        <thead><tr>${cols.map((c) => `<th data-act="sort" data-v="${c.k}" class="${so.k === c.k ? 'sorted' : ''}">${esc(c.l)}${so.k === c.k ? (so.dir > 0 ? ' ↑' : ' ↓') : ''}</th>`).join('')}<th class="th-act"></th></tr></thead>
        <tbody id="tbody"></tbody>
      </table>
    </div>
    <div class="table-foot mono" id="tfoot"></div>
  </div>`;
  fillBody(t);
}

function fillBody(t) {
  const s = SCHEMAS[t], rows = filtered(t);
  const cols = s.cols.map((k) => s.fields.find((x) => x.k === k));
  $('#tbody').innerHTML = rows.map((o) => `
    <tr class="${isClosed(t, o) ? 'is-closed' : ''} ${isLate(t, o) ? 'is-late' : ''}">
      ${cols.map((c) => `<td class="td-${c.k}">${cell(t, c, o)}</td>`).join('')}
      <td class="td-act">
        ${!isClosed(t, o) ? `<button class="icon-btn" title="Tandai selesai" data-act="done" data-id="${esc(o.id)}">${ICON.check}</button>` : ''}
        <button class="icon-btn" title="Edit" data-act="edit" data-id="${esc(o.id)}">${ICON.edit}</button>
        <button class="icon-btn danger" title="Hapus" data-act="del" data-id="${esc(o.id)}">${ICON.trash}</button>
      </td>
    </tr>`).join('') || `<tr><td colspan="${cols.length + 1}" class="empty">Tidak ada data. ${App.data[t].length ? 'Coba ubah filter.' : 'Klik “Tambah” untuk mulai.'}</td></tr>`;
  $('#tfoot').textContent = `${rows.length} dari ${App.data[t].length} baris`;
}

/* ----- Form ----- */
function openForm(t, obj) {
  const s = SCHEMAS[t], isNew = !obj;
  const o = obj ? { ...obj } : {};
  if (isNew) s.fields.forEach((f) => { if (f.d != null) o[f.k] = f.d === '@today' ? todayISO() : f.d; });
  const editable = s.fields.filter((f) => !['id', 'created', 'donedate'].includes(f.t));

  const input = (f) => {
    const v = o[f.k] ?? '';
    const name = `name="${f.k}" ${f.req ? 'required' : ''}`;
    if (f.t === 'textarea') return `<textarea ${name} rows="3">${esc(v)}</textarea>`;
    if (f.t === 'select') return `<select ${name}>${f.o.map((x) => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('')}${v && !f.o.includes(v) ? `<option selected>${esc(v)}</option>` : ''}</select>`;
    if (f.t === 'date') { const d = parseDate(v); return `<input type="date" ${name} value="${d ? iso(d) : ''}">`; }
    if (f.t === 'number') return `<div class="range-row"><input type="range" min="${f.min}" max="${f.max}" step="5" value="${+v || 0}" data-mirror="${f.k}"><input type="number" ${name} min="${f.min}" max="${f.max}" value="${+v || 0}"></div>`;
    return `<input type="text" ${name} value="${esc(v)}" autocomplete="off">`;
  };

  openModal(`
    <form id="form" class="modal-form">
      <div class="modal-head">
        <div><div class="eyebrow"><span>${isNew ? 'Baru' : esc(o.id)}</span> ${s.title}</div><h3>${isNew ? 'Tambah ' + s.title : 'Edit ' + s.title}</h3></div>
        <button type="button" class="icon-btn" data-act="close" aria-label="Tutup">✕</button>
      </div>
      <div class="form-grid">
        ${editable.map((f) => `<label class="field ${f.t === 'textarea' || f.k === 'judul' ? 'full' : ''}"><span>${esc(f.l)}${f.req ? ' *' : ''}</span>${input(f)}</label>`).join('')}
      </div>
      ${!isNew ? `<div class="meta-row mono">Dibuat ${fmtDate(o.dibuat)}${o.selesai ? ' · Selesai ' + fmtDate(o.selesai) : ''}</div>` : ''}
      <div class="modal-foot">
        <button type="button" class="btn" data-act="close">Batal</button>
        <button type="submit" class="btn primary" id="saveBtn">Simpan</button>
      </div>
    </form>`);

  $$('[data-mirror]').forEach((r) => {
    const n = $(`[name="${r.dataset.mirror}"]`);
    r.oninput = () => { n.value = r.value; };
    n.oninput = () => { r.value = n.value; };
  });

  $('#form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    editable.forEach((f) => { o[f.k] = String(fd.get(f.k) ?? '').trim(); });
    if (t === 'plan') {
      o.progress = Math.max(0, Math.min(100, +o.progress || 0));
      if (o.progress >= 100 && o.status !== 'Selesai') o.status = 'Selesai';
      if (o.status === 'Selesai') o.progress = 100;
    }
    applyStatus(t, o);
    if (isNew) { o.id = genId(s.prefix, App.data[t]); o.dibuat = todayISO(); }
    const btn = $('#saveBtn'); btn.disabled = true; btn.textContent = 'Menyimpan…';
    try {
      const B = Store.backend();
      if (isNew) await B.add(t, o); else await B.update(t, o);
      closeModal();
      toast(isNew ? `${s.title} ditambahkan` : `${s.title} diperbarui`);
      await reload(t);
    } catch (err) { btn.disabled = false; btn.textContent = 'Simpan'; handleErr(err); }
  };
  setTimeout(() => { const first = $('#form input[type=text], #form textarea'); if (first) first.focus(); }, 50);
}

function applyStatus(t, o) {
  if (isClosed(t, o)) { if (!o.selesai) o.selesai = todayISO(); }
  else o.selesai = '';
}

async function quickDone(t, o) {
  const n = { ...o, status: SCHEMAS[t].done };
  if (t === 'plan') n.progress = 100;
  applyStatus(t, n);
  try { await Store.backend().update(t, n); toast(`“${o.judul}” ditandai selesai`); await reload(t); }
  catch (e) { handleErr(e); }
}
async function removeItem(t, o) {
  if (!confirm(`Hapus ${SCHEMAS[t].title} “${o.judul}”?\nBaris akan dihapus dari spreadsheet.`)) return;
  try { await Store.backend().remove(t, o); toast('Data dihapus'); await reload(t); }
  catch (e) { handleErr(e); }
}

/* =========================================================
   MONITORING STANDAR
   ========================================================= */
function renderStandar(el) {
  const si = stdInfo();
  if (!si) {
    el.innerHTML = `${errBanner(['std'])}<div class="card"><div class="empty big">Spreadsheet Monitoring Standar belum dihubungkan.<br><a class="btn primary" href="#settings">Buka Pengaturan ${ICON.arrow}</a></div></div>`;
    return;
  }
  const f = App.stdF;
  const cnt = { all: si.rows.length, late: si.rows.filter((r) => r.state === 'late').length, soon: si.rows.filter((r) => r.state === 'soon').length, ok: si.rows.filter((r) => r.state === 'ok').length };

  el.innerHTML = `
  ${errBanner(['std'])}
  <section class="std-strip">
    <div><div class="ss-num">${cnt.all}</div><div class="ss-label">Total standar</div></div>
    <div class="${cnt.late ? 'is-red' : ''}"><div class="ss-num">${cnt.late}</div><div class="ss-label">Lewat jatuh tempo</div></div>
    <div><div class="ss-num">${cnt.soon}</div><div class="ss-label">≤ 30 hari lagi</div></div>
    <div><div class="ss-num">${cnt.ok}</div><div class="ss-label">Aman</div></div>
    <div class="ss-src">
      <div class="ss-label">Sumber</div>
      ${si.tabs.length > 1 ? `<select id="stdTab">${si.tabs.map((x) => `<option ${x === si.tab ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select>` : `<div class="mono">${esc(si.tab)}</div>`}
      <div class="ss-hint">${si.di >= 0 ? `Jatuh tempo: <b>${esc(si.headers[si.di])}</b>` : '<span class="red">Kolom jatuh tempo belum terdeteksi</span>'}</div>
    </div>
  </section>
  <div class="toolbar">
    <div class="chips">${[['all', 'Semua'], ['late', 'Lewat'], ['soon', '≤ 30 hari'], ['ok', 'Aman']].map(([k, l]) => `<button class="chip ${f.state === k ? 'on' : ''} ${k === 'late' && cnt.late ? 'chip-late' : ''}" data-act="std-chip" data-v="${k}">${l}<span>${cnt[k]}</span></button>`).join('')}</div>
    <div class="tool-right">
      <label class="search">${ICON.search}<input id="stdQ" type="search" placeholder="Cari standar…" value="${esc(f.q)}"></label>
      <button class="btn primary" data-act="std-add">${ICON.plus} Tambah Standar</button>
    </div>
  </div>
  <div class="card table-card">
    <div class="table-wrap">
      <table class="tbl std">
        <thead><tr>${si.headers.map((h, i) => `<th class="${i === si.di ? 'th-due' : ''}">${esc(h)}</th>`).join('')}${si.di >= 0 ? '<th>Status tempo</th>' : ''}<th class="th-act"></th></tr></thead>
        <tbody id="stdBody"></tbody>
      </table>
    </div>
    <div class="table-foot mono" id="stdFoot"></div>
  </div>`;
  fillStd(si);
}

function fillStd(si) {
  si = si || stdInfo();
  const f = App.stdF, q = f.q.toLowerCase();
  let rows = si.rows;
  if (f.state !== 'all') rows = rows.filter((r) => r.state === f.state);
  if (q) rows = rows.filter((r) => r.cells.some((c) => c.toLowerCase().includes(q)));
  const badge = (r) => r.state === 'late' ? `<span class="pill late">Lewat ${-r.days} hari</span>` : r.state === 'soon' ? `<span class="pill prog">${relDays(r.days)}</span>` : r.state === 'ok' ? `<span class="pill open">Aman · ${r.days} hari</span>` : '<span class="muted">—</span>';
  $('#stdBody').innerHTML = rows.map((r) => `
    <tr class="${r.state === 'late' ? 'is-late' : ''}">
      ${r.cells.map((c, i) => `<td class="${i === si.ni ? 'c-strong' : ''}">${esc(c)}</td>`).join('')}
      ${si.di >= 0 ? `<td>${badge(r)}</td>` : ''}
      <td class="td-act"><button class="icon-btn" title="Edit" data-act="std-edit" data-row="${r._row}">${ICON.edit}</button></td>
    </tr>`).join('') || `<tr><td colspan="${si.headers.length + 2}" class="empty">Tidak ada data.</td></tr>`;
  $('#stdFoot').textContent = `${rows.length} dari ${si.rows.length} baris · tab “${si.tab}”`;
}

function openStdForm(row) {
  const si = stdInfo();
  const r = row ? si.rows.find((x) => x._row === row) : null;
  const cells = r ? r.cells.slice() : si.headers.map(() => '');
  const isDateCol = (h) => /tgl|tanggal|date|jatuh\s*tempo|due|kalibrasi\s*(ber)?ikut/i.test(h);
  openModal(`
    <form id="form" class="modal-form">
      <div class="modal-head">
        <div><div class="eyebrow"><span>${r ? 'Baris ' + r._row : 'Baru'}</span> Monitoring Standar</div><h3>${r ? 'Edit standar' : 'Tambah standar'}</h3></div>
        <button type="button" class="icon-btn" data-act="close" aria-label="Tutup">✕</button>
      </div>
      <div class="form-grid">
        ${si.headers.map((h, i) => `<label class="field"><span>${esc(h)}</span><input type="text" name="c${i}" value="${esc(cells[i])}" ${isDateCol(h) ? `placeholder="${Settings.get().stdMDY ? 'mm/dd/yyyy' : 'dd/mm/yyyy'}"` : ''} autocomplete="off"></label>`).join('')}
      </div>
      <div class="meta-row">Nilai ditulis apa adanya (seperti mengetik di spreadsheet) ke tab <b>${esc(si.tab)}</b>.</div>
      <div class="modal-foot">
        <button type="button" class="btn" data-act="close">Batal</button>
        <button type="submit" class="btn primary" id="saveBtn">Simpan</button>
      </div>
    </form>`);
  $('#form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const vals = si.headers.map((_, i) => String(fd.get('c' + i) ?? ''));
    if (!vals.some((v) => v.trim())) return toast('Isi minimal satu kolom', 'err');
    const btn = $('#saveBtn'); btn.disabled = true; btn.textContent = 'Menyimpan…';
    try {
      const B = Store.backend();
      if (r) await B.updateStd(si.tab, r._row, vals); else await B.addStd(si.tab, vals);
      closeModal(); toast(r ? 'Standar diperbarui' : 'Standar ditambahkan');
      await reload('std');
    } catch (err) { btn.disabled = false; btn.textContent = 'Simpan'; handleErr(err); }
  };
}

/* =========================================================
   PENGATURAN
   ========================================================= */
function renderSettings(el) {
  const st = Settings.get();
  const std = App.data.std;
  const origin = location.origin;
  el.innerHTML = `
  <div class="settings">
    <form id="setForm" class="card set-card">
      <div class="card-head"><div><h4>Sumber data</h4><p>Disimpan di browser ini saja</p></div></div>

      <div class="field full"><span>Mode</span>
        <div class="seg wide">
          <button type="button" class="${st.mode === 'demo' ? 'on' : ''}" data-act="mode" data-v="demo">Demo · data contoh</button>
          <button type="button" class="${st.mode === 'sheets' ? 'on' : ''}" data-act="mode" data-v="sheets">Google Sheets</button>
        </div>
      </div>

      <div class="${st.mode === 'sheets' ? '' : 'dim'}">
        <div class="set-group"><div class="set-n">A</div><div class="set-title">Akun Google</div></div>
        <label class="field full"><span>OAuth Client ID</span><input name="clientId" value="${esc(st.clientId)}" placeholder="xxxxxxxx.apps.googleusercontent.com" autocomplete="off"></label>

        <div class="set-group"><div class="set-n">B</div><div class="set-title">Spreadsheet To-Do · Plan · Request</div></div>
        <label class="field full"><span>ID atau URL spreadsheet</span><input name="mainId" value="${esc(st.mainId)}" placeholder="https://docs.google.com/spreadsheets/d/…" autocomplete="off"></label>
        <p class="hint">Tab <b>ToDo</b>, <b>Plan</b>, dan <b>Request</b> beserta header-nya dibuat otomatis bila belum ada.</p>

        <div class="set-group"><div class="set-n">C</div><div class="set-title">Spreadsheet Monitoring Standar</div></div>
        <label class="field full"><span>ID atau URL spreadsheet</span><input name="stdId" value="${esc(st.stdId)}" placeholder="https://docs.google.com/spreadsheets/d/…" autocomplete="off"></label>
        <div class="form-grid tight">
          <label class="field"><span>Nama tab</span><input name="stdTab" list="dlTabs" value="${esc(st.stdTab)}" placeholder="kosong = tab pertama"></label>
          <label class="field"><span>Baris header</span><input name="stdHeaderRow" type="number" min="1" value="${esc(st.stdHeaderRow)}"></label>
          <label class="field"><span>Kolom jatuh tempo</span><input name="stdDueCol" list="dlCols" value="${esc(st.stdDueCol)}" placeholder="kosong = deteksi otomatis"></label>
          <label class="field"><span>Format tanggal</span><select name="stdMDY"><option value="0" ${!st.stdMDY ? 'selected' : ''}>DD/MM/YYYY</option><option value="1" ${st.stdMDY ? 'selected' : ''}>MM/DD/YYYY</option></select></label>
        </div>
        <datalist id="dlTabs">${(std ? std.tabs : []).map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
        <datalist id="dlCols">${(std ? std.headers : []).map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
      </div>

      <div class="modal-foot">
        ${st.mode === 'sheets' ? `<button type="button" class="btn" data-act="test">Tes koneksi</button>` : `<button type="button" class="btn" data-act="reset-demo">Reset data demo</button>`}
        <button type="submit" class="btn primary">Simpan pengaturan</button>
      </div>
      <div id="testOut"></div>
    </form>

    <aside class="card guide">
      <div class="card-head"><div><h4>Setup singkat</h4><p>Sekali saja, ±10 menit</p></div></div>
      <ol>
        <li>Buka <b>console.cloud.google.com</b>, buat project baru.</li>
        <li>Aktifkan <b>Google Sheets API</b> (APIs &amp; Services → Library).</li>
        <li><b>OAuth consent screen</b>: tipe <i>External</i>, isi nama aplikasi, lalu tambahkan email Anda di <i>Test users</i>.</li>
        <li><b>Credentials → Create credentials → OAuth client ID</b>, tipe <i>Web application</i>.</li>
        <li>Di <i>Authorized JavaScript origins</i> masukkan:<code>${esc(origin)}</code></li>
        <li>Salin Client ID ke kolom <b>A</b>, isi ID spreadsheet di <b>B</b> &amp; <b>C</b>, lalu simpan.</li>
        <li>Pilih mode <b>Google Sheets</b>, lalu klik <b>Masuk dengan Google</b>.</li>
      </ol>
      ${location.protocol === 'file:' ? '<div class="banner err">Halaman dibuka sebagai file lokal. Login Google tidak berjalan di <code>file://</code>. Gunakan GitHub Pages atau localhost.</div>' : ''}
      <p class="hint">Panduan lengkap ada di <b>README.md</b>.</p>
    </aside>
  </div>`;

  $('#setForm').onsubmit = (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const prev = Settings.get();
    const next = {
      clientId: String(fd.get('clientId') || '').trim(),
      mainId: extractSheetId(fd.get('mainId')),
      stdId: extractSheetId(fd.get('stdId')),
      stdTab: String(fd.get('stdTab') || '').trim(),
      stdHeaderRow: Math.max(1, +fd.get('stdHeaderRow') || 1),
      stdDueCol: String(fd.get('stdDueCol') || '').trim(),
      stdMDY: fd.get('stdMDY') === '1',
    };
    Settings.set(next);
    if (prev.clientId !== next.clientId) Auth.logout();
    invalidate();
    toast('Pengaturan disimpan');
    render();
  };
}

async function testConnection() {
  const out = $('#testOut');
  const st = Settings.get();
  out.innerHTML = '<div class="banner"><span class="spinner"></span> Mengecek…</div>';
  try {
    if (!Auth.valid()) await Auth.login();
    const lines = [];
    if (st.mainId) { const m = await GS.meta(st.mainId); lines.push(`✓ Utama: <b>${esc(m.properties.title)}</b> (${m.sheets.length} tab)`); } else lines.push('— Spreadsheet utama belum diisi');
    if (st.stdId) { const m = await GS.meta(st.stdId); lines.push(`✓ Standar: <b>${esc(m.properties.title)}</b> · tab: ${m.sheets.map((s) => esc(s.properties.title)).join(', ')}`); } else lines.push('— Spreadsheet standar belum diisi');
    out.innerHTML = `<div class="banner ok">${lines.join('<br>')}</div>`;
    renderSideFoot();
  } catch (e) {
    out.innerHTML = `<div class="banner err">${esc(e.message)}</div>`;
  }
}

/* =========================================================
   MODAL
   ========================================================= */
function openModal(html) { $('#modalBody').innerHTML = html; $('#modal').hidden = false; document.body.classList.add('modal-open'); }
function closeModal() { $('#modal').hidden = true; $('#modalBody').innerHTML = ''; document.body.classList.remove('modal-open'); }

/* =========================================================
   EVENT
   ========================================================= */
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) { if (e.target.id === 'modal') closeModal(); return; }
  const act = b.dataset.act, v = b.dataset.v, t = App.view;
  const find = () => App.data[t].find((o) => o.id === b.dataset.id);

  switch (act) {
    case 'close': closeModal(); break;
    case 'range': App.range = v; render(); break;
    case 'chip': App.f[t].status = v; render(); break;
    case 'sort': {
      const so = App.sort[t] || {};
      App.sort[t] = so.k === v ? (so.dir === 1 ? { k: v, dir: -1 } : {}) : { k: v, dir: 1 };
      render(); break;
    }
    case 'add': openForm(t); break;
    case 'edit': openForm(t, find()); break;
    case 'done': b.disabled = true; await quickDone(t, find()); break;
    case 'del': await removeItem(t, find()); break;
    case 'std-chip': App.stdF.state = v; render(); break;
    case 'std-add': openStdForm(); break;
    case 'std-edit': openStdForm(+b.dataset.row); break;
    case 'login':
      try { await Auth.login(); toast('Berhasil masuk'); App.loaded = false; render(); }
      catch (err) { toast(err.message, 'err'); }
      break;
    case 'logout': Auth.logout(); invalidate(); toast('Anda telah keluar'); render(); break;
    case 'use-demo': Settings.set({ mode: 'demo' }); invalidate(); render(); break;
    case 'mode': Settings.set({ mode: v }); invalidate(); render(); break;
    case 'test': await testConnection(); break;
    case 'reset-demo':
      if (confirm('Kembalikan data demo ke kondisi awal?')) { DemoBackend.reset(); invalidate(); toast('Data demo direset'); render(); }
      break;
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'q') { App.f[App.view].q = e.target.value; fillBody(App.view); }
  if (e.target.id === 'stdQ') { App.stdF.q = e.target.value; fillStd(); }
});
document.addEventListener('change', async (e) => {
  if (e.target.id === 'stdTab') { Settings.set({ stdTab: e.target.value, stdDueCol: '' }); SheetBackend.reset(); await reload('std'); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) closeModal(); });

$('#refreshBtn').addEventListener('click', () => { SheetBackend.reset(); App.loaded = false; render(); });
window.addEventListener('hashchange', route);

/* =========================================================
   START
   ========================================================= */
Auth.restore();
Charts.setup();
route();
