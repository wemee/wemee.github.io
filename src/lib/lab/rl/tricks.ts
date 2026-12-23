/** 05 那隻表演的企鵝：四個把戲，和一張只有四個數字的策略 */
import { ease } from '@/lib/kit/juice';
import type { Pose } from './penguin';

export const TRICKS = ['跳', '轉圈', '趴下', '拍翅膀'];

/** softmax：四個分數 → 四個機率 */
export function probs(theta: readonly number[]): number[] {
  const top = Math.max(...theta);
  const e = theta.map((v) => Math.exp(v - top));
  const sum = e.reduce((a, b) => a + b);
  return e.map((v) => v / sum);
}

/**
 * 一次 loss.backward(); opt.step()。
 * loss = −Σ log π(a)·r，對分數的導數是 r·(做了的那個 1、其他 0，再減掉各自的機率)。
 */
export function reinforce(theta: readonly number[], done: readonly number[], reward: number, lr: number): number[] {
  const p = probs(theta);
  return theta.map((v, k) => v + lr * reward * done.reduce((g, a) => g + (a === k ? 1 : 0) - p[k], 0));
}

export interface Act {
  pose: Pose;
  /** 位移，單位是身高 */
  dx: number;
  dy: number;
}

/** 第 k 個把戲演到 t（0～1）的樣子 */
export function perform(k: number, t: number): Act {
  const wave = Math.sin(t * Math.PI);
  switch (k) {
    case 0: {
      const crouch = t < 0.18 ? Math.sin((t / 0.18) * Math.PI) : t > 0.82 ? Math.sin(((t - 0.82) / 0.18) * Math.PI) : 0;
      const air = t > 0.12 && t < 0.88 ? Math.sin(((t - 0.12) / 0.76) * Math.PI) : 0;
      return { pose: { squash: crouch * 0.9, wings: 0.2 + air * 1.4, eyes: air > 0.3 ? 'happy' : 'open', steps: [air, air * 0.6] }, dx: 0, dy: -air * 0.62 };
    }
    case 1: {
      const a = ease.inOutQuad(t) * Math.PI * 4;
      return { pose: { turn: Math.sin(a), back: Math.cos(a) < -0.35, wings: 0.5 + wave * 0.6 }, dx: 0, dy: -Math.abs(Math.sin(a)) * 0.03 };
    }
    case 2: {
      const down = t < 0.25 ? ease.inOutQuad(t / 0.25) : t > 0.78 ? 1 - ease.inOutQuad((t - 0.78) / 0.22) : 1;
      return { pose: { turn: 0.95 * down, lean: 1.42 * down, wings: 0.2 + 0.5 * down, eyes: down > 0.9 ? 'happy' : 'open' }, dx: -0.42 * down, dy: -0.27 * down };
    }
    default: {
      const flap = Math.sin(t * Math.PI * 12);
      return { pose: { wings: 0.25 + wave * (0.75 + 0.65 * flap), beak: wave > 0.35 ? 0.6 + 0.4 * flap : 0, eyes: 'wide', look: 0.4 }, dx: 0, dy: -wave * 0.04 * (1 + flap) };
    }
  }
}
