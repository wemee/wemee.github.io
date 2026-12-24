/*
 * 讓 /tools/pikmin-t3/ 沒有網路也打得開。只管這一頁，不碰站上其他地方。
 *
 * 頁面永遠先問網路，三秒沒回才用留著的，所以改版不會卡在舊的；/_astro/ 的檔名帶雜湊，
 * 內容不會變，直接用留著的。要留哪些檔案由頁面載入完之後告訴它（src/pages/tools/pikmin-t3/_awake.ts），
 * 不在清單上的順手丟掉，才不會越積越多。
 */
const CACHE = 'wemee-pikmin';
const PAGE = '/tools/pikmin-t3/';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'keep') return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const keep = new Set([PAGE, ...event.data.urls].map((url) => new URL(url, self.location.origin).href));
      const have = new Set((await cache.keys()).map((request) => request.url));
      for (const url of have) if (!keep.has(url)) await cache.delete(url);
      // 一個抓不到不要連累其他的；頁面本身一定要重抓，不然留到的是舊的
      await Promise.allSettled([...keep].filter((url) => !have.has(url) || url.endsWith(PAGE)).map((url) => cache.add(url)));
      event.source?.postMessage({ type: 'kept', count: (await cache.keys()).length });
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    if (url.pathname !== PAGE) return;
    event.respondWith(
      (async () => {
        const kept = await caches.match(PAGE);
        const fresh = fetch(request);
        if (!kept) return fresh;
        const slow = new Promise((resolve) => setTimeout(resolve, 3000, kept));
        return Promise.race([fresh.then((res) => (res.ok ? res : kept)), slow]).catch(() => kept);
      })(),
    );
    return;
  }
  event.respondWith(
    (async () => {
      const kept = await caches.match(request, { ignoreVary: true });
      if (kept && url.pathname.startsWith('/_astro/')) return kept;
      try {
        return await fetch(request);
      } catch (error) {
        if (kept) return kept;
        throw error;
      }
    })(),
  );
});

/* 點通知就回到這一頁 */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((all) => {
      const page = all.find((client) => new URL(client.url).pathname === PAGE);
      return page ? page.focus() : self.clients.openWindow(PAGE);
    }),
  );
});
