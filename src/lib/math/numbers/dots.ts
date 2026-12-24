/**
 * 一個數的長相：n 個點，依質因數一圈一圈排。
 * 小的質數在外面：60 是三堆、每堆排成四方、每方五個。質數分不了堆，所以永遠是一整圈。
 * 兩個 2 併成一個 4，排成正方形比兩兩一對好認。
 * 這個檔只有排法與畫法，沒有 DOM。
 */
import { PENS, brush, grain, type Pt } from '../paper/pen';
import { PENCILS, RED } from './floor';

export interface Dots {
  points: Pt[];
  /** 一個點的半徑 */
  r: number;
  /** 整個圖案（含點的大小）的寬和高的一半，中心在原點 */
  half: Pt;
  /** 每一層分成幾堆，從最外面數進來 */
  rings: number[];
}

const min = (v: readonly number[]) => v.reduce((a, b) => Math.min(a, b), Infinity);

/** 堆和堆之間留一點縫，越裡面越緊 */
const ROOM = 1.12;

export function arrange(rings: readonly number[]): Dots {
  let points: Pt[] = [[0, 0]];
  let radius = 1;
  // 從最裡面往外包
  for (const k of [...rings].reverse()) {
    const far = (radius * ROOM) / Math.sin(Math.PI / k);
    const next: Pt[] = [];
    for (let i = 0; i < k; i++) {
      // 第一堆在正上方，2 堆左右並排，4 堆排成正方形
      const t = Math.PI / 2 - (2 * Math.PI * i) / k + (k === 2 ? Math.PI / 2 : k === 4 ? Math.PI / 4 : 0);
      // 每一堆都轉到面向外面，四方和兩兩一對的不轉
      const turn = k === 2 || k === 4 ? 0 : t - Math.PI / 2;
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      for (const [x, y] of points) next.push([Math.cos(t) * far + x * c - y * s, Math.sin(t) * far + x * s + y * c]);
    }
    points = next;
    radius += far;
  }
  // 三角形、五邊形的重心不在正中間，擺正才不會歪一邊
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
  const [x0, x1, y0, y1] = [min(xs), -min(xs.map((v) => -v)), min(ys), -min(ys.map((v) => -v))];
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
  return { points: points.map(([x, y]) => [x - cx, y - cy]), r: 0.86, half: [(x1 - x0) / 2 + 1, (y1 - y0) / 2 + 1], rings: [...rings] };
}

/** 點再多就只是一團霧了 */
const MOST = 2200;
/** 一圈超過這麼多點就連成一條線，直接畫圓 */
const MOST_RING = 300;

export interface Look {
  rings: number[];
  /** 一個點代表多少。1 就是真的一點一個 */
  each: bigint;
  /** 每一顆「點」其實是一個有這麼多點的圓：質數太大，點連成線了 */
  ring: bigint | null;
  /** 連第一層都是大質數（例如 2^67 − 1）：一個圓，圓上隨便一點放大又是一個圓 */
  nest: bigint[];
}

/** 決定畫到第幾層。數字很大的時候，裡面幾層收成一個點 */
export function lookOf(factors: readonly { prime: bigint; power: number }[], rest = 1n): Look {
  const twos = factors.find((f) => f.prime === 2n)?.power ?? 0;
  const layers: bigint[] = [
    ...factors.filter((f) => f.prime !== 2n).flatMap((f) => Array<bigint>(f.power).fill(f.prime)),
    ...Array<bigint>(twos % 2).fill(2n),
    ...Array<bigint>(twos >> 1).fill(4n),
  ].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const rings: number[] = [];
  let count = 1;
  while (layers.length && layers[0] <= MOST_RING && count * Number(layers[0]) <= MOST) {
    count *= Number(layers[0]);
    rings.push(Number(layers.shift()));
  }
  const each = layers.reduce((a, b) => a * b, rest);
  if (!rings.length && rest === 1n && layers.length > 1) return { rings, each, ring: null, nest: layers };
  return { rings, each, nest: [], ring: rest === 1n && layers.length === 1 && layers[0] > MOST_RING ? layers[0] : null };
}

/* ------------------------------------------------ 會動的點 */

/** 一群點：換了排法就各自走過去，不是整張換掉 */
export class Swarm {
  x = new Float32Array(0);
  y = new Float32Array(0);
  /** 點的半徑 px */
  r = 0;
  /** 每個點屬於最外面的第幾堆 */
  group = new Uint8Array(0);
  private to: Dots | null = null;
  private box = { x: 0, y: 0, w: 1, h: 1 };
  private ringed = false;

  /** 目標：把 dots 放進 box（px）裡 */
  aim(dots: Dots, box: { x: number; y: number; w: number; h: number }, ringed = false): void {
    const n = dots.points.length;
    const before = this.x.length;
    if (n !== before) {
      const [x, y] = [new Float32Array(n), new Float32Array(n)];
      // 變多：從原來的點分裂出來；變少：多的直接不見
      for (let i = 0; i < n; i++) {
        const from = before ? (i < before ? i : Math.floor((i * before) / n)) : -1;
        x[i] = from < 0 ? box.x + box.w / 2 : this.x[from];
        y[i] = from < 0 ? box.y + box.h / 2 : this.y[from];
      }
      [this.x, this.y] = [x, y];
      this.group = new Uint8Array(n);
    }
    const outer = dots.rings.length > 1 ? dots.rings[0] : 1;
    for (let i = 0; i < n; i++) this.group[i] = Math.floor((i * outer) / n);
    [this.to, this.box, this.ringed] = [dots, box, ringed];
  }

  private get scale(): number {
    const { to, box } = this;
    // 只有幾個點的時候不要大到像氣球
    return to ? Math.min(box.w / 2 / to.half[0], box.h / 2 / to.half[1], this.ringed ? Infinity : 46) : 1;
  }

  /** 走一步，k 是這一步走掉剩下路程的幾成。都到了就回 false */
  step(k: number): boolean {
    const { to, box, x, y } = this;
    if (!to) return false;
    const s = this.scale;
    const [cx, cy] = [box.x + box.w / 2, box.y + box.h / 2];
    let far = 0;
    to.points.forEach(([px, py], i) => {
      const [dx, dy] = [cx + px * s - x[i], cy - py * s - y[i]];
      x[i] += dx * k;
      y[i] += dy * k;
      far = Math.max(far, Math.abs(dx), Math.abs(dy));
    });
    const dr = to.r * s - this.r;
    this.r += dr * k;
    if (far * (1 - k) > 0.15 || Math.abs(dr) > 0.05) return true;
    return false;
  }

  draw(g: CanvasRenderingContext2D, prime: boolean, dpr = 2): void {
    const { x, y, r, group } = this;
    const color = (k: number) => (prime ? RED : PENCILS[k % PENCILS.length]);
    if (this.ringed) {
      for (let i = 0; i < x.length; i++) {
        const n = Math.max(Math.ceil((r * 6.3) / 6), 16);
        brush(g, Array.from({ length: n + 1 }, (_, j) => [x[i] + Math.cos((j / n) * 6.2832 - 1.9) * r, y[i] + Math.sin((j / n) * 6.2832 - 1.9) * r] as const), 'ink', { color: color(group[i]), width: Math.min(Math.max(r / 24, 1.4), 5), seed: i + 3 });
      }
      return;
    }
    if (r < 5) {
      for (let k = 0, i = 0; i < x.length; k++) {
        g.fillStyle = color(k);
        g.beginPath();
        for (; i < x.length && group[i] === k; i++) {
          g.moveTo(x[i] + r, y[i]);
          g.arc(x[i], y[i], r, 0, 6.2832);
        }
        g.fill();
        if (k > 255) break;
      }
      return;
    }
    const size = Math.ceil(r * 2 + 6);
    let face: HTMLCanvasElement | null = null;
    let made = -1;
    for (let i = 0; i < x.length; i++) {
      const k = prime ? 0 : group[i] % PENCILS.length;
      if (k !== made || !face) [face, made] = [bead(r, color(k), dpr), k];
      g.drawImage(face, x[i] - size / 2, y[i] - size / 2, size, size);
    }
  }
}

/** 字級 1 的時候大概多寬。中文字是數字的兩倍寬 */
export const widthOf = (text: string): number => [...text].reduce((w, c) => w + (c > '\u2e80' ? 1 : 0.56), 0);

/** 大質數乘大質數：左邊一個圓，上面一點放大，又是一個圓。最多畫三層 */
export function drawNest(g: CanvasRenderingContext2D, layers: readonly bigint[], box: { x: number; y: number; w: number; h: number }, label: (text: string, x: number, y: number, size: number, color: string) => void): void {
  const shown = layers.slice(0, 3);
  const wide = box.w > box.h * 1.25;
  // 圓一個比一個小，之間留一點給放大的那兩條線
  const sizes = shown.map((_, i) => 0.8 ** i);
  const total = sizes.reduce((a, b) => a + b * 2, 0) + (shown.length - 1) * 0.55;
  const R = Math.min((wide ? box.w : box.h) / total, (wide ? box.h : box.w) / 2) * 0.96;
  let at = ((wide ? box.w : box.h) - total * R) / 2;
  let from: Pt | null = null;
  shown.forEach((n, i) => {
    const r = R * sizes[i];
    const c: Pt = wide ? [box.x + at + r, box.y + box.h / 2] : [box.x + box.w / 2, box.y + at + r];
    const color = PENCILS[i];
    if (from) {
      const [dx, dy] = [c[0] - from[0], c[1] - from[1]];
      const d = Math.hypot(dx, dy);
      // 從那一點到圓的兩條切線
      const spread = Math.asin(Math.min(r / d, 1));
      const base = Math.atan2(dy, dx);
      const len = Math.sqrt(Math.max(d * d - r * r, 0));
      for (const s of [-1, 1]) brush(g, [from, [from[0] + Math.cos(base + s * spread) * len, from[1] + Math.sin(base + s * spread) * len]], 'pencil', { seed: i * 5 + s });
      g.fillStyle = PENCILS[i - 1];
      g.beginPath();
      g.arc(from[0], from[1], 6, 0, 7);
      g.fill();
    }
    const steps = Math.ceil((r * 6.3) / 6);
    brush(g, Array.from({ length: steps + 1 }, (_, j) => [c[0] + Math.cos((j / steps) * 6.2832 - 1.9) * r, c[1] + Math.sin((j / steps) * 6.2832 - 1.9) * r] as const), 'ink', { color, width: 4.5, seed: i + 3 });
    const long = String(n).length;
    const text = long > 24 ? `${long} 位數那麼多` : String(n);
    label(text, c[0], c[1] - 12, Math.min((r * 1.56) / widthOf(text), 44), color);
    label(i ? '個點圍一圈' : '堆圍一圈', c[0], c[1] + 24, Math.min(Math.max(r * 0.17, 14), 20), color);
    from = wide ? [c[0] + r, c[1]] : [c[0], c[1] + r];
    at += r * 2 + 0.55 * R;
  });
}

const beads = new Map<string, HTMLCanvasElement>();

/** 色鉛筆塗的一顆圓點。半徑差不到半個 px 的共用一張 */
function bead(r: number, color: string, dpr: number): HTMLCanvasElement {
  const key = `${Math.round(r * 2)}|${color}|${dpr}`;
  const old = beads.get(key);
  if (old) return old;
  if (beads.size > 300) beads.clear();
  const size = Math.ceil(r * 2 + 6);
  const c = document.createElement('canvas');
  c.width = c.height = Math.ceil(size * dpr);
  const g = c.getContext('2d')!;
  g.scale(c.width / size, c.height / size);
  g.translate(size / 2, size / 2);
  g.save();
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.clip();
  g.fillStyle = color;
  g.globalAlpha = r < 9 ? 0.62 : 0.22;
  g.fillRect(-r, -r, r * 2, r * 2);
  if (r >= 9) {
    g.globalAlpha = 0.72;
    g.strokeStyle = grain(g, color);
    const gap = Math.max(r / 6, 3.4);
    g.lineWidth = gap * 0.8;
    g.beginPath();
    for (let d = -r * 2, i = 0; d < r * 2; d += gap, i++) {
      g.moveTo(d + r * 0.8 + Math.sin(i * 5.1) * gap * 0.2, -r);
      g.lineTo(d - r * 0.8 + Math.sin(i * 9.7) * gap * 0.25, r);
    }
    g.stroke();
  }
  g.restore();
  g.strokeStyle = color;
  g.lineWidth = Math.min(Math.max(r / 9, 1.2), 2.6);
  g.beginPath();
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * 2 * Math.PI;
    const q = r - 0.6 + Math.sin(t * 2 + r) * r * 0.012 + Math.sin(t * 3) * r * 0.01;
    g.lineTo(Math.cos(t) * q, Math.sin(t) * q);
  }
  g.closePath();
  g.stroke();
  beads.set(key, c);
  return c;
}

/* ------------------------------------------------ 底下那把尺 */

export interface Ruler {
  /** 現在指到哪（可以是小數） */
  at: number;
  /** 一格幾 px */
  cell: number;
  isPrime(n: number): boolean;
  /** 指針底下那個大字有多寬，旁邊的小字要讓開 */
  clear: number;
}

export const cellOf = (n: number): number => Math.max(27, String(n + 20).length * 12.5);

/** 一把可以左右拉的尺，指針固定在 cx。質數寫紅的 */
export function drawRuler(g: CanvasRenderingContext2D, { at, cell, isPrime, clear }: Ruler, x0: number, x1: number, cx: number, y: number, write: (text: string, x: number, y: number, o: { size: number; color: string; alpha: number }) => void): void {
  // 大到加 1 也不會變的數，下面的迴圈會走不完
  if (!(Math.abs(at) < Number.MAX_SAFE_INTEGER / 2)) return;
  g.save();
  g.beginPath();
  g.rect(x0, y - 60, x1 - x0, 130);
  g.clip();
  g.strokeStyle = PENS.print.color;
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(x0, y);
  g.lineTo(x1, y);
  g.stroke();
  const from = Math.max(Math.floor(at - (cx - x0) / cell) - 1, 1);
  const to = Math.ceil(at + (x1 - cx) / cell) + 1;
  for (let n = from; n <= to; n++) {
    const x = cx + (n - at) * cell;
    const prime = isPrime(n);
    // 兩頭淡出去，看得出還拉得動
    const alpha = Math.min(Math.min(x - x0, x1 - x) / 70, 1);
    if (alpha <= 0) continue;
    g.globalAlpha = alpha;
    g.strokeStyle = prime ? RED : PENS.print.color;
    g.lineWidth = prime ? 2.4 : 1.4;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x, y - (prime ? 17 : n % 5 ? 7 : 11));
    g.stroke();
    if (Math.abs(x - cx) > clear / 2 + String(n).length * 4.4 + 5) write(String(n), x, y + 17, { size: 16, color: prime ? PENS.red.textColor! : PENS.pencil.color, alpha });
  }
  g.restore();
}
