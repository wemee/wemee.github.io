/*
 * 讓 /tools/todo/ 沒有網路也打得開。只管這一頁，不碰站上其他地方。
 *
 * 頁面永遠先問網路，三秒沒回才用留著的，所以改版不會卡在舊的；/_astro/ 和字型檔的網址
 * 會跟著內容變，直接用留著的。要留哪些檔案由頁面告訴它（lib/todo/offline.ts）。
 */
const CACHE = 'wemee-todo';
const PAGE = '/tools/todo/';
const FONTS = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'keep') return;
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const keep = new Set([PAGE, ...event.data.urls].map((url) => new URL(url, self.location.origin).href));
      const have = new Set((await cache.keys()).map((request) => request.url));
      // 字型是寫到哪個字才下載那一批，這次沒用到不代表以後不用，不丟
      for (const url of have) if (!keep.has(url) && !FONTS.test(url)) await cache.delete(url);
      // 一個抓不到不要連累其他的；頁面本身一定要重抓，不然留到的是舊的
      await Promise.allSettled([...keep].filter((url) => !have.has(url) || url.endsWith(PAGE)).map((url) => cache.add(url)));
      event.source?.postMessage({ type: 'kept', count: (await cache.keys()).length });
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const font = FONTS.test(request.url);
  if (request.method !== 'GET' || (url.origin !== self.location.origin && !font)) return;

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
      if (kept && (font || url.pathname.startsWith('/_astro/'))) return kept;
      try {
        const fresh = await fetch(request);
        // 寫到新的字才會來拿的那批字型，拿到就留，不等頁面來講
        if (font && fresh.ok) {
          const copy = fresh.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
        }
        return fresh;
      } catch (error) {
        if (kept) return kept;
        throw error;
      }
    })(),
  );
});
