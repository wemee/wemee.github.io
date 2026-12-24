/** 第 3 課的規則：一千個人、三個比例、驗出陽性的人裡有幾個真的病了。純函式，不碰畫面 */
import { betaPDF } from '../mathHelpers';

/** 操場上有幾個人 */
export const CROWD = 1000;

export interface World {
  /** 一千人裡有幾個病人 */
  sick: number;
  /** 病人驗得出來的比例（敏感度） */
  hit: number;
  /** 沒病卻驗出陽性的比例（偽陽性率） */
  alarm: number;
}

export const START: Readonly<World> = { sick: 10, hit: 0.9, alarm: 0.09 };

/** 頭數。畫面上每一個數字都從這裡來，數得到人 */
export interface Heads {
  sick: number;
  /** 病人裡驗出來的 */
  caught: number;
  /** 病人裡沒驗到的 */
  missed: number;
  /** 沒病，卻驗出陽性的 */
  wronged: number;
  /** 沒病也沒事的 */
  clear: number;
  /** 全部驗出陽性的 */
  positive: number;
}

export function heads({ sick, hit, alarm }: World): Heads {
  const caught = Math.round(sick * hit);
  const wronged = Math.round((CROWD - sick) * alarm);
  return { sick, caught, missed: sick - caught, wronged, clear: CROWD - sick - wronged, positive: caught + wronged };
}

/** 陽性的人裡，真的病的佔多少。沒有人陽性就沒有答案 */
export const share = (h: Pick<Heads, 'caught' | 'wronged'>): number => (h.caught + h.wronged ? h.caught / (h.caught + h.wronged) : NaN);

/** 貝氏定理本人：連驗 times 次都陽性，而且每次互不相干 */
export function posterior({ sick, hit, alarm }: World, times = 1): number {
  const p = sick / CROWD;
  const a = p * hit ** times;
  return a / (a + (1 - p) * alarm ** times);
}

/** 剛剛那群陽性的人，再驗一次還是陽性的有幾個 */
export const retest = (h: Pick<Heads, 'caught' | 'wronged'>, w: World): { caught: number; wronged: number } => ({
  caught: Math.round(h.caught * w.hit),
  wronged: Math.round(h.wronged * w.alarm),
});

/* ---------------------------------------------- 排成一條的人群

   一千個人照順序排：[漏掉的病人][驗出來的病人][被冤枉的][沒事的]。
   陽性的人剛好是中間連續的一段，三支旗子就是這一段的頭、中、尾，像手機上選取一段文字。 */

export type Fate = 'missed' | 'caught' | 'wronged' | 'clear';

export function fateAt(i: number, h: Heads): Fate {
  if (i < h.missed) return 'missed';
  if (i < h.sick) return 'caught';
  return i < h.sick + h.wronged ? 'wronged' : 'clear';
}

export type Flag = 'sick' | 'miss' | 'alarm';

/** 旗子插在第幾個人後面 */
export function flagAt(flag: Flag, h: Heads): number {
  return flag === 'miss' ? h.missed : flag === 'sick' ? h.sick : h.sick + h.wronged;
}

export const LIMIT = { sickMin: 5, sickMax: 500, alarmMax: 0.5 } as const;

/** 把旗子拔起來，插到第 n 個人後面 */
export function moveFlag(flag: Flag, n: number, w: World): World {
  const clamp = (v: number, a: number, b: number) => Math.min(Math.max(Math.round(v), a), b);
  if (flag === 'sick') {
    const sick = clamp(n, LIMIT.sickMin, LIMIT.sickMax);
    // 病人再少，也至少驗得出一個，不然會沒有人陽性
    return { ...w, sick, hit: Math.max(w.hit, 1 / sick) };
  }
  if (flag === 'miss') return { ...w, hit: 1 - clamp(n, 0, w.sick - 1) / w.sick };
  const healthy = CROWD - w.sick;
  return { ...w, alarm: clamp(n - w.sick, 0, healthy * LIMIT.alarmMax) / healthy };
}

/* ---------------------------------------------- 第二幕：兩百個人猜一顆圖釘 */

/** 每個人心裡一個答案，山就是他們站出來的 */
export const VOICES = 200;
/** 這顆圖釘針朝上的機率。寫死的，丟夠多次才講 */
export const TACK = 0.64;
/** 鉛筆最多先丟幾次、墨水最多丟幾次 */
export const PENCIL_MAX = 20;
export const TOSS_MAX = 100;

export interface Belief {
  /** 鉛筆：心裡先丟過的。墨水：真的丟的 */
  up: number;
  side: number;
}

/** 沒有意見的人從 Beta(1, 1) 開始：每個答案都一樣多人 */
export const shape = (prior: Belief, data: Belief): { a: number; b: number } => ({ a: 1 + prior.up + data.up, b: 1 + prior.side + data.side });

export const meanOf = ({ a, b }: { a: number; b: number }): number => a / (a + b);
/** 山頂。平的（1, 1）沒有山頂 */
export const peakOf = ({ a, b }: { a: number; b: number }): number => (a + b > 2 ? (a - 1) / (a + b - 2) : NaN);

/** Beta 分布切成 n 等分的累積機率，n + 1 個數，頭是 0、尾是 1 */
export function cumulative({ a, b }: { a: number; b: number }, n: number, fine = 12): number[] {
  const out = [0];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < fine; j++) sum += betaPDF((i + (j + 0.5) / fine) / n, a, b);
    out.push(sum);
  }
  return out.map((v) => v / sum);
}

/** total 個人照 Beta 分布站成 n 欄，每欄幾個。用累積值取整，加起來一定剛好 total */
export function stand(ab: { a: number; b: number }, n: number, total: number): number[] {
  const f = cumulative(ab, n).map((v) => Math.round(v * total));
  return Array.from({ length: n }, (_, i) => f[i + 1] - f[i]);
}

/** 站在 p 的人，看到這次結果之後留下幾成：說七成會朝上的，朝上時留七成 */
export const keeps = (p: number, up: boolean): number => (up ? p : 1 - p);
