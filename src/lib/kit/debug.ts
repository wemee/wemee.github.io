/**
 * 網址帶 ?debug 時把主要物件掛到 window.__work，讓驗收可以快轉到結局。
 *   debug({ core, loop, win: () => core.forceWin() });
 *   // 主控台：__work.loop.step(600) 一次跑 10 秒
 * 回傳是不是除錯模式；正式操作時什麼都不做。
 */
declare global {
  interface Window {
    __work?: unknown;
  }
}

export function debug(work: unknown): boolean {
  const on = new URLSearchParams(location.search).has('debug');
  if (on) window.__work = work;
  return on;
}
