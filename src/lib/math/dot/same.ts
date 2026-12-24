/**
 * 第二幕：同樣兩枝箭頭，換三張圖。兩枝一樣長，所以只剩方向，影子的比例就是 cos θ。
 * 這裡只有數字和話，不碰畫面。
 */
import type { Pt } from '../paper/pen';
import { FOODS, WATER, cosine, dot, long, ranking } from './taste';

export type Costume = 'pull' | 'sun' | 'pal';
export const COSTUMES: readonly { id: Costume; name: string }[] = [
  { id: 'pull', name: '拉行李' },
  { id: 'sun', name: '曬太陽' },
  { id: 'pal', name: '約吃飯' },
];

/** 箭頭多長（格子數） */
export const ARM = 3;
const TILT = (22 * Math.PI) / 180;
/** 不動的那枝：上坡的方向、太陽的方向、朋友的口味 */
export const FIXED: Pt = [Math.cos(TILT) * ARM, Math.sin(TILT) * ARM];

/** 會動的那枝：長度固定，只在不動那枝的左手邊半圈（夾角 0～180 度，另外半圈是鏡子裡的同一件事） */
export function arm([x, y]: Pt): Pt {
  let turn = Math.atan2(y, x) - TILT;
  if (turn < -Math.PI / 2) turn += 2 * Math.PI;
  turn = Math.min(Math.max(turn, 0), Math.PI);
  // 差一點點就到的三個特別位置，吸過去
  for (const magnet of [0, Math.PI / 2, Math.PI]) if (Math.abs(turn - magnet) < 0.03) turn = magnet;
  return [Math.cos(TILT + turn) * ARM, Math.sin(TILT + turn) * ARM];
}

export const cosOf = (tip: Pt): number => cosine(tip, FIXED) ?? 0;

/** 一塊板子寬 1，光從 FIXED 那邊平行照來，迎光的寬度。轉到背面就是 0，不會是負的 */
export const caught = (tip: Pt): number => Math.max(cosOf(tip), 0);

export interface Words {
  big: string;
  line: string;
}

const percent = (v: number) => `${Math.round(v * 100)}%`;

export function tell(costume: Costume, tip: Pt): Words {
  const c = cosOf(tip);
  const zero = Math.abs(c) < 0.005;
  if (costume === 'pull') {
    if (zero) return { big: '0%', line: '力氣全用在往上提，一步也沒往前' };
    if (c < 0) return { big: `倒退 ${percent(-c)}`, line: '你在跟行李拔河' };
    return { big: percent(c), line: c > 0.995 ? '力氣全用在往前' : '的力氣用在往前，手放低會更多' };
  }
  if (costume === 'sun') {
    if (zero) return { big: '0%', line: '光從板子邊邊擦過去' };
    if (c < 0) return { big: '0%', line: '背對太陽。內積是負的，電不會倒著發' };
    return { big: percent(c), line: c > 0.995 ? '正對太陽，接到最多' : '的光接得到，跟正對太陽比' };
  }
  if (c > 0.995) return { big: '同一張嘴', line: '點菜的時候不用問他' };
  if (c > 0.7) return { big: '很合', line: '大部分點得到一起' };
  if (c > 0.15) return { big: '還可以', line: '有幾樣可以一起吃' };
  if (c >= -0.15) return { big: '各吃各的', line: '你在意的，他沒感覺' };
  if (c > -0.995) return { big: '不太合', line: '你想吃的，多半是他不想吃的' };
  return { big: '完全相反', line: '加起來是零，只好點白開水' };
}

/** 這桌該點哪一盤：把兩枝箭頭加起來再推一次三角板。完全相反會加成零，每一盤都 0 分，就喝水 */
export function share(tip: Pt): number {
  const both: Pt = [tip[0] + FIXED[0], tip[1] + FIXED[1]];
  return long(both) < 1e-6 ? WATER : ranking(both)[0];
}
export const shareName = (tip: Pt): string => FOODS[share(tip)].name;

/** 兩枝一樣長：內積除以長度平方，和 cos 是同一個數。測試用它對答案 */
export const ratio = (tip: Pt): number => dot(tip, FIXED) / (ARM * ARM);
