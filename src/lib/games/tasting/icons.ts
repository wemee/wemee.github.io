/** 貼紙上的小圖：四張口令卡和看穿的眼睛。同一種格子語言，紙上、卡上、頁面下方都用它 */
import type { Order, TrickId } from './types';

const svg = (body: string, box = '0 0 64 64') => `<svg viewBox="${box}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
/** 客人是實心圓，瞄準的那一格是四個角 */
const you = (x: number, y: number, r = 7) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
const aimed = (x: number, y: number, s = 12) => `<path d="M${x - s} ${y - s + 6}v-6h6M${x + s - 6} ${y - s}h6v6M${x + s} ${y + s - 6}v6h-6M${x - s + 6} ${y + s}h-6v-6"/>`;

export const ORDER_ICON: Record<Order, string> = {
  chase: svg(you(32, 32, 9) + aimed(32, 32, 20)),
  ahead: svg(`${you(9, 32)}<path d="M21 32h.1M30 32h.1M39 32h.1" stroke-width="6"/>${aimed(52, 32, 9)}`),
  flank: svg(`<path d="M9 55 47 17" stroke-dasharray="1 9"/><circle cx="9" cy="55" r="5" fill="currentColor" stroke="none"/><path d="m24 32 8 8"/>${you(38, 48)}${aimed(51, 13, 9)}`),
  shy: svg(`${you(32, 32)}<circle cx="32" cy="32" r="26" stroke-dasharray="7 8.600"/>`),
};

export const TRICK_ICON: Record<TrickId, string> = {
  yield: svg('<path d="M6 32h20M19 24l8 8-8 8"/><path d="M58 32H45q-6 0-6-7V8M31 15l8-8 8 8"/>'),
  shoo: svg(`${you(14, 32, 8)}<path d="M30 32h26M48 23l9 9-9 9M30 20v24"/>`),
  train: svg(`${you(54, 32, 7)}<circle cx="34" cy="32" r="5.500"/><circle cx="15" cy="32" r="5.500"/>`),
  lure: svg('<path d="M8 52 32 32M32 32 54 12" stroke-dasharray="1 9"/><path d="M40 10h15v15"/><circle cx="9" cy="51" r="5" fill="currentColor" stroke="none"/>'),
};

export const EYE = svg('<path d="M5 32Q32 6 59 32 32 58 5 32z"/><circle cx="32" cy="32" r="8" fill="currentColor"/>');

/** 他想像中的你在畫面外面：圖釘尖的那頭指過去，裡面是客人戴帽子的頭 */
export const OUTSIDE = `<svg viewBox="0 0 72 72" aria-hidden="true"><path class="pin" d="M49.5 17.5 70 36 49.5 54.5a23 23 0 1 1 0-37z" fill="var(--c)" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>
<circle cx="36" cy="40" r="12.5" fill="#ffd0a8"/><circle cx="31" cy="44" r="2" fill="#2b1250"/><circle cx="41" cy="44" r="2" fill="#2b1250"/><path d="M21 37a15 16.5 0 0 1 30 0z" fill="#ffe208"/><path d="M20.5 37.5q15.5-6 31 0" fill="none" stroke="#6a36d6" stroke-width="5.5" stroke-linecap="round"/></svg>`;
