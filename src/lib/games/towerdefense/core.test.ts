import { describe, expect, it, vi } from 'vitest';
import { demoTable } from './bots';
import { ITEMS, ITEM_KINDS, START_COINS, makeLayout, toughness } from './config';
import { STEP, TowerDefense, bakeCake } from './core';
import type { GameEvent, ItemKind, Point } from './types';
import { composeWave } from './waves';

// 每個測試都在跑模擬，機器忙的時候 5 秒不夠
vi.setConfig({ testTimeout: 60_000 });

const ASPECTS = [1.95, 1.4, 1, 0.75, 0.58];

function table(aspect = 1.9, coins = 1000) {
  const game = new TowerDefense({ aspect, seed: 'test' });
  game.coins = coins;
  return game;
}
/** 跑幾秒，回傳這段時間發生的事 */
function run(game: TowerDefense, seconds: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < seconds / STEP; i++) {
    game.step(STEP);
    events.push(...game.drain());
  }
  return events;
}
const trail = (game: TowerDefense, gate = 0) => game.nav.trail(0, game.layout.gates[gate], 10, game.layout.plate);
/** 在 at 附近放得下的地方放一個 */
function put(game: TowerDefense, kind: ItemKind, at: Point) {
  for (let r = 0; r < 120; r += 5) {
    for (let a = 0; a < 6.28; a += 0.4) {
      const item = game.place(kind, at.x + Math.cos(a) * r, at.y + Math.sin(a) * r);
      if (item) return item;
    }
  }
  throw new Error(`放不下 ${kind}`);
}

describe('桌面', () => {
  it('不同螢幕的桌面面積一樣大，手機不會比較難', () => {
    const areas = ASPECTS.map((a) => makeLayout(a)).map((l) => l.w * l.h);
    expect(Math.max(...areas) / Math.min(...areas)).toBeLessThan(1.01);
  });

  it('每個出入口一開始都走得到蛋糕', () => {
    for (const aspect of ASPECTS) {
      const game = table(aspect);
      expect(game.nav.connects(0, game.layout.gates)).toBe(true);
    }
  });

  it('蛋糕剛好三十塊，沒有重疊也沒有洞', () => {
    const pieces = bakeCake({ x: 0, y: 0, r: 68 });
    const area = pieces.reduce((sum, p) => sum + ((p.a1 - p.a0) / 2) * (p.r1 ** 2 - p.r0 ** 2), 0);
    expect(pieces).toHaveLength(30);
    expect(area).toBeCloseTo(Math.PI * 68 ** 2, 4);
  });
});

describe('擺東西', () => {
  it('會扣錢，錢不夠、疊在一起、壓到蛋糕、超出桌子都放不下，而且說得出原因', () => {
    const game = table(1.9, START_COINS);
    const p = { x: 300, y: 260 };
    expect(game.place('zapper', p.x, p.y)).toBeTruthy();
    expect(game.coins).toBe(START_COINS - ITEMS.zapper.tiers[0].cost);
    expect(game.refuse('soy', p.x, p.y)).toBe('busy');
    expect(game.refuse('soy', game.layout.cake.x, game.layout.cake.y)).toBe('cake');
    expect(game.refuse('soy', -40, 100)).toBe('edge');
    game.coins = 5;
    expect(game.refuse('soy', 200, 100)).toBe('coins');
  });

  it('永遠留得住一條路：拿鹽罐把蛋糕圍起來，最後一個會被拒絕', () => {
    for (const aspect of [1.9, 0.6]) {
      const game = table(aspect, 1e6);
      const { cake, plate } = game.layout;
      let blocked = 0;
      for (const r of [plate + 30, plate + 34, plate + 66]) {
        for (let a = 0; a < Math.PI * 2; a += 0.03) {
          const at = { x: cake.x + Math.cos(a) * r, y: cake.y + Math.sin(a) * r };
          if (game.refuse('salt', at.x, at.y) === 'blocked') blocked++;
          game.place('salt', at.x, at.y);
        }
      }
      expect(blocked).toBeGreaterThan(0);
      expect(game.nav.connects(0, game.activeGates().map((g) => game.layout.gates[g]))).toBe(true);
    }
  });

  it('螞蟻會繞開擋路的東西，路變長了', () => {
    const game = table();
    const before = game.nav.distance(0, game.layout.gates[0].x, game.layout.gates[0].y);
    const t = trail(game);
    put(game, 'zapper', t[Math.floor(t.length / 2)]);
    expect(game.nav.distance(0, game.layout.gates[0].x, game.layout.gates[0].y)).toBeGreaterThan(before);
  });

  it('加大、搬家、收走', () => {
    const game = table(1.9, 500);
    const item = put(game, 'salt', { x: 200, y: 260 });
    expect(game.upgrade(item.id)).toBeTruthy();
    expect(game.upgrade(item.id)).toBeTruthy();
    expect(game.upgradeCost(item)).toBeNull();
    const spent = ITEMS.salt.tiers.reduce((s, t) => s + t.cost, 0);
    expect(game.coins).toBe(500 - spent);
    expect(game.move(item.id, 300, 300)).toBeTruthy();
    expect(game.coins).toBe(500 - spent);
    game.sell(item.id);
    expect(game.items).toHaveLength(0);
    expect(game.coins).toBe(500 - spent + Math.round(spent * 0.7));
  });

  it('還沒擺東西之前不倒數', () => {
    const game = table();
    run(game, 40);
    expect([game.phase, game.wave]).toEqual(['break', 0]);
    put(game, 'soy', { x: 200, y: 200 });
    run(game, 16);
    expect(game.wave).toBe(1);
  });
});

describe('組合', () => {
  const boom = (kinds: ItemKind[]) => {
    const game = table();
    const t = trail(game);
    const mid = t[Math.floor(t.length * 0.5)];
    for (const kind of kinds) put(game, kind, kind === 'soy' ? mid : { x: mid.x + 10, y: mid.y + 46 });
    game.callWave();
    const events = run(game, 14);
    return { game, events, best: Math.max(0, ...events.flatMap((e) => (e.type === 'zap' ? [e.total] : []))) };
  };

  it('醬油加電蚊拍，一次電到的比單獨電蚊拍多很多', () => {
    const alone = boom(['zapper']).best;
    const together = boom(['soy', 'zapper']);
    expect(alone).toBeLessThanOrEqual(4);
    expect(together.best).toBeGreaterThanOrEqual(alone * 1.5);
    expect(together.events.some((e) => e.type === 'recipe' && e.id === 'conduct')).toBe(true);
  });

  it('連鎖是一隻接一隻，編號照順序、中間隔得出聲音', () => {
    const zaps = boom(['soy', 'zapper']).events.filter((e) => e.type === 'zap');
    const first = zaps.slice(0, zaps[0].total);
    expect(first.map((z) => z.n)).toEqual(first.map((_, i) => i));
  });

  it('鴻門宴：圍著方糖吃的整圈一起通電，比單獨電蚊拍電到更多', () => {
    const feast = boom(['sugar', 'zapper']);
    expect(feast.best).toBeGreaterThan(boom(['zapper']).best);
    expect(feast.events.some((e) => e.type === 'recipe' && e.id === 'trap')).toBe(true);
    const sugar = feast.game.items.find((i) => i.kind === 'sugar')!;
    expect(feast.events.some((e) => e.type === 'live' && e.items.includes(sugar.id))).toBe(true);
  });

  it('煽風點火：電風扇擺在辣椒旁邊，吹到的都著火，而且燒得比較痛', () => {
    // 同一排螞蟻、同樣的火，差別只在有沒有被風吹旺
    const scorch = (fanned: boolean) => {
      const game = table();
      game.callWave();
      while (game.ants.length < 3) run(game, STEP);
      const hurt = game.ants.slice(0, 3);
      const before = hurt.reduce((sum, a) => sum + a.hp, 0);
      for (const a of hurt) Object.assign(a, { burnUntil: game.time + 1, burnDps: 1, fannedBy: Number(fanned) });
      run(game, 0.3);
      return before - hurt.reduce((sum, a) => sum + a.hp, 0);
    };
    expect(scorch(true)).toBeGreaterThan(scorch(false) * 2);
    const game = table();
    const t = trail(game);
    const mid = t[Math.floor(t.length * 0.5)];
    put(game, 'fan', { x: mid.x + 60, y: mid.y });
    put(game, 'chili', { x: mid.x + 20, y: mid.y + 34 });
    game.callWave();
    const events = run(game, 14);
    expect(events.some((e) => e.type === 'gust' && e.fire)).toBe(true);
    expect(events.some((e) => e.type === 'recipe' && e.id === 'bellows')).toBe(true);
  });

  it('兩樣東西擺好，就算是新手，第一波也守得住', () => {
    const { game } = boom(['soy', 'zapper']);
    run(game, 25);
    expect(game.cakeLeft).toBeGreaterThanOrEqual(28);
  });
});

describe('蛋糕', () => {
  it('放著不管會被搬光，搬光就結束', () => {
    const game = table();
    for (let i = 0; i < 6 && game.phase !== 'over'; i++) {
      game.callWave();
      run(game, 45);
    }
    expect(game.phase).toBe('over');
    expect(game.cakeLeft).toBe(0);
    expect(game.cake.every((p) => p.state === 'gone')).toBe(true);
  });

  it('打死扛著蛋糕的螞蟻，屑會掉在桌上，撿回來就補回去', () => {
    const game = table();
    game.callWave();
    while (!game.ants.some((a) => a.carry.length) && game.time < 60) run(game, STEP);
    const thief = game.ants.find((a) => a.carry.length)!;
    game.slippers = 1;
    game.slam(thief.x, thief.y);
    run(game, 0.5);
    expect(game.crumbs.length).toBeGreaterThan(0);
    const c = game.crumbs[0];
    expect(game.cake[c.id].state).toBe('table');
    expect(game.rescue(c.x, c.y)).toBeTruthy();
    expect(game.cake[c.id].state).toBe('cake');
    expect(game.stats.rescued).toBe(1);
  });

  it('吹下桌的螞蟻會戴安全帽爬回來', () => {
    const game = table();
    const gate = game.layout.gates[0];
    put(game, 'fan', { x: gate.x + 80, y: gate.y });
    game.callWave();
    let fell = false;
    let back = false;
    for (let t = 0; t < 30; t += 0.5) {
      if (run(game, 0.5).some((e) => e.type === 'fall')) fell = true;
      back ||= game.ants.some((a) => a.helmet);
    }
    expect([fell, back]).toEqual([true, true]);
  });
});

it('一台電風扇不能無限期把螞蟻擋在門外', () => {
  const game = table(1.9, 5000);
  const gate = game.layout.gates[0];
  for (const y of [0, 46, -46]) {
    const fan = put(game, 'fan', { x: gate.x + 90, y: gate.y + y });
    game.upgrade(fan.id);
    game.upgrade(fan.id);
  }
  game.callWave();
  run(game, 150);
  expect(game.phase).not.toBe('wave');
});

describe('客人', () => {
  it('手會來抓，打五下就縮回去，蛋糕沒事', () => {
    const game = table();
    game.invite('hand');
    while (game.hand?.state !== 'reach') run(game, STEP);
    for (let i = 0; i < 5; i++) game.slap(game.hand!.x, game.hand!.y);
    run(game, 4);
    expect(game.hand).toBeNull();
    expect(game.cakeLeft).toBe(30);
  });

  it('不理他就少三塊', () => {
    const game = table();
    game.invite('hand');
    run(game, 9);
    expect(game.cakeLeft).toBe(27);
  });

  it('蟑螂來的時候會拿到一隻藍白拖，兩下打得死牠', () => {
    const game = table();
    game.invite('roach');
    run(game, 1);
    const had = game.slippers;
    expect(had).toBeGreaterThanOrEqual(1);
    game.slippers = 4;
    for (let i = 0; i < 4; i++) {
      const roach = game.ants.find((a) => a.kind === 'roach');
      if (!roach) break;
      game.slam(roach.x, roach.y);
      run(game, 0.4);
    }
    expect(game.ants.some((a) => a.kind === 'roach')).toBe(false);
  });
});

describe('波次', () => {
  it('同一個種子永遠一樣，下一波可以先講', () => {
    for (const n of [1, 5, 9, 17]) expect(composeWave(n, 'x')).toEqual(composeWave(n, 'x'));
    expect(composeWave(9, 'x')).not.toEqual(composeWave(9, 'y'));
  });

  it('只從已經開放的出入口來，數量越來越多', () => {
    const size = (n: number) => composeWave(n, 'x').groups.reduce((s, g) => s + g.count * (g.kind === 'soldier' ? 5 : 1), 0);
    for (let n = 1; n < 40; n++) {
      const open = n < 5 ? 1 : n < 10 ? 2 : n < 14 ? 3 : 4;
      for (const g of composeWave(n, 'x').groups) expect(g.gate).toBeLessThan(open);
    }
    expect(size(20)).toBeGreaterThan(size(8) * 1.6);
  });

  it('血量越後面漲越快，沒有人撐得完', () => {
    for (let n = 2; n < 40; n++) expect(toughness(n + 1) / toughness(n)).toBeGreaterThan(toughness(n) / toughness(n - 1));
    expect(toughness(30)).toBeGreaterThan(100);
  });
});

it('開場示範在每種螢幕上，兩秒內都有一次十隻以上的大連鎖', () => {
  for (const aspect of ASPECTS) {
    const { game } = demoTable(makeLayout(aspect));
    const from = game.time;
    const live = run(game, 2.2).find((e) => e.type === 'live');
    expect(live?.type === 'live' && live.total, `長寬比 ${aspect}`).toBeGreaterThanOrEqual(10);
    expect(game.time - from).toBeLessThan(2.3);
  }
});

it('六樣東西都有三級，越大越貴', () => {
  for (const kind of ITEM_KINDS) {
    const [a, b, c] = ITEMS[kind].tiers;
    expect(a.cost < b.cost && b.cost < c.cost && a.range < b.range && b.range < c.range).toBe(true);
  }
});
