import { describe, expect, it } from 'vitest';
import { ITEMS } from './config';
import { STEP, TowerDefense } from './core';
import { createScout, findMatch } from './recipes';
import type { GameEvent, ItemKind, Point } from './types';

function table(aspect = 1.95) {
  const game = new TowerDefense({ aspect, seed: 'test' });
  game.coins = 1000;
  return game;
}
const route = (game: TowerDefense) => game.nav.trail(0, game.layout.gates[0], 10, game.layout.plate);
/** 路線走到 t（0 桌邊～1 盤子）的地方，往左手邊 off 遠 */
function beside(game: TowerDefense, t: number, off: number): Point {
  const trail = route(game);
  const i = Math.floor(trail.length * t);
  const [p, q] = [trail[i], trail[i + 1]];
  const d = Math.hypot(q.x - p.x, q.y - p.y);
  return { x: p.x + ((q.y - p.y) / d) * off, y: p.y - ((q.x - p.x) / d) * off };
}
function hold(game: TowerDefense, kind: ItemKind, { x, y }: Point) {
  expect(game.refuse(kind, x, y), `${kind} 要放得下才問得出來`).toBeNull();
  const { cake } = game.layout;
  return { kind, x, y, level: 0, angle: Math.atan2(y - cake.y, x - cake.x) };
}
const match = (game: TowerDefense, kind: ItemKind, at: Point) => findMatch(game, hold(game, kind, at))?.id ?? null;

describe('拖的時候說湊得起來', () => {
  it('辣椒在醬油旁邊，而且螞蟻踩得到，才算', () => {
    const game = table();
    const soy = beside(game, 0.5, 0);
    game.place('soy', soy.x, soy.y);
    expect(match(game, 'chili', beside(game, 0.3, 0))).toBe('sizzle');
    // 就在醬油旁邊，但是螞蟻不走那邊
    expect(match(game, 'chili', { x: soy.x, y: soy.y + 66 })).toBeNull();
  });

  it('醬油倒在沒有螞蟻的地方，旁邊放什麼都不算', () => {
    const game = table();
    const { w, h } = game.layout;
    game.place('soy', w * 0.8, h * 0.85);
    for (const kind of ['zapper', 'chili', 'salt'] as const) expect(match(game, kind, { x: w * 0.74, y: h * 0.85 }), kind).toBeNull();
  });

  it('圍爐：辣椒要碰得到螞蟻圍著糖吃的那一邊，放在背面不算', () => {
    const game = table();
    const sugar = beside(game, 0.5, 60);
    game.place('sugar', sugar.x, sugar.y);
    expect(match(game, 'chili', beside(game, 0.42, 34))).toBe('hotpot');
    expect(match(game, 'chili', beside(game, 0.5, 118))).toBeNull();
  });

  it('鴻門宴、導電、醃漬、煽風點火擺在路邊都認得出來', () => {
    const pairs: [ItemKind, number, number, ItemKind, number, number, string][] = [
      ['sugar', 0.5, 40, 'zapper', 0.42, -24, 'trap'], ['soy', 0.5, 0, 'zapper', 0.5, 44, 'conduct'],
      ['soy', 0.5, 0, 'salt', 0.6, 44, 'pickle'], ['chili', 0.6, 26, 'fan', 0.7, 26, 'bellows'],
    ];
    for (const [a, ta, da, b, tb, db, id] of pairs) {
      const game = table();
      const at = beside(game, ta, da);
      expect(game.place(a, at.x, at.y), id).toBeTruthy();
      expect(match(game, b, beside(game, tb, db)), id).toBe(id);
    }
  });

  it('前面已經有人把螞蟻電光了，後面放方糖和電蚊拍就不算；放到前面去才算', () => {
    const game = table();
    const soy = beside(game, 0.4, 0);
    game.place('soy', soy.x, soy.y);
    const zapper = beside(game, 0.42, 46);
    game.place('zapper', zapper.x, zapper.y);
    expect(match(game, 'sugar', beside(game, 0.75, 36))).toBeNull();
    expect(match(game, 'sugar', beside(game, 0.3, 34))).toBe('trap');
  });

  it('功勞要是手上這一樣的：桌上本來就在導電，多拿一支放在角落不算', () => {
    const game = table();
    const soy = beside(game, 0.5, 0);
    game.place('soy', soy.x, soy.y);
    const zapper = beside(game, 0.5, 44);
    game.place('zapper', zapper.x, zapper.y);
    expect(match(game, 'zapper', { x: 60, y: game.layout.h - 50 })).toBeNull();
  });

  it('同一個地方湊得出兩道，先講還沒湊過的那道', () => {
    const game = table();
    const chili = beside(game, 0.3, 0);
    game.place('chili', chili.x, chili.y);
    const zapper = beside(game, 0.5, 60);
    game.place('zapper', zapper.x, zapper.y);
    const held = hold(game, 'sugar', beside(game, 0.5, -30));
    expect(findMatch(game, held, new Set(['trap', 'hotpot']))).toBeTruthy();
    expect(findMatch(game, held, new Set(['trap']))?.id).toBe('hotpot');
    expect(findMatch(game, held, new Set(['hotpot']))?.id).toBe('trap');
  });

  it('預演不會動到正在玩的這一局', () => {
    const game = table();
    const soy = beside(game, 0.5, 0);
    game.place('soy', soy.x, soy.y);
    game.drain();
    const before = JSON.stringify([game.items, game.coins, game.wave, game.phase, game.time, game.ants]);
    match(game, 'chili', beside(game, 0.3, 0));
    expect(JSON.stringify([game.items, game.coins, game.wave, game.phase, game.time, game.ants])).toBe(before);
    expect(game.drain()).toEqual([]);
  });

  it('搬動桌上的東西：拿走原本那一個再演，不會跟自己湊', () => {
    const game = table();
    const at = beside(game, 0.5, 0);
    const soy = game.place('soy', at.x, at.y)!;
    expect(findMatch(game, { ...soy, x: at.x + 20 })).toBeNull();
    const chili = beside(game, 0.3, 0);
    game.place('chili', chili.x, chili.y);
    expect(findMatch(game, { ...soy, x: at.x + 6 })?.id).toBe('sizzle');
    expect(findMatch(game, { ...soy, x: game.layout.w - 60, y: game.layout.h - 60 })).toBeNull();
  });

  it('一幀演一點，手停著答案就會出來；手一拿開就忘掉', () => {
    const game = table();
    const soy = beside(game, 0.5, 0);
    game.place('soy', soy.x, soy.y);
    const scout = createScout();
    const held = hold(game, 'chili', beside(game, 0.3, 0));
    let frames = 0;
    while (!scout(game, held, 1) && frames < 5000) frames++;
    expect(scout(game, held)?.id).toBe('sizzle');
    expect(scout(game, null)).toBeNull();
  });
});

describe('湊到一道菜', () => {
  const run = (game: TowerDefense, seconds: number) => {
    const events: GameEvent[] = [];
    for (let i = 0; i < seconds / STEP; i++) {
      game.step(STEP);
      events.push(...game.drain());
    }
    return events.filter((e) => e.type === 'recipe').map((e) => e.id);
  };
  /** 一隻一隻來，前一隻死透了下一隻才上桌，桌上永遠只有一隻 */
  const trickle = (game: TowerDefense, count: number) => {
    game.plan = () => ({ n: 1, groups: [{ kind: 'worker', count, gate: 0, at: 0, gap: 14 }], guest: null });
    game.callWave();
    return run(game, 14 * count);
  };
  const kitchen = () => {
    const game = table();
    const soy = beside(game, 0.5, 0);
    const chili = beside(game, 0.3, 0);
    game.place('soy', soy.x, soy.y);
    game.place('chili', chili.x, chili.y);
    return game;
  };

  it('同一波累計三隻就算，不用三隻同時活著', () => {
    expect(trickle(kitchen(), 3)).toEqual(['sizzle']);
  });

  it('兩隻不算，下一波重新數', () => {
    const game = kitchen();
    expect(trickle(game, 2)).toEqual([]);
    expect(trickle(game, 2)).toEqual([]);
  });

  it('只有一樣東西，怎麼打都不會湊到', () => {
    for (const kind of Object.keys(ITEMS) as ItemKind[]) {
      const game = table();
      const at = beside(game, 0.5, 30);
      game.place(kind, at.x, at.y);
      game.callWave();
      expect(run(game, 25), kind).toEqual([]);
    }
  });
});
