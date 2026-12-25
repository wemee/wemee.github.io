/**
 * 一筆從畫完到長好的過程，不碰 DOM。單位是「格」。
 *
 *   描 → 拉直 → 接兩截（需要才接）→ 圍成一圈（要才圍）→ 整條縮小、一份一份貼上去 → 一代一代換 → 長好
 *
 * 貼的那一段最要緊：看到「整條線」縮小、轉個方向、貼到自己的某一段上，才知道後面在長什麼。
 */
import { ease } from '@/lib/kit';
import type { Pt } from '../paper/pen';
import { boxOf, dimension, dist, generations, grow, mix, ratios, type Box } from './rule';
import type { Stroke } from './stroke';

type Phase = 'draw' | 'tidy' | 'tails' | 'ring' | 'look' | 'copy' | 'grow';

/** 一格幾 px、最多畫幾段 */
export interface Detail {
  tiny: number;
  cap: number;
}

/** 一份縮小版飛過去要多久、下一份晚多久出發（秒） */
const FLY = 0.8;
const GAP = 0.3;
/** 每一代換多久，越後面越看不清楚，越快 */
const PACE = [0.85, 0.7, 0.55, 0.42, 0.32, 0.24, 0.18, 0.14, 0.12];
const TURN = (2 * Math.PI) / 3;

/** 每一點都轉過去 */
export function turned(line: ArrayLike<number>, turn: (p: Pt) => Pt): Float64Array {
  const out = new Float64Array(line.length);
  for (let i = 0; i < line.length; i += 2) [out[i], out[i + 1]] = turn([line[i], line[i + 1]]);
  return out;
}

/** 三角形要放在底線的哪一側，凸的那面才會朝外 */
function sideOf(rule: readonly Pt[]): 1 | -1 {
  let area = 0;
  rule.forEach(([x, y], i) => {
    const [nx, ny] = rule[(i + 1) % rule.length];
    area += x * ny - nx * y;
  });
  return area > 1e-6 ? -1 : 1;
}

export class Show {
  /** 規則，已經擺在紙上的位置 */
  rule: Pt[];
  readonly tails: boolean;
  readonly kind: Stroke['kind'];
  /** 手畫的線，和拉直以後要到的地方（擺好的位置） */
  line: Pt[];
  goal: Pt[] = [];
  /** 三條展開到哪：0 疊在一起，1 接成一圈 */
  fan = 0;
  ring: boolean;
  /** 圍起來的那一刻決定，之後不管怎麼拖都不換邊，不然拖過中線整圈會翻過去 */
  private side: 1 | -1;
  phase: Phase | 'done' = 'done';
  /** 這一段走到哪，0～1 */
  k = 1;
  /** 整條換過幾次了（正在換的那次也算） */
  times = 1;
  /** 每一代畫得出幾段 */
  counts: number[] = [1];
  private readonly stroke: Stroke;
  private queue: { phase: Phase; time: number; times?: number }[] = [];
  private t = 0;
  private made: { key: string; line: Float64Array } | null = null;
  private version = 0;

  constructor(stroke: Stroke, o: { ring: boolean; rooms: readonly Box[]; detail: Detail; draw?: boolean }) {
    this.stroke = stroke;
    this.kind = stroke.kind;
    this.tails = stroke.tails;
    this.rule = stroke.rule;
    this.line = stroke.line;
    this.ring = o.ring;
    this.side = sideOf(stroke.rule);
    this.fan = o.ring ? 1 : 0;
    this.cap = o.detail.cap;
    this.rule = this.fit(o.rooms);
    this.count(o.detail);
    this.aim();
    // 示範的那一筆是在原地描的；你畫的還在你畫的地方，拉直的時候才順便挪到中間
    if (o.draw) this.line = this.moved(stroke.line);
    if (o.ring) this.fan = 0;

    const push = (phase: Phase, time: number, times?: number) => this.queue.push({ phase, time, times });
    if (o.draw) push('draw', 0.9);
    push('tidy', o.draw ? 0.35 : 0.75);
    if (this.tails) push('tails', 0.7);
    if (o.ring) push('ring', 0.8);
    // 直線換成直線，沒有東西可以看
    if (stroke.kind !== 'straight') {
      push('look', 0.3);
      push('copy', FLY + this.gap * (this.pieces - 1) + 0.15);
      for (let n = 3; n < this.counts.length; n++) push('grow', PACE[n - 3] ?? 0.1, n);
    }
    this.next();
  }

  get pieces(): number {
    return this.rule.length - 1;
  }
  get gap(): number {
    return Math.min(GAP, 1.6 / this.pieces);
  }
  get ratios(): number[] {
    return ratios(this.rule);
  }
  get dimension(): number {
    return dimension(this.ratios);
  }
  /** 現在畫了幾段 */
  get segments(): number {
    return (this.counts[Math.min(this.times, this.counts.length - 1)] ?? 1) * (this.ring ? 3 : 1);
  }

  /* ------------------------------------------------ 時間 */

  step(dt: number): void {
    if (this.phase === 'done') return;
    this.t += dt;
    const { time } = this.queue[0];
    this.k = Math.min(this.t / time, 1);
    if (this.phase === 'ring') this.fan = ease.inOutCubic(this.k);
    if (this.t < time) return;
    this.t -= time;
    this.queue.shift();
    this.next();
  }
  private next(): void {
    const now = this.queue[0];
    this.k = now ? 0 : 1;
    this.phase = now?.phase ?? 'done';
    this.times = now ? (now.times ?? (now.phase === 'copy' ? 2 : 1)) : this.kind === 'straight' ? 1 : this.counts.length - 1;
  }
  finish(): void {
    while (this.phase !== 'done') this.step(1);
  }

  /* ------------------------------------------------ 線 */

  /** 規則改了（拖轉折、換位置） */
  bend(rule: Pt[]): void {
    this.rule = rule;
    this.version++;
  }
  /** 畫得多細：拖的時候粗一點，放手再補 */
  count(detail: Detail): void {
    this.counts = generations(this.rule, detail.tiny, detail.cap);
    this.tiny = detail.tiny;
    if (this.phase === 'done') this.times = this.counts.length - 1;
  }
  private tiny = 0;
  private cap: number;

  /** 現在這一代的整條線（只有一條，圍成一圈的另外兩條用 sides() 轉） */
  main(): Float64Array {
    const moving = this.phase === 'grow' ? this.k : 1;
    const key = `${this.version} ${this.times} ${moving} ${this.tiny}`;
    if (this.made?.key !== key) {
      // 從頭掃到尾，不是一起動，眼睛才跟得上
      const bend = moving < 1 ? (u: number) => ease.inOutCubic(Math.min(Math.max(moving * 1.55 - u * 0.55, 0), 1)) : undefined;
      this.made = { key, line: grow(this.rule, { times: this.times, tiny: this.tiny, bend }) };
    }
    return this.made.line;
  }

  /** 第 i 份：整張圖的縮小版，貼在第 i 段上 */
  part(i: number): Float64Array {
    return grow(this.rule, { times: Math.max(this.times - 1, 0), tiny: this.tiny, from: [this.rule[i], this.rule[i + 1]] });
  }

  /** 圍成一圈的三條各自怎麼轉。沒有圍就只有一條 */
  sides(fan = this.fan): ((p: Pt) => Pt)[] {
    if (!fan) return [(p) => p];
    const [a, b] = [this.rule[0], this.rule[this.pieces]];
    const s = this.side;
    const h = s / (2 * Math.sqrt(3));
    const [cx, cy] = [(a[0] + b[0]) / 2 + (b[1] - a[1]) * h, (a[1] + b[1]) / 2 - (b[0] - a[0]) * h];
    return [0, 1, 2].map((i) => {
      const [co, si] = [Math.cos(-s * TURN * i * fan), Math.sin(-s * TURN * i * fan)];
      return ([x, y]: Pt): Pt => [cx + (x - cx) * co - (y - cy) * si, cy + (x - cx) * si + (y - cy) * co];
    });
  }

  /** 整條線縮小、轉向，貼到第 i 段上。t 是路上走到哪：0 還是整條，1 貼好了 */
  copy(i: number, t: number): Pt[] {
    const [a, b] = [this.rule[0], this.rule[this.pieces]];
    const [p, q] = [this.rule[i], this.rule[i + 1]];
    const turn = Math.atan2(q[1] - p[1], q[0] - p[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
    const angle = Math.atan2(Math.sin(turn), Math.cos(turn)) * t;
    const size = (dist(p, q) / dist(a, b)) ** t;
    const [co, si] = [Math.cos(angle) * size, Math.sin(angle) * size];
    const [ox, oy] = mix(a, p, t);
    return this.rule.map(([x, y]): Pt => [ox + (x - a[0]) * co - (y - a[1]) * si, oy + (x - a[0]) * si + (y - a[1]) * co]);
  }
  /** 第 i 份飛到哪了：0 還沒出發，1 貼好了 */
  flight(i: number): number {
    if (this.phase !== 'copy') return this.times > 1 ? 1 : 0;
    return ease.inOutCubic(Math.min(Math.max((this.t - i * this.gap) / FLY, 0), 1));
  }

  /* ------------------------------------------------ 擺在哪 */

  /** 現在畫出來的佔多大 */
  extent(): Box {
    const line = this.main();
    return boxOf(...this.sides().map((turn) => turned(line, turn)));
  }
  /** 長好以後會佔多大。要換到和真的畫的時候一樣多次：每一段都長的，多換一次就再往外跑一截 */
  private full(): Box {
    const tiny = dist(this.rule[0], this.rule[this.pieces]) / 400;
    const line = grow(this.rule, { times: Math.max(generations(this.rule, tiny, this.cap).length - 1, 1), tiny });
    return boxOf(...this.sides(this.ring ? 1 : 0).map((turn) => turned(line, turn)));
  }

  /** 放到最大、不出界的規則。rooms 是紙上可以用的幾塊空地，挑放得最大的那一塊 */
  fit(rooms: readonly Box[]): Pt[] {
    const base = dist(this.rule[0], this.rule[this.pieces]);
    const { x, y } = this.full();
    const [w, h] = [Math.max(x[1] - x[0], base * 0.02), Math.max(y[1] - y[0], base * 0.02)];
    const size = (r: Box) => Math.min((r.x[1] - r.x[0]) / w, (r.y[1] - r.y[0]) / h);
    const room = rooms.reduce((best, r) => (size(r) > size(best) * 1.04 ? r : best));
    const k = size(room);
    const mid = (r: readonly [number, number]) => (r[0] + r[1]) / 2;
    return this.rule.map(([px, py]): Pt => [mid(room.x) + (px - mid(x)) * k, mid(room.y) + (py - mid(y)) * k]);
  }

  /** 圍成一圈（或收回一條）之後要擺在哪。怎麼走過去是外面的事 */
  circle(on: boolean, rooms: readonly Box[]): Pt[] {
    if (on && !this.fan) this.side = sideOf(this.rule);
    this.ring = on;
    return this.fit(rooms);
  }

  /** 紙的大小變了：直接重新擺好，不演 */
  place(rooms: readonly Box[]): void {
    this.bend(this.fit(rooms));
    this.aim();
    if (this.phase === 'draw') this.line = this.moved(this.stroke.line);
  }

  /** 手畫的線拉直以後要去的地方，跟著規則走 */
  private aim(): void {
    this.goal = this.moved(this.stroke.goal);
  }
  /** 原來座標裡的一串點，跟著規則一起平移、放大（不會轉） */
  private moved(points: readonly Pt[]): Pt[] {
    const from = this.stroke.rule;
    const [a, b] = [this.rule[0], this.rule[this.pieces]];
    const [p, q] = [from[0], from[from.length - 1]];
    const k = dist(a, b) / dist(p, q);
    return points.map(([x, y]): Pt => [a[0] + (x - p[0]) * k, a[1] + (y - p[1]) * k]);
  }
}
