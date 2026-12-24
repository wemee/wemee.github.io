import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { agree, allSheets, BEST, chances, Exam, grade, mean, QUANTUM_LIMIT, SHEET_LIMIT, toS, type Angles, type Player, type Say, type Sheet } from './bell';
import { BELL_AT, blankWords, pct, photonWords } from './bell.words';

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

  it('留空白也一樣：不管空哪幾格、手氣多好，沒有一場超過 75', () => {
    const rng = createRng(3);
    const cell = [0, 1, null] as (Say | null)[];
    const all: Sheet[] = cell.flatMap((p) => cell.flatMap((q) => cell.flatMap((r) => cell.map((s): Sheet => ({ a: [p, q], b: [r, s] })))));
    expect(all).toHaveLength(81);
    let top = 0;
    for (const sheet of all) for (let n = 0; n < 60; n++) top = Math.max(top, new Exam({ kind: 'sheet', sheet }, rng, n % 2 ? 100 : 10).finish().rate);
    expect(top).toBe(SHEET_LIMIT);
  });

  it('空的那格是真的在丟銅板：全空白五成上下，單看一邊也是一半圈一半叉', () => {
    const e = exam({ kind: 'sheet', sheet: { a: [null, null], b: [null, null] } }, 20_000);
    expect(e.rate).toBeCloseTo(0.5, 1.7);
    for (const n of e.circles) expect(n / e.total).toBeCloseTo(0.5, 1.7);
    // 只空一格：抽到哪一張都是一題整題全錯，所以剛好 75
    const one = exam({ kind: 'sheet', sheet: { a: [0, 0], b: [0, null] } });
    expect(one.rate).toBe(SHEET_LIMIT);
    expect(one.rates[0]).toBe(1);
    expect(one.rates[1]).toBeGreaterThan(0.3);
    expect(one.rates[1]).toBeLessThan(0.7);
  });

  it('每一對光子都帶著講好的方向出發，還是一種小抄：最多 75', () => {
    const e = exam({ kind: 'hidden', angles: BEST }, 20_000);
    expect(e.rate).toBeLessThanOrEqual(SHEET_LIMIT);
    expect(e.rate).toBeGreaterThan(0.74);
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

describe('考完講的話', () => {
  const some = [0.8, 0.8, 0.8, 0.8];

  it('空白的小抄會講明是丟銅板填的', () => {
    expect(blankWords(0.75, 1)).toContain('丟銅板');
    expect(blankWords(0.52, 4)).toContain('4 格');
  });

  it('評語看算出來該有多少，不看這一場的手氣', () => {
    // 轉得不好，手氣好到 76：不能說它贏了小抄
    expect(photonWords(0.76, some, 0.75, false)).toContain('沒贏過最好的小抄');
    // 轉得夠好，手氣差到 74：不能說它跟小抄一樣
    expect(photonWords(0.74, some, 0.78, false)).toContain('贏過最好的小抄');
    expect(photonWords(0.81, some, 0.78, false)).toContain('這一下是手氣');
    expect(photonWords(0.79, some, 0.84, false)).toContain('手氣差了點');
    expect(photonWords(0.85, some, QUANTUM_LIMIT, false)).toContain('天花板');
  });

  it('考得比天花板還高，一定會說多出來的是手氣；沒超過就不提', () => {
    for (let n = 320; n <= 400; n++) for (const should of [0.81, 0.84, QUANTUM_LIMIT]) {
      const said = photonWords(n / 400, some, should, false);
      if (n / 400 > QUANTUM_LIMIT) expect(said).toContain(`多出來的是手氣，考久了會回到 ${pct(should)}`);
      else expect(said).not.toContain('多出來');
    }
  });

  it('鈴第一次響：有一題全對的時候，不會說四題都有對有錯', () => {
    expect(photonWords(0.85, some, QUANTUM_LIMIT, true)).toContain('四題都有對有錯');
    const odd: Angles = { a: [0, 30], b: [0, -30] };
    const e = exam({ kind: 'photon', angles: odd }, 100, 2);
    expect(mean(chances(odd))).toBeGreaterThan(BELL_AT);
    expect(e.rates[0]).toBe(1);
    expect(photonWords(BELL_AT, e.rates, mean(chances(odd)), true)).not.toContain('四題都有對有錯');
  });
});
