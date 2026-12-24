/**
 * 螞蟻怎麼走。桌上沒有固定的路：每個目的地各算一張「任意角度最短路」的圖
 * （Lazy Theta*，從目的地往外淹），桌上放了東西就重算，螞蟻自然會繞開。
 */
import type { Disc, Point } from './types';

export const CELL = 20;
/** 螞蟻有寬度，障礙物要先胖一圈 */
const ANT = 8;

interface Field {
  dist: Float64Array;
  /** 下一個轉彎點的格子編號；-1 是走不到 */
  via: Int32Array;
}

export class Nav {
  readonly cols: number;
  readonly rows: number;
  private blocked: Uint8Array;
  private fields = new Map<number, Field>();

  /** goals：0 是蛋糕，1 之後是各個出入口 */
  constructor(
    readonly w: number,
    readonly h: number,
    private goals: Point[],
    private solids: Disc[] = [],
  ) {
    this.cols = Math.ceil(w / CELL);
    this.rows = Math.ceil(h / CELL);
    this.blocked = this.block(solids);
  }

  /** 換一組障礙物，回傳新的一張（舊的不動，拖曳預覽時兩張要並存） */
  with(solids: Disc[]): Nav {
    return new Nav(this.w, this.h, this.goals, solids);
  }

  private block(solids: Disc[]): Uint8Array {
    const out = new Uint8Array(this.cols * this.rows);
    for (const s of solids) {
      const r = s.r + ANT;
      const [c0, r0] = [Math.floor((s.x - r) / CELL), Math.floor((s.y - r) / CELL)];
      const [c1, r1] = [Math.floor((s.x + r) / CELL), Math.floor((s.y + r) / CELL)];
      for (let row = Math.max(r0, 0); row <= Math.min(r1, this.rows - 1); row++) {
        for (let col = Math.max(c0, 0); col <= Math.min(c1, this.cols - 1); col++) {
          const dx = (col + 0.5) * CELL - s.x;
          const dy = (row + 0.5) * CELL - s.y;
          if (dx * dx + dy * dy < r * r) out[row * this.cols + col] = 1;
        }
      }
    }
    return out;
  }

  private cellAt(x: number, y: number): number {
    const col = Math.min(Math.max(Math.floor(x / CELL), 0), this.cols - 1);
    const row = Math.min(Math.max(Math.floor(y / CELL), 0), this.rows - 1);
    return row * this.cols + col;
  }

  private center(cell: number): Point {
    return { x: ((cell % this.cols) + 0.5) * CELL, y: (Math.floor(cell / this.cols) + 0.5) * CELL };
  }

  /** 兩格之間看不看得到彼此 */
  private clear(a: number, b: number): boolean {
    const cols = this.cols;
    let x = a % cols;
    let y = Math.floor(a / cols);
    const x1 = b % cols;
    const y1 = Math.floor(b / cols);
    const dx = Math.abs(x1 - x);
    const dy = Math.abs(y1 - y);
    const sx = x < x1 ? 1 : -1;
    const sy = y < y1 ? 1 : -1;
    let err = dx - dy;
    for (let n = dx + dy; n > 0; n--) {
      // 一次只走一個方向（supercover），才不會從兩個障礙物的對角縫穿過去
      if (err > 0 || (err === 0 && dx > dy)) {
        x += sx;
        err -= dy * 2;
      } else {
        y += sy;
        err += dx * 2;
      }
      if (this.blocked[y * cols + x]) return false;
    }
    return true;
  }

  private field(goal: number): Field {
    let f = this.fields.get(goal);
    if (!f) this.fields.set(goal, (f = this.flood(goal)));
    return f;
  }

  private flood(goal: number): Field {
    const { cols, rows, blocked } = this;
    const size = cols * rows;
    const dist = new Float64Array(size).fill(Infinity);
    const via = new Int32Array(size).fill(-1);
    const done = new Uint8Array(size);
    const start = this.cellAt(this.goals[goal].x, this.goals[goal].y);
    const gap = (a: number, b: number) =>
      Math.hypot((a % cols) - (b % cols), Math.floor(a / cols) - Math.floor(b / cols)) * CELL;

    // 二元堆：[距離, 格子]
    const heap: [number, number][] = [[0, start]];
    const push = (item: [number, number]) => {
      let i = heap.push(item) - 1;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (heap[up][0] <= heap[i][0]) break;
        [heap[up], heap[i]] = [heap[i], heap[up]];
        i = up;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ; ) {
          const l = i * 2 + 1;
          let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (l + 1 < heap.length && heap[l + 1][0] < heap[m][0]) m = l + 1;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };

    dist[start] = 0;
    via[start] = start;
    while (heap.length) {
      const [d, cell] = pop();
      if (done[cell] || d > dist[cell]) continue;
      done[cell] = 1;
      const parent = via[cell];
      const cx = cell % cols;
      const cy = Math.floor(cell / cols);
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const nx = cx + ox;
          const ny = cy + oy;
          if ((!ox && !oy) || nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const next = ny * cols + nx;
          if (blocked[next] || done[next]) continue;
          if (ox && oy && (blocked[cy * cols + nx] || blocked[ny * cols + cx])) continue;
          const direct = dist[parent] + gap(parent, next);
          if (direct < dist[next] && this.clear(next, parent)) {
            dist[next] = direct;
            via[next] = parent;
            push([direct, next]);
          } else {
            const step = dist[cell] + gap(cell, next);
            if (step < dist[next]) {
              dist[next] = step;
              via[next] = cell;
              push([step, next]);
            }
          }
        }
      }
    }
    return { dist, via };
  }

  /** 從這裡走到目的地還有多遠；走不到是 Infinity */
  distance(goal: number, x: number, y: number): number {
    const f = this.field(goal);
    return f.dist[this.free(f, this.cellAt(x, y))] ?? Infinity;
  }

  /** 站在障礙物裡（東西剛好放在牠頭上）就改看旁邊最近的空格 */
  private free(f: Field, cell: number): number {
    if (f.via[cell] >= 0) return cell;
    const cx = cell % this.cols;
    const cy = Math.floor(cell / this.cols);
    for (let ring = 1; ring < 5; ring++) {
      let best = -1;
      for (let y = Math.max(cy - ring, 0); y <= Math.min(cy + ring, this.rows - 1); y++) {
        for (let x = Math.max(cx - ring, 0); x <= Math.min(cx + ring, this.cols - 1); x++) {
          const c = y * this.cols + x;
          if (f.via[c] >= 0 && (best < 0 || f.dist[c] < f.dist[best])) best = c;
        }
      }
      if (best >= 0) return best;
    }
    return cell;
  }

  /** 下一個要走去的點（轉彎點） */
  next(goal: number, x: number, y: number): Point {
    const f = this.field(goal);
    const here = this.cellAt(x, y);
    const cell = this.free(f, here);
    if (cell !== here) return this.center(cell);
    const via = f.via[cell];
    if (via < 0 || via === this.cellAt(this.goals[goal].x, this.goals[goal].y)) return this.goals[goal];
    return this.center(via);
  }

  /** 這些點是不是都還走得到目的地。拖東西時一直在問，所以只淹水、不算路 */
  connects(goal: number, points: Point[]): boolean {
    const { cols, rows, blocked } = this;
    const seen = new Uint8Array(cols * rows);
    const start = this.cellAt(this.goals[goal].x, this.goals[goal].y);
    const stack = [start];
    seen[start] = 1;
    while (stack.length) {
      const c = stack.pop()!;
      const x = c % cols;
      if (x > 0 && !seen[c - 1] && !blocked[c - 1]) seen[c - 1] = stack.push(c - 1) && 1;
      if (x < cols - 1 && !seen[c + 1] && !blocked[c + 1]) seen[c + 1] = stack.push(c + 1) && 1;
      if (c >= cols && !seen[c - cols] && !blocked[c - cols]) seen[c - cols] = stack.push(c - cols) && 1;
      if (c < cols * (rows - 1) && !seen[c + cols] && !blocked[c + cols]) seen[c + cols] = stack.push(c + cols) && 1;
    }
    return points.every((p) => seen[this.cellAt(p.x, p.y)]);
  }

  private reachable(goal: number, from: Point): boolean {
    return this.field(goal).via[this.cellAt(from.x, from.y)] >= 0;
  }

  /** 從 from 走到目的地的路線，每隔 step 一點，畫縫線與機器人找位置用 */
  trail(goal: number, from: Point, step = 10, stop = 0): Point[] {
    const out: Point[] = [{ ...from }];
    if (!this.reachable(goal, from)) return out;
    let { x, y } = from;
    let angle = NaN;
    const end = this.goals[goal];
    for (let i = 0; i < 600; i++) {
      if (Math.hypot(end.x - x, end.y - y) <= Math.max(stop, step)) break;
      const to = this.next(goal, x, y);
      const want = Math.atan2(to.y - y, to.x - x);
      // 轉彎要圓一點，和螞蟻實際走的一樣
      angle = Number.isNaN(angle) ? want : angle + turn(angle, want) * 0.45;
      x += Math.cos(angle) * step;
      y += Math.sin(angle) * step;
      out.push({ x, y });
    }
    return out;
  }
}

/** 從 a 轉到 b 的最短角度 */
export function turn(a: number, b: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
