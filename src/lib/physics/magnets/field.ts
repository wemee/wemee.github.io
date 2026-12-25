/**
 * 一張「從這裡放手會停在哪顆」的圖。先把整張切成 base × base 塊，每一塊再一層一層切成 3×3。
 * 3 是奇數，所以大格子的正中間也是小格子的正中間：不管畫到第幾層，看到的顏色都是那一點真的算出來的。
 */
import { land } from './pendulum';

export interface View {
  /** 中心 */
  x: number;
  y: number;
  /** 一邊多長 */
  span: number;
}
/** 一塊往下切三層：1、3、9、27 格 */
export const DEPTH = 3;
export const FINE = 3 ** DEPTH;

/** 最細的第 (i, j) 格的正中間。j 由上往下數 */
export const spot = (view: View, n: number, i: number, j: number) => ({
  x: view.x + ((i + 0.5) / n - 0.5) * view.span,
  y: view.y + (0.5 - (j + 0.5) / n) * view.span,
});

export interface Task {
  view: View;
  base: number;
  level: number;
  /** 第幾塊，由左到右、由上到下 */
  chunks: number[];
}
export interface Result {
  who: Uint8Array;
  steps: Uint16Array;
}
/** 算幾塊的某一層。worker 和測試都用它 */
export function compute({ view, base, level, chunks }: Task): Result {
  const side = 3 ** level;
  const gap = FINE / side;
  const n = base * FINE;
  const who = new Uint8Array(chunks.length * side * side);
  const steps = new Uint16Array(who.length);
  let k = 0;
  for (const c of chunks) {
    const left = (c % base) * FINE + (gap - 1) / 2;
    const top = Math.floor(c / base) * FINE + (gap - 1) / 2;
    for (let v = 0; v < side; v++) {
      for (let u = 0; u < side; u++) {
        const p = spot(view, n, left + u * gap, top + v * gap);
        const r = land(p.x, p.y);
        who[k] = r.who;
        steps[k++] = r.steps;
      }
    }
  }
  return { who, steps };
}

export const NOBODY = 255;

export class Field {
  readonly n: number;
  readonly who: Uint8Array;
  readonly steps: Uint16Array;
  /** 每一塊算到第幾層、畫到第幾層；−1 是還沒有 */
  readonly got: Int8Array;
  readonly shown: Int8Array;
  /** 每一塊從第幾秒開始亮；Infinity 是不要（放大鏡圓框外面） */
  readonly due: Float32Array;
  time = 0;

  constructor(readonly view: View, readonly base: number, /** 每一層隔幾秒 */ readonly beat: number) {
    this.n = base * FINE;
    this.who = new Uint8Array(this.n * this.n).fill(NOBODY);
    this.steps = new Uint16Array(this.n * this.n);
    this.got = new Int8Array(base * base).fill(-1);
    this.shown = new Int8Array(base * base).fill(-1);
    this.due = new Float32Array(base * base).fill(Infinity);
  }

  middle(c: number) {
    const h = (FINE - 1) / 2;
    return spot(this.view, this.n, (c % this.base) * FINE + h, Math.floor(c / this.base) * FINE + h);
  }

  put({ level, chunks }: Task, { who, steps }: Result) {
    const side = 3 ** level;
    const gap = FINE / side;
    let k = 0;
    for (const c of chunks) {
      const left = (c % this.base) * FINE + (gap - 1) / 2;
      const top = Math.floor(c / this.base) * FINE + (gap - 1) / 2;
      for (let v = 0; v < side; v++) for (let u = 0; u < side; u++, k++) {
        const at = (top + v * gap) * this.n + left + u * gap;
        this.who[at] = who[k];
        this.steps[at] = steps[k];
      }
      if (level > this.got[c]) this.got[c] = level;
    }
  }

  /** 時間往前，把該亮的塊交出去畫 */
  tick(dt: number, paint: (chunk: number, level: number) => void) {
    this.time += dt;
    for (let c = 0; c < this.due.length; c++) {
      const want = Math.min(DEPTH, Math.floor((this.time - this.due[c]) / this.beat));
      while (this.shown[c] < want && this.shown[c] < this.got[c]) paint(c, ++this.shown[c]);
    }
  }
  get finished() {
    return this.due.every((t, c) => t === Infinity || this.shown[c] === DEPTH);
  }

  /** 這一點落在哪一格：格子的正中間（從這裡放手），和圖上說會停在哪顆 */
  cell(x: number, y: number): { x: number; y: number; who: 0 | 1 | 2 | null } {
    const { view, n, base } = this;
    const clip = (v: number) => Math.min(n - 1, Math.max(0, Math.floor(v)));
    let i = clip(((x - view.x) / view.span + 0.5) * n);
    let j = clip((0.5 - (y - view.y) / view.span) * n);
    const level = this.shown[Math.floor(j / FINE) * base + Math.floor(i / FINE)];
    const gap = level < 0 ? 1 : FINE / 3 ** level;
    i = Math.floor(i / gap) * gap + (gap - 1) / 2;
    j = Math.floor(j / gap) * gap + (gap - 1) / 2;
    const who = level < 0 ? NOBODY : this.who[j * n + i];
    return { ...spot(view, n, i, j), who: who === NOBODY ? null : (who as 0 | 1 | 2) };
  }

  /** 有幾成的格子，隔壁那格停在別顆。最細的一層都算完才準 */
  get mixed() {
    const { n, who } = this;
    let seen = 0;
    let odd = 0;
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = who[j * n + i];
      const b = who[j * n + i + 1];
      const c = who[(j + 1) * n + i];
      if (a === NOBODY || b === NOBODY || c === NOBODY) continue;
      seen++;
      if (a !== b || a !== c) odd++;
    }
    return seen ? odd / seen : 0;
  }
  /** 圖上出現幾種顏色 */
  get colors() {
    return [0, 1, 2].filter((k) => this.who.includes(k)).length;
  }
}
