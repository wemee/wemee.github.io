/** 色鉛筆的共用畫法：圓滑線、橢圓、描邊與塗色。小吃（foodArt.ts）和第二幕（sameDraw.ts）都用它 */
import { PAPER, brush, shade, type Pt } from '../paper/pen';

type G = CanvasRenderingContext2D;

/** 色鉛筆。黃色在數學區只代表「可以抓」，所以芒果用橘的 */
export const C = { ink: '#1f3a6e', red: '#d93a26', green: '#2b8a57', brown: '#9a5b2e', orange: '#ea8a2c', grey: '#6b7280', purple: '#8a5aa6', blue: '#5b86c4' };

export const TAU = Math.PI * 2;

/** 通過每一點的圓滑線 */
export function flow(points: Pt[], closed = false): Pt[] {
  const n = points.length;
  const at = (i: number) => (closed ? points[(i + n) % n] : points[Math.min(Math.max(i, 0), n - 1)]);
  const out: Pt[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < 8; k++) {
      const t = k / 8;
      const f = (j: 0 | 1) =>
        0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(closed ? out[0] : points[n - 1]);
  return out;
}

export function oval(cx: number, cy: number, rx: number, ry = rx, from = -1.9, to = from + TAU, turn = 0): Pt[] {
  const n = Math.max(Math.ceil((Math.max(rx, ry) * Math.abs(to - from)) / 6), 10);
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = from + ((to - from) * i) / n;
    const [x, y] = [Math.cos(t) * rx, Math.sin(t) * ry];
    return [cx + x * c - y * s, cy + x * s + y * c] as Pt;
  });
}

export class Crayon {
  private n = 0;
  constructor(private g: G, private seed: number, private weight: number) {}

  line(points: Pt[], width = 5, color = C.ink): void {
    brush(this.g, points, 'ink', { color, width: width * this.weight, wobble: 1.6, taper: 0.45, seed: this.seed + ++this.n * 7 });
  }
  /** 先墊紙色再塗，蓋得住後面的東西 */
  fill(points: Pt[], color: string, alpha = 0.75, base = 0.34, angle = -0.9): void {
    this.blank(points);
    shade(this.g, points, color, { angle, gap: 11, width: 9, alpha, base, seed: this.seed + ++this.n });
  }
  blank(points: Pt[]): void {
    const { g } = this;
    g.fillStyle = PAPER;
    g.beginPath();
    points.forEach((p) => g.lineTo(...p));
    g.fill();
  }
  shape(points: Pt[], color: string, o: { alpha?: number; base?: number; width?: number; angle?: number } = {}): void {
    this.fill(points, color, o.alpha, o.base, o.angle);
    this.line([...points, points[0]], o.width);
  }
  dot(x: number, y: number, r: number, color = C.ink): void {
    this.g.fillStyle = color;
    this.g.beginPath();
    this.g.arc(x, y, r, 0, TAU);
    this.g.fill();
  }
  steam(x: number, y: number, h = 34, color = C.grey): void {
    this.line(flow([[x, y], [x - 7, y - h * 0.33], [x + 6, y - h * 0.66], [x - 2, y - h]]), 4, color);
  }
}
