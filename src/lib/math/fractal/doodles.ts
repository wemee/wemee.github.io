/** 沒人動筆的時候自己示範的幾筆。直接給轉折點，數字才會是課本上那個數字；底線長 1，擺到紙上才放大 */
import type { Pt } from '../paper/pen';
import type { Stroke } from './stroke';

export interface Doodle {
  name: string;
  rule: Pt[];
  /** 三條接成一圈 */
  ring: boolean;
  /** 長好之後拉哪一個轉折給人看 */
  sway: number;
}

export const DOODLES: Doodle[] = [
  { name: '雪花', ring: true, sway: 2, rule: [[0, 0], [1 / 3, 0], [1 / 2, Math.sqrt(3) / 6], [2 / 3, 0], [1, 0]] },
  { name: '閃電', ring: false, sway: 2, rule: [[0.1, 1], [0.3, 0.62], [0.04, 0.58], [0.26, 0.27], [0.11, 0.24], [0.3, -0.1]] },
  { name: '海岸', ring: true, sway: 4, rule: [[0, 0], [0.2, 0.13], [0.33, -0.02], [0.45, 0.24], [0.66, 0.1], [0.74, -0.08], [1, 0]] },
  { name: '樹枝', ring: false, sway: 2, rule: [[0, 0], [0, 0.34], [-0.26, 0.56], [0, 0.34], [0.02, 0.53], [0.27, 0.73], [0.02, 0.53], [0, 1]] },
];

/** 當作有人畫了這一筆：慢慢描，有一點手抖 */
export function strokeOf({ rule }: Doodle): Stroke {
  const line: Pt[] = [];
  const goal: Pt[] = [];
  const PER = 14;
  for (let i = 1; i < rule.length; i++) {
    const [[ax, ay], [bx, by]] = [rule[i - 1], rule[i]];
    for (let k = i === 1 ? 0 : 1; k <= PER; k++) {
      const t = k / PER;
      const p: Pt = [ax + (bx - ax) * t, ay + (by - ay) * t];
      const bow = Math.sin(t * Math.PI) * 0.045 * (i % 2 ? 1 : -1);
      goal.push(p);
      line.push([p[0] - (by - ay) * bow, p[1] + (bx - ax) * bow]);
    }
  }
  return { kind: 'ok', rule: [...rule], tails: false, line, goal };
}
