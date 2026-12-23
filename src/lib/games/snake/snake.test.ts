import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { SnakeGameCore, type SnakeAction } from '@/lib/games/SnakeGameCore';
import { createRng, type Rng } from '@/lib/kit/rng';
import { Board, CELLS, SIZE, neighbor, xOf, yOf, type Dir } from './board';
import { drawChalk, pointAt, tailAt, type Pose } from './body';
import { Net } from './eyes';
import { decodePath, encodePath } from './keepsake';
import { Pilot, randomLoop } from './pilot';

// 幾百局的模擬，機器忙的時候會超過預設的 5 秒
vi.setConfig({ testTimeout: 60_000 });

const DIRS: Dir[] = [0, 1, 2, 3];

/** 一條養到 length 節的蛇，再讓一個只看眼前、有點貪吃的人亂走一陣 */
function messy(seed: string, length: number): Board | null {
  const rng = createRng(seed);
  const board = new Board(rng, randomLoop(rng).slice(0, length).reverse());
  const far = (d: Dir) => {
    const n = neighbor(board.head, d);
    return Math.abs(xOf(n) - xOf(board.food)) + Math.abs(yOf(n) - yOf(board.food));
  };
  for (let left = rng.int(5, 40); left > 0; left--) {
    const ok = DIRS.filter((d) => board.resolve(d) === d && !board.deadly(d)).sort((a, b) => far(a) - far(b));
    if (!ok.length) break;
    board.step(rng.chance(0.7) ? ok[0] : rng.pick(ok));
    if (board.full) return null;
  }
  return DIRS.every((d) => board.deadly(board.resolve(d))) ? null : board;
}

describe('規則', () => {
  test('和模型訓練時的 SnakeGameCore 逐步相同', () => {
    for (let seed = 0; seed < 60; seed++) {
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
  test('從三節養起，200 局全部填滿', () => {
    let steps = 0;
    for (let seed = 0; seed < 200; seed++) {
      const rng = createRng(seed);
      const board = new Board(rng);
      const pilot = new Pilot(rng);
      while (!board.full && !board.dead && board.at < 6000) board.step(pilot.next(board));
      expect(board.full).toBe(true);
      steps += board.at;
    }
    // 只沿著迴路走平均要兩千多步；抄近路要真的有用
    expect(steps / 200).toBeLessThan(1300);
  });

  test('從人手上接過來：說救得回來的，96% 以上真的填滿，而且一局都不會死', () => {
    let hopeful = 0;
    let full = 0;
    for (const length of [40, 60, 74, 80, 88]) {
      for (let i = 0; i < 30; i++) {
        const board = messy(`${length}-${i}`, length);
        const pilot = new Pilot(createRng(i));
        const kind = board && pilot.plan(board)?.kind;
        if (!board || !kind) continue;
        hopeful++;
        for (let s = 0; s < 8000 && !board.full && !board.dead; s++) board.step(pilot.next(board));
        // 死巷裡吃到水果會多一節，那種可能算不準；其他兩種是保證
        if (kind !== 'squeeze') expect(board.dead).toBe(false);
        if (board.full) full++;
      }
    }
    expect(hopeful).toBeGreaterThan(50);
    expect(full / hopeful).toBeGreaterThan(0.96);
  });

  test('它說沒救的，窮舉也找不到活路', () => {
    let checked = 0;
    for (const length of [60, 74, 80, 88]) {
      for (let i = 0; i < 45; i++) {
        const board = messy(`h${length}-${i}`, length);
        if (!board || new Pilot(createRng(i)).plan(board)) continue;
        let budget = 200_000;
        const index = new Map(board.body().map((c, k) => [c, k]));
        const seen = new Set<number>();
        const escape = (c: number, steps: number, ate: number): boolean =>
          budget-- > 0 && DIRS.some((d) => {
            const n = neighbor(c, d);
            if (n < 0 || seen.has(n)) return false;
            const k = index.get(n);
            if (k !== undefined) return k > 0 && steps + 1 >= board.length - k + ate;
            seen.add(n);
            const out = escape(n, steps + 1, ate + (n === board.food ? 1 : 0));
            seen.delete(n);
            return out;
          });
        expect(escape(board.head, 0, 0)).toBe(false);
        // 死巷太大、窮舉不完的不算數
        if (budget > 0) checked++;
      }
    }
    expect(checked).toBeGreaterThan(8);
  });

  test('隨機迴路真的走遍全盤，而且接得回來', () => {
    for (let seed = 0; seed < 40; seed++) {
      const loop = randomLoop(createRng(seed));
      expect(new Set(loop).size).toBe(CELLS);
      loop.forEach((c, i) => expect(DIRS.some((d) => neighbor(c, d) === loop[(i + 1) % CELLS])).toBe(true));
    }
  });
});

test('訓練出來的模型在這套規則上的程度沒變：養到二十幾節', () => {
  const weights = JSON.parse(readFileSync('public/models/snake/snake_lidar_weights.json', 'utf8'));
  let total = 0;
  for (let seed = 0; seed < 24; seed++) {
    const net = new Net();
    Object.assign(net.ai, { weights, loaded: true });
    net.reset();
    const board = new Board(createRng(seed));
    while (!board.dead && !board.full && board.at < 4000) board.step(net.decide(board));
    total += board.length;
  }
  expect(total / 24).toBeGreaterThan(21);
  expect(total / 24).toBeLessThan(34);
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
  for (let seed = 0; seed < 6; seed++) {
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
