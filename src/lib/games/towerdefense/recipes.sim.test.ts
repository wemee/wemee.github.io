/** 畫面說「湊得起來」，照著擺就一定要算到。用真的波次驗，不是用擺好的靶子。 */
import { describe, expect, it } from 'vitest';
import { createRng, type Rng } from '@/lib/kit/rng';
import { RECIPES, RECIPE_IDS } from './config';
import { STEP, TowerDefense } from './core';
import { findMatch } from './recipes';
import type { ItemKind, Point, RecipeId } from './types';

const TRIES = 24;

const spot = (rng: Rng, { x, y }: Point, from: number, to: number) => {
  const a = rng.range(0, Math.PI * 2);
  const r = rng.range(from, to);
  return { x: x + Math.cos(a) * r, y: y + Math.sin(a) * r };
};
/** 拖到這裡會不會出現「？」（名字對的那一道） */
function hinted(game: TowerDefense, kind: ItemKind, { x, y }: Point, id: RecipeId): boolean {
  if (game.refuse(kind, x, y)) return false;
  const { cake } = game.layout;
  return findMatch(game, { kind, x, y, level: 0, angle: Math.atan2(y - cake.y, x - cake.x) })?.id === id;
}
/** 打完接下來這一波，有沒有蓋到那個章 */
function cooked(game: TowerDefense, id: RecipeId): boolean {
  game.callWave();
  while (game.phase === 'wave' && !game.stats.recipes.has(id)) game.step(STEP);
  return game.stats.recipes.has(id);
}
/** 照提示放 TRIES 次，算到的比例。deal 發一桌，回傳手上該拿什麼、打算放哪；不能放就回 null */
function honesty(id: RecipeId, seed: string, deal: (rng: Rng, n: number) => [TowerDefense, ItemKind, Point] | null): number {
  const rng = createRng(seed);
  let hit = 0;
  for (let n = 0; n < TRIES; ) {
    const table = deal(rng, n);
    if (!table) continue;
    const [game, kind, at] = table;
    if (!hinted(game, kind, at, id)) continue;
    game.place(kind, at.x, at.y);
    hit += Number(cooked(game, id));
    n++;
  }
  return hit / TRIES;
}
/** 第 wave 波打完、下一波還沒來的空桌子 */
function table(aspect: number, wave: number, n: number) {
  const game = new TowerDefense({ aspect, seed: `table-${n}` });
  game.coins = 999;
  game.wave = wave;
  game.waiting = false;
  return { game, trail: game.nav.trail(0, game.layout.gates[game.activeGates()[0]], 10, game.layout.plate) };
}

for (const [name, aspect] of [['桌機的橫桌', 1.95], ['手機的直桌', 0.62]] as const) {
  describe(name, { timeout: 120_000 }, () => {
    for (const id of RECIPE_IDS) {
      it(`${RECIPES[id].name}：出現「？」就放下去，下一波就會算到`, () => {
        const rate = honesty(id, `hint:${id}`, (rng, n) => {
          const { game, trail } = table(aspect, 1 + (n % 5), n);
          const [first, second] = rng.chance(0.5) ? RECIPES[id].of : [...RECIPES[id].of].reverse();
          const a = spot(rng, trail[Math.floor(trail.length * rng.range(0.3, 0.85))], 0, 60);
          return game.place(first, a.x, a.y) && [game, second, spot(rng, a, 20, 110)];
        });
        expect(rate).toBeGreaterThanOrEqual(0.95);
      });
    }

    // 桌上已經有教學那一組：後面放得再對，螞蟻也可能先被電光了
    const arrivals: [string, RecipeId, ItemKind, number, ItemKind?][] = [
      ['第 1 波後辣椒上桌，放醬油旁邊', 'sizzle', 'chili', 1],
      ['第 2 波後方糖上桌，放電蚊拍旁邊', 'trap', 'sugar', 2],
      ['第 3 波後電風扇上桌，放辣椒旁邊', 'bellows', 'fan', 3, 'chili'],
      ['加一罐鹽', 'pickle', 'salt', 1],
      ['方糖旁邊放辣椒', 'hotpot', 'chili', 2, 'sugar'],
    ];
    for (const [title, id, kind, wave, before] of arrivals) {
      it(`第一次玩，桌上有醬油和電蚊拍。${title}：看到「？」才放，一定蓋到${RECIPES[id].name}的章`, () => {
        const rate = honesty(id, `first:${id}`, (rng, n) => {
          const { game, trail } = table(aspect, wave, n);
          const mid = trail[Math.floor(trail.length * 0.56)];
          game.place('soy', mid.x, mid.y);
          for (let r = 40; !game.items[1] && r < 80; r += 6) game.place('zapper', mid.x + 14, mid.y + r);
          if (before) {
            const at = spot(rng, mid, 20, 130);
            if (!game.place(before, at.x, at.y)) return null;
          }
          return [game, kind, spot(rng, mid, 20, 150)];
        });
        expect(rate).toBeGreaterThanOrEqual(0.95);
      });
    }
  });
}
