const CACHE_NAME = 'physics-lab-suite-v13';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './css/hub.css',
  './css/gemini.css',
  './js/gemini-assistant.js',
  './apps/simulator/index.html',
  './apps/simulator/css/styles.css',
  './apps/analyzer/index.html',
  './apps/analyzer/css/styles.css',
  './apps/schedule/index.html',
  './apps/schedule/css/schedule.css',
  './apps/schedule/js/schedule.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).catch(() => { })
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
  // ข้ามคำขอจากโดเมนอื่น (เช่น KaTeX CDN, Gemini API, Google Calendar)
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => { });
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});