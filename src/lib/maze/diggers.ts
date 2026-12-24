/**
 * 十種挖法。每一種都是 generator，挖一步 yield 一次，畫面才看得到它怎麼挖；
 * 不看過程就用 digAll() 一口氣挖完。邏輯沿用舊版，兩處不同：
 *   - Aldous-Broder 拿掉步數上限（舊版偶爾會留下挖不到的格子）
 *   - 亂數從外面傳進來，同一個種子挖出同一張
 */
import { createRng, type Rng } from '@/lib/kit/rng';
import { DIRS, E, N, S, close, emptyMaze, neighbor, open, type Dir, type Maze } from './maze';

export const DIGGER_IDS = [
  'dfs', 'prim', 'division', 'kruskal', 'wilson', 'hunt-kill', 'eller', 'sidewinder', 'aldous', 'growing',
] as const;
export type DiggerId = (typeof DIGGER_IDS)[number];

export interface Dig {
  maze: Maze;
  /** 正在挖的格子 */
  heads: number[];
  /** 0 沒事；1 還在它的名單上（之後可能回來挖）；2 只是走過、還沒真的挖 */
  mark: Uint8Array;
  /** 走了幾步（含沒挖到東西的） */
  steps: number;
}

type Work = Generator<void, void, void>;
type Digger = (dig: Dig, rng: Rng, newest: number) => Work;

const inside = (m: Maze, c: number): Dir[] => DIRS.filter((d) => neighbor(m, c, d) >= 0);
const other = (m: Maze, c: number, seen: Uint8Array, value: 0 | 1): Dir[] =>
  DIRS.filter((d) => {
    const n = neighbor(m, c, d);
    return n >= 0 && seen[n] === value;
  });

function* dfs(dig: Dig, rng: Rng): Work {
  const { maze: m, mark } = dig;
  const seen = new Uint8Array(m.cells.length);
  const stack = [rng.int(0, seen.length - 1)];
  seen[stack[0]] = mark[stack[0]] = 1;
  while (stack.length) {
    const c = stack[stack.length - 1];
    const ways = other(m, c, seen, 0);
    if (ways.length) {
      const d = rng.pick(ways);
      const to = neighbor(m, c, d);
      open(m, c, d);
      seen[to] = mark[to] = 1;
      stack.push(to);
      dig.heads = [to];
    } else {
      mark[c] = 0;
      stack.pop();
      dig.heads = [c];
    }
    yield;
  }
}

function* prim(dig: Dig, rng: Rng): Work {
  const { maze: m, mark } = dig;
  const seen = new Uint8Array(m.cells.length);
  const walls: [number, Dir][] = [];
  const add = (c: number) => {
    seen[c] = 1;
    mark[c] = 0;
    for (const d of other(m, c, seen, 0)) {
      walls.push([c, d]);
      mark[neighbor(m, c, d)] = 2;
    }
  };
  add(rng.int(0, seen.length - 1));
  while (walls.length) {
    const i = rng.int(0, walls.length - 1);
    const [c, d] = walls[i];
    walls[i] = walls[walls.length - 1];
    walls.pop();
    const to = neighbor(m, c, d);
    if (seen[to]) continue;
    open(m, c, d);
    add(to);
    dig.heads = [to];
    yield;
  }
}

function* division(dig: Dig, rng: Rng): Work {
  const { maze: m } = dig;
  for (let c = 0; c < m.cells.length; c++) for (const d of inside(m, c)) m.cells[c] |= d;
  yield;
  const rooms = [{ x: 0, y: 0, w: m.w, h: m.h }];
  while (rooms.length) {
    const { x, y, w, h } = rooms.pop()!;
    if (w < 2 || h < 2) continue;
    const flat = w === h ? rng.chance(0.5) : w < h;
    const cut = rng.int(0, (flat ? h : w) - 2);
    const door = rng.int(0, (flat ? w : h) - 1);
    for (let i = 0; i < (flat ? w : h); i++) {
      if (i === door) continue;
      const c = flat ? (y + cut) * m.w + x + i : (y + i) * m.w + x + cut;
      close(m, c, flat ? S : E);
      dig.heads = [c];
      yield;
    }
    if (flat) rooms.push({ x, y, w, h: cut + 1 }, { x, y: y + cut + 1, w, h: h - cut - 1 });
    else rooms.push({ x, y, w: cut + 1, h }, { x: x + cut + 1, y, w: w - cut - 1, h });
  }
}

function* kruskal(dig: Dig, rng: Rng): Work {
  const { maze: m } = dig;
  const parent = Int32Array.from(m.cells.keys());
  const find = (c: number) => {
    while (parent[c] !== c) c = parent[c] = parent[parent[c]];
    return c;
  };
  const walls: [number, Dir][] = [];
  for (const c of m.cells.keys()) for (const d of [E, S] as const) if (neighbor(m, c, d) >= 0) walls.push([c, d]);
  for (const [c, d] of rng.shuffle(walls)) {
    const a = find(c);
    const b = find(neighbor(m, c, d));
    if (a === b) continue;
    parent[a] = b;
    open(m, c, d);
    dig.heads = [c];
    yield;
  }
}

function* wilson(dig: Dig, rng: Rng): Work {
  const { maze: m, mark } = dig;
  const seen = new Uint8Array(m.cells.length);
  const way = new Uint8Array(m.cells.length);
  seen[rng.int(0, seen.length - 1)] = 1;
  for (const start of rng.shuffle([...m.cells.keys()])) {
    if (seen[start]) continue;
    // 亂走，直到碰到已經挖好的地方。繞回自己走過的格子，那一圈就擦掉
    const trail = [start];
    mark[start] = 2;
    while (!seen[trail[trail.length - 1]]) {
      const c = trail[trail.length - 1];
      const d = rng.pick(inside(m, c));
      const to = neighbor(m, c, d);
      way[c] = d;
      if (mark[to] === 2) while (trail[trail.length - 1] !== to) mark[trail.pop()!] = 0;
      else {
        trail.push(to);
        if (!seen[to]) mark[to] = 2;
      }
      dig.heads = [to];
      yield;
    }
    for (const c of trail) {
      if (seen[c]) break;
      open(m, c, way[c] as Dir);
      seen[c] = 1;
      mark[c] = 0;
      dig.heads = [c];
      yield;
    }
  }
}

function* huntAndKill(dig: Dig, rng: Rng): Work {
  const { maze: m, mark } = dig;
  const seen = new Uint8Array(m.cells.length);
  let c = rng.int(0, seen.length - 1);
  // 掃描線從上面掃下來；上面的列一旦挖滿就不會再有空格，從那裡接著掃就好
  let full = 0;
  seen[c] = 1;
  hunt: while (true) {
    let ways: Dir[];
    while ((ways = other(m, c, seen, 0)).length) {
      const d = rng.pick(ways);
      open(m, c, d);
      c = neighbor(m, c, d);
      seen[c] = 1;
      dig.heads = [c];
      yield;
    }
    for (let y = full; y < m.h; y++) {
      const row = y * m.w;
      let holes = false;
      mark.fill(1, row, row + m.w);
      for (let x = 0; x < m.w; x++) {
        if (seen[row + x]) continue;
        holes = true;
        ways = other(m, row + x, seen, 1);
        if (!ways.length) continue;
        c = row + x;
        open(m, c, rng.pick(ways));
        seen[c] = 1;
        dig.heads = [c];
        yield;
        mark.fill(0, row, row + m.w);
        continue hunt;
      }
      dig.heads = [];
      yield;
      mark.fill(0, row, row + m.w);
      if (!holes && y === full) full++;
    }
    return;
  }
}

function* eller(dig: Dig, rng: Rng): Work {
  const { maze: m, mark } = dig;
  let sets = Array.from({ length: m.w }, (_, x) => x);
  let next = m.w;
  for (let y = 0; y < m.h; y++) {
    const row = y * m.w;
    const last = y === m.h - 1;
    mark.fill(1, row, row + m.w);
    for (let x = 0; x < m.w - 1; x++) {
      if (sets[x] === sets[x + 1] || !(last || rng.chance(0.5))) continue;
      const gone = sets[x + 1];
      sets = sets.map((s) => (s === gone ? sets[x] : s));
      open(m, row + x, E);
      dig.heads = [row + x];
      yield;
    }
    if (!last) {
      const groups = new Map<number, number[]>();
      sets.forEach((s, x) => groups.set(s, [...(groups.get(s) ?? []), x]));
      // 每一群至少留一個洞往下，不然下一列就和它斷了
      const down = new Set([...groups.values()].flatMap((xs) => rng.shuffle(xs).filter((_, i) => i === 0 || rng.chance(0.5))));
      for (let x = 0; x < m.w; x++) {
        if (!down.has(x)) {
          sets[x] = next++;
          continue;
        }
        open(m, row + x, S);
        dig.heads = [row + x];
        yield;
      }
    }
    mark.fill(0, row, row + m.w);
  }
}

function* sidewinder(dig: Dig, rng: Rng): Work {
  const { maze: m, mark } = dig;
  for (let y = 0; y < m.h; y++) {
    const row = y * m.w;
    let start = 0;
    for (let x = 0; x < m.w; x++) {
      const c = row + x;
      mark[c] = 1;
      dig.heads = [c];
      if (x < m.w - 1 && (y === 0 || rng.chance(0.5))) {
        open(m, c, E);
        yield;
        continue;
      }
      if (y > 0) {
        const up = row + rng.int(start, x);
        open(m, up, N);
        dig.heads = [up];
        yield;
      }
      mark.fill(0, row + start, c + 1);
      start = x + 1;
    }
  }
}

function* aldousBroder(dig: Dig, rng: Rng): Work {
  const { maze: m } = dig;
  const seen = new Uint8Array(m.cells.length);
  let c = rng.int(0, seen.length - 1);
  let left = seen.length - 1;
  seen[c] = 1;
  while (left) {
    const d = rng.pick(inside(m, c));
    const to = neighbor(m, c, d);
    if (!seen[to]) {
      open(m, c, d);
      seen[to] = 1;
      left--;
    }
    c = to;
    dig.heads = [c];
    yield;
  }
}

function* growing(dig: Dig, rng: Rng, newest: number): Work {
  const { maze: m, mark } = dig;
  const seen = new Uint8Array(m.cells.length);
  const list = [rng.int(0, seen.length - 1)];
  seen[list[0]] = mark[list[0]] = 1;
  while (list.length) {
    const i = rng.chance(newest) ? list.length - 1 : rng.int(0, list.length - 1);
    const c = list[i];
    const ways = other(m, c, seen, 0);
    if (ways.length) {
      const d = rng.pick(ways);
      const to = neighbor(m, c, d);
      open(m, c, d);
      seen[to] = mark[to] = 1;
      list.push(to);
      dig.heads = [to];
    } else {
      mark[c] = 0;
      list.splice(i, 1);
      dig.heads = [c];
    }
    yield;
  }
}

const DIGGERS: Record<DiggerId, Digger> = {
  dfs, prim, division, kruskal, wilson, 'hunt-kill': huntAndKill, eller, sidewinder, aldous: aldousBroder, growing,
};

export interface DigOptions {
  rng?: Rng;
  /** 只給 growing 用：0 每次隨便挑一格（像 Prim），1 永遠挑最新的（就是 DFS） */
  newest?: number;
}

export interface Job {
  readonly dig: Dig;
  readonly done: boolean;
  /** 往前挖 n 步，回傳挖完了沒 */
  advance(n: number): boolean;
}

export function startDig(id: DiggerId, w: number, h: number, { rng = createRng(), newest = 0.5 }: DigOptions = {}): Job {
  const dig: Dig = { maze: emptyMaze(w, h), heads: [], mark: new Uint8Array(w * h), steps: 0 };
  const work = DIGGERS[id](dig, rng, newest);
  let done = false;
  return {
    dig,
    get done() {
      return done;
    },
    advance(n) {
      while (!done && n-- > 0) {
        if (work.next().done) {
          done = true;
          dig.heads = [];
        } else dig.steps++;
      }
      return done;
    },
  };
}

export function digAll(id: DiggerId, w: number, h: number, options?: DigOptions): Dig {
  const job = startDig(id, w, h, options);
  job.advance(Infinity);
  return job.dig;
}
