/**
 * 電腦怎麼養蛇。
 *
 * 想法：在地板上畫一條「每塊磚剛好走一次、最後接回自己」的迴路，蛇身永遠是迴路上連續的一段。
 * 照著迴路走，頭前面永遠是空的，尾巴永遠在更前面讓路，所以不會死；水果也一定在迴路上，
 * 所以一定吃得到。這兩件事合起來就是「保證填滿」。
 * 只照著走很笨（平均要繞半圈才吃到一顆），所以每一步都試著改寫還沒走到的那一段，把水果拉近：
 *   在 2×2 的磚上把兩條平行的邊換成另外兩條，迴路會斷成兩圈；再找另一個 2×2 接回來。
 *
 * 從人手上接過來的蛇不在任何迴路上，就先補出一條；補不出完整的就走比較小的圈（追尾巴，一樣不會死）；
 * 連尾巴都追不到，就在死巷裡拖時間，等身體讓出缺口。都不行就是真的沒救了。
 */
import type { Rng } from '@/lib/kit/rng';
import { CELLS, SIZE, dirBetween, neighbor, type Board, type Dir } from './board';

export type PlanKind =
  /** 迴路走遍全盤：接下來一定填得滿 */
  | 'cycle'
  /** 迴路沒走遍，但追得到尾巴：不會死，邊走邊找機會補完 */
  | 'loop'
  /** 被圍在死巷裡，拖到身體讓出缺口就能出來 */
  | 'squeeze';

export interface Plan {
  kind: PlanKind;
  /** 接下來要走的格子，不含頭 */
  path: number[];
  /** 走完 path 之後接著踩的：身體現在還占著，走到的時候尾巴已經讓開了 */
  beyond: number[];
  /** 照著走一定不會死。死巷裡會經過水果的不算：吃下去多一節，下一顆又可能掉在路上 */
  sure: boolean;
}

const NEIGHBORS: number[][] = Array.from({ length: CELLS }, (_, c) =>
  ([0, 1, 2, 3] as Dir[]).map((d) => neighbor(c, d)).filter((n) => n >= 0),
);
const adjacent = (a: number, b: number) => {
  const d = Math.abs(a - b);
  return d === SIZE || (d === 1 && ((a / SIZE) | 0) === ((b / SIZE) | 0));
};

export class Pilot {
  /** loop[0] 是頭，接著是 free 格空地，再來是尾巴一路接回脖子 */
  private loop: number[] = [];
  private free = 0;
  /** 正在走的那條死巷，不含頭；沒有就是空的 */
  private alley: number[] = [];
  private readonly rng: Rng;

  constructor(rng: Rng) {
    this.rng = rng;
  }

  /** 每一步都要重新問一次；null 是沒救了 */
  plan(board: Board): Plan | null {
    const body = board.body();
    const looped = this.follow(body) || this.adopt(body);
    if (!looped || this.loop.length < CELLS) {
      const last = this.finish(board, body);
      if (last) return { kind: 'cycle', path: last, beyond: [], sure: true };
    }
    if (!looped) {
      const path = this.squeeze(board, body);
      if (!path) return null;
      const beyond = body.slice(1, body.indexOf(path[path.length - 1])).reverse();
      return { kind: 'squeeze', path, beyond, sure: !path.includes(board.food) };
    }
    this.alley = [];
    if (this.loop.length < CELLS) {
      this.complete(body);
      this.flip(board.food, body.length);
    }
    this.shorten(board.food);
    // 填滿前最後一格走完之後沒有空地，下一步是尾巴
    const steps = Math.max(this.free, 1);
    return {
      kind: this.loop.length === CELLS ? 'cycle' : 'loop',
      path: this.loop.slice(1, steps + 1),
      beyond: this.loop.slice(steps + 1),
      sure: true,
    };
  }

  /** 下一步往哪走。沒救的時候也給一個能拖最久的方向 */
  next(board: Board): Dir {
    const plan = this.plan(board);
    if (plan) return dirBetween(board.head, plan.path[0]);
    const alive = ([0, 1, 2, 3] as Dir[]).filter((d) => !board.deadly(board.resolve(d)));
    return alive.length ? this.rng.pick(alive) : board.dir;
  }

  /** 蛇是直接擺在迴路的前 length 格上的，一開始就照這條走 */
  start(loop: readonly number[], length: number) {
    this.loop = [...loop.slice(length - 1), ...loop.slice(0, length - 1)];
    this.free = CELLS - length;
    this.alley = [];
  }

  /** 蛇被倒帶過，舊的迴路不能再用 */
  forget() {
    this.loop = [];
    this.alley = [];
  }

  /** 蛇如果照上次的迴路走了一步（或停在原地），把迴路轉過來接著用 */
  private follow(body: number[]): boolean {
    const n = this.loop.length;
    if (!n) return false;
    if (this.loop[0] !== body[0]) {
      if (this.loop[1] !== body[0]) return false;
      this.loop.push(this.loop.shift()!);
    }
    if (n < body.length) return false;
    for (let i = 0; i < body.length; i++) if (this.loop[(n - i) % n] !== body[i]) return false;
    this.free = n - body.length;
    return true;
  }

  /** 從蛇現在的樣子補出一條迴路。最少要能從頭走到尾巴 */
  private adopt(body: number[]): boolean {
    this.loop = [];
    let best: number[] | null = null;
    // 每次從不同的最短路開始往外撐，撐到走遍全盤就停
    for (let tries = 0; tries < 24; tries++) {
      const path = this.wayToTail(body);
      if (!path) return false;
      this.stretch(path, body);
      if (!best || path.length > best.length) best = path;
      if (best.length + body.length === CELLS) break;
    }
    this.setPath(best!, body);
    return true;
  }

  /**
   * 迴路還有漏掉的磚：把閒著的磚兩塊兩塊接進來，再試幾條別的走法。
   * 一直守著最長的那條會永遠繞同一圈，漏掉的磚永遠進不來，所以有時候要故意換一條短的，
   * 讓身體的形狀變一變（短的圈一樣追得到尾巴，不會死）。
   */
  private complete(body: number[]) {
    const path = this.loop.slice(1, this.free + 1);
    this.stretch(path, body);
    this.setPath(path, body);
    for (let tries = 0; tries < 12 && this.loop.length < CELLS; tries++) {
      const fresh = this.wayToTail(body)!;
      if (tries > 0 || this.rng.chance(0.7)) this.stretch(fresh, body);
      if (fresh.length > this.free || (tries === 0 && this.rng.chance(0.25))) this.setPath(fresh, body);
    }
  }

  /**
   * 只剩一塊、水果就在嘴邊：踩上去就滿了，不必管迴路。
   * 只剩兩塊相鄰的磚：先吃有水果的，下一顆只能長在另一塊。
   */
  private finish(board: Board, body: number[]): number[] | null {
    if (body.length < CELLS - 2 || !adjacent(body[0], board.food)) return null;
    if (body.length === CELLS - 1) return [board.food];
    const last = NEIGHBORS[board.food].find((n) => !body.includes(n));
    return last === undefined ? null : [board.food, last];
  }

  /**
   * 頭旁邊有漏掉的磚 u，而且 u 也貼著迴路上的第二格：改走 u，把原本的第一格換成漏掉的。
   * 整條身體占滿迴路時（沒有空地可以改寫）只剩這招能讓形狀繼續變。
   * 漏掉的磚要湊成相鄰的兩塊才接得回來，所以盡量往彼此靠近的方向翻。
   */
  private flip(food: number, length: number) {
    const { loop } = this;
    if (loop.length === CELLS) return;
    const missing: number[] = [];
    for (let c = 0; c < CELLS; c++) if (!loop.includes(c)) missing.push(c);
    for (const u of missing) {
      if (!adjacent(loop[0], u) || !adjacent(u, loop[2])) continue;
      // 吃到水果尾巴會晚一步走，迴路要多一格才不會撞上
      if (loop.length < length + (u === food ? 1 : 0)) continue;
      const near = (c: number) =>
        Math.min(...missing.map((m) => (m === u ? 99 : Math.abs((m % SIZE) - (c % SIZE)) + Math.abs(((m / SIZE) | 0) - ((c / SIZE) | 0)))));
      if (near(loop[1]) >= near(u) && !this.rng.chance(0.25)) continue;
      this.loop = [loop[0], u, ...loop.slice(2)];
      return;
    }
  }

  private setPath(path: number[], body: number[]) {
    this.free = path.length;
    this.loop = [body[0], ...path, ...body.slice(1).reverse()];
  }

  /** 頭到尾巴之間經過空地的一條路（隨機的最短路）；尾巴就在旁邊的話是空陣列 */
  private wayToTail(body: number[]): number[] | null {
    const head = body[0];
    const tail = body[body.length - 1];
    const from = new Int16Array(CELLS).fill(-1);
    for (const c of body) from[c] = -2;
    from[tail] = -1;
    const queue = [head];
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      for (const n of this.rng.shuffle(NEIGHBORS[c])) {
        if (from[n] !== -1) continue;
        // 只有兩節時尾巴就是脖子，不能直接往後走
        if (n === tail && c === head && body.length === 2) continue;
        from[n] = c;
        if (n === tail) {
          const path: number[] = [];
          for (let at = c; at !== head; at = from[at]) path.push(at);
          return path.reverse();
        }
        queue.push(n);
      }
    }
    return null;
  }

  /** 路旁邊有兩塊並排的空磚，就繞過去把它們包進來，直到沒有為止 */
  private stretch(path: number[], body: number[]) {
    const used = new Uint8Array(CELLS);
    for (const c of body) used[c] = 1;
    for (const c of path) used[c] = 1;
    const ends = [body[0], ...path, body[body.length - 1]];
    let grown = true;
    while (grown) {
      grown = false;
      const offset = Math.floor(this.rng.next() * ends.length);
      for (let k = 0; k < ends.length - 1; k++) {
        const i = (k + offset) % (ends.length - 1);
        const a = ends[i];
        const b = ends[i + 1];
        const side = Math.abs(a - b) === 1 ? SIZE : 1;
        for (const s of this.rng.chance(0.5) ? [side, -side] : [-side, side]) {
          const u = a + s;
          const v = b + s;
          if (u < 0 || v < 0 || u >= CELLS || v >= CELLS || !adjacent(a, u) || !adjacent(b, v)) continue;
          if (used[u] || used[v]) continue;
          used[u] = used[v] = 1;
          ends.splice(i + 1, 0, u, v);
          grown = true;
          break;
        }
      }
    }
    path.length = 0;
    for (let i = 1; i < ends.length - 1; i++) path.push(ends[i]);
  }

  /** 改寫還沒走到的那一段，讓水果更快到。只動空地上的邊，蛇身那段不能碰 */
  private shorten(food: number) {
    for (let round = 0; round < 8; round++) {
      const { loop, free } = this;
      const at = new Int16Array(CELLS).fill(-1);
      loop.forEach((c, i) => (at[c] = i));
      const goal = at[food];
      if (goal < 2) return;

      let best: { i: number; j: number; k: number; s: number; gain: number } | null = null;
      for (let i = 0; i < goal; i++) {
        for (const q of NEIGHBORS[loop[i]]) {
          // 拿掉 i→i+1 和 j→j+1，把 i+1…j 剪成自己一圈。水果要留在主迴路上
          const j = at[q] - 1;
          if (j <= i + 1 || j >= goal || !adjacent(loop[i + 1], loop[j])) continue;
          const gain = j - i;
          if (best && gain <= best.gain) continue;
          const merge = this.mergeSpot(at, i + 1, j, goal, free);
          if (merge) best = { i, j, ...merge, gain };
        }
      }
      if (!best) return;
      const { i, j, k, s } = best;
      const ring = loop.slice(i + 1, j + 1);
      const turned = [...ring.slice(s + 1), ...ring.slice(0, s + 1)];
      this.loop = [...loop.slice(0, i + 1), ...loop.slice(j + 1, k + 1), ...turned, ...loop.slice(k + 1)];
    }
  }

  /** 剪下來的那一圈（from…to）能接回水果後面的哪裡 */
  private mergeSpot(at: Int16Array, from: number, to: number, goal: number, free: number) {
    const { loop } = this;
    const size = to - from + 1;
    for (let k = goal; k <= free; k++) {
      for (const n of NEIGHBORS[loop[k]]) {
        const p = at[n];
        if (p < from || p > to) continue;
        // 主迴路 k→k+1 對上小圈的 s→s+1，方向相反，換邊之後才會是同一圈
        const s = (p - from - 1 + size) % size;
        if (adjacent(loop[from + s], loop[(k + 1) % loop.length])) return { k, s };
      }
    }
    return null;
  }

  /**
   * 死巷：找一條夠長的路，走到牆（自己的身體）讓開的時候剛好出去。
   * 第 j 節身體在 length − j 步之後離開；踩進剛讓出來的磚，前面就是尾巴，之後就是追尾巴。
   */
  private squeeze(board: Board, body: number[]): number[] | null {
    const { food } = board;
    if (this.alley[0] === body[0]) this.alley.shift();
    // 走到一半的路每次都要重驗：人會走開，路上也可能掉了新的水果。舊路沒清掉，就會把死局說成有救
    if (!opens(this.alley, body, food)) {
      // 不吃東西的路說到做到，先找；真的沒有才賭一條會經過水果的
      this.alley = this.dig(body, food, true) ?? this.dig(body, food, false) ?? [];
    }
    return this.alley.length ? [...this.alley] : null;
  }

  private dig(body: number[], food: number, fasting: boolean): number[] | null {
    const index = new Int16Array(CELLS).fill(-1);
    body.forEach((c, i) => (index[c] = i));
    const seen = new Uint8Array(CELLS);
    if (fasting) seen[food] = 1;
    const path: number[] = [];
    let budget = 6000;

    const walk = (c: number, steps: number, ate: number): boolean => {
      if (--budget < 0) return false;
      const options: { n: number; exits: number }[] = [];
      for (const n of NEIGHBORS[c]) {
        if (seen[n]) continue;
        const j = index[n];
        if (j >= 0) {
          // 頭本身（j=0）也是身體，但拖不到那麼久
          if (j > 0 && steps + 1 >= body.length - j + ate) {
            path.push(n);
            return true;
          }
          continue;
        }
        options.push({ n, exits: NEIGHBORS[n].filter((m) => index[m] < 0 && !seen[m]).length });
      }
      // 先走出口少的那邊（貼著牆），比較容易走出長的路
      options.sort((a, b) => a.exits - b.exits);
      for (const { n } of options) {
        seen[n] = 1;
        path.push(n);
        if (walk(n, steps + 1, ate + (n === food ? 1 : 0))) return true;
        path.pop();
        seen[n] = 0;
      }
      return false;
    };
    return walk(body[0], 0, 0) ? path : null;
  }
}

/** 這條死巷從頭的位置走過去通不通：中間都是空磚，最後一格踩上去時剛好讓開 */
function opens(path: readonly number[], body: readonly number[], food: number): boolean {
  let at = body[0];
  let ate = 0;
  for (const [i, c] of path.entries()) {
    if (!adjacent(at, c)) return false;
    const j = body.indexOf(c);
    if (j >= 0) return j > 0 && i + 1 >= body.length - j + ate;
    if (c === food) ate++;
    at = c;
  }
  return false;
}

/** 隨機的全盤迴路，用來直接擺出一條養到一半的蛇，不必真的從三節養起 */
export function randomLoop(rng: Rng): number[] {
  // 最左一直行往上走，其他地方左右來回
  let loop: number[] = [];
  for (let y = 0; y < SIZE; y++) {
    for (let i = 1; i < SIZE; i++) loop.push(y * SIZE + (y % 2 ? SIZE - i : i));
  }
  for (let y = SIZE - 1; y >= 0; y--) loop.push(y * SIZE);

  for (let left = 400; left > 0; left--) {
    // 起點每次換，等於隨機挑要拆的邊
    const turn = rng.int(0, CELLS - 1);
    loop = [...loop.slice(turn), ...loop.slice(0, turn)];
    const at = new Int16Array(CELLS);
    loop.forEach((c, i) => (at[c] = i));
    const cuts = NEIGHBORS[loop[0]]
      .map((q) => at[q] - 1)
      .filter((j) => j > 1 && j < CELLS - 1 && adjacent(loop[1], loop[j]));
    if (!cuts.length) continue;
    const j = rng.pick(cuts);
    const ring = loop.slice(1, j + 1);
    const rest = [loop[0], ...loop.slice(j + 1)];
    const spots: [number, number][] = [];
    for (let k = 0; k < rest.length; k++) {
      for (let s = 0; s < ring.length; s++) {
        if (adjacent(rest[k], ring[(s + 1) % ring.length]) && adjacent(rest[(k + 1) % rest.length], ring[s])) spots.push([k, s]);
      }
    }
    const [k, s] = rng.pick(spots);
    loop = [...rest.slice(0, k + 1), ...ring.slice(s + 1), ...ring.slice(0, s + 1), ...rest.slice(k + 1)];
  }
  return loop;
}
