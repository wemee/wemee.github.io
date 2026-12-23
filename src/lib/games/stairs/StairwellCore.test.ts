import { describe, expect, it } from 'vitest';
import { BOARDS_PER_STOREY, DEBUT, GAP, HELL, OPENING, SHAFT, STOMP_DROP, address, boardX, boardY, createBuilding, parseNo, storeyName, storeyOf } from './building';
import { BODY, CLOSE, DAMAGE, FIELD, GLASS, MAX_HP, StairwellCore, type Dir, type StairwellEvent } from './StairwellCore';
import { FIRST_TIMER, REGULAR, createHuman } from './humanBot';
import { Neighbor } from './neighbor';

const play = (core: StairwellCore, next: () => Dir, limit = 60 * 240) => {
  const events: StairwellEvent[] = [];
  while (!core.you.dead && core.t < limit) {
    core.step(next());
    events.push(...core.events);
  }
  return events;
};
const middle = (values: number[]) => values.slice().sort((a, b) => a - b)[Math.floor(values.length / 2)];

describe('一棟樓', () => {
  it('同一個門牌永遠是同一座樓梯，不管先看哪一層', () => {
    const [a, b] = [createBuilding(73042), createBuilding(73042)];
    b.row(120);
    b.sag(5000);
    for (let n = 0; n <= 120; n++) expect(a.row(n)).toEqual(b.row(n));
    expect(a.stomp(6)).toEqual(b.stomp(6));
    expect(createBuilding(73043).row(9)).not.toEqual(a.row(9));
  });

  it('踏板都在樓梯間裡，移動的車位也是', () => {
    let [left, right] = [SHAFT, 0];
    for (let seed = 1; seed <= 60; seed++) {
      const building = createBuilding(seed);
      for (let n = 1; n < 100; n++) {
        for (const board of building.row(n)) {
          for (const t of [0, 65, 130, 195]) {
            left = Math.min(left, boardX(board, t));
            right = Math.max(right, boardX(board, t) + board.width);
          }
        }
      }
    }
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(SHAFT);
  });

  it('下一塊一定在走得到的地方：兩塊的左右緣最多差 58', () => {
    let worst = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const building = createBuilding(seed);
      for (let n = 2; n < 100; n++) {
        const [above, below] = [building.row(n - 1)[0], building.row(n)[0]];
        worst = Math.max(worst, below.x - (above.x + above.width), above.x - (below.x + below.width));
      }
    }
    // 車位要留行程，會再往內挪一點
    expect(worst).toBeLessThanOrEqual(58 + 45);
  });

  it('新的踏板第一次出現都在主路線上，先前不會冒出來', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const building = createBuilding(seed);
      for (const [kind, first] of Object.entries(DEBUT)) {
        expect(building.row(first)[0].kind).toBe(kind);
        for (let n = 0; n < first; n++) expect(building.row(n).map((b) => b.kind)).not.toContain(kind);
      }
    }
  });

  it('跺腳之前一定先搖，砸完會收回去', () => {
    const building = createBuilding(5);
    const { at, depth } = building.stomp(1);
    expect(building.sag(at)).toBe(0);
    expect(building.rumble(at - 1)).toBeGreaterThan(0.9);
    expect(building.rumble(at - 80)).toBe(0);
    expect(building.sag(at + 10)).toBe(depth);
    expect(building.sag(at + 140)).toBe(0);
  });

  it('一開場那一砸停在頂樓的人頭上一點點，誰都不會受傷', () => {
    const gaps: number[] = [];
    for (let seed = 1; seed <= 200; seed++) {
      const core = new StairwellCore(seed);
      for (let i = 0; i < OPENING.at + STOMP_DROP; i++) core.step(0);
      gaps.push(core.you.y - BODY - core.cam - GLASS - core.building.sag(core.t));
      while (core.t < 220) core.step(0);
      expect(core.you.hp).toBe(MAX_HP);
    }
    expect(Math.min(...gaps)).toBeGreaterThan(14);
    expect(Math.max(...gaps)).toBeLessThan(CLOSE);
  });

  it('一按就往右衝也躲不過開場那一砸：砸到底的時候人還在頂樓', () => {
    const core = new StairwellCore(7);
    for (let i = 0; i < OPENING.at + STOMP_DROP; i++) core.step(1);
    expect(core.you.on?.row).toBe(0);
  });

  it('第一次按住不放一直往右衝，也會踩到第一塊、遇到好險', () => {
    for (let seed = 1; seed <= 200; seed++) {
      for (const holdUntil of [Infinity, 36, 45]) {
        const core = new StairwellCore(seed);
        const events: StairwellEvent[] = [];
        while (core.you.deepest === 0 && core.t < 90) {
          core.step(core.t < holdUntil ? 1 : 0);
          events.push(...core.events);
        }
        expect(events.map((e) => e.type)).toContain('close');
        expect(core.you.hp).toBe(MAX_HP);
      }
    }
  });

  it('樓層與門牌的說法', () => {
    expect([0, 1, 5, 6, HELL].map(storeyName)).toEqual(['頂樓', '5F', '1F', 'B1', 'B18']);
    expect(storeyOf(0)).toBe(0);
    expect(storeyOf(BOARDS_PER_STOREY * 4) - storeyOf(0)).toBe(4);
    expect(address(73042)).toBe('730 巷 43 號');
    expect([parseNo('73042'), parseNo('0123'), parseNo('7304x'), parseNo(null)]).toEqual([73042, null, null, null]);
  });
});

describe('往下跑的規則', () => {
  /** 把人放在第 row 塊正中間，鏡頭讓他離天花板 gap */
  const stand = (row: number, above: number) => {
    const core = new StairwellCore(11);
    const board = core.building.row(row)[0];
    core.t = 200;
    core.cam = board.y - BODY - GLASS - above;
    Object.assign(core.you, { x: board.x + board.width / 2, y: board.y, on: board, last: board, deepest: row, hp: 6, box: 24 });
    return core;
  };

  it('兩個人走同一棟樓，鏡頭永遠同步', () => {
    const you = new StairwellCore(99);
    const chang = new StairwellCore(you.building);
    const next = new Neighbor(chang);
    for (let i = 0; i < 900; i++) {
      if (you.you.dead || chang.you.dead) break;
      you.step(i % 90 < 45 ? 1 : -1);
      chang.step(next.next());
      expect(you.cam).toBe(chang.cam);
    }
  });

  it('你出局之後鏡頭照走：和還活著的張太太對得上，也永遠不會往回跳', () => {
    const you = new StairwellCore(99);
    const chang = new StairwellCore(you.building);
    const next = new Neighbor(chang, { reaction: 4, aim: 4, foresight: 3, careless: 0 });
    let before = you.cam;
    for (let i = 0; i < 2400 && !chang.you.dead; i++) {
      if (you.you.dead) you.scroll();
      else you.step(0);
      chang.step(next.next());
      expect(you.cam).toBe(chang.cam);
      expect(you.t).toBe(chang.t);
      expect(you.cam).toBeGreaterThanOrEqual(before);
      before = you.cam;
    }
    expect(you.you.dead).not.toBeNull();
  });

  it('垃圾倒掉的那一刻體力補滿', () => {
    const core = stand(HELL * BOARDS_PER_STOREY - 3, 200);
    core.you.hp = 2;
    const next = new Neighbor(core, { reaction: 4, aim: 4, foresight: 3, careless: 0 });
    while (!core.you.dead && storeyOf(core.you.deepest) < HELL) core.step(next.next());
    expect(core.you.hp).toBe(MAX_HP);
  });

  it('同樣的門牌、同樣的走法，結果一模一樣', () => {
    const run = () => {
      const core = new StairwellCore(4242);
      const log: number[] = [];
      for (let i = 0; i < 1500; i++) {
        core.step(((Math.floor(i / 37) % 3) - 1) as Dir);
        log.push(core.you.x, core.you.y, core.you.hp);
      }
      return log;
    };
    expect(run()).toEqual(run());
  });

  it('踩到新的踏板回一格血；差點被刺到，再多回一格', () => {
    // 從第 4 塊走下去，落在第 5 塊
    const drop = (above: number) => {
      const core = stand(3, above);
      const events: StairwellEvent[] = [];
      const side = core.building.row(4)[0].x + core.building.row(4)[0].width / 2 > core.you.x ? 1 : -1;
      for (let i = 0; i < 120 && core.you.deepest === 3 && !core.you.dead; i++) {
        const goal = core.building.row(4)[0];
        const dir = core.you.on ? side : ((Math.sign(goal.x + goal.width / 2 - core.you.x) || 0) as Dir);
        core.step(dir);
        events.push(...core.events);
      }
      return { core, events };
    };
    const safe = drop(200);
    expect(safe.core.you.hp).toBe(7);
    expect(safe.events.some((e) => e.type === 'close')).toBe(false);

    const near = drop(CLOSE + 12);
    expect(near.events.some((e) => e.type === 'close')).toBe(true);
    expect(near.core.you.hp).toBe(8);
  });

  it('頭碰到玻璃扣血、被壓下去，而且不會卡在中間', () => {
    const core = stand(6, 3);
    const events = play(core, () => 0, core.t + 40);
    expect(events.filter((e) => e.type === 'hurt')).toHaveLength(1);
    expect(core.you.y).toBeGreaterThan(boardY(6));
  });

  it('掉出底下：血夠就被遮雨棚彈回來，不夠就結束', () => {
    const fall = (hp: number) => {
      const core = stand(8, 300);
      core.you.gone = Array.from({ length: 6 }, (_, i) => core.building.row(8 + i)[0]);
      Object.assign(core.you, { on: null, y: core.cam + FIELD + 12, vy: 9, hp });
      core.step(0);
      return core;
    };
    const saved = fall(9);
    expect(saved.you.hp).toBe(9 - DAMAGE.fall);
    expect(saved.you.vy).toBeLessThan(-10);
    expect(saved.events.map((e) => e.type)).toContain('awning');
    expect(fall(DAMAGE.fall).you.dead).toBe('fall');
  });

  it('血不會超過十格', () => {
    const core = new StairwellCore(3);
    const next = new Neighbor(core, { reaction: 4, aim: 4, foresight: 3, careless: 0 });
    while (!core.you.dead && core.t < 1800) {
      core.step(next.next());
      expect(core.you.hp).toBeLessThanOrEqual(MAX_HP);
    }
    expect(core.you.deepest).toBeGreaterThan(10);
  });

  it('站著不動，撐不過 25 秒', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const core = new StairwellCore(seed);
      play(core, () => 0);
      expect(core.t / 60).toBeLessThan(25);
    }
  });
});

// 模擬很多局，機器忙的時候要久一點
describe('難度（模擬的人玩很多局）', { timeout: 60_000 }, () => {
  const runs = (who: (core: StairwellCore, seed: number) => () => Dir, n = 120) =>
    Array.from({ length: n }, (_, i) => {
      const core = new StairwellCore(10000 + i * 7);
      const events = play(core, who(core, i));
      return { rows: core.you.deepest, seconds: core.t / 60, close: events.filter((e) => e.type === 'close').length };
    });
  /** 前兩次好險、第一次被玻璃刺到各在第幾秒（沒有就是 Infinity） */
  const firsts = (who: (core: StairwellCore, seed: number) => () => Dir, n = 300) =>
    Array.from({ length: n }, (_, i) => {
      const core = new StairwellCore(10000 + i * 89);
      const next = who(core, i);
      const closes: number[] = [];
      let glass = Infinity;
      while (!core.you.dead && core.t < 60 * 20) {
        core.step(next());
        for (const e of core.events) {
          if (e.type === 'close') closes.push(core.t / 60);
          if (e.type === 'hurt' && e.cause === 'glass') glass = Math.min(glass, core.t / 60);
        }
      }
      const [close = Infinity, second = Infinity] = closes;
      return { close, second, glass };
    });
  const share = <T>(list: T[], yes: (item: T) => boolean) => list.filter(yes).length / list.length;

  const first = runs((core, seed) => createHuman(core, FIRST_TIMER, seed));
  const regular = runs((core, seed) => createHuman(core, REGULAR, seed));
  const chang = runs((core) => {
    const neighbor = new Neighbor(core);
    return () => neighbor.next();
  });

  it('第一次玩大約半分鐘，跑得到地下室', () => {
    const seconds = middle(first.map((r) => r.seconds));
    expect(seconds).toBeGreaterThan(24);
    expect(seconds).toBeLessThan(48);
    expect(storeyOf(middle(first.map((r) => r.rows)))).toBeGreaterThan(5);
  });

  it('玩熟了會深很多，十八樓搆得到但不容易', () => {
    expect(middle(regular.map((r) => r.rows))).toBeGreaterThan(middle(first.map((r) => r.rows)) * 1.5);
    const arrived = regular.filter((r) => storeyOf(r.rows) >= HELL).length / regular.length;
    expect(arrived).toBeGreaterThan(0.1);
    expect(arrived).toBeLessThan(0.6);
  });

  it('張太太比第一次玩的人強，和玩熟的人差不多', () => {
    const hers = middle(chang.map((r) => r.rows));
    expect(hers).toBeGreaterThan(middle(first.map((r) => r.rows)));
    expect(hers).toBeLessThan(middle(regular.map((r) => r.rows)) * 1.4);
  });

  it('第一次玩的人，十秒內幾乎都會遇到第一次「好險」，而且在被刺到之前', () => {
    const runs = firsts((core, seed) => createHuman(core, FIRST_TIMER, seed));
    expect(share(runs, (r) => r.close <= 10)).toBeGreaterThan(0.85);
    expect(share(runs, (r) => r.close <= 5)).toBeGreaterThan(0.75);
    expect(share(runs, (r) => r.glass < r.close)).toBeLessThan(0.1);
    // 開場那次是送的，自己掙來的那一次也不能太久
    expect(share(runs, (r) => r.second <= 15)).toBeGreaterThan(0.35);
  });

  it('打開網頁先看到的張太太，也會在五秒內差點被刺到', () => {
    const runs = firsts((core) => {
      core.you.x = 40;
      const neighbor = new Neighbor(core);
      return () => neighbor.next();
    });
    expect(share(runs, (r) => r.close <= 5)).toBeGreaterThan(0.75);
  });

  it('開場那次不算，後面的「好險」一局平均還有一次半', () => {
    const average = first.reduce((sum, r) => sum + r.close, 0) / first.length;
    expect(average).toBeGreaterThan(2.5);
  });

  it('兩塊踏板的距離沒被改到（樓層畫面靠它對齊）', () => expect(GAP * BOARDS_PER_STOREY).toBe(252));
});
