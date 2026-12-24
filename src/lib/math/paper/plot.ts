/**
 * 一張有座標的紙：數學座標 → px，再用 pen.ts 的筆畫上去。純畫圖，不碰 DOM 事件，
 * 所以小圖、封面、離線輸出 PNG 都用它；可以拖的互動版是 paper.ts。
 *
 * 所有座標都是數學座標（y 向上）。每個畫法都可以給 part：
 * 同名的公式項亮起來時，這一筆底下會多一道螢光筆；反過來滑鼠碰到這一筆，公式也會亮。
 */
import { PENS, RULE, YELLOW, brush, marker, seedOf, shade, write } from './pen';
import type { PenName, Pt, StrokeOptions, WriteOptions } from './pen';

export type Range = readonly [number, number];

export interface View {
  x: Range;
  y: Range;
  /** true：x、y 各自撐滿（函數圖）。預設等比例，圓才是圓、直角才是直角 */
  free?: boolean;
}

export interface Pad {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

export type Grid = 'square' | 'dots' | 'plain';

export interface DrawOptions extends StrokeOptions {
  pen?: PenName;
  /** 和公式裡 \p{名字}{…}、文字裡 data-part="名字" 對應 */
  part?: string;
}

/** 塗色：筆名（'red' 就是紅筆的紅）或色碼（'#ffc61a'） */
export type Fill = PenName | (string & {});

export interface TextOptions extends WriteOptions {
  part?: string;
  /** 從座標再挪幾 px */
  dx?: number;
  dy?: number;
}

interface Hit {
  part: string;
  points: Pt[];
  area: boolean;
}

const NICE = [1, 2, 5];
/** 讓一格落在 min px 以上的漂亮間距：…0.5、1、2、5、10… */
export function niceStep(unit: number, min: number): number {
  for (let e = -9; e < 9; e++) for (const n of NICE) if (n * 10 ** e * unit >= min) return Number((n * 10 ** e).toPrecision(1));
  return 1;
}

/** -0、0.30000000000000004 這類東西不要出現在紙上 */
export function num(v: number, digits = 2): string {
  const s = (Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v).toFixed(digits);
  return (s.includes('.') ? s.replace(/\.?0+$/, '') : s).replace('-', '−');
}

/** 手寫字體大約多寬（px）：漢字一格，數字和英文字母 0.6，標點和空白 0.35 */
export const textWidth = (text: string, size: number): number =>
  [...text].reduce((sum, c) => sum + (c > '\u2e80' ? 1 : /[\dA-Za-z]/.test(c) ? 0.6 : 0.35), 0) * size;

export class Plot {
  /** 一個單位幾 px */
  ux = 1;
  uy = 1;
  /** 原點在哪裡（px） */
  ox = 0;
  oy = 0;
  w = 0;
  h = 0;
  /** 右邊被紙邊蓋住多寬（px），橫軸的名稱要讓開 */
  covered = 0;
  /** 左邊被紙邊蓋住多少 px（紙邊在左的課）；數字要靠左上角寫的時候從這裡開始 */
  coveredLeft = 0;
  /** 目前亮著的部分 */
  lit: string | null = null;
  hits: Hit[] = [];
  private count = 0;

  constructor(readonly g: CanvasRenderingContext2D) {}

  /** 把 view 放進 w×h（扣掉 pad）的正中間 */
  fit(w: number, h: number, view: View, pad: Pad = {}): this {
    const { top = 0, right = 0, bottom = 0, left = 0 } = pad;
    const iw = Math.max(w - left - right, 1);
    const ih = Math.max(h - top - bottom, 1);
    const [x0, x1] = view.x;
    const [y0, y1] = view.y;
    this.w = w;
    this.h = h;
    this.ux = iw / (x1 - x0);
    this.uy = ih / (y1 - y0);
    if (!view.free) this.ux = this.uy = Math.min(this.ux, this.uy);
    this.ox = left + iw / 2 - ((x0 + x1) / 2) * this.ux;
    this.oy = top + ih / 2 + ((y0 + y1) / 2) * this.uy;
    return this;
  }

  /** 每一幀開頭 */
  begin(): void {
    this.hits = [];
    this.count = 0;
  }

  /** 數學座標 → px */
  px([x, y]: Pt): Pt {
    return [this.ox + x * this.ux, this.oy - y * this.uy];
  }
  /** px → 數學座標 */
  inv([sx, sy]: Pt): Pt {
    return [(sx - this.ox) / this.ux, (this.oy - sy) / this.uy];
  }
  /** 紙上看得到的範圍（含 pad 的地方） */
  get box(): { x: Range; y: Range } {
    const [x0, y1] = this.inv([0, 0]);
    const [x1, y0] = this.inv([this.w, this.h]);
    return { x: [x0, x1], y: [y0, y1] };
  }

  /* ---------------------------------------------- 紙 */

  /** 印在紙上的格子。整張鋪滿，格線一定落在整數倍的座標上 */
  grid(kind: Grid = 'square', color: string = RULE, min = 26): void {
    if (kind === 'plain') return;
    const { g, box } = this;
    const sx = niceStep(this.ux, min);
    const sy = this.ux === this.uy ? sx : niceStep(this.uy, min);
    g.save();
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = 1;
    g.beginPath();
    const dots = kind === 'dots';
    for (let i = Math.ceil(box.x[0] / sx); i * sx <= box.x[1]; i++) {
      const [x] = this.px([i * sx, 0]);
      if (dots) {
        for (let j = Math.ceil(box.y[0] / sy); j * sy <= box.y[1]; j++) {
          const [, y] = this.px([0, j * sy]);
          g.moveTo(x + 1.5, y);
          g.arc(x, y, 1.5, 0, 7);
        }
      } else {
        g.moveTo(Math.round(x) + 0.5, 0);
        g.lineTo(Math.round(x) + 0.5, this.h);
      }
    }
    if (dots) g.fill();
    else {
      for (let j = Math.ceil(box.y[0] / sy); j * sy <= box.y[1]; j++) {
        const [, y] = this.px([0, j * sy]);
        g.moveTo(0, Math.round(y) + 0.5);
        g.lineTo(this.w, Math.round(y) + 0.5);
      }
      g.stroke();
    }
    g.restore();
  }

  /** 座標軸。numbers 是刻度的間距（數學單位），不給就不寫數字 */
  axes({ numbers = 0, x = '', y = '', pen = 'pencil' as PenName } = {}): void {
    const { box } = this;
    this.line([box.x[0], 0], [box.x[1], 0], { pen, seed: 901, width: 1.6 });
    this.line([0, box.y[0]], [0, box.y[1]], { pen, seed: 902, width: 1.6 });
    if (numbers) {
      const size = 15;
      for (let i = Math.ceil(box.x[0] / numbers); i * numbers <= box.x[1]; i++)
        if (i) this.text(num(i * numbers), [i * numbers, 0], { pen: 'pencil', size, dy: 14, align: 'center' });
      for (let i = Math.ceil(box.y[0] / numbers); i * numbers <= box.y[1]; i++)
        if (i) this.text(num(i * numbers), [0, i * numbers], { pen: 'pencil', size, dx: -8, align: 'right' });
    }
    if (x) this.text(x, [box.x[1], 0], { pen: 'pencil', size: 18, dx: -14 - this.covered, dy: -16, align: 'right' });
    if (y) this.text(y, [0, box.y[1]], { pen: 'pencil', size: 18, dx: 12, dy: 18 });
  }

  /* ---------------------------------------------- 筆 */

  line(a: Pt, b: Pt, o: DrawOptions = {}): void {
    this.ink([this.px(a), this.px(b)], o);
  }

  /** 箭頭。尖端準確落在 b */
  arrow(a: Pt, b: Pt, o: DrawOptions & { head?: number } = {}): void {
    const [p, q] = [this.px(a), this.px(b)];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const seed = this.seed(o);
    this.ink([p, q], { ...o, seed, taper: 0.15 });
    if (len < 3) return;
    const head = Math.min(o.head ?? 15, len * 0.6);
    const t = Math.atan2(q[1] - p[1], q[0] - p[0]);
    for (const side of [2.62, -2.62]) {
      const wing: Pt = [q[0] + Math.cos(t + side) * head, q[1] + Math.sin(t + side) * head];
      this.ink([wing, q], { ...o, seed: seed + 5, part: undefined, dash: undefined, taper: 0.1 });
    }
  }

  /** 函數，或一串點 */
  curve(f: ((x: number) => number) | readonly Pt[], o: DrawOptions & { from?: number; to?: number } = {}): void {
    if (typeof f !== 'function') return this.ink(f.map((p) => this.px(p)), o);
    const { box } = this;
    const from = Math.max(o.from ?? -Infinity, box.x[0]);
    const to = Math.min(o.to ?? Infinity, box.x[1]);
    const n = Math.max(Math.ceil(((to - from) * this.ux) / 4), 2);
    const seed = this.seed(o);
    let run: Pt[] = [];
    const flush = () => {
      if (run.length > 1) this.ink(run, { ...o, seed });
      run = [];
    };
    for (let i = 0; i <= n; i++) {
      const x = from + ((to - from) * i) / n;
      const p = this.px([x, f(x)]);
      // 沒有定義、衝出紙外、或在極點兩側跳來跳去：斷開，不要連成一條直線
      if (!Number.isFinite(p[1]) || p[1] < -this.h || p[1] > this.h * 2) flush();
      else run.push(p);
    }
    flush();
  }

  /** 圓或橢圓（半徑是數學單位） */
  circle(c: Pt, r: number | Pt, o: DrawOptions & { fill?: Fill; from?: number; to?: number } = {}): void {
    const [rx, ry] = typeof r === 'number' ? [r, r] : r;
    const { from = -1.9, to = from + 2 * Math.PI } = o;
    const n = Math.max(Math.ceil((Math.max(rx * this.ux, ry * this.uy) * Math.abs(to - from)) / 6), 12);
    const pts = Array.from({ length: n + 1 }, (_, i) => {
      const t = from + ((to - from) * i) / n;
      return this.px([c[0] + Math.cos(t) * rx, c[1] + Math.sin(t) * ry]);
    });
    if (o.fill) this.fillPx(pts, o.fill, o);
    this.ink(pts, o);
  }

  /** 多邊形：一邊一筆，角才會是角 */
  poly(points: readonly Pt[], o: DrawOptions & { fill?: Fill; close?: boolean; stroke?: boolean } = {}): void {
    const pts = points.map((p) => this.px(p));
    const seed = this.seed(o);
    if (o.fill) this.fillPx(pts, o.fill, { ...o, seed });
    if (o.stroke === false) return;
    const n = pts.length - (o.close === false ? 1 : 0);
    if (o.part) this.mark(o.part, o.close === false ? pts : [...pts, pts[0]], false);
    for (let i = 0; i < n; i++) this.ink([pts[i], pts[(i + 1) % pts.length]], { ...o, part: undefined, seed: seed + i, taper: 0.1 });
  }

  /** 曲線和 x 軸之間塗色鉛筆（負的也塗，自己決定顏色） */
  area(f: (x: number) => number, from: number, to: number, o: DrawOptions & { fill?: Fill } = {}): void {
    if (from === to) return;
    const n = Math.max(Math.ceil((Math.abs(to - from) * this.ux) / 5), 2);
    const top = Array.from({ length: n + 1 }, (_, i) => {
      const x = from + ((to - from) * i) / n;
      return this.px([x, f(x)]);
    });
    this.fillPx([this.px([from, 0]), ...top, this.px([to, 0])], o.fill ?? o.pen ?? 'ink', o);
  }

  dot(at: Pt, o: DrawOptions & { r?: number } = {}): void {
    const [x, y] = this.px(at);
    const { g } = this;
    const r = o.r ?? 5;
    if (o.part) this.mark(o.part, [[x - 1, y], [x + 1, y]], false, r * 2 + 14);
    const style = PENS[o.pen ?? 'ink'];
    g.save();
    g.globalAlpha *= o.alpha ?? 1;
    g.fillStyle = o.color ?? style.color;
    const seed = this.seed(o);
    g.beginPath();
    for (let i = 0; i <= 14; i++) {
      const t = (i / 14) * 2 * Math.PI;
      const q = r * (1 + 0.045 * Math.sin(t * 2 + seed) + 0.03 * Math.sin(t * 3 + seed * 2));
      g.lineTo(x + Math.cos(t) * q, y + Math.sin(t) * q);
    }
    g.fill();
    g.restore();
  }

  text(str: string, at: Pt, o: TextOptions = {}): void {
    const [x, y] = this.px(at);
    const [tx, ty] = [x + (o.dx ?? 0), y + (o.dy ?? 0)];
    if (o.part) {
      const size = o.size ?? 22;
      const w = textWidth(str, size);
      const x0 = o.align === 'center' ? tx - w / 2 : o.align === 'right' ? tx - w : tx;
      this.mark(o.part, [[x0, ty], [x0 + w, ty]], false, size * 1.1);
    }
    write(this.g, str, tx, ty, o);
  }

  /** 角：arm 指向 a、b 的方向。剛好直角就畫直角記號，否則畫弧 */
  angle(at: Pt, a: Pt, b: Pt, o: DrawOptions & { r?: number; tolerance?: number } = {}): void {
    const r = o.r ?? 18;
    const c = this.px(at);
    const dir = (p: Pt) => {
      const q = this.px(p);
      return Math.atan2(q[1] - c[1], q[0] - c[0]);
    };
    const t0 = dir(a);
    let turn = dir(b) - t0;
    turn = ((turn + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    const at2 = (t: number, d: number): Pt => [c[0] + Math.cos(t) * d, c[1] + Math.sin(t) * d];
    if (Math.abs(Math.abs(turn) - Math.PI / 2) < (o.tolerance ?? 0.008)) {
      const corner = at2(t0 + turn / 2, r * Math.SQRT2 * 0.8);
      this.ink([at2(t0, r * 0.8), corner], { ...o, taper: 0 });
      this.ink([corner, at2(t0 + turn, r * 0.8)], { ...o, taper: 0 });
    } else {
      const n = 10;
      this.ink(Array.from({ length: n + 1 }, (_, i) => at2(t0 + (turn * i) / n, r)), { ...o, taper: 0.2 });
    }
  }

  /* ---------------------------------------------- 直接用 px 畫（不換算） */

  ink(points: readonly Pt[], o: DrawOptions = {}): void {
    if (o.part) this.mark(o.part, points, false);
    brush(this.g, points, o.pen ?? 'ink', { ...o, seed: this.seed(o) });
  }

  fillPx(points: readonly Pt[], fill: Fill, o: DrawOptions = {}): void {
    const color = fill in PENS ? PENS[fill as PenName].color : fill;
    if (o.part) {
      this.hits.push({ part: o.part, points: [...points], area: true });
      if (this.lit === o.part) {
        const { g } = this;
        g.save();
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = YELLOW;
        g.beginPath();
        points.forEach((p) => g.lineTo(...p));
        g.fill();
        g.restore();
      }
    }
    shade(this.g, points, color, { seed: (o.seed ?? 1) % 1000, alpha: 0.5 * (o.alpha ?? 1), base: 0.12 * (o.alpha ?? 1) });
  }

  /** 這個 px 位置碰到哪個 part。線優先於面，近的優先 */
  hit([x, y]: Pt, reach = 13): string | null {
    let best: string | null = null;
    let near = reach;
    for (const h of this.hits) {
      if (h.area) continue;
      for (let i = 1; i < h.points.length; i++) {
        const d = distance([x, y], h.points[i - 1], h.points[i]);
        if (d < near) [near, best] = [d, h.part];
      }
    }
    return best ?? this.hits.findLast((h) => h.area && inside([x, y], h.points))?.part ?? null;
  }

  private mark(part: string, points: readonly Pt[], area: boolean, width?: number): void {
    this.hits.push({ part, points: [...points], area });
    if (this.lit === part) marker(this.g, points, width);
  }

  private seed(o: DrawOptions): number {
    return o.seed ?? (o.part ? seedOf(o.part) % 9973 : ++this.count * 13);
  }
}

function distance([x, y]: Pt, [ax, ay]: Pt, [bx, by]: Pt): number {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0), 1);
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}

function inside([x, y]: Pt, polygon: readonly Pt[]): boolean {
  let odd = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
}
