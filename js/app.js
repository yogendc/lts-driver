/* Lintasindo Driver PWA — logika aplikasi supir.
   URL backend diisi di js/config.js (window.API_URL). */
const APP_VERSI = 'v32';
const LOGO_KEY = 'ld-logo';
const API_URL = window.API_URL || 'ISI_URL_WEB_APP_GAS';
const MOCK = API_URL === 'ISI_URL_WEB_APP_GAS';
const TOKEN_KEY = 'ld-token';
const USER_KEY = 'ld-user';
const QUEUE_KEY = 'ld-antrean';
const INFO_KEY = 'ld-info';
const GAGAL_KEY = 'ld-gagal';

/* ---------- Error tampil di layar ---------- */
function tampilError(pesan) {
  let el = document.getElementById('ld-error');
  if (!el) {
    el = document.createElement('div');
    el.id = 'ld-error';
    el.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;background:#BA1A1A;color:#fff;padding:10px 14px;font:13px sans-serif';
    document.body.prepend(el);
  }
  el.textContent = 'ERROR: ' + pesan;
}
window.addEventListener('error', (e) => tampilError(e.message));
window.addEventListener('unhandledrejection', (e) => tampilError(String(e.reason)));

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(console.error));
}

/* ---------- Helper ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const setBusy = (btn, on) => {
  btn.disabled = on;
  btn.style.opacity = on ? '0.6' : '';
};
const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const angka = (v) => Number(String(v ?? '').replace(/\D/g, '')) || 0;
const ribuan = (n) => (Number(n) || 0).toLocaleString('id-ID');
const rupiah = (n) => 'Rp ' + ribuan(n);
const bacaJSON = (key, def) => {
  try { return JSON.parse(localStorage.getItem(key) || 'null') ?? def; } catch { return def; }
};
/** Input angka dengan pemisah ribuan otomatis */
function formatRibuan(input) {
  input.addEventListener('input', () => {
    const n = angka(input.value);
    input.value = n ? ribuan(n) : '';
  });
}

/* ---------- API (GAS sebagai REST) ---------- */
// text/plain dipakai agar tidak memicu preflight CORS pada GAS.
async function api(action, payload = {}) {
  if (MOCK) return mockApi(action, payload);
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, token: localStorage.getItem(TOKEN_KEY), ...payload }),
  });
  const data = await res.json();
  if (data.sesiHabis) {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    location.replace('index.html');
  }
  return data;
}

async function mockApi(action, payload) {
  await new Promise((r) => setTimeout(r, 400));
  if (action === 'login') {
    if (payload.pin === '123456') return { ok: true, token: 'demo', user: { nama: 'Supir Demo', role: 'supir' } };
    return { ok: false, message: 'Mode demo: gunakan PIN 123456.' };
  }
  if (action === 'infoSupir') return { ok: true, nama: 'Supir Demo', plat: 'B 1234 DEMO', kendaraan: null, peringatan: [], berjalan: null };
  return { ok: true };
}

/* ---------- Antrean offline ---------- */
const queue = () => bacaJSON(QUEUE_KEY, []);
const saveQueue = (q) => localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
const enqueue = (rec) => saveQueue([...queue(), rec]);

let flushing = false;
async function flushQueue() {
  if (flushing || !navigator.onLine || !queue().length || !localStorage.getItem(TOKEN_KEY)) return;
  flushing = true;
  try {
    for (const rec of queue()) {
      let r;
      try {
        r = await api('trip', rec);
      } catch {
        break; // masih offline
      }
      saveQueue(queue().filter((x) => x.id !== rec.id));
      if (!r.ok) {
        // Ditolak server: simpan pesannya agar supir tahu, jangan menghalangi antrean lain
        const gagal = bacaJSON(GAGAL_KEY, []);
        gagal.push({ tipe: rec.tipe, dibuat: rec.dibuat, pesan: r.message });
        localStorage.setItem(GAGAL_KEY, JSON.stringify(gagal.slice(-5)));
      }
    }
  } finally {
    flushing = false;
  }
}
window.addEventListener('online', flushQueue);

/* ---------- Keluar ---------- */
function keluar() {
  const n = queue().length;
  const tanya = n
    ? `Masih ada ${n} catatan belum terkirim. Tetap keluar? Catatan tetap disimpan di HP ini.`
    : 'Keluar dari akun?';
  if (!confirm(tanya)) return;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(INFO_KEY);
  location.replace('index.html');
}

/* ---------- Kompres foto ---------- */
function kompresFoto(file, maks = 1280, kualitas = 0.7) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const skala = Math.min(1, maks / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * skala);
      c.height = Math.round(img.height * skala);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', kualitas));
    };
    img.onerror = () => reject(new Error('Foto tidak bisa dibaca. Coba ambil ulang.'));
    img.src = URL.createObjectURL(file);
  });
}

/* ---------- Login ---------- */
function initLogin() {
  const form = $('form');
  if (!form) return;
  const btn = $('button[type="submit"]', form);
  const errEl = document.createElement('p');
  errEl.className = 'font-body text-label-md text-light-error';
  errEl.hidden = true;
  btn.before(errEl);
  const showErr = (msg) => {
    errEl.textContent = msg;
    errEl.hidden = !msg;
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const phone = $('input[type="tel"]', form).value.replace(/\D/g, '');
    const pin = $('input[type="password"], input[maxlength="6"]', form).value.trim();
    if (phone.length < 10) return showErr('Nomor HP belum valid.');
    if (!/^\d{6}$/.test(pin)) return showErr('PIN harus 6 digit angka.');

    setBusy(btn, true);
    showErr('Menghubungi server...');
    try {
      const r = await api('login', { phone, pin });
      if (!r.ok) return showErr(r.message || 'Login gagal.');
      localStorage.setItem(TOKEN_KEY, r.token);
      localStorage.setItem(USER_KEY, JSON.stringify(r.user || {}));
      // replace: halaman login tidak tersisa di riwayat, jadi Kembali tidak membuka login lagi
      location.replace(r.user && (r.user.role === 'admin' || r.user.role === 'kantor') ? 'admin.html' : 'beranda.html');
    } catch {
      showErr('Tidak bisa terhubung. Periksa sinyal lalu coba lagi.');
    } finally {
      setBusy(btn, false);
    }
  });

  [...document.querySelectorAll('button')]
    .find((b) => b.textContent.includes('Daftar Akun Supir'))
    ?.addEventListener('click', () => (location.href = 'daftar.html'));
}

/* ---------- Daftar supir ---------- */
function initDaftar() {
  const foto = {};
  ['f-ktp', 'f-sim', 'f-selfie'].forEach((id) => {
    const input = document.getElementById(id);
    input.addEventListener('change', async () => {
      if (!input.files[0]) return;
      try {
        foto[id] = await kompresFoto(input.files[0], 1280, 0.72);
        const img = $(`[data-preview="${id}"]`);
        img.src = foto[id];
        img.hidden = false;
        $(`[data-kosong="${id}"]`).hidden = true;
      } catch (err) {
        tampil(err.message, true);
      }
    });
  });

  const pesan = $('#d-pesan');
  const tampil = (teks, gagal = false) => {
    pesan.textContent = teks;
    pesan.className = `font-body text-label-md text-center ${gagal ? 'text-light-error' : 'text-success'}`;
    pesan.hidden = !teks;
  };

  $('#form-daftar').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nama = $('#d-nama').value.trim();
    const phone = $('#d-hp').value.replace(/\D/g, '');
    const pin = $('#d-pin').value.trim();
    if (!nama) return tampil('Nama wajib diisi.', true);
    if (phone.length < 10) return tampil('Nomor HP belum valid.', true);
    if (!/^\d{6}$/.test(pin)) return tampil('PIN harus 6 digit angka.', true);
    if (pin !== $('#d-pin2').value.trim()) return tampil('Ulangi PIN tidak sama.', true);
    if (!foto['f-ktp'] || !foto['f-sim'] || !foto['f-selfie']) return tampil('Foto KTP, SIM, dan selfie wajib diambil.', true);
    if (!$('#d-tglsim').value) return tampil('Isi tanggal SIM berlaku sampai.', true);
    if (!$('#d-setuju').checked) return tampil('Centang persetujuan penggunaan data.', true);

    const btn = $('#d-kirim');
    setBusy(btn, true);
    tampil('Mengirim pendaftaran... (bisa sampai 30 detik)');
    try {
      const r = await api('daftar', { nama, phone, pin, ktp: foto['f-ktp'], sim: foto['f-sim'], selfie: foto['f-selfie'], tglSIM: $('#d-tglsim').value });
      if (!r.ok) return tampil(r.message || 'Pendaftaran gagal.', true);
      $('#form-daftar').innerHTML = `
        <article class="rounded-xl bg-light-surface-container-lowest p-gutter-lg shadow-sm border border-light-outline-variant/40 flex flex-col items-center gap-gutter-md text-center">
          <span class="material-symbols-outlined text-[48px] text-success" aria-hidden="true">check_circle</span>
          <h2 class="font-headline text-headline-md">Pendaftaran terkirim</h2>
          <p class="font-body text-body-md text-light-on-surface-variant">${esc(r.message)}</p>
          <a href="index.html" class="w-full inline-flex items-center justify-center min-h-12 rounded-full bg-light-primary-container text-light-on-primary font-headline text-label-lg">Kembali ke Login</a>
        </article>`;
    } catch {
      tampil('Tidak bisa terhubung. Periksa sinyal lalu coba lagi.', true);
    } finally {
      setBusy(btn, false);
    }
  });
}

/* ---------- Beranda supir ---------- */
async function initBeranda() {
  jagaKembali();
  $('#btn-keluar').addEventListener('click', keluar);
  $('#nav-keluar').addEventListener('click', (e) => {
    e.preventDefault();
    keluar();
  });
  const user = bacaJSON(USER_KEY, {});
  $('#nama-supir').textContent = user.nama || 'Supir';
  if (user.role === 'kantor') return location.replace('admin.html');
  if (user.role === 'admin') $('#link-admin').hidden = false;

  const setOnline = () => {
    const on = navigator.onLine;
    $('#badge-online').className = `inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full font-body text-label-sm ${on ? 'bg-success-container text-on-success-container' : 'bg-warning-container text-on-warning-container'}`;
    $('#teks-online').textContent = on ? 'Online' : 'Offline';
  };
  setOnline();
  window.addEventListener('online', setOnline);
  window.addEventListener('offline', setOnline);

  const infoAntrean = () => {
    const n = queue().length;
    const gagal = bacaJSON(GAGAL_KEY, []);
    const el = $('#info-antrean');
    const teks = [];
    if (n) teks.push(`${n} catatan menunggu dikirim (offline).`);
    gagal.forEach((g) => teks.push(`Catatan ${g.tipe} ditolak server: ${g.pesan}`));
    el.textContent = teks.join(' ');
    el.hidden = !teks.length;
    if (gagal.length) el.className = 'font-body text-label-md text-light-error text-center';
  };
  infoAntrean();

  const render = (info) => {
    const k = info.kendaraan;
    $('#nama-supir').textContent = info.nama || user.nama || 'Supir';
    $('#plat-kendaraan').textContent = info.plat || '-';
    $('#jenis-kendaraan').textContent = k ? k.Jenis || 'Kendaraan' : info.plat ? 'Kendaraan' : 'Belum ada kendaraan';

    // Kartu perjalanan & tombol
    const t = info.berjalan;
    const adaTruk = (info.pilihanKendaraan || []).some((x) => !x.dipakai) || !!info.plat;
    const muat = $('#btn-muat');
    const bongkar = $('#btn-bongkar');
    const kunci = $('#btn-kunci');
    const nonaktif = (el, on) => {
      el.style.opacity = on ? '0.45' : '';
      el.style.pointerEvents = on ? 'none' : '';
      el.setAttribute('aria-disabled', on ? 'true' : 'false');
    };
    if (t) {
      $('#kartu-trip').innerHTML = `
        <div class="flex items-center justify-between gap-gutter-sm">
          <span class="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container font-body text-label-sm"><span class="w-2 h-2 rounded-full bg-success"></span>Perjalanan Berjalan</span>
          <span class="font-mono text-mono-md text-light-on-surface-variant">${esc(String(t.CheckIn).slice(11, 16))} WIB</span>
        </div>
        <h2 class="font-headline text-title-lg">Muat dari ${esc(t.LokasiMuat)}</h2>
        <p class="font-body text-body-md text-light-on-surface-variant">Muatan ${esc(t.JenisMuatan || '-')} · ${rupiah(t.Ongkos)}${t.PJNama ? ' · PJ: ' + esc(t.PJNama) : ''}</p>
        ${t.Asal === 'Surabaya' ? '<p class="font-body text-label-md text-success font-semibold">Muat dari Surabaya / Timur</p>' : ''}
        ${t.JenisMuatan === 'Kantor' && t.Asal !== 'Surabaya' ? (t.PersenTerisi ? (() => {
          const w = (n) => ({ banjarmasin: '#D32F2F', balikpapan: '#1565C0', surabaya: '#2E7D32' })[String(n || '').trim().toLowerCase()] || '#727784';
          const sk = (n) => ({ banjarmasin: 'BJM', balikpapan: 'BPN', surabaya: 'SBY' })[String(n || '').trim().toLowerCase()] || String(n || '-').slice(0, 3).toUpperCase();
          const list = t.tujuan || [];
          return `<div class="flex flex-col gap-0.5">
            <div class="flex flex-wrap justify-between gap-x-gutter-sm font-body text-label-md tabular-nums">${list.map((x) => `<span><b style="color:${w(x.nama)}">${esc(sk(x.nama))}</b> ${x.persen}% (${esc(x.posisi)})</span>`).join('')}</div>
            <div class="h-2 rounded-full bg-light-surface-container overflow-hidden flex">${list.map((x) => `<div class="h-full" style="width:${x.persen}%;background:${w(x.nama)}"></div>`).join('')}</div>
            <div class="flex justify-between font-body text-[11px] text-light-on-surface-variant"><span>◀ Belakang</span><span>Depan ▶</span></div>
          </div>${t.Catatan ? `<div class="rounded-md bg-warning-container/70 px-gutter-sm py-gutter-xs font-body text-label-md"><b>Penanganan khusus</b><ul class="flex flex-col gap-0.5 mt-0.5">${String(t.Catatan).split('\n').map((b) => b.trim()).filter(Boolean).map((b) => {
            const m = /^([A-Za-z]{2,4})\s+(\S+)\s*=\s*(.+)$/.exec(b);
            const kw = { BJM: '#D32F2F', BPN: '#1565C0', SBY: '#2E7D32' };
            return m ? `<li class="flex gap-gutter-xs"><b class="shrink-0 w-10" style="color:${kw[m[1].toUpperCase()] || '#414753'}">${esc(m[1].toUpperCase())}</b><span class="font-mono shrink-0">${esc(m[2])}</span><span>= ${esc(m[3])}</span></li>` : `<li>${esc(b)}</li>`;
          }).join('')}</ul></div>` : ''}`;
        })() : '<p class="font-body text-label-sm text-light-on-surface-variant">Persentase muatan belum diisi kantor.</p>') : ''}
        ${t.Tonase ? `<p class="font-body text-label-md">Total tonase: <b>${t.Tonase >= 1000 ? (t.Tonase / 1000).toLocaleString('id-ID', { maximumFractionDigits: 2 }) + ' ton' : ribuan(t.Tonase) + ' kg'}</b></p>` : ''}
        <p class="font-body text-label-sm text-light-on-surface-variant">Lakukan check-out saat tiba di lokasi bongkar.</p>`;
      nonaktif(muat, true);
      nonaktif(bongkar, false);
      kunci.textContent = 'Check-in muat terkunci sampai perjalanan ini di-check-out.';
      kunci.hidden = false;
    } else {
      $('#kartu-trip').innerHTML = `
        <span class="inline-flex self-start items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container text-light-on-surface-variant font-body text-label-sm">Tidak ada perjalanan</span>
        <p class="font-body text-body-md text-light-on-surface-variant">${adaTruk ? 'Tekan Check-in Muat saat mulai memuat barang, lalu pilih kendaraan yang dibawa.' : 'Belum ada kendaraan yang bisa dipakai. Hubungi Super Admin.'}</p>`;
      nonaktif(muat, !adaTruk);
      nonaktif(bongkar, true);
      kunci.hidden = true;
    }

    // Kondisi armada
    const wadah = $('#kondisi-armada');
    const sim = info.sim;
    const kartuSim = sim
      ? `<article class="rounded-xl bg-light-surface-container-lowest p-gutter-md shadow-sm border border-light-outline-variant/40 flex justify-between items-center gap-gutter-sm">
          <span class="flex items-center gap-gutter-sm"><span class="material-symbols-outlined text-[22px] text-light-primary-container" aria-hidden="true">id_card</span><span class="font-headline text-title-md">SIM Anda</span></span>
          <span class="font-body text-body-md ${sim.status === 'ganti' ? 'text-light-error' : sim.status === 'pantau' ? 'text-warning' : sim.status === 'aman' ? 'text-success' : 'text-light-on-surface-variant'}">${
            !sim.tgl ? 'Belum diisi admin' : (sim.status === 'ganti' ? 'Habis ' : 's/d ') + new Date(sim.tgl + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) + (sim.status === 'pantau' ? ` (${sim.sisaHari} hr lagi)` : '')
          }</span>
        </article>`
      : '';
    if (!k) {
      wadah.innerHTML = kartuSim + '<p class="font-body text-body-md text-light-on-surface-variant">Data kendaraan belum diisi admin.</p>';
      return;
    }
    const warna = { ganti: 'text-light-error', pantau: 'text-warning', aman: 'text-success', belum: 'text-light-on-surface-variant' };
    const label = { ganti: 'Segera ganti', pantau: 'Pantau', aman: 'Aman', belum: 'Belum dicatat' };
    const kartu = 'rounded-xl bg-light-surface-container-lowest p-gutter-md shadow-sm border border-light-outline-variant/40';
    const oliTeks = k.oli.sisa === null ? 'KM ganti oli belum dicatat' : k.oli.sisa > 0 ? `Sisa ${ribuan(k.oli.sisa)} km` : `Lewat ${ribuan(-k.oli.sisa)} km`;
    let html = `
      <div class="grid grid-cols-2 gap-gutter-sm">
        <article class="${kartu} flex flex-col gap-gutter-xs">
          <div class="flex items-center justify-between"><span class="material-symbols-outlined text-[20px] ${warna[k.oli.status]}" aria-hidden="true">oil_barrel</span><span class="font-body text-label-sm ${warna[k.oli.status]}">${label[k.oli.status]}</span></div>
          <p class="font-body text-title-md">Ganti Oli</p>
          <p class="font-body text-label-sm text-light-on-surface-variant tabular-nums">${oliTeks}</p>
        </article>
        <article class="${kartu} flex flex-col gap-gutter-xs">
          <div class="flex items-center justify-between"><span class="material-symbols-outlined text-[20px] text-light-primary-container" aria-hidden="true">speed</span></div>
          <p class="font-body text-title-md">KM Terakhir</p>
          <p class="font-body text-label-sm text-light-on-surface-variant tabular-nums">${ribuan(k.KmTerakhir)} km</p>
        </article>
      </div>`;
    if (k.ban.length) {
      html += `<article class="${kartu} flex flex-col gap-gutter-sm"><p class="font-headline text-title-md">Umur Ban</p>${k.ban
        .map(
          (b) => `<div class="flex flex-col gap-gutter-xs">
            <div class="flex justify-between gap-gutter-sm font-body text-label-md"><span class="truncate">${esc(b.Posisi)} · <span class="font-mono">${esc(b.KodeBan)}</span></span><span class="${warna[b.kondisi]} shrink-0">${b.persen}%</span></div>
            <div class="h-2 rounded-full bg-light-surface-container overflow-hidden"><div class="h-full rounded-full ${b.kondisi === 'ganti' ? 'bg-light-error' : b.kondisi === 'pantau' ? 'bg-warning' : 'bg-success'}" style="width:${Math.min(100, b.persen)}%"></div></div>
          </div>`
        )
        .join('')}</article>`;
    }
    if ((k.dokumen || []).length) {
      const fmt = (d) => (d.tgl ? new Date(d.tgl + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : 'belum diisi');
      html += `<article class="${kartu} flex flex-col gap-gutter-xs"><p class="font-headline text-title-md">Surat Kendaraan</p>${k.dokumen
        .map((d) => `<div class="flex justify-between gap-gutter-sm font-body text-body-md"><span>${esc(d.nama)}</span><span class="${warna[d.status]}">${!d.tgl ? '' : d.status === 'ganti' ? 'Habis ' : 's/d '}${fmt(d)}</span></div>`)
        .join('')}</article>`;
    }
    if (k.Perlengkapan.length) {
      html += `<article class="${kartu} flex flex-col gap-gutter-xs"><p class="font-headline text-title-md">Perlengkapan Wajib</p><p class="font-body text-body-md text-light-on-surface-variant">${k.Perlengkapan.map(esc).join(' · ')}</p></article>`;
    }
    wadah.innerHTML = kartuSim + html;
  };

  const cache = bacaJSON(INFO_KEY, null);
  if (cache) render(cache);
  try {
    const r = await api('infoSupir');
    if (r.ok) {
      localStorage.setItem(INFO_KEY, JSON.stringify(r));
      render(r);
    }
  } catch {
    if (!cache) $('#kartu-trip').innerHTML = '<p class="font-body text-body-md text-warning">Offline. Data akan dimuat saat ada sinyal.</p>';
  }
  await flushQueue();
  infoAntrean();
}

/* ---------- Form check-in / check-out ---------- */
async function initTrip() {
  const form = $('form');
  // Ambil data terbaru (status truk yang sedang dipakai bisa berubah); pakai cache jika offline
  try {
    const r = await api('infoSupir');
    if (r.ok) localStorage.setItem(INFO_KEY, JSON.stringify(r));
  } catch {}
  const info = bacaJSON(INFO_KEY, {}) || {};
  const pilihan = info.pilihanKendaraan || (info.kendaraan ? [info.kendaraan] : []);
  let k = null; // kendaraan terpilih
  const keBeranda = () => (document.referrer.includes('beranda.html') && history.length > 1 ? history.back() : location.replace('beranda.html'));
  $('button[aria-label^="Kembali"]')?.addEventListener('click', keBeranda);

  // Jenis aktivitas
  let tipe = new URLSearchParams(location.search).get('type') || (info.berjalan ? 'bongkar' : 'muat');
  const pilihAsli = window.selectType;
  const pilihTipe = (t) => {
    tipe = t;
    if (typeof pilihAsli === 'function') pilihAsli(t);
    $('#blok-muat').hidden = t !== 'muat';
    // Check-out hanya koordinat, waktu, dan foto bongkar
    $('#kartu-lokasi').hidden = t !== 'muat';
  };
  window.selectType = pilihTipe;
  pilihTipe(tipe);

  // Jam & GPS (tampilan). Waktu resmi dicatat server.
  const tick = () => {
    $('#jam').textContent =
      new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta' })
        .format(new Date())
        .replace(/\./g, ':') + ' WIB';
  };
  tick();
  setInterval(tick, 1000);
  const getPos = () =>
    new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error('GPS tidak tersedia di perangkat ini.'));
      navigator.geolocation.getCurrentPosition(
        (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, akurasi: Math.round(p.coords.accuracy) }),
        () => reject(new Error('GPS tidak aktif. Nyalakan lokasi lalu coba lagi.')),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    });
  const showGps = (p) => ($('#gps').textContent = `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`);
  let asalDisentuh = false;
  document.querySelectorAll('input[name="asal"]').forEach((r) => r.addEventListener('change', () => (asalDisentuh = true)));
  getPos()
    .then((p) => {
      showGps(p);
      // Otomatis: posisi di timur (bujur > 110°) → Surabaya
      const r = document.querySelector(`input[name="asal"][value="${p.lng > 110 ? 'Surabaya' : 'Jakarta'}"]`);
      if (r && !asalDisentuh) r.checked = true;
    })
    .catch((e) => ($('#gps').textContent = e.message));

  // Jenis muatan, ongkos, penanggung jawab
  document.querySelectorAll('input[name="jenisMuatan"]').forEach((r) =>
    r.addEventListener('change', () => ($('#blok-pj').hidden = r.value !== 'Luar' || !r.checked))
  );
  formatRibuan($('#ongkos'));
  formatRibuan($('#km'));
  // Pilih kendaraan → KM, perlengkapan, peringatan oli/ban mengikuti truk terpilih
  let daftar = [];
  const sel = $('#pilih-kendaraan');
  const tersedia = pilihan.filter((x) => !x.dipakai);
  sel.innerHTML =
    (pilihan.length ? '' : '<option value="">Belum ada kendaraan terdaftar</option>') +
    pilihan
      .map((x) => `<option value="${esc(x.Plat)}" ${x.dipakai ? 'disabled' : ''}>${esc(x.Plat)}${x.Jenis ? ' · ' + esc(x.Jenis) : ''}${x.dipakai ? ' (sedang dipakai)' : ''}</option>`)
      .join('');
  const awal = tersedia.find((x) => x.Plat === info.plat) || tersedia[0];
  if (awal) sel.value = awal.Plat;

  const terapkanKendaraan = () => {
    k = pilihan.find((x) => x.Plat === sel.value && !x.dipakai) || null;
    $('#sub-judul').textContent = k ? `Armada ${k.Plat}${k.Jenis ? ' · ' + k.Jenis : ''}` : info.plat ? `Armada ${info.plat}` : 'Pilih kendaraan';
    $('#km-info').textContent = k && k.KmTerakhir ? `KM terakhir tercatat: ${ribuan(k.KmTerakhir)} km` : '';
    $('#info-kendaraan').innerHTML = k
      ? (k.peringatan || []).map((w) => `<p class="font-body text-label-sm text-warning">⚠ ${esc(w)}</p>`).join('')
      : `<p class="font-body text-label-sm text-light-error">${tersedia.length ? 'Pilih kendaraan.' : 'Semua kendaraan sedang dipakai atau belum terdaftar. Hubungi admin.'}</p>`;
    daftar = (k && k.Perlengkapan) || [];
    $('#kartu-perlengkapan').hidden = !daftar.length;
    $('#list-perlengkapan').innerHTML = daftar
      .map(
        (p) => `<label class="flex items-center gap-gutter-sm min-h-11 px-gutter-sm rounded-md bg-light-surface-container-low font-body text-body-md">
          <input type="checkbox" name="perlengkapan" value="${esc(p)}" class="w-5 h-5 rounded border-light-outline">${esc(p)}</label>`
      )
      .join('');
    hitungPerlengkapan();
  };
  const hitungPerlengkapan = () => {
    const n = document.querySelectorAll('input[name="perlengkapan"]:checked').length;
    $('#perlengkapan-hitung').textContent = `${n}/${daftar.length} ada`;
  };
  $('#list-perlengkapan').addEventListener('change', hitungPerlengkapan);
  sel.addEventListener('change', terapkanKendaraan);
  terapkanKendaraan();
  if (tipe === 'bongkar') $('#sub-judul').textContent = info.plat ? `Armada ${info.plat}` : 'Check-out bongkar';

  // Foto bukti
  let foto = null;
  const preview = $('img[alt="Foto bukti"]');
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
  input.setAttribute('capture', 'environment');
  document.body.appendChild(input);
  const ambil = () => input.click();
  $('#foto-kosong').addEventListener('click', ambil);
  [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Ambil Foto'))?.addEventListener('click', ambil);
  input.addEventListener('change', async () => {
    if (!input.files[0]) return;
    foto = await kompresFoto(input.files[0]);
    preview.src = foto;
    preview.hidden = false;
    $('#foto-kosong').hidden = true;
    const label = [...document.querySelectorAll('span')].find((s) => s.textContent === 'Belum ada foto' || s.textContent.startsWith('Terkompresi'));
    if (label) label.textContent = `Terkompresi · ${Math.round((foto.length * 0.75) / 1024)} KB`;
  });

  // Pesan status
  const submitBtn = $('#submit-btn');
  const msgEl = document.createElement('p');
  msgEl.hidden = true;
  submitBtn.before(msgEl);
  const showMsg = (text, isErr = false) => {
    msgEl.textContent = text;
    msgEl.className = `font-body text-label-md text-center ${isErr ? 'text-light-error' : 'text-success'}`;
    msgEl.hidden = !text;
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const lokasi = $('#lokasi').value.trim();
    const rec = { id: crypto.randomUUID(), tipe, lokasi, dibuat: new Date().toISOString() };

    if (tipe === 'muat' && !lokasi) return showMsg('Lokasi muat / rute belum diisi.', true);
    if (tipe === 'muat') {
      if (!k) return showMsg('Pilih kendaraan yang dibawa.', true);
      rec.plat = k.Plat;
      const jenis = $('input[name="jenisMuatan"]:checked')?.value;
      if (!jenis) return showMsg('Pilih jenis muatan: Kantor atau Luar.', true);
      rec.jenisMuatan = jenis;
      rec.asal = $('input[name="asal"]:checked')?.value || 'Jakarta';
      rec.ongkos = angka($('#ongkos').value);
      if (!rec.ongkos) return showMsg('Ongkos wajib diisi.', true);
      if (jenis === 'Luar') {
        rec.pjNama = $('#pj-nama').value.trim();
        rec.pjHP = $('#pj-hp').value.replace(/\D/g, '');
        if (!rec.pjNama) return showMsg('Isi nama penanggung jawab muatan luar.', true);
      }
      rec.km = angka($('#km').value);
      if (!rec.km) return showMsg('KM odometer wajib diisi.', true);
      if (k && k.KmTerakhir && rec.km < k.KmTerakhir) return showMsg(`KM lebih kecil dari KM terakhir (${ribuan(k.KmTerakhir)}). Periksa lagi.`, true);
      rec.perlengkapanAda = [...document.querySelectorAll('input[name="perlengkapan"]:checked')].map((c) => c.value);
      const kurang = daftar.filter((p) => !rec.perlengkapanAda.includes(p));
      if (kurang.length && !confirm(`Perlengkapan tidak lengkap: ${kurang.join(', ')}.\nTetap kirim dan laporkan ke admin?`)) return;
    }
    if (!foto) return showMsg('Ambil foto bukti terlebih dahulu.', true);

    setBusy(submitBtn, true);
    try {
      showMsg('Mengambil lokasi GPS...');
      Object.assign(rec, await getPos());
      showGps(rec);
      rec.foto = foto;
      showMsg('Mengirim...');
      let r;
      try {
        r = await api('trip', rec);
      } catch {
        enqueue(rec);
        showMsg('Sinyal lemah: disimpan di antrean offline. Akan terkirim otomatis saat ada sinyal.');
        setTimeout(keBeranda, 2500);
        return;
      }
      if (!r.ok) return showMsg(r.message || 'Ditolak server.', true);
      localStorage.removeItem(INFO_KEY);
      showMsg(
        r.perlengkapanKurang && r.perlengkapanKurang.length
          ? `Berhasil. Perlengkapan kurang dilaporkan: ${r.perlengkapanKurang.join(', ')}.`
          : `Berhasil tercatat pukul ${String(r.waktu || '').slice(11, 16)} WIB.${r.jarakKm !== undefined && r.jarakKm !== '' ? ` Jarak dari titik muat ±${String(r.jarakKm).replace('.', ',')} km.` : ''}`
      );
      setTimeout(keBeranda, 1800);
    } catch (err) {
      showMsg(err.message || 'Gagal menyimpan. Coba lagi.', true);
    } finally {
      setBusy(submitBtn, false);
    }
  });
}

/* ---------- Tombol Kembali HP ---------- */
function toastKeluar() {
  let t = document.getElementById('ld-toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'ld-toast';
    t.style.cssText = 'position:fixed;left:50%;bottom:96px;transform:translateX(-50%);z-index:9999;background:#2E3037;color:#fff;padding:10px 16px;border-radius:999px;font:14px sans-serif;transition:opacity .2s';
    document.body.appendChild(t);
  }
  t.textContent = 'Tekan Kembali sekali lagi untuk keluar';
  t.style.opacity = '1';
  clearTimeout(t._h);
  t._h = setTimeout(() => (t.style.opacity = '0'), 1800);
}

/** Halaman utama (beranda): Kembali tidak langsung keluar aplikasi. */
function jagaKembali() {
  if (!(history.state && history.state.penjaga)) history.pushState({ penjaga: 1 }, '');
  let terakhir = 0;
  window.addEventListener('popstate', () => {
    if (Date.now() - terakhir < 2000) return history.back();
    terakhir = Date.now();
    history.pushState({ penjaga: 1 }, '');
    toastKeluar();
  });
}

/* ---------- Logo perusahaan (diatur Super Admin) ---------- */
function terapkanLogo(url) {
  document.querySelectorAll('[data-logo]').forEach((el) => {
    if (!el.dataset.asli) el.dataset.asli = el.innerHTML;
    el.innerHTML = url ? `<img src="${url}" alt="Logo" class="w-full h-full object-contain p-0.5">` : el.dataset.asli;
  });
  const fav = document.querySelector('link[rel="icon"]');
  if (fav) fav.href = url || 'icons/icon-192.png';
}
async function muatLogo() {
  terapkanLogo(localStorage.getItem(LOGO_KEY) || '');
  try {
    const r = await api('pengaturan');
    if (!r.ok) return;
    if (r.logo) localStorage.setItem(LOGO_KEY, r.logo);
    else localStorage.removeItem(LOGO_KEY);
    terapkanLogo(r.logo || '');
  } catch {}
}

/* ---------- Buku panduan (PDF di folder panduan/, ikut diperbarui setiap update) ---------- */
const PANDUAN = { supir: 'panduan/Panduan-Supir.pdf', kantor: 'panduan/Panduan-Admin.pdf' };
function linkPanduan(role, teks) {
  const el = document.createElement('a');
  el.href = (PANDUAN[role] || PANDUAN.supir) + '?v=' + APP_VERSI;
  el.target = '_blank';
  el.rel = 'noopener';
  el.className = 'inline-flex items-center justify-center gap-gutter-xs min-h-11 px-gutter-md rounded-full border border-light-outline-variant bg-light-surface-container-lowest text-light-primary font-headline text-label-md';
  el.innerHTML = `<span class="material-symbols-outlined text-[20px]" aria-hidden="true">menu_book</span>${teks}`;
  return el;
}

/* ---------- Footer kredit ---------- */
function pasangFooter() {
  if (document.getElementById('ld-footer')) return;
  const f = document.createElement('footer');
  f.id = 'ld-footer';
  f.className = 'text-center font-body text-label-sm text-light-on-surface-variant py-gutter-md px-page-margin leading-relaxed';
  f.innerHTML = `<div class="font-headline">© ${new Date().getFullYear()} LTS Driver - Internal Use Only</div>
    <div>Developed by Yogi DC | ${APP_VERSI}${MOCK ? ' · DEMO' : ''}</div>`;
  // Taruh di akhir isi halaman (di atas navigasi bawah jika ada)
  const wadah = document.querySelector('main > div') || document.querySelector('main') || document.body;
  wadah.appendChild(f);
}

/* ---------- Inisialisasi ---------- */
function mulai() {
  const page = document.body.dataset.page || (document.querySelector('input[type="tel"]') ? 'login' : '');

  const label = [...document.querySelectorAll('span')].find((s) => s.textContent.trim() === 'v1.1');
  if (label) {
    // Label versi lama: di halaman login tampil kecil, di halaman lain disembunyikan (diganti footer)
    if (page === 'login') label.textContent = APP_VERSI + (MOCK ? ' · DEMO' : '');
    else label.closest('p')?.remove();
  }
  pasangFooter();
  // Tautan panduan sesuai halaman / peran
  const userNow = bacaJSON(USER_KEY, {}) || {};
  const tempat = document.querySelector('main > div') || document.querySelector('main');
  if (tempat && (page === 'login' || page === 'beranda' || page === 'daftar')) {
    const wrap = document.createElement('div');
    wrap.className = 'flex flex-wrap justify-center gap-gutter-xs';
    wrap.appendChild(linkPanduan(page === 'beranda' ? userNow.role || 'supir' : 'supir', page === 'login' ? 'Cara pasang &amp; buku panduan' : 'Buku panduan'));
    document.getElementById('ld-footer')?.before(wrap);
  }

  const publik = page === 'login' || page === 'daftar';
  if (!publik && !localStorage.getItem(TOKEN_KEY)) return location.replace('index.html');

  muatLogo();
  if (page === 'login') initLogin();
  if (page === 'daftar') initDaftar();
  if (page === 'beranda') initBeranda();
  if (page === 'checkin') initTrip();
  if (page !== 'beranda') flushQueue();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mulai);
else mulai();
