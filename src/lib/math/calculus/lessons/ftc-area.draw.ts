/** 第 4 課第二幕的畫：上面夾住一段塗色，下面量兩次水位。全部是 px */
import { PENS, YELLOW, shade, type Pt } from '../../paper/pen';
import { num, type Plot } from '../../paper/plot';
import { WATER } from './ftc.draw';
import { swept, type Pair } from './ftc-area';

const DEEP = '#2b7fa8';
/** 量尺兩端的橫線往左右各伸多少 px */
const TICK = 8;

export interface AreaLook {
  pair: Pair;
  a: number;
  b: number;
  /** ＋C：下面整條線往上搬多少 */
  c: number;
}

export interface Frame {
  small: boolean;
  /** 橫的一單位幾 px、x＝0 在哪；直的上下兩張圖用同一把尺 */
  sx: number;
  ox: number;
  sy: number;
  /** 上圖、下圖的 0 在哪 */
  top: number;
  low: number;
  /** a、b 兩個夾子在哪一條桿子上 */
  rail: number;
  x0: number;
  x1: number;
  /** 右邊量高度的尺 */
  ruler: number;
  /** C 最多搬多遠 */
  play: number;
}

const range = (f: (x: number) => number, [a, b]: readonly [number, number]) => {
  const v = Array.from({ length: 81 }, (_, i) => f(a + ((b - a) * i) / 80));
  return [Math.min(...v), Math.max(...v)] as const;
};

export function frameOf(w: number, h: number, covered: number, pair: Pair): Frame {
  const small = w < 700;
  const [fl, fh] = range(pair.f, pair.x);
  const [Fl, Fh] = range(pair.F, pair.x);
  const [low0, high0] = [Math.min(fl, 0), Math.max(fh, 0)];
  const play = 0.22 * (Fh - Fl);
  const pads = small ? { top: 38, mid: 46, bottom: 16 } : { top: 84, mid: 76, bottom: 44 };
  const sy = (h - pads.top - pads.mid - pads.bottom) / (high0 - low0 + (Fh - Fl) + 2 * play);
  const x0 = small ? 16 : 56;
  const ruler = w - covered - (small ? 78 : 150);
  // C 夾子掛在曲線的右端，要整顆讓開量尺
  const x1 = ruler - (small ? 29 : 36);
  const sx = (x1 - x0) / (pair.x[1] - pair.x[0]);
  const top = pads.top + high0 * sy;
  const rail = top - low0 * sy + pads.mid * 0.46;
  const low = top - low0 * sy + pads.mid + (Fh + play) * sy;
  return { small, sx, ox: x0 - pair.x[0] * sx, sy, top, low, rail, x0, x1, ruler, play };
}

export const xOf = (r: Frame, x: number) => r.ox + x * r.sx;
export const levelY = (r: Frame, v: number) => r.low - v * r.sy;

export function drawArea(p: Plot, r: Frame, { pair, a, b, c }: AreaLook): void {
  const { g } = p;
  const X = (x: number) => xOf(r, x);
  const upper = (x: number): Pt => [X(x), r.top - pair.f(x) * r.sy];
  const lower = (x: number): Pt => [X(x), levelY(r, pair.F(x) + c)];
  const line = (at: (x: number) => Pt, from: number, to: number) => {
    const n = Math.max(Math.ceil(Math.abs(X(to) - X(from)) / 4), 2);
    return Array.from({ length: n + 1 }, (_, i) => at(from + ((to - from) * i) / n));
  };
  p.ink([[r.x0, r.top], [r.x1, r.top]], { pen: 'pencil', width: 1.6, seed: 1 });

  // 塗色：算進來的是水，要倒扣的是鉛筆
  if (Math.abs(X(b) - X(a)) > 1) {
    const [l, h] = [Math.min(a, b), Math.max(a, b)];
    const shape: Pt[] = [[X(l), r.top], ...line(upper, l, h), [X(h), r.top]];
    for (const up of [true, false]) {
      g.save();
      g.beginPath();
      g.rect(0, up ? 0 : r.top, p.w, up ? r.top : p.h);
      g.clip();
      if (up === b > a) {
        g.beginPath();
        shape.forEach((q) => g.lineTo(...q));
        g.fillStyle = p.lit === 'S' ? YELLOW : WATER;
        g.fill();
      } else shade(g, shape, p.lit === 'S' ? YELLOW : PENS.pencil.color, { alpha: p.lit === 'S' ? 0.9 : 0.45, base: 0.08, gap: 7, width: 2.4, seed: 2 });
      g.restore();
    }
    p.hits.push({ part: 'S', points: shape, area: true });
  }
  const w = r.small ? 2.8 : 3.6;
  p.ink(line(upper, ...pair.x), { width: w, seed: 3 });
  p.ink(line(lower, ...pair.x), { color: DEEP, width: w, seed: 4 });

  // 夾子往上碰到 f，往下碰到 F，再橫著量到尺上
  p.ink([[r.x0, r.rail], [r.x1, r.rail]], { pen: 'print', width: 3, seed: 5 });
  for (const [i, x] of [a, b].entries()) {
    const part = i ? 'Fb' : 'Fa';
    const [ux, uy] = upper(x);
    const [lx, ly] = lower(x);
    p.ink([[ux, Math.min(uy, r.top)], [ux, r.rail]], { pen: 'pencil', width: 2, seed: 6 + i });
    p.ink([[lx, r.rail], [lx, ly]], { pen: 'pencil', width: 2, dash: [6, 5], seed: 8 + i });
    p.ink([[lx, ly], [r.ruler, ly]], { pen: 'pencil', part, width: 2, dash: [6, 5], seed: 10 + i });
    dot(g, lx, ly, r.small ? 5 : 6.5, DEEP);
  }

  const [ya, yb] = [lower(a)[1], lower(b)[1]];
  const value = swept(pair, a, b);
  const big = r.small ? 26 : 46;
  // 尺
  for (const [i, y] of [ya, yb].entries()) p.ink([[r.ruler - TICK, y], [r.ruler + TICK, y]], { pen: 'red', width: 3, seed: 20 + i });
  if (Math.abs(yb - ya) > 3) p.ink([[r.ruler, ya], [r.ruler, yb]], { pen: 'red', width: r.small ? 3 : 4, seed: 22 });
  p.text(num(value), inv(p, [r.ruler + TICK + (r.small ? 9 : 12), (ya + yb) / 2]), { pen: 'red', size: r.small ? 22 : 38 });
  p.text(num(value), inv(p, [r.x0 + (r.small ? 74 : 122), r.small ? 20 : 40]), { pen: 'red', size: big * 0.86 });
  p.text('塗掉的', inv(p, [r.x0, r.small ? 20 : 42]), { pen: 'pencil', size: r.small ? 18 : 24 });
}

const inv = (p: Plot, at: Pt): Pt => p.inv(at);

function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  g.save();
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.restore();
}

/** 夾子：黃色的圓，上面寫 a、b、C */
export function drawClip(p: Plot, [x, y]: Pt, name: string, small: boolean): void {
  const { g } = p;
  const r = small ? 13 : 15;
  g.save();
  g.fillStyle = YELLOW;
  g.strokeStyle = PENS.ink.color;
  g.lineWidth = 2.4;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.stroke();
  g.restore();
  p.text(name, p.inv([x, y + 0.5]), { size: small ? 18 : 21, align: 'center', halo: false });
}
