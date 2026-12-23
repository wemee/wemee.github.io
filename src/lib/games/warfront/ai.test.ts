/** 難度與平衡都用跑的，不用猜的。種子固定，結果每次一樣。 */
import { describe, expect, it } from 'vitest';
import { MINDS } from './ai';
import { INK, RED, ROAD, WarCore, type Look } from './core';
import { brain, duel, human, idle, mono, opening, play } from './sim';

const SLOW = 90_000;
const beginner = human({ lag: 2, sharp: 0.6, grind: 1, brush: false, clicks: 1.4 });
const regular = human({ lag: 1.2, sharp: 0.8, grind: 2, brush: true, clicks: 0.9 });

describe('對手不作弊', () => {
  it('霧裡多了什麼人，牠拿到的資訊都不變', () => {
    const make = (hidden: boolean): Look => {
      const core = new WarCore();
      core.armies[0].ink = 6;
      core.order(0, { do: 'stamp', kind: 'horse' });
      if (hidden) for (const kind of ['bow', 'bow', 'shield'] as const) core.order(0, { do: 'stamp', kind });
      for (const s of core.squads) s.p = s.was = 40;
      return core.look(1);
    };
    expect(make(true)).toEqual(make(false));
  });

  it('看得到的敵人都在視線裡', () => {
    const core = new WarCore();
    const [a, b] = [brain(MINDS.wolf)(1), brain(MINDS.veteran)(2)];
    for (let i = 0; i < 2400 && core.winner === null; i++) {
      a(core.look(0), 1 / 30).forEach((o) => core.order(0, o));
      b(core.look(1), 1 / 30).forEach((o) => core.order(1, o));
      core.step();
      const look = core.look(1);
      for (const f of look.foes) {
        const scouted = look.scout && Math.abs(f.p - look.scout.at) <= 135;
        expect(f.p <= look.sight || scouted).toBeTruthy();
      }
    }
  }, SLOW);

  it('三種難度的墨和朱砂一樣多，差別只在腦袋', () => {
    const core = new WarCore();
    expect(core.armies[0]).toEqual(core.armies[1]);
    expect(core.armies[1]).toMatchObject({ ink: INK.start, red: RED.start });
    expect(core.look(0)).toEqual({ ...core.look(1) });
    expect(ROAD).toBe(1000);
  });
});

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

  it('只出一種兵打不贏老將', () => {
    for (const kind of ['shield', 'bow', 'horse'] as const) {
      for (const [grind, games] of [[0, 12], [2, 60]]) expect(duel(mono(kind, grind), brain(MINDS.veteran), games).rate, `${kind} 磨 ${grind}`).toBeLessThan(0.45);
    }
  }, SLOW);

  it('開局沒有必勝法：搶攻、磨一級、磨兩級繞成一圈，貪到第三級會被搶攻打死', () => {
    const [rush, one, two, three] = [0, 1, 2, 3].map((g) => opening(MINDS.veteran, g));
    expect(duel(rush, two, 40).rate).toBeGreaterThan(0.6);
    expect(duel(two, one, 40).rate).toBeGreaterThan(0.6);
    expect(duel(one, rush, 40).rate).toBeGreaterThan(0.6);
    expect(duel(three, rush, 20).rate).toBeLessThan(0.2);
  }, SLOW);

  it('難度一階一階上去', () => {
    const rate = (who: typeof regular, mind: keyof typeof MINDS) => duel(who, brain(MINDS[mind]), 40).rate;
    // 第一次玩、會看錯煙的人，打新兵贏多輸少
    expect(rate(beginner, 'rookie')).toBeGreaterThan(0.55);
    const [easy, mid, hard] = (['rookie', 'veteran', 'wolf'] as const).map((m) => rate(regular, m));
    expect(easy).toBeGreaterThan(0.85);
    expect(mid).toBeGreaterThan(0.22);
    expect(mid).toBeLessThan(0.55);
    expect(hard).toBeGreaterThan(0.02);
    expect(hard).toBeLessThan(mid);
  }, SLOW);

  it('放著不管，新兵也要快一分鐘才打得進來', () => {
    for (let i = 0; i < 10; i++) expect(play(idle, brain(MINDS.rookie), i).t).toBeGreaterThan(45);
  }, SLOW);
});
