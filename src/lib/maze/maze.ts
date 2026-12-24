/** 迷宮本體：一格一個位元組，哪一面通就開哪個位元（和舊版相同：北 1、東 2、南 4、西 8）。 */

export const N = 1 as const, E = 2 as const, S = 4 as const, W = 8 as const;
export type Dir = typeof N | typeof E | typeof S | typeof W;
export const DIRS: readonly Dir[] = [N, E, S, W];
export const MIN_SIZE = 5;
export const MAX_SIZE = 150;

export const opposite = (d: Dir): Dir => (d < 4 ? d << 2 : d >> 2) as Dir;
export const dx = (d: Dir) => (d === E ? 1 : d === W ? -1 : 0);
export const dy = (d: Dir) => (d === S ? 1 : d === N ? -1 : 0);

export interface Maze {
  w: number;
  h: number;
  cells: Uint8Array;
}

export const emptyMaze = (w: number, h: number): Maze => ({ w, h, cells: new Uint8Array(w * h) });

/** 隔壁那格的編號；走出邊界回 -1 */
export function neighbor(m: Maze, c: number, d: Dir): number {
  const x = (c % m.w) + dx(d);
  const y = ((c / m.w) | 0) + dy(d);
  return x < 0 || y < 0 || x >= m.w || y >= m.h ? -1 : y * m.w + x;
}

export function open(m: Maze, c: number, d: Dir): void {
  m.cells[c] |= d;
  m.cells[neighbor(m, c, d)] |= opposite(d);
}

export function close(m: Maze, c: number, d: Dir): void {
  m.cells[c] &= ~d;
  m.cells[neighbor(m, c, d)] &= ~opposite(d);
}

export interface Flow {
  source: number;
  /** 離水源幾步；-1 是流不到 */
  dist: Int32Array;
  /** 水從哪個方向來（指回水源）；水源自己是 0 */
  from: Uint8Array;
  /** 最遠的那一格與步數 */
  far: number;
  reach: number;
  /** 第 d 步同時有幾格在進水：水頭有多寬 */
  width: Int32Array;
}

/** 倒水。水一步走一格、每條路同時走，也就是廣度優先搜尋。 */
export function pour(m: Maze, source: number): Flow {
  const size = m.w * m.h;
  const dist = new Int32Array(size).fill(-1);
  const from = new Uint8Array(size);
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  queue[tail++] = source;
  dist[source] = 0;
  while (head < tail) {
    const c = queue[head++];
    for (const d of DIRS) {
      if (!(m.cells[c] & d)) continue;
      const to = neighbor(m, c, d);
      if (dist[to] >= 0) continue;
      dist[to] = dist[c] + 1;
      from[to] = opposite(d);
      queue[tail++] = to;
    }
  }
  const far = queue[tail - 1];
  const reach = dist[far];
  const width = new Int32Array(reach + 1);
  for (let i = 0; i < tail; i++) width[dist[queue[i]]]++;
  return { source, dist, from, far, reach, width };
}

/** 從水源到 to 的路，頭尾都算 */
export function route(m: Maze, flow: Flow, to: number): number[] {
  if (flow.dist[to] < 0) return [];
  const path = [to];
  while (to !== flow.source) path.push((to = neighbor(m, to, flow.from[to] as Dir)));
  return path.reverse();
}

export interface Traits {
  /** 死路格占全部格子的比例 */
  deadEnds: number;
  /** 直直穿過去的格子占全部的比例 */
  straight: number;
  /** 左上角走到右下角幾步 */
  corner: number;
  /** 整張圖裡最長的一條路 */
  longest: number;
  /** 通道裡有幾成是南北向 */
  vertical: number;
  /** 裡面最長的一道直牆，占邊長的比例 */
  wall: number;
}

/** 最長的一道直牆有幾格（外框不算） */
function longestWall({ w, h, cells }: Maze): number {
  let best = 0;
  let run = 0;
  const scan = (wall: boolean) => (best = Math.max(best, (run = wall ? run + 1 : 0)));
  for (let y = 0; y < h - 1; y++, run = 0) for (let x = 0; x < w; x++) scan(!(cells[y * w + x] & S));
  for (let x = 0; x < w - 1; x++, run = 0) for (let y = 0; y < h; y++) scan(!(cells[y * w + x] & E));
  return best;
}

export function measure(m: Maze): Traits {
  let dead = 0, straight = 0, vertical = 0, horizontal = 0;
  for (const c of m.cells) {
    if (c === N || c === E || c === S || c === W) dead++;
    if (c === (N | S) || c === (E | W)) straight++;
    if (c & S) vertical++;
    if (c & E) horizontal++;
  }
  const size = m.w * m.h;
  const corner = pour(m, 0);
  return {
    deadEnds: dead / size,
    straight: straight / size,
    corner: corner.dist[size - 1],
    // 樹上最長的路：從任一點走到最遠，再從那裡走到最遠
    longest: pour(m, corner.far).reach,
    vertical: vertical / (vertical + horizontal),
    wall: longestWall(m) / Math.max(m.w, m.h),
  };
}

/** 完美迷宮＝生成樹：全部連通，而且通道剛好是格數減一（多一條就有圈） */
export function isPerfect(m: Maze): boolean {
  let passages = 0;
  for (let c = 0; c < m.cells.length; c++) {
    for (const d of DIRS) {
      if (!(m.cells[c] & d)) continue;
      const to = neighbor(m, c, d);
      if (to < 0 || !(m.cells[to] & opposite(d))) return false;
      passages++;
    }
  }
  return passages / 2 === m.cells.length - 1 && !pour(m, 0).dist.includes(-1);
}
