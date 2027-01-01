/**
 * 四條口令。全部是純函式：只看現在大家站在哪一格，不記得過去，也不知道同事拿到什麼口令
 * （只有「包另一頭」會看一眼同事站哪）。
 *
 * 精神照 1980 年原版：瞄準一格、選直線距離最近的那條路、不准掉頭，就這樣。
 * 原版「客人往上走時，前方會多偏左四格」是當年的程式錯誤，這裡不重現。
 */
import { back, type Grid } from './maps';
import { STEP, type Clerk, type ClerkId, type Dir, type Order, type Spot } from './types';

/** 堵前面：瞄準前方幾格 */
export const AHEAD = 4;
/** 包另一頭：線的中點在客人前方幾格 */
export const PIVOT = 2;
/** 遠追近閃：直線距離「超過」這麼多格才追 */
export const SHY = 8;
/** path 最多往前推幾格 */
export const FORESIGHT = 12;

/** 瞄準時要知道的同事：站哪一格、拿什麼口令 */
export interface Mate extends Spot { id: ClerkId; order: Order }
export interface Aim { target: Spot; via: Clerk['via'] }

const gap = (a: Spot, b: Spot) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

/**
 * 「包另一頭」從誰身上拉線：離客人最近的同事，有人在「盯著他」就優先找他。
 * 只有肉乾姐拿 chase 的正式關卡裡，這就等於原版的「從紅鬼拉線」。
 * 一樣近就照出場順序；沒有別的同事上班就回 null。
 */
export function anchor(me: ClerkId, shopper: Spot, team: readonly Mate[]): Mate | null {
  let best: Mate | null = null;
  for (const mate of team) {
    if (mate.id === me) continue;
    const eager = mate.order === 'chase';
    if (best && best.order === 'chase' && !eager) continue;
    if (!best || (eager && best.order !== 'chase') || gap(mate, shopper) < gap(best, shopper)) best = mate;
  }
  return best;
}

/** 這條口令現在瞄準哪一格。座標都用整數格；結果可能在牆裡或地圖外，那就是他們笨的地方 */
export function aim(order: Order, me: Mate, shopper: Spot & { dir: Dir }, team: readonly Mate[], stall: Spot): Aim {
  const ahead = (n: number): Spot => ({ x: shopper.x + STEP[shopper.dir].x * n, y: shopper.y + STEP[shopper.dir].y * n });
  const here: Spot = { x: shopper.x, y: shopper.y };
  if (order === 'ahead') return { target: ahead(AHEAD), via: null };
  if (order === 'shy') return { target: gap(me, here) > SHY * SHY ? here : stall, via: null };
  if (order === 'flank') {
    const from = anchor(me.id, here, team);
    if (from) {
      const mid = ahead(PIVOT);
      return { target: { x: 2 * mid.x - from.x, y: 2 * mid.y - from.y }, via: { from: { x: from.x, y: from.y }, mid } };
    }
  }
  return { target: here, via: null };
}

/** 從 cell 出去要走哪邊：不回頭，選踏出去那格離瞄準點直線最近的；一樣近就上、左、下、右 */
export function pick(grid: Pick<Grid, 'next' | 'xs' | 'ys'>, cell: number, heading: Dir, target: Spot): Dir {
  const no = back(heading);
  let best = no;
  let least = Infinity;
  for (let d = 0; d < 4; d++) {
    const to = grid.next[cell * 4 + d];
    if (to < 0 || d === no) continue;
    const far = (grid.xs[to] - target.x) ** 2 + (grid.ys[to] - target.y) ** 2;
    if (far < least) {
      least = far;
      best = d as Dir;
    }
  }
  return best;
}

/** 瞄準點不動的話，他接下來會走的格子：從正要踏進的那格開始，最多 12 格，走到瞄準點就停 */
export function forecast(grid: Grid, cell: number, dir: Dir, out: Dir, target: Spot): Spot[] {
  const path: Spot[] = [];
  let at = grid.next[cell * 4 + dir];
  let heading = dir;
  let turn = out;
  while (at >= 0 && path.length < FORESIGHT) {
    const spot = grid.spot(at);
    path.push(spot);
    if (spot.x === target.x && spot.y === target.y) break;
    heading = turn;
    at = grid.next[at * 4 + heading];
    if (at >= 0) turn = pick(grid, at, heading, target);
  }
  return path;
}
