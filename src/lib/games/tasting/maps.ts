/**
 * 三層樓的地圖，以及規則要用的格子表。
 * 三張都是原創的：左右對稱、沒有死巷、沒有 2×2 空地、四張折價券，這些條件由測試守住。
 */
import { STEP, type ClerkId, type Dir, type Floor, type Spot } from './types';

/** 出場順序。平手、撞在一起時也照這個順序算 */
export const CLERKS: readonly ClerkId[] = ['jerky', 'mochi', 'milk', 'orange'];

const CORNERS: Record<ClerkId, Spot> = {
  jerky: { x: 17, y: 1 },
  mochi: { x: 1, y: 1 },
  milk: { x: 17, y: 19 },
  orange: { x: 1, y: 19 },
};

const floor = (id: string, map: string): Floor => ({ id, rows: map.trim().split('\n'), stalls: CORNERS });

/** 平日下午：長短都有，中規中矩 */
const day = floor('day', `
###################
#o.......#.......o#
#.###.##.#.##.###.#
#.#...##...##...#.#
#.#.#.##.#.##.#.#.#
#...#....#....#...#
###.####.#.####.###
#.................#
#.###.###-###.###.#
T.....#HHHHH#.....T
#.###.#######.###.#
#.................#
###.#.###.###.#.###
#...#.........#...#
#.#####.###.#####.#
#........S........#
#.##.#.#####.#.##.#
#o##.#...#...#.##o#
#.##.###.#.###.##.#
#.................#
###################`);

/** 週年慶：攤位拉得很長，走道又直又遠，岔路少，走錯一條要繞一大圈 */
const sale = floor('sale', `
###################
#.................#
#.###.#######.###.#
#o###.#######.###o#
#.###.........###.#
#.#######.#######.#
#.#######.#######.#
#.................#
#.###.###-###.###.#
T.###.#HHHHH#.###.T
#.###.#######.###.#
#.................#
####.####.####.####
#....####.####....#
#.#######.#######.#
#o.......S.......o#
#.####.#####.####.#
#.####.#####.####.#
#.####.#####.####.#
#.................#
###################`);

/** 打烊後：彎一個接一個，沒有一條看得到底 */
const closing = floor('closing', `
###################
#...#.........#...#
#.#.#.#######.#.#.#
#.....#o...o#.....#
#.#.#.#.#.#.#.#.#.#
#...#.........#...#
###.###.###.###.###
#...#.........#...#
#.#.#.###-###.#.#.#
T.#...#HHHHH#...#.T
#.###.#######.###.#
#.....#.....#.....#
###.#.#.###.#.#.###
#...#.........#...#
#.#####.###.#####.#
#...#....S....#...#
#.#.#.#.#.#.#.#.#.#
#.#o....#.#....o#.#
#.#.#.###.###.#.#.#
#...#.........#...#
###################`);

export const FLOORS: readonly Floor[] = [day, sale, closing];

/** 走不到 */
export const FAR = 255;

/** 把地圖整理成查表：格子一律用索引 y * w + x，只有真的走得到的走道才算通 */
export class Grid {
  readonly w: number;
  readonly h: number;
  readonly xs: Uint8Array;
  readonly ys: Uint8Array;
  /** 每格往四個方向走一步會到哪；-1＝過不去。電梯在這裡就接好了 */
  readonly next: Int16Array;
  /** 每格有幾條路 */
  readonly exits: Uint8Array;
  /** 客人起點、服務台門口（門外那一格）、特賣出現的地方 */
  readonly start: number;
  readonly door: number;
  readonly deal: number;
  /** 服務台裡面的位子，從中間往兩旁 */
  readonly seats: readonly Spot[];
  /** 電梯那一列的那幾格，店員在裡面會變慢 */
  readonly lift: Uint8Array;
  private readonly far: Uint8Array;

  constructor(readonly floor: Floor) {
    const { rows } = floor;
    const w = (this.w = rows[0].length);
    const h = (this.h = rows.length);
    const size = w * h;
    const cells = rows.join('');
    const open = (i: number) => '.oTS '.includes(cells[i]);
    this.xs = Uint8Array.from({ length: size }, (_, i) => i % w);
    this.ys = Uint8Array.from({ length: size }, (_, i) => Math.floor(i / w));
    this.next = new Int16Array(size * 4).fill(-1);
    this.exits = new Uint8Array(size);
    this.lift = new Uint8Array(size);
    for (let i = 0; i < size; i++) {
      if (!open(i)) continue;
      if (cells[i] === 'T') this.lift[i] = 1;
      for (let d = 0; d < 4; d++) {
        const y = this.ys[i] + STEP[d].y;
        let x = this.xs[i] + STEP[d].x;
        if (x < 0 || x >= w) x = (x + w) % w;
        if (y < 0 || y >= h || !open(y * w + x)) continue;
        this.next[i * 4 + d] = y * w + x;
        this.exits[i]++;
      }
    }
    const gate = cells.indexOf('-');
    this.start = cells.indexOf('S');
    this.door = gate - w;
    this.deal = gate;
    while (!open(this.deal)) this.deal += w;
    const mid = this.xs[gate];
    this.seats = [...cells].flatMap((c, i) => (c === 'H' ? [{ x: this.xs[i], y: this.ys[i] }] : []))
      .filter((s) => (s.x - mid) % 2 === 0)
      .sort((a, b) => Math.abs(a.x - mid) - Math.abs(b.x - mid) || a.x - b.x);
    this.far = new Uint8Array(size * size).fill(FAR);
    for (let from = 0; from < size; from++) if (this.exits[from]) this.flood(from);
  }

  private flood(from: number): void {
    const base = from * this.w * this.h;
    const queue = [from];
    this.far[base + from] = 0;
    for (let k = 0; k < queue.length; k++) {
      for (let d = 0; d < 4; d++) {
        const to = this.next[queue[k] * 4 + d];
        if (to < 0 || this.far[base + to] !== FAR) continue;
        this.far[base + to] = this.far[base + queue[k]] + 1;
        queue.push(to);
      }
    }
  }

  /** 沿著走道要走幾格 */
  walk(from: number, to: number): number {
    return this.far[from * this.w * this.h + to];
  }

  /** 最靠近這個位置的格子；踩在電梯邊緣外也算電梯那格 */
  at(x: number, y: number): number {
    return Math.round(y) * this.w + Math.min(this.w - 1, Math.max(0, Math.round(x)));
  }

  spot(cell: number): Spot {
    return { x: this.xs[cell], y: this.ys[cell] };
  }

  isOpen(cell: number): boolean {
    return this.exits[cell] > 0;
  }
}

const grids = new Map<Floor, Grid>();
/** 同一張地圖只算一次 */
export function gridOf(floor: Floor): Grid {
  let grid = grids.get(floor);
  if (!grid) grids.set(floor, (grid = new Grid(floor)));
  return grid;
}

export const back = (d: Dir): Dir => (d ^ 2) as Dir;
