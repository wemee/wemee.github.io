import { describe, expect, it } from 'vitest';
import { ANSWER, BEACONS, BRIDGE, CHARGE, DAWN, DEFS, DT, FIRE, GENERAL_READY, INK, KEEP, KEEP_AT, KINDS, NIGHT, ROAD, SIEGE, WarCore, counter, type Body, type Event, type Side, type Squad } from './core';

/** 直接在路上擺一隊，p 是從自己那端走了多遠 */
function put(core: WarCore, side: Side, kind: Body, p: number): Squad {
  core.armies[side].ink = INK.cap;
  if (kind === 'general') {
    core.t = Math.max(core.t, GENERAL_READY);
    core.order(side, { do: 'general' });
  } else core.order(side, { do: 'stamp', kind });
  const s = core.squads.at(-1)!;
  s.p = s.was = p;
  return s;
}

function run(core: WarCore, seconds: number, each?: () => void): Event[] {
  const all: Event[] = [];
  for (let i = 0; i < seconds / DT && core.winner === null; i++) {
    core.step();
    all.push(...core.events.splice(0));
    each?.();
  }
  return all;
}

/** 兩隊在橋上對打，沒有主場、沒有城牆，看誰站著 */
function fight(a: Body, b: Body, gap = 260): { left: number; right: number } {
  const core = new WarCore();
  const one = put(core, 0, a, BRIDGE - gap / 2);
  const two = put(core, 1, b, ROAD - BRIDGE - gap / 2);
  const alive = () => ({ left: core.squads.includes(one) ? one.hp : 0, right: core.squads.includes(two) ? two.hp : 0 });
  for (let i = 0; i < 60 / DT; i++) {
    core.step();
    const now = alive();
    if (!now.left || !now.right) return now;
    if (WarCore.at(one) > 900 || WarCore.at(two) < 100) return now;
  }
  return alive();
}

describe('相剋', () => {
  it('三種兵繞一圈：照 ANSWER 出兵，一隊對一隊一定贏', () => {
    for (const foe of KINDS) {
      const r = fight(ANSWER[foe], foe);
      expect(r.left, `${ANSWER[foe]} 打 ${foe}`).toBeGreaterThan(0);
      expect(r.right, `${ANSWER[foe]} 打 ${foe}`).toBe(0);
    }
  });

  it('倍率是剋 1.6、被剋 0.7，主將不吃相剋', () => {
    expect(counter('shield', 'horse')).toBe(1.6);
    expect(counter('horse', 'shield')).toBe(0.7);
    expect(counter('bow', 'bow')).toBe(1);
    expect(counter('general', 'bow')).toBe(1);
  });

  it('同一種兵對打，兩邊完全對稱', () => {
    for (const k of KINDS) {
      const r = fight(k, k);
      expect(r.left).toBeCloseTo(r.right, 6);
    }
  });

  it('騎兵衝鋒撞在盾上，痛的是自己', () => {
    const core = new WarCore();
    const horse = put(core, 0, 'horse', 300);
    const shield = put(core, 1, 'shield', 400);
    horse.run = CHARGE.run;
    const events = run(core, 3);
    expect(events.find((e) => e.type === 'charge')).toMatchObject({ blocked: true });
    expect(DEFS.horse.hp - horse.hp).toBeGreaterThanOrEqual(CHARGE.onShield);
    expect(shield.hp).toBeGreaterThan(DEFS.shield.hp * 0.8);
  });
});

describe('墨', () => {
  it('墨不夠就蓋不了，蓋一次用一滴', () => {
    const core = new WarCore();
    for (let i = 0; i < INK.start; i++) expect(core.order(0, { do: 'stamp', kind: 'bow' })).toBe(true);
    expect(core.order(0, { do: 'stamp', kind: 'bow' })).toBe(false);
  });

  it('磨墨的八秒蓋不了印，磨完之後墨來得比較快', () => {
    const core = new WarCore();
    core.armies[0].ink = INK.cap;
    expect(core.order(0, { do: 'grind' })).toBe(true);
    expect(core.order(0, { do: 'stamp', kind: 'bow' })).toBe(false);
    run(core, INK.busy + 0.1);
    expect(core.armies[0].grind).toBe(1);
    expect(core.order(0, { do: 'stamp', kind: 'bow' })).toBe(true);
    expect(WarCore.inkRate(1)).toBeGreaterThan(WarCore.inkRate(0));
  });
});

describe('煙', () => {
  it('只說領頭是誰、後面有幾隊，不說後面是什麼', () => {
    const core = new WarCore();
    put(core, 1, 'horse', ROAD - BEACONS[4] - 5);
    put(core, 1, 'bow', ROAD - BEACONS[4] - 20);
    put(core, 1, 'bow', ROAD - BEACONS[4] - 40);
    run(core, 1.2);
    const smoke = core.look(0).smokes.find((s) => s.beacon === 4)!;
    expect(smoke).toMatchObject({ kind: 'horse', count: 3 });
    expect(Object.keys(smoke).sort()).toEqual(['age', 'beacon', 'by', 'count', 'kind', 'p']);
    expect(core.look(0).foes).toHaveLength(0);
  });

  it('一座一座亮過來，越來越近', () => {
    const core = new WarCore();
    core.order(1, { do: 'stamp', kind: 'horse' });
    const lit = run(core, 9).flatMap((e) => (e.type === 'smoke' && e.viewer === 0 ? [e.beacon] : []));
    expect(lit).toEqual([4, 3, 2, 1, 0]);
  });
});

describe('朱筆', () => {
  it('看不到的地方不能放火，偵查過就可以', () => {
    const core = new WarCore();
    expect(core.order(0, { do: 'fire', at: 800 })).toBe(false);
    core.armies[0].red = 5;
    expect(core.order(0, { do: 'scout', at: 800 })).toBe(true);
    expect(core.order(0, { do: 'fire', at: 800 })).toBe(true);
  });

  it('火不認人', () => {
    const core = new WarCore();
    const mine = put(core, 0, 'shield', 200);
    core.order(0, { do: 'fire', at: 230 });
    run(core, FIRE.delay + 1);
    expect(mine.hp).toBeLessThan(DEFS.shield.hp);
  });

  it('圈不到自己人，鼓不會響，也不扣朱砂', () => {
    const core = new WarCore();
    expect(core.order(0, { do: 'drum', at: 300 })).toBe(false);
    expect(core.armies[0].red).toBe(2);
  });
});

describe('破城', () => {
  it('滿編的隊伍撞一次門扣一筆，撞完就散', () => {
    const core = new WarCore();
    core.armies[1].general = 'out';
    put(core, 0, 'shield', ROAD - KEEP_AT - 20);
    const events = run(core, 0.5);
    expect(events.filter((e) => e.type === 'ram')).toHaveLength(1);
    expect(core.squads).toHaveLength(0);
    expect(KEEP.hp - core.armies[1].keep).toBeGreaterThanOrEqual(KEEP.ram);
    expect(KEEP.hp / KEEP.ram).toBe(10);
  });

  it('壓過橋，對面斷糧', () => {
    const core = new WarCore();
    put(core, 0, 'shield', BRIDGE + SIEGE.full);
    run(core, 2);
    expect(KEEP.hp - core.armies[1].keep).toBeGreaterThan(SIEGE.drain * 1.8);
    expect(core.armies[0].keep).toBe(KEEP.hp);
  });

  it('主將倒了就輸', () => {
    const core = new WarCore();
    put(core, 0, 'general', 300).hp = 0;
    core.step();
    expect(core.winner).toBe(1);
    expect(core.why).toBe('general');
  });

  it('兩邊都不動，天黑也會逼出結果，不會拖過 DAWN', () => {
    const core = new WarCore();
    const events = run(core, 400);
    expect(core.winner).not.toBeNull();
    expect(core.t).toBeGreaterThan(NIGHT);
    expect(core.t).toBeLessThanOrEqual(DAWN + 1);
    expect(events.filter((e) => e.type === 'general')).toHaveLength(2);
  });
});
