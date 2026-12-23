/**
 * 用走的要多久。Tobler (1993) 的步行公式：緩下坡最快，陡坡兩邊都慢。
 *   km/h = 6·exp(−3.5·|坡度 + 0.05|)，沒有路的地方乘 0.6
 */
import { GRID, heights, heightAt, type Spot } from './terrain';

export function walkSpeedKmh(slope: number, onTrail = false): number {
  return 6 * Math.exp(-3.5 * Math.abs(slope + 0.05)) * (onTrail ? 1 : 0.6);
}

/** 沿著一串點走要幾小時 */
export function walkHours(path: Spot[], onTrail = true): number {
  let hours = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    const km = Math.hypot(b.x - a.x, b.y - a.y);
    if (!km) continue;
    const rise = (heightAt(b.x, b.y) - heightAt(a.x, a.y)) / (km * 1000);
    hours += km / walkSpeedKmh(rise, onTrail);
  }
  return hours;
}

export interface WalkField {
  /** 從起點走到這裡要幾小時 */
  hoursTo(p: Spot): number;
  /** 走過去的路線（從起點開始） */
  pathTo(p: Spot): Spot[];
}

export interface WalkOptions {
  /** 粗化倍率，2 就是 40 公尺一格 */
  every?: number;
  /** 山徑上的點；走在上面不用撥箭竹 */
  trail?: Spot[];
  /** 坡度超過多少就不是走路了 */
  cliff?: number;
}

/** 最短時間場（Dijkstra） */
export function walkField(from: Spot, { every = 2, trail = [], cliff = 0.9 }: WalkOptions = {}): WalkField {
  const nx = Math.floor((GRID.nx - 1) / every) + 1;
  const ny = Math.floor((GRID.ny - 1) / every) + 1;
  const step = GRID.step * every;
  const h = (k: number) => heights[((k / nx) | 0) * every * GRID.nx + (k % nx) * every];
  const hours = new Float32Array(nx * ny).fill(Infinity);
  const prev = new Int32Array(nx * ny).fill(-1);
  const cellOf = (p: Spot) =>
    Math.min(ny - 1, Math.max(0, Math.round(p.y / step))) * nx + Math.min(nx - 1, Math.max(0, Math.round(p.x / step)));

  const paved = new Uint8Array(nx * ny);
  trail.forEach((p, i) => {
    const q = trail[i + 1] ?? p;
    const n = Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / (step / 2)) || 1;
    // 兩點之間補滿；隔太遠的是另一段路，不要連起來
    for (let k = 0; k <= n && n < 12; k++) paved[cellOf({ x: p.x + ((q.x - p.x) * k) / n, y: p.y + ((q.y - p.y) * k) / n })] = 1;
  });

  // 走馬步的鄰居也算進來，路線才不會只有 45 度的折線
  const moves: [number, number][] = [[1, 0], [0, 1], [1, 1], [1, -1], [2, 1], [1, 2], [2, -1], [1, -2]];
  const all = [...moves, ...moves.map(([a, b]) => [-a, -b] as [number, number])];

  const heap: [number, number][] = [];
  const push = (t: number, k: number) => {
    let c = heap.push([t, k]) - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (heap[p][0] <= heap[c][0]) break;
      [heap[p], heap[c]] = [heap[c], heap[p]];
      c = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let p = 0; ; ) {
        let c = p * 2 + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[p][0] <= heap[c][0]) break;
        [heap[p], heap[c]] = [heap[c], heap[p]];
        p = c;
      }
    }
    return top;
  };

  const start = cellOf(from);
  hours[start] = 0;
  push(0, start);
  while (heap.length) {
    const [t, k] = pop();
    if (t > hours[k]) continue;
    const i = k % nx;
    const j = (k / nx) | 0;
    for (const [di, dj] of all) {
      const ti = i + di;
      const tj = j + dj;
      if (ti < 0 || tj < 0 || ti >= nx || tj >= ny) continue;
      const to = tj * nx + ti;
      const km = Math.hypot(di, dj) * step;
      const slope = (h(to) - h(k)) / (km * 1000);
      // 太陡就不是走路了，是攀岩
      const steep = Math.max(0, Math.abs(slope) - cliff) * 12;
      // 存進 Float32 會捨入，要先捨入再比，不然有些格子會被誤認成過期的
      const next = Math.fround(t + (km / walkSpeedKmh(slope, !!(paved[k] && paved[to]))) * (1 + steep));
      if (next < hours[to]) {
        hours[to] = next;
        prev[to] = k;
        push(next, to);
      }
    }
  }
  const spot = (k: number): Spot => ({ x: (k % nx) * step, y: ((k / nx) | 0) * step });
  return {
    hoursTo: (p) => hours[cellOf(p)],
    pathTo(p) {
      const path: Spot[] = [];
      for (let k = cellOf(p); k >= 0; k = prev[k]) path.push(spot(k));
      return path.reverse();
    },
  };
}
