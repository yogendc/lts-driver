/* Dashboard Super Admin — memakai api(), $, setBusy, keluar, ribuan, rupiah dari app.js */
(function () {
  if (document.body.dataset.page !== 'admin') return;

  const user = bacaJSON(USER_KEY, null);
  if (!localStorage.getItem(TOKEN_KEY)) return location.replace('index.html');
  if (!user || (user.role !== 'admin' && user.role !== 'kantor')) return location.replace('beranda.html');
  const SUPER = user.role === 'admin';
  const LABEL_PERAN = { admin: 'Super Admin', kantor: 'Admin', supir: 'Supir' };
  const TAB = SUPER ? ['dashboard', 'supir', 'kendaraan', 'nominal', 'laporan'] : ['dashboard', 'nominal', 'laporan'];
  // Admin (kantor) hanya melihat Dashboard, Nominal, Laporan
  document.querySelectorAll('.nav-tab').forEach((b) => (b.hidden = !TAB.includes(b.dataset.tab)));
  $('#nav-grid').className = `max-w-2xl mx-auto grid gap-gutter-xs ${SUPER ? 'grid-cols-5' : 'grid-cols-3'}`;
  $('#adm-peran').textContent = LABEL_PERAN[user.role];
  let muatan = [];
  let filterNominal = 'Belum diisi';

  const PERLENGKAPAN_STANDAR = [
    'Dongkrak', 'Kunci roda', 'Ban serep', 'Segitiga pengaman', 'APAR', 'Kotak P3K',
    'Terpal', 'Tali pengikat', 'Ganjal ban', 'Senter', 'Rompi reflektor', 'Kabel jumper'
  ];
  const POSISI_BAN = ['Depan kiri', 'Depan kanan', 'Tengah kiri luar', 'Tengah kiri dalam', 'Tengah kanan luar', 'Tengah kanan dalam',
    'Belakang kiri luar', 'Belakang kiri dalam', 'Belakang kanan luar', 'Belakang kanan dalam', 'Serep'];

  let data = { supir: [], kendaraan: [], berjalan: [], peringatan: [], ringkasan: {} };
  let filterSupir = 'Semua';
  let simpanAksi = null;

  const warnaStatus = {
    Aktif: 'bg-success-container text-on-success-container',
    Terpasang: 'bg-success-container text-on-success-container',
    Menunggu: 'bg-warning-container text-on-warning-container',
    Nonaktif: 'bg-light-surface-container text-light-on-surface-variant',
    Dilepas: 'bg-light-surface-container text-light-on-surface-variant',
    Ditolak: 'bg-light-error-container text-light-on-error-container',
    ganti: 'bg-light-error-container text-light-on-error-container',
    pantau: 'bg-warning-container text-on-warning-container',
    aman: 'bg-success-container text-on-success-container',
    belum: 'bg-light-surface-container text-light-on-surface-variant',
  };
  const labelKondisi = { ganti: 'Segera ganti', pantau: 'Pantau', aman: 'Aman', belum: 'Belum dicatat' };
  const badge = (status, teks) =>
    `<span class="inline-flex px-gutter-sm py-0.5 rounded-full font-body text-label-sm shrink-0 ${warnaStatus[status] || warnaStatus.Nonaktif}">${esc(teks || status || '-')}</span>`;
  const KARTU = 'rounded-xl bg-light-surface-container-lowest p-gutter-md shadow-sm border border-light-outline-variant/40';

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
  let tabAktif = 'dashboard';
  function bukaTab(nama, dariRiwayat = false) {
    if (!TAB.includes(nama)) nama = 'dashboard';
    // Simpan ke riwayat agar tombol Kembali HP kembali ke tab sebelumnya, bukan keluar aplikasi
    if (!dariRiwayat && nama !== tabAktif) history.pushState({ tab: nama }, '');
    tabAktif = nama;
    window.scrollTo(0, 0);
    ['dashboard', 'supir', 'kendaraan', 'nominal', 'laporan'].forEach((t) => ($('#tab-' + t).hidden = t !== nama));
    document.querySelectorAll('.nav-tab').forEach((b) => {
      const aktif = b.dataset.tab === nama;
      b.classList.toggle('tab-aktif', aktif);
      b.classList.toggle('text-light-on-surface-variant', !aktif);
    });
    if (nama === 'laporan') muatLaporan();
    if (nama === 'nominal') muatNominal();
  }
  document.querySelectorAll('.nav-tab').forEach((b) => b.addEventListener('click', () => bukaTab(b.dataset.tab)));

  /* ---------- Muat data ---------- */
  async function muat() {
    try {
      const r = await api('adminData');
      if (!r.ok) return pesan(r.message || 'Gagal memuat data.', true);
      data = r;
      renderDashboard();
      // Backend lama: fitur baru (Muat dari Surabaya, dll.) tidak tersimpan
      const vs = parseInt(String(r.versiServer || 'v0').slice(1), 10) || 0;
      if (SUPER && vs < 25) {
        pesan(`Code.gs di Apps Script masih versi lama (${r.versiServer || 'sebelum v25'}). Tempel Code.gs terbaru lalu Deploy → New version agar perubahan tersimpan.`, true);
      }
      if (SUPER) {
        renderSupir();
        renderKendaraan();
      }
    } catch {
      pesan('Tidak bisa terhubung ke server.', true);
    }
  }

  /* ---------- Dashboard ---------- */
  function renderDashboard() {
    const r = data.ringkasan || {};
    // [ikon, label, nilai, warna, aksi saat diketuk]
    const kartu = [
      ['route', 'Sedang Jalan', r.berjalan, 'text-light-primary-container', 'jalan'],
      ['west', 'Trip dari Jakarta Bulan Ini', r.tripJakartaBulanIni ?? r.tripBulanIni, 'text-light-primary-container', 'peringkat'],
      ['east', 'Trip dari Surabaya Bulan Ini', r.tripSurabayaBulanIni ?? 0, 'text-success', 'peringkat'],
      ['local_shipping', 'Mobil Jalan Bulan Ini', r.mobilJalanBulanIni, 'text-success', 'laporan'],
      ...(SUPER ? [['payments', 'Ongkos Bulan Ini', rupiah(r.ongkosBulanIni), 'text-success', 'laporan']] : []),
      ['handshake', 'Muatan Luar Bulan Ini', r.muatanLuarBulanIni, 'text-warning', 'laporan'],
      ['request_quote', 'Nominal Kantor Belum Diisi', r.nominalBelum, 'text-warning', 'nominal'],
      ['pending_actions', 'Supir Menunggu Verifikasi', r.supirMenunggu, 'text-warning', SUPER ? 'menunggu' : ''],
      ['badge', 'Supir Aktif', r.supirAktif, 'text-success', SUPER ? 'supir' : ''],
      ['garage', 'Kendaraan Aktif', r.kendaraanAktif, 'text-light-primary-container', 'jalan'],
    ];
    $('#kartu-ringkasan').innerHTML = kartu
      .map(
        ([ikon, label, nilai, warna, aksi]) => `
      <${aksi ? `button type="button" data-kartu="${aksi}"` : 'article'} class="${KARTU} text-left flex flex-col gap-gutter-xs ${aksi ? 'hover:bg-light-surface-container-low active:scale-[0.98] transition-transform' : ''}">
        <span class="flex items-center justify-between w-full">
          <span class="material-symbols-outlined text-[22px] ${warna}" aria-hidden="true">${ikon}</span>
          ${aksi ? '<span class="material-symbols-outlined text-[18px] text-light-on-surface-variant" aria-hidden="true">chevron_right</span>' : ''}
        </span>
        <span class="font-headline ${String(nilai).length > 9 ? 'text-title-lg' : 'text-headline-lg'} tabular-nums">${esc(nilai ?? 0)}</span>
        <span class="font-body text-label-sm text-light-on-surface-variant">${label}</span>
      </${aksi ? 'button' : 'article'}>`
      )
      .join('');
    document.querySelectorAll('[data-kartu]').forEach((el) =>
      el.addEventListener('click', () => {
        const a = el.dataset.kartu;
        if (a === 'jalan') return lihatArmada();
        if (a === 'peringkat') return lihatPeringkat();
        if (a === 'menunggu') {
          filterSupir = 'Menunggu';
          renderSupir();
          return bukaTab('supir');
        }
        if (a === 'supir') {
          filterSupir = 'Aktif';
          renderSupir();
          return bukaTab('supir');
        }
        bukaTab(a);
      })
    );

    const p = data.peringatan || [];
    const baris = [];
    const menunggu = SUPER ? data.supir.filter((s) => s.Status === 'Menunggu') : [];
    if (r.nominalBelum) {
      baris.push(`<button type="button" id="ke-nominal" class="${KARTU} !p-gutter-sm text-left flex items-center gap-gutter-sm">
        <span class="material-symbols-outlined text-[22px] text-warning" aria-hidden="true">request_quote</span>
        <span class="flex-1 min-w-0"><span class="block font-body text-label-md">${r.nominalBelum} muatan kantor belum diisi nominal</span><span class="block font-body text-label-sm text-light-on-surface-variant">Ketuk untuk mengisi</span></span>
        ${badge('Menunggu', 'Isi')}
      </button>`);
    }
    p.forEach((x) => baris.push(
 `<div class="${KARTU} !p-gutter-sm flex items-center gap-gutter-sm">
        <span class="material-symbols-outlined text-[22px] ${x.level === 'ganti' ? 'text-light-error' : 'text-warning'}" aria-hidden="true">${x.jenis === 'oli' ? 'oil_barrel' : x.jenis === 'dokumen' ? 'description' : x.jenis === 'sim' ? 'id_card' : x.jenis === 'sewa' ? 'car_rental' : 'tire_repair'}</span>
        <span class="flex-1 min-w-0"><span class="block font-mono text-label-md">${esc(x.plat)}</span><span class="block font-body text-label-sm text-light-on-surface-variant">${esc(x.pesan)}</span></span>
        ${badge(x.level, labelKondisi[x.level])}
      </div>`
    ));
    menunggu.forEach((s) =>
      baris.push(`<button type="button" data-verif="${esc(s.ID)}" class="${KARTU} !p-gutter-sm text-left flex items-center gap-gutter-sm">
        <span class="material-symbols-outlined text-[22px] text-warning" aria-hidden="true">how_to_reg</span>
        <span class="flex-1 min-w-0"><span class="block font-body text-label-md">${esc(s.Nama)}</span><span class="block font-body text-label-sm text-light-on-surface-variant">Pendaftar baru menunggu verifikasi</span></span>
        ${badge('Menunggu')}
      </button>`)
    );
    $('#list-peringatan').innerHTML = baris.length
      ? baris.join('')
      : '<p class="font-body text-body-md text-success">Semua aman. Tidak ada oli, ban, atau verifikasi yang tertunda.</p>';
    $('#ke-nominal')?.addEventListener('click', () => bukaTab('nominal'));
    document.querySelectorAll('[data-verif]').forEach((b) =>
      b.addEventListener('click', () => formSupir(data.supir.find((s) => s.ID === b.dataset.verif)))
    );

    $('#list-berjalan').innerHTML = data.berjalan.length
      ? data.berjalan
          .map(
            (t) => `
        <article class="${KARTU} flex flex-col gap-gutter-xs">
          <div class="flex items-center justify-between gap-gutter-sm">
            <p class="font-headline text-title-md truncate">${esc(t.Nama)}</p>
            <span class="font-mono text-mono-md px-gutter-sm py-0.5 rounded-sm bg-light-surface-container-low text-light-primary shrink-0">${esc(t.Plat)}</span>
          </div>
          <p class="font-body text-label-sm text-light-on-surface-variant">Muat: ${esc(t.LokasiMuat)} · ${esc(String(t.CheckIn).slice(0, 16))}</p>
          <div class="flex flex-wrap items-center gap-gutter-xs">
            ${badge(t.JenisMuatan === 'Luar' ? 'Menunggu' : 'Aktif', 'Muatan ' + (t.JenisMuatan || '-'))}
            ${SUPER ? `<span class="font-body text-label-md tabular-nums">${rupiah(t.Ongkos)}</span>` : ''}
          </div>
          ${t.PJNama ? `<p class="font-body text-label-sm">PJ: <b>${esc(t.PJNama)}</b>${t.PJHP ? ` · <a class="text-light-primary underline" href="https://wa.me/${esc(t.PJHP)}" target="_blank" rel="noopener">+${esc(t.PJHP)}</a>` : ''}</p>` : ''}
          ${t.PerlengkapanKurang ? `<p class="font-body text-label-sm text-light-error">Perlengkapan kurang: ${esc(t.PerlengkapanKurang)}</p>` : ''}
        </article>`
          )
          .join('')
      : '<p class="font-body text-body-md text-light-on-surface-variant">Tidak ada perjalanan yang sedang berjalan.</p>';
  }

  /* ---------- Peringkat trip bulan ini (semua supir, mobil sewa atas nama vendor) ---------- */
  /** Peringkat dihitung dari trip muat Jakarta saja; yang hanya muat dari Surabaya dipisah */
  function urutJakarta(arr) {
    const semua = (arr || []).map((x) => ({ ...x, jumlah: x.jkt ?? x.jumlah }));
    return {
      peringkat: semua.filter((x) => x.jumlah > 0).sort((a, b) => b.jumlah - a.jumlah || a.nama.localeCompare(b.nama)),
      lainnya: semua.filter((x) => x.jumlah <= 0),
    };
  }

  function barisPeringkat(arr, mulai = 0, bernomor = true) {
    const maks = Math.max(1, ...arr.map((x) => x.jumlah));
    const rincian = (x, i) =>
      (x.trip || [])
        .map(
          (t) => `
        <div class="rounded-md border p-gutter-xs flex flex-col gap-0.5 ${t.Asal === 'Surabaya' ? 'border-success bg-success-container/40' : 'border-light-outline-variant'}">
          <div class="flex justify-between gap-gutter-xs font-body text-label-md">
            <span class="font-mono">${esc(t.Plat)}</span>
            <span class="tabular-nums text-light-on-surface-variant">${esc(t.CheckIn)} WIB</span>
          </div>
          <span class="font-body text-label-sm text-light-on-surface-variant">${esc(t.LokasiMuat || '-')} · ${t.Status === 'berjalan' ? 'sedang jalan' : 'selesai'}</span>
          <div class="flex items-center justify-between gap-gutter-xs">
            <span class="font-body text-label-sm"><b class="${t.Asal === 'Surabaya' ? 'text-success' : 'text-light-primary'}">Dari ${esc(t.Asal)}</b>${t.AsalOtomatis ? ' <span class="text-light-on-surface-variant">(tebakan GPS)</span>' : ''}</span>
            ${SUPER ? `<span class="flex gap-1 shrink-0">
              <button type="button" data-asal="${esc(t.ID)}" data-ke="${t.Asal === 'Surabaya' ? 'Jakarta' : 'Surabaya'}" class="px-gutter-sm min-h-8 rounded-full border border-light-outline-variant text-light-primary font-headline text-label-sm">Ubah ke ${t.Asal === 'Surabaya' ? 'Jakarta' : 'Surabaya'}</button>
              <button type="button" data-hapus-trip="${esc(t.ID)}" data-i="${i}" aria-label="Hapus trip" class="inline-flex items-center justify-center w-8 min-h-8 rounded-full text-light-error"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span></button>
            </span>` : ''}
          </div>
        </div>`
        )
        .join('');
    return arr
      .map(
        (x, j) => { const i = j + mulai; return `
      <details class="flex flex-col gap-0.5 group">
        <summary class="list-none cursor-pointer flex flex-col gap-0.5">
        <div class="flex justify-between gap-gutter-sm font-body text-body-md">
          <span class="truncate">${bernomor ? `<b class="tabular-nums">${j + 1}.</b> ` : ''}${esc(x.nama)}${x.sewa ? ' <span class="inline-flex px-gutter-xs rounded-full bg-warning-container text-on-warning-container text-label-sm">sewa</span>' : ''}</span>
          <b class="tabular-nums shrink-0">${bernomor ? `${x.jumlah} trip` : ''}</b>
        </div>
        ${x.sby ? `<span class="font-body text-label-sm text-success tabular-nums">+${x.sby} trip dari Surabaya (tidak dihitung)</span>` : ''}
        ${bernomor ? `<div class="h-1.5 rounded-full bg-light-surface-container overflow-hidden"><div class="h-full ${x.sewa ? 'bg-warning' : 'bg-light-primary-container'}" style="width:${Math.round((x.jumlah / maks) * 100)}%"></div></div>` : ''}
        <span class="font-body text-label-sm text-light-primary group-open:hidden">Lihat rincian trip ›</span>
        </summary>
        <div class="flex flex-col gap-gutter-xs mt-gutter-xs">${rincian(x, i)}</div>
      </details>`; }
      )
      .join('');
  }

  function lihatPeringkat() {
    const { peringkat, lainnya } = urutJakarta(data.peringkatBulanIni);
    const arr = peringkat.concat(lainnya); // indeks data-i mengikuti urutan ini
    const bulan = new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
    bukaSheet(
      'Trip ' + bulan,
      `
      <p class="font-body text-label-sm text-light-on-surface-variant">Semua trip bulan ini (sedang jalan dan selesai). Mobil sewa dicatat atas nama vendor.</p>
      <div class="grid grid-cols-2 gap-gutter-sm">
        <div class="rounded-lg bg-light-surface-container-low p-gutter-sm flex flex-col"><span class="font-body text-label-sm text-light-on-surface-variant">Dari Jakarta</span><b class="font-headline text-headline-lg tabular-nums text-light-primary">${data.ringkasan.tripJakartaBulanIni ?? data.ringkasan.tripBulanIni}</b></div>
        <div class="rounded-lg bg-success-container/60 p-gutter-sm flex flex-col"><span class="font-body text-label-sm text-light-on-surface-variant">Dari Surabaya</span><b class="font-headline text-headline-lg tabular-nums text-success">${data.ringkasan.tripSurabayaBulanIni ?? 0}</b></div>
      </div>
      <div class="flex justify-between font-body text-label-md text-light-on-surface-variant"><span>Total semua</span><span class="tabular-nums">${data.ringkasan.tripBulanIni} trip</span></div>
      <p class="font-body text-label-sm text-light-on-surface-variant">Ketuk nama supir untuk melihat rincian trip.${SUPER ? ' Asal yang salah bisa dikoreksi dengan tombol <b>Ubah ke …</b>.' : ''}</p>
      <span class="font-headline text-title-md">Peringkat (muat dari Jakarta)</span>
      <div class="flex flex-col gap-gutter-sm">${barisPeringkat(peringkat) || '<p class="font-body text-body-md text-light-on-surface-variant">Belum ada trip dari Jakarta bulan ini.</p>'}</div>
      ${lainnya.length ? `<span class="font-headline text-title-sm text-success mt-gutter-sm">Hanya muat dari Surabaya</span>
      <div class="flex flex-col gap-gutter-sm">${barisPeringkat(lainnya, peringkat.length, false)}</div>` : ''}
    `,
      null,
      () => {
        document.querySelectorAll('[data-asal]').forEach((b) =>
          b.addEventListener('click', async () => {
            b.disabled = true;
            try {
              const r = await api('ubahAsal', { data: { ID: b.dataset.asal, asal: b.dataset.ke } });
              if (!r.ok) { b.disabled = false; return alert(r.message || 'Gagal menyimpan.'); }
              pesan(r.message);
              await muat();
              lihatPeringkat();
              // Buka lagi rincian supir yang sama (dicari lewat ID trip)
              document.querySelectorAll('#sheet-isi details').forEach((x) => { if (x.querySelector(`[data-asal="${b.dataset.asal}"]`)) x.open = true; });
            } catch {
              b.disabled = false;
              alert('Tidak bisa terhubung ke server.');
            }
          })
        );
        document.querySelectorAll('[data-hapus-trip]').forEach((b) =>
          b.addEventListener('click', () => {
            const x = arr[+b.dataset.i];
            const t = (x.trip || []).find((y) => y.ID === b.dataset.hapusTrip);
            if (t) hapusPerjalanan({ ...t, Nama: x.nama });
          })
        );
      }
    );
  }

  /* ---------- Posisi armada: sedang jalan / di pool ---------- */
  function lamaJalan(checkIn) {
    const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(String(checkIn));
    if (!m) return '';
    // Waktu server dalam WIB (UTC+7)
    const mulai = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 7, +m[5]);
    const menit = Math.max(0, Math.round((Date.now() - mulai) / 60000));
    const hari = Math.floor(menit / 1440), jam = Math.floor((menit % 1440) / 60), mnt = menit % 60;
    return hari ? `${hari} hari ${jam} jam` : jam ? `${jam} jam ${mnt} mnt` : `${mnt} mnt`;
  }

  /** Warna tetap per kota: Banjarmasin merah, Balikpapan biru */
  function warnaTujuan(nama) {
    const k = String(nama || '').trim().toLowerCase();
    if (k === 'banjarmasin' || k === 'bjm') return '#D32F2F';
    if (k === 'balikpapan' || k === 'bpn') return '#1565C0';
    if (k === 'surabaya' || k === 'sby') return '#2E7D32';
    return '#727784';
  }
  const KOTA_TUJUAN = ['Banjarmasin', 'Balikpapan', 'Surabaya'];

  /** Bar persentase tujuan (1–3 kota) + catatan penanganan khusus. Tanpa Rupiah. */
  const urutPosisi = (list) =>
    (list || []).map((x, i) => ({ ...x, i })).sort((a, b) => (a.posisi === 'Belakang' ? 0 : 1) - (b.posisi === 'Belakang' ? 0 : 1) || a.i - b.i);
  // Baris catatan terstruktur: "BJM 120202 = Pecah belah"
  const RE_CATATAN = /^([A-Za-z]{2,4})\s+(\S+)\s*=\s*(.+)$/;
  const WARNA_KODE = { BJM: '#D32F2F', BPN: '#1565C0', SBY: '#2E7D32' };
  function htmlCatatan(catatan) {
    const baris = String(catatan || '').split('\n').map((x) => x.trim()).filter(Boolean);
    if (!baris.length) return '';
    const isi = baris
      .map((b) => {
        const m = RE_CATATAN.exec(b);
        if (!m) return `<li>${esc(b)}</li>`;
        const k = m[1].toUpperCase();
        return `<li class="flex gap-gutter-xs"><b style="color:${WARNA_KODE[k] || '#414753'}" class="shrink-0 w-10">${esc(k)}</b><span class="font-mono shrink-0">${esc(m[2])}</span><span>= ${esc(m[3])}</span></li>`;
      })
      .join('');
    return `<div class="rounded-md bg-warning-container/70 px-gutter-sm py-gutter-xs font-body text-label-md"><b>Penanganan khusus</b><ul class="flex flex-col gap-0.5 mt-0.5 tabular-nums">${isi}</ul></div>`;
  }
  function blokTujuan(list, catatan) {
    if (!list || !list.length) return '';
    list = urutPosisi(list);
    const label = list
      .map((x) => `<span class="whitespace-nowrap"><b style="color:${warnaTujuan(x.nama)}">${esc(singkatTujuan(x.nama))}</b> ${x.persen}% <span class="text-light-on-surface-variant">(${esc(x.posisi)})</span></span>`)
      .join('<span class="text-light-on-surface-variant">·</span>');
    const bar = list.map((x) => `<div class="h-full" style="width:${x.persen}%;background:${warnaTujuan(x.nama)}"></div>`).join('');
    return `<div class="flex flex-col gap-0.5">
        <div class="flex flex-wrap justify-between gap-x-gutter-sm font-body text-label-md tabular-nums">${label}</div>
        <div class="h-2 rounded-full bg-light-surface-container overflow-hidden flex">${bar}</div>
        <div class="flex justify-between font-body text-[11px] text-light-on-surface-variant"><span>◀ Belakang</span><span>Depan ▶</span></div>
      </div>${htmlCatatan(catatan)}`;
  }
  const ton = (kg) => (kg >= 1000 ? (kg / 1000).toLocaleString('id-ID', { maximumFractionDigits: 2 }) + ' ton' : ribuan(kg) + ' kg');

  /** Singkatan kota tujuan: Banjarmasin → BJM, Balikpapan → BPN */
  function singkatTujuan(nama) {
    const kamus = { banjarmasin: 'BJM', balikpapan: 'BPN', samarinda: 'SRI', surabaya: 'SBY', jakarta: 'JKT', makassar: 'MKS', pontianak: 'PNK', palangkaraya: 'PKY' };
    const k = String(nama || '').trim().toLowerCase();
    return kamus[k] || String(nama || '-').trim().slice(0, 3).toUpperCase();
  }

  function lihatArmada() {
    const jalan = data.berjalan || [];
    const platJalan = jalan.map((t) => t.Plat);
    const diPool = (data.kendaraan || []).filter((k) => k.Status !== 'Nonaktif' && !platJalan.includes(k.Plat));
    const kartuJalan = jalan
      .map(
        (t) => `
      <div class="rounded-lg border p-gutter-sm flex flex-col gap-gutter-xs ${t.Asal === 'Surabaya' ? 'border-success bg-success-container/50' : 'border-light-outline-variant'}">
        <div class="flex items-center justify-between gap-gutter-sm">
          <span class="font-mono text-title-md">${esc(t.Plat)}</span>
          ${badge('Aktif', 'Jalan ' + lamaJalan(t.CheckIn))}
        </div>
        <span class="font-body text-body-md"><b>${esc(t.Nama)}</b>${t.IDSupir === 'MANUAL' ? ' <span class="text-light-on-surface-variant text-label-sm">(tanpa akun)</span>' : ''}${t.SupirHP ? ` · <a class="text-light-primary underline text-label-sm" href="https://wa.me/${esc(t.SupirHP)}" target="_blank" rel="noopener">+${esc(t.SupirHP)}</a>` : ''}</span>
        ${t.Kepemilikan === 'Sewa' ? `<span class="self-start inline-flex px-gutter-sm py-0.5 rounded-full font-body text-label-sm bg-warning-container text-on-warning-container">SEWA${t.Vendor ? ' · ' + esc(t.Vendor) : ''}</span>` : ''}
        ${t.Asal === 'Surabaya' ? '<span class="self-start inline-flex items-center gap-1 px-gutter-sm py-0.5 rounded-full font-body text-label-sm bg-success text-white"><span class="material-symbols-outlined text-[16px]" aria-hidden="true">east</span>Dari Surabaya / Timur</span>' : ''}
        <span class="font-body text-label-sm text-light-on-surface-variant">Check-in muat ${esc(String(t.CheckIn).slice(0, 16))} WIB · ${esc(t.LokasiMuat)}</span>
        ${htmlGps(t)}
        <span class="font-body text-label-sm">Muatan ${esc(t.JenisMuatan || '-')}${t.PJNama ? ' · PJ ' + esc(t.PJNama) : ''}</span>
        ${t.JenisMuatan === 'Kantor' && t.Asal !== 'Surabaya' ? (t.NominalTerisi ? blokTujuan(t.tujuan, t.Catatan) : '<span class="font-body text-label-sm text-warning">Persentase tujuan belum diisi (menu Nominal)</span>') : ''}
        ${t.Tonase ? `<span class="font-body text-label-md">Total tonase: <b class="tabular-nums">${ton(t.Tonase)}</b></span>` : ''}
        ${t.PerlengkapanKurang ? `<span class="font-body text-label-sm text-light-error">Perlengkapan kurang: ${esc(t.PerlengkapanKurang)}</span>` : ''}
        ${t.Input ? `<span class="font-body text-label-sm text-light-on-surface-variant">✎ ${esc(t.Input)}</span>` : ''}
        ${SUPER ? `<div class="grid grid-cols-3 gap-gutter-xs mt-gutter-xs">
          <button type="button" data-lihat="${esc(t.ID)}" class="inline-flex items-center justify-center gap-gutter-xs min-h-10 rounded-full border border-light-outline-variant text-light-primary font-headline text-label-md"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">visibility</span>Lihat</button>
          <button type="button" data-edit="${esc(t.ID)}" class="inline-flex items-center justify-center gap-gutter-xs min-h-10 rounded-full border border-light-outline-variant text-light-primary font-headline text-label-md"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">edit</span>Edit</button>
          <button type="button" data-out="${esc(t.ID)}" class="inline-flex items-center justify-center gap-gutter-xs min-h-10 rounded-full border border-light-outline-variant text-light-primary font-headline text-label-md"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">inventory_2</span>Check-out</button>
        </div>` : `<button type="button" data-lihat="${esc(t.ID)}" class="mt-gutter-xs inline-flex items-center justify-center gap-gutter-xs min-h-10 rounded-full border border-light-outline-variant text-light-primary font-headline text-label-md"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">visibility</span>Lihat &amp; bagikan</button>`}
      </div>`
      )
      .join('');
    const kartuPool = diPool
      .map(
        (k) => `
      <div class="rounded-lg bg-light-surface-container-low p-gutter-sm flex items-center justify-between gap-gutter-sm">
        <span class="min-w-0"><span class="block font-mono text-label-md">${esc(k.Plat)}</span><span class="block font-body text-label-sm text-light-on-surface-variant truncate">${esc(k.Jenis || '-')} · ${k.Kepemilikan === 'Sewa' ? 'SEWA ' + esc(k.Vendor || '') : ribuan(k.KmTerakhir) + ' km'}</span></span>
        ${badge('Nonaktif', 'Tidak jalan')}
      </div>`
      )
      .join('');
    bukaSheet(
      'Posisi Armada',
      `
      ${SUPER ? `<button type="button" id="btn-muat-manual" class="inline-flex items-center justify-center gap-gutter-xs min-h-11 rounded-full bg-light-primary-container text-light-on-primary font-headline text-label-md"><span class="material-symbols-outlined text-[20px]" aria-hidden="true">add</span>Catat muat manual</button>` : ''}
      <div class="flex flex-col gap-gutter-sm">
        <div class="flex items-center justify-between gap-gutter-sm">
          <span class="font-headline text-title-md">Sedang jalan / belum check-out (${jalan.length})</span>
          ${jalan.length ? `<button type="button" id="btn-bagi-semua" class="shrink-0 inline-flex items-center gap-1 px-gutter-sm min-h-9 rounded-full border border-light-outline-variant text-light-primary font-headline text-label-sm"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">share</span>Semua</button>` : ''}
        </div>
        ${kartuJalan || '<p class="font-body text-body-md text-light-on-surface-variant">Tidak ada kendaraan yang sedang jalan.</p>'}
      </div>
      <div class="flex flex-col gap-gutter-sm">
        <span class="font-headline text-title-md">Tidak jalan (${diPool.length})</span>
        ${kartuPool || '<p class="font-body text-body-md text-light-on-surface-variant">Semua kendaraan aktif sedang jalan.</p>'}
      </div>
    `,
      null,
      () => {
        $('#btn-muat-manual')?.addEventListener('click', () => formPerjalanan(null));
        document.querySelectorAll('[data-lihat]').forEach((b) =>
          b.addEventListener('click', () => lihatDetail(jalan.find((t) => t.ID === b.dataset.lihat)))
        );
        $('#btn-bagi-semua')?.addEventListener('click', async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          try {
            const files = await Promise.all(jalan.map(async (t) => fileGambar(gambarPerjalanan(t), namaFile(t))));
            await bagikanFile(files, `Posisi armada LTS (${jalan.length} truk)`);
          } finally { btn.disabled = false; }
        });
        document.querySelectorAll('[data-edit]').forEach((b) =>
          b.addEventListener('click', () => formPerjalanan(jalan.find((t) => t.ID === b.dataset.edit)))
        );
        document.querySelectorAll('[data-out]').forEach((b) =>
          b.addEventListener('click', () => formBongkarManual(jalan.find((t) => t.ID === b.dataset.out)))
        );
      }
    );
  }

  /* ---------- Titik GPS muat ---------- */
  function gpsMuat(t) {
    const lat = parseFloat(String(t.LatIn).replace(',', '.')), lng = parseFloat(String(t.LngIn).replace(',', '.'));
    if (!isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) return null;
    const akurasi = Math.round(parseFloat(t.AkurasiIn));
    return {
      teks: `${lat.toFixed(6)}, ${lng.toFixed(6)}`,
      akurasi: isFinite(akurasi) && akurasi > 0 ? akurasi : null,
      url: `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`,
    };
  }
  const htmlGps = (t) => {
    const g = gpsMuat(t);
    return g
      ? `<a href="${g.url}" target="_blank" rel="noopener" class="self-start inline-flex items-center gap-1 font-body text-label-sm text-light-primary underline"><span class="material-symbols-outlined text-[16px]" aria-hidden="true">location_on</span>${g.teks}${g.akurasi ? ` (±${g.akurasi} m)` : ''} · Buka peta</a>`
      : `<span class="inline-flex items-center gap-1 font-body text-label-sm text-light-on-surface-variant"><span class="material-symbols-outlined text-[16px]" aria-hidden="true">location_off</span>Tanpa titik GPS${t.Input ? ' (dicatat manual)' : ''}</span>`;
  };

  /* ---------- Detail perjalanan + bagikan JPEG (info ke kantor tujuan) ---------- */
  const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  function tglPanjang(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(v || ''));
    if (!m) return String(v || '-');
    const h = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
    return `${HARI[h]}, ${m[3]} ${BULAN[+m[2] - 1]} ${m[1]} · ${m[4]}:${m[5]} WIB`;
  }
  const sekarangWIB = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
  const namaFile = (t) => `LTS-${String(t.Plat || 'truk').replace(/\s+/g, '')}-${String(t.CheckIn).slice(0, 10)}.jpg`;

  /** Gambar kartu perjalanan ke canvas (tanpa Rupiah). */
  function gambarPerjalanan(t) {
    const W = 1080, P = 64, LB = W - P * 2;
    const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    const c = document.createElement('canvas');
    const g = c.getContext('2d');
    const bungkus = (teks, font, lebar) => {
      g.font = font;
      const kata = String(teks).split(/\s+/), baris = [];
      let b = '';
      kata.forEach((k) => {
        const coba = b ? b + ' ' + k : k;
        if (g.measureText(coba).width > lebar && b) { baris.push(b); b = k; } else b = coba;
      });
      if (b) baris.push(b);
      return baris;
    };
    // Susun konten dulu (agar tinggi canvas pas), lalu gambar
    const baris = [
      ['Supir', t.Nama || '-'],
      // Mobil sewa: tampilkan HP supir agar kantor tujuan bisa menghubungi
      // Nama vendor tidak pernah ikut di gambar (gambar dibagikan ke luar)
      ...(t.Kepemilikan === 'Sewa' ? [['Kendaraan', 'Mobil sewa']] : []),
      ...(t.Kepemilikan === 'Sewa' && t.SupirHP ? [['HP supir', String(t.SupirHP).replace(/^62/, '0')]] : []),
      ['Tanggal muat', tglPanjang(t.CheckIn)],
      ['Muat dari', t.Asal === 'Surabaya' ? 'Surabaya / Timur' : 'Jakarta'],
      ['Lokasi muat', t.LokasiMuat || '-'],
      ...(gpsMuat(t) ? [['Titik GPS muat', gpsMuat(t).teks + (gpsMuat(t).akurasi ? ` (±${gpsMuat(t).akurasi} m)` : '')]] : []),
      ['Jenis muatan', 'Muatan ' + (t.JenisMuatan || '-') + (t.PJNama ? '  ·  PJ ' + t.PJNama : '')],
      ...(t.Tonase ? [['Total tonase', ton(t.Tonase)]] : []),
      ...(t.PerlengkapanKurang ? [['Perlengkapan kurang', t.PerlengkapanKurang]] : []),
    ];
    const tujuan = t.JenisMuatan === 'Kantor' && t.NominalTerisi ? urutPosisi(t.tujuan) : [];
    const FL = `500 30px ${FONT}`, FV = `600 38px ${FONT}`, FC = `500 34px ${FONT}`;
    const isi = baris.map(([l, v]) => ({ l, v: bungkus(v, FV, LB) }));
    // Catatan: baris terstruktur (kode berwarna) atau teks bebas
    const KODE_W = 100, NO_W = 150;
    const cat = [];
    String(t.Catatan || '').split('\n').map((x) => x.trim()).filter(Boolean).forEach((b) => {
      const m = RE_CATATAN.exec(b);
      if (m) {
        bungkus('= ' + m[3], FC, LB - 48 - KODE_W - NO_W).forEach((teks, i) =>
          cat.push(i ? { teks, x: KODE_W + NO_W } : { kode: m[1].toUpperCase(), no: m[2], teks, x: KODE_W + NO_W }));
      } else bungkus(b, FC, LB - 48).forEach((teks) => cat.push({ teks, x: 0 }));
    });
    let H = 250 + 40;
    isi.forEach((x) => (H += 40 + x.v.length * 50 + 18));
    if (tujuan.length) H += 30 + 50 + tujuan.length * 64 + 30 + 40 + 40;
    if (cat.length) H += 30 + 60 + cat.length * 46 + 30;
    H += 110;
    c.width = W; c.height = H;

    // Latar + header
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, H);
    g.fillStyle = t.Asal === 'Surabaya' ? '#2E7D32' : '#004E9F'; g.fillRect(0, 0, W, 250);
    g.fillStyle = '#FFFFFF';
    g.font = `600 30px ${FONT}`; g.fillText('PT. LINTASINDO TRUCKING SOLUTION · INFO MUATAN', P, 72);
    g.font = `800 96px ui-monospace, "Roboto Mono", Menlo, monospace`; g.fillText(t.Plat || '-', P, 180);
    g.font = `600 30px ${FONT}`; g.fillStyle = t.Asal === 'Surabaya' ? '#C8E6C9' : '#BFE3FF';
    g.fillText('Sedang jalan ' + lamaJalan(t.CheckIn), P, 228);

    let y = 250 + 40;
    isi.forEach((x) => {
      g.fillStyle = '#5A6070'; g.font = FL; g.fillText(x.l.toUpperCase(), P, y + 28); y += 40;
      g.fillStyle = x.l === 'Perlengkapan kurang' ? '#BA1A1A' : '#191C20'; g.font = FV;
      x.v.forEach((b) => { y += 50; g.fillText(b, P, y - 10); });
      y += 18;
    });

    if (tujuan.length) {
      y += 30;
      g.fillStyle = '#5A6070'; g.font = FL; g.fillText('PERSENTASE TUJUAN', P, y + 28); y += 50;
      tujuan.forEach((x) => {
        const w = warnaTujuan(x.nama);
        g.fillStyle = w; g.beginPath(); g.arc(P + 14, y + 26, 14, 0, Math.PI * 2); g.fill();
        g.font = `800 42px ${FONT}`; g.fillText(singkatTujuan(x.nama), P + 44, y + 42);
        g.fillStyle = '#191C20'; g.font = `500 38px ${FONT}`;
        g.fillText(`${x.nama} · ${x.posisi}`, P + 170, y + 42);
        g.font = `800 46px ${FONT}`; g.textAlign = 'right'; g.fillText(x.persen + '%', W - P, y + 44); g.textAlign = 'left';
        y += 64;
      });
      y += 10;
      let bx = P;
      g.save(); g.beginPath(); g.roundRect ? g.roundRect(P, y, LB, 22, 11) : g.rect(P, y, LB, 22); g.clip();
      g.fillStyle = '#E6E8F0'; g.fillRect(P, y, LB, 22);
      tujuan.forEach((x) => { const lw = (LB * x.persen) / 100; g.fillStyle = warnaTujuan(x.nama); g.fillRect(bx, y, lw, 22); bx += lw; });
      g.restore();
      y += 22 + 36;
      g.fillStyle = '#5A6070'; g.font = `600 26px ${FONT}`;
      g.fillText('◀ BELAKANG', P, y); g.textAlign = 'right'; g.fillText('DEPAN ▶', W - P, y); g.textAlign = 'left';
      y += 44;
    }

    if (cat.length) {
      y += 10;
      const tinggi = 60 + cat.length * 46 + 20;
      g.fillStyle = '#FFE9C7'; g.beginPath(); g.roundRect ? g.roundRect(P, y, LB, tinggi, 20) : g.rect(P, y, LB, tinggi); g.fill();
      g.fillStyle = '#E65100'; g.fillRect(P, y, 10, tinggi);
      g.fillStyle = '#7A3E00'; g.font = `800 32px ${FONT}`; g.fillText('⚠ PENANGANAN KHUSUS', P + 32, y + 48);
      cat.forEach((b, i) => {
        const by = y + 100 + i * 46;
        if (b.kode) {
          g.fillStyle = WARNA_KODE[b.kode] || '#414753'; g.font = `800 34px ${FONT}`; g.fillText(b.kode, P + 32, by);
          g.fillStyle = '#191C20'; g.font = `600 34px ui-monospace, "Roboto Mono", Menlo, monospace`; g.fillText(b.no, P + 32 + KODE_W, by);
        }
        g.fillStyle = '#191C20'; g.font = FC; g.fillText(b.teks, P + 32 + b.x, by);
      });
      y += tinggi + 20;
    }

    g.fillStyle = '#E6E8F0'; g.fillRect(0, H - 80, W, 80);
    g.fillStyle = '#5A6070'; g.font = `500 26px ${FONT}`;
    g.fillText(`Dibuat ${sekarangWIB()} WIB · LTS Driver`, P, H - 30);
    return c;
  }
  const fileGambar = (canvas, nama) =>
    new Promise((ok) => canvas.toBlob((b) => ok(new File([b], nama, { type: 'image/jpeg' })), 'image/jpeg', 0.92));

  async function bagikanFile(files, judul, teks) {
    try {
      if (navigator.canShare && navigator.canShare({ files })) {
        await navigator.share({ files, title: judul, text: teks || judul });
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return; // dibatalkan pengguna
    }
    // Cadangan: unduh file satu per satu (misalnya di laptop)
    files.forEach((f, i) => setTimeout(() => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(f); a.download = f.name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }, i * 400));
    pesan(files.length > 1 ? `${files.length} gambar diunduh.` : 'Gambar diunduh.');
  }

  function lihatDetail(t) {
    if (!t) return;
    const canvas = gambarPerjalanan(t);
    const url = canvas.toDataURL('image/jpeg', 0.92);
    bukaSheet(
      'Detail ' + (t.Plat || ''),
      `<img src="${url}" alt="Detail perjalanan ${esc(t.Plat)}" class="w-full rounded-lg border border-light-outline-variant">
      <div class="grid grid-cols-2 gap-gutter-sm">
        <button type="button" id="btn-bagi" class="inline-flex items-center justify-center gap-gutter-xs min-h-11 rounded-full bg-light-primary-container text-light-on-primary font-headline text-label-md"><span class="material-symbols-outlined text-[20px]" aria-hidden="true">share</span>Bagikan JPEG</button>
        <button type="button" id="btn-unduh" class="inline-flex items-center justify-center gap-gutter-xs min-h-11 rounded-full border border-light-outline-variant text-light-primary font-headline text-label-md"><span class="material-symbols-outlined text-[20px]" aria-hidden="true">download</span>Unduh</button>
      </div>
      <button type="button" id="btn-kembali-armada" class="inline-flex items-center justify-center gap-gutter-xs min-h-10 font-headline text-label-md text-light-primary"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>Kembali ke Posisi Armada</button>
      <p class="font-body text-label-sm text-light-on-surface-variant">Gambar tidak memuat nominal Rupiah. Bisa dikirim lewat WhatsApp ke kantor tujuan.</p>`,
      null,
      () => {
        $('#btn-bagi').addEventListener('click', async () => {
          const g = gpsMuat(t);
          bagikanFile([await fileGambar(canvas, namaFile(t))], `Info muatan ${t.Plat}`, `Info muatan ${t.Plat}${g ? `\nLokasi muat: ${g.url}` : ''}`);
        });
        $('#btn-unduh').addEventListener('click', () => {
          const a = document.createElement('a');
          a.href = url; a.download = namaFile(t);
          document.body.appendChild(a); a.click(); a.remove();
        });
        $('#btn-kembali-armada').addEventListener('click', lihatArmada);
      }
    );
  }

  /* ---------- Laporan bulanan dalam bentuk foto (Super Admin) ---------- */
  function gambarLaporan(b) {
    const W = 1080, P = 64, LB = W - P * 2;
    const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    const rpTeks = (n) => 'Rp ' + ribuan(Math.round(n || 0));
    // Urutan kota tetap: Banjarmasin, Balikpapan, Surabaya (lalu kota lain jika ada)
    const peta = {};
    (b.nominalPerTujuan || []).forEach((x) => (peta[x.nama] = x.rp));
    const kota = KOTA_TUJUAN.concat(Object.keys(peta).filter((k) => !KOTA_TUJUAN.includes(k)));
    const nominal = kota.map((k) => ({ nama: k, rp: peta[k] || 0 }));
    const totalRp = nominal.reduce((t, x) => t + x.rp, 0);
    // Hanya trip muat dari Jakarta
    const u = b.unitJkt || { kantor: 0, sewa: 0, luar: 0 };
    const unit = [
      ['Jumlah truk muat kantor', u.kantor],
      ['Jumlah truk sewa', u.sewa],
      ['Jumlah truk muat luar', u.luar],
    ];
    const totalUnit = unit.reduce((t, x) => t + (x[1] || 0), 0);
    const H = 250 + 60 + 50 + nominal.length * 70 + 30 + 80 + (b.nominalBelum ? 60 : 0) + 60 + 50 + unit.length * 70 + 30 + 80 + 50 + 110;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#004E9F'; g.fillRect(0, 0, W, 250);
    g.fillStyle = '#FFFFFF'; g.font = `600 30px ${FONT}`; g.fillText('PT. LINTASINDO TRUCKING SOLUTION · LAPORAN BULANAN', P, 72);
    g.font = `800 84px ${FONT}`; g.fillText(b.label, P, 175);
    g.fillStyle = '#BFE3FF'; g.font = `600 30px ${FONT}`; g.fillText('Rekap muatan dan unit truk · muat dari Jakarta', P, 225);
    const baris = (kiri, kanan, y, o = {}) => {
      g.fillStyle = o.warna || '#191C20'; g.font = o.font || `500 40px ${FONT}`;
      g.fillText(kiri, P + (o.indent || 0), y);
      g.textAlign = 'right'; g.font = o.fontKanan || o.font || `600 40px ${FONT}`; g.fillStyle = o.warnaKanan || '#191C20';
      g.fillText(kanan, W - P, y); g.textAlign = 'left';
    };
    const garis = (y) => { g.fillStyle = '#C1C7D4'; g.fillRect(P, y, LB, 3); };
    let y = 250 + 60;
    g.fillStyle = '#5A6070'; g.font = `600 30px ${FONT}`; g.fillText('NOMINAL MUATAN KANTOR', P, y); y += 50;
    nominal.forEach((x) => {
      g.fillStyle = warnaTujuan(x.nama); g.beginPath(); g.arc(P + 14, y + 26, 14, 0, Math.PI * 2); g.fill();
      baris(x.nama, rpTeks(x.rp), y + 40, { indent: 44 });
      y += 70;
    });
    y += 10; garis(y); y += 20;
    baris('Total', rpTeks(totalRp), y + 50, { font: `800 46px ${FONT}` }); y += 80;
    if (b.nominalBelum) {
      g.fillStyle = '#9A4A00'; g.font = `600 30px ${FONT}`;
      g.fillText(`${b.nominalBelum} muatan kantor belum diisi nominal (belum termasuk total)`, P, y + 30); y += 60;
    }
    y += 60;
    g.fillStyle = '#5A6070'; g.font = `600 30px ${FONT}`; g.fillText('JUMLAH UNIT TRUK', P, y); y += 50;
    unit.forEach(([l, n]) => { baris(l, `${n || 0} unit`, y + 40); y += 70; });
    y += 10; garis(y); y += 20;
    baris('Total', `${totalUnit} unit`, y + 50, { font: `800 46px ${FONT}` }); y += 80;
    g.fillStyle = '#5A6070'; g.font = `500 28px ${FONT}`;
    g.fillText('Hanya trip muat dari Jakarta · truk sewa dihitung terpisah', P, y + 20);
    g.fillStyle = '#E6E8F0'; g.fillRect(0, H - 80, W, 80);
    g.fillStyle = '#5A6070'; g.font = `500 26px ${FONT}`;
    g.fillText(`Dibuat ${sekarangWIB()} WIB · LTS Driver`, P, H - 30);
    return c;
  }

  function lihatFotoLaporan(b) {
    if (!b) return;
    const canvas = gambarLaporan(b);
    const url = canvas.toDataURL('image/jpeg', 0.92);
    const nama = `LTS-Laporan-${b.label.replace(/\s+/g, '-')}.jpg`;
    bukaSheet(
      'Laporan ' + b.label,
      `<img src="${url}" alt="Laporan bulanan ${esc(b.label)}" class="w-full rounded-lg border border-light-outline-variant">
      <div class="grid grid-cols-2 gap-gutter-sm">
        <button type="button" id="btn-bagi" class="inline-flex items-center justify-center gap-gutter-xs min-h-11 rounded-full bg-light-primary-container text-light-on-primary font-headline text-label-md"><span class="material-symbols-outlined text-[20px]" aria-hidden="true">share</span>Bagikan foto</button>
        <button type="button" id="btn-unduh" class="inline-flex items-center justify-center gap-gutter-xs min-h-11 rounded-full border border-light-outline-variant text-light-primary font-headline text-label-md"><span class="material-symbols-outlined text-[20px]" aria-hidden="true">download</span>Unduh</button>
      </div>
      <p class="font-body text-label-sm text-light-on-surface-variant">Foto ini memuat nominal Rupiah. Bagikan hanya ke pihak yang berwenang.</p>`,
      null,
      () => {
        $('#btn-bagi').addEventListener('click', async () => bagikanFile([await fileGambar(canvas, nama)], `Laporan LTS ${b.label}`));
        $('#btn-unduh').addEventListener('click', () => {
          const a = document.createElement('a');
          a.href = url; a.download = nama;
          document.body.appendChild(a); a.click(); a.remove();
        });
      }
    );
  }

  /* ---------- Input manual oleh Super Admin (supir belum pakai aplikasi) ---------- */
  const sekarangLokal = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 16); // WIB, yyyy-MM-ddTHH:mm
  // Tanggal + jam 24 jam WIB (jam & menit pakai pilihan agar tidak tampil AM/PM)
  const fieldWaktu = (labelTgl, labelJam, awal) => {
    const n = sekarangLokal();
    const v = String(awal || n).replace(' ', 'T');
    const jamO = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
    const mntO = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
    const sel = (name, opsi, nilai) =>
      `<select name="${name}" class="${kelasInput} !px-gutter-sm tabular-nums">${opsi.map((o) => `<option ${o === nilai ? 'selected' : ''}>${o}</option>`).join('')}</select>`;
    return `<div class="grid grid-cols-[1.3fr_1fr] gap-gutter-sm items-end">
      ${field(labelTgl, `<input name="tanggal" type="date" required max="${n.slice(0, 10)}" class="${kelasInput}" value="${v.slice(0, 10)}">`)}
      ${field(labelJam + ' (WIB)', `<div class="grid grid-cols-[1fr_auto_1fr] items-center gap-1">${sel('jj', jamO, v.slice(11, 13))}<b>:</b>${sel('mm', mntO, v.slice(14, 16))}</div>`)}
    </div>`;
  };
  const gabungWaktu = (v) => `${v.tanggal}T${v.jj || '00'}:${v.mm || '00'}`;
  const inputFoto = (id) => `
    <input type="file" accept="image/*" capture="environment" id="${id}" class="sr-only">
    <label for="${id}" class="cursor-pointer h-24 rounded-md border-2 border-dashed border-light-outline-variant bg-light-surface-container-low flex items-center justify-center overflow-hidden">
      <img id="${id}-pv" hidden alt="Foto" class="w-full h-full object-cover">
      <span id="${id}-ik" class="flex flex-col items-center text-light-on-surface-variant"><span class="material-symbols-outlined text-[28px]" aria-hidden="true">photo_camera</span><span class="font-body text-label-sm">Opsional</span></span>
    </label>`;
  const pasangFoto = (id, simpan) => {
    $('#' + id).addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      simpan(await kompresFoto(f));
      $('#' + id + '-pv').src = URL.createObjectURL(f);
      $('#' + id + '-pv').hidden = false;
      $('#' + id + '-ik').hidden = true;
    });
  };

  /** Catat muat manual (t = null) atau edit perjalanan berjalan (t = data perjalanan) */
  function formPerjalanan(t) {
    const baru = !t;
    t = t || { JenisMuatan: 'Kantor' };
    const jalanLain = (data.berjalan || []).filter((x) => x.ID !== t.ID);
    const platSibuk = jalanLain.map((x) => x.Plat);
    const supirSibuk = jalanLain.map((x) => x.IDSupir);
    const daftarSupir = data.supir.filter((s) => s.Role === 'supir' && (s.Status === 'Aktif' || s.ID === t.IDSupir));
    const idAwal = t.IDSupir === 'MANUAL' ? '__lain' : t.IDSupir || '';
    const opsiSupir = [['', '— Pilih supir —']]
      .concat(daftarSupir.map((s) => [s.ID, s.Nama + (supirSibuk.includes(s.ID) ? ' (masih jalan)' : '') + (s.PlatAktif ? ' · ' + s.PlatAktif : '')]))
      .concat([['__lain', '+ Supir lain (ketik nama)']]);
    const opsiTruk = [['', '— Pilih kendaraan —']]
      .concat(
        data.kendaraan
          .filter((k) => (k.Status !== 'Nonaktif' && !platSibuk.includes(k.Plat)) || k.Plat === t.Plat)
          .map((k) => [k.Plat, `${k.Plat}${k.Jenis ? ' · ' + k.Jenis : ''}${k.Kepemilikan === 'Sewa' ? ' · SEWA ' + (k.Vendor || '') : ''}`])
      )
      .concat(baru ? [['__sewa', '+ Kendaraan sewa baru (ketik nopol)']] : []);
    let foto = '';
    bukaSheet(
      baru ? 'Catat Muat Manual' : 'Edit Perjalanan · ' + t.Plat,
      `
      ${baru ? '<p class="font-body text-label-sm text-light-on-surface-variant">Untuk supir yang belum memakai aplikasi. Tidak ada GPS, jadi jarak tidak dihitung.</p>' : ''}
      ${field('Supir', pilih('IDSupir', opsiSupir, idAwal))}
      <div id="blok-nama-lain" ${idAwal === '__lain' ? '' : 'hidden'} class="flex flex-col gap-gutter-sm rounded-lg bg-light-surface-container-low p-gutter-sm">
        <span class="font-body text-label-sm text-light-on-surface-variant">Supir tanpa akun, misalnya supir dari vendor mobil sewa.</span>
        ${field('Nama supir', `<input name="NamaSupir" class="${kelasInput}" value="${idAwal === '__lain' ? esc(t.Nama) : ''}" placeholder="Nama supir">`)}
        ${field('HP supir (opsional)', `<input name="HPSupir" type="tel" class="${kelasInput}" value="${t.SupirHP ? '0' + esc(String(t.SupirHP).replace(/^62/, '')) : ''}" placeholder="0812...">`)}
      </div>
      ${field('Kendaraan (nopol)', pilih('plat', opsiTruk, t.Plat || ''), 'Terisi otomatis dari kendaraan supir, bisa diganti. Kendaraan yang sedang jalan tidak ditampilkan.')}
      <div id="blok-sewa" hidden class="flex flex-col gap-gutter-sm rounded-lg bg-light-surface-container-low p-gutter-sm">
        <span class="font-body text-label-sm text-light-on-surface-variant">Kendaraan sewa langsung terdaftar di menu Kendaraan dengan tanda SEWA.</span>
        <div class="grid grid-cols-2 gap-gutter-sm">
          ${field('Nopol', `<input name="platSewa" class="${kelasInput} font-mono uppercase" placeholder="B 1234 XYZ">`)}
          ${field('Jenis', `<input name="jenisSewa" class="${kelasInput}" placeholder="Tronton">`)}
        </div>
        ${field('Vendor / pemilik', `<input name="vendorSewa" class="${kelasInput}" placeholder="CV Sumber Jaya">`)}
        ${field('Sewa sampai (opsional)', `<input name="sewaSampai" type="date" class="${kelasInput}">`)}
      </div>
      ${fieldWaktu('Tanggal muat', 'Jam muat', t.CheckIn)}
      ${field('Lokasi muat / rute', `<input name="lokasi" class="${kelasInput}" value="${esc(t.LokasiMuat || '')}" placeholder="Gudang Jakarta">`)}
      ${field('Muat dari', pilih('asal', [['Jakarta', 'Jakarta'], ['Surabaya', 'Surabaya / Timur (tanpa persentase)']], t.Asal || 'Jakarta'))}
      ${field('Jenis muatan', pilih('jenisMuatan', [['Kantor', 'Muatan Kantor'], ['Luar', 'Muatan Luar']], t.JenisMuatan))}
      ${field('Ongkos / uang jalan (Rp)', inputAngka('ongkos', t.Ongkos || '', '2.500.000'))}
      <div id="blok-pj-manual" ${t.JenisMuatan === 'Luar' ? '' : 'hidden'} class="flex flex-col gap-gutter-sm rounded-lg bg-warning-container/60 p-gutter-sm">
        ${field('Penanggung jawab muatan luar', `<input name="pjNama" class="${kelasInput}" value="${esc(t.PJNama || '')}" placeholder="Nama PJ / pemilik barang">`)}
        ${field('HP penanggung jawab', `<input name="pjHP" type="tel" class="${kelasInput}" value="${t.PJHP ? '0' + esc(String(t.PJHP).replace(/^62/, '')) : ''}" placeholder="0812...">`)}
      </div>
      <div class="grid grid-cols-2 gap-gutter-sm">
        ${field('KM odometer (opsional)', inputAngka('km', t.KmMuat || '', '152.340'))}
        ${field('Total tonase (kg)', inputAngka('tonase', t.Tonase || '', '25.000'))}
      </div>
      ${baru ? `<div class="flex flex-col gap-gutter-xs"><span class="font-body text-label-md">Foto muat (opsional)</span>${inputFoto('foto-muat-manual')}</div>` : `<button type="button" id="btn-hapus-trip" class="inline-flex items-center justify-center gap-gutter-xs min-h-11 rounded-full border border-light-error text-light-error font-headline text-label-md"><span class="material-symbols-outlined text-[20px]" aria-hidden="true">delete</span>Hapus perjalanan ini</button>`}
    `,
      (v) => {
        if (v.IDSupir === '__lain') v.IDSupir = '';
        else v.NamaSupir = '';
        if (v.plat === '__sewa') v.plat = '';
        else v.platSewa = '';
        const isi = { ...v, waktu: gabungWaktu(v), ongkos: angka(v.ongkos), km: angka(v.km), tonase: angka(v.tonase) };
        return baru ? api('tripManual', { data: { ...isi, tipe: 'muat', foto } }) : api('editTrip', { data: { ...isi, ID: t.ID } });
      },
      () => {
        const f = $('#sheet-form');
        const selSupir = f.querySelector('[name=IDSupir]');
        const selTruk = f.querySelector('[name=plat]');
        selSupir.addEventListener('change', () => {
          $('#blok-nama-lain').hidden = selSupir.value !== '__lain';
          // Kendaraan mengikuti kendaraan yang terdaftar di akun supir (jika tersedia)
          const s = data.supir.find((x) => x.ID === selSupir.value);
          if (s && s.PlatAktif && [...selTruk.options].some((o) => o.value === s.PlatAktif)) selTruk.value = s.PlatAktif;
        });
        selTruk.addEventListener('change', () => ($('#blok-sewa').hidden = selTruk.value !== '__sewa'));
        f.querySelector('[name=jenisMuatan]').addEventListener('change', (e) => ($('#blok-pj-manual').hidden = e.target.value !== 'Luar'));
        if (baru) pasangFoto('foto-muat-manual', (x) => (foto = x));
        else $('#btn-hapus-trip').addEventListener('click', () => hapusPerjalanan(t));
      }
    );
  }

  function formBongkarManual(t) {
    let foto = '';
    bukaSheet(
      'Check-out Manual · ' + t.Plat,
      `
      <p class="font-body text-body-md"><b>${esc(t.Nama)}</b> · muat ${esc(String(t.CheckIn).slice(0, 16))} · ${esc(t.LokasiMuat)}</p>
      ${fieldWaktu('Tanggal bongkar', 'Jam bongkar')}
      ${field('Lokasi bongkar (opsional)', `<input name="lokasi" class="${kelasInput}" placeholder="Banjarmasin">`)}
      <div class="flex flex-col gap-gutter-xs"><span class="font-body text-label-md">Foto bongkar (opsional)</span>${inputFoto('foto-bongkar-manual')}</div>
    `,
      (v) => api('tripManual', { data: { ...v, waktu: gabungWaktu(v), tipe: 'bongkar', ID: t.ID, foto } }),
      () => pasangFoto('foto-bongkar-manual', (x) => (foto = x))
    );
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

    // Urut jabatan: Super Admin → Admin → Supir, lalu nama A–Z
    const URUT_PERAN = { admin: 0, kantor: 1, supir: 2 };
    const list = data.supir
      .filter((s) => filterSupir === 'Semua' || s.Status === filterSupir)
      .slice()
      .sort((a, b) => (URUT_PERAN[a.Role] ?? 9) - (URUT_PERAN[b.Role] ?? 9) || String(a.Nama).localeCompare(String(b.Nama), 'id'));
    $('#list-supir').innerHTML = list.length
      ? list
          .map(
            (s) => `
        <button type="button" data-supir="${esc(s.ID)}" class="text-left ${KARTU} flex items-center gap-gutter-md hover:bg-light-surface-container-low">
          <span class="w-11 h-11 rounded-full bg-light-surface-container text-light-primary flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined" aria-hidden="true">${s.Role === 'admin' ? 'admin_panel_settings' : s.Role === 'kantor' ? 'support_agent' : 'person'}</span>
          </span>
          <span class="flex-1 min-w-0">
            <span class="block font-headline text-title-md truncate">${esc(s.Nama)}${s.Role !== 'supir' ? ' · ' + LABEL_PERAN[s.Role] : ''}</span>
            <span class="block font-body text-label-sm text-light-on-surface-variant truncate">+${esc(s.HP)}${s.PlatAktif ? ' · ' + esc(s.PlatAktif) : ''}${s.LinkKTP ? ' · berkas ✓' : ''}</span>
          </span>
          <span class="flex flex-col items-end gap-0.5 shrink-0">${badge(s.Status)}${s.Role === 'supir' && s.sim ? badge(s.sim.status, 'SIM: ' + teksDokumen({ nama: 'SIM', tgl: s.sim.tgl, sisaHari: s.sim.sisaHari })) : ''}</span>
        </button>`
          )
          .join('')
      : '<p class="font-body text-body-md text-light-on-surface-variant">Belum ada data.</p>';
    document.querySelectorAll('[data-supir]').forEach((b) =>
      b.addEventListener('click', () => formSupir(data.supir.find((s) => s.ID === b.dataset.supir)))
    );
  }

  /* ---------- Kendaraan ---------- */
  /** "s/d 12 Mar 2027" / "habis 3 hr lalu" / "belum diisi" */
  function teksDokumen(d) {
    if (!d.tgl) return 'belum diisi';
    const tgl = new Date(d.tgl + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    if (d.sisaHari < 0) return `habis ${tgl}`;
    if (d.sisaHari <= 30) return `${tgl} (${d.sisaHari} hr lagi)`;
    return `s/d ${tgl}`;
  }

  function renderKendaraan() {
    $('#list-kendaraan').innerHTML = data.kendaraan.length
      ? data.kendaraan
          .map((k) => {
            const supir = data.supir.filter((s) => s.PlatAktif === k.Plat).map((s) => s.Nama);
            const banBermasalah = k.ban.filter((b) => b.kondisi !== 'aman').length;
            return `
        <button type="button" data-kendaraan="${esc(k.ID)}" class="text-left ${KARTU} flex flex-col gap-gutter-sm hover:bg-light-surface-container-low">
          <span class="flex items-center gap-gutter-md">
            <span class="w-11 h-11 rounded-lg bg-light-surface-container text-light-primary flex items-center justify-center shrink-0">
              <span class="material-symbols-outlined" aria-hidden="true">local_shipping</span>
            </span>
            <span class="flex-1 min-w-0">
              <span class="block font-mono text-title-md">${esc(k.Plat)}</span>
              <span class="block font-body text-label-sm text-light-on-surface-variant truncate">${esc(k.Jenis || '-')} · ${supir.length ? 'Supir: ' + esc(supir.join(', ')) : 'Belum ada supir'}</span>
              ${k.Kepemilikan === 'Sewa' ? `<span class="inline-flex mt-0.5 px-gutter-sm py-0.5 rounded-full font-body text-label-sm bg-warning-container text-on-warning-container">SEWA${k.Vendor ? ' · ' + esc(k.Vendor) : ''}${k.SewaSampai ? ' · s/d ' + esc(k.SewaSampai) : ''}</span>` : ''}
            </span>
            ${badge(k.Status)}
          </span>
${k.Kepemilikan === 'Sewa' ? '' : `          <span class="flex flex-wrap gap-gutter-xs">
            <span class="inline-flex px-gutter-sm py-0.5 rounded-full font-body text-label-sm bg-light-surface-container-low tabular-nums">${ribuan(k.KmTerakhir)} km</span>
            ${badge(k.oli.status, 'Oli: ' + labelKondisi[k.oli.status])}
            ${badge(banBermasalah ? 'pantau' : 'aman', `Ban: ${k.ban.length}${banBermasalah ? ' (' + banBermasalah + ' perlu cek)' : ''}`)}
            <span class="inline-flex px-gutter-sm py-0.5 rounded-full font-body text-label-sm bg-light-surface-container-low">Perlengkapan: ${k.Perlengkapan.length}</span>
          </span>
          <span class="flex flex-wrap gap-gutter-xs">
            ${(k.dokumen || []).map((d) => badge(d.status, `${d.nama}: ${teksDokumen(d)}`)).join('')}
          </span>`}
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
  const inputAngka = (name, nilai, ph = '') =>
    `<input name="${name}" inputmode="numeric" autocomplete="off" class="${kelasInput} tabular-nums" value="${nilai === '' || nilai == null ? '' : ribuan(nilai)}" placeholder="${ph}">`;

  function bukaSheet(judul, isiHtml, aksi, setelahTampil) {
    $('#sheet-judul').textContent = judul;
    $('#sheet-isi').innerHTML = isiHtml;
    $('#sheet-pesan').hidden = true;
    simpanAksi = aksi;
    $('#sheet-simpan').hidden = !aksi; // tanpa aksi = hanya tampilan info
    // Tombol Kembali HP menutup form ini, bukan keluar aplikasi
    if ($('#sheet').hidden) history.pushState({ sheet: 1, tab: tabAktif }, '');
    $('#sheet').hidden = false;
    $('#sheet-form').scrollTop = 0;
    $('#sheet-isi').querySelectorAll('input[inputmode="numeric"]:not([name="PIN"])').forEach(formatRibuan);
    if (setelahTampil) setelahTampil();
  }
  const tutupSheet = () => {
    if ($('#sheet').hidden) return;
    if (history.state && history.state.sheet) history.back(); // popstate akan menyembunyikan
    else $('#sheet').hidden = true;
  };
  $('#sheet-tutup').addEventListener('click', tutupSheet);
  $('#sheet').addEventListener('click', (e) => e.target.id === 'sheet' && tutupSheet());

  $('#sheet-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#sheet-simpan');
    const fd = new FormData(e.target);
    const nilai = Object.fromEntries(fd.entries());
    nilai.Perlengkapan = fd.getAll('Perlengkapan').concat(
      String(nilai.PerlengkapanLain || '').split(',').map((x) => x.trim()).filter(Boolean)
    );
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
      if (!$('#tab-nominal').hidden) await muatNominal();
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
    const JENIS_BERKAS = [['ktp', 'LinkKTP', 'KTP', 'badge', 'environment'], ['sim', 'LinkSIM', 'SIM', 'id_card', 'environment'], ['selfie', 'LinkSelfie', 'Selfie', 'photo_camera_front', 'user']];
    const berkasBaru = {};
    const berkas = JENIS_BERKAS.map(
      ([k, kol, t, ikon, cap]) => `
        <div class="flex flex-col gap-gutter-xs rounded-lg bg-light-surface-container-lowest border border-light-outline-variant p-gutter-xs">
          <span class="font-body text-label-md text-center">${t}</span>
          <input type="file" accept="image/*" capture="${cap}" id="up-${k}" class="sr-only">
          <label for="up-${k}" class="cursor-pointer h-20 rounded-md bg-light-surface-container-low flex items-center justify-center overflow-hidden">
            <img id="pv-${k}" hidden alt="${t}" class="w-full h-full object-cover">
            <span id="ik-${k}" class="material-symbols-outlined text-[28px] ${s[kol] ? 'text-success' : 'text-light-on-surface-variant'}" aria-hidden="true">${s[kol] ? 'task' : ikon}</span>
          </label>
          <span id="st-${k}" class="font-body text-label-sm text-center ${s[kol] ? 'text-success' : 'text-light-on-surface-variant'}">${s[kol] ? 'Ada' : 'Belum ada'}</span>
          ${s[kol] ? `<a href="${esc(s[kol])}" target="_blank" rel="noopener" class="font-body text-label-sm text-center text-light-primary underline">Lihat</a>` : ''}
        </div>`
    ).join('');
    bukaSheet(
      baru ? 'Tambah Supir' : s.Status === 'Menunggu' ? 'Verifikasi Pendaftar' : 'Edit Akun',
      `
      <div class="flex flex-col gap-gutter-xs rounded-lg bg-light-surface-container-low p-gutter-sm">
        <span class="font-body text-label-md">Foto dokumen ${s.Status === 'Menunggu' ? '(cek kesesuaian wajah &amp; nama)' : ''}</span>
        <span class="font-body text-label-sm text-light-on-surface-variant">Ketuk kotak untuk mengambil atau mengganti foto.</span>
        <div class="grid grid-cols-3 gap-gutter-xs">${berkas}</div>
      </div>
      ${field('Nama lengkap', `<input name="Nama" required class="${kelasInput}" value="${esc(s.Nama)}">`)}
      ${field('Nomor HP', `<input name="HP" autocomplete="off" type="tel" inputmode="tel" required class="${kelasInput}" value="${s.HP ? '0' + esc(String(s.HP).replace(/^62/, '')) : ''}" placeholder="0812 3456 7890">`)}
      ${field(baru ? 'PIN 6 digit' : 'PIN baru (opsional)', `<input name="PIN" autocomplete="new-password" inputmode="numeric" maxlength="6" ${baru ? 'required' : ''} class="${kelasInput} font-mono tracking-widest" placeholder="••••••">`, baru ? 'Berikan PIN ini ke supir.' : 'Isi hanya jika ingin mengganti/reset PIN.')}
      ${field('Kendaraan yang dibawa', pilih('PlatAktif', opsiPlat, s.PlatAktif))}
      ${field('SIM berlaku s/d', `<input name="TglSIM" type="date" class="${kelasInput}" value="${esc(s.TglSIM || '')}">`, 'Peringatan muncul 30 hari sebelum SIM habis.')}
      <div class="grid grid-cols-2 gap-gutter-sm">
        ${field('Status', pilih('Status', [['Aktif', 'Aktif'], ['Menunggu', 'Menunggu'], ['Nonaktif', 'Nonaktif'], ['Ditolak', 'Ditolak']], s.Status))}
        ${field('Peran', pilih('Role', [['supir', 'Supir'], ['kantor', 'Admin'], ['admin', 'Super Admin']], s.Role))}
      </div>
    `,
      (v) => api('simpanSupir', { data: { ...v, ID: s.ID || '', ...berkasBaru } }),
      () => {
        JENIS_BERKAS.forEach(([k]) => {
          const inp = $('#up-' + k);
          inp.addEventListener('change', async () => {
            if (!inp.files[0]) return;
            try {
              berkasBaru[k] = await kompresFoto(inp.files[0], 1280, 0.72);
              $('#pv-' + k).src = berkasBaru[k];
              $('#pv-' + k).hidden = false;
              $('#ik-' + k).hidden = true;
              $('#st-' + k).textContent = 'Siap diunggah';
              $('#st-' + k).className = 'font-body text-label-sm text-center text-light-primary';
            } catch (err) {
              alert(err.message);
            }
          });
        });
      }
    );
  }

  function formKendaraan(k) {
    const baru = !k;
    k = k || { Status: 'Aktif', IntervalOli: 10000, Perlengkapan: PERLENGKAPAN_STANDAR.slice(0, 6), ban: [], KmTerakhir: '', KmGantiOli: '' };
    const lain = k.Perlengkapan.filter((p) => !PERLENGKAPAN_STANDAR.includes(p));
    const cekbox = PERLENGKAPAN_STANDAR.map(
      (p) => `<label class="flex items-center gap-gutter-xs min-h-10 font-body text-body-md"><input type="checkbox" name="Perlengkapan" value="${esc(p)}" ${k.Perlengkapan.includes(p) ? 'checked' : ''} class="w-5 h-5 rounded border-light-outline">${esc(p)}</label>`
    ).join('');
    const daftarBan = (k.ban || [])
      .map(
        (b) => `<button type="button" data-ban="${esc(b.ID)}" class="text-left rounded-lg bg-light-surface-container-low p-gutter-sm flex flex-col gap-gutter-xs">
          <span class="flex justify-between gap-gutter-sm font-body text-label-md"><span class="truncate">${esc(b.Posisi)} · <span class="font-mono">${esc(b.KodeBan)}</span></span>${badge(b.kondisi, b.persen + '%')}</span>
          <span class="font-body text-label-sm text-light-on-surface-variant">${ribuan(b.kmPakai)} / ${ribuan(b.BatasKm)} km · ${b.bulan} / ${b.BatasBulan} bln · pasang ${esc(b.TglPasang)}</span>
        </button>`
      )
      .join('');

    bukaSheet(
      baru ? 'Tambah Kendaraan' : 'Kendaraan ' + k.Plat,
      `
      <div class="grid grid-cols-2 gap-gutter-sm">
        ${field('Plat nomor', `<input name="Plat" required class="${kelasInput} font-mono uppercase" value="${esc(k.Plat)}" placeholder="B 9482 UYT">`)}
        ${field('Status', pilih('Status', [['Aktif', 'Aktif'], ['Nonaktif', 'Nonaktif']], k.Status))}
      </div>
      ${field('Jenis kendaraan', `<input name="Jenis" class="${kelasInput}" value="${esc(k.Jenis)}" placeholder="Tronton Wingbox">`)}
      ${field('Kepemilikan', pilih('Kepemilikan', [['Milik sendiri', 'Milik sendiri'], ['Sewa', 'Sewa (dari vendor)']], k.Kepemilikan || 'Milik sendiri'))}
      <div id="blok-sewa-k" ${k.Kepemilikan === 'Sewa' ? '' : 'hidden'} class="flex flex-col gap-gutter-sm rounded-lg bg-warning-container/60 p-gutter-sm">
        ${field('Vendor / pemilik', `<input name="Vendor" class="${kelasInput}" value="${esc(k.Vendor || '')}" placeholder="CV Sumber Jaya">`)}
        ${field('Sewa sampai (opsional)', `<input name="SewaSampai" type="date" class="${kelasInput}" value="${esc(k.SewaSampai || '')}">`, 'Peringatan muncul 7 hari sebelum masa sewa habis. Oli, ban, dan surat kendaraan sewa tidak dipantau.')}
      </div>

      <div class="flex flex-col gap-gutter-sm rounded-lg border border-light-outline-variant p-gutter-sm">
        <span class="font-headline text-title-md">Masa berlaku surat</span>
        <span class="font-body text-label-sm text-light-on-surface-variant">Peringatan muncul 30 hari sebelum habis, juga lewat email harian.</span>
        ${field('Pajak tahunan berlaku s/d', `<input name="TglPajak" type="date" class="${kelasInput}" value="${esc(k.TglPajak || '')}">`)}
        ${field('STNK (5 tahunan) berlaku s/d', `<input name="TglSTNK" type="date" class="${kelasInput}" value="${esc(k.TglSTNK || '')}">`)}
        ${field('KIR berlaku s/d', `<input name="TglKIR" type="date" class="${kelasInput}" value="${esc(k.TglKIR || '')}">`)}
      </div>

      <div class="flex flex-col gap-gutter-sm rounded-lg border border-light-outline-variant p-gutter-sm">
        <span class="font-headline text-title-md">Oli &amp; KM</span>
        ${field('KM odometer terakhir', inputAngka('KmTerakhir', k.KmTerakhir, '152.340'), 'Otomatis diperbarui saat supir check-in muat.')}
        <div class="grid grid-cols-2 gap-gutter-sm">
          ${field('KM ganti oli terakhir', inputAngka('KmGantiOli', k.KmGantiOli, '150.000'))}
          ${field('Interval oli (km)', inputAngka('IntervalOli', k.IntervalOli, '10.000'))}
        </div>
        <span class="font-body text-label-sm text-light-on-surface-variant">10.000 km ≈ 6–7 PP Jakarta–Surabaya.${!baru && k.oli && k.oli.sisa !== null ? ` Status: <b>${labelKondisi[k.oli.status]}</b>, ${k.oli.sisa > 0 ? 'sisa ' + ribuan(k.oli.sisa) : 'lewat ' + ribuan(-k.oli.sisa)} km.` : ''}</span>
        ${baru ? '' : `<button type="button" id="btn-ganti-oli" class="inline-flex items-center justify-center gap-gutter-xs min-h-11 rounded-full border border-light-outline-variant text-light-primary font-headline text-label-md"><span class="material-symbols-outlined text-[20px]" aria-hidden="true">oil_barrel</span>Catat ganti oli sekarang</button>`}
      </div>

      <div class="flex flex-col gap-gutter-sm rounded-lg border border-light-outline-variant p-gutter-sm">
        <span class="font-headline text-title-md">Perlengkapan wajib</span>
        <span class="font-body text-label-sm text-light-on-surface-variant">Supir akan mencentang daftar ini setiap check-in muat.</span>
        <div class="grid grid-cols-2 gap-x-gutter-sm">${cekbox}</div>
        ${field('Perlengkapan lain (pisahkan dengan koma)', `<input name="PerlengkapanLain" class="${kelasInput}" value="${esc(lain.join(', '))}" placeholder="Rantai, Palu">`)}
      </div>

      ${baru ? '<p class="font-body text-label-sm text-light-on-surface-variant">Data ban bisa ditambahkan setelah kendaraan disimpan.</p>' : `
      <div class="flex flex-col gap-gutter-sm rounded-lg border border-light-outline-variant p-gutter-sm">
        <div class="flex items-center justify-between"><span class="font-headline text-title-md">Ban (${k.ban.length})</span>
          <button type="button" id="btn-tambah-ban" class="inline-flex items-center gap-gutter-xs px-gutter-md min-h-9 rounded-full bg-light-primary-container text-light-on-primary font-headline text-label-md"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>Ban</button>
        </div>
        ${daftarBan || '<span class="font-body text-label-sm text-light-on-surface-variant">Belum ada data ban.</span>'}
      </div>`}
    `,
      (v) => api('simpanKendaraan', { data: { ...v, ID: k.ID || '' } }),
      () => {
        const selMilik = $('#sheet-form').querySelector('[name=Kepemilikan]');
        selMilik.addEventListener('change', () => ($('#blok-sewa-k').hidden = selMilik.value !== 'Sewa'));
        $('#btn-ganti-oli')?.addEventListener('click', async () => {
          const masukan = prompt(`KM saat ganti oli untuk ${k.Plat}:`, ribuan(k.KmTerakhir));
          if (masukan === null) return;
          const r = await api('gantiOli', { data: { ID: k.ID, km: angka(masukan) } });
          if (!r.ok) return alert(r.message);
          tutupSheet();
          pesan(r.message);
          muat();
        });
        $('#btn-tambah-ban')?.addEventListener('click', () => formBan(k, null));
        document.querySelectorAll('[data-ban]').forEach((b) =>
          b.addEventListener('click', () => formBan(k, k.ban.find((x) => x.ID === b.dataset.ban)))
        );
      }
    );
  }

  function formBan(k, b) {
    const baru = !b;
    const hariIni = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });
    b = b || { TglPasang: hariIni, KmPasang: k.KmTerakhir, BatasKm: 80000, BatasBulan: 24, Status: 'Terpasang' };
    bukaSheet(
      (baru ? 'Tambah Ban · ' : 'Edit Ban · ') + k.Plat,
      `
      ${field('Posisi', pilih('Posisi', POSISI_BAN.map((p) => [p, p]).concat(POSISI_BAN.includes(b.Posisi) || !b.Posisi ? [] : [[b.Posisi, b.Posisi]]), b.Posisi))}
      ${field('Kode / nomor seri ban', `<input name="KodeBan" required class="${kelasInput} font-mono uppercase" value="${esc(b.KodeBan)}" placeholder="BS-2611-0042">`)}
      <div class="grid grid-cols-2 gap-gutter-sm">
        ${field('Tanggal pasang', `<input name="TglPasang" type="date" class="${kelasInput}" value="${esc(b.TglPasang)}">`)}
        ${field('KM saat pasang', inputAngka('KmPasang', b.KmPasang))}
        ${field('Batas pakai (km)', inputAngka('BatasKm', b.BatasKm, '80.000'))}
        ${field('Batas umur (bulan)', inputAngka('BatasBulan', b.BatasBulan, '24'))}
      </div>
      ${baru ? '' : field('Status', pilih('Status', [['Terpasang', 'Terpasang'], ['Dilepas', 'Dilepas / sudah diganti']], b.Status), 'Saat ban diganti: tandai ban lama "Dilepas", lalu tambah ban baru.')}
    `,
      (v) => api('simpanBan', { data: { ...v, ID: b.ID || '', Plat: k.Plat, KmPasang: angka(v.KmPasang), BatasKm: angka(v.BatasKm), BatasBulan: angka(v.BatasBulan) } })
    );
  }

  $('#btn-tambah-supir').addEventListener('click', () => formSupir(null));
  $('#btn-tambah-kendaraan').addEventListener('click', () => formKendaraan(null));

  /* ---------- Nominal muatan kantor ---------- */
  async function muatNominal() {
    if (!muatan.length) $('#list-nominal').innerHTML = '<p class="font-body text-body-md text-light-on-surface-variant">Memuat...</p>';
    try {
      const r = await api('daftarMuatan');
      if (!r.ok) return pesan(r.message || 'Gagal memuat.', true);
      muatan = r.data;
      renderNominal();
    } catch {
      pesan('Tidak bisa terhubung ke server.', true);
    }
  }

  function renderNominal() {
    const opsi = ['Belum diisi', 'Sudah diisi', 'Semua'];
    const cocok = (m, f) => f === 'Semua' || (f === 'Belum diisi' ? !m.terisi : m.terisi);
    $('#filter-nominal').innerHTML = opsi
      .map((f) => {
        const aktif = f === filterNominal;
        return `<button type="button" data-fnom="${f}" class="shrink-0 px-gutter-md min-h-9 rounded-full font-body text-label-md border ${aktif ? 'bg-light-primary-container text-light-on-primary border-light-primary-container' : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant'}">${f} (${muatan.filter((m) => cocok(m, f)).length})</button>`;
      })
      .join('');
    document.querySelectorAll('[data-fnom]').forEach((b) =>
      b.addEventListener('click', () => {
        filterNominal = b.dataset.fnom;
        renderNominal();
      })
    );
    const list = muatan.filter((m) => cocok(m, filterNominal));
    $('#list-nominal').innerHTML = list.length
      ? list
          .map(
            (m) => `
        <button type="button" data-nom="${esc(m.ID)}" ${!SUPER && m.terisi ? 'disabled' : ''} class="text-left ${KARTU} flex flex-col gap-gutter-sm ${!SUPER && m.terisi ? '' : 'hover:bg-light-surface-container-low'}">
          <span class="flex items-center justify-between gap-gutter-sm">
            <span class="font-mono text-title-md">${esc(m.Plat)}</span>
            ${m.terisi ? badge('Aktif', SUPER ? rupiah(m.Nominal) : 'Sudah diisi') : badge('Menunggu', 'Belum diisi')}
          </span>
          <span class="font-body text-label-sm text-light-on-surface-variant">${esc(m.Nama)} · muat ${esc(String(m.CheckIn).slice(0, 16))} · ${esc(m.LokasiMuat)}${m.Status === 'berjalan' ? ' · sedang jalan' : ''}</span>
          ${m.terisi ? `${blokTujuan(m.tujuan, m.Catatan)}
          ${SUPER ? `<span class="flex flex-wrap gap-x-gutter-md font-body text-label-sm tabular-nums">${(m.tujuan || []).map((x) => `<span>${esc(x.nama)}: <b>${rupiah(x.rp)}</b></span>`).join('')}</span>` : ''}
          <span class="font-body text-label-sm text-light-on-surface-variant">Diisi ${esc(m.NominalOleh)} · ${esc(m.NominalPada.slice(0, 16))}${SUPER ? '' : ' · hanya Super Admin yang bisa melihat Rupiah & mengubah'}</span>` : ''}
        </button>`
          )
          .join('')
      : `<p class="font-body text-body-md text-light-on-surface-variant">${filterNominal === 'Belum diisi' ? 'Semua muatan kantor sudah diisi nominal.' : 'Belum ada muatan kantor dalam 2 bulan terakhir.'}</p>`;
    document.querySelectorAll('[data-nom]:not([disabled])').forEach((b) =>
      b.addEventListener('click', () => formNominal(muatan.find((m) => m.ID === b.dataset.nom)))
    );
  }

  function formNominal(m) {
    const lihatRp = SUPER && m.terisi;
    const slot = [1, 2, 3].map((n) => ({
      n,
      nama: m['Tujuan' + n] || (n === 1 ? 'Banjarmasin' : n === 2 ? 'Balikpapan' : ''),
      posisi: m['Posisi' + n] || (n === 1 ? 'Depan' : 'Belakang'),
      rp: lihatRp ? m['Rp' + n] || '' : '',
    }));
    const opsiKota = (n, nilai) =>
      pilih('Tujuan' + n, (n === 3 ? [['', '— Tidak ada —']] : []).concat(KOTA_TUJUAN.concat(nilai && !KOTA_TUJUAN.includes(nilai) ? [nilai] : []).map((k) => [k, k])), nilai);
    const barisSlot = (x) => `
      <div class="flex flex-col gap-gutter-xs ${x.n === 3 ? 'border-t border-light-outline-variant pt-gutter-sm' : ''}">
        <div class="grid grid-cols-[1fr_7rem] gap-gutter-sm items-end">
          ${field('Tujuan ' + x.n + (x.n === 3 ? ' (opsional)' : ''), opsiKota(x.n, x.nama))}
          ${field('Posisi', pilih('Posisi' + x.n, [['Depan', 'Depan'], ['Belakang', 'Belakang']], x.posisi))}
        </div>
        ${field('Rp tujuan ' + x.n, inputAngka('Nominal' + x.n, x.rp, x.n === 1 ? '20.000.000' : '5.000.000'))}
      </div>`;
    bukaSheet(
      'Nominal · ' + m.Plat,
      `
      <p class="font-body text-label-sm text-light-on-surface-variant">${esc(m.Nama)} · muat ${esc(String(m.CheckIn).slice(0, 16))} WIB · ${esc(m.LokasiMuat)}</p>
      <div class="flex flex-col gap-gutter-sm rounded-lg border border-light-outline-variant p-gutter-sm">
        <span class="font-headline text-title-md">Nominal per tujuan</span>
        <span class="font-body text-label-sm text-light-on-surface-variant">Posisi bebas: beberapa tujuan boleh sama-sama Depan atau Belakang.</span>
        ${slot.map(barisSlot).join('')}
        ${field('Total tonase (kg)', inputAngka('Tonase', m.Tonase || '', '25.000'))}
        <div class="flex flex-col gap-gutter-xs border-t border-light-outline-variant pt-gutter-sm">
          <span class="font-headline text-label-md">Penanganan khusus (opsional)</span>
          <span class="font-body text-label-sm text-light-on-surface-variant">Satu baris per barang: tujuan, nomor (12XXXX), keterangan. Ketuk draf untuk mengisi keterangan.</span>
          <div id="cat-baris" class="flex flex-col gap-gutter-xs"></div>
          <div id="cat-draf" class="flex flex-wrap gap-1"></div>
          <button type="button" id="cat-tambah" class="self-start inline-flex items-center gap-1 px-gutter-sm min-h-9 rounded-full border border-light-outline-variant text-light-primary font-headline text-label-sm"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">add</span>Tambah baris</button>
          ${field('Catatan lain', `<textarea name="CatatanLain" rows="2" class="${kelasInput} py-gutter-sm" placeholder="Contoh: jangan ditumpuk"></textarea>`)}
          <input type="hidden" name="Catatan">
        </div>
      </div>
      <div id="hasil-bagi" class="flex flex-col gap-gutter-xs rounded-lg bg-light-surface-container-low p-gutter-sm"></div>
      ${SUPER ? '' : '<p class="font-body text-label-sm text-warning">Setelah disimpan, angka Rupiah hanya bisa dilihat dan diubah oleh Super Admin (persentase tetap terlihat). Periksa sebelum menyimpan.</p>'}
      ${SUPER ? `<button type="button" id="btn-hapus-trip" class="inline-flex items-center justify-center gap-gutter-xs min-h-11 rounded-full border border-light-error text-light-error font-headline text-label-md"><span class="material-symbols-outlined text-[20px]" aria-hidden="true">delete</span>Hapus perjalanan ini</button>` : ''}
    `,
      (v) => {
        // Ingat keterangan baru sebagai draf (di HP ini)
        try {
          const lama = JSON.parse(localStorage.getItem('ld-draf-catatan') || '[]');
          const baru = [...document.querySelectorAll('#cat-baris [data-c=ket]')].map((x) => x.value.trim()).filter(Boolean);
          localStorage.setItem('ld-draf-catatan', JSON.stringify([...new Set(baru.concat(lama))].slice(0, 7)));
        } catch (e) {}
        return api('simpanNominal', {
          data: {
            ID: m.ID, Catatan: v.Catatan, Tonase: angka(v.Tonase),
            Tujuan1: v.Tujuan1, Posisi1: v.Posisi1, Nominal1: angka(v.Nominal1),
            Tujuan2: v.Tujuan2, Posisi2: v.Posisi2, Nominal2: angka(v.Nominal2),
            Tujuan3: v.Tujuan3, Posisi3: v.Posisi3, Nominal3: v.Tujuan3 ? angka(v.Nominal3) : 0,
          },
        });
      },
      () => {
        const f = $('#sheet-form');
        const nilai = (nm) => f.querySelector(`[name=${nm}]`).value;
        // ---- Penanganan khusus terstruktur ----
        const DRAF_BAWAAN = ['Pecah belah', 'Baby roller 3 ton', 'Jangan ditumpuk', 'Mudah rusak', 'Barang cair'];
        let drafSimpan = [];
        try { drafSimpan = JSON.parse(localStorage.getItem('ld-draf-catatan') || '[]'); } catch (e) {}
        const daftarDraf = () => [...new Set(DRAF_BAWAAN.concat(drafSimpan))].slice(0, 12);
        const kodeAktif = () =>
          [1, 2, 3].filter((n) => n < 3 || nilai('Tujuan3')).map((n) => singkatTujuan(nilai('Tujuan' + n)));
        const wadah = $('#cat-baris');
        let fokusKet = null;
        const barisCatatan = (kode = '', no = '12', ket = '') => {
          const el = document.createElement('div');
          el.className = 'grid grid-cols-[4.5rem_6.5rem_1fr_2.25rem] gap-1 items-center';
          el.innerHTML = `<select data-c="kode" class="${kelasInput} !px-1 font-bold"></select>
            <input data-c="no" inputmode="tel" autocomplete="off" class="${kelasInput} !px-2 font-mono" placeholder="12XXXX" value="${esc(no)}">
            <input data-c="ket" autocomplete="off" class="${kelasInput} !px-2" placeholder="Keterangan" value="${esc(ket)}">
            <button type="button" data-c="hapus" aria-label="Hapus baris" class="inline-flex items-center justify-center min-h-10 rounded-full text-light-error"><span class="material-symbols-outlined text-[20px]" aria-hidden="true">close</span></button>`;
          isiKode(el.querySelector('[data-c=kode]'), kode);
          el.querySelector('[data-c=hapus]').addEventListener('click', () => { el.remove(); susunCatatan(); hitung(); });
          el.querySelector('[data-c=ket]').addEventListener('focus', (e) => (fokusKet = e.target));
          el.querySelectorAll('input, select').forEach((x) => ['input', 'change'].forEach((ev) => x.addEventListener(ev, () => { susunCatatan(); hitung(); })));
          wadah.appendChild(el);
          return el;
        };
        function isiKode(sel, pilihan) {
          const kode = kodeAktif();
          const v = pilihan || sel.value || kode[0];
          sel.innerHTML = [...new Set(kode.concat(v ? [v] : []))].map((k) => `<option ${k === v ? 'selected' : ''} style="color:${WARNA_KODE[k] || ''}">${esc(k)}</option>`).join('');
          sel.style.color = WARNA_KODE[sel.value] || '';
        }
        function susunCatatan() {
          const baris = [...wadah.children]
            .map((el) => {
              const sel = el.querySelector('[data-c=kode]');
              sel.style.color = WARNA_KODE[sel.value] || '';
              const no = el.querySelector('[data-c=no]').value.trim(), ket = el.querySelector('[data-c=ket]').value.trim();
              return ket ? `${sel.value} ${no || '-'} = ${ket}` : '';
            })
            .filter(Boolean);
          const lain = nilai('CatatanLain').trim();
          f.querySelector('[name=Catatan]').value = baris.concat(lain ? lain.split('\n').map((x) => x.trim()).filter(Boolean) : []).join('\n');
        }
        // Muat catatan lama
        const lainLama = [];
        String(m.Catatan || '').split('\n').map((x) => x.trim()).filter(Boolean).forEach((b) => {
          const r = RE_CATATAN.exec(b);
          if (r) barisCatatan(r[1].toUpperCase(), r[2] === '-' ? '' : r[2], r[3]); else lainLama.push(b);
        });
        f.querySelector('[name=CatatanLain]').value = lainLama.join('\n');
        $('#cat-tambah').addEventListener('click', () => barisCatatan().querySelector('[data-c=no]').focus());
        $('#cat-draf').innerHTML = daftarDraf()
          .map((d) => `<button type="button" data-draf="${esc(d)}" class="px-gutter-sm min-h-8 rounded-full bg-warning-container/70 font-body text-label-sm">${esc(d)}</button>`)
          .join('');
        $('#cat-draf').addEventListener('click', (e) => {
          const b = e.target.closest('[data-draf]');
          if (!b) return;
          // Isi kolom keterangan yang sedang dipilih / kosong pertama, atau buat baris baru
          let ket = fokusKet && fokusKet.isConnected ? fokusKet : [...wadah.querySelectorAll('[data-c=ket]')].find((x) => !x.value.trim());
          if (!ket) ket = barisCatatan().querySelector('[data-c=ket]');
          ket.value = b.dataset.draf;
          fokusKet = null;
          susunCatatan(); hitung();
        });
        // Tujuan berubah → perbarui pilihan kode
        f.querySelectorAll('[name^=Tujuan]').forEach((x) => x.addEventListener('change', () => { wadah.querySelectorAll('[data-c=kode]').forEach((sel) => isiKode(sel)); susunCatatan(); }));
        susunCatatan();
        const hitung = () => {
          const list = [1, 2, 3]
            .filter((n) => n < 3 || nilai('Tujuan3'))
            .map((n) => ({ nama: nilai('Tujuan' + n), posisi: nilai('Posisi' + n), rp: angka(nilai('Nominal' + n)) }));
          const t = list.reduce((a, x) => a + x.rp, 0);
          let sisa = 100;
          list.forEach((x, i) => {
            x.persen = !t ? 0 : i === list.length - 1 ? sisa : Math.round((x.rp / t) * 100);
            sisa -= x.persen;
          });
          const sama = new Set(list.map((x) => x.nama)).size !== list.length;
          $('#hasil-bagi').innerHTML =
            blokTujuan(list, nilai('Catatan').trim()) +
            list.map((x) => `<div class="flex justify-between font-body text-body-md tabular-nums"><span>${esc(x.nama)} (${esc(x.posisi)})</span><span><b>${x.persen}%</b> · ${rupiah(x.rp)}</span></div>`).join('') +
            (angka(nilai('Tonase')) ? `<div class="flex justify-between font-body text-body-md tabular-nums"><span>Total tonase</span><b>${ton(angka(nilai('Tonase')))}</b></div>` : '') +
            `<div class="flex justify-between font-headline text-title-md tabular-nums border-t border-light-outline-variant pt-gutter-xs"><span>Total</span><span>${rupiah(t)}</span></div>` +
            (sama ? '<p class="font-body text-label-sm text-light-error">Tujuan tidak boleh sama.</p>' : '');
        };
        $('#sheet-isi').querySelectorAll('input, select, textarea').forEach((el) => {
          el.addEventListener('input', () => { susunCatatan(); hitung(); });
          el.addEventListener('change', () => { susunCatatan(); hitung(); });
        });
        hitung();
        $('#btn-hapus-trip')?.addEventListener('click', () => hapusPerjalanan(m));
      }
    );
  }

  /** Super Admin: hapus perjalanan salah input / uji coba */
  async function hapusPerjalanan(t) {
    if (!confirm(`Hapus perjalanan ${t.Plat} · ${t.Nama} · muat ${String(t.CheckIn).slice(0, 16)}?\n\nData dihapus permanen dan tidak bisa dikembalikan.`)) return;
    try {
      const r = await api('hapusTrip', { data: { ID: t.ID } });
      if (!r.ok) return alert(r.message || 'Gagal menghapus.');
      $('#sheet').hidden = true;
      if (history.state && history.state.sheet) history.back();
      pesan(r.message);
      await muat();
      if (!$('#tab-nominal').hidden) await muatNominal();
      if (!$('#tab-laporan').hidden) muatLaporan();
    } catch {
      alert('Tidak bisa terhubung ke server.');
    }
  }

  /** Daftar perjalanan terakhir (termasuk yang sudah selesai) untuk dihapus jika salah input */
  async function lihatRiwayat() {
    bukaSheet('Riwayat Perjalanan', '<p class="font-body text-body-md text-light-on-surface-variant">Memuat...</p>', null);
    try {
      const r = await api('riwayat');
      if (!r.ok) return pesan(r.message || 'Gagal memuat.', true);
      const list = r.data || [];
      $('#sheet-isi').innerHTML =
        `<p class="font-body text-label-sm text-light-on-surface-variant">50 perjalanan terakhir. Hapus hanya data yang salah input atau uji coba.</p>` +
        (list.length
          ? list
              .map(
                (t) => `<div class="rounded-lg border border-light-outline-variant p-gutter-sm flex items-start justify-between gap-gutter-sm">
            <span class="min-w-0 flex flex-col">
              <span class="font-mono text-label-md">${esc(t.Plat)} <span class="font-body">${t.Status === 'berjalan' ? '· jalan' : '· selesai'}</span></span>
              <span class="font-body text-label-sm">${esc(t.Nama)} · ${esc(t.JenisMuatan || '-')}</span>
              <span class="font-body text-label-sm text-light-on-surface-variant">Muat ${esc(String(t.CheckIn).slice(0, 16))}${t.CheckOut ? ' → bongkar ' + esc(String(t.CheckOut).slice(0, 16)) : ''} WIB</span>
            </span>
            <button type="button" data-hapus="${esc(t.ID)}" aria-label="Hapus" class="w-10 h-10 shrink-0 rounded-full border border-light-error text-light-error inline-flex items-center justify-center"><span class="material-symbols-outlined text-[20px]" aria-hidden="true">delete</span></button>
          </div>`
              )
              .join('')
          : '<p class="font-body text-body-md text-light-on-surface-variant">Belum ada perjalanan.</p>');
      document.querySelectorAll('[data-hapus]').forEach((b) => b.addEventListener('click', () => hapusPerjalanan(list.find((x) => x.ID === b.dataset.hapus))));
    } catch {
      pesan('Tidak bisa terhubung ke server.', true);
    }
  }

  /* ---------- Laporan ---------- */
  async function muatLaporan() {
    $('#lap-bulan').innerHTML = '<p class="font-body text-body-md text-light-on-surface-variant">Memuat...</p>';
    try {
      const r = await api('laporan');
      if (!r.ok) return pesan(r.message || 'Gagal memuat laporan.', true);
      const maks = Math.max(1, ...r.bulan.map((b) => b.trip));
      const total = r.bulan.reduce((t, b) => ({ k: t.k + b.ongkosKantor, l: t.l + b.ongkosLuar }), { k: 0, l: 0 });
      $('#lap-bulan').innerHTML =
        r.bulan
          .map(
            (b, i) => `
        <div class="flex flex-col gap-gutter-xs">
          ${SUPER ? `<button type="button" data-foto-bulan="${i}" class="self-start inline-flex items-center gap-1 px-gutter-sm min-h-9 rounded-full border border-light-outline-variant text-light-primary font-headline text-label-sm"><span class="material-symbols-outlined text-[18px]" aria-hidden="true">photo_camera</span>Bagikan foto laporan ${esc(b.label)}</button>` : ''}
          <div class="flex justify-between font-body text-label-md"><span>${esc(b.label)}</span><span class="tabular-nums">${b.trip} trip${b.sewa ? ` (${b.sewa} sewa)` : ''} · ${b.mobilJalan} mobil · ±${ribuan(b.jarak || 0)} km</span></div>
          <div class="flex gap-gutter-sm font-body text-label-sm tabular-nums"><span class="text-light-primary">Dari Jakarta <b>${b.tripJkt ?? b.trip}</b></span><span class="text-success">Dari Surabaya <b>${b.tripSby ?? 0}</b></span></div>
          <div class="h-3 rounded-full bg-light-surface-container overflow-hidden flex">
            <div class="h-full bg-light-primary-container" style="width:${Math.round((b.kantor / maks) * 100)}%"></div>
            <div class="h-full bg-warning" style="width:${Math.round((b.luar / maks) * 100)}%"></div>
          </div>
          <div class="flex justify-between font-body text-label-sm text-light-on-surface-variant tabular-nums">
            <span>Kantor ${b.kantor}${SUPER ? ' · ' + rupiah(b.ongkosKantor) : ''}</span><span>Luar ${b.luar}${SUPER ? ' · ' + rupiah(b.ongkosLuar) : ''}</span>
          </div>
        </div>`
          )
          .join('') +
        `<div class="flex flex-wrap gap-gutter-md font-body text-label-sm">
          <span class="inline-flex items-center gap-gutter-xs"><span class="w-3 h-3 rounded-sm bg-light-primary-container"></span>Muatan kantor</span>
          <span class="inline-flex items-center gap-gutter-xs"><span class="w-3 h-3 rounded-sm bg-warning"></span>Muatan luar</span>
        </div>
        ${SUPER ? `<div class="border-t border-light-outline-variant pt-gutter-sm flex justify-between font-headline text-title-md tabular-nums">
          <span>Total ongkos 3 bulan</span><span>${rupiah(total.k + total.l)}</span>
        </div>` : ''}
        <p class="font-body text-label-sm text-light-on-surface-variant">Jarak dihitung garis lurus dari titik check-in ke titik check-out, bukan jarak tempuh di jalan.</p>`;
      document.querySelectorAll('[data-foto-bulan]').forEach((btn) =>
        btn.addEventListener('click', () => lihatFotoLaporan(r.bulan[+btn.dataset.fotoBulan]))
      );
      const daftar = (arr, kosong) =>
        arr && arr.length
          ? arr.map((x, i) => `<li class="flex justify-between gap-gutter-sm font-body text-body-md"><span class="truncate">${i + 1}. ${esc(x.nama)}</span><span class="tabular-nums font-headline">${x.jumlah}</span></li>`).join('')
          : `<li class="font-body text-body-md text-light-on-surface-variant">${kosong}</li>`;
      const totalNominal = r.bulan.reduce((t, b) => t + b.nominal, 0);
      const belum = r.bulan.reduce((t, b) => t + b.nominalBelum, 0);
      $('#lap-nominal').hidden = !r.bolehLihatNominal;
      if (r.bolehLihatNominal) $('#lap-nominal').innerHTML = `
        <h3 class="font-headline text-title-md">Nominal Muatan Kantor</h3>
        ${r.bulan.map((b) => `<div class="flex justify-between font-body text-body-md tabular-nums"><span>${esc(b.label)}</span><span>${rupiah(b.nominal)}${b.nominalBelum ? ` <span class="text-warning text-label-sm">(${b.nominalBelum} belum diisi)</span>` : ''}</span></div>`).join('')}
        <div class="border-t border-light-outline-variant pt-gutter-sm flex flex-col gap-gutter-xs">
          ${(r.nominalPerTujuan || []).map((t) => `<div class="flex justify-between font-body text-body-md tabular-nums"><span>${esc(t.nama)}</span><span>${rupiah(t.rp)}</span></div>`).join('') || '<span class="font-body text-label-sm text-light-on-surface-variant">Belum ada nominal terisi.</span>'}
          <div class="flex justify-between font-headline text-title-md tabular-nums"><span>Total</span><span>${rupiah(totalNominal)}</span></div>
          ${belum ? `<span class="font-body text-label-sm text-warning">${belum} muatan kantor belum diisi nominal, belum termasuk dalam total.</span>` : ''}
        </div>`;
      $('#lap-rute').innerHTML = daftar(r.topRute, 'Belum ada trip selesai.');
      $('#lap-supir').innerHTML = barisPeringkat(r.topSupir || []) || '<li class="font-body text-body-md text-light-on-surface-variant">Belum ada trip.</li>';
      $('#lap-pj').innerHTML = daftar(r.topPJ, 'Belum ada muatan luar.');
    } catch {
      pesan('Tidak bisa terhubung ke server.', true);
    }
  }

  /* ---------- Pengaturan (logo) ---------- */
  function ubahGambarLogo(file) {
    // Perkecil logo agar muat disimpan (maks ±48 KB). Coba PNG dulu (transparan), lalu JPEG.
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        for (const ukuran of [256, 192, 128, 96]) {
          const skala = Math.min(1, ukuran / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * skala);
          c.height = Math.round(img.height * skala);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          for (const [tipe, q] of [['image/png'], ['image/webp', 0.85], ['image/jpeg', 0.85]]) {
            const url = c.toDataURL(tipe, q);
            if (url.startsWith('data:' + tipe) && url.length <= 46000) return resolve(url);
          }
        }
        reject(new Error('Logo terlalu rumit untuk diperkecil. Coba gambar lain.'));
      };
      img.onerror = () => reject(new Error('Gambar tidak bisa dibaca.'));
      img.src = URL.createObjectURL(file);
    });
  }

  function formPengaturan() {
    let logoBaru = null; // null = tidak berubah, '' = hapus
    const sekarang = localStorage.getItem(LOGO_KEY) || '';
    bukaSheet(
      'Pengaturan',
      `
      <div class="flex flex-col gap-gutter-sm">
        <span class="font-headline text-title-md">Logo perusahaan</span>
        <span class="font-body text-label-sm text-light-on-surface-variant">Tampil di halaman login, pendaftaran, dan dashboard. Gunakan gambar persegi, latar transparan lebih bagus.</span>
        <div class="flex items-center gap-gutter-md">
          <div class="w-24 h-24 rounded-xl border border-light-outline-variant bg-light-surface-container-low flex items-center justify-center overflow-hidden shrink-0">
            <img id="logo-pv" ${sekarang ? `src="${sekarang}"` : 'hidden'} alt="Logo" class="w-full h-full object-contain p-1">
            <span id="logo-kosong" ${sekarang ? 'hidden' : ''} class="material-symbols-outlined text-[36px] text-light-on-surface-variant" aria-hidden="true">local_shipping</span>
          </div>
          <div class="flex flex-col gap-gutter-xs flex-1">
            <input type="file" accept="image/*" id="logo-file" class="sr-only">
            <label for="logo-file" class="cursor-pointer inline-flex items-center justify-center gap-gutter-xs min-h-11 rounded-full bg-light-primary-container text-light-on-primary font-headline text-label-md"><span class="material-symbols-outlined text-[20px]" aria-hidden="true">upload</span>Pilih logo</label>
            <button type="button" id="logo-hapus" class="inline-flex items-center justify-center gap-gutter-xs min-h-11 rounded-full border border-light-outline-variant text-light-on-surface-variant font-headline text-label-md">Pakai logo bawaan</button>
          </div>
        </div>
        <span id="logo-info" class="font-body text-label-sm text-light-on-surface-variant"></span>
      </div>
      <p class="font-body text-label-sm text-light-on-surface-variant">Catatan: ikon aplikasi di layar utama HP tidak ikut berubah. Untuk mengganti ikon itu, file di folder <code>icons/</code> perlu diganti.</p>
    `,
      async () => {
        if (logoBaru === null) return { ok: true, message: 'Tidak ada perubahan.' };
        const r = await api('simpanPengaturan', { data: { logo: logoBaru } });
        if (r.ok) {
          if (logoBaru) localStorage.setItem(LOGO_KEY, logoBaru);
          else localStorage.removeItem(LOGO_KEY);
          terapkanLogo(logoBaru);
        }
        return r;
      },
      () => {
        const tampil = (url) => {
          $('#logo-pv').hidden = !url;
          if (url) $('#logo-pv').src = url;
          $('#logo-kosong').hidden = !!url;
        };
        $('#logo-file').addEventListener('change', async (e) => {
          const f = e.target.files[0];
          if (!f) return;
          try {
            logoBaru = await ubahGambarLogo(f);
            tampil(logoBaru);
            $('#logo-info').textContent = `Siap disimpan (${Math.round(logoBaru.length / 1024)} KB). Tekan Simpan.`;
          } catch (err) {
            $('#logo-info').textContent = err.message;
          }
        });
        $('#logo-hapus').addEventListener('click', () => {
          logoBaru = '';
          tampil('');
          $('#logo-info').textContent = 'Logo bawaan akan dipakai. Tekan Simpan.';
        });
      }
    );
  }

  /* ---------- Mulai ---------- */
  $('#adm-nama').textContent = user.nama || 'Dashboard';
  $('#btn-keluar').addEventListener('click', keluar);
  // Tombol buku panduan sesuai jabatan
  // Panduan Super Admin tidak dipublikasikan di aplikasi (ada di folder Doc pada zip)
  if (!SUPER) {
    const btnPanduan = linkPanduan(user.role, '');
    btnPanduan.className = 'inline-flex items-center justify-center w-10 h-10 rounded-full bg-light-surface-container-lowest text-light-primary';
    btnPanduan.setAttribute('aria-label', 'Buku panduan');
    $('#btn-keluar').before(btnPanduan);
  }
  if (SUPER) {
    $('#btn-catat-manual').hidden = false;
    $('#btn-riwayat').hidden = false;
    $('#btn-riwayat').addEventListener('click', lihatRiwayat);
    $('#btn-catat-manual').addEventListener('click', lihatArmada);
    $('#btn-pengaturan').hidden = false;
    $('#btn-pengaturan').addEventListener('click', formPengaturan);
  }
  history.replaceState({ tab: 'dashboard', dasar: 1 }, '');
  bukaTab('dashboard', true);
  history.pushState({ tab: 'dashboard' }, ''); // penjaga: Kembali di dashboard tidak langsung keluar
  let terakhirKembali = 0;
  window.addEventListener('popstate', (e) => {
    const st = e.state || {};
    // 1) Form terbuka → tutup form
    if (!$('#sheet').hidden) {
      $('#sheet').hidden = true;
      if (st.tab && st.tab !== tabAktif) bukaTab(st.tab, true);
      return;
    }
    // 2) Bukan di dashboard → kembali ke tab sebelumnya / dashboard
    if (!st.dasar) {
      bukaTab(st.tab || 'dashboard', true);
      return;
    }
    // 3) Sudah di dasar riwayat → tekan sekali lagi untuk keluar
    if (Date.now() - terakhirKembali < 2000) return history.back();
    terakhirKembali = Date.now();
    bukaTab('dashboard', true);
    history.pushState({ tab: 'dashboard' }, '');
    toastKeluar();
  });
  muat();
})();
