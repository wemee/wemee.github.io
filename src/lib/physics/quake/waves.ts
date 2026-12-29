/**
 * 兩個地震都是合成的，不是真的紀錄。
 * 頻譜用地震工程常用的點震源模型（ω² 震源、Q 衰減、近地表 κ），相位用固定的亂數，所以每次都一樣。
 * 遠的那個多一層軟土，把一到三秒的晃動放大，盆地會做這種事。最後把地面最大加速度調到指定的大小。
 */
export const HZ = 240;
/** 剪力波在地殼裡大約每秒 3.5 公里 */
export const SPEED = 3.5;

export interface Quake { km: number; magnitude: number; seconds: number; /** 地面位移 mm */ x: Float64Array; /** 地面加速度 mm/s² */ a: Float64Array }
interface Recipe { km: number; magnitude: number; seconds: number; rise: number; fall: number; /** 地面最大加速度 gal */ gal: number; basin: number; seed: number }

/** 跑了 km 公里之後，頻率 f 的晃動剩幾成。Q = 86.4 f^0.73 是台灣南部的研究用的 */
export const survive = (f: number, km: number) => Math.exp((-Math.PI * f * km) / (86.4 * f ** 0.73 * SPEED));

const smooth = (t: number) => { const q = Math.min(1, Math.max(0, t)); return q * q * q * (q * (q * 6 - 15) + 10); };

export function synth({ km, magnitude, seconds, rise, fall, gal, basin, seed }: Recipe): Quake {
  let s = seed * 9301 + 7;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  // 地震越大，慢的越多：轉角頻率跟著地震矩往下走（應力降 100 bar）
  const corner = 4.9e6 * SPEED * (100 / 10 ** (1.5 * magnitude + 16.05)) ** (1 / 3);
  const LOW = 0.15, HIGH = 12, N = 90;
  const parts = Array.from({ length: N }, (_, i) => {
    const from = LOW * (HIGH / LOW) ** (i / N), to = LOW * (HIGH / LOW) ** ((i + 1) / N), f = from + (to - from) * random();
    const w = 2 * Math.PI * f, soil = 1 + basin * Math.exp(-((Math.log(f * 2) / 0.45) ** 2));
    const acc = (w * w / (1 + (f / corner) ** 2)) * survive(f, km) * Math.exp(-Math.PI * 0.04 * f) * soil;
    return { w, size: (acc * Math.sqrt(to - from)) / (w * w), phase: random() * 2 * Math.PI };
  });
  const n = Math.round(seconds * HZ), x = new Float64Array(n), a = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / HZ;
    let sum = 0;
    for (const p of parts) sum += p.size * Math.cos(p.w * t + p.phase);
    x[i] = sum * smooth(t / rise) * smooth((seconds - t) / fall);
  }
  let top = 0;
  for (let i = 1; i < n - 1; i++) { a[i] = (x[i + 1] - 2 * x[i] + x[i - 1]) * HZ * HZ; top = Math.max(top, Math.abs(a[i])); }
  const k = (gal * 10) / top;
  for (let i = 0; i < n; i++) { x[i] *= k; a[i] *= k; }
  return { km, magnitude, seconds, x, a };
}

/** 兩個在巷口地上都是震度 2（2.5～8 gal） */
export const RECIPES = {
  near: { km: 12, magnitude: 4.5, seconds: 8, rise: 0.8, fall: 6, gal: 6, basin: 0, seed: 8 },
  far: { km: 500, magnitude: 7.7, seconds: 18, rise: 5, fall: 9, gal: 2.6, basin: 2, seed: 6 },
} as const;
export type Which = keyof typeof RECIPES;

const made: Partial<Record<Which, Quake>> = {};
export const quake = (which: Which) => (made[which] ??= synth(RECIPES[which]));
