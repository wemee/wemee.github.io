/**
 * 花磚地上的貪吃蛇規則。和訓練模型用的 SnakeGameCore 完全同一套規則（board.test.ts 逐步比對），
 * 多出來的是：可設種子、從任意蛇身開始、把每一步記下來，所以可以倒帶。
 *
 * 每一步都記在 trail／lens／foods 三條紀錄裡：第 i 步的蛇就是 trail[i] 往回數 lens[i] 格。
 * 畫面靠同一份紀錄畫連續滑行與倒著滑，不必另外存快照。
 */
import type { Rng } from '@/lib/kit/rng';

/** 0 上、1 下、2 左、3 右，和模型的輸出同一個順序 */
export type Dir = 0 | 1 | 2 | 3;
export type StepResult = 'move' | 'eat' | 'full' | 'dead';

export const SIZE = 10;
export const CELLS = SIZE * SIZE;
export const DX = [0, 0, -1, 1];
export const DY = [-1, 1, 0, 0];
export const opposite = (d: Dir): Dir => (d ^ 1) as Dir;

export const xOf = (cell: number) => cell % SIZE;
export const yOf = (cell: number) => (cell / SIZE) | 0;

/** 往 d 走一格；走出盤面回 -1 */
export function neighbor(cell: number, d: Dir): number {
  const x = xOf(cell) + DX[d];
  const y = yOf(cell) + DY[d];
  return x < 0 || y < 0 || x >= SIZE || y >= SIZE ? -1 : y * SIZE + x;
}

export function dirBetween(from: number, to: number): Dir {
  const diff = to - from;
  return diff === -SIZE ? 0 : diff === SIZE ? 1 : diff === -1 ? 2 : 3;
}

export class Board {
  /** 頭走過的每一格；一開始那條蛇的身體也算走過，所以 i 不是從 0 開始 */
  readonly trail: number[];
  readonly lens: number[];
  readonly foods: number[];
  dead = false;
  /** 紀錄從這一步開始有意義，倒帶不能再往前 */
  readonly start: number;

  private readonly rng: Rng;

  /** body 從頭到尾；不給就是模型訓練時的開局：三節、置中、朝右 */
  constructor(rng: Rng, body?: number[]) {
    this.rng = rng;
    const mid = SIZE / 2;
    const cells = body ?? [0, 1, 2].map((i) => mid * SIZE + mid - i);
    this.trail = [...cells].reverse();
    this.lens = this.trail.map(() => cells.length);
    this.foods = this.trail.map(() => -1);
    this.start = this.at;
    this.foods[this.at] = this.spawn();
  }

  /** 現在是第幾步（trail 的最後一格） */
  get at() {
    return this.trail.length - 1;
  }
  get head() {
    return this.trail[this.at];
  }
  get length() {
    return this.lens[this.at];
  }
  /** 盤面填滿時是 -1 */
  get food() {
    return this.foods[this.at];
  }
  get full() {
    return this.length === CELLS;
  }
  /** 頭上一步的方向 */
  get dir(): Dir {
    return dirBetween(this.trail[this.at - 1], this.head);
  }

  /** 從頭到尾 */
  body(at = this.at): number[] {
    const cells: number[] = [];
    for (let i = 0; i < this.lens[at]; i++) cells.push(this.trail[at - i]);
    return cells;
  }

  /** 走這個方向下一步會不會死。尾巴正要離開的那一格不算撞 */
  deadly(d: Dir): boolean {
    const to = neighbor(this.head, d);
    if (to < 0) return true;
    for (let i = 0; i < this.length - 1; i++) if (this.trail[this.at - i] === to) return true;
    return false;
  }

  /** 反方向當作沒按，繼續往前（模型看不到自己的行進方向，會這樣輸出） */
  resolve(d: Dir): Dir {
    return d === opposite(this.dir) ? this.dir : d;
  }

  step(wanted: Dir): StepResult {
    if (this.dead || this.full) return 'dead';
    const d = this.resolve(wanted);
    if (this.deadly(d)) {
      this.dead = true;
      return 'dead';
    }
    const ate = neighbor(this.head, d) === this.food;
    const food = this.food;
    this.trail.push(neighbor(this.head, d));
    this.lens.push(this.lens[this.lens.length - 1] + (ate ? 1 : 0));
    this.foods.push(food);
    if (!ate) return 'move';
    this.foods[this.at] = this.spawn();
    return this.full ? 'full' : 'eat';
  }

  /** 第 at 步時的那條蛇，另外一份，拿去試走不會動到現在這條 */
  past(at: number): Board {
    const twin = new Board(this.rng, this.body(at));
    twin.foods[twin.at] = this.foods[at];
    return twin;
  }

  /** 倒帶到第 at 步 */
  rewind(at: number) {
    this.trail.length = this.lens.length = this.foods.length = at + 1;
    this.dead = false;
  }

  private spawn(): number {
    const taken = new Set(this.body());
    const empty: number[] = [];
    for (let c = 0; c < CELLS; c++) if (!taken.has(c)) empty.push(c);
    return empty.length ? this.rng.pick(empty) : -1;
  }
}
