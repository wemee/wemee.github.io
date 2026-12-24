/** 沒有偏心、沒有必勝法。種子固定，結果每次一樣。 */
import { describe, expect, it } from 'vitest';
import { MINDS } from './ai';
import { brain, duel, idle, mono, opening, play } from './sim';

const SLOW = 180_000;

describe('平衡', () => {
  it('左右公平：兩邊的亂數對調，勝負就跟著對調；而且五分鐘內結束', () => {
    for (const mind of Object.values(MINDS)) {
      let mirrored = 0;
      for (let i = 0; i < 20; i++) {
        const a = play(brain(mind), brain(mind), i);
        const b = play((s) => brain(mind)(s + 1), (s) => brain(mind)(s - 1), i);
        if (a.winner !== b.winner) mirrored++;
        expect(a.t).toBeLessThan(300);
      }
      // 小數進位偶爾會讓一局翻盤，但不會多
      expect(mirrored).toBeGreaterThanOrEqual(19);
    }
  }, SLOW);

  it('放著不管，新兵也要快一分鐘才打得進來', () => {
    for (let i = 0; i < 10; i++) expect(play(idle, brain(MINDS.rookie), i).t).toBeGreaterThan(45);
  }, SLOW);

  it('只出一種兵打不贏老將', () => {
    for (const kind of ['shield', 'bow', 'horse'] as const) {
      for (const [grind, games] of [[0, 12], [2, 100]]) expect(duel(mono(kind, grind), brain(MINDS.veteran), games).rate, `${kind} 磨 ${grind}`).toBeLessThan(0.45);
    }
  }, SLOW);

  it('開局沒有必勝法：磨兩級贏磨一級，磨一級贏搶攻，搶攻和磨兩級五五波，貪到第三級會被搶攻打死', () => {
    const [rush, one, two, three] = [0, 1, 2, 3].map((g) => opening(MINDS.veteran, g));
    // 三千局是 50.5%、73%、63%、4%
    const even = duel(rush, two, 600).rate;
    expect(even).toBeGreaterThan(0.43);
    expect(even).toBeLessThan(0.58);
    expect(duel(two, one, 200).rate).toBeGreaterThan(0.6);
    expect(duel(one, rush, 600).rate).toBeGreaterThan(0.55);
    expect(duel(three, rush, 40).rate).toBeLessThan(0.2);
  }, SLOW);
});
