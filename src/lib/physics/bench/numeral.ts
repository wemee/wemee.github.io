/**
 * 等寬字的小數點佔一整格，「1.2」會讀成「1. 2」。把點包一層，樣式（themes/physics.css 的 .ph-dot）收窄。
 * 頁面上寫死的數字用 Num.astro，會變的用 writeNumber(el, '1.2')。
 */

/** 切成一段一段，小數點自己一段；後面不是數字的點不算 */
export const splitDots = (text: string): string[] => text.split(/(\.)(?=\d)/).filter(Boolean);

export function writeNumber(el: HTMLElement, text: string) {
  if (el.textContent === text) return;
  el.replaceChildren(...splitDots(text).map((part) => (part === '.' ? Object.assign(document.createElement('span'), { className: 'ph-dot', textContent: part }) : part)));
}
