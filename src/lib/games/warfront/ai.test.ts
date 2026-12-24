/** 快的測試。難度、平衡、提示有沒有害人要跑很多局，放在 ai.sim.test.ts */
import { describe, expect, it } from 'vitest';
import { MINDS, worthGrinding, worthRiding } from './ai';
import { DUSK, INK, KEEP, NIGHT, RED, WarCore, type Look } from './core';
import { brain, duel, reader } from './sim';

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
  });

  it('三種難度的墨和朱砂一樣多，差別只在腦袋', () => {
    const core = new WarCore();
    expect(core.armies[0]).toEqual(core.armies[1]);
    expect(core.armies[1]).toMatchObject({ ink: INK.start, red: RED.start });
    expect(core.look(0)).toEqual({ ...core.look(1) });
  });
});

describe('什麼時候該派主將', () => {
  const look = (at: number[], foeKeep: number, more: Partial<Look> = {}): Look => {
    const core = new WarCore();
    core.armies[0].ink = 6;
    for (const p of at) {
      core.order(0, { do: 'stamp', kind: 'shield' });
      core.squads.at(-1)!.p = p;
    }
    return { ...core.look(0), t: 60, foeKeep, ...more };
  };

  it('大軍壓到對面城下、城快破了才說划算', () => {
    expect(worthRiding(look([700, 720], KEEP.hp * 0.3))).toBe(true);
    expect(worthRiding(look([700, 720], KEEP.hp * 0.9))).toBe(false);
    expect(worthRiding(look([200, 220, 240], KEEP.hp * 0.3))).toBe(false);
  });

  it('自己快守不住、天快黑、他已經不在城裡，都不叫他出去', () => {
    expect(worthRiding(look([100, 150], KEEP.hp, { keep: KEEP.hp * 0.2 }))).toBe(false);
    expect(worthRiding(look([700, 720], KEEP.hp * 0.3, { t: NIGHT - 5 }))).toBe(false);
    expect(worthRiding(look([700, 720], KEEP.hp * 0.3, { general: 'hurt' }))).toBe(false);
  });
});

describe('什麼時候該磨墨', () => {
  const look = (more: Partial<Look>): Look => ({ ...new WarCore().look(0), t: 40, ink: 5, ...more });

  it('墨夠、眼前沒敵人才提；太陽斜了就不再提', () => {
    expect(worthGrinding(look({}))).toBe(true);
    expect(worthGrinding(look({ ink: 3 }))).toBe(false);
    expect(worthGrinding(look({ foes: [{ kind: 'bow', p: 300, hp: 100, fighting: false }] }))).toBe(false);
    for (const t of [DUSK, 150, NIGHT + 6]) expect(worthGrinding(look({ t }))).toBe(false);
  });

  it('最晚被提醒的那一刻去磨，天黑前也回得了本', () => {
    expect(DUSK + INK.busy + INK.costs[0] / INK.step).toBeLessThan(NIGHT);
  });
});

describe('看煙值得', () => {
  // 手速、攢墨都一樣，只差蓋對還是亂蓋。局數多的版本在 ai.sim.test.ts
  it.each(['rookie', 'veteran'] as const)('對 %s：看對煙比亂蓋至少多贏兩成', (level) => {
    const hand = { lag: 1, clicks: 0.8, reserve: 2, grind: 0 };
    const [right, random] = (['right', 'random'] as const).map((pick) => duel(reader(pick, hand), brain(MINDS[level]), 16).rate);
    expect(right - random, `看對 ${right} 亂蓋 ${random}`).toBeGreaterThan(0.2);
  }, 60_000);
});
