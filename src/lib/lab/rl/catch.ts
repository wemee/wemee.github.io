/**
 * 接水果（notebook 07 的 CatchEnv，規則一樣）。
 *   let g = resetCatch(5, rng);  const r = stepCatch(g, action, rng);   // action：0 左、1 不動、2 右；g 直接改
 */
import type { Rng } from '@/lib/kit/rng';

export interface Catch {
  grid: number;
  paddle: number;
  x: number;
  y: number;
}

export const resetCatch = (grid: number, rng: Rng): Catch => ({ grid, paddle: grid >> 1, x: rng.int(0, grid - 1), y: grid - 1 });

/** 回傳這一步的獎勵：接到 1、漏接 −1、還沒落地 0 */
export function stepCatch(g: Catch, action: number, rng: Rng): number {
  g.paddle = Math.max(0, Math.min(g.grid - 1, g.paddle + action - 1));
  g.y--;
  if (g.y > 0) return 0;
  const reward = g.paddle === g.x ? 1 : -1;
  g.x = rng.int(0, g.grid - 1);
  g.y = g.grid - 1;
  return reward;
}

/** 觀察裡有哪幾個數字 */
export interface Eyes {
  paddle: boolean;
  x: boolean;
  y: boolean;
}

/** 看得到的東西一樣，動作就一定一樣：沒有記憶的策略就是這張表 */
export type Habit = Uint8Array;
const key = (grid: number, eyes: Eyes, paddle: number, x: number, y: number) =>
  ((eyes.paddle ? paddle : 0) * grid + (eyes.x ? x : 0)) * grid + (eyes.y ? y : 0);
export const act = (h: Habit, eyes: Eyes, g: Catch) => h[key(g.grid, eyes, g.paddle, g.x, g.y)];

/** 照這個策略一直玩下去，長期接得到幾成（精確值）。水果落在哪是平均的，所以只要追木板停在每一格的機率 */
export function catchRate(h: Habit, eyes: Eyes, grid: number): number {
  // land[p][x]：木板從 p 出發、水果在 x，落地時木板在哪
  const land = (p: number, x: number) => {
    for (let y = grid - 1; y > 0; y--) p = Math.max(0, Math.min(grid - 1, p + h[key(grid, eyes, p, x, y)] - 1));
    return p;
  };
  let at = new Float64Array(grid);
  at[grid >> 1] = 1;
  let rate = 0;
  // 有的策略會兩邊輪流停，所以取後半段的平均
  for (let n = 0; n < 200; n++) {
    const next = new Float64Array(grid);
    let caught = 0;
    for (let p = 0; p < grid; p++) {
      if (!at[p]) continue;
      for (let x = 0; x < grid; x++) {
        const end = land(p, x);
        next[end] += at[p] / grid;
        if (end === x) caught += at[p] / grid;
      }
    }
    at = next;
    if (n >= 100) rate += caught / 100;
  }
  return rate;
}

/** 只給 fruit_x、fruit_y：先往一邊走到底撞牆，再往回數步。直的是 fruit_x 0～4，橫的是 fruit_y 1～4 */
const BLIND = ['0000', '2000', '0022', '0222', '2222'];

/**
 * 只看得到這幾個數字時，沒有記憶的 agent 最好的打法（grid 5）。
 * rl.test.ts 用窮舉式的改良法重找一次，確定找不到更好的。
 */
export function policyFor(eyes: Eyes, grid = 5): Habit {
  const h: Habit = new Uint8Array(grid ** 3).fill(1);
  if (!eyes.x) return h; // 不知道水果在哪一行，去哪都一樣
  for (let paddle = 0; paddle < grid; paddle++)
    for (let x = 0; x < grid; x++)
      for (let y = 0; y < grid; y++) {
        const from = eyes.paddle ? paddle : grid >> 1;
        h[key(grid, eyes, paddle, x, y)] = !eyes.paddle && eyes.y ? Number(BLIND[x][Math.max(0, y - 1)]) : 1 + Math.sign(x - from);
      }
  return h;
}
