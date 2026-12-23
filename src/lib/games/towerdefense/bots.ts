/**
 * 機器人玩家。兩個用途：balance.sim.test.ts 用它們量平衡；開場沒人玩的時候由 comboBot 上場示範。
 * 都只用玩家也做得到的事：擺、升級、撿蛋糕屑、打手、丟拖鞋。
 */
import { createRng } from '@/lib/kit/rng';
import { ITEMS, ITEM_KINDS, type Layout } from './config';
import { STEP, TowerDefense } from './core';
import type { ItemKind, Point } from './types';

export interface Bot {
  /** 每 0.5 秒叫一次 */
  think(game: TowerDefense): void;
}

/** 在 (x, y) 附近找一個放得下的地方 */
function placeNear(game: TowerDefense, kind: ItemKind, at: Point, spread = 60): boolean {
  if (game.coins < ITEMS[kind].tiers[0].cost) return false;
  for (let r = 0; r <= spread; r += 9) {
    const n = r ? Math.ceil(r / 5) : 1;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r;
      if (game.place(kind, at.x + Math.cos(a) * r, at.y + Math.sin(a) * r)) return true;
    }
  }
  return false;
}

/** 手眼協調：不是每顆屑都救得到 */
function hands(game: TowerDefense, rng: ReturnType<typeof createRng>, skill: number) {
  const crumb = game.crumbs[0];
  if (crumb && rng.chance(0.45 * skill)) game.rescue(crumb.x, crumb.y);
  const h = game.hand;
  if (h && h.state !== 'warn' && rng.chance(skill)) game.slap(h.x, h.y);
  const roach = game.ants.find((a) => a.kind === 'roach');
  if (roach && game.slippers && rng.chance(0.25 * skill)) game.slam(roach.x + rng.range(-40, 40), roach.y + rng.range(-40, 40));
}

const trailOf = (game: TowerDefense, gate: number) =>
  game.nav.trail(0, game.layout.gates[gate], 10, game.layout.plate);

/** 亂放的人：有錢就隨便買一樣，丟在螞蟻走的路附近 */
export function casualBot(seed = 1): Bot {
  const rng = createRng(seed);
  let next: ItemKind = rng.pick(ITEM_KINDS);
  return {
    think(game) {
      hands(game, rng, 0.5);
      if (game.coins < ITEMS[next].tiers[0].cost || rng.chance(0.4)) return;
      const trail = trailOf(game, rng.pick(game.activeGates()));
      const p = rng.pick(trail);
      const angle = rng.range(0, Math.PI * 2);
      const r = rng.range(0, 90);
      // 有時候會想到要把舊的加大
      const old = game.items.length > 5 && rng.chance(0.35) ? rng.pick(game.items) : null;
      if (old) game.upgrade(old.id);
      else if (game.place(next, p.x + Math.cos(angle) * r, p.y + Math.sin(angle) * r)) next = rng.pick(ITEM_KINDS);
    },
  };
}

/** 新手：照著開場的提示擺了醬油和電蚊拍，之後就亂買 */
export function newbieBot(seed = 1): Bot {
  const rest = casualBot(seed);
  return {
    think(game) {
      if (game.items.length >= 2) return rest.think(game);
      const trail = trailOf(game, 0);
      const p = trail[Math.floor(trail.length * 0.6)];
      if (game.items.length === 0) placeNear(game, 'soy', p);
      else placeNear(game, 'zapper', { x: p.x, y: p.y + 48 });
    },
  };
}

/** 只認得一種東西的人。會挑好位置、會升級，就是不換 */
export function onlyBot(kind: ItemKind, { max = Infinity, seed = 1 } = {}): Bot {
  const rng = createRng(seed);
  return {
    think(game) {
      hands(game, rng, 0.8);
      const mine = game.items;
      if (mine.length < max && (mine.length < 4 || mine.length < game.wave * 0.7)) {
        const gates = game.activeGates();
        const trail = trailOf(game, gates[mine.length % gates.length]);
        const p = trail[Math.floor(trail.length * (0.85 - (mine.length % 5) * 0.12))];
        const off = kind === 'soy' ? 0 : 26;
        placeNear(game, kind, { x: p.x, y: p.y + off }, 90);
        return;
      }
      const next = [...mine].sort((a, b) => a.level - b.level)[0];
      if (next) game.upgrade(next.id);
    },
  };
}

/**
 * 會組合的人：在每條路上經營一個廚房——醬油鋪路、電蚊拍站旁邊、辣椒在前面點火，
 * 有錢先把電蚊拍加大。
 */
export function comboBot({ seed = 1, skill = 0.8 } = {}): Bot {
  const rng = createRng(seed);
  const menu: [ItemKind, number, number][] = [
    // 種類、路線上的位置（0 桌邊～1 盤子）、離路多遠
    ['soy', 0.62, 0],
    ['zapper', 0.62, 44],
    ['chili', 0.5, 16],
    ['soy', 0.8, 0],
    ['salt', 0.72, -46],
    ['sugar', 0.7, 34],
    ['zapper', 0.86, -40],
    ['soy', 0.42, 0],
    ['salt', 0.5, -40],
    ['zapper', 0.4, 44],
  ];
  const step = new Map<number, number>();
  const pending = new Map<number, number>();
  return {
    think(game) {
      hands(game, rng, skill);
      const gates = game.activeGates();
      // 哪條路的廚房最小就先顧哪條；第一條路要先有基本款才輪到別條
      const gate = gates.reduce((a, b) => ((step.get(b) ?? 0) < (step.get(a) ?? 0) ? b : a));
      const at = step.get(gate) ?? 0;
      const weak = game.items
        .filter((i) => i.level < 2 && i.kind !== 'sugar')
        .sort((a, b) => a.level - b.level || order(a.kind) - order(b.kind))[0];
      const upgradeFirst = at >= 3 && weak && game.items.filter((i) => i.level === weak.level).length > 2 + weak.level;
      if (upgradeFirst) {
        game.upgrade(weak.id);
        return;
      }
      const dish = menu[at];
      if (!dish) {
        if (weak) game.upgrade(weak.id);
        return;
      }
      const [kind, t, off] = dish;
      if (game.coins < ITEMS[kind].tiers[0].cost) return;
      const trail = trailOf(game, gate);
      const i = Math.min(Math.floor(trail.length * t), trail.length - 2);
      const p = trail[i];
      const q = trail[i + 1];
      const d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const ok = placeNear(game, kind, { x: p.x - ((q.y - p.y) / d) * off, y: p.y + ((q.x - p.x) / d) * off }, 50);
      const tries = (pending.get(gate) ?? 0) + 1;
      pending.set(gate, ok ? 0 : tries);
      if (ok || tries > 3) step.set(gate, at + 1);
    },
  };
}
/**
 * 開場示範用的一桌：兩灘醬油、一支電蚊拍，快轉到第一次大連鎖的前 lead 秒，
 * 一打開頁面就看得到最好看的那一刻。桌子的長寬比不同，螞蟻走到的時間也不同，所以先跑一次量時間。
 */
export function demoTable(layout: Layout, lead = 1.8): { game: TowerDefense; bot: Bot; boomAt: number } {
  const deal = () => {
    const game = new TowerDefense({ layout, seed: 'demo' });
    game.coins = 90;
    game.wave = 2;
    const trail = trailOf(game, 0);
    const at = (t: number) => trail[Math.floor((trail.length - 1) * t)];
    placeNear(game, 'soy', at(0.45));
    placeNear(game, 'soy', at(0.7));
    placeNear(game, 'zapper', { x: at(0.62).x + 14, y: at(0.62).y + 44 }, 90);
    game.callWave();
    return game;
  };
  const rehearsal = deal();
  let boomAt = 0;
  while (!boomAt && rehearsal.time < 12) {
    rehearsal.step(STEP);
    if (rehearsal.drain().some((e) => e.type === 'live')) boomAt = rehearsal.time;
  }
  const game = deal();
  while (game.time < boomAt - lead) game.step(STEP);
  game.drain();
  return { game, bot: comboBot({ seed: 3 }), boomAt };
}

const order = (kind: ItemKind) => ['zapper', 'soy', 'salt', 'chili', 'fan', 'sugar'].indexOf(kind);

export interface Log {
  n: number;
  cake: number;
  coins: number;
  items: string;
}

export interface Result {
  wave: number;
  minutes: number;
  bestChain: number;
  recipes: number;
  /** 每一波結束時蛋糕剩幾塊 */
  cake: number[];
  log: Log[];
}

/** 跑完一整局 */
export function playOut(bot: Bot, options: { seed: string; aspect?: number; maxWave?: number }): Result {
  const game = new TowerDefense(options);
  const cake: number[] = [];
  const log: Log[] = [];
  const maxWave = options.maxWave ?? 60;
  const limit = 90 * 60 * 60;
  for (let i = 0; game.phase !== 'over' && game.wave <= maxWave && i < limit; i++) {
    if (i % 30 === 0) bot.think(game);
    game.step(STEP);
    for (const e of game.drain()) if (e.type === 'clear') {
      cake.push(game.cakeLeft);
      log.push({ n: e.n, cake: game.cakeLeft, coins: game.coins, items: game.items.map((i) => i.kind.slice(0, 2) + (i.level + 1)).join(' ') });
    }
    // 什麼都不擺的機器人也要能開局
    if (i === 600 && game.waiting) game.callWave();
  }
  return { wave: game.wave, minutes: game.time / 60, bestChain: game.stats.bestChain, recipes: game.stats.recipes.size, cake, log };
}


/**
 * 一個小廚房守不守得住：把 kinds 擺在第一條路旁邊，放 20 隻工蟻過去，數漏掉幾隻。
 * 隨機試 tries 種擺法，由好到壞排，前四分之一就是「擺對位置」的成績。
 */
export function tryKitchen(kinds: ItemKind[], { aspect = 1.95, hardness = 6, tries = 24 } = {}): number[] {
  const rng = createRng(kinds.join());
  const leaks: number[] = [];
  for (let n = 0; n < tries; n++) {
    const game = new TowerDefense({ aspect, seed: 'kitchen' });
    game.plan = () => ({ n: hardness, groups: [{ kind: 'worker', count: 20, gate: 0, at: 0, gap: 0.42 }], guest: null });
    game.coins = 9999;
    const trail = trailOf(game, 0);
    const at = trail[Math.floor(trail.length * rng.range(0.35, 0.75))];
    for (const kind of kinds) {
      for (let t = 0; t < 60; t++) {
        const [a, r] = [rng.range(0, Math.PI * 2), rng.range(0, 75)];
        if (game.place(kind, at.x + Math.cos(a) * r, at.y + Math.sin(a) * r)) break;
      }
    }
    game.wave = hardness - 1;
    game.callWave();
    let leaked = 0;
    while (game.phase === 'wave' && game.time < 90) {
      game.step(STEP);
      const lost = game.ants.filter((a) => a.state === 'bite');
      leaked += lost.length;
      if (lost.length) game.ants = game.ants.filter((a) => a.state !== 'bite');
    }
    leaks.push(leaked);
  }
  return leaks.sort((a, b) => a - b);
}
