/* =========================================================
   KONFIGURASI MODUL
   Kolom (label) di bawah ini = header baris 1 di setiap sheet.
   Sheet & header dibuat otomatis bila belum ada.
   ========================================================= */
const APP = {
  name: 'Work Monitor',
  scope: 'https://www.googleapis.com/auth/spreadsheets',
};

const SCHEMAS = {
  todo: {
    title: 'To-Do', sheet: 'ToDo', prefix: 'TD', done: 'Selesai',
    closed: ['Selesai'],
    fields: [
      { k: 'id',        l: 'ID',          t: 'id' },
      { k: 'judul',     l: 'Judul',       t: 'text', req: true },
      { k: 'deskripsi', l: 'Deskripsi',   t: 'textarea' },
      { k: 'prioritas', l: 'Prioritas',   t: 'select', o: ['Tinggi', 'Sedang', 'Rendah'], d: 'Sedang' },
      { k: 'status',    l: 'Status',      t: 'select', o: ['Belum', 'Proses', 'Selesai'], d: 'Belum' },
      { k: 'deadline',  l: 'Deadline',    t: 'date' },
      { k: 'dibuat',    l: 'Tgl Dibuat',  t: 'created' },
      { k: 'selesai',   l: 'Tgl Selesai', t: 'donedate' },
    ],
    cols: ['id', 'judul', 'prioritas', 'status', 'deadline'],
    due: 'deadline',
  },

  plan: {
    title: 'Plan', sheet: 'Plan', prefix: 'PL', done: 'Selesai',
    closed: ['Selesai'],
    fields: [
      { k: 'id',        l: 'ID',           t: 'id' },
      { k: 'judul',     l: 'Judul',        t: 'text', req: true },
      { k: 'deskripsi', l: 'Deskripsi',    t: 'textarea' },
      { k: 'periode',   l: 'Periode',      t: 'select', o: ['Mingguan', 'Bulanan', 'Kuartal', 'Tahunan'], d: 'Bulanan' },
      { k: 'mulai',     l: 'Tgl Mulai',    t: 'date' },
      { k: 'target',    l: 'Target',       t: 'date' },
      { k: 'progress',  l: 'Progress (%)', t: 'number', min: 0, max: 100, d: 0 },
      { k: 'status',    l: 'Status',       t: 'select', o: ['Rencana', 'Berjalan', 'Selesai', 'Ditunda'], d: 'Rencana' },
      { k: 'dibuat',    l: 'Tgl Dibuat',   t: 'created' },
      { k: 'selesai',   l: 'Tgl Selesai',  t: 'donedate' },
    ],
    cols: ['id', 'judul', 'periode', 'target', 'progress', 'status'],
    due: 'target',
  },

  request: {
    title: 'Request', sheet: 'Request', prefix: 'RQ', done: 'Selesai',
    closed: ['Selesai', 'Ditolak'],
    fields: [
      { k: 'id',        l: 'ID',          t: 'id' },
      { k: 'judul',     l: 'Judul',       t: 'text', req: true },
      { k: 'peminta',   l: 'Peminta',     t: 'text', req: true },
      { k: 'deskripsi', l: 'Deskripsi',   t: 'textarea' },
      { k: 'prioritas', l: 'Prioritas',   t: 'select', o: ['Tinggi', 'Sedang', 'Rendah'], d: 'Sedang' },
      { k: 'status',    l: 'Status',      t: 'select', o: ['Masuk', 'Diproses', 'Selesai', 'Ditolak'], d: 'Masuk' },
      { k: 'masuk',     l: 'Tgl Masuk',   t: 'date', d: '@today' },
      { k: 'deadline',  l: 'Deadline',    t: 'date' },
      { k: 'selesai',   l: 'Tgl Selesai', t: 'donedate' },
      { k: 'catatan',   l: 'Catatan',     t: 'textarea' },
    ],
    cols: ['id', 'judul', 'peminta', 'prioritas', 'status', 'masuk', 'deadline'],
    due: 'deadline',
  },
};
