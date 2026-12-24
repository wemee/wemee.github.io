/** 用小 U-Net 從雜訊走回圖，就是 notebook 的 ddim_sample，一次一張、一步一步給。 */
import { schedule } from '../diffusion';
import type { UNet } from './unet';

/** SD 那種 T = 1000 的刻度：走到底真的什麼都不剩，從純雪花開始才對得起來 */
export const ALPHABARS = schedule(1000);

export interface Walk {
  readonly steps: number;
  /** 走了幾步 */
  at: number;
  x: Float32Array;
  /** 這一步它心裡乾淨的樣子 */
  x0: Float32Array;
  readonly done: boolean;
  step(): void;
}

/**
 * classifier-free guidance：同一步猜兩次，一次告訴它是哪個字、一次不說，把差距放大三倍。
 * 每個數字各寫 100 個，給另一個分類器讀：不放大認得出 90%，放大三倍 99.9%（notebooks/diffusion/browser/legible.py）。
 */
export const GUIDANCE = 3;

/**
 * 從第 from 步（0～999，預設最亂的那一步）走到乾淨，分 steps 步。
 * x 要是那一步該有的樣子：純雪花，或是 img2img 加過雜訊的草稿。
 */
export function walk(net: UNet, x: Float32Array, { steps = 10, digit = null as number | null, from = 999, guidance = GUIDANCE } = {}): Walk {
  const seq = Array.from({ length: steps }, (_, j) => Math.trunc(steps === 1 ? from : from * (1 - j / (steps - 1))));
  const w: Walk = {
    steps,
    at: 0,
    x,
    x0: x,
    get done() {
      return w.at >= steps;
    },
    step() {
      if (w.at >= steps) return;
      const ab = ALPHABARS[seq[w.at]];
      const next = w.at < steps - 1 ? ALPHABARS[seq[w.at + 1]] : 1;
      let eps = net.predict(w.x, ab, digit);
      if (digit !== null && guidance !== 1) {
        const free = net.predict(w.x, ab);
        eps = eps.map((v, i) => free[i] + guidance * (v - free[i]));
      }
      // 猜出來的圖夾在 [-1, 1]，不然最亂的那幾步會一路衝出去
      w.x0 = w.x.map((v, i) => Math.max(-1, Math.min(1, (v - Math.sqrt(1 - ab) * eps[i]) / Math.sqrt(ab))));
      const s = Math.sqrt(1 - ab);
      w.x = w.x.map((v, i) => Math.sqrt(next) * w.x0[i] + Math.sqrt(1 - next) * ((v - Math.sqrt(ab) * w.x0[i]) / s));
      w.at++;
    },
  };
  return w;
}
