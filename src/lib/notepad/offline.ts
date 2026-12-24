/** 登記這一頁的 service worker，並告訴它這次用到哪些檔案，下次沒網路就靠它們 */
export async function keepOffline(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  if (document.readyState !== 'complete') await new Promise((resolve) => addEventListener('load', resolve, { once: true }));
  try {
    await navigator.serviceWorker.register('/tools/notepad/sw.js', { scope: '/tools/notepad/' });
    const { active } = await navigator.serviceWorker.ready;
    // 揉紙那些是用到才載入的，等一下再清點，順便不要跟第一次打字搶
    setTimeout(() => {
      const urls = performance.getEntriesByType('resource').map((entry) => entry.name);
      const own = urls.filter((url) => url.startsWith(location.origin) && !url.includes('/pagefind/'));
      active?.postMessage({ type: 'keep', urls: [...new Set(own)] });
    }, 1500);
  } catch (error) {
    console.warn('[notepad] 這個瀏覽器不能離線使用', error);
  }
}
