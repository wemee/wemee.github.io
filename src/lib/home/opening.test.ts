import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { nameWall, type Shape } from './name';
import { fieldFrom, IDLE, LOOK_FIRST, Opening, SETTLE, STILL_PLAYING } from './opening';

const DT = 1 / 60;
/** 平常每種人打兩局；SEEDS=40 可以打多一點 */
const SEEDS = Number(process.env.SEEDS ?? 2);

/** 桌機 1280×800 與手機 390×664 的版面，數字和 index.astro 的 CSS 一致就好，不必分毫不差 */
function stage(shape: Shape, seed: number, calm = false) {
  const wall = nameWall(shape);
  const [w, h] = shape === 'wide' ? [1280, 610] : [390, 470];
  const cell = shape === 'wide' ? (w * 0.84) / wall.cols : (w * 0.92) / wall.cols;
  return new Opening(wall, fieldFrom(w, h, { x: (w - wall.cols * cell) / 2, y: 34, cell, rows: wall.rows }), seed, calm);
}

interface Hand {
  /** 看到的是幾步以前的球、瞄歪多少（板子的幾倍）、每秒最多移動幾個畫面寬 */
  delay: number;
  slip: number;
  speed: number;
}
const HANDS: Record<string, Hand> = {
  熟手: { delay: 8, slip: 0.3, speed: 2.4 },
  路人: { delay: 16, slip: 0.65, speed: 1.4 },
  第一次玩: { delay: 26, slip: 1.05, speed: 0.9 },
};

/** 打一局，回傳從換手到牆倒幾秒 */
function play(shape: Shape, hand: Hand, seed: number): number {
  const game = stage(shape, seed);
  const rng = createRng(seed);
  for (let i = 0; i < 240; i++) game.step(DT);
  game.take();
  const seen: { x: number; y: number; vy: number }[] = [];
  let x = game.core.paddle.x;
  let miss = 0;
  while (game.mode !== 'down') {
    game.idle = 0;
    const { field, balls, paddle } = game.core;
    const low = balls.filter((b) => b.vy > 0).sort((a, b) => b.y - a.y)[0] ?? balls[0];
    seen.push({ x: low.x, y: low.y, vy: low.vy });
    const ghost = seen[Math.max(0, seen.length - hand.delay)];
    if (game.core.events.some((e) => e.type === 'paddle')) miss = rng.range(-1, 1) * hand.slip;
    const want = ghost.x + miss * paddle.w;
    const reach = hand.speed * field.w * DT;
    x += Math.max(-reach, Math.min(reach, want - x));
    game.step(DT, { x });
    if (game.seconds > 60) throw new Error('打不完');
  }
  return game.seconds;
}

describe('名字的點陣', () => {
  it.each(['wide', 'tall'] as const)('%s：三個字一樣高，每一列一樣寬，沒有落單的一格', (shape) => {
    const wall = nameWall(shape);
    expect(wall.rows).toBe(shape === 'wide' ? 24 : 40);
    expect(wall.bricks.every((b) => b.w >= 2)).toBe(true);
    // 三個字都是字：每一個都有像樣的份量，也都不會超出自己的範圍
    const [a, b] = wall.seams;
    const share = [0, 0, 0];
    for (const k of wall.bricks) {
      expect(k.x < a && k.x + k.w > a).toBe(false);
      expect(k.x < b && k.x + k.w > b).toBe(false);
      share[k.x < a ? 0 : k.x < b ? 1 : 2]++;
    }
    for (const n of share) expect(n / wall.bricks.length).toBeGreaterThan(0.25);
  });
});

describe('開場', () => {
  it.each(['wide', 'tall'] as const)('%s：不管誰打，三十秒內一定倒，也不會快到沒玩到', (shape) => {
    for (const [name, hand] of Object.entries(HANDS)) {
      const times = Array.from({ length: SEEDS }, (_, i) => play(shape, hand, i + 1)).sort((a, b) => a - b);
      if (process.env.SHOW) console.log(shape, name, times.map((t) => t.toFixed(1)).join(' '));
      expect(times.at(-1)!, name).toBeLessThan(30);
      expect(times[0], name).toBeGreaterThan(6);
    }
  });

  it('最後一成五的磚，四秒多就清完', () => {
    const game = stage('wide', 3);
    game.take();
    let from = 0;
    while (game.mode !== 'down') {
      game.idle = 0;
      game.step(DT, { x: game.core.balls[0].x });
      if (!from && game.givingUp) from = game.seconds;
    }
    expect(from).toBeGreaterThan(0);
    expect(game.seconds - from).toBeLessThan(5);
  });

  it('電腦自己打的時候，名字一直讀得出來，而且永遠打不完', () => {
    const game = stage('wide', 5);
    let least = 1;
    for (let i = 0; i < 60 * 25; i++) {
      game.step(DT);
      least = Math.min(least, game.core.left / game.total);
    }
    expect(game.mode).toBe('auto');
    if (process.env.SHOW) console.log('電腦打最少剩', least.toFixed(2));
    expect(least).toBeGreaterThan(0.4);
  });

  it('一動就換手，名字補滿；太久沒動就還給電腦', () => {
    const game = stage('tall', 2);
    for (let i = 0; i < 60 * 6; i++) game.step(DT);
    expect(game.core.left).toBeLessThan(game.total);
    game.take();
    expect(game.mode).toBe('you');
    expect(game.core.left).toBeGreaterThan(game.total * 0.9);
    for (let i = 0; i < 60 * (IDLE + 1); i++) game.step(DT, { x: 40 });
    expect(['auto', 'down']).toContain(game.mode);
  });

  it('牆上沒有釘子和道具的顏色，重砌之後是完整的', () => {
    const game = stage('wide', 1);
    expect(new Set(game.core.kind)).toEqual(new Set(['ink']));
    game.almost();
    for (let i = 0; i < 60 * 12 && game.mode !== 'down'; i++) game.step(DT, { x: 300 });
    expect(game.mode).toBe('down');
    game.rebuild();
    expect(game.core.left).toBe(game.total);
    expect(game.mode).toBe('auto');
  });

  /** 打到牆倒，然後每 every 秒點一下、總共點 taps 下。回傳門牌升上來、門開各在牆倒後第幾秒 */
  function ending(calm: boolean, every = Infinity, taps = 0) {
    const game = stage('tall', 4, calm);
    game.almost(3);
    while (game.mode !== 'down') {
      game.poke();
      game.step(DT, { x: game.core.balls[0].x });
    }
    const at: Record<string, number> = {};
    for (let t = DT, next = every; t < 12; t += DT) {
      if (t >= next && taps-- > 0) {
        game.poke();
        next += every;
      }
      game.step(DT);
      for (const e of game.events) at[e.type] ??= t;
    }
    return at;
  }

  it.each([[false, SETTLE], [true, 0]] as const)('減少動態=%s：牆倒了一定會收尾，門牌升上來一秒後才點得進去', (calm, ready) => {
    const { settle, unlock } = ending(calm);
    expect(settle).toBeCloseTo(ready, 1);
    expect(unlock - settle).toBeGreaterThanOrEqual(LOOK_FIRST - DT);
    expect(unlock).toBeLessThan(Math.max(settle + LOOK_FIRST, STILL_PLAYING) + 0.1);
  });

  it('用點的在玩的人，牆倒了手還沒停就不會被帶去別頁；停下來再點才算進門', () => {
    // 每 0.55 秒點一下，又點了八下（4.4 秒）
    const { unlock } = ending(false, 0.55, 8);
    expect(unlock).toBeGreaterThan(8 * 0.55 + STILL_PLAYING - 0.1);
    // 停過手、看到門牌才點的，不會被當成還在打球而一直關著
    expect(ending(false, 1.9, 6).unlock).toBeLessThan(SETTLE + LOOK_FIRST + 0.1);
  });
});
