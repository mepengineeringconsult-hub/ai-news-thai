const CACHE = 'ai-news-v1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'config.js', 'manifest.webmanifest', 'icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('ai-news-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// ใช้ของใหม่จากเครือข่ายก่อน ถ้าออฟไลน์จึงใช้ที่เก็บไว้
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const key = url.origin + url.pathname;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy))); }
    return res;
  }).catch(async () => (await caches.match(key)) ?? Response.error()));
});
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* ใช้ข้อความสำรอง */ }
  e.waitUntil(self.registration.showNotification(m.title || 'ข่าว AI', {
    body: m.body || 'มีข่าวใหม่', icon: 'icon-192.png', lang: 'th', tag: m.id || 'news', data: { id: m.id || '' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const id = e.notification.data?.id ?? '';
  e.waitUntil((async () => {
    const [win] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (win) { await win.focus(); win.postMessage({ open: id }); return; }
    await self.clients.openWindow('./' + (id ? `?open=${encodeURIComponent(id)}` : ''));
  })());
});
