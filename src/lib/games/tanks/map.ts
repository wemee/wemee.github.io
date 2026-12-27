import type { Rng } from '@/lib/kit/rng';
import { at, Cell, inside, DX, DY, MID, N, RULES, toWorld, type Teams } from './rules';

/** 主堡外圍那一圈，轟炸不能碰 */
export const ringOf = (): [number, number][] => [
  [MID - 1, N - 1], [MID + 1, N - 1], [MID - 1, N - 2], [MID, N - 2], [MID + 1, N - 2],
];

/**
 * 隨機地圖。每放一塊就同時放到所有隊伍的對應位置，所以對稱是做出來的，不是檢查出來的。
 */
export function makeMap(rng: Rng, teams: Teams, gate = false): number[] {
  for (;;) {
    const cells = tryMap(rng, teams, gate);
    if (connected(cells)) return cells;
  }
}

function tryMap(rng: Rng, teams: Teams, gate: boolean): number[] {
  const cells = new Array<number>(N * N).fill(Cell.Empty);
  const put = (x: number, y: number, cell: Cell) => {
    for (let t = 0; t < teams; t++) {
      const [wx, wy] = toWorld(teams, t, x, y);
      cells[at(wx, wy)] = cell;
    }
  };
  const block = (cell: Cell, wide: [number, number], tall: [number, number]) => {
    const w = rng.int(...wide);
    const h = rng.int(...tall);
    const x0 = rng.int(0, N - w);
    const y0 = rng.int(MID, N - 1 - h);
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(x, y, cell);
  };

  for (let i = 0; i < 5; i++) block(Cell.Grass, [2, 4], [2, 3]);
  for (let i = 0; i < 9; i++) block(Cell.Brick, [1, 2], [2, 4]);
  for (let i = 0; i < 6; i++) block(Cell.Brick, [2, 5], [1, 1]);
  for (let i = 0; i < 4; i++) block(Cell.Steel, [1, 2], [1, 1]);

  // 兩座主堡在同一條直線上，中線一定要有鋼牆擋著，不能從遠處直射
  const shield = rng.int(MID + 1, N - 6);
  for (let x = MID - 1; x <= MID + 1; x++) put(x, shield, x === MID || rng.chance(0.4) ? Cell.Steel : Cell.Brick);

  // 出生點四周留空，才不會一開場就卡住
  for (const x of RULES.spawns) {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 0; dy++) put(x + dx, N - 1 + dy, Cell.Empty);
  }
  for (const [x, y] of ringOf()) put(x, y, gate && x !== MID ? Cell.Steel : Cell.Brick);
  // 主堡磚牆的正前方不能是鋼牆，不然從正面打不進去
  if (cells[at(MID, N - 3)] === Cell.Steel) put(MID, N - 3, Cell.Empty);
  put(MID, N - 1, Cell.Base);
  return cells;
}

/** 磚牆打得穿，所以只看鋼牆有沒有把哪一塊封死 */
function connected(cells: number[]): boolean {
  const open = (i: number) => cells[i] !== Cell.Steel;
  const seen = new Set<number>([at(MID, N - 1)]);
  const queue = [...seen];
  while (queue.length) {
    const i = queue.pop()!;
    for (let d = 0; d < 4; d++) {
      const x = (i % N) + DX[d];
      const y = Math.floor(i / N) + DY[d];
      if (inside(x, y) && open(at(x, y)) && !seen.has(at(x, y))) {
        seen.add(at(x, y));
        queue.push(at(x, y));
      }
    }
  }
  return seen.size === cells.filter((_, i) => open(i)).length;
}
