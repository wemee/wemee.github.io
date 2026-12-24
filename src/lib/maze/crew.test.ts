/** 畫面上講的個性，每一句都要和實測對得上。 */
import { describe, expect, it, vi } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { AVERAGE, CREW, SAMPLE, moodAverage } from './crew';
import { DIGGER_IDS, digAll, type DiggerId } from './diggers';
import { S, measure, pour, type Traits } from './maze';

// 要挖幾千座，機器忙的時候五秒不夠
vi.setConfig({ testTimeout: 60_000 });

const COUNT = 300;
type Row = Traits & { steps: number };
const KEYS = Object.keys(AVERAGE.dfs) as (keyof Row)[];

const samples = Object.fromEntries(
  DIGGER_IDS.map((id) => {
    const rng = createRng(`crew ${id}`);
    return [id, Array.from({ length: COUNT }, (): Row => {
      const dig = digAll(id, SAMPLE.size, SAMPLE.size, { rng });
      return { ...measure(dig.maze), steps: dig.steps };
    })];
  }),
) as Record<DiggerId, Row[]>;
const mean = (id: DiggerId, key: keyof Row) => samples[id].reduce((a, r) => a + r[key], 0) / COUNT;
const others = (id: DiggerId) => DIGGER_IDS.filter((o) => o !== id);

it('寫在程式裡的平均值，和重新挖出來的一致', () => {
  for (const id of DIGGER_IDS) {
    for (const key of KEYS) {
      const m = mean(id, key);
      const sd = Math.sqrt(samples[id].reduce((a, r) => a + (r[key] - m) ** 2, 0) / COUNT);
      const tolerance = (4 * sd) / Math.sqrt(COUNT) + { deadEnds: 0.001, straight: 0.001, vertical: 0.006, wall: 0.006, corner: 1, longest: 1, steps: 1 }[key];
      expect(Math.abs(m - AVERAGE[id][key]), `${id} 的 ${key}：${m}`).toBeLessThan(tolerance);
    }
  }
});

describe('一句話介紹', () => {
  it('DFS：路最長，而且差很多；岔路少', () => {
    for (const id of others('dfs')) expect(mean('dfs', 'longest')).toBeGreaterThan(1.5 * mean(id, 'longest'));
    expect(mean('dfs', 'deadEnds')).toBeLessThan(0.12);
  });
  it('Prim：三格一格死路，路最短', () => {
    expect(mean('prim', 'deadEnds')).toBeCloseTo(1 / 3, 1);
    for (const id of others('prim')) {
      expect(mean('prim', 'deadEnds')).toBeGreaterThan(mean(id, 'deadEnds'));
      expect(mean('prim', 'longest')).toBeLessThan(mean(id, 'longest'));
    }
  });
  it('遞迴分割：牆又直又長', () => {
    for (const id of others('division')) expect(mean('division', 'wall')).toBeGreaterThan(1.8 * mean(id, 'wall'));
  });
  it('Kruskal：直路最少', () => {
    for (const id of others('kruskal')) expect(mean('kruskal', 'straight')).toBeLessThan(mean(id, 'straight'));
  });
  it('獵殺法：死路最少，不到一成；比 DFS 短', () => {
    expect(mean('hunt-kill', 'deadEnds')).toBeLessThan(0.1);
    for (const id of others('hunt-kill')) expect(mean('hunt-kill', 'deadEnds')).toBeLessThan(mean(id, 'deadEnds'));
    expect(mean('hunt-kill', 'longest')).toBeLessThan(0.7 * mean('dfs', 'longest'));
  });
  it('Eller：六成的路是直的（南北向），別人都是一半一半', () => {
    expect(mean('eller', 'vertical')).toBeGreaterThan(0.6);
    for (const id of others('eller')) expect(mean(id, 'vertical')).toBeCloseTo(0.5, 1);
  });
  it('Sidewinder：最上面整排是通的，而且從哪裡往上走都不必往下', () => {
    const rng = createRng('up');
    for (let i = 0; i < 40; i++) {
      const m = digAll('sidewinder', 25, 25, { rng }).maze;
      const flow = pour(m, 0);
      expect(flow.dist[24]).toBe(24);
      // 往左上角走，上游在南邊就代表得往下繞
      expect(flow.from.includes(S)).toBe(false);
    }
  });
  it('Aldous-Broder：走的路是 Wilson 的三倍', () => {
    expect(mean('aldous', 'steps') / mean('wilson', 'steps')).toBeGreaterThan(2.7);
    expect(mean('aldous', 'steps') / mean('wilson', 'steps')).toBeLessThan(3.4);
  });
});

describe('公平：每一種迷宮的機會都一樣大', () => {
  // 3×3 共有 192 座不同的完美迷宮
  const spread = (id: DiggerId) => {
    const rng = createRng(`fair ${id}`);
    const seen = new Map<string, number>();
    const n = 192 * 100;
    for (let i = 0; i < n; i++) {
      const key = digAll(id, 3, 3, { rng }).maze.cells.join();
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    let chi = 0;
    for (const k of seen.values()) chi += (k - 100) ** 2 / 100;
    return { kinds: seen.size, chi: chi + (192 - seen.size) * 100 };
  };
  // 自由度 191，卡方超過 260 的機率不到千分之一
  it('只有 Wilson 和 Aldous-Broder 是', () => {
    for (const id of ['wilson', 'aldous'] as const) {
      const { kinds, chi } = spread(id);
      expect(kinds).toBe(192);
      expect(chi).toBeLessThan(260);
    }
    for (const id of others('wilson').filter((o) => o !== 'aldous')) expect(spread(id).chi, id).toBeGreaterThan(400);
  });
});

it('Growing Tree 的滑桿方向：永遠挑最新的像 DFS，隨便挑像 Prim', () => {
  const average = (newest: number) => {
    const rng = createRng('mood');
    const t = Array.from({ length: 60 }, () => measure(digAll('growing', 25, 25, { rng, newest }).maze));
    return { deadEnds: t.reduce((a, x) => a + x.deadEnds, 0) / 60, longest: t.reduce((a, x) => a + x.longest, 0) / 60 };
  };
  // 預設就停在 50%，和下面帳本裡同一種的那一列是同一個數字
  expect(moodAverage(0.5).deadEnds).toBeCloseTo(AVERAGE.growing.deadEnds, 6);
  expect(moodAverage(0.5).longest).toBe(AVERAGE.growing.longest);
  // 尺上的水滴跟著滑桿走，位置要和實測對得上
  for (const newest of [0, 0.35, 0.8, 1]) {
    const real = average(newest), shown = moodAverage(newest);
    expect(Math.abs(real.deadEnds - shown.deadEnds), `${newest}`).toBeLessThan(0.012);
    expect(Math.abs(real.longest / shown.longest - 1), `${newest}`).toBeLessThan(0.12);
  }
  expect(average(1).deadEnds).toBeCloseTo(AVERAGE.dfs.deadEnds, 1);
  expect(average(1).longest).toBeGreaterThan(280);
  expect(average(0).deadEnds).toBeGreaterThan(0.25);
  expect(average(0).longest).toBeLessThan(90);
});

it('名單順序和 id 對得上', () => {
  expect(CREW.map((d) => d.id)).toEqual([...DIGGER_IDS]);
});
