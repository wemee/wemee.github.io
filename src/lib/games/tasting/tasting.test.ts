import { describe, expect, it } from 'vitest';
import { createCustomer, HABITS } from './customer';
import { back, CLERKS, FAR, FLOORS, Grid, gridOf } from './maps';
import { codeOf, dutyOf, type OddsFile } from './odds';
import oddsFile from './odds.json';
import { aim, anchor, forecast, pick, type Mate } from './orders';
import { DUTY, paceOf, RULES, TICKS } from './rules';
import { TastingCore, type TastingConfig } from './TastingCore';
import { STEP, type ClerkId, type Dir, type GameEvent, type Order, type PlayFrame, type Spot } from './types';

const UP = 0, LEFT = 1, DOWN = 2, RIGHT = 3;
const day = gridOf(FLOORS[0]);
const openCells = (g: Grid) => [...g.exits.keys()].filter((i) => g.exits[i] > 0);

describe('地圖', () => {
  it.each(FLOORS.map((f) => [f.id, f] as const))('%s：對稱、四張折價券、一個起點、一扇門', (_, floor) => {
    expect(floor.rows).toHaveLength(21);
    for (const row of floor.rows) {
      expect(row).toHaveLength(19);
      expect([...row].reverse().join('')).toBe(row);
    }
    const all = floor.rows.join('');
    const count = (c: string) => all.split(c).length - 1;
    expect([count('o'), count('S'), count('-'), count('T')]).toEqual([4, 1, 1, 2]);
    const g = gridOf(floor);
    expect(g.isOpen(g.door)).toBe(true);
    // 門口左右都走得出去，門的正下方是服務台，四個人坐得下
    expect(g.next[g.door * 4 + LEFT]).toBeGreaterThan(0);
    expect(g.seats).toHaveLength(3);
    expect(new Set(CLERKS.map((id) => `${floor.stalls[id].x},${floor.stalls[id].y}`)).size).toBe(4);
    for (const id of CLERKS) expect(g.isOpen(g.at(floor.stalls[id].x, floor.stalls[id].y))).toBe(true);
  });

  it.each(FLOORS.map((f) => [f.id, f] as const))('%s：沒有死巷、沒有 2×2 空地、每格走得到、沒有只有一個口的口袋', (_, floor) => {
    const g = gridOf(floor);
    const open = openCells(g);
    for (const i of open) {
      expect(g.exits[i]).toBeGreaterThan(1);
      expect(g.walk(g.start, i)).toBeLessThan(FAR);
      if (g.xs[i] < g.w - 1) expect([i, i + 1, i + g.w, i + g.w + 1].every((c) => g.isOpen(c))).toBe(false);
    }
    // 隨便封掉一格，其他地方還是互相走得到
    for (const shut of open) {
      const queue = [open.find((i) => i !== shut)!];
      const seen = new Set([shut, queue[0]]);
      while (queue.length) {
        const at = queue.pop()!;
        for (let d = 0; d < 4; d++) {
          const to = g.next[at * 4 + d];
          if (to >= 0 && !seen.has(to)) seen.add(to) && queue.push(to);
        }
      }
      expect(seen.size).toBe(open.length);
    }
  });

  it('左右電梯相通', () => {
    for (const floor of FLOORS) {
      const g = gridOf(floor);
      const y = floor.rows.findIndex((r) => r[0] === 'T');
      expect(g.next[g.at(0, y) * 4 + LEFT]).toBe(g.at(18, y));
      expect(g.next[g.at(18, y) * 4 + RIGHT]).toBe(g.at(0, y));
    }
  });

  it('三張的走法不一樣：週年慶岔路最少，打烊後彎最多、沒有長直道', () => {
    const shape = FLOORS.map((floor) => {
      const g = gridOf(floor);
      const open = openCells(g);
      const straight = (i: number) => (g.next[i * 4] >= 0) === (g.next[i * 4 + 2] >= 0);
      const run = (i: number, d: number): number => {
        let n = 1;
        for (let at = g.next[i * 4 + d]; at >= 0 && n < 21; at = g.next[at * 4 + d]) n++;
        return n;
      };
      return {
        forks: open.filter((i) => g.exits[i] > 2).length,
        bends: open.filter((i) => g.exits[i] === 2 && !straight(i)).length,
        longest: Math.max(...open.flatMap((i) => [run(i, DOWN), run(i, RIGHT)])),
      };
    });
    const [d, s, c] = shape;
    expect(s.forks).toBeLessThan(d.forks * 0.7);
    expect(c.bends).toBeGreaterThan(d.bends * 1.4);
    expect(c.longest).toBeLessThanOrEqual(9);
    expect(d.longest).toBe(17);
  });
});

describe('四條口令', () => {
  const mate = (id: ClerkId, order: Order, x: number, y: number): Mate => ({ id, order, x, y });
  const at = (x: number, y: number, dir: Dir) => ({ x, y, dir });
  const stall: Spot = { x: 1, y: 19 };
  const target = (order: Order, me: Mate, who: ReturnType<typeof at>, team: Mate[] = [me]) => aim(order, me, who, team, stall);

  it('盯著他：就是他那一格', () => {
    expect(target('chase', mate('jerky', 'chase', 3, 3), at(9, 15, LEFT))).toEqual({ target: { x: 9, y: 15 }, via: null });
  });

  it('堵前面：前方四格，往上也不會多偏左；可以瞄到地圖外', () => {
    const me = mate('mochi', 'ahead', 3, 3);
    expect(target('ahead', me, at(9, 11, UP)).target).toEqual({ x: 9, y: 7 });
    expect(target('ahead', me, at(9, 11, LEFT)).target).toEqual({ x: 5, y: 11 });
    expect(target('ahead', me, at(9, 11, DOWN)).target).toEqual({ x: 9, y: 15 });
    expect(target('ahead', me, at(9, 11, RIGHT)).target).toEqual({ x: 13, y: 11 });
    expect(target('ahead', me, at(1, 1, UP)).target).toEqual({ x: 1, y: -3 });
    expect(target('ahead', me, at(17, 19, RIGHT)).target).toEqual({ x: 21, y: 19 });
  });

  it('包另一頭：從盯著他的人拉線到他前方兩格，再延長一倍', () => {
    const me = mate('milk', 'flank', 17, 19);
    const flank = (jx: number, jy: number, who: ReturnType<typeof at>) => target('flank', me, who, [mate('jerky', 'chase', jx, jy), me]);
    expect(flank(5, 11, at(9, 11, RIGHT))).toEqual({ target: { x: 17, y: 11 }, via: { from: { x: 5, y: 11 }, mid: { x: 11, y: 11 } } });
    expect(flank(8, 5, at(5, 5, UP)).target).toEqual({ x: 2, y: 1 });
    expect(flank(9, 7, at(9, 15, LEFT)).target).toEqual({ x: 5, y: 23 });
    expect(flank(1, 1, at(1, 5, DOWN)).target).toEqual({ x: 1, y: 13 });
    // 兩個人疊在一起時，就是他前方四格
    expect(flank(9, 11, at(9, 11, UP)).target).toEqual({ x: 9, y: 7 });
  });

  it('包另一頭要跟誰拉線：離客人最近的同事，有人盯著他就優先找他', () => {
    const me = mate('milk', 'flank', 9, 12);
    const who: Spot = { x: 9, y: 11 };
    const near = mate('mochi', 'ahead', 9, 10);
    const farChase = mate('orange', 'chase', 1, 1);
    const nearChase = mate('jerky', 'chase', 9, 5);
    expect(anchor('milk', who, [near, me, farChase])).toBe(farChase);
    expect(anchor('milk', who, [nearChase, near, me, farChase])).toBe(nearChase);
    expect(anchor('milk', who, [mate('jerky', 'shy', 1, 1), near, me])).toBe(near);
    // 一樣近照出場順序；只剩自己就直接盯著他
    const twins = [mate('jerky', 'flank', 9, 9), mate('mochi', 'flank', 9, 13), me];
    expect(anchor('milk', who, twins)).toBe(twins[0]);
    expect(target('flank', me, at(9, 11, UP), [me])).toEqual({ target: who, via: null });
  });

  it('遠追近閃：超過八格才追，剛好八格就回攤位', () => {
    const shy = (x: number, y: number) => target('shy', mate('orange', 'shy', x, y), at(9, 11, UP)).target;
    expect(shy(17, 11)).toEqual(stall);
    expect(shy(17, 12)).toEqual({ x: 9, y: 11 });
    expect(shy(9, 3)).toEqual(stall);
    expect(shy(9, 2)).toEqual({ x: 9, y: 11 });
    expect(shy(14, 17)).toEqual(stall); // √61
    expect(shy(15, 17)).toEqual({ x: 9, y: 11 }); // √72
  });

  it('岔路：選直線距離最近的，平手時上、左、下、右，而且不回頭', () => {
    const go = (x: number, y: number, heading: Dir, tx: number, ty: number) => pick(day, day.at(x, y), heading, { x: tx, y: ty });
    // (5,9) 可以往上、左、下；(13,9) 可以往上、下、右
    expect(go(5, 9, UP, 4, 8)).toBe(UP);
    expect(go(5, 9, DOWN, 4, 10)).toBe(LEFT);
    expect(go(13, 9, DOWN, 14, 10)).toBe(DOWN);
    expect(go(13, 9, LEFT, 14, 9)).toBe(UP); // 目標在背後也不能掉頭，上下一樣近就往上
    expect(go(5, 9, UP, 5, 19)).toBe(LEFT); // 想往下，可是他正從下面上來
    for (const floor of FLOORS) {
      const g = gridOf(floor);
      for (const cell of openCells(g)) for (const d of [0, 1, 2, 3] as Dir[]) {
        if (g.next[cell * 4 + back(d)] < 0) continue;
        const out = pick(g, cell, d, { x: 9, y: 11 });
        expect(out).not.toBe(back(d));
        expect(g.next[cell * 4 + out]).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('path：一格接一格，最多 12 格，走到瞄準點就停', () => {
    const far = forecast(day, day.at(1, 7), RIGHT, RIGHT, { x: 17, y: -5 });
    expect(far).toHaveLength(12);
    far.reduce((a, b) => {
      expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBe(1);
      return b;
    });
    expect(forecast(day, day.at(1, 7), RIGHT, RIGHT, { x: 5, y: 7 })).toEqual([2, 3, 4, 5].map((x) => ({ x, y: 7 })));
  });
});

// ---- 以下開始真的玩 ----

/** 測試要擺情境，直接伸手進去改活的狀態 */
const inside = (core: TastingCore) => core as unknown as {
  live: Omit<PlayFrame, 'clerks'> & { clerks: { id: ClerkId; order: Order; room: string; mood: string; cell: number; go: number; dir: Dir; out: Dir; x: number; y: number; wait: number }[] };
  mates: Mate[]; idle: boolean; shift: number; shiftLeft: number; specialLeft: number;
};
const begin = (config: TastingConfig = {}) => {
  const core = new TastingCore({ seed: 1, ...config });
  while (core.peek().phase === 'ready') core.tick(null);
  return core;
};
/** 店員都關在服務台裡，客人自己走 */
const alone = (config: TastingConfig = {}) => {
  const core = begin(config);
  for (const c of inside(core).live.clerks) Object.assign(c, { room: 'wait', mood: 'counter', wait: 1e9, x: 9, y: 9 });
  return core;
};
const put = (core: TastingCore, id: ClerkId, x: number, y: number, dir: Dir, go = 0, mood = 'work') => {
  const me = inside(core);
  const i = me.live.clerks.findIndex((c) => c.id === id);
  const c = me.live.clerks[i];
  Object.assign(c, { room: 'floor', mood, cell: day.at(x, y), go, dir, out: dir, x: x + STEP[dir].x * go, y: y + STEP[dir].y * go });
  Object.assign(me.mates[i], { x: Math.round(c.x), y: Math.round(c.y) });
};
const stand = (core: TastingCore, x: number, y: number, dir: Dir) => {
  Object.assign(inside(core).live.shopper, { x, y, dir });
  inside(core).idle = false;
};
/** 出動時段 */
const atWork = (core: TastingCore) => {
  Object.assign(inside(core), { shift: 1, shiftLeft: 1e9 });
  inside(core).live.resting = false;
};
const run = (core: TastingCore, ticks: number, action: Dir | null = null) => {
  const events: GameEvent[] = [];
  for (let i = 0; i < ticks; i++) events.push(...core.tick(i ? null : action));
  return events;
};
const of = <T extends GameEvent['type']>(events: GameEvent[], type: T) => events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);

describe('客人', () => {
  it('沒按之前站著不動；按了就走，碰到櫥櫃停在格子中間', () => {
    const core = alone();
    run(core, 60);
    expect(core.peek().shopper).toMatchObject({ x: 9, y: 15, moving: false });
    run(core, 200, LEFT);
    expect(core.peek().shopper).toMatchObject({ x: 1, y: 15, dir: LEFT, moving: false });
  });

  it('提早按的轉彎記得住，太早就忘記', () => {
    // 往左走到底 (1,15) 才有往上的路；一路上先按上
    for (const [lead, turned] of [[1.8, true], [5, false]] as const) {
      const core = alone();
      stand(core, 1 + lead, 15, LEFT);
      run(core, 1, UP);
      let went = false;
      for (let i = 0; i < 120 && !went; i++) {
        core.tick(null);
        went = core.peek().shopper.dir === UP;
      }
      expect(went).toBe(turned);
    }
  });

  it('轉角可以提早切，轉完回到走道正中間', () => {
    const core = alone();
    stand(core, 6.3, 15, LEFT);
    core.tick(DOWN);
    expect(core.peek().shopper.dir).toBe(DOWN);
    expect(core.peek().shopper.x).toBeGreaterThan(6);
    run(core, 8);
    expect(core.peek().shopper.x).toBe(6);
    expect(core.peek().shopper.y).toBeGreaterThan(15.5);
  });

  it('沿路有得吃比較慢；搭電梯從另一邊出來', () => {
    const time = (eaten: boolean) => {
      const core = alone();
      if (eaten) inside(core).live.food = new Uint8Array(19 * 21).fill(0);
      stand(core, 17, 7, LEFT);
      let n = 0;
      while (core.peek().shopper.x > 2) core.tick(null), n++;
      return n;
    };
    expect(time(false) / time(true)).toBeCloseTo(1 / RULES.biteSpeed, 1);
    const core = alone();
    stand(core, 1, 9, LEFT);
    run(core, 40);
    expect(core.peek().shopper.x).toBeGreaterThan(14);
    expect(core.peek().shopper.y).toBe(9);
  });
});

describe('電腦客人', () => {
  it('自己演的時候不會在原地左右抖，也撐得過開場', () => {
    let steps = 0;
    let turns = 0;
    for (let seed = 0; seed < 10; seed++) {
      const core = new TastingCore({ seed });
      const bot = createCustomer(seed);
      let dir = core.peek().shopper.dir;
      while (core.peek().phase === 'ready' || core.peek().phase === 'play') {
        core.tick(bot.act(core.peek()));
        const now = core.peek().shopper.dir;
        if (now === back(dir)) turns++;
        dir = now;
        steps++;
      }
    }
    expect(steps / TICKS / 10).toBeGreaterThan(40);
    expect(turns / (steps / TICKS / 60)).toBeLessThan(25);
  });
});

describe('規則', () => {
  const play = (seed: number, ticks: number, config: TastingConfig = {}) => {
    const core = new TastingCore({ seed, ...config });
    const bot = createCustomer(seed + 5, HABITS.demo);
    const log: string[] = [];
    for (let i = 0; i < ticks; i++) {
      const { observation: f, info } = core.step(bot.act(core.peek()));
      if (i % 30 === 0 || info!.events.length) log.push(JSON.stringify([f.tick, f.shopper, f.clerks, f.left, f.score, info!.events]));
      if (f.phase === 'caught' || f.phase === 'cleared') core.next();
    }
    return { core, log };
  };

  it('同一個 seed 完全一樣，reset 之後也一樣；不同 seed 不一樣', () => {
    const a = play(7, 2400);
    expect(play(7, 2400).log).toEqual(a.log);
    expect(play(8, 2400).log).not.toEqual(a.log);
    const first = new TastingCore({ seed: 7 }).getState();
    expect(a.core.reset()).toEqual(first);
  });

  it('店員永遠在走道上、一步不會跳太遠，除了全體換時段與去問店長，從不掉頭', () => {
    for (const level of [0, 1, 2]) {
      const core = new TastingCore({ seed: 3, level });
      const bot = createCustomer(9);
      const g = gridOf(core.floor);
      let before = core.getState();
      for (let i = 0; i < 4000; i++) {
        const { observation: now, info } = core.step(bot.act(core.peek()));
        const turned = of(info!.events, 'turn').length > 0;
        now.clerks.forEach((c, n) => {
          const old = before.clerks[n];
          if (['work', 'stall', 'scared'].includes(c.mood)) expect(g.isOpen(g.at(c.x, c.y))).toBe(true);
          const dx = Math.abs(c.x - old.x);
          expect(Math.min(dx, g.w - dx) + Math.abs(c.y - old.y)).toBeLessThan(0.3);
          if (c.dir === back(old.dir) && ['work', 'stall', 'scared'].includes(c.mood) && old.mood !== 'leaving') expect(turned).toBe(true);
          expect(c.path.length).toBeLessThanOrEqual(12);
        });
        before = now;
        if (now.phase !== 'play' && now.phase !== 'ready') before = core.next();
        if (core.done) break;
      }
    }
  });

  it('快照不會再變；食物沒少就共用同一個陣列', () => {
    const core = begin();
    const a = core.step(LEFT).observation;
    const copy = JSON.stringify(a);
    const b = core.step(null).observation;
    expect(b.food).toBe(a.food);
    for (let i = 0; i < 60; i++) core.step(null);
    expect(core.getState().food).not.toBe(a.food);
    expect(core.getState().left).toBeLessThan(a.left);
    expect(JSON.stringify(a)).toBe(copy);
  });

  it('輪替：時間到全體一起掉頭，看得到 resting 與 mood', () => {
    const core = begin();
    const [rest, work] = core.pace.shifts;
    expect(core.peek().resting).toBe(true);
    expect(core.peek().clerks[0].mood).toBe('stall');
    expect(of(run(core, Math.ceil(rest * TICKS)), 'turn')).toEqual([{ type: 'turn', to: 'work' }]);
    expect(core.peek().clerks[0].mood).toBe('work');
    stand(core, 9, 15, LEFT);
    for (const c of inside(core).live.clerks) Object.assign(c, { room: 'wait', wait: 1e9 });
    expect(of(run(core, Math.ceil(work * TICKS)), 'turn')).toEqual([{ type: 'turn', to: 'stall' }]);
  });

  it('折價券：全體嚇到掉頭、連續成交 1～4、去問店長再回來、剩兩秒提醒、時間到恢復', () => {
    const core = alone();
    atWork(core);
    put(core, 'jerky', 3, 7, RIGHT, 0.5);
    stand(core, 2, 1, LEFT);
    const events = run(core, 20);
    expect(of(events, 'coupon')).toEqual([{ type: 'coupon', at: { x: 1, y: 1 } }]);
    expect(of(events, 'turn')).toEqual([{ type: 'turn', to: 'scared' }]);
    expect(core.peek().clerks[0]).toMatchObject({ mood: 'scared', dir: LEFT });
    expect(core.peek().haggle).toBeGreaterThan(core.pace.haggle - 0.5);

    const score = core.peek().score;
    const deals: GameEvent[] = [];
    for (const id of CLERKS) {
      put(core, id, Math.round(core.peek().shopper.x), Math.round(core.peek().shopper.y), DOWN, 0, 'scared');
      deals.push(...of(run(core, 1), 'deal'));
      expect(core.peek().clerks.find((c) => c.id === id)!.mood).toBe('ask');
    }
    expect(deals.map((e) => e.type === 'deal' && e.count)).toEqual([1, 2, 3, 4]);
    expect(core.peek().score - score).toBeGreaterThanOrEqual(210);

    // 跑回服務台、問完、走出來，這張券不會再嚇到他一次
    const moods = new Set<string>();
    const later: GameEvent[] = [];
    for (let i = 0; i < core.pace.haggle * TICKS; i++) {
      later.push(...core.tick(null));
      moods.add(core.peek().clerks[0].mood);
    }
    expect([...moods]).toEqual(['ask', 'counter', 'leaving', 'work']);
    expect(of(later, 'hurry')).toHaveLength(1);
    expect(core.peek().haggle).toBe(0);
  });

  it('被攔下：少一張鈔票、多一個紙袋，站回起點、吃掉的不會回來；第三次就回家', () => {
    const core = alone();
    atWork(core);
    stand(core, 9, 15, LEFT);
    run(core, 60);
    for (const left of [2, 1, 0]) {
      const eaten = core.peek().left;
      const { x, y } = core.peek().shopper;
      put(core, 'milk', Math.round(x), Math.round(y), DOWN);
      expect(of(run(core, 1), 'caught')).toMatchObject([{ clerk: 'milk' }]);
      expect(core.peek()).toMatchObject({ bills: left, phase: left ? 'caught' : 'over' });
      expect(core.peek().shopper.bags).toBe(3 - left);
      expect(core.done).toBe(!left);
      const stopped = core.getState();
      core.step(LEFT);
      expect(core.getState()).toEqual(stopped);
      core.next();
      if (!left) break;
      expect(core.peek()).toMatchObject({ phase: 'ready', left: eaten, shopper: { x: 9, y: 15 } });
      while (core.peek().phase === 'ready') core.tick(null);
      for (const c of inside(core).live.clerks) Object.assign(c, { room: 'wait', mood: 'counter', wait: 1e9 });
    }
  });

  it('清光就上樓；三層走完回到第一層，而且更快', () => {
    const core = alone();
    const live = inside(core).live;
    live.food = live.food.map((_, i) => Number(i === day.at(8, 15)));
    live.left = 1;
    expect(of(run(core, 30, LEFT), 'cleared')).toHaveLength(1);
    expect(core.peek().phase).toBe('cleared');
    expect(core.next()).toMatchObject({ level: 1, scene: 'sale', phase: 'ready' });
    expect(core.peek().left).toBe(core.peek().total);
    expect(new TastingCore({ level: 2 }).getState().scene).toBe('closing');
    expect(new TastingCore({ level: 3 }).getState().scene).toBe('day');
    for (let level = 0; level < 9; level++) {
      expect(paceOf(level + 1).clerk).toBeGreaterThanOrEqual(paceOf(level).clerk);
      expect(paceOf(level).clerk).toBeLessThan(paceOf(level).shopper);
    }
  });

  it('限時特賣：吃掉三成五出現，不拿會收走，走過去就拿到', () => {
    const core = alone();
    const live = inside(core).live;
    live.total = live.left * 2;
    stand(core, 9, 15, LEFT);
    run(core, 20);
    expect(core.peek().special).toMatchObject({ x: 9, y: 11, kind: 0 });
    expect(of(run(core, 9 * TICKS), 'special-out')).toHaveLength(1);
    expect(core.peek().special).toBeNull();
    live.special = { x: 9, y: 11, kind: 0, left: 5 };
    inside(core).specialLeft = 5 * TICKS;
    stand(core, 9, 11.5, UP);
    expect(of(run(core, 5), 'special')).toEqual([{ type: 'special', at: { x: 9, y: 11 }, kind: 0, points: 30 }]);
  });
});

describe('看穿之後的四招', () => {
  const tricks = (events: GameEvent[]) => of(events, 'trick').map((e) => [e.id, e.clerks]);

  it('迎面走向麻糬妹，她在岔路讓開', () => {
    const core = alone();
    atWork(core);
    // 你在長走道上往右走，她從對面過來；瞄準點是 (15,11)，已經在她背後
    stand(core, 10.6, 11, RIGHT);
    put(core, 'mochi', 15, 11, LEFT, 0.98);
    const events = run(core, 3);
    expect(tricks(events)).toEqual([['yield', ['mochi']]]);
    expect(of(events, 'fooled')).toEqual([{ type: 'fooled', clerk: 'mochi', at: { x: 13, y: 11 } }]);
    expect(inside(core).live.clerks[1].out).toBe(UP);
  });

  it('同樣的位置，換成盯著你的肉乾姐就不會讓', () => {
    const core = alone();
    atWork(core);
    stand(core, 10.6, 11, RIGHT);
    put(core, 'jerky', 15, 11, LEFT, 0.98);
    expect(run(core, 3).filter((e) => e.type === 'trick' || e.type === 'fooled')).toEqual([]);
    expect(inside(core).live.clerks[0].out).toBe(LEFT);
  });

  it('走近柳丁弟，他往攤位跑', () => {
    const core = alone();
    atWork(core);
    stand(core, 9.4, 11, LEFT);
    put(core, 'orange', 3, 11, RIGHT, 0.98);
    const events = run(core, 3);
    expect(tricks(events)).toEqual([['shoo', ['orange']]]);
    expect(inside(core).live.clerks[3].out).toBe(DOWN);
  });

  it('鮮乳哥被肉乾姐的位置帶去反方向', () => {
    const core = alone();
    atWork(core);
    // 你往右走；肉乾姐在右下遠處，線從她那邊拉過來再延長，就落到左上角去了
    stand(core, 9.6, 11, RIGHT);
    put(core, 'jerky', 17, 19, LEFT);
    put(core, 'milk', 3, 11, RIGHT, 0.98);
    const events = run(core, 3);
    expect(of(events, 'fooled').map((e) => e.clerk)).toEqual(['milk']);
    expect(tricks(events)).toEqual([['lure', ['milk']]]);
  });

  it('兩個人排在後面跟三秒', () => {
    const core = alone();
    atWork(core);
    inside(core).live.food = new Uint8Array(19 * 21);
    stand(core, 6, 7, RIGHT);
    run(core, 1);
    const events: GameEvent[] = [];
    // 沿著 (1,7)→(17,7)→(17,11)→(1,11) 這一大圈走，他們就一直跟著
    const loop: [number, number, Dir][] = [[17, 7, DOWN], [17, 11, LEFT], [1, 11, UP], [1, 7, RIGHT]];
    for (let i = 0; i < 20; i++) events.push(...core.tick(null));
    put(core, 'jerky', 6, 7, RIGHT);
    put(core, 'mochi', 5, 7, RIGHT);
    inside(core).mates[1].order = 'chase';
    inside(core).live.clerks[1].order = 'chase';
    for (let i = 0; i < 400; i++) {
      const p = core.peek().shopper;
      const turn = loop.find(([x, y]) => Math.abs(p.x - x) + Math.abs(p.y - y) < 0.4);
      events.push(...core.tick(turn ? turn[2] : null));
    }
    expect(of(events, 'caught')).toEqual([]);
    expect(of(events, 'trick')[0]).toEqual({ type: 'trick', id: 'train', clerks: ['jerky', 'mochi'] });
  });

  it('實際玩的時候，每次說他被騙都經得起重算', () => {
    let checked = 0;
    for (let seed = 0; seed < 4; seed++) {
      const core = new TastingCore({ seed });
      const bot = createCustomer(seed);
      for (let i = 0; i < 3600 && !core.done; i++) {
        for (const e of core.tick(bot.act(core.peek()))) {
          if (e.type !== 'fooled') continue;
          const c = inside(core).live.clerks.find((x) => x.id === e.clerk)!;
          const p = core.peek().shopper;
          const fork = day.at(e.at.x, e.at.y);
          const me = day.at(p.x, p.y);
          const honest = pick(day, fork, c.dir, day.spot(me));
          expect(honest).not.toBe(c.out);
          expect(day.walk(day.next[fork * 4 + c.out], me)).toBeGreaterThan(day.walk(day.next[fork * 4 + honest], me));
          expect(c.id).not.toBe('jerky');
          checked++;
        }
        if (core.peek().phase !== 'play' && core.peek().phase !== 'ready') break;
      }
    }
    expect(checked).toBeGreaterThan(10);
  });
});

describe('換你當樓管', () => {
  const all = { jerky: 'chase', mochi: 'chase', milk: 'flank', orange: 'shy' } as const;

  it('口令照你給的；沒有折價券、沒有顧攤；請假的人不在場', () => {
    const core = new TastingCore({ seed: 2, duty: all });
    const f = core.getState();
    expect(f.clerks.map((c) => c.order)).toEqual(['chase', 'chase', 'flank', 'shy']);
    expect([...f.food]).not.toContain(2);
    expect(f.resting).toBe(false);
    const pair = new TastingCore({ seed: 2, duty: { milk: 'ahead', orange: 'flank' } });
    while (pair.peek().phase === 'ready') pair.tick(null);
    expect(pair.getState().clerks.map((c) => [c.id, c.mood])).toEqual([['milk', 'work'], ['orange', 'counter']]);
    run(pair, 4 * TICKS);
    expect(pair.peek().clerks.map((c) => c.mood)).toEqual(['work', 'work']);
  });

  it('攔到一次就是樓管贏', () => {
    const core = alone({ duty: all });
    put(core, 'orange', 9, 15, DOWN);
    const { terminated, info } = core.step(null);
    expect(terminated).toBe(true);
    expect(info!.events.at(-1)).toMatchObject({ type: 'caught', clerk: 'orange' });
    expect(core.next().phase).toBe('caught');
  });

  it('吃光，或撐過九十秒，就是客人贏', () => {
    const core = alone({ duty: all });
    inside(core).live.left = 1;
    expect(of(run(core, 30, LEFT), 'cleared')).toHaveLength(1);
    expect(core.done).toBe(true);
    const slow = alone({ duty: all });
    expect(of(run(slow, RULES.dutyFor * TICKS + 1), 'cleared')).toHaveLength(1);
    expect(slow.peek()).toMatchObject({ phase: 'cleared' });
    expect(slow.peek().left).toBeGreaterThan(0);
  });

  it('派工單的編號來回一致，odds.json 每一種都有', () => {
    const odds = oddsFile as OddsFile;
    for (let code = 0; code < 625; code++) {
      expect(codeOf(dutyOf(code))).toBe(code);
      if (Object.keys(dutyOf(code)).length < 2) for (const floor of odds.floors) expect(floor.rate[code]).toBe(0);
    }
    expect(odds.floors).toHaveLength(FLOORS.length);
    for (const floor of odds.floors) for (const list of [floor.rate, floor.secs, floor.bunched]) expect(list).toHaveLength(625);
    expect(DUTY.clerk).toBeLessThan(DUTY.shopper);
  });
});
