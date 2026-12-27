import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { createBot } from './bots';
import { action, at, Cell, dirToWorld, MID, N, RULES, toLocal, toWorld, type Teams } from './rules';
import { canSee, TankCore, type BattleEvent, type BattleState } from './TankCore';

const idle = (core: TankCore) => core.getState().tanks.map(() => 0);
const run = (core: TankCore, ticks: number, actions: Record<number, number> = {}) => {
  const events: BattleEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    const a = idle(core);
    for (const [id, v] of Object.entries(actions)) a[+id] = v;
    events.push(...core.step(a).info!.events);
  }
  return events;
};
/** 清空場地，方便擺情境 */
const bare = (teams: Teams = 2) => {
  const core = new TankCore({ seed: 1, teams });
  const s = core.getState();
  s.cells.forEach((c, i) => c !== Cell.Base && (s.cells[i] = Cell.Empty));
  s.hp.fill(0);
  return { core, s };
};
const place = (s: BattleState, id: number, x: number, y: number, dir: number) =>
  Object.assign(s.tanks[id], { x, y, fx: x, fy: y, dir });

describe('地圖', () => {
  it.each([2, 4] as const)('%i 隊：每隊看出去的地形都一樣', (teams) => {
    for (let seed = 0; seed < 50; seed++) {
      const { cells, tanks } = new TankCore({ seed, teams }).getState();
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let t = 0; t < teams; t++) {
        expect(cells[at(...toWorld(teams, t, x, y))]).toBe(cells[at(x, y)]);
      }
      for (const t of tanks) expect(cells[at(t.x, t.y)]).toBe(Cell.Empty);
    }
  });

  it.each([2, 4] as const)('%i 隊：中線有鋼牆，不能直射對面主堡', (teams) => {
    for (let seed = 0; seed < 50; seed++) {
      const { cells } = new TankCore({ seed, teams }).getState();
      expect(Array.from({ length: N }, (_, y) => cells[at(MID, y)])).toContain(Cell.Steel);
    }
  });

  it('平常的規矩：主堡兩側是鋼牆，正面是磚牆', () => {
    for (let seed = 0; seed < 50; seed++) {
      const { cells } = new TankCore({ seed }).getState();
      for (const x of [MID - 1, MID + 1]) for (const y of [N - 1, N - 2]) expect(cells[at(x, y)]).toBe(Cell.Steel);
      expect(cells[at(MID, N - 2)]).toBe(Cell.Brick);
    }
  });

  it('座標換算來回一致', () => {
    for (const teams of [2, 4] as const) for (let t = 0; t < teams; t++) {
      expect(toLocal(teams, t, ...toWorld(teams, t, 3, 17))).toEqual([3, 17]);
    }
  });
});

describe('公平', () => {
  /** 兩隊對調重打一次，每一拍都要剛好是鏡像 */
  it.each([2, 4] as const)('%i 隊：動作換隊、結果就跟著換隊', (teams) => {
    const outcomes = new Set<string>();
    for (let seed = 0; seed < (teams === 2 ? 40 : 15); seed++) {
      const a = new TankCore({ seed, teams });
      const b = new TankCore({ seed, teams });
      const rng = createRng(seed + 999);
      const per = a.getState().tanks.length / teams;
      const bots = a.getState().tanks.map((_, i) => createBot(i % 2 ? 'rule' : 'random', rng));
      while (!a.getState().over) {
        const acts = bots.map((bot, i) => bot.act(a.getState(), i));
        const shifted: number[] = [];
        acts.forEach((v, i) => {
          const team = Math.floor(i / per);
          const turned = (v >> 1) === 0 ? 0 : swapDir(teams, (v >> 1) - 1) + 1;
          shifted[((team + 1) % teams) * per + (i % per)] = turned * 2 + (v & 1);
        });
        a.step(acts);
        b.step(shifted);
        if (a.getState().tick % 10 === 0 || a.getState().over) expect(picture(b.getState(), teams, 0)).toBe(picture(a.getState(), teams, 1));
      }
      const w = a.getState().winner;
      expect(b.getState().winner).toBe(w === null ? null : (w + 1) % teams);
      outcomes.add(String(w));
    }
    expect(outcomes.size).toBeGreaterThan(1);
  });
});

const swapDir = (teams: Teams, dir: number) => dirToWorld(teams, 1, dir);
/** 整個場面的文字快照；shift=1 時先轉一隊 */
function picture(s: BattleState, teams: Teams, shift: number): string {
  const spot = (x: number, y: number) => at(...toWorld(teams, shift, x, y));
  const turn = (d: number) => (shift ? swapDir(teams, d) : d);
  const cells: number[] = [];
  s.cells.forEach((c, i) => (cells[spot(i % N, Math.floor(i / N))] = c * 10 + s.hp[i]));
  return JSON.stringify([
    cells,
    s.tanks.map((t) => [(t.team + shift) % teams, t.slot, t.alive, spot(t.x, t.y), spot(t.fx, t.fy), turn(t.dir), t.move, t.turn, t.reload].join()).sort(),
    s.shells.map((b) => [(b.team + shift) % teams, spot(b.x, b.y), turn(b.dir)].join()).sort(),
    s.strikes.map((k) => [spot(k.x, k.y), k.left].join()).sort(),
    s.teams.map((t, i) => [(i + shift) % teams, t.hp, t.out].join()).sort(),
  ]);
}

describe('規則', () => {
  it('輕點只轉身，按住才前進', () => {
    const { core, s } = bare();
    place(s, 0, 5, 10, 0);
    run(core, 1, { 0: action(1) });
    run(core, 10);
    expect([s.tanks[0].x, s.tanks[0].dir]).toEqual([5, 1]);
    run(core, 1, { 0: action(1) });
    run(core, 10);
    expect(s.tanks[0].x).toBe(6);
  });

  it('搶同一格，誰都進不去', () => {
    const { core, s } = bare();
    place(s, 0, 5, 10, 1);
    place(s, 4, 7, 10, 3);
    run(core, 5, { 0: action(1), 4: action(3) });
    expect([s.tanks[0].x, s.tanks[4].x]).toEqual([5, 7]);
  });

  it.each([4, 5])('相距 %i 格對射，砲彈互相抵銷', (gap) => {
    const { core, s } = bare();
    place(s, 0, 5, 10, 1);
    place(s, 4, 5 + gap, 10, 3);
    const events = run(core, 1, { 0: action(null, true), 4: action(null, true) }).concat(run(core, 20));
    expect(events.filter((e) => e.type === 'hit' && e.what === 'shell').length).toBeGreaterThan(0);
    expect(s.tanks[0].alive && s.tanks[4].alive).toBe(true);
    expect(s.shells).toHaveLength(0);
  });

  it('敵人一發就爆；隊友擋下砲彈但沒事', () => {
    const { core, s } = bare();
    place(s, 0, 5, 10, 1);
    place(s, 1, 8, 10, 0);
    place(s, 4, 10, 10, 0);
    run(core, 1, { 0: action(null, true) });
    run(core, 20);
    expect(s.tanks[1].alive && s.tanks[4].alive).toBe(true);
    place(s, 1, 8, 15, 0);
    run(core, 1, { 0: action(null, true) });
    run(core, 20);
    expect(s.tanks[4].alive).toBe(false);
  });

  it('打不壞自家主堡，打得壞對方的；主堡沒了就輸', () => {
    const { core, s } = bare();
    place(s, 0, MID, N - 4, 2);
    run(core, 1, { 0: action(null, true) });
    run(core, 20);
    expect(s.teams[0].hp).toBe(RULES.baseHp);
    place(s, 0, MID, 3, 0);
    for (let i = 0; i < RULES.baseHp; i++) {
      expect(s.over).toBe(false);
      run(core, 1, { 0: action(null, true) });
      run(core, 25);
    }
    expect([s.winner, s.reason]).toEqual([0, 'base']);
  });

  it('90 秒後裝填變快', () => {
    const { core } = bare();
    const shots = (ticks: number) => run(core, ticks, { 0: action(null, true) }).filter((e) => e.type === 'fire').length;
    const slow = shots(200);
    run(core, RULES.fastAt - 200);
    expect(shots(200)).toBe(slow * 2);
  });

  it('時間到先比主堡血量，再比剩幾台，都一樣就平手', () => {
    const finish = (setup: (s: BattleState) => void) => {
      const { core, s } = bare();
      setup(s);
      (core as any).currentStep = RULES.endAt - 1;
      (core as any).nextBomb = Infinity;
      run(core, 1);
      return s.winner;
    };
    expect(finish((s) => { s.teams[0].hp = 5; s.tanks[4].alive = false; })).toBe(1);
    expect(finish((s) => { s.tanks[4].alive = false; })).toBe(0);
    expect(finish(() => {})).toBe(null);
  });

  it('轟炸：先預警，不傷主堡和它的磚牆，旁邊的坦克會死', () => {
    const core = new TankCore({ seed: 3, law: 'first' });
    const s = core.getState();
    place(s, 0, MID - 2, N - 1, 0);
    s.strikes.push({ x: MID - 1, y: N - 1, left: RULES.bombWarn });
    run(core, RULES.bombWarn - 1);
    expect(s.tanks[0].alive).toBe(true);
    run(core, 1);
    expect(s.tanks[0].alive).toBe(false);
    expect(s.cells[at(MID - 1, N - 1)]).toBe(Cell.Brick);
    expect(s.teams[0].hp).toBe(RULES.baseHp);
  });

  it('無敵時砲彈和轟炸都打不壞，時間到就恢復', () => {
    const { core, s } = bare();
    place(s, 0, 5, 10, 0);
    place(s, 4, 5, 5, 2);
    core.protect(0, 40);
    const events = run(core, 20, { 4: action(null, true) });
    expect(events).toContainEqual(expect.objectContaining({ type: 'hit', what: 'block' }));
    expect(s.tanks[0].alive).toBe(true);
    s.strikes.push({ x: 5, y: 10, left: 1 });
    run(core, 1);
    expect(s.tanks[0].alive).toBe(true);
    run(core, 19);
    expect(s.tanks[0].shield).toBe(0);
    run(core, 20, { 4: action(null, true) });
    expect(s.tanks[0].alive).toBe(false);
  });

  it('草叢裡看不到，靠近或開砲就露餡', () => {
    const { core, s } = bare();
    place(s, 4, 10, 10, 0);
    s.cells[at(10, 10)] = Cell.Grass;
    expect(canSee(s, 0, s.tanks[4])).toBe(false);
    place(s, 0, 8, 10, 0);
    expect(canSee(s, 0, s.tanks[4])).toBe(true);
    place(s, 0, 3, 10, 0);
    run(core, 1, { 4: action(null, true) });
    expect(canSee(s, 0, s.tanks[4])).toBe(true);
  });
});
