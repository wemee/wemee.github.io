/** 分頁在背景時還要醒著的部分：每秒一次的節拍、系統通知 */

/** Chrome 會把背景分頁的計時器降到一分鐘一次，worker 裡的不會 */
export function rest(tick: () => void): void {
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 1000)'], { type: 'text/javascript' }));
    const worker = new Worker(url);
    worker.onmessage = tick;
    worker.onerror = () => setInterval(tick, 1000);
  } catch {
    setInterval(tick, 1000);
  }
}

/**
 * iPhone 的 Safari 沒有 Notification，舊版就是死在直接讀它；
 * Android 的 Chrome 有，但不能 new，只能請 service worker 發。
 */
export async function notify(title: string, body: string, id: number): Promise<void> {
  if (!document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  const options = { body, tag: `pikmin-${id}`, icon: '/favicon.svg', renotify: true };
  try {
    const worker = await navigator.serviceWorker?.getRegistration('/tools/pikmin-t3/');
    if (worker?.active) await worker.showNotification(title, options);
    else new Notification(title, options).onclick = () => window.focus();
  } catch {
    // 發不出去就算了，畫面和聲音還在
  }
}

/** 路上常常沒訊號：開過一次以後，沒網路也打得開 */
export async function keepOffline(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  if (document.readyState !== 'complete') await new Promise((resolve) => addEventListener('load', resolve, { once: true }));
  try {
    await navigator.serviceWorker.register('/tools/pikmin-t3/sw.js', { scope: '/tools/pikmin-t3/' });
    const { active } = await navigator.serviceWorker.ready;
    const urls = performance.getEntriesByType('resource').map((entry) => entry.name);
    active?.postMessage({ type: 'keep', urls: [...new Set(urls.filter((url) => url.startsWith(location.origin) && !/\/(pagefind|api)\//.test(url)))] });
  } catch (error) {
    console.warn('[pikmin] 這個瀏覽器不能離線使用', error);
  }
}
