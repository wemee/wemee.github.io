/** 登記這一頁的 service worker，並告訴它這次用到哪些檔案（含字型），下次沒網路就靠它們 */
export async function keepOffline(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  if (document.readyState !== 'complete') await new Promise((resolve) => addEventListener('load', resolve, { once: true }));
  try {
    await navigator.serviceWorker.register('/tools/todo/sw.js', { scope: '/tools/todo/' });
    const { active } = await navigator.serviceWorker.ready;
    const seen = new Set<string>();
    const tell = () => {
      const urls = performance.getEntriesByType('resource').map((entry) => entry.name);
      const mine = urls.filter((url) => (url.startsWith(location.origin) && !url.includes('/pagefind/')) || /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(url));
      const before = seen.size;
      mine.forEach((url) => seen.add(url));
      if (seen.size > before) active?.postMessage({ type: 'keep', urls: [...seen] });
    };
    setTimeout(tell, 1500);
    // 字型是寫到哪個字才下載那一批，離開前再清點一次
    document.addEventListener('visibilitychange', () => document.hidden && tell());
  } catch (error) {
    console.warn('[todo] 這個瀏覽器不能離線使用', error);
  }
}
