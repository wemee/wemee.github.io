/**
 * 拖東西的時候，放在這裡跟桌上哪一樣會湊成一道菜。
 * 不用距離去猜：照現在的桌子另開一局，把手上的東西擺下去，下一波在背後先演一遍，看螞蟻是不是真的吃到。
 * 所以畫面說湊得起來，照著放就一定湊得起來。
 */
import { ITEMS, RECIPES, RECIPE_IDS, SERVING } from './config';
import type { TowerDefense } from './core';
import type { Item, ItemKind, Point, RecipeId } from './types';

/** 手上的東西；id 是桌上本來就有、正在搬的那一個 */
export interface Held extends Point {
  kind: ItemKind;
  level: number;
  angle: number;
  id?: number;
}
export interface Match {
  id: RecipeId;
  /** 桌上的另一樣 */
  item: Item;
}

/** 演多久還沒湊到就算了（遊戲裡的秒數） */
const LIMIT = 30;
/** 先湊到的是老菜色，再多演幾秒，看有沒有沒湊過的 */
const ENCORE = 6;
/** 演幾步喘一口氣，讓畫面有機會更新 */
const SLICE = 20;
const NEW = 1e9;

/** 一段一段演，中間隨時可以不演了 */
function* rehearse(game: TowerDefense, held: Held, known: ReadonlySet<RecipeId>): Generator<undefined, Match | null> {
  const others = game.items.filter((i) => i.id !== held.id);
  const pairs = RECIPE_IDS.filter((id) => RECIPES[id].of.includes(held.kind));
  if (!others.some((i) => i.kind !== held.kind && pairs.some((id) => RECIPES[id].of.includes(i.kind)))) return null;

  const mine: Item = { ...held, id: held.id ?? NEW, bites: 0, cool: 0, offUntil: 0, toppled: false, spent: 0, eager: -1 };
  const stage = game.rehearsal([...others, mine]);
  const eaters = new Map<string, Set<number>>();
  let match: Match | null = null;
  let until = LIMIT;
  stage.onServe = (id, ant, by) => {
    // 扛著蛋糕往回走才吃到的不算：蛋糕都被咬了，不能叫人這樣擺
    if ((match && known.has(id)) || ant.carry.length || !by.includes(mine.id)) return;
    const mate = by[0] === mine.id ? by[1] : by[0];
    const key = `${id}:${mate}`;
    let ants = eaters.get(key);
    if (!ants) eaters.set(key, (ants = new Set()));
    const item = ants.add(ant.id).size >= SERVING && game.item(mate);
    if (!item) return;
    match = { id, item };
    until = known.has(id) ? stage.time + ENCORE : 0;
  };
  while (stage.phase === 'wave' && stage.time < until) {
    for (let i = 0; i < SLICE; i++) stage.step();
    stage.drain();
    yield;
  }
  return match;
}

/** 一口氣演完，測試用 */
export function findMatch(game: TowerDefense, held: Held, known: ReadonlySet<RecipeId> = new Set()): Match | null {
  const run = rehearse(game, held, known);
  for (;;) {
    const { done, value } = run.next();
    if (done) return value ?? null;
  }
}

const same = (a: Held, b: Held, within: number) => a.kind === b.kind && a.id === b.id && Math.hypot(a.x - b.x, a.y - b.y) <= within;

/** 每一幀問一次，一幀最多演 budget 毫秒。手停下來（或拖得慢）答案就出來 */
export function createScout(known: ReadonlySet<RecipeId> = new Set()) {
  let run: { at: Held; steps: ReturnType<typeof rehearse> } | null = null;
  let last: { at: Held; match: Match | null } | null = null;
  return (game: TowerDefense, held: Held | null, budget = 5): Match | null => {
    if (!held) {
      run = last = null;
      return null;
    }
    // 手已經走遠了，這一場演完也沒用
    if (run && !same(run.at, held, 24)) run = null;
    if (!run && !(last && same(last.at, held, 2))) run = { at: held, steps: rehearse(game, held, known) };
    const until = performance.now() + budget;
    while (run && performance.now() < until) {
      const { done, value } = run.steps.next();
      if (!done) continue;
      last = { at: run.at, match: value ?? null };
      run = null;
    }
    return last && same(last.at, held, 12) ? last.match : null;
  };
}

export const describePair = (id: RecipeId) => RECIPES[id].of.map((k) => ITEMS[k].name).join('＋');
