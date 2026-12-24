/** 零件都用 id 找；找不到就直接講清楚是哪一個，比後面冒出 null 好查 */
export function find<T extends HTMLElement = HTMLElement>(target: string | T): T {
  if (typeof target !== 'string') return target;
  const el = document.getElementById(target);
  if (!el) throw new Error(`頁面上沒有 id="${target}" 的零件`);
  return el as T;
}
