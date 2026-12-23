/**
 * 把字刻進石頭：字形 → 離筆畫邊緣多遠 → V 形的刻痕深度。
 * 所有的字放在一張和牆一樣大的貼圖上，每個字各自有「鑿到哪了」的進度，由上往下鑿出來、磨平也是由上往下。
 */
import type { Cell } from './layout';

export const FONT = '"LXGW WenKai TC", "Kaiti TC", "BiauKaiTC", "DFKai-SB", "Noto Serif TC", serif';

/** 刻痕裡填什麼顏色，對應 shader 的 paint */
export const PAINT = { gold: 1, red: 2, pale: 3 } as const;
export type Paint = keyof typeof PAINT;

/** 一個字的刻痕深度，size×size，0-255。單純的形狀運算，和牆無關 */
const cache = new Map<string, Uint8Array>();
let scratch: CanvasRenderingContext2D | null = null;

function carve(char: string, size: number): Uint8Array {
  const key = `${size}${char}`;
  const cached = cache.get(key);
  if (cached) return cached;
  // 畫兩倍大再縮回來，斜的筆畫才不會有鋸齒
  const big = size * 2;
  scratch ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const { canvas } = scratch;
  if (canvas.height < big) canvas.width = canvas.height = big;
  scratch.clearRect(0, 0, big, big);
  scratch.font = `700 ${big * 0.9}px ${FONT}`;
  scratch.textAlign = 'center';
  scratch.textBaseline = 'alphabetic';
  // 用字形實際的外框置中，標點和英文才不會飛到角落
  const m = scratch.measureText(char);
  const han = /[⺀-鿿㄀-ㄯ]/.test(char);
  const midY = han ? big * 0.835 : big / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  scratch.fillStyle = '#fff';
  scratch.fillText(char, big / 2, midY, big);
  // 鑿出來的筆畫比寫的粗
  scratch.strokeStyle = '#fff';
  scratch.lineJoin = 'round';
  scratch.lineWidth = big * 0.022;
  scratch.strokeText(char, big / 2, midY, big);
  const alpha = scratch.getImageData(0, 0, big, big).data;

  const inside = new Float32Array(big * big);
  for (let i = 0; i < inside.length; i++) inside[i] = alpha[i * 4 + 3] > 127 ? 1e9 : 0;
  distance(inside, big);

  const deep = big * 0.046;
  const out = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * big + x) * 2;
      const d = (Math.sqrt(inside[i]) + Math.sqrt(inside[i + 1]) + Math.sqrt(inside[i + big]) + Math.sqrt(inside[i + big + 1])) / 4;
      out[y * size + x] = Math.min(d / deep, 1) * 255;
    }
  }
  if (cache.size > 400) cache.clear();
  cache.set(key, out);
  return out;
}

/** 距離平方轉換（Felzenszwalb），先直的再橫的 */
function distance(grid: Float32Array, n: number) {
  const f = new Float32Array(n);
  const v = new Int32Array(n);
  const z = new Float32Array(n + 1);
  const line = (start: number, stride: number) => {
    for (let i = 0; i < n; i++) f[i] = grid[start + i * stride];
    let k = 0;
    v[0] = 0;
    z[0] = -1e20;
    z[1] = 1e20;
    for (let q = 1; q < n; q++) {
      let s: number;
      do {
        const r = v[k];
        s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r);
      } while (s <= z[k] && --k >= 0);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      grid[start + q * stride] = (q - v[k]) ** 2 + f[v[k]];
    }
  };
  for (let x = 0; x < n; x++) line(x, n);
  for (let y = 0; y < n; y++) line(y * n, 1);
}

interface Slot {
  char: string;
  paint: Paint;
  cell: Cell;
  depth: number;
  /** 0 平的、1 刻好了 */
  done: number;
  goal: 0 | 1;
  wait: number;
}

export interface Chip {
  x: number;
  y: number;
  char: string;
}

export interface Target {
  /** 牆貼圖的寬高（texel）與它蓋住的世界範圍 */
  width: number;
  height: number;
  x0: number;
  y1: number;
  /** 一個世界單位幾個 texel */
  density: number;
  /** RG：深度、顏色代號 */
  upload(x: number, y: number, size: number, data: Uint8Array): void;
}

/** 一塊可以重刻的石面（上聯、下聯、橫批各一塊） */
export class Inscription {
  private slots: Slot[] = [];
  private target: Target | null = null;
  /** 正在鑿的那一點，畫面拿去噴石屑 */
  onChip?: (chip: Chip) => void;
  /** 開始鑿一個字 */
  onStrike?: (char: string) => void;

  /** 換了畫面大小：貼圖是新的，全部重畫一次 */
  attach(target: Target) {
    this.target = target;
    for (const s of this.slots) this.paintSlot(s);
  }

  get text(): string {
    return this.slots.filter((s) => s.goal).map((s) => s.char).join('');
  }

  /**
   * 改成這些字。位置和字都沒變的留著不動；變了的先消失再重新鑿。
   * instant：不要動畫（換畫面大小時）
   */
  write(chars: { char: string; paint: Paint; depth?: number }[], cells: Cell[], instant = false, pace = 0.07) {
    const kept: Slot[] = [];
    let fresh = 0;
    const rest = [...this.slots];
    chars.forEach((c, i) => {
      const cell = cells[i];
      const depth = c.depth ?? 1;
      const at = rest.findIndex((s) => s.char === c.char && s.paint === c.paint && s.depth === depth && same(s.cell, cell) && s.goal);
      if (at >= 0) {
        kept.push(...rest.splice(at, 1));
        return;
      }
      kept.push({ char: c.char, paint: c.paint, depth, cell, done: instant ? 1 : 0, goal: 1, wait: instant ? 0 : fresh++ * pace });
    });
    // 同一格上的舊字要先擦掉才能刻新的
    for (const s of rest) {
      const covered = instant || kept.some((k) => overlaps(k.cell, s.cell));
      if (covered) this.erase(s);
      else kept.push({ ...s, goal: 0, wait: 0 });
    }
    this.slots = kept;
    if (instant) for (const s of kept) this.paintSlot(s);
    else for (const s of kept) if (s.goal && s.done === 1) this.paintSlot(s);
  }

  /** 字型載好了，用正確的字形重刻 */
  refresh() {
    cache.clear();
    for (const s of this.slots) this.paintSlot(s);
  }

  /** 回傳這一幀有沒有改到牆 */
  update(dt: number): boolean {
    let changed = false;
    for (const s of this.slots) {
      if (s.done === s.goal) continue;
      if ((s.wait -= dt) > 0) continue;
      if (s.goal && s.done === 0) this.onStrike?.(s.char);
      const before = s.done;
      s.done = s.goal ? Math.min(s.done + dt / 0.2, 1) : Math.max(s.done - dt / 0.28, 0);
      if (s.goal && Math.floor(before * 5) !== Math.floor(s.done * 5)) {
        this.onChip?.({ x: s.cell.x + s.cell.size * (0.25 + Math.random() * 0.5), y: s.cell.y - s.cell.size * s.done, char: s.char });
      }
      this.paintSlot(s);
      changed = true;
    }
    this.slots = this.slots.filter((s) => s.goal || s.done > 0);
    return changed;
  }

  private place(cell: Cell) {
    const t = this.target!;
    return { x: Math.round((cell.x - t.x0) * t.density), y: Math.round((t.y1 - cell.y) * t.density), size: Math.max(Math.round(cell.size * t.density), 8) };
  }

  private erase(s: Slot) {
    if (!this.target) return;
    const { x, y, size } = this.place(s.cell);
    this.target.upload(x, y, size, new Uint8Array(size * size * 2));
  }

  private paintSlot(s: Slot) {
    if (!this.target) return;
    const { x, y, size } = this.place(s.cell);
    const shape = carve(s.char, size);
    const data = new Uint8Array(size * size * 2);
    const paint = PAINT[s.paint] * 60;
    for (let row = 0; row < size; row++) {
      // 由上往下鑿：鑿子前面還是平的，後面一小段是淺的
      const k = Math.min(Math.max((s.done * 1.25 - row / size) * 5, 0), 1) * s.depth;
      if (!k) break;
      for (let col = 0; col < size; col++) {
        const i = row * size + col;
        data[i * 2] = shape[i] * k;
        data[i * 2 + 1] = paint;
      }
    }
    this.target.upload(x, y, size, data);
  }
}

const same = (a: Cell, b: Cell) => Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) < 1e-4 && Math.abs(a.size - b.size) < 1e-4;
const overlaps = (a: Cell, b: Cell) =>
  a.x < b.x + b.size - 0.01 && b.x < a.x + a.size - 0.01 && a.y > b.y - b.size + 0.01 && b.y > a.y - a.size + 0.01;
