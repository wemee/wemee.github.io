/** 矩陣變換這一課的規則：紙有多大、箭頭怎麼吸、三題怎麼改。純計算，畫法在 transformDraw.ts */
import type { Pt } from '../../paper/pen';
import { det, gap, type Mat } from './mat';

/** 紙的一半寬、一半高（圖釘在正中間） */
export const HALF: Pt = [2.5, 1.75];

/** 手很難剛好停在整格或一條線上，差一點點就吸過去。other 是另一枝箭頭 */
export function settle(at: Pt, other: Pt, reach = 0.07): Pt {
  const near: Pt = [Math.round(at[0] * 2) / 2, Math.round(at[1] * 2) / 2];
  if (Math.hypot(at[0] - near[0], at[1] - near[1]) < reach) return near;
  // 和另一枝排成一直線：紙被壓扁
  const len = Math.hypot(...other);
  if (len < 0.2) return at;
  const off = (at[0] * other[1] - at[1] * other[0]) / len;
  if (Math.abs(off) > reach * 0.5) return at;
  return [at[0] - (other[1] / len) * off, at[1] + (other[0] / len) * off];
}

/** 點到紙上的哪裡：取到 0.1，念起來才像話 */
export const tidy = ([x, y]: Pt): Pt => [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
export const onSheet = ([x, y]: Pt): boolean => Math.abs(x) <= HALF[0] && Math.abs(y) <= HALF[1];

export type Mood = 'rest' | 'same' | 'bigger' | 'smaller' | 'flipped' | 'flat' | 'point';
export function moodOf(m: Mat): Mood {
  const d = det(m);
  if (Math.hypot(...m[0], ...m[1]) < 0.15) return 'point';
  if (Math.abs(d) < 1e-6) return 'flat';
  if (d < 0) return 'flipped';
  if (gap(m, [[1, 0], [0, 1]]) < 1e-6) return 'rest';
  return Math.abs(d - 1) < 0.005 ? 'same' : d > 1 ? 'bigger' : 'smaller';
}

/** 第一題：只給虛線，看圖找箭頭（左右相反，還歪著頭） */
export const MIRROR: Mat = [[-1, 0], [0.5, 1]];
/** 第二題：只給數字，看數字放箭頭。橫著讀會轉到另一邊去 */
export const READ: Mat = [[0.5, 1], [-1, 0.5]];
const sideways = ([[a, c], [b, d]]: Mat): Mat => [[a, b], [c, d]];

export interface Verdict {
  ok: boolean;
  say: string;
}
/** 放手的時候老師說什麼。step 是第幾題 */
export function judge(step: number, m: Mat): Verdict {
  const [i, j] = m;
  if (step === 0) {
    if (gap(m, MIRROR) < 0.09) return { ok: true, say: '' };
    if (det(m) > 0) return { ok: false, say: '舌頭在哪一邊？得先翻面。' };
    if (Math.hypot(i[0] - MIRROR[0][0], i[1] - MIRROR[0][1]) < 0.09) return { ok: false, say: '綠的對了，剩紅的。' };
    if (Math.hypot(j[0] - MIRROR[1][0], j[1] - MIRROR[1][1]) < 0.09) return { ok: false, say: '紅的對了，剩綠的。' };
    return { ok: false, say: '翻過來了，再對準虛線。' };
  }
  if (step === 1) {
    if (gap(m, READ) < 0.09) return { ok: true, say: '' };
    if (gap(m, sideways(READ)) < 0.09) return { ok: false, say: '你橫著讀了。一欄才是一枝箭頭，要直著看。' };
    if (Math.hypot(i[0] - READ[0][0], i[1] - READ[0][1]) < 0.09) return { ok: false, say: '綠的對了，剩第二欄。' };
    if (Math.hypot(j[0] - READ[1][0], j[1] - READ[1][1]) < 0.09) return { ok: false, say: '紅的對了，剩第一欄。' };
    return { ok: false, say: '' };
  }
  const mood = moodOf(m);
  if (mood === 'flat') return { ok: true, say: '' };
  if (mood === 'point') return { ok: false, say: '縮成一個點了。要的是一條線。' };
  return { ok: false, say: Math.abs(det(m)) < 0.25 ? '快了，再扁一點。' : '' };
}
