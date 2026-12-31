/* ==========================================================================
   Service Worker — Offline Support for Telangana State CCE Progress Report
   Strategy:
     - Network-first for HTML / CSS / JS (picks up new GitHub Pages updates)
     - Cache-first for static images, icons & Excel templates
     - Full offline fallback to cached shell
   ========================================================================== */
const CACHE_NAME = 'tg-cce-pwa-v8';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './styles.css?v=20261230_ab2',
  './manifest.json',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/math-with-ai-logo.jpg',
  './assets/ravi-kumar-photo.jpg',
  './js/vendor/xlsx.full.min.js',
  './js/xlsx-styled.js',
  './js/cce.js?v=20261230_ab2',
  './js/validator.js?v=20261230_ab2',
  './js/excel-io.js?v=20261231_sa80',
  './js/app.js?v=20261231_comall',
  './js/official-card.js?v=20261230_ab2',
  './js/student-dashboard.js?v=20261230_2',
  './js/subject-teacher.js?v=20261230_ab2',
  './js/sync-subject.js?v=20261230_ab2',
  './js/quick-entry.js?v=20261230_ab2',
  './js/pwa.js',
  './templates/TG_CCE_Template_Class_VI_VII_6_Subjects.xlsx',
  './templates/TG_CCE_Template_Class_VIII_X_7_Subjects.xlsx'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isStaticAsset = /\.(png|jpg|jpeg|webp|svg|xlsx|ico)$/i.test(url.pathname);

  if (isStaticAsset) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  // Network-first (no-store) for HTML / CSS / JS / JSON so updates land right away
  event.respondWith(
    fetch(req, { cache: 'no-store' })
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === 'navigate') return caches.match('./index.html');
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        })
      )
  );
});
