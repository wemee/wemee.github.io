/**
 * /math/ 封面上那張臉。每一筆都是一條函數，拖哪裡就是改哪個係數。
 * 這裡只有算式與畫法，不碰 DOM。單位：頭的半徑是 4。
 */
import type { Pt } from '../paper/pen';
import { num, type Plot } from '../paper/plot';

export interface Look {
  /** 嘴：y = a x² − 2.1 */
  a: number;
  /** 眉：y = m(|x| − 1.7) + 2.75 */
  m: number;
  /** 眼：半徑 */
  r: number;
  /** 髮：y = √(16 − x²) + h|sin kx| */
  h: number;
  k: number;
}

export const START: Look = { a: 0.26, m: -0.12, r: 1.2, h: 1.25, k: 2.6 };
const EYE: Pt = [1.7, 0.7];
const MOUTH = 1.95;
const BROW = 2.85;
const HEAD = 4;

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

export const mouthAt = (l: Look, x: number) => l.a * x * x - 2.1;
export const browAt = (l: Look, x: number) => l.m * (Math.abs(x) - EYE[0]) + 2.75;
export const hairAt = (l: Look, x: number) => Math.sqrt(Math.max(HEAD ** 2 - x * x, 0)) + l.h * Math.abs(Math.sin(l.k * x));

/** 四個可以抓的點在哪裡 */
export const gripOf = {
  mouth: (l: Look): Pt => [MOUTH, mouthAt(l, MOUTH)],
  brow: (l: Look): Pt => [BROW, browAt(l, BROW)],
  eye: (l: Look): Pt => [-EYE[0] - l.r * Math.SQRT1_2, EYE[1] - l.r * Math.SQRT1_2],
  // 右邊第一個髮尖
  hair: (l: Look): Pt => [Math.PI / 2 / l.k, hairAt(l, Math.PI / 2 / l.k)],
};
export type Part = keyof typeof gripOf;

/** 反過來：手拉到這裡，係數要變成多少 */
export const pull: Record<Part, (l: Look, at: Pt) => Look> = {
  mouth: (l, [, y]) => ({ ...l, a: clamp((y + 2.1) / MOUTH ** 2, -0.36, 0.42) }),
  brow: (l, [, y]) => ({ ...l, m: clamp((y - 2.75) / (BROW - EYE[0]), -0.75, 0.75) }),
  eye: (l, [x, y]) => ({ ...l, r: clamp(Math.hypot(x + EYE[0], y - EYE[1]), 0.45, 1.5) }),
  hair: (l, [x, y]) => {
    const px = clamp(x, 0.24, 1.15);
    return { ...l, k: Math.PI / 2 / px, h: clamp(y - Math.sqrt(HEAD ** 2 - px * px), 0, 2.4) };
  },
};

const sign = (v: number, digits: number) => (v < 0 ? ` − ${num(-v, digits)}` : ` + ${num(v, digits)}`);
export const formula: Record<Part, (l: Look) => string> = {
  mouth: (l) => `y = ${num(l.a)}x² − 2.1`,
  brow: (l) => `y = ${num(l.m)}(|x| − 1.7)${sign(2.75, 2)}`,
  eye: (l) => `(x ± 1.7)² + (y − 0.7)² = ${num(l.r)}²`,
  hair: (l) => `y = √(16 − x²) + ${num(l.h)}|sin ${num(l.k, 1)}x|`,
};

/** 這張臉現在的心情，順便複習二次函數 */
export function mood({ a, m }: Look): [string, string] {
  if (Math.abs(a) < 0.03) return ['面無表情', 'a 是 0，拋物線變成一直線。'];
  if (a > 0) return [m > 0.3 ? '笑得很壞' : '他笑了', 'a 是正的，拋物線開口向上。'];
  return [m > 0.2 ? '他生氣了' : '他哭了', 'a 是負的，拋物線開口向下。'];
}

export function drawLook(p: Plot, l: Look, { color, hot, width = 5 }: { color: string; hot: string; width?: number }): void {
  const pen = (part: Part | '', o = {}) => ({ color: part && p.lit === part ? hot : color, width, wobble: 0.5, taper: 0.1, seed: 3, ...o });
  // 不用 part 畫：螢光筆在深色封面上看不見，亮的時候整筆換成黃色。碰得到的範圍另外登記
  const reach = (part: Part, points: Pt[]) => p.hits.push({ part, points: points.map((v) => p.px(v)), area: false });
  const line = (f: (x: number) => number, from: number, to: number, n = 60): Pt[] =>
    Array.from({ length: n + 1 }, (_, i) => {
      const x = from + ((to - from) * i) / n;
      return [x, f(x)];
    });

  p.circle([0, 0], HEAD, pen('', { from: Math.PI, to: 2 * Math.PI }));

  const hair = line((x) => hairAt(l, x), -HEAD, HEAD, 260);
  // 兩鬢往下接到下巴，不然邊邊會開口
  p.curve([[-HEAD, 0], ...hair, [HEAD, 0]], pen('hair', { wobble: 0.2 }));
  reach('hair', hair);

  for (const s of [-1, 1]) {
    const brow = line((x) => browAt(l, x), s * 0.55, s * BROW, 8);
    p.curve(brow, pen('brow', { width: width * 1.5 }));
    reach('brow', brow);
    p.circle([s * EYE[0], EYE[1]], l.r, pen('eye'));
    reach('eye', line((t) => t, 0, 1, 24).map(([t]) => [s * EYE[0] + l.r * Math.cos(t * 6.3), EYE[1] + l.r * Math.sin(t * 6.3)]));
    p.dot([s * EYE[0] + 0.12, EYE[1] - 0.08], { color, r: 0.17 * p.ux, seed: 2 });
  }
  // 眼鏡的橋與耳架
  p.line([-EYE[0] + l.r, EYE[1]], [EYE[0] - l.r, EYE[1]], pen(''));
  for (const s of [-1, 1]) p.line([s * (EYE[0] + l.r), EYE[1]], [s * Math.sqrt(HEAD ** 2 - EYE[1] ** 2), EYE[1]], pen(''));

  const mouth = line((x) => mouthAt(l, x), -MOUTH, MOUTH, 30);
  p.curve(mouth, pen('mouth', { width: width * 1.25 }));
  reach('mouth', mouth);
}
