// Чтобы «Заявки» открывались и без связи: сначала берём свежее с сайта, без связи — сохранённое
const BOX = 'zayavki', FILES = ['./', 'app.css', 'web.css', 'app.js', 'web.js', 'csi.js', 'disp.js', 'map.js', 'leaflet.js', 'leaflet.css', 'gear.js', 'icon.png', 'manifest.webmanifest', 'icons/180.png', 'icons/192.png', ...'pos reg scan tsd scale floor mfu cart label mobile price fn keys monitor pc server net sound drawer tool'.split(' ').map(x => 'ic/' + x + '.png')];
self.addEventListener('install', e => e.waitUntil(caches.open(BOX).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('version.txt')) return;
  e.respondWith((async () => {
    const box = await caches.open(BOX), have = await box.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) box.put(e.request, r.clone()); return r; });
    if (!have) return net;
    return Promise.race([net.catch(() => have), new Promise(r => setTimeout(r, 4000, have))]); // медленная связь не держит экран
  })());
});
