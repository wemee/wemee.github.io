import { describe, expect, it } from 'vitest';
import { AXIS, box, caught, DT, energy, flatten, hamSide, handTilt, lasts, launch, middle, momentum, readThrow, SIZE, step, THINGS, toss, turn, TURNS, twists, type Way, type Vec } from './core';

const run = (way: Way, tilt: number, turns = 3) => {
  let body = launch(way, tilt, turns, 1.5);
  const all = [body];
  for (let i = 0; i < 1.5 / DT; i++) all.push((body = step(body)));
  return all;
};
/** 手上可能的歪法：3～9 度、兩邊都歪、兩個方向都甩、快慢都有 */
const hands = [handTilt(0), 4, 5, 7, handTilt(90)].flatMap((t) => [t, -t]).flatMap((t) => [1, -1].flatMap((n) => [0.6, 0.85].map((s) => [t, n, s] as const)));
/** 切成 length 公分，翻三圈，有沒有自己扭 */
const naughty = (way: 'flip' | 'roll', length: number, [tilt, sign]: readonly [number, number, number]) =>
  twists(way, toss(way, tilt, (way === 'flip' ? 3.1 : 3) * sign, 1.9, box([SIZE[0], length, SIZE[2]]))).length > 0;

describe('翻蛋餅', () => {
  it('半空中角動量和能量都守恆', () => {
    for (const way of ['flip', 'spin', 'roll'] as const) {
      const all = run(way, 3);
      const [L, E] = [momentum(all[0]), energy(all[0])];
      const size = Math.hypot(...L);
      for (const body of all) {
        const now = momentum(body);
        expect(Math.hypot(now[0] - L[0], now[1] - L[1], now[2] - L[2]) / size).toBeLessThan(1e-6);
        expect(Math.abs(energy(body) / E - 1)).toBeLessThan(1e-6);
      }
    }
  });
  it('往前翻一圈，火腿一定跑到右邊', () => {
    for (const [tilt, turns, time] of hands) expect([tilt, turns, hamSide(flatten(toss('flip', tilt, turns * TURNS.flip, time).q.at(-1)!))]).toEqual([tilt, turns, 'right']);
  });
  it('平轉和滾一圈，火腿都還在左邊', () => {
    for (const way of ['spin', 'roll'] as const)
      for (const [tilt, turns, time] of hands) expect(hamSide(flatten(toss(way, tilt, turns, time).q.at(-1)!))).toBe('left');
  });
  it('往前翻時歪斜每圈放大大約 132 倍', () => {
    const lean = (n: number) => { let b = launch('flip', 1e-5, 2, 2); for (let i = 0; i < n / DT; i++) b = step(b); return Math.abs(b.w[1]); };
    expect(lean(2) / lean(1)).toBeGreaterThan(128);
    expect(lean(2) / lean(1)).toBeLessThan(136);
  });
  it('一點都不歪就不會翻', () => expect(hamSide(toss('flip', 0, 2).q.at(-1)!)).toBe('left'));
  it('小心十倍只多撐不到半圈，只歪一顆原子也撐不過五圈', () => {
    expect(lasts(0.3) - lasts(3)).toBeGreaterThan(0.4);
    expect(lasts(0.3) - lasts(3)).toBeLessThan(0.5);
    const atom = (Math.atan(1e-8 / (SIZE[1] / 2)) * 180) / Math.PI;
    expect(lasts(atom)).toBeGreaterThan(4);
    expect(lasts(atom)).toBeLessThan(5);
  });

  it('切成正方形，往前翻和滾都不扭；差兩公釐，三圈之內也看不出來', () => {
    for (const length of [SIZE[0], SIZE[0] - 0.2, SIZE[0] + 0.1])
      for (const h of hands) expect([length, ...h, naughty('flip', length, h), naughty('roll', length, h)]).toEqual([length, ...h, false, false]);
  });
  it('太長往前翻會扭，切過頭換成滾的會扭', () => {
    for (const h of hands) {
      for (const long of [8, 9.5, 12, 14.2]) expect([long, naughty('flip', long, h), naughty('roll', long, h)]).toEqual([long, true, false]);
      for (const short of [3.4, 4.5, 5.5, 6.4]) expect([short, naughty('flip', short, h), naughty('roll', short, h)]).toEqual([short, false, true]);
    }
  });
  it('扭了就接住：落地時剛好扭過一次，往前翻火腿在右、滾的旗子轉到這頭', () => {
    for (const [tilt, sign] of hands)
      for (const [way, turns, lengths] of [['flip', 3.1, [8, 9.5, 12, 14.2]], ['roll', 3, [3.4, 4.5, 5.5, 6.4]]] as const)
        for (const length of lengths) {
          const all = toss(way, tilt, 4.2 * sign, 4.2 * 0.62, box([SIZE[0], length, SIZE[2]]));
          const got = caught(way, all, turns * 0.62);
          const flat = flatten(got.q.at(-1)!);
          expect([length, tilt, twists(way, got).length]).toEqual([length, tilt, 1]);
          expect(turn(flat, way === 'flip' ? [-1, 0, 0] : [0, -1, 0])[way === 'flip' ? 0 : 1]).toBeGreaterThan(0.6);
          expect(hamSide(flat)).toBe(way === 'flip' ? 'right' : 'left');
        }
    // 沒扭的就照原本的時間落地
    expect(caught('flip', toss('flip', 3, 4.2, 4.2, box([SIZE[0], SIZE[0], SIZE[2]])), 3.1).time).toBeCloseTo(3.1, 2);
  });
  it('遙控器往前翻一圈：按鈕朝下，電源鍵那頭還在前面', () => {
    const { inertia } = THINGS.find((t) => t.id === 'remote')!;
    for (const [tilt, sign] of hands) {
      const q = flatten(caught('flip', toss('flip', tilt, 2 * sign, 1.5 / 1.1, inertia), 0.75).q.at(-1)!);
      expect(turn(q, [0, 0, 1])[2]).toBeLessThan(-0.9);
      expect(turn(q, [0, 1, 0])[1]).toBeGreaterThan(0.6);
    }
  });
  it('會扭的永遠是繞不長不短的那一邊；兩邊一樣就沒有', () => {
    expect(middle(SIZE)).toBe(0);
    expect(middle([SIZE[0], 5, SIZE[2]])).toBe(1);
    expect(middle([SIZE[0], SIZE[0], SIZE[2]])).toBeNull();
    expect(middle([0.8, 22, 0.8])).toBeNull();
  });
  it('停在半空的時候，每次翻身的間隔都一樣', () => {
    for (const tilt of [3, 6, 9]) {
      const at = twists('flip', toss('flip', tilt, 14, 14));
      const gaps = at.slice(1).map((t, i) => t - at[i]);
      expect(gaps.length).toBeGreaterThan(5);
      // 轉軸本身歪了幾度，從畫面的左右看會差一點點
      expect(Math.max(...gaps) / Math.min(...gaps) - 1).toBeLessThan(0.02);
    }
  });
  it('五樣一起甩：只有手機和遙控器會扭', () => {
    for (const [tilt, sign] of hands)
      expect(THINGS.filter((t) => hamSide(flatten(toss('flip', tilt, 1.1 * sign, 0.75, t.inertia).q.at(-1)!)) === 'right').map((t) => t.id)).toEqual(['phone', 'remote']);
  });

  it('手機每秒只記 60 筆，也接得回同一個結果', () => {
    for (const [way, side] of [['flip', 'right'], ['roll', 'left'], ['spin', 'left']] as const) {
      let body = launch(way, 4, TURNS[way], 0.55);
      const quiet = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ time: from + i * 16.7, spin: [2, -1, 1] as Vec }));
      const air = [];
      for (let i = 0; i <= 0.55 / DT; i++, body = step(body)) if (i % 8 === 0) air.push({ time: 500 + i * DT * 1000, spin: body.w.map((v) => (v * 180) / Math.PI) as Vec });
      const got = readThrow([...quiet(0, 30), ...air, ...quiet(1100, 20)]);
      expect(got?.side).toBe(side);
      expect(got!.turns.indexOf(Math.max(...got!.turns))).toBe(AXIS[way]);
      // 扭過去那一下，寬軸的轉速會先掉到零再反號，所以加起來不到 1.1 圈；頁面用 0.6 當「有翻到」
      expect(Math.max(...got!.turns)).toBeGreaterThan(0.75);
      expect(readThrow(quiet(0, 60))).toBeNull();
    }
  });
});
