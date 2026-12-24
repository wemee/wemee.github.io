import { describe, expect, test } from 'vitest';
import { SnakeGameCore, type SnakeAction } from '@/lib/games/SnakeGameCore';
import { createRng, type Rng } from '@/lib/kit/rng';
import { Board, CELLS, SIZE, dirBetween, neighbor, opposite, xOf, yOf, type Dir } from './board';
import { drawChalk, headEdge, pointAt, spineOf, tailAt, type Pose } from './body';
import { decodePath, encodePath } from './keepsake';
import { Pilot, randomLoop } from './pilot';
import { rescues } from './testkit';

const DIRS: Dir[] = [0, 1, 2, 3];

describe('規則', () => {
  test('和模型訓練時的 SnakeGameCore 逐步相同', () => {
    for (let seed = 0; seed < 8; seed++) {
      const rng = createRng(seed);
      const board = new Board(rng);
      const core = new SnakeGameCore({ gridWidth: SIZE, gridHeight: SIZE, maxSteps: Infinity });
      const same = () => {
        // 舊 Core 用 Math.random 放水果，換成同一顆才能比
        (core as any).food = { x: xOf(board.food), y: yOf(board.food) };
        const s = core.getState();
        const mine = `${board.body()}|${board.dead}`;
        const theirs = `${s.snake.map((p) => p.y * SIZE + p.x)}|${s.gameOver}`;
        if (mine !== theirs) expect(mine).toBe(theirs);
      };
      same();
      const pilot = new Pilot(rng);
      for (let i = 0; i < 400 && !board.dead && !board.full; i++) {
        const action = (rng.chance(0.9) ? pilot.next(board) : rng.int(0, 3)) as Dir;
        board.step(action);
        core.step(action as SnakeAction);
        if (!board.full) same();
      }
    }
  });

  test('倒帶之後和那一步一模一樣', () => {
    const rng = createRng(5);
    const board = new Board(rng);
    const pilot = new Pilot(rng);
    for (let i = 0; i < 200; i++) board.step(pilot.next(board));
    const at = board.at;
    const [body, food] = [board.body(), board.food];
    for (let i = 0; i < 60; i++) board.step(pilot.next(board));
    board.rewind(at);
    expect([board.body(), board.food, board.dead]).toEqual([body, food, false]);
  });
});

describe('電腦', () => {
  test('從三節養起，每一局都填滿', () => {
    for (let seed = 0; seed < 4; seed++) {
      const rng = createRng(seed);
      const board = new Board(rng);
      const pilot = new Pilot(rng);
      while (!board.full && !board.dead && board.at < 6000) board.step(pilot.next(board));
      expect(board.full).toBe(true);
    }
  });

  test('最後一顆就在嘴邊：尾巴不在旁邊也一定有救', () => {
    // 左右來回走完全盤，頭尾不相鄰，所以接不成迴路
    const snake = Array.from({ length: CELLS }, (_, i) => (((i / SIZE) | 0) % 2 ? i - (i % SIZE) + SIZE - 1 - (i % SIZE) : i));
    for (const left of [1, 2]) {
      // 剩兩塊的時候，水果有一半機會掉在比較遠的那塊，那種不算
      const board = [0, 1, 2, 3, 4, 5].map((seed) => new Board(createRng(seed), snake.slice(0, CELLS - left).reverse())).find((b) => b.food === snake[CELLS - left])!;
      const pilot = new Pilot(createRng(1));
      for (let i = 0; i < left; i++) {
        const plan = pilot.plan(board);
        expect(plan?.sure).toBe(true);
        board.step(dirBetween(board.head, plan!.path[0]));
      }
      expect(board.full).toBe(true);
    }
  });

  test('隨機迴路真的走遍全盤，而且接得回來', () => {
    for (let seed = 0; seed < 10; seed++) {
      const loop = randomLoop(createRng(seed));
      expect(new Set(loop).size).toBe(CELLS);
      expect(loop.every((c, i) => DIRS.some((d) => neighbor(c, d) === loop[(i + 1) % CELLS]))).toBe(true);
    }
  });
});

describe('倒帶', () => {
  test.each(['floor', 'classic'] as const)('%s：倒回去的地方一定有路，還給電腦就不會再死', (mode) => {
    const { deaths, hopeless, computerDeaths } = rescues(mode, mode === 'floor' ? 12 : 5);
    expect(deaths).toBeGreaterThan(20);
    expect(hopeless).toBe(0);
    expect(computerDeaths).toBe(0);
  });

  test('說有救，照著走就真的走得出來。離開死巷繞三步又踩回舊路，也不能拿舊的路來說', () => {
    let [alleys, detours] = [0, 0];
    /** 照著電腦給的路走完，活著嗎 */
    const survives = (board: Board, path: number[]) => {
      const twin = board.past(board.at);
      for (const c of path) if (!twin.full) twin.step(dirBetween(twin.head, c));
      return !twin.dead;
    };
    for (let seed = 0; seed < 90 && detours < 40; seed++) {
      const rng = createRng(`alley${seed}`);
      const board = new Board(rng, randomLoop(rng).slice(0, 45).reverse());
      const pilot = new Pilot(rng);
      for (let i = 0; i < 60; i++) {
        const plan = pilot.plan(board);
        if (plan?.sure) expect(survives(board, plan.path)).toBe(true);
        if (!plan) expect(new Pilot(rng).plan(board)).toBeNull();
        if (plan?.kind === 'squeeze') {
          alleys++;
          // 站在原地再問一次，答案要一樣
          expect(pilot.plan(board)).toEqual(plan);
          for (const d of DIRS) for (const side of DIRS) {
            // 往旁邊、往前、再回來，剛好踩在電腦原本要走的第一格
            const twin = board.past(board.at);
            const walker = new Pilot(rng);
            walker.plan(twin);
            let now = null;
            for (const s of [side, d, opposite(side)]) {
              twin.step(s);
              if (!twin.dead) now = walker.plan(twin);
            }
            if (twin.dead || twin.head !== plan.path[0]) continue;
            detours++;
            if (now?.sure) expect(survives(twin, now.path)).toBe(true);
          }
        }
        const ok = DIRS.filter((d) => board.resolve(d) === d && !board.deadly(d));
        if (!ok.length) break;
        board.step(rng.pick(ok));
      }
    }
    expect(alleys).toBeGreaterThan(20);
    expect(detours).toBeGreaterThanOrEqual(40);
  });
});

test('畫面上的頭和尾巴是連續滑動的，轉彎、吃水果都不會跳', () => {
  const rng: Rng = createRng(9);
  const board = new Board(rng);
  const pilot = new Pilot(rng);
  const FRAME = 0.05;
  let last: { head: { x: number; y: number }; tail: number } | null = null;
  let [headJump, tailJump, tailBack] = [0, 0, 0];
  for (let i = 0; i < 500; i++) {
    const base = board.at;
    const intent = pilot.next(board);
    for (let f = 0; f < 1; f += FRAME) {
      // 走到三成才寫進規則，前後兩種狀態畫出來要一樣
      if (f >= 0.3 && board.at === base) board.step(intent);
      const pose: Pose = { board, d: base + f, intent, bend: 1 };
      const head = pointAt(pose, pose.d);
      const tail = tailAt(pose);
      if (last) {
        headJump = Math.max(headJump, Math.hypot(head.x - last.head.x, head.y - last.head.y));
        tailJump = Math.max(tailJump, tail - last.tail);
        tailBack = Math.max(tailBack, last.tail - tail);
      }
      last = { head, tail };
    }
  }
  expect(headJump).toBeLessThan(FRAME * 1.1);
  expect(tailJump).toBeLessThan(FRAME * 1.1);
  expect(tailBack).toBeLessThan(1e-6);
});

test('頭和脖子是同一條輪廓：轉彎的每一格、改方向到一半、剛吞下水果都不會錯開', () => {
  const toSegment = (x: number, y: number, a: number[], b: number[]) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
  };
  const rng = createRng(4);
  const board = new Board(rng, randomLoop(rng).slice(0, 40).reverse());
  const pilot = new Pilot(rng);
  let [apart, gap] = [0, 0];
  for (let i = 0; i < 24; i++) {
    const base = board.at;
    const intent = pilot.next(board);
    for (let f = 0; f < 1; f += 0.2) {
      if (f >= 0.3 && board.at === base) board.step(intent);
      for (const bend of [0.4, 1]) for (const lumps of [[], [0.5]]) {
        const pose: Pose = { board, d: base + f, intent, bend };
        const edge = headEdge(pose, lumps, 0);
        const sp = spineOf(pose, lumps);
        const side = (k: number) => Array.from({ length: 9 }, (_, n) => [sp.x[n] + sp.nx[n] * sp.r[n] * k, sp.y[n] + sp.ny[n] * sp.r[n] * k]);
        const body = [side(1), side(-1)];
        edge.forEach((e, n) => {
          if (n) gap = Math.max(gap, Math.hypot(e.x - edge[n - 1].x, e.y - edge[n - 1].y));
          // 頭的後半段每一點都要壓在身體的邊上
          if (e.u < 0) apart = Math.max(apart, Math.min(...body.flatMap((line) => line.slice(1).map((b, m) => toSegment(e.x, e.y, line[m], b)))));
        });
      }
    }
  }
  expect(apart).toBeLessThan(0.02);
  expect(gap).toBeLessThan(0.15);
});

test('粉筆線一直待在盤面裡，不會在轉角射出去', () => {
  // 記下每一段弧真正畫到哪裡：切點離轉角多遠 = 半徑 / tan(夾角的一半)
  let [x, y, worst] = [0, 0, 0];
  const ctx = {
    save() {}, restore() {}, beginPath() {}, stroke() {}, setLineDash() {},
    moveTo: (a: number, b: number) => ([x, y] = [a, b]),
    lineTo: (a: number, b: number) => ([x, y] = [a, b]),
    arcTo(x1: number, y1: number, x2: number, y2: number, radius: number) {
      const turn = Math.abs(Math.atan2((x - x1) * (y2 - y1) - (y - y1) * (x2 - x1), (x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)));
      const reach = radius / Math.tan(turn / 2);
      worst = Math.max(worst, reach);
      const len = Math.hypot(x2 - x1, y2 - y1);
      [x, y] = [x1 + ((x2 - x1) / len) * reach, y1 + ((y2 - y1) / len) * reach];
    },
  } as unknown as CanvasRenderingContext2D;
  for (let seed = 0; seed < 3; seed++) {
    const rng = createRng(seed);
    const board = new Board(rng, randomLoop(rng).slice(0, 70).reverse());
    const pilot = new Pilot(rng);
    for (let i = 0; i < 160; i++) {
      const base = board.at;
      const { path } = pilot.plan(board)!;
      const intent = pilot.next(board);
      for (let f = 0; f < 1; f += 0.1) {
        if (f >= 0.3 && board.at === base) board.step(intent);
        if (board.full) break;
        drawChalk(ctx, { board, d: base + f, intent, bend: 1 }, path, 1);
      }
      if (board.full) break;
    }
  }
  expect(worst).toBeLessThan(1.2);
});

test('花磚存檔：走得回來，壞掉的不會炸', () => {
  const body = randomLoop(createRng(2));
  expect(decodePath(encodePath(body))).toEqual(body);
  for (const bad of ['', '5:333', `0:${'3'.repeat(99)}`, `0:${'32'.repeat(49)}3`, '{"a":1}']) expect(decodePath(bad)).toBeNull();
});
