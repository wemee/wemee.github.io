/**
 * 塗鴉裡會動的東西有一半是真的算出來的（打磚塊、貪吃蛇、車流、碰撞、迷宮）。
 * 第一次用到時整段算完存起來，之後畫第幾格就查第幾格，才能倒著翻。
 */
import { dice, H, mix, TAU, W } from './pen';

const once = <T>(make: () => T) => {
  let value: T | undefined;
  return () => (value ??= make());
};

/* ---- 打磚塊：照文章寫的做法——接球前把九個落點都試飛一次，挑打得到最多磚的 ---- */
export interface Brick { x: number; y: number; w: number; h: number; dead: number }
export const breakout = once(() => {
  const bricks: Brick[] = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 8; c++) bricks.push({ x: 9 + c * 18, y: 9 + r * 8.5, w: 16, h: 6.4, dead: Infinity });
  const PADDLE = 88;
  const SPEED = 3.3;
  type Ball = { x: number; y: number; vx: number; vy: number };
  const step = (b: Ball, gone: (k: number) => boolean): number => {
    b.x += b.vx;
    b.y += b.vy;
    if (b.x < 4 || b.x > W - 4) { b.vx = -b.vx; b.x = Math.min(Math.max(b.x, 4), W - 4); }
    if (b.y < 5) { b.vy = -b.vy; b.y = 5; }
    const k = bricks.findIndex((q, i) => !gone(i) && b.x > q.x - 2 && b.x < q.x + q.w + 2 && b.y > q.y - 2 && b.y < q.y + q.h + 2);
    if (k >= 0) b.vy = -b.vy;
    return k;
  };
  const serve = (x: number, off: number): Ball => {
    const a = off * 2.5;
    return { x, y: PADDLE - 3, vx: Math.sin(a) * SPEED, vy: -Math.cos(a) * SPEED };
  };
  const fly = (x: number, off: number, dead: Set<number>) => {
    const b = serve(x, off);
    const hits = new Set(dead);
    let steps = 0;
    do {
      const k = step(b, (i) => hits.has(i));
      if (k >= 0) hits.add(k);
      steps++;
    } while ((b.vy < 0 || b.y < PADDLE - 3) && steps < 500);
    return { hits, steps, x: b.x };
  };
  const choose = (x: number, dead: Set<number>) =>
    [-0.4, -0.3, -0.2, -0.1, 0.05, 0.1, 0.2, 0.3, 0.4]
      .map((off) => ({ off, ...fly(x, off, dead) }))
      .sort((a, b) => b.hits.size - a.hits.size || a.steps - b.steps)[0]!;

  const frames: { x: number; y: number; paddle: number }[] = [];
  let dead = new Set<number>();
  let x = 80;
  let paddle = 80;
  for (let rally = 0; rally < 40 && dead.size < bricks.length; rally++) {
    const pick = choose(x, dead);
    const after = choose(pick.x, pick.hits);
    const goal = pick.x - after.off * 24;
    const b = serve(x, pick.off);
    const from = paddle;
    for (let s = 1; s <= pick.steps; s++) {
      const k = step(b, (i) => dead.has(i));
      if (k >= 0) {
        dead.add(k);
        bricks[k]!.dead = frames.length;
      }
      paddle = mix(from, goal, Math.min(1, (s / pick.steps) * 1.25));
      frames.push({ x: b.x, y: b.y, paddle });
      if (dead.size === bricks.length) break;
    }
    dead = new Set(dead);
    x = pick.x;
  }
  return { bricks, frames, PADDLE };
});

/* ---- 貪吃蛇：沿著走遍全格的迴路走，看得到捷徑就抄 ---- */
export const COLS = 16;
export const ROWS = 10;
export const snake = once(() => {
  const order: [number, number][] = [];
  for (let r = 0; r < ROWS; r++) for (let c = 1; c < COLS; c++) order.push([r % 2 ? COLS - c : c, r]);
  for (let r = ROWS - 1; r >= 0; r--) order.push([0, r]);
  const N = order.length;
  const index = new Map(order.map(([c, r], i) => [r * COLS + c, i]));
  const roll = dice(41);
  let body = [3, 2, 1, 0];
  let grow = 0;
  let apple = 40;
  const frames: { body: number[]; apple: number }[] = [];
  const ahead = (from: number, to: number) => (to - from + N) % N;
  while (body.length < N * 0.93 && frames.length < 900) {
    const head = body[0]!;
    const [c, r] = order[head]!;
    const tail = body.at(-1)!;
    let best = (head + 1) % N;
    // 蛇還短的時候才抄捷徑；抄過頭會把自己關起來
    if (body.length < N * 0.5) {
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
        const k = index.get(nr * COLS + nc)!;
        if (body.includes(k)) continue;
        if (ahead(head, k) <= ahead(head, apple) && ahead(head, k) < ahead(head, tail) - grow - 6 && ahead(head, k) > ahead(head, best)) best = k;
      }
    }
    body = [best, ...body];
    if (best === apple) {
      grow += 7;
      const free = order.map((_, i) => i).filter((i) => !body.includes(i));
      apple = free[Math.floor(roll() * free.length)] ?? 0;
    }
    if (grow > 0) grow--;
    else body.pop();
    frames.push({ body, apple });
  }
  return { order, frames };
});

/* ---- 環狀道路上的車流（IDM，參數和文章同一類）。大家好好開，第 8 格有一台點了一下煞車，
        車陣就塞住再也不散；第 150 格起，畫成實心的那台改成慢慢開、不追前車，整圈就通了 ---- */
export const CARS = 17;
export const CALM_FROM = 150;
export const traffic = once(() => {
  const ROAD = 205, DT = 0.1, SUB = 7, ACC = 0.7, BRAKE = 1.5, GAP = 2;
  const pos = Array.from({ length: CARS }, (_, i) => (i * ROAD) / CARS);
  const v = pos.map(() => 4);
  const frames: { a: number[]; slow: boolean[]; v: number }[] = [];
  for (let s = 0; s < 280 * SUB; s++) {
    const f = s / SUB;
    const acc = pos.map((x, i) => {
      const j = (i + 1) % CARS;
      if (i === 5 && f > 8 && f < 12) return -2.5;
      const gap = Math.max(((pos[j]! - x + ROAD * 4) % ROAD) - 4.6, 0.3);
      const top = i === 0 && f > CALM_FROM ? 3 : 9;
      const want = GAP + Math.max(0, v[i]! + (v[i]! * (v[i]! - v[j]!)) / (2 * Math.sqrt(ACC * BRAKE)));
      return Math.max(-4, ACC * (1 - (v[i]! / top) ** 4 - (want / gap) ** 2));
    });
    for (let i = 0; i < CARS; i++) {
      v[i] = Math.max(0, v[i]! + acc[i]! * DT);
      pos[i] = pos[i]! + v[i]! * DT;
    }
    if (s % SUB === 0) frames.push({ a: pos.map((x) => (x / ROAD) * TAU), slow: v.map((u) => u < 1.6), v: v.reduce((p, q) => p + q) / CARS });
  }
  return frames;
});

/* ---- 幾顆球互撞。lossy：每撞一次就少一點力氣，後半段才修好 ---- */
export interface Ball { x: number; y: number; vx: number; vy: number; r: number }
const balls = (lossy: boolean) => once(() => {
  const b: Ball[] = [
    { x: 30, y: 30, vx: 2.1, vy: 1.3, r: 13 }, { x: 118, y: 62, vx: -1.8, vy: 1.1, r: 17 },
    { x: 80, y: 22, vx: 0.9, vy: -2.0, r: 7 }, { x: 60, y: 76, vx: -1.5, vy: -1.5, r: 9 }, { x: 140, y: 22, vx: -1.9, vy: 1.7, r: 6 },
  ];
  const first = b.map(({ vx, vy }) => ({ vx, vy }));
  const frames: { b: Ball[]; hit?: [number, number] }[] = [];
  const N = 240;
  for (let i = 0; i < N; i++) {
    let hit: [number, number] | undefined;
    const e = lossy && i < 150 ? 0.62 : 1;
    if (lossy && i < 150) for (const p of b) { p.vx *= 0.982; p.vy *= 0.982; }
    if (lossy && i === 150) b.forEach((p, k) => Object.assign(p, first[k]));
    for (let sub = 0; sub < 4; sub++) {
      for (const p of b) {
        p.x += p.vx / 4;
        p.y += p.vy / 4;
        if (p.x < p.r + 2 || p.x > W - p.r - 2) { p.vx *= -e; p.x = Math.min(Math.max(p.x, p.r + 2), W - p.r - 2); }
        if (p.y < p.r + 2 || p.y > H - p.r - 2) { p.vy *= -e; p.y = Math.min(Math.max(p.y, p.r + 2), H - p.r - 2); }
      }
      for (let i1 = 0; i1 < b.length; i1++) for (let i2 = i1 + 1; i2 < b.length; i2++) {
        const p = b[i1]!, q = b[i2]!;
        const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
        if (d >= p.r + q.r || d === 0) continue;
        const nx = dx / d, ny = dy / d;
        const rel = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
        const mp = p.r ** 2, mq = q.r ** 2;
        const push = (p.r + q.r - d) / (mp + mq);
        p.x -= nx * push * mq; p.y -= ny * push * mq;
        q.x += nx * push * mp; q.y += ny * push * mp;
        if (rel >= 0) continue;
        const imp = (-(1 + e) * rel) / (1 / mp + 1 / mq);
        p.vx -= (imp * nx) / mp; p.vy -= (imp * ny) / mp;
        q.vx += (imp * nx) / mq; q.vy += (imp * ny) / mq;
        if (e < 1) for (const o of [p, q]) { o.vx *= 0.8; o.vy *= 0.8; }
        hit = [p.x + nx * p.r, p.y + ny * p.r];
      }
    }
    frames.push({ b: b.map((p) => ({ ...p })), hit });
  }
  return frames;
});
export const elastic = balls(false);
export const lossy = balls(true);

/* ---- 塔防：兩座塔的火力固定，敵人越來越密，最後一定守不住 ---- */
export const PATH: [number, number][] = [[-6, 26], [54, 26], [54, 72], [106, 72], [106, 34], [148, 34]];
const LENGTHS = PATH.slice(1).map(([x, y], i) => Math.abs(x - PATH[i]![0]) + Math.abs(y - PATH[i]![1]));
export const PATH_LENGTH = LENGTHS.reduce((a, b) => a + b);
export const along = (s: number): [number, number] => {
  let k = 0;
  while (k < LENGTHS.length - 1 && s > LENGTHS[k]!) s -= LENGTHS[k++]!;
  const t = s / LENGTHS[k]!;
  return [mix(PATH[k]![0], PATH[k + 1]![0], t), mix(PATH[k]![1], PATH[k + 1]![1], t)];
};
export const TOWERS: [number, number][] = [[80, 40], [128, 62]];
export const siege = once(() => {
  type Foe = { s: number; hp: number; dead: number };
  const foes: Foe[] = [];
  const cool = [0, 6];
  const frames: { foes: { s: number; hp: number; dead: number }[]; shots: [number, number, number, number][]; gate: number }[] = [];
  let next = 0;
  let gate = 0;
  for (let i = 0; i < 300; i++) {
    if (i >= next) {
      foes.push({ s: 0, hp: 3, dead: 0 });
      next = i + Math.max(4, 26 - i * 0.2);
    }
    for (const f of foes) f.dead ? f.dead++ : (f.s += 1.75);
    for (const f of foes) if (!f.dead && f.s >= PATH_LENGTH) { f.dead = 99; gate++; }
    const shots: [number, number, number, number][] = [];
    TOWERS.forEach(([tx, ty], k) => {
      if (cool[k]!-- > 0) return;
      const near = foes.filter((f) => !f.dead).map((f) => ({ f, p: along(f.s) })).filter(({ p }) => Math.hypot(p[0] - tx, p[1] - ty) < 46).sort((a, b) => b.f.s - a.f.s)[0];
      if (!near) return;
      near.f.hp--;
      if (near.f.hp <= 0) near.f.dead = 1;
      shots.push([tx, ty, ...near.p]);
      cool[k] = 6;
    });
    frames.push({ foes: foes.filter((f) => f.dead < 8).map((f) => ({ ...f })), shots, gate });
  }
  return frames;
});

/* ---- 迷宮：文章裡的 DFS，挖到沒地方去就退回來；最長的路是真的量出來的 ---- */
export const MAZE_W = 16;
export const MAZE_H = 10;
export const digMaze = once(() => {
  const n = MAZE_W * MAZE_H;
  const near = (k: number) => [k % MAZE_W ? k - 1 : -1, (k + 1) % MAZE_W ? k + 1 : -1, k - MAZE_W, k + MAZE_W].filter((q) => q >= 0 && q < n);
  const roll = dice(24);
  /** 第幾步挖到這一格 */
  const dugAt = Array<number>(n).fill(-1);
  const open: number[][] = Array.from({ length: n }, () => []);
  const moves = [0];
  const back = [0];
  dugAt[0] = 0;
  while (back.length) {
    const here = back.at(-1)!;
    const fresh = near(here).filter((q) => dugAt[q]! < 0);
    if (fresh.length) {
      const next = fresh[Math.floor(roll() * fresh.length)]!;
      dugAt[next] = moves.length;
      open[here]!.push(next);
      open[next]!.push(here);
      back.push(next);
      moves.push(next);
    } else {
      back.pop();
      if (back.length) moves.push(back.at(-1)!);
    }
  }
  // 退回起點那一段沒東西可看
  moves.length = Math.max(...dugAt) + 1;
  const walls = Array.from({ length: n }, (_, a) => near(a).filter((b) => b > a && !open[a]!.includes(b)).map((b): [number, number] => [a, b])).flat();
  /** 從一格走到最遠的那一格 */
  const farthest = (from: number): number[] => {
    const paths = new Map([[from, [from]]]);
    for (const [k, way] of paths) for (const q of open[k]!) if (!paths.has(q)) paths.set(q, [...way, q]);
    return [...paths.values()].at(-1)!;
  };
  return { moves, dugAt, walls, longest: farthest(farthest(0).at(-1)!) };
});

/* ---- 俄羅斯方塊：九塊填滿左邊九欄的四排，右邊留一條縫；字母就是掉下來的順序，J、K 疊在上面 ---- */
const WELL = [
  'JJ....KK.',
  'JJ....KK.',
  'GGGEEFIII',
  'GCBEEFFIH',
  'CCBDDAFHH',
  'CBBDDAAAH',
];
/** 每一塊的四格，[欄, 從底下數第幾排] */
export const STACK: [number, number][][] = [...'ABCDEFGHIJK'].map((name) =>
  WELL.flatMap((row, r) => [...row].flatMap((ch, c): [number, number][] => (ch === name ? [[c, WELL.length - 1 - r]] : []))));
