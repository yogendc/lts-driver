/* Lintasindo Driver PWA — logika prototype.
   Isi API_URL dengan URL Web App GAS (berakhiran /exec) setelah backend di-deploy.
   Selama API_URL belum diisi, aplikasi berjalan dalam MODE DEMO (data palsu). */
const API_URL = 'https://script.google.com/macros/s/AKfycbwb5mWnkq7QpShv-sF0rSLti3jhx6AXoDzH88O8NOshyWM8tG8btDcnjJktwWklmIOh/exec';
const MOCK = API_URL === 'ISI_URL_WEB_APP_GAS';
const TOKEN_KEY = 'ld-token';
const USER_KEY = 'ld-user';
const QUEUE_KEY = 'ld-antrean';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(console.error));
}

/* ---------- Helper ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const byText = (text, tag = 'button') =>
  [...document.querySelectorAll(tag)].find((el) => el.textContent.includes(text));
const setBusy = (btn, on) => {
  btn.disabled = on;
  btn.style.opacity = on ? '0.6' : '';
};

/* ---------- API (GAS sebagai REST) ---------- */
// text/plain dipakai agar tidak memicu preflight CORS pada GAS.
async function api(action, payload = {}) {
  if (MOCK) return mockApi(action, payload);
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, token: localStorage.getItem(TOKEN_KEY), ...payload }),
  });
  return res.json();
}

async function mockApi(action, payload) {
  await new Promise((r) => setTimeout(r, 400));
  if (action === 'login') {
    if (payload.pin === '123456') return { ok: true, token: 'demo-' + Date.now(), user: { nama: 'Budi Santoso' } };
    return { ok: false, message: 'Mode demo: gunakan PIN 123456.' };
  }
  if (action === 'trip') return { ok: true };
  return { ok: false, message: 'Aksi tidak dikenal.' };
}

/* ---------- Antrean offline ---------- */
const queue = () => JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
const saveQueue = (q) => localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
const enqueue = (rec) => saveQueue([...queue(), rec]);

let flushing = false;
async function flushQueue() {
  if (flushing || !navigator.onLine) return;
  flushing = true;
  try {
    for (const rec of queue()) {
      try {
        const r = await api('trip', rec);
        if (!r.ok) break; // ditolak server: biarkan di antrean untuk ditinjau
        saveQueue(queue().filter((x) => x.id !== rec.id));
      } catch {
        break; // masih offline
      }
    }
  } finally {
    flushing = false;
  }
}
window.addEventListener('online', flushQueue);

/* ---------- Login ---------- */
function initLogin() {
  const form = $('#login-form');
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
    showErr('');
    const phone = $('#phone').value.replace(/\D/g, '');
    const pin = $('#pin-input').value.trim();
    if (phone.length < 10) return showErr('Nomor HP belum valid.');
    if (!/^\d{6}$/.test(pin)) return showErr('PIN harus 6 digit angka.');

    setBusy(btn, true);
    try {
      const r = await api('login', { phone, pin });
      if (!r.ok) return showErr(r.message || 'Login gagal.');
      localStorage.setItem(TOKEN_KEY, r.token);
      localStorage.setItem(USER_KEY, JSON.stringify(r.user || {}));
      location.href = 'beranda.html';
    } catch {
      showErr('Tidak bisa terhubung. Periksa sinyal lalu coba lagi.');
    } finally {
      setBusy(btn, false);
    }
  });

  byText('Daftar Akun Supir')?.addEventListener('click', () =>
    showErr('Pendaftaran supir belum tersedia di prototype ini.')
  );
}

/* ---------- Beranda ---------- */
function initBeranda() {
  const user = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
  if (user?.nama) $('h1').textContent = user.nama;

  const card = $('[data-component-variant="interactive"]');
  if (card) {
    card.addEventListener('click', () => (location.href = 'checkin.html?type=bongkar'));
    card.addEventListener('keydown', (e) => e.key === 'Enter' && card.click());
  }

  const n = queue().length;
  if (n) {
    const info = document.createElement('p');
    info.className = 'font-body text-label-md text-warning text-center';
    info.textContent = `${n} catatan menunggu dikirim (offline).`;
    $('main > div').prepend(info);
  }
}

/* ---------- Form check-in / check-out ---------- */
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
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

function initTrip() {
  const form = $('form');
  if (!form) return;
  const params = new URLSearchParams(location.search);
  if (params.get('type') === 'bongkar' && typeof selectType === 'function') selectType('bongkar');

  $('button[aria-label^="Kembali"]')?.addEventListener('click', () => (location.href = 'beranda.html'));

  // Jam & GPS: tampilan saja. Koordinat final diambil saat tombol kirim ditekan.
  const [jamEl, gpsEl] = document.querySelectorAll('span.tabular-nums');
  const tick = () => {
    jamEl.textContent =
      new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Jakarta',
      }).format(new Date()).replace(/\./g, ':') + ' WIB';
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
  const showGps = (p) => (gpsEl.textContent = `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}`);
  getPos().then(showGps).catch(() => {});

  // Foto bukti
  let foto = null;
  const preview = $('img[alt^="Foto bukti"]');
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', hidden: true });
  input.setAttribute('capture', 'environment');
  document.body.appendChild(input);
  byText('Ambil Ulang Foto')?.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    if (!input.files[0]) return;
    foto = await kompresFoto(input.files[0]);
    preview.src = foto;
    const label = [...document.querySelectorAll('span')].find((s) => s.textContent.startsWith('Terkompresi'));
    if (label) label.textContent = `Terkompresi · ${Math.round((foto.length * 0.75) / 1024)} KB`;
  });

  // Pesan status
  const submitBtn = $('#submit-btn');
  const msgEl = document.createElement('p');
  msgEl.className = 'font-body text-label-md text-center';
  msgEl.hidden = true;
  submitBtn.before(msgEl);
  const showMsg = (text, isErr = false) => {
    msgEl.textContent = text;
    msgEl.className = `font-body text-label-md text-center ${isErr ? 'text-light-error' : 'text-success'}`;
    msgEl.hidden = !text;
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const tipe = $('#submit-label').textContent.includes('Bongkar') ? 'bongkar' : 'muat';
    const lokasi = $('input[type="text"]', form).value.trim();
    if (!foto) return showMsg('Ambil foto bukti terlebih dahulu.', true);
    if (!lokasi) return showMsg('Lokasi muat / rute belum diisi.', true);

    setBusy(submitBtn, true);
    try {
      const pos = await getPos();
      showGps(pos);
      enqueue({ id: crypto.randomUUID(), tipe, lokasi, ...pos, foto, dibuat: new Date().toISOString() });
      showMsg('Tersimpan. Mengirim...');
      await flushQueue();
      showMsg(
        queue().length
          ? 'Disimpan di antrean offline. Akan terkirim otomatis saat ada sinyal.'
          : 'Berhasil terkirim ke server.'
      );
    } catch (err) {
      showMsg(err.message || 'Gagal menyimpan. Coba lagi.', true);
    } finally {
      setBusy(submitBtn, false);
    }
  });
}

/* ---------- Inisialisasi ---------- */
document.addEventListener('DOMContentLoaded', () => {
  const page = location.pathname.split('/').pop() || 'index.html';
  const isLogin = page === '' || page === 'index.html';

  if (!isLogin && !localStorage.getItem(TOKEN_KEY)) return location.replace('index.html');

  if (isLogin) initLogin();
  if (page === 'beranda.html') initBeranda();
  if (page === 'checkin.html') initTrip();
  flushQueue();
});
