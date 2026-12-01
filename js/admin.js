/* Dashboard Super Admin — memakai api(), $, setBusy dari app.js */
(function () {
  if (document.body.dataset.page !== 'admin') return;

  const user = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
  if (!localStorage.getItem(TOKEN_KEY)) return location.replace('index.html');
  if (!user || user.role !== 'admin') return location.replace('beranda.html');

  let data = { supir: [], kendaraan: [], berjalan: [], ringkasan: {} };
  let filterSupir = 'Semua';
  let simpanAksi = null;

  const esc = (v) =>
    String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const warnaStatus = {
    Aktif: 'bg-success-container text-on-success-container',
    Menunggu: 'bg-warning-container text-on-warning-container',
    Nonaktif: 'bg-light-surface-container text-light-on-surface-variant',
    Ditolak: 'bg-light-error-container text-light-on-error-container',
  };
  const badge = (status) =>
    `<span class="inline-flex px-gutter-sm py-0.5 rounded-full font-body text-label-sm ${warnaStatus[status] || warnaStatus.Nonaktif}">${esc(status || '-')}</span>`;

  /* ---------- Pesan ---------- */
  const pesanEl = $('#adm-pesan');
  let pesanTimer;
  function pesan(teks, gagal = false) {
    pesanEl.textContent = teks;
    pesanEl.className = `rounded-lg px-gutter-md py-gutter-sm font-body text-label-md ${gagal ? 'bg-light-error-container text-light-on-error-container' : 'bg-success-container text-on-success-container'}`;
    pesanEl.hidden = false;
    clearTimeout(pesanTimer);
    pesanTimer = setTimeout(() => (pesanEl.hidden = true), 4000);
  }

  /* ---------- Tab ---------- */
  function bukaTab(nama) {
    ['dashboard', 'supir', 'kendaraan', 'laporan'].forEach((t) => ($('#tab-' + t).hidden = t !== nama));
    document.querySelectorAll('.nav-tab').forEach((b) => {
      const aktif = b.dataset.tab === nama;
      b.classList.toggle('tab-aktif', aktif);
      b.classList.toggle('text-light-on-surface-variant', !aktif);
    });
    if (nama === 'laporan') muatLaporan();
  }
  document.querySelectorAll('.nav-tab').forEach((b) => b.addEventListener('click', () => bukaTab(b.dataset.tab)));

  /* ---------- Muat data ---------- */
  async function muat() {
    try {
      const r = await api('adminData');
      if (!r.ok) return pesan(r.message || 'Gagal memuat data.', true);
      data = r;
      renderDashboard();
      renderSupir();
      renderKendaraan();
    } catch {
      pesan('Tidak bisa terhubung ke server.', true);
    }
  }

  /* ---------- Dashboard ---------- */
  function renderDashboard() {
    const r = data.ringkasan || {};
    const kartu = [
      ['route', 'Sedang Jalan', r.berjalan, 'text-light-primary-container'],
      ['calendar_month', 'Trip Bulan Ini', r.tripBulanIni, 'text-light-primary-container'],
      ['local_shipping', 'Mobil Jalan Bulan Ini', r.mobilJalanBulanIni, 'text-success'],
      ['pending_actions', 'Supir Menunggu Verifikasi', r.supirMenunggu, 'text-warning'],
      ['badge', 'Supir Aktif', r.supirAktif, 'text-success'],
      ['garage', 'Kendaraan Aktif', r.kendaraanAktif, 'text-light-primary-container'],
    ];
    $('#kartu-ringkasan').innerHTML = kartu
      .map(
        ([ikon, label, nilai, warna]) => `
      <article class="rounded-xl bg-light-surface-container-lowest p-gutter-md shadow-sm border border-light-outline-variant/40 flex flex-col gap-gutter-xs">
        <span class="material-symbols-outlined text-[22px] ${warna}" aria-hidden="true">${ikon}</span>
        <span class="font-headline text-headline-lg tabular-nums">${esc(nilai ?? 0)}</span>
        <span class="font-body text-label-sm text-light-on-surface-variant">${label}</span>
      </article>`
      )
      .join('');

    $('#list-berjalan').innerHTML = data.berjalan.length
      ? data.berjalan
          .map(
            (p) => `
        <article class="rounded-xl bg-light-surface-container-lowest p-gutter-md shadow-sm border border-light-outline-variant/40 flex items-center justify-between gap-gutter-sm">
          <div class="min-w-0">
            <p class="font-headline text-title-md truncate">${esc(p.Nama)}</p>
            <p class="font-body text-label-sm text-light-on-surface-variant truncate">Muat: ${esc(p.LokasiMuat)} · ${esc(p.CheckIn)}</p>
          </div>
          <span class="font-mono text-mono-md px-gutter-sm py-0.5 rounded-sm bg-light-surface-container-low text-light-primary shrink-0">${esc(p.Plat)}</span>
        </article>`
          )
          .join('')
      : '<p class="font-body text-body-md text-light-on-surface-variant">Tidak ada perjalanan yang sedang berjalan.</p>';
  }

  /* ---------- Supir ---------- */
  const filterOpsi = ['Semua', 'Aktif', 'Menunggu', 'Nonaktif', 'Ditolak'];
  function renderSupir() {
    $('#filter-supir').innerHTML = filterOpsi
      .map((f) => {
        const n = f === 'Semua' ? data.supir.length : data.supir.filter((s) => s.Status === f).length;
        const aktif = f === filterSupir;
        return `<button type="button" data-filter="${f}" class="shrink-0 px-gutter-md min-h-9 rounded-full font-body text-label-md border ${aktif ? 'bg-light-primary-container text-light-on-primary border-light-primary-container' : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant'}">${f} (${n})</button>`;
      })
      .join('');
    document.querySelectorAll('[data-filter]').forEach((b) =>
      b.addEventListener('click', () => {
        filterSupir = b.dataset.filter;
        renderSupir();
      })
    );

    const list = data.supir.filter((s) => filterSupir === 'Semua' || s.Status === filterSupir);
    $('#list-supir').innerHTML = list.length
      ? list
          .map(
            (s) => `
        <button type="button" data-supir="${esc(s.ID)}" class="text-left rounded-xl bg-light-surface-container-lowest p-gutter-md shadow-sm border border-light-outline-variant/40 flex items-center gap-gutter-md hover:bg-light-surface-container-low">
          <span class="w-11 h-11 rounded-full bg-light-surface-container text-light-primary flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined" aria-hidden="true">${s.Role === 'admin' ? 'admin_panel_settings' : 'person'}</span>
          </span>
          <span class="flex-1 min-w-0">
            <span class="block font-headline text-title-md truncate">${esc(s.Nama)}${s.Role === 'admin' ? ' · Admin' : ''}</span>
            <span class="block font-body text-label-sm text-light-on-surface-variant truncate">+${esc(s.HP)}${s.PlatAktif ? ' · ' + esc(s.PlatAktif) : ''}</span>
          </span>
          ${badge(s.Status)}
        </button>`
          )
          .join('')
      : '<p class="font-body text-body-md text-light-on-surface-variant">Belum ada data.</p>';
    document.querySelectorAll('[data-supir]').forEach((b) =>
      b.addEventListener('click', () => formSupir(data.supir.find((s) => s.ID === b.dataset.supir)))
    );
  }

  /* ---------- Kendaraan ---------- */
  function renderKendaraan() {
    $('#list-kendaraan').innerHTML = data.kendaraan.length
      ? data.kendaraan
          .map((k) => {
            const supir = data.supir.filter((s) => s.PlatAktif === k.Plat).map((s) => s.Nama);
            return `
        <button type="button" data-kendaraan="${esc(k.ID)}" class="text-left rounded-xl bg-light-surface-container-lowest p-gutter-md shadow-sm border border-light-outline-variant/40 flex items-center gap-gutter-md hover:bg-light-surface-container-low">
          <span class="w-11 h-11 rounded-lg bg-light-surface-container text-light-primary flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined" aria-hidden="true">local_shipping</span>
          </span>
          <span class="flex-1 min-w-0">
            <span class="block font-mono text-title-md">${esc(k.Plat)}</span>
            <span class="block font-body text-label-sm text-light-on-surface-variant truncate">${esc(k.Jenis || '-')} · ${supir.length ? 'Supir: ' + esc(supir.join(', ')) : 'Belum ada supir'}</span>
          </span>
          ${badge(k.Status || 'Aktif')}
        </button>`;
          })
          .join('')
      : '<p class="font-body text-body-md text-light-on-surface-variant">Belum ada kendaraan. Klik Tambah.</p>';
    document.querySelectorAll('[data-kendaraan]').forEach((b) =>
      b.addEventListener('click', () => formKendaraan(data.kendaraan.find((k) => k.ID === b.dataset.kendaraan)))
    );
  }

  /* ---------- Form (bottom sheet) ---------- */
  const kelasInput =
    'w-full min-h-12 px-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant text-light-on-surface font-body text-body-lg focus:border-light-primary-container focus:ring-2 focus:ring-light-primary-container/20';
  const field = (label, html, bantuan = '') =>
    `<label class="flex flex-col gap-gutter-xs"><span class="font-body text-label-md">${label}</span>${html}${bantuan ? `<span class="font-body text-label-sm text-light-on-surface-variant">${bantuan}</span>` : ''}</label>`;
  const pilih = (name, opsi, nilai) =>
    `<select name="${name}" class="${kelasInput}">${opsi
      .map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(nilai ?? '') ? 'selected' : ''}>${esc(t)}</option>`)
      .join('')}</select>`;

  function bukaSheet(judul, isiHtml, aksi) {
    $('#sheet-judul').textContent = judul;
    $('#sheet-isi').innerHTML = isiHtml;
    $('#sheet-pesan').hidden = true;
    simpanAksi = aksi;
    $('#sheet').hidden = false;
  }
  const tutupSheet = () => ($('#sheet').hidden = true);
  $('#sheet-tutup').addEventListener('click', tutupSheet);
  $('#sheet').addEventListener('click', (e) => e.target.id === 'sheet' && tutupSheet());

  $('#sheet-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#sheet-simpan');
    const nilai = Object.fromEntries(new FormData(e.target).entries());
    const errEl = $('#sheet-pesan');
    errEl.hidden = true;
    setBusy(btn, true);
    try {
      const r = await simpanAksi(nilai);
      if (!r.ok) {
        errEl.textContent = r.message || 'Gagal menyimpan.';
        errEl.hidden = false;
        return;
      }
      tutupSheet();
      pesan(r.message || 'Tersimpan.');
      await muat();
    } catch {
      errEl.textContent = 'Tidak bisa terhubung ke server.';
      errEl.hidden = false;
    } finally {
      setBusy(btn, false);
    }
  });

  function formSupir(s) {
    const baru = !s;
    s = s || { Status: 'Aktif', Role: 'supir' };
    const opsiPlat = [['', '— Belum ditugaskan —']].concat(
      data.kendaraan.filter((k) => k.Status !== 'Nonaktif' || k.Plat === s.PlatAktif).map((k) => [k.Plat, `${k.Plat}${k.Jenis ? ' · ' + k.Jenis : ''}`])
    );
    const berkas = ['LinkKTP', 'LinkSIM', 'LinkSelfie']
      .filter((k) => s[k])
      .map((k) => `<a href="${esc(s[k])}" target="_blank" rel="noopener" class="inline-flex items-center gap-gutter-xs px-gutter-md min-h-9 rounded-full border border-light-outline-variant text-light-primary font-body text-label-md"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">open_in_new</span>${k.replace('Link', '')}</a>`)
      .join('');
    bukaSheet(
      baru ? 'Tambah Supir' : 'Edit Akun',
      `
      ${field('Nama lengkap', `<input name="Nama" required class="${kelasInput}" value="${esc(s.Nama)}">`)}
      ${field('Nomor HP', `<input name="HP" autocomplete="off" type="tel" inputmode="numeric" required class="${kelasInput}" value="${s.HP ? '0' + esc(String(s.HP).replace(/^62/, '')) : ''}" placeholder="0812 3456 7890">`)}
      ${field(baru ? 'PIN 6 digit' : 'PIN baru (opsional)', `<input name="PIN" autocomplete="new-password" inputmode="numeric" maxlength="6" ${baru ? 'required' : ''} class="${kelasInput} font-mono tracking-widest" placeholder="••••••">`, baru ? 'Berikan PIN ini ke supir.' : 'Isi hanya jika ingin mengganti/reset PIN.')}
      ${field('Kendaraan yang dibawa', pilih('PlatAktif', opsiPlat, s.PlatAktif))}
      <div class="grid grid-cols-2 gap-gutter-sm">
        ${field('Status', pilih('Status', [['Aktif', 'Aktif'], ['Menunggu', 'Menunggu'], ['Nonaktif', 'Nonaktif'], ['Ditolak', 'Ditolak']], s.Status))}
        ${field('Peran', pilih('Role', [['supir', 'Supir'], ['admin', 'Super Admin']], s.Role))}
      </div>
      ${berkas ? `<div class="flex flex-col gap-gutter-xs"><span class="font-body text-label-md">Berkas pendaftaran</span><div class="flex flex-wrap gap-gutter-xs">${berkas}</div></div>` : ''}
    `,
      (v) => api('simpanSupir', { data: { ...v, ID: s.ID || '' } })
    );
  }

  function formKendaraan(k) {
    const baru = !k;
    k = k || { Status: 'Aktif' };
    bukaSheet(
      baru ? 'Tambah Kendaraan' : 'Edit Kendaraan',
      `
      ${field('Plat nomor', `<input name="Plat" required class="${kelasInput} font-mono uppercase" value="${esc(k.Plat)}" placeholder="B 9482 UYT">`)}
      ${field('Jenis kendaraan', `<input name="Jenis" class="${kelasInput}" value="${esc(k.Jenis)}" placeholder="Tronton Wingbox">`)}
      ${field('Status', pilih('Status', [['Aktif', 'Aktif'], ['Nonaktif', 'Nonaktif']], k.Status))}
    `,
      (v) => api('simpanKendaraan', { data: { ...v, ID: k.ID || '' } })
    );
  }

  $('#btn-tambah-supir').addEventListener('click', () => formSupir(null));
  $('#btn-tambah-kendaraan').addEventListener('click', () => formKendaraan(null));

  /* ---------- Laporan ---------- */
  async function muatLaporan() {
    $('#lap-bulan').innerHTML = '<p class="font-body text-body-md text-light-on-surface-variant">Memuat...</p>';
    try {
      const r = await api('laporan');
      if (!r.ok) return pesan(r.message || 'Gagal memuat laporan.', true);
      const maks = Math.max(1, ...r.bulan.map((b) => b.trip));
      $('#lap-bulan').innerHTML = r.bulan
        .map(
          (b) => `
        <div class="flex flex-col gap-gutter-xs">
          <div class="flex justify-between font-body text-label-md"><span>${esc(b.label)}</span><span class="tabular-nums">${b.trip} trip · ${b.mobilJalan} mobil</span></div>
          <div class="h-3 rounded-full bg-light-surface-container overflow-hidden"><div class="h-full rounded-full bg-gradient-to-r from-light-primary-container to-brand-mint" style="width:${Math.round((b.trip / maks) * 100)}%"></div></div>
        </div>`
        )
        .join('');
      const daftar = (arr) =>
        arr.length
          ? arr.map((x, i) => `<li class="flex justify-between gap-gutter-sm font-body text-body-md"><span class="truncate">${i + 1}. ${esc(x.nama)}</span><span class="tabular-nums font-headline">${x.jumlah}</span></li>`).join('')
          : '<li class="font-body text-body-md text-light-on-surface-variant">Belum ada trip selesai.</li>';
      $('#lap-rute').innerHTML = daftar(r.topRute);
      $('#lap-supir').innerHTML = daftar(r.topSupir);
    } catch {
      pesan('Tidak bisa terhubung ke server.', true);
    }
  }

  /* ---------- Mulai ---------- */
  $('#adm-nama').textContent = user.nama || 'Dashboard';
  $('#btn-keluar').addEventListener('click', () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    location.replace('index.html');
  });
  bukaTab('dashboard');
  muat();
})();
