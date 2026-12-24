import { describe, expect, it } from 'vitest';
import { isPrime as check } from '@/lib/math/numbers/prime';
import { layout } from '../night';
import { factors, isPrime } from '../numbers';
import { BIG, HAMMERS, Knock, LIST, LIVES, SHEETS, firstWidth, grid } from './game';

const DESK = layout(1280, 800), PHONE = layout(390, 844);

function play(list?: readonly number[], from = 0, scene = DESK) {
  const said: string[] = [], ends: boolean[] = [];
  const game = new Knock(scene, { say: (t) => said.push(t), play() {}, end: (won) => ends.push(won) }, list, from);
  const run = (seconds: number) => { for (let i = 0; i < seconds * 60; i++) game.step(1 / 60); };
  return { game, said, ends, run };
}
/** 清單裡 n 那一顆已經在天上 */
function facing(n: number, scene = DESK) {
  const t = play(undefined, LIST.indexOf(n), scene);
  t.run(1);
  expect(t.game.target?.n).toBe(n);
  return t;
}
/** 拉到 w 欄然後放手 */
function pullTo(game: Knock, w: number) {
  while (game.sheet && game.sheet.w !== w) game.nudge(game.sheet.w < w ? 1 : -1);
  game.release();
}

describe('數', () => {
  it('120 以內的合數一定敲得動；第一個漏掉的是 121', () => {
    for (let n = 2; n <= 120; n++) if (!isPrime(n)) expect(HAMMERS.some((p) => n % p === 0)).toBe(true);
    expect(HAMMERS.some((p) => 121 % p === 0)).toBe(false);
    expect(Math.max(...LIST)).toBeLessThanOrEqual(120);
  });
  it('最後那顆：兩個質數相乘，19 位，854 京', () => {
    expect(BigInt(BIG.p) * BigInt(BIG.q)).toBe(BigInt(BIG.n));
    expect([check(BigInt(BIG.p)), check(BigInt(BIG.q))]).toEqual(['sure', 'sure']);
    expect(BIG.n.length).toBe(19);
    expect(Math.round(Number(BIG.n) / 1e16)).toBe(854);
    expect(HAMMERS.every((p) => BigInt(BIG.n) % BigInt(p) !== 0n)).toBe(true);
  });
  it('要試到比較小的那個因數，質數槌子有一億三千萬把', () => {
    // 不用真的列出來：Lucy 的篩法，只記 n/1、n/2、n/3… 以內各有幾個
    const n = Number(BIG.q), r = Math.floor(Math.sqrt(n));
    const low = new Float64Array(r + 1), high = new Float64Array(r + 1);
    for (let i = 1; i <= r; i++) { low[i] = i - 1; high[i] = Math.floor(n / i) - 1; }
    for (let p = 2; p <= r; p++) {
      if (low[p] === low[p - 1]) continue;
      const before = low[p - 1]!, p2 = p * p;
      for (let i = 1; i <= Math.min(r, Math.floor(n / p2)); i++) high[i]! -= (i * p <= r ? high[i * p]! : low[Math.floor(n / (i * p))]!) - before;
      for (let i = r; i >= p2; i--) low[i]! -= low[Math.floor(i / p)]! - before;
    }
    expect(Math.floor(high[1]! / 1e7)).toBe(13);
  });
  it('2048 位元的鎖是 617 位數', () => {
    expect([(2n ** 2047n).toString().length, (2n ** 2048n - 1n).toString().length]).toEqual([617, 617]);
  });
});

describe('攤開', () => {
  it('51 拉到 3 或 17 都算敲開', () => {
    for (const [w, lamp] of [[3, 17], [17, 3]] as const) {
      const { game, run, said } = facing(51);
      game.spread();
      pullTo(game, w);
      run(1);
      expect(game.sheet).toBeNull();
      expect(game.lamps.map((l) => l.n)).toEqual([lamp]);
      expect(game.lives).toBe(LIVES);
      expect(said.at(-1)).toContain(`51 = ${w} × ${51 / w}`);
    }
  });
  it('質數怎麼拉都排不滿，排成一長排也不算', () => {
    for (const n of LIST.filter(isPrime)) {
      const { game, run } = facing(n);
      game.spread();
      for (let w = 2; w <= n; w++) { pullTo(game, w); run(0.5); }
      expect(game.sheet?.w).toBe(n);
      expect(game.lamps).toEqual([]);
    }
  });
  it('清單上每個合數的每個因數都算數，最後都會變成燈', () => {
    for (const n of LIST.filter((n) => !isPrime(n))) for (let w = 2; w < n; w++) {
      if (n % w) continue;
      const { game, run } = facing(n);
      game.spread();
      pullTo(game, w);
      run(1);
      const left = game.target?.i === LIST.indexOf(n) ? game.target.n : game.lamps[0]!.n;
      expect(n % left).toBe(0);
      expect(left).toBeLessThan(n);
      if (game.lamps.length) expect(isPrime(left)).toBe(true);
    }
    // 三個質因數以內，拆一次之後最多只有一邊還能敲，不會有一塊憑空不見
    expect(Math.max(...LIST.map((n) => factors(n).length))).toBe(3);
  });
  it('手一揮掃過去不算，停下來才算', () => {
    const { game, run } = facing(51);
    game.spread();
    while (game.sheet!.w < 17) game.nudge(1);
    run(0.1);
    game.nudge(1);
    run(0.1);
    expect(game.sheet!.glow).toBe(0);
    game.nudge(-1);
    run(0.4);
    expect(game.sheet!.glow).toBeGreaterThan(0);
  });
  it('攤開的時候石頭停在空中，收起來才繼續掉', () => {
    const { game, run } = facing(53);
    const y = game.target!.y;
    game.spread();
    run(60);
    expect([game.target!.y, game.lives]).toEqual([y, LIVES]);
    game.spread();
    run(1);
    expect(game.target!.y).toBeGreaterThan(y);
  });
  it('攤開時槌子只是尺，不會壞；一輪只有三次', () => {
    const { game, run } = facing(53);
    for (let i = 0; i < SHEETS; i++) {
      game.spread();
      game.hit(7);
      expect([game.sheet!.w, game.lives]).toEqual([7, LIVES]);
      run(0.5);
      game.spread();
    }
    game.spread();
    expect(game.sheet).toBeNull();
  });
  it('一開始排不滿；98 顆在手機上，拉得到的寬度都放得進畫面', () => {
    for (const n of LIST) {
      const w = firstWidth(n);
      expect(n % w).not.toBe(0);
      for (let w = 2; w <= n; w++) {
        const m = grid(PHONE, n, w);
        expect(m.left).toBeGreaterThanOrEqual(41);
        expect(m.up + m.rows * m.pitch).toBeLessThanOrEqual(PHONE.ground);
      }
    }
    expect(grid(PHONE, 98, firstWidth(98)).pitch).toBeGreaterThan(24);
  });
  it('拉一趟（300 px）從 51 的開頭過得了 17，也回得到 3', () => {
    for (const [dx, w] of [[300, 17], [-300, 3]] as const) {
      const { game } = facing(51);
      game.spread();
      let seen = false;
      for (let i = 0; i < 100; i++) { game.drag(dx / 100); seen ||= game.sheet!.w === w; }
      expect(seen).toBe(true);
    }
  });
});

describe('一輪', () => {
  /** 會質因數分解的人：能敲就敲，敲不碎就點燈 */
  const master = (game: Knock) => {
    const n = game.target?.n;
    if (!n) return;
    const p = HAMMERS.find((p) => n % p === 0 && n > p);
    if (p) game.hit(p); else game.light();
  };
  it('只用槌子就能一路敲到最後，十五盞都亮；最後那顆一定落地', () => {
    const { game, run, ends } = play();
    for (let i = 0; i < 400 && !game.stones[0]?.big; i++) { run(0.25); master(game); }
    expect(game.lamps.length).toBe(LIST.length);
    expect([game.lives, game.sheets]).toEqual([LIVES, SHEETS]);
    for (let i = 0; i < 30; i++) { run(0.5); game.hit(7); }
    run(8);
    expect([game.over, ends]).toEqual(['won', [true]]);
  });
  it('失敗後從那一顆接：槌子補滿，燈還在，沒敲完的也會再來', () => {
    const { game, run, ends } = play(undefined, LIST.indexOf(45));
    run(1);
    for (let i = 0; i < 2; i++) { game.light(); run(1.2); if (game.target?.n === 53) { game.light(); run(1.2); } }
    const lamps = game.lamps.length, last = game.target!;
    expect([game.lives, last.n]).toEqual([1, 98]);
    game.light();
    run(2);
    expect(ends).toEqual([false]);
    game.resume();
    run(1);
    expect([game.target!.n, game.lives, game.sheets, game.lamps.length, game.over]).toEqual([98, LIVES, SHEETS, lamps, '']);
  });
  it('最後一把槌子敲壞在質數上，那盞燈要重點，不會多一盞', () => {
    const { game, run } = play([53, 59, 71, 37]);
    run(1);
    for (let i = 0; i < 3; i++) { game.hit(3); run(1.2); }
    expect([game.over, game.lamps.length, game.failed?.n]).toEqual(['lost', 2, 71]);
    game.resume();
    run(1);
    game.light();
    expect(game.lamps.map((l) => l.n)).toEqual([53, 59, 71]);
  });
  it('還沒有人碰就停在半空，不會掉槌子', () => {
    const { game, run } = play();
    game.hover = true;
    run(60);
    expect([game.lives, game.target!.n]).toEqual([LIVES, 12]);
  });
});
