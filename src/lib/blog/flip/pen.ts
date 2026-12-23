/**
 * 塗鴉用的筆。線條故意抖：同一條線每兩格換一次抖法，翻起來才像一頁一頁重畫的。
 * 抖法由格數決定，不用 Math.random——往回翻要看到一模一樣的那一張。
 * 座標固定 160×100。
 */
export type Pt = [number, number];
export interface Stroke {
  /** 粗細 */
  w?: number;
  /** 顏色，預設墨 */
  c?: string;
  /** 填色。true 是填紙色，用來擋住後面的線 */
  fill?: string | true;
  close?: boolean;
  /** 抖多少，預設 0.5 */
  j?: number;
}
export interface Pose {
  /** 面向：1 右、-1 左 */
  d?: 1 | -1;
  /** 身高，預設 28 */
  h?: number;
  /** 角度都從「垂直往下」算，正的是往前 */
  lean?: number;
  legs?: [number, number];
  /** 膝蓋往後彎多少 */
  knees?: [number, number];
  arms?: [number, number];
  elbows?: [number, number];
  /** 整個人離地多少 */
  up?: number;
  robot?: boolean;
  w?: number;
}

export const W = 160;
export const H = 100;
export const TAU = Math.PI * 2;
export const clamp = (v: number, a = 0, b = 1) => Math.min(Math.max(v, a), b);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** 第 a 格到第 b 格之間，從 0 平滑走到 1 */
export const ramp = (i: number, a: number, b: number) => {
  const t = clamp((i - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const between = (i: number, a: number, b: number) => i >= a && i < b;
/** 固定種子的亂數，模擬用 */
export const dice = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

export class Pen {
  private seed = 1;
  constructor(readonly g: CanvasRenderingContext2D, readonly ink: string, readonly red: string, readonly paper: string) {}

  /** 開始畫新的一格 */
  begin(frame: number): void {
    this.seed = (Math.floor(frame / 2) * 2654435761 + 12345) >>> 0;
    this.g.lineCap = 'round';
    this.g.lineJoin = 'round';
  }
  private jit(amp: number): number {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return (this.seed / 4294967296 - 0.5) * 2 * amp;
  }
  private finish({ w = 1.25, c = this.ink, fill }: Stroke): void {
    if (fill) {
      this.g.fillStyle = fill === true ? this.paper : fill;
      this.g.fill();
    }
    if (w > 0) {
      this.g.strokeStyle = c;
      this.g.lineWidth = w;
      this.g.stroke();
    }
  }

  /** 折線：每一段都微微彎，轉角保持尖的 */
  path(pts: Pt[], s: Stroke = {}): void {
    if (pts.length < 2) return;
    const j = s.j ?? 0.5;
    const g = this.g;
    const p = pts.map(([x, y]): Pt => [x + this.jit(j * 0.6), y + this.jit(j * 0.6)]);
    if (s.close) p.push(p[0]!);
    g.beginPath();
    g.moveTo(p[0]![0], p[0]![1]);
    for (let k = 1; k < p.length; k++) {
      const [x0, y0] = p[k - 1]!;
      const [x1, y1] = p[k]!;
      const bend = Math.min(j, Math.hypot(x1 - x0, y1 - y0) * 0.06);
      g.quadraticCurveTo((x0 + x1) / 2 + this.jit(bend), (y0 + y1) / 2 + this.jit(bend), x1, y1);
    }
    if (s.close) g.closePath();
    this.finish(s);
  }
  line(x1: number, y1: number, x2: number, y2: number, s: Stroke = {}): void {
    this.path([[x1, y1], [x2, y2]], s);
  }
  /** 平滑曲線，穿過每個中點 */
  curve(pts: Pt[], s: Stroke = {}): void {
    const j = s.j ?? 0.4;
    const p = pts.map(([x, y]): Pt => [x + this.jit(j), y + this.jit(j)]);
    const g = this.g;
    g.beginPath();
    g.moveTo(p[0]![0], p[0]![1]);
    for (let k = 1; k < p.length - 1; k++) {
      const [x, y] = p[k]!;
      const [nx, ny] = p[k + 1]!;
      const last = k === p.length - 2;
      g.quadraticCurveTo(x, y, last ? nx : (x + nx) / 2, last ? ny : (y + ny) / 2);
    }
    this.finish(s);
  }
  rect(x: number, y: number, w: number, h: number, s: Stroke = {}): void {
    this.path([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], { ...s, close: true });
  }
  /** 手畫的圈：不太圓，起點和終點沒對齊 */
  circle(x: number, y: number, r: number, s: Stroke = {}): void {
    this.oval(x, y, r, r, s);
  }
  oval(x: number, y: number, rx: number, ry: number, s: Stroke = {}): void {
    const g = this.g;
    const a0 = this.jit(1);
    const wob = Math.min(0.5, rx * 0.07) * ((s.j ?? 0.5) / 0.5);
    const at = (k: number): Pt => {
      const a = a0 + (k / 9) * TAU;
      return [x + Math.cos(a) * (rx + this.jit(wob)), y + Math.sin(a) * (ry + this.jit(wob))];
    };
    const p = Array.from({ length: 9 }, (_, k) => at(k));
    g.beginPath();
    const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const start = mid(p[8]!, p[0]!);
    g.moveTo(start[0], start[1]);
    for (let k = 0; k < 9; k++) {
      const [mx, my] = mid(p[k]!, p[(k + 1) % 9]!);
      g.quadraticCurveTo(p[k]![0], p[k]![1], mx, my);
    }
    g.closePath();
    this.finish(s);
  }
  dot(x: number, y: number, r = 1, c = this.ink): void {
    this.g.beginPath();
    this.g.arc(x + this.jit(0.15), y + this.jit(0.15), r, 0, TAU);
    this.g.fillStyle = c;
    this.g.fill();
  }
  /** 斜線陰影 */
  hatch(x: number, y: number, w: number, h: number, gap = 3, s: Stroke = {}): void {
    for (let d = gap; d < w + h; d += gap) {
      const x1 = Math.min(d, w), y1 = Math.max(0, d - w), x2 = Math.max(0, d - h), y2 = Math.min(d, h);
      this.line(x + x1, y + y1, x + x2, y + y2, { w: 0.7, j: 0.25, ...s });
    }
  }
  /** 放射狀的短線：撞到、亮起來 */
  burst(x: number, y: number, r1: number, r2: number, n = 8, s: Stroke = {}): void {
    const a0 = this.jit(0.25);
    for (let k = 0; k < n; k++) {
      const a = a0 + (k / n) * TAU;
      this.line(x + Math.cos(a) * r1, y + Math.sin(a) * r1, x + Math.cos(a) * r2, y + Math.sin(a) * r2, s);
    }
  }
  arc(x: number, y: number, r: number, a: number, b: number, s: Stroke = {}): void {
    const n = Math.max(3, Math.ceil(Math.abs(b - a) * 3));
    this.curve(Array.from({ length: n + 1 }, (_, k): Pt => {
      const t = mix(a, b, k / n);
      return [x + Math.cos(t) * r, y + Math.sin(t) * r];
    }), { j: 0.25, ...s });
  }

  /** 火柴人（或機器人）。x、y 是腳站的地方；回傳兩隻手與頭的位置，好讓他拿東西 */
  man(x: number, y: number, o: Pose = {}): { hands: [Pt, Pt]; head: Pt; hip: Pt } {
    const { d = 1, h = 28, lean = 0, legs = [0.16, -0.16], knees = [0, 0], arms = [0.25, -0.25], elbows = [0.15, 0.15], up = 0, robot = false, w = 1.35 } = o;
    const seg = h * 0.235;
    const end = (px: number, py: number, a: number, l: number): Pt => [px + Math.sin(a) * l * d, py + Math.cos(a) * l];
    // 髖的高度取決於伸得最直的那條腿，腳才會踩在地上
    const reach = Math.max(...[0, 1].map((k) => Math.cos(legs[k]!) * seg + Math.cos(legs[k]! - knees[k]!) * seg));
    const hip: Pt = [x, y - up - reach];
    const s: Stroke = { w, j: 0.3 };
    for (const k of [1, 0]) {
      const knee = end(...hip, legs[k]!, seg);
      const foot = end(...knee, legs[k]! - knees[k]!, seg);
      this.path([hip, knee, foot, [foot[0] + 1.8 * d * (h / 28), foot[1]]], s);
    }
    const neck: Pt = [hip[0] + Math.sin(lean) * h * 0.3 * d, hip[1] - Math.cos(lean) * h * 0.3];
    const shoulder: Pt = [mix(hip[0], neck[0], 0.86), mix(hip[1], neck[1], 0.86)];
    if (robot) this.path([[hip[0] - h * 0.1, hip[1]], [hip[0] + h * 0.1, hip[1]], [neck[0] + h * 0.12, neck[1]], [neck[0] - h * 0.12, neck[1]]], { ...s, close: true, fill: true });
    else this.line(...hip, ...neck, s);
    const hands = [0, 1].map((k) => {
      const elbow = end(...shoulder, arms[k]!, h * 0.17);
      const hand = end(...elbow, arms[k]! + elbows[k]!, h * 0.17);
      this.path([shoulder, elbow, hand], s);
      return hand;
    }) as [Pt, Pt];
    const r = h * 0.115;
    const head: Pt = [neck[0] + Math.sin(lean) * r * d, neck[1] - r];
    if (robot) {
      this.rect(head[0] - r * 1.15, head[1] - r, r * 2.3, r * 1.9, { ...s, fill: true });
      this.line(head[0], head[1] - r, head[0], head[1] - r * 1.9, { ...s, w: w * 0.7 });
      this.dot(head[0], head[1] - r * 2.1, h * 0.035, this.red);
      this.dot(head[0] + r * 0.05 * d - r * 0.4, head[1], h * 0.022);
      this.dot(head[0] + r * 0.05 * d + r * 0.45, head[1], h * 0.022);
    } else this.circle(...head, r, { ...s, fill: true });
    return { hands, head, hip };
  }
}

/** 走路的姿勢，phase 每 1 是一步一循環 */
export function walk(phase: number, pose: Pose = {}): Pose {
  const a = phase * TAU;
  const s = Math.sin(a);
  return {
    lean: 0.08,
    legs: [s * 0.5, -s * 0.5],
    knees: [Math.max(0, Math.cos(a)) * 0.9, Math.max(0, -Math.cos(a)) * 0.9],
    arms: [-s * 0.55, s * 0.55],
    elbows: [0.35, 0.35],
    ...pose,
  };
}
