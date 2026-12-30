// كل حاجة بتيجي من النت على طول عشان الأسعار ما تبقاش قديمة. المحفوظ هو صفحة «مفيش نت» بس.
const C = 'friends-offline-1';
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.add(new Request('/offline.html', { cache: 'reload' })))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/offline.html'))); });
