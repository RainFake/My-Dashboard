/* =========================================================
   PENGATURAN (disimpan di localStorage browser)
   ========================================================= */
const Settings = {
  key: 'wm_settings',
  defaults: { mode: 'demo', clientId: '', mainId: '', stdId: '', stdTab: '', stdHeaderRow: 1, stdDueCol: '', stdMDY: false },
  get() { try { return { ...this.defaults, ...JSON.parse(localStorage.getItem(this.key) || '{}') }; } catch { return { ...this.defaults }; } },
  set(p) { localStorage.setItem(this.key, JSON.stringify({ ...this.get(), ...p })); },
};

/* =========================================================
   LOGIN GOOGLE (Google Identity Services – token OAuth)
   ========================================================= */
class AuthError extends Error {
  constructor() { super('Sesi Google belum aktif atau sudah kedaluwarsa. Silakan masuk lagi.'); this.auth = true; }
}

const Auth = {
  token: null, exp: 0,
  restore() {
    try {
      const s = JSON.parse(sessionStorage.getItem('wm_tok') || 'null');
      if (s && s.exp > Date.now() + 60000) { this.token = s.token; this.exp = s.exp; }
    } catch { /* abaikan */ }
  },
  valid() { return !!this.token && Date.now() < this.exp - 60000; },
  async ready() {
    for (let i = 0; i < 60 && !(window.google && google.accounts && google.accounts.oauth2); i++) await sleep(100);
    if (!(window.google && google.accounts && google.accounts.oauth2)) throw new Error('Library Google Identity gagal dimuat. Periksa koneksi internet.');
  },
  async login() {
    const cid = Settings.get().clientId;
    if (!cid) throw new Error('OAuth Client ID belum diisi di menu Pengaturan.');
    await this.ready();
    return new Promise((resolve, reject) => {
      const client = google.accounts.oauth2.initTokenClient({
        client_id: cid,
        scope: APP.scope,
        callback: (r) => {
          if (r.error) return reject(new Error(r.error_description || r.error));
          this.token = r.access_token;
          this.exp = Date.now() + (r.expires_in || 3600) * 1000;
          sessionStorage.setItem('wm_tok', JSON.stringify({ token: this.token, exp: this.exp }));
          resolve();
        },
        error_callback: (e) => reject(new Error(e && e.type === 'popup_closed' ? 'Jendela login ditutup.' : (e && (e.message || e.type)) || 'Login gagal.')),
      });
      client.requestAccessToken();
    });
  },
  logout() {
    if (this.token && window.google && google.accounts && google.accounts.oauth2) google.accounts.oauth2.revoke(this.token, () => {});
    this.token = null; this.exp = 0;
    sessionStorage.removeItem('wm_tok');
  },
};

/* =========================================================
   GOOGLE SHEETS API v4 (REST)
   ========================================================= */
const GS = {
  base: 'https://sheets.googleapis.com/v4/spreadsheets/',
  async req(path, opt = {}) {
    if (!Auth.valid()) throw new AuthError();
    const r = await fetch(this.base + path, {
      method: opt.method || 'GET',
      headers: { Authorization: 'Bearer ' + Auth.token, 'Content-Type': 'application/json' },
      body: opt.body ? JSON.stringify(opt.body) : undefined,
    });
    if (r.status === 401) { Auth.logout(); throw new AuthError(); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = (j.error && j.error.message) || 'HTTP ' + r.status;
      if (r.status === 404) throw new Error('Spreadsheet tidak ditemukan. Periksa ID-nya. (' + msg + ')');
      if (r.status === 403) throw new Error('Akses ditolak. Pastikan akun Google Anda punya akses edit ke spreadsheet dan Google Sheets API sudah diaktifkan. (' + msg + ')');
      throw new Error(msg);
    }
    return j;
  },
  q(sheet) { return "'" + String(sheet).replace(/'/g, "''") + "'"; },
  meta(id) { return this.req(id + '?fields=properties.title,sheets.properties(sheetId,title)'); },
  get(id, range) { return this.req(id + '/values/' + encodeURIComponent(range) + '?valueRenderOption=FORMATTED_VALUE').then((j) => j.values || []); },
  put(id, range, values, input = 'RAW') {
    return this.req(id + '/values/' + encodeURIComponent(range) + '?valueInputOption=' + input, { method: 'PUT', body: { values } });
  },
  append(id, sheet, values, input = 'RAW') {
    return this.req(id + '/values/' + encodeURIComponent(this.q(sheet) + '!A1') + ':append?valueInputOption=' + input + '&insertDataOption=INSERT_ROWS', { method: 'POST', body: { values } });
  },
  batch(id, requests) { return this.req(id + ':batchUpdate', { method: 'POST', body: { requests } }); },
};

const strip = (o) => { const r = {}; for (const k in o) if (k[0] !== '_') r[k] = o[k]; return r; };

/* =========================================================
   BACKEND: GOOGLE SHEETS
   ========================================================= */
const SheetBackend = {
  props: {},   // cache daftar tab per spreadsheet
  heads: {},   // posisi kolom per modul
  reset() { this.props = {}; this.heads = {}; },

  mainId() {
    const id = Settings.get().mainId;
    if (!id) throw new Error('ID Spreadsheet To-Do/Plan/Request belum diisi di Pengaturan.');
    return id;
  },
  async tabs(id) {
    if (!this.props[id]) { const m = await GS.meta(id); this.props[id] = m.sheets.map((s) => s.properties); }
    return this.props[id];
  },
  async ensure(t) {
    const s = SCHEMAS[t], id = this.mainId();
    const props = await this.tabs(id);
    let p = props.find((x) => x.title === s.sheet);
    if (!p) {
      const r = await GS.batch(id, [{ addSheet: { properties: { title: s.sheet, gridProperties: { frozenRowCount: 1 } } } }]);
      p = r.replies[0].addSheet.properties;
      props.push(p);
      await GS.put(id, GS.q(s.sheet) + '!A1', [s.fields.map((f) => f.l)]);
    }
    return p;
  },

  async list(t) {
    const s = SCHEMAS[t], id = this.mainId();
    const p = await this.ensure(t);
    const vals = await GS.get(id, GS.q(s.sheet));
    let head = (vals[0] || []).map((h) => String(h).trim().toLowerCase());
    const missing = s.fields.filter((f) => !head.includes(f.l.toLowerCase()));
    if (missing.length) {
      await GS.put(id, GS.q(s.sheet) + '!' + colLetter(head.length + 1) + '1', [missing.map((f) => f.l)]);
      head = head.concat(missing.map((f) => f.l.toLowerCase()));
    }
    const idx = s.fields.map((f) => head.indexOf(f.l.toLowerCase()));
    this.heads[t] = { idx, len: head.length, sheetId: p.sheetId };
    return vals.slice(1)
      .map((row, i) => {
        const o = { _row: i + 2 };
        s.fields.forEach((f, j) => { o[f.k] = row[idx[j]] != null ? String(row[idx[j]]) : ''; });
        return o;
      })
      .filter((o) => o.id || o.judul);
  },

  toRow(t, o, base = []) {
    const s = SCHEMAS[t], h = this.heads[t];
    const arr = [...base];
    while (arr.length < h.len) arr.push('');
    s.fields.forEach((f, j) => {
      let v = o[f.k] ?? '';
      if (f.t === 'number' && v !== '') v = Number(v);
      arr[h.idx[j]] = v;
    });
    return arr;
  },
  async verify(t, o) {
    const s = SCHEMAS[t], id = this.mainId();
    if (!this.heads[t]) await this.list(t);
    const cur = (await GS.get(id, GS.q(s.sheet) + '!' + o._row + ':' + o._row))[0] || [];
    if (String(cur[this.heads[t].idx[0]] || '') !== o.id) throw new Error('Data di spreadsheet sudah berubah. Klik "Muat ulang" lalu coba lagi.');
    return cur;
  },

  async add(t, o) {
    if (!this.heads[t]) await this.list(t);
    await GS.append(this.mainId(), SCHEMAS[t].sheet, [this.toRow(t, o)]);
  },
  async update(t, o) {
    const cur = await this.verify(t, o);
    await GS.put(this.mainId(), GS.q(SCHEMAS[t].sheet) + '!A' + o._row, [this.toRow(t, o, cur)]);
  },
  async remove(t, o) {
    await this.verify(t, o);
    await GS.batch(this.mainId(), [{ deleteDimension: { range: { sheetId: this.heads[t].sheetId, dimension: 'ROWS', startIndex: o._row - 1, endIndex: o._row } } }]);
  },

  /* ----- Monitoring Standar (spreadsheet terpisah, kolom bebas) ----- */
  async loadStd() {
    const st = Settings.get();
    if (!st.stdId) throw new Error('ID Spreadsheet Monitoring Standar belum diisi di Pengaturan.');
    const props = await this.tabs(st.stdId);
    const tab = st.stdTab && props.some((p) => p.title === st.stdTab) ? st.stdTab : props[0].title;
    const vals = await GS.get(st.stdId, GS.q(tab));
    const hr = Math.max(1, +st.stdHeaderRow || 1);
    const width = Math.max(0, ...vals.map((r) => r.length));
    const raw = vals[hr - 1] || [];
    const headers = Array.from({ length: width }, (_, i) => String(raw[i] || '').trim() || 'Kolom ' + colLetter(i + 1));
    const rows = vals.slice(hr)
      .map((r, i) => ({ _row: hr + i + 1, cells: Array.from({ length: width }, (_, j) => (r[j] != null ? String(r[j]) : '')) }))
      .filter((r) => r.cells.some((c) => c.trim()));
    return { tab, tabs: props.map((p) => p.title), headers, rows, headerRow: hr };
  },
  async addStd(tab, cells) { await GS.append(Settings.get().stdId, tab, [cells], 'USER_ENTERED'); },
  async updateStd(tab, row, cells) { await GS.put(Settings.get().stdId, GS.q(tab) + '!A' + row, [cells], 'USER_ENTERED'); },
};

/* =========================================================
   BACKEND: MODE DEMO (data contoh di browser)
   ========================================================= */
const DemoBackend = {
  k: (t) => 'wm_demo_' + t,
  init() {
    if (localStorage.getItem('wm_demo_seeded')) return;
    const d = seedDemo();
    for (const t in d) localStorage.setItem(this.k(t), JSON.stringify(d[t]));
    localStorage.setItem('wm_demo_seeded', '1');
  },
  read(t) { this.init(); return JSON.parse(localStorage.getItem(this.k(t)) || '[]'); },
  write(t, v) { localStorage.setItem(this.k(t), JSON.stringify(v)); },
  async list(t) { return this.read(t).map((o, i) => ({ ...o, _row: i + 2 })); },
  async add(t, o) { const a = this.read(t); a.push(strip(o)); this.write(t, a); },
  async update(t, o) {
    const a = this.read(t), i = a.findIndex((x) => x.id === o.id);
    if (i < 0) throw new Error('Data tidak ditemukan.');
    a[i] = strip(o); this.write(t, a);
  },
  async remove(t, o) { this.write(t, this.read(t).filter((x) => x.id !== o.id)); },
  async loadStd() {
    this.init();
    const s = JSON.parse(localStorage.getItem(this.k('std')));
    return { tab: s.tab, tabs: [s.tab], headers: s.headers, rows: s.rows.map((c, i) => ({ _row: i + 2, cells: c })), headerRow: 1 };
  },
  async addStd(tab, cells) { const s = JSON.parse(localStorage.getItem(this.k('std'))); s.rows.push(cells); this.write('std', s); },
  async updateStd(tab, row, cells) { const s = JSON.parse(localStorage.getItem(this.k('std'))); s.rows[row - 2] = cells; this.write('std', s); },
  reset() { ['todo', 'plan', 'request', 'std'].forEach((t) => localStorage.removeItem(this.k(t))); localStorage.removeItem('wm_demo_seeded'); },
};

const Store = { backend() { return Settings.get().mode === 'sheets' ? SheetBackend : DemoBackend; } };

/* =========================================================
   DATA CONTOH
   ========================================================= */
function seedDemo() {
  let a = 20261207;
  const R = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ri = (x, y) => x + Math.floor(R() * (y - x + 1));
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const T = sod(new Date());
  const yymmdd = (d) => iso(d).slice(2).replace(/-/g, '');
  const dmy = (d) => pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();

  const todoTitles = ['Kalibrasi timbangan analitik Lab A', 'Verifikasi termometer digital', 'Update sertifikat pressure gauge', 'Review perhitungan ketidakpastian', 'Input hasil kalibrasi ke sistem', 'Cek suhu & kelembapan ruang lab', 'Siapkan dokumen audit ISO/IEC 17025', 'Kalibrasi pipet volumetrik', 'Rekap jadwal kalibrasi bulan depan', 'Revisi template laporan kalibrasi', 'Intermediate check anak timbangan', 'Validasi metode kalibrasi caliper', 'Arsip sertifikat ke folder QA', 'Kalibrasi multimeter standar', 'Cek drift data logger suhu', 'Uji banding antar-laboratorium'];
  const todo = [];
  for (let i = 0; i < 46; i++) {
    const age = ri(0, 82), c = addDays(T, -age), dl = addDays(c, ri(1, 10));
    const pDone = daysFrom(dl) < -14 ? 0.97 : 0.6 + 0.32 * (1 - age / 82);
    let status = 'Belum', sel = '';
    if (dl < T) {
      if (R() < pDone) { status = 'Selesai'; const sd = addDays(dl, -ri(0, 3)); sel = iso(sd < c ? c : sd); }
      else status = R() < 0.5 ? 'Proses' : 'Belum';
    } else {
      const r = R();
      status = r < 0.28 ? 'Selesai' : r < 0.6 ? 'Proses' : 'Belum';
      if (status === 'Selesai') sel = iso(addDays(T, -ri(0, Math.min(age, 2))));
    }
    todo.push({ id: `TD-${yymmdd(c)}-${String(i).padStart(3, '0')}`, judul: pick(todoTitles), deskripsi: '', prioritas: pick(['Tinggi', 'Sedang', 'Sedang', 'Rendah']), status, deadline: iso(dl), dibuat: iso(c), selesai: sel });
  }

  const plan = [
    { judul: 'Penyusunan program kalibrasi tahunan 2027', periode: 'Tahunan', m: -40, t: 25, p: 70, s: 'Berjalan' },
    { judul: 'Digitalisasi rekaman kalibrasi', periode: 'Kuartal', m: -60, t: 30, p: 55, s: 'Berjalan' },
    { judul: 'Persiapan surveilen akreditasi', periode: 'Bulanan', m: -20, t: 12, p: 40, s: 'Berjalan' },
    { judul: 'Pelatihan teknisi baru – metode massa', periode: 'Bulanan', m: -50, t: -10, p: 100, s: 'Selesai' },
    { judul: 'Evaluasi supplier jasa kalibrasi eksternal', periode: 'Kuartal', m: 5, t: 60, p: 0, s: 'Rencana' },
    { judul: 'Pengadaan standar suhu baru', periode: 'Kuartal', m: -30, t: 45, p: 15, s: 'Ditunda' },
    { judul: 'Review prosedur penanganan alat tidak sesuai', periode: 'Mingguan', m: -12, t: -3, p: 80, s: 'Berjalan' },
  ].map((x, i) => ({ id: `PL-${yymmdd(addDays(T, x.m))}-${String(i).padStart(3, '0')}`, judul: x.judul, deskripsi: '', periode: x.periode, mulai: iso(addDays(T, x.m)), target: iso(addDays(T, x.t)), progress: x.p, status: x.s, dibuat: iso(addDays(T, x.m - 2)), selesai: x.s === 'Selesai' ? iso(addDays(T, x.t - 1)) : '' }));

  const reqTitles = ['Kalibrasi ulang thermohygrometer', 'Permintaan sertifikat salinan', 'Cek akurasi timbangan produksi', 'Kalibrasi torque wrench', 'Verifikasi oven pengering', 'Kalibrasi pH meter QC', 'Pengecekan manometer boiler', 'Kalibrasi micrometer workshop'];
  const people = ['Produksi – Andi', 'QC – Sari', 'Maintenance – Budi', 'R&D – Dewi', 'Gudang – Rizal', 'QA – Lina'];
  const request = [];
  for (let i = 0; i < 38; i++) {
    const age = ri(0, 84), m = addDays(T, -age), dl = addDays(m, ri(3, 14));
    let status = 'Masuk', sel = '';
    if (age > 4 && R() < 0.86) { status = R() < 0.9 ? 'Selesai' : 'Ditolak'; const sd = addDays(m, ri(1, 10)); sel = iso(sd > T ? T : sd); }
    else status = R() < 0.55 ? 'Diproses' : 'Masuk';
    request.push({ id: `RQ-${yymmdd(m)}-${String(i).padStart(3, '0')}`, judul: pick(reqTitles), peminta: pick(people), deskripsi: '', prioritas: pick(['Tinggi', 'Sedang', 'Rendah']), status, masuk: iso(m), deadline: iso(dl), selesai: sel, catatan: '' });
  }

  const stdNames = [['Anak timbangan kelas E2', 'Mettler Toledo', 'Laboratorium Massa'], ['Termometer standar SPRT', 'Fluke 5615', 'Lab Suhu'], ['Pressure calibrator', 'Druck DPI 620', 'Lab Tekanan'], ['Gauge block set', 'Mitutoyo', 'Lab Dimensi'], ['Multimeter standar 8½ digit', 'Keysight 3458A', 'Lab Listrik'], ['Thermohygrometer referensi', 'Vaisala HM40', 'Lab Suhu'], ['Dead weight tester', 'Budenberg 580', 'Lab Tekanan'], ['Stopwatch standar', 'Casio HS-80TW', 'Lab Waktu'], ['Torque calibrator', 'Norbar TTi', 'Lab Gaya'], ['Volumetric flask set', 'Duran', 'Lab Volume'], ['Dry block calibrator', 'Fluke 9142', 'Lab Suhu'], ['Caliper referensi', 'Mitutoyo 500', 'Lab Dimensi'], ['Timbangan analitik referensi', 'Sartorius Cubis', 'Laboratorium Massa'], ['Tachometer standar', 'Ono Sokki', 'Lab Putaran']];
  const offsets = [-28, -6, 4, 12, 19, 27, 41, 58, 73, 96, 120, 150, 210, 290];
  const std = {
    tab: 'Daftar Standar',
    headers: ['No', 'Kode', 'Nama Standar', 'Merek / Tipe', 'No. Seri', 'Tgl Kalibrasi', 'Jatuh Tempo', 'Lokasi', 'Kondisi'],
    rows: stdNames.map((n, i) => {
      const due = addDays(T, offsets[i]), cal = addDays(due, -365);
      return [String(i + 1), 'STD-' + String(i + 1).padStart(3, '0'), n[0], n[1], 'SN' + ri(100000, 999999), dmy(cal), dmy(due), n[2], i === 5 ? 'Perlu cek' : 'Baik'];
    }),
  };

  return { todo, plan, request, std };
}
