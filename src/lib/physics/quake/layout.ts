/** 四幕各要多高的地底、樓站在哪、群組塞在哪。純計算，畫面會慢慢滑過去。 */
import { MAX_FLOORS } from './core';

export type Act = 'hand' | 'cow' | 'ball' | 'home';
/** soft、more、max：樓頂晃多少 mm 畫成幾 px（小的照實、大的壓扁） */
export interface Lot { cx: number; w: number; h: number; soft: number; more: number; max: number }
export interface Place { wide: boolean; base: number; limit: number; lots: Lot[]; chat: { bottom: number; width: number } }

/** 你家畫多高：三樓不會小到看不見，四十樓也塞得下 */
export const tallness = (floors: number) => (floors / MAX_FLOORS) ** 0.7;
export const floorsAt = (part: number) => Math.min(MAX_FLOORS, Math.max(1, Math.round(MAX_FLOORS * Math.max(0, part) ** (1 / 0.7))));

export function layout(W: number, H: number, act: Act, floors = 0): Place {
  const wide = W >= 700, short = H < 700;
  const soil = H < 480 ? { hand: 112, cow: 190, ball: 160, home: 244 }[act] : { hand: wide ? 170 : short ? 160 : 176, cow: short ? 212 : 250, ball: short ? 200 : 216, home: short ? 252 : 270 }[act];
  const base = H - soil;
  // 有牛的那兩幕，屋頂上還要留位置給貓和牌子
  const tall = Math.min(base - (wide ? 64 : 104) - (act === 'cow' ? 46 : act === 'home' ? 20 : 0), wide ? 520 : 440);
  const s = wide ? Math.min(1.35, Math.max(0.8, tall / 380)) : Math.min(1, W / 390);
  const low = wide ? Math.min(1, Math.max(0.5, tall / 330)) : Math.min(1, base / 520);
  const at = (wide
    ? { hand: [0.47, 0.63, 0.8], cow: [0.46, 0.61, 0.765], ball: [0.45, 0.59, 0.75], home: [0.43, 0.55, 0.85, 0.7] }
    : { hand: [0.17, 0.485, 0.815], cow: [0.16, 0.45, 0.77], ball: [0.13, 0.36, 0.735], home: [0.1, 0.29, 0.85, 0.555] })[act];
  const thin = act === 'home' && !wide ? 0.7 : act === 'ball' && !wide ? 0.85 : 1;
  const mid = act === 'hand' ? 190 : act === 'cow' ? 168 : 146;
  const lots: Lot[] = [
    { cx: at[0] * W, w: 82 * s * thin, h: 88 * s * low * thin, soft: 10, more: 0.2, max: 44 * s },
    { cx: at[1] * W, w: 96 * s * thin, h: mid * s * low, soft: act === 'hand' ? 14 : 8, more: 0.12, max: 62 * s * thin },
    { cx: at[2] * W, w: (act === 'ball' ? 88 : 76 * thin) * s, h: act === 'home' ? tall * 0.84 : tall, soft: 19, more: 0.13, max: (wide || act === 'hand' || act === 'ball' ? 78 : act === 'cow' ? 54 : 28) * s },
  ];
  if (at[3]) lots.push({ cx: at[3] * W, w: 84 * s, h: Math.max(26, tall * tallness(floors)), soft: 14, more: 0.13, max: 60 * s });
  const roof = Math.max(lots[1].h, act === 'home' && floors <= 14 ? lots[3].h + 26 : 0);
  const narrow = act === 'home' && floors > 14 ? 0.44 : act === 'ball' ? 0.54 : 0.68;
  return { wide, base, limit: wide ? 110 : { hand: 60, cow: 30, ball: 44, home: 14 }[act], lots, chat: { bottom: base - roof - 48, width: wide ? 0 : Math.min(330, W * narrow) } };
}
