import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { agree, allSheets, BEST, chances, Exam, grade, mean, QUANTUM_LIMIT, SHEET_LIMIT, toS, type Angles, type Player } from './bell';

const exam = (player: Player, each = 100, seed = 7) => new Exam(player, createRng(seed), each).finish();

describe('小抄', () => {
  it('十六種裡八種 75、八種 25，沒有第三種', () => {
    const scores = allSheets().map((s) => mean(grade(s).map(Number)));
    expect(new Set(allSheets().map((s) => JSON.stringify(s))).size).toBe(16);
    expect(scores.filter((s) => s === SHEET_LIMIT)).toHaveLength(8);
    expect(scores.filter((s) => s === 0.25)).toHaveLength(8);
  });

  it('考出來的分數和批改的一模一樣，四題裡一定有一題整題都不一樣', () => {
    for (const sheet of allSheets()) {
      const e = exam({ kind: 'sheet', sheet });
      expect(e.rates).toEqual(grade(sheet).map(Number));
      expect(e.wins.filter((w) => w === 0).length % 2).toBe(1);
    }
  });

  it('沒寫的格子用猜的，不會比寫滿更好；全空白就是五成', () => {
    expect(exam({ kind: 'sheet', sheet: { a: [null, null], b: [null, null] } }, 5000).rate).toBeCloseTo(0.5, 1);
    const half = exam({ kind: 'sheet', sheet: { a: [0, 0], b: [0, null] } }, 5000).rate;
    expect(half).toBeGreaterThan(0.6);
    expect(half).toBeLessThan(SHEET_LIMIT);
  });

  it('每一對光子都帶著講好的方向出發，還是一種小抄：最多 75', () => {
    expect(exam({ kind: 'hidden', angles: BEST }, 50_000).rate).toBeLessThan(SHEET_LIMIT + 0.005);
  });
});

describe('光子', () => {
  it('四題都是 85.4%，沒有一題全對，也沒有一題全錯', () => {
    for (const p of chances(BEST)) expect(p).toBeCloseTo(QUANTUM_LIMIT, 12);
    expect(toS(QUANTUM_LIMIT)).toBeCloseTo(2 * Math.SQRT2, 12);
    expect(toS(SHEET_LIMIT)).toBe(2);
    const e = exam({ kind: 'photon', angles: BEST }, 50_000);
    for (const rate of e.rates) expect(rate).toBeCloseTo(QUANTUM_LIMIT, 2);
  });

  it('怎麼轉都不會超過 85.4%', () => {
    let best = 0;
    // 整體一起轉不會變，所以甲的藍燈固定在 0 度
    for (let a = -90; a < 90; a += 7.5) for (let b = -90; b < 90; b += 7.5) for (let c = -90; c < 90; c += 7.5) {
      best = Math.max(best, mean(chances({ a: [0, a], b: [b, c] })));
    }
    expect(best).toBeCloseTo(QUANTUM_LIMIT, 12);
  });

  it('全部轉到同一個角度就跟最好的小抄一樣；差 90 度就答得剛好相反', () => {
    const flat: Angles = { a: [0, 0], b: [0, 0] };
    expect(mean(chances(flat))).toBe(SHEET_LIMIT);
    expect(agree(0, 90)).toBeCloseTo(0, 12);
    expect(mean(chances({ a: [0, 0], b: [90, 90] }))).toBeCloseTo(0.25, 12);
  });

  it('單看一邊永遠是一半一半，跟對面亮什麼燈無關，所以傳不了話', () => {
    const rng = createRng(11);
    const circles = [0, 0];
    const asked = [0, 0];
    const e = new Exam({ kind: 'photon', angles: BEST }, rng, 40_000);
    while (!e.over) {
      const { b, says } = e.next();
      asked[b]++;
      circles[b] += says[0] ? 0 : 1;
    }
    for (const lamp of [0, 1]) expect(circles[lamp] / asked[lamp]).toBeCloseTo(0.5, 1.8);
  });

  it('考四百題，敲得到鈴的把握大於九成九五', () => {
    const rng = createRng(5);
    let rang = 0;
    for (let i = 0; i < 400; i++) rang += +(new Exam({ kind: 'photon', angles: BEST }, rng).finish().rate > 0.8);
    expect(rang / 400).toBeGreaterThan(0.995);
  });
});
